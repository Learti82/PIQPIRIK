import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import { hostPeerId, TransportError } from './transport';
import type { Conn, TransportFactory } from './transport';

const TIMEOUT_MS = 15000;

/** Optional self-hosted PeerServer (still free); defaults to the public PeerJS cloud. */
function peerOptions(): PeerOptions {
  const env = import.meta.env;
  const opts: PeerOptions = { debug: 1 };
  if (env.VITE_PEER_HOST) {
    opts.host = env.VITE_PEER_HOST;
    if (env.VITE_PEER_PORT) opts.port = Number(env.VITE_PEER_PORT);
    if (env.VITE_PEER_PATH) opts.path = env.VITE_PEER_PATH;
    opts.secure = env.VITE_PEER_SECURE !== 'false';
  }
  return opts;
}

async function loadPeer() {
  // loaded lazily so offline play never downloads PeerJS
  const mod = await import('peerjs');
  return mod.Peer;
}

function wrap(dc: DataConnection, onCloseExtra?: () => void): Conn {
  const closeCbs: (() => void)[] = [];
  let closed = false;
  const fireClose = () => {
    if (closed) return;
    closed = true;
    closeCbs.forEach((cb) => cb());
    onCloseExtra?.();
  };
  dc.on('close', fireClose);
  dc.on('error', fireClose);
  return {
    send(msg) {
      if (!closed && dc.open) {
        try {
          dc.send(msg);
        } catch {
          /* ignore – heartbeat will detect the drop */
        }
      }
    },
    onData(cb) {
      dc.on('data', cb);
    },
    onClose(cb) {
      closeCbs.push(cb);
    },
    close() {
      try {
        dc.close();
      } catch {
        /* ignore */
      }
      fireClose();
    },
  };
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      onTimeout();
      reject(new TransportError('timeout', 'Lidhja zgjati shumë'));
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export const peerTransport: TransportFactory = {
  async host(code) {
    const Peer = await loadPeer();
    const peer: PeerType = new Peer(hostPeerId(code), peerOptions());
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        peer.on('open', () => resolve());
        peer.on('error', (err: { type?: string }) => {
          if (err.type === 'unavailable-id') reject(new TransportError('taken'));
          else reject(new TransportError('network', String(err.type ?? err)));
        });
      }),
      TIMEOUT_MS,
      () => peer.destroy(),
    );
    let onConn: ((c: Conn) => void) | null = null;
    peer.on('connection', (dc) => {
      dc.on('open', () => onConn?.(wrap(dc)));
    });
    // keep the room registered on the broker if the signalling socket drops
    // (happens a lot on phones when the screen turns off or the app goes to the background)
    const rejoinBroker = () => {
      if (!peer.destroyed && peer.disconnected) {
        try {
          peer.reconnect();
        } catch {
          /* try again on the next event */
        }
      }
    };
    peer.on('disconnected', () => setTimeout(rejoinBroker, 1000));
    const onPage = () => document.visibilityState !== 'hidden' && rejoinBroker();
    document.addEventListener('visibilitychange', onPage);
    window.addEventListener('online', onPage);
    const brokerTimer = setInterval(rejoinBroker, 10000);
    peer.on('error', () => {
      /* per-connection errors are handled by the connections themselves */
    });
    return {
      onConnection(cb) {
        onConn = cb;
      },
      destroy() {
        clearInterval(brokerTimer);
        document.removeEventListener('visibilitychange', onPage);
        window.removeEventListener('online', onPage);
        peer.destroy();
      },
    };
  },

  async connect(code) {
    const Peer = await loadPeer();
    const peer: PeerType = new Peer(peerOptions());
    const dc = await withTimeout(
      new Promise<DataConnection>((resolve, reject) => {
        peer.on('error', (err: { type?: string }) => {
          if (err.type === 'peer-unavailable') reject(new TransportError('not-found'));
          else reject(new TransportError('network', String(err.type ?? err)));
        });
        peer.on('open', () => {
          const c = peer.connect(hostPeerId(code), { reliable: true, serialization: 'json' });
          c.on('open', () => resolve(c));
        });
      }),
      TIMEOUT_MS,
      () => peer.destroy(),
    ).catch((e) => {
      peer.destroy();
      throw e;
    });
    // once the data channel is up we no longer need the broker
    return wrap(dc, () => peer.destroy());
  },
};
