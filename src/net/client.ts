import { DROP_AFTER_MS, HEARTBEAT_MS } from './protocol';
import type { ClientMsg, HostMsg } from './protocol';
import type { RoomConnection } from './room';
import { TransportError } from './transport';
import type { Conn, TransportFactory } from './transport';

export type ClientStatus = 'connecting' | 'connected' | 'reconnecting' | 'lost';

const RECONNECT_TRIES = 30;
const RECONNECT_GAP_MS = 2000;

/** A remote player: sends intents to the host, renders whatever the host sends back. */
export class RoomClient implements RoomConnection {
  private conn: Conn | null = null;
  private listeners = new Set<(m: HostMsg) => void>();
  private statusListeners = new Set<(s: ClientStatus) => void>();
  private lastHeard = 0;
  private hb: ReturnType<typeof setInterval> | null = null;
  private left = false;
  private reconnecting = false;
  private lastRoom: HostMsg | null = null;
  status: ClientStatus = 'connecting';

  constructor(
    private transport: TransportFactory,
    readonly code: string,
    private name: string,
    private clientId: string,
  ) {}

  /**
   * First connection. Resolves once the host has accepted us (first room state).
   * Rejects with TransportError if the room does not exist, or Error(message) if the host refused.
   */
  async connect(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const accepted = new Promise<void>((resolve, reject) => {
      const off = this.subscribe((m) => {
        if (m.t === 'room') {
          off();
          clearTimeout(timer);
          resolve();
        } else if (m.t === 'error' && m.fatal) {
          off();
          clearTimeout(timer);
          reject(new Error(m.message));
        }
      });
      timer = setTimeout(() => {
        off();
        reject(new TransportError('timeout', 'Hosti nuk u përgjigj'));
      }, 10000);
    });
    accepted.catch(() => {});
    try {
      await this.open();
      await accepted;
    } catch (e) {
      this.leave();
      throw e;
    }
    this.hb = setInterval(() => this.tick(), HEARTBEAT_MS);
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
    this.conn?.close();
    this.conn = null;
  }

  private setStatus(s: ClientStatus) {
    this.status = s;
    this.statusListeners.forEach((l) => l(s));
  }

  private async open() {
    const conn = await this.transport.connect(this.code);
    if (this.left) {
      conn.close();
      return;
    }
    this.conn = conn;
    this.lastHeard = Date.now();
    conn.onData((raw) => {
      if (this.conn !== conn) return;
      this.lastHeard = Date.now();
      const msg = raw as HostMsg;
      if (msg.t === 'room') this.lastRoom = msg;
      if (msg.t === 'error' && msg.fatal) this.left = true;
      this.listeners.forEach((l) => l(msg));
    });
    conn.onClose(() => {
      if (this.conn === conn) {
        this.conn = null;
        this.reconnect();
      }
    });
    conn.send({ t: 'hello', name: this.name, clientId: this.clientId } satisfies ClientMsg);
    this.setStatus('connected');
  }

  private tick() {
    if (this.left) return;
    this.conn?.send({ t: 'ping', ts: Date.now() } satisfies ClientMsg);
    if (this.conn && Date.now() - this.lastHeard > DROP_AFTER_MS) {
      const c = this.conn;
      this.conn = null;
      c.close();
      this.reconnect();
    }
  }

  private async reconnect() {
    if (this.left || this.reconnecting) return;
    this.reconnecting = true;
    this.setStatus('reconnecting');
    for (let i = 0; i < RECONNECT_TRIES && !this.left; i++) {
      await new Promise((r) => setTimeout(r, RECONNECT_GAP_MS));
      if (this.left) break;
      try {
        await this.open();
        this.reconnecting = false;
        return;
      } catch (e) {
        if (!(e instanceof TransportError)) break;
      }
    }
    this.reconnecting = false;
    if (!this.left) this.setStatus('lost');
  }
}
