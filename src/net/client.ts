import { HEARTBEAT_MS } from './protocol';
import type { ClientMsg, HostMsg } from './protocol';
import type { RoomConnection } from './room';
import { TransportError } from './transport';
import type { Conn, TransportFactory } from './transport';

export type ClientStatus = 'connecting' | 'connected' | 'reconnecting' | 'lost';

/** The host refused us (e.g. nickname in use). */
export class HostRefusal extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

const ACCEPT_TIMEOUT_MS = 10000;
/** The host answers every ping; ~2 missed answers → open a fresh link (the host keeps our seat). */
const STALE_AFTER_MS = 8000;
/** After this long without success the banner says "lost" – but we keep trying. */
const LOST_AFTER_MS = 45000;
const NAME_TAKEN_RETRIES = 3;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A remote player: sends intents to the host, renders whatever the host sends back. */
export class RoomClient implements RoomConnection {
  /** wait before retrying when our nickname is still held by a dying connection */
  static nameRetryDelayMs = 3000;
  private conn: Conn | null = null;
  private listeners = new Set<(m: HostMsg) => void>();
  private statusListeners = new Set<(s: ClientStatus) => void>();
  private lastHeard = 0;
  private hb: ReturnType<typeof setInterval> | null = null;
  private left = false;
  private reconnecting = false;
  private lastRoom: HostMsg | null = null;
  /** cuts the current reconnect back-off short (page became visible / network came back) */
  private wake: (() => void) | null = null;
  private detachPageEvents: (() => void) | null = null;
  status: ClientStatus = 'connecting';

  constructor(
    private transport: TransportFactory,
    readonly code: string,
    private name: string,
    private clientId: string,
  ) {}

  /**
   * First connection. Resolves once the host has accepted us (first room state).
   * Rejects with TransportError if the room does not exist, or HostRefusal if the host refused.
   * If our nickname is still held by a connection that just died (page reload), it retries.
   */
  async connect(): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.openAccepted();
        break;
      } catch (e) {
        this.dropConn();
        if (e instanceof HostRefusal && e.code === 'name-taken' && attempt < NAME_TAKEN_RETRIES && !this.left) {
          await sleep(RoomClient.nameRetryDelayMs);
          continue;
        }
        this.leave();
        throw e;
      }
    }
    this.hb = setInterval(() => this.tick(), HEARTBEAT_MS);
    this.attachPageEvents();
  }

  subscribe(l: (m: HostMsg) => void) {
    this.listeners.add(l);
    if (this.lastRoom) l(this.lastRoom);
    return () => this.listeners.delete(l);
  }

  onStatus(l: (s: ClientStatus) => void) {
    this.statusListeners.add(l);
    l(this.status);
    return () => this.statusListeners.delete(l);
  }

  send(msg: ClientMsg) {
    this.conn?.send(msg);
  }

  leave() {
    this.left = true;
    if (this.hb) clearInterval(this.hb);
    this.detachPageEvents?.();
    this.wake?.();
    this.dropConn();
  }

  private setStatus(s: ClientStatus) {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((l) => l(s));
  }

  private dropConn() {
    const c = this.conn;
    this.conn = null;
    c?.close();
  }

  /** Opens a link and waits until the host accepts our hello. */
  private async openAccepted(): Promise<void> {
    const conn = await this.transport.connect(this.code);
    if (this.left) {
      conn.close();
      throw new TransportError('network', 'left');
    }
    this.conn = conn;
    this.lastHeard = Date.now();
    let settle: { ok: () => void; fail: (e: Error) => void } | null = null;
    const accepted = new Promise<void>((resolve, reject) => {
      settle = { ok: resolve, fail: reject };
    });
    const timer = setTimeout(() => settle?.fail(new TransportError('timeout', 'Hosti nuk u përgjigj')), ACCEPT_TIMEOUT_MS);

    conn.onData((raw) => {
      if (this.conn !== conn) return;
      this.lastHeard = Date.now();
      const msg = raw as HostMsg;
      if (msg.t === 'error' && msg.fatal) {
        if (settle) {
          settle.fail(new HostRefusal(msg.message, msg.code));
          settle = null;
          return;
        }
        this.left = true; // refused after we were in (should not happen) – stop retrying
      }
      if (msg.t === 'room') {
        this.lastRoom = msg;
        if (settle) {
          settle.ok();
          settle = null;
        }
      }
      this.listeners.forEach((l) => l(msg));
    });
    conn.onClose(() => {
      if (settle) {
        settle.fail(new TransportError('network', 'Lidhja u mbyll'));
        settle = null;
      }
      if (this.conn === conn) {
        this.conn = null;
        this.reconnect();
      }
    });
    conn.send({ t: 'hello', name: this.name, clientId: this.clientId } satisfies ClientMsg);
    try {
      await accepted;
    } finally {
      clearTimeout(timer);
    }
    this.setStatus('connected');
  }

  private tick() {
    if (this.left) return;
    this.conn?.send({ t: 'ping', ts: Date.now() } satisfies ClientMsg);
    if (this.conn && Date.now() - this.lastHeard > STALE_AFTER_MS) {
      this.dropConn();
      this.reconnect();
    }
  }

  /** Coming back to the page (phone unlocked, app switched back) or network back: check right away. */
  private checkNow = () => {
    if (this.left) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.conn && Date.now() - this.lastHeard > HEARTBEAT_MS * 2) {
      // the link probably died while we were away – don't wait for the timeout
      this.dropConn();
    }
    if (!this.conn) {
      if (this.reconnecting) this.wake?.();
      else this.reconnect();
    } else {
      this.conn.send({ t: 'ping', ts: Date.now() } satisfies ClientMsg);
    }
  };

  private attachPageEvents() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', this.checkNow);
    window.addEventListener('online', this.checkNow);
    window.addEventListener('pageshow', this.checkNow);
    this.detachPageEvents = () => {
      document.removeEventListener('visibilitychange', this.checkNow);
      window.removeEventListener('online', this.checkNow);
      window.removeEventListener('pageshow', this.checkNow);
    };
  }

  /** Keeps trying until it works or the player leaves. */
  private async reconnect() {
    if (this.left || this.reconnecting) return;
    this.reconnecting = true;
    this.setStatus('reconnecting');
    const started = Date.now();
    for (let i = 0; !this.left; i++) {
      // 0.5s, 1s, 2s, 3s, then every 4s; a wake-up (page visible / online) skips the wait
      const delay = i === 0 ? 500 : Math.min(4000, i * 1000);
      await new Promise<void>((r) => {
        const t = setTimeout(r, delay);
        this.wake = () => {
          clearTimeout(t);
          r();
        };
      });
      this.wake = null;
      if (this.left) break;
      try {
        await this.openAccepted();
        this.reconnecting = false;
        return;
      } catch (e) {
        this.dropConn();
        if (e instanceof HostRefusal) {
          this.listeners.forEach((l) => l({ t: 'error', message: e.message, fatal: true }));
          this.left = true;
          break;
        }
        if (Date.now() - started > LOST_AFTER_MS) this.setStatus('lost');
      }
    }
    this.reconnecting = false;
  }
}
