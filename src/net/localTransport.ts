import { TransportError } from './transport';
import type { Conn, HostTransport, TransportFactory } from './transport';

/**
 * Same-browser transport over BroadcastChannel – lets you test 4 tabs with no
 * internet at all (open the app with ?local=1). Not used in production.
 */
type Packet =
  | { k: 'probe'; from: string }
  | { k: 'host-here'; to: string }
  | { k: 'connect'; from: string }
  | { k: 'accept'; to: string }
  | { k: 'data'; from: string; to: string; payload: unknown }
  | { k: 'close'; from: string; to: string };

const HOST = 'host';
const channelName = (code: string) => `pishpirik-local-${code.toUpperCase()}`;
const rid = () => Math.random().toString(36).slice(2, 10);

function makeConn(ch: BroadcastChannel, me: string, peer: string, register: (onPacket: (p: Packet) => void) => () => void): Conn {
  const dataCbs: ((m: unknown) => void)[] = [];
  const closeCbs: (() => void)[] = [];
  let closed = false;
  const fireClose = () => {
    if (closed) return;
    closed = true;
    unregister();
    closeCbs.forEach((cb) => cb());
  };
  const unregister = register((p) => {
    if (p.k === 'data' && p.from === peer && p.to === me) dataCbs.forEach((cb) => cb(p.payload));
    if (p.k === 'close' && p.from === peer && p.to === me) fireClose();
  });
  return {
    send(payload) {
      if (!closed) ch.postMessage({ k: 'data', from: me, to: peer, payload } satisfies Packet);
    },
    onData(cb) {
      dataCbs.push(cb);
    },
    onClose(cb) {
      closeCbs.push(cb);
    },
    close() {
      if (!closed) ch.postMessage({ k: 'close', from: me, to: peer } satisfies Packet);
      fireClose();
    },
  };
}

function listenerHub(ch: BroadcastChannel) {
  const listeners = new Set<(p: Packet) => void>();
  ch.onmessage = (e) => listeners.forEach((l) => l(e.data as Packet));
  return (l: (p: Packet) => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
}

export const localTransport: TransportFactory = {
  async host(code) {
    const ch = new BroadcastChannel(channelName(code));
    const register = listenerHub(ch);
    const probeId = rid();
    const taken = await new Promise<boolean>((resolve) => {
      const off = register((p) => {
        if (p.k === 'host-here' && p.to === probeId) {
          off();
          resolve(true);
        }
      });
      ch.postMessage({ k: 'probe', from: probeId } satisfies Packet);
      setTimeout(() => {
        off();
        resolve(false);
      }, 400);
    });
    if (taken) {
      ch.close();
      throw new TransportError('taken');
    }
    let onConn: ((c: Conn) => void) | null = null;
    register((p) => {
      if (p.k === 'probe') ch.postMessage({ k: 'host-here', to: p.from } satisfies Packet);
      if (p.k === 'connect') {
        const conn = makeConn(ch, HOST, p.from, register);
        ch.postMessage({ k: 'accept', to: p.from } satisfies Packet);
        onConn?.(conn);
      }
    });
    return {
      onConnection(cb) {
        onConn = cb;
      },
      destroy() {
        ch.close();
      },
    } satisfies HostTransport;
  },

  async connect(code) {
    const ch = new BroadcastChannel(channelName(code));
    const register = listenerHub(ch);
    const me = rid();
    const ok = await new Promise<boolean>((resolve) => {
      const off = register((p) => {
        if (p.k === 'accept' && p.to === me) {
          off();
          resolve(true);
        }
      });
      ch.postMessage({ k: 'connect', from: me } satisfies Packet);
      setTimeout(() => {
        off();
        resolve(false);
      }, 1500);
    });
    if (!ok) {
      ch.close();
      throw new TransportError('not-found');
    }
    const conn = makeConn(ch, me, HOST, register);
    conn.onClose(() => ch.close());
    return conn;
  },
};
