import { chooseCard, chooseCut } from '../bot/bot';
import { cutterOf, makeView, newGame, randomSeed, reducer, validate } from '../engine';
import type { GameAction, GameState, Seat } from '../engine';
import { BOT_DELAY, DROP_AFTER_MS, LOBBY_GRACE_MS, TAKEOVER_SILENCE_MS } from './protocol';
import type { ChatMsg, ClientMsg, HostMsg, RoomSettings, RoomView, SeatView } from './protocol';
import { APP_VERSION } from '../version';
import { store } from './storage';
import type { Conn, HostTransport } from './transport';

export const BOT_NAMES = ['Bot Agimi', 'Bot Besa', 'Bot Dritoni', 'Bot Era'];
const SAVE_PREFIX = 'pishpirik-host-';
const SAVE_TTL_MS = 3 * 60 * 60 * 1000;

interface Member {
  clientId: string;
  name: string;
  seat: Seat | null;
  /** null for the host's own local client */
  conn: Conn | null;
  connected: boolean;
  lastSeen: number;
  /** when the player went away (for the lobby grace period) */
  awaySince: number;
}

/** A local or remote connection the UI talks to – same interface for host, client and offline. */
export interface RoomConnection {
  subscribe(listener: (msg: HostMsg) => void): () => void;
  send(msg: ClientMsg): void;
  leave(): void;
}

interface SavedRoom {
  code: string;
  savedAt: number;
  hostClientId: string;
  settings: RoomSettings;
  stage: 'lobby' | 'game';
  game: GameState | null;
  seats: { name: string; clientId: string }[] | (null | { name: string; clientId: string })[];
  chat: ChatMsg[];
}

export function loadSavedRoom(code: string, hostClientId?: string): SavedRoom | null {
  const saved = store.getJSON<SavedRoom>(SAVE_PREFIX + code);
  if (!saved || Date.now() - saved.savedAt > SAVE_TTL_MS) return null;
  if (hostClientId && saved.hostClientId !== hostClientId) return null;
  return saved;
}

export interface RoomHostOptions {
  code: string | null;
  hostName: string;
  hostClientId: string;
  settings: RoomSettings;
  transport?: HostTransport | null;
  /** Restore a room after the host reloaded the page */
  restore?: SavedRoom | null;
  botDelay?: [number, number];
}

/**
 * The host: single source of truth. Holds the full game state, validates every
 * intent, runs bots for empty/disconnected seats and sends each member only
 * what that seat may see.
 */
export class RoomHost {
  readonly code: string | null;
  private members = new Map<string, Member>();
  /** clientId of the human owning each seat (null = bot seat) */
  private seats: (string | null)[] = [null, null, null, null];
  private game: GameState | null = null;
  private stage: 'lobby' | 'game' = 'lobby';
  private settings: RoomSettings;
  private chat: ChatMsg[] = [];
  private chatSeq = 0;
  private reactSeq = 0;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private localListeners = new Set<(m: HostMsg) => void>();
  /** fixed bot delay (tests); otherwise it follows settings.botSpeed */
  private botDelay: [number, number] | null;
  private destroyed = false;
  private lastCheck = Date.now();

  constructor(private opts: RoomHostOptions) {
    this.code = opts.code;
    this.settings = opts.settings;
    this.botDelay = opts.botDelay ?? null;
    this.members.set(opts.hostClientId, {
      clientId: opts.hostClientId,
      name: opts.hostName,
      seat: null,
      conn: null,
      connected: true,
      lastSeen: Date.now(),
      awaySince: 0,
    });
    if (opts.restore) this.restore(opts.restore);
    opts.transport?.onConnection((conn) => this.accept(conn));
    if (opts.transport) this.heartbeat = setInterval(() => this.checkHeartbeats(), 2000);
  }

  // ───────────────────────── public API ─────────────────────────

  /** Connection object for the host's own UI. */
  localConnection(): RoomConnection {
    return {
      subscribe: (l) => {
        this.localListeners.add(l);
        l({ t: 'room', room: this.roomView(this.opts.hostClientId) });
        return () => this.localListeners.delete(l);
      },
      send: (msg) => this.handle(this.opts.hostClientId, msg),
      leave: () => this.destroy(),
    };
  }

  /** Offline: sit the host at seat 0 and start against 3 bots right away. */
  startOffline() {
    this.handle(this.opts.hostClientId, { t: 'sit', seat: 0 });
    this.handle(this.opts.hostClientId, { t: 'start' });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const m of this.members.values()) m.conn?.close();
    this.opts.transport?.destroy();
    if (this.code) store.remove(SAVE_PREFIX + this.code);
  }

  // ───────────────────────── connections ─────────────────────────

  private accept(conn: Conn) {
    let clientId: string | null = null;
    const timeout = setTimeout(() => {
      if (!clientId) conn.close();
    }, 8000);
    conn.onData((raw) => {
      const msg = raw as ClientMsg;
      if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') return;
      if (!clientId) {
        if (msg.t !== 'hello') return;
        clearTimeout(timeout);
        clientId = this.hello(conn, msg.name, msg.clientId);
        return;
      }
      const m = this.members.get(clientId);
      if (!m || m.conn !== conn) return; // superseded by a newer connection
      m.lastSeen = Date.now();
      if (msg.t === 'ping') {
        conn.send({ t: 'pong', ts: msg.ts } satisfies HostMsg);
        return;
      }
      this.handle(clientId, msg);
    });
    conn.onClose(() => {
      clearTimeout(timeout);
      if (!clientId) return;
      const m = this.members.get(clientId);
      if (m && m.conn === conn) this.dropMember(m);
    });
  }

  private hello(conn: Conn, rawName: unknown, rawId: unknown): string | null {
    const name = String(rawName ?? '')
      .trim()
      .slice(0, 16);
    const clientId = String(rawId ?? '').slice(0, 64);
    const fail = (message: string, code?: 'name-taken') => {
      conn.send({ t: 'error', message, fatal: true, code } satisfies HostMsg);
      setTimeout(() => conn.close(), 300);
      return null;
    };
    if (!name || !clientId) return fail('Emër i pavlefshëm');
    if (clientId === this.opts.hostClientId) return fail('Ke hapur të njëjtën dhomë dy herë');
    const lower = name.toLowerCase();
    let m = this.members.get(clientId);
    let stale: Conn | null = null;
    if (m) {
      // same tab reconnecting – detach the old link first so closing it doesn't count as leaving
      stale = m.conn;
      m.name = name;
    } else {
      const clash = [...this.members.values()].find((x) => x.name.toLowerCase() === lower);
      if (clash && clash.connected) {
        if (Date.now() - clash.lastSeen < TAKEOVER_SILENCE_MS) {
          return fail(`Emri "${name}" është i zënë në këtë dhomë`, 'name-taken');
        }
        // the old connection is dead (e.g. the page was reloaded in another tab) → take it over
        stale = clash.conn;
        clash.conn = null;
        clash.connected = false;
      }
      if (clash) {
        // rejoin with the same nickname → reclaim the seat from the bot
        this.members.delete(clash.clientId);
        if (clash.seat !== null) this.seats[clash.seat] = clientId;
        m = { ...clash, clientId };
      } else {
        m = { clientId, name, seat: null, conn, connected: true, lastSeen: Date.now(), awaySince: 0 };
      }
      this.members.set(clientId, m);
    }
    const wasAway = !m.connected;
    m.conn = conn;
    m.connected = true;
    m.lastSeen = Date.now();
    m.awaySince = 0;
    stale?.close();
    if (wasAway || !stale) this.systemChat(`${name} ${m.seat !== null && wasAway ? 'u kthye' : 'hyri në dhomë'}`);
    this.changed();
    return clientId;
  }

  private dropMember(m: Member) {
    if (!m.connected) return;
    m.connected = false;
    m.conn = null;
    m.awaySince = Date.now();
    if (m.seat === null) {
      this.members.delete(m.clientId);
      this.systemChat(`${m.name} doli`);
    } else if (this.stage === 'lobby') {
      // keep the seat for a while – people step away to share the link, lock the phone, …
      this.systemChat(`${m.name} u shkëput – vendi i mbahet`);
    } else {
      this.systemChat(`${m.name} u shkëput – një bot luan për të deri sa të kthehet`);
    }
    this.changed();
  }

  private checkHeartbeats() {
    const now = Date.now();
    const gap = now - this.lastCheck;
    this.lastCheck = now;
    if (gap > 5000) {
      // this tab was frozen (phone screen off, app in background): the silence was ours,
      // not theirs – give everyone a fresh start instead of dropping the whole table
      for (const m of this.members.values()) if (m.connected) m.lastSeen = now;
      return;
    }
    for (const m of [...this.members.values()]) {
      if (m.conn && m.connected && now - m.lastSeen > DROP_AFTER_MS) {
        const conn = m.conn;
        this.dropMember(m);
        conn.close();
      } else if (this.stage === 'lobby' && !m.connected && m.awaySince && now - m.awaySince > LOBBY_GRACE_MS) {
        if (m.seat !== null) this.seats[m.seat] = null;
        this.members.delete(m.clientId);
        this.systemChat(`${m.name} doli`);
        this.changed();
      }
    }
  }

  // ───────────────────────── intents ─────────────────────────

  handle(clientId: string, msg: ClientMsg) {
    if (this.destroyed) return;
    const m = this.members.get(clientId);
    if (!m) return;
    const isHost = clientId === this.opts.hostClientId;
    const err = (message: string) => this.sendTo(m, { t: 'error', message });
    switch (msg.t) {
      case 'sit': {
        const seat = msg.seat;
        if (![0, 1, 2, 3].includes(seat)) return;
        const owner = this.seats[seat];
        const ownerM = owner ? this.members.get(owner) : null;
        if (owner && owner !== clientId && ownerM?.connected) return err('Ky vend është i zënë');
        if (owner && owner !== clientId && ownerM) {
          // taking over the seat of a disconnected player
          ownerM.seat = null;
          if (!ownerM.connected) this.members.delete(owner);
        }
        if (this.stage === 'game' && m.seat !== null) return err('Je duke luajtur tashmë');
        if (m.seat !== null) this.seats[m.seat] = null;
        this.seats[seat] = clientId;
        m.seat = seat;
        this.changed();
        return;
      }
      case 'stand':
        if (this.stage !== 'lobby' || m.seat === null) return;
        this.seats[m.seat] = null;
        m.seat = null;
        this.changed();
        return;
      case 'play':
        if (m.seat === null || !this.game) return;
        return this.act({ type: 'PLAY_CARD', seat: m.seat, cardId: String(msg.cardId) }, m);
      case 'cut':
        if (m.seat === null || !this.game) return;
        return this.act({ type: 'CUT', seat: m.seat, position: Number(msg.position) }, m);
      case 'chat': {
        const text = String(msg.text ?? '')
          .trim()
          .slice(0, 200);
        if (!text) return;
        this.pushChat({ id: ++this.chatSeq, name: m.name, seat: m.seat, text, ts: Date.now() });
        this.changed();
        return;
      }
      case 'react': {
        const emoji = String(msg.emoji ?? '').slice(0, 8);
        if (!emoji) return;
        this.broadcastRaw({ t: 'react', reaction: { id: ++this.reactSeq, seat: m.seat, name: m.name, emoji } });
        return;
      }
      case 'ping':
        return;
      case 'start':
        if (!isHost || this.stage !== 'lobby') return;
        this.game = newGame({ seed: randomSeed(), target: this.settings.target, eventSeq: this.game?.eventSeq ?? 0 });
        this.stage = 'game';
        this.systemChat('Loja filloi!');
        this.changed();
        return;
      case 'nextRound':
        if (!isHost || !this.game) return;
        return this.act({ type: 'NEXT_ROUND' }, m);
      case 'newGame':
        if (!isHost || !this.game || this.game.phase !== 'gameOver') return;
        this.game = newGame({ seed: randomSeed(), target: this.settings.target, eventSeq: this.game?.eventSeq ?? 0 });
        this.changed();
        return;
      case 'toLobby':
        if (!isHost) return;
        this.game = null;
        this.stage = 'lobby';
        // forget players that are gone
        for (const x of [...this.members.values()]) {
          if (!x.connected) {
            if (x.seat !== null) this.seats[x.seat] = null;
            this.members.delete(x.clientId);
          }
        }
        this.changed();
        return;
      case 'settings': {
        if (!isHost) return;
        const s = msg.settings;
        if (s.botLevel && ['easy', 'medium', 'hard'].includes(s.botLevel)) this.settings.botLevel = s.botLevel;
        if (typeof s.showPlayed === 'boolean') this.settings.showPlayed = s.showPlayed;
        if (s.botSpeed && s.botSpeed in BOT_DELAY) this.settings.botSpeed = s.botSpeed;
        this.changed();
        return;
      }
      case 'hello':
        return;
    }
  }

  private act(action: GameAction, m: Member | null) {
    if (!this.game) return;
    const problem = validate(this.game, action);
    if (problem) {
      if (m) this.sendTo(m, { t: 'error', message: problem });
      return;
    }
    this.game = reducer(this.game, action);
    this.changed();
  }

  // ───────────────────────── bots ─────────────────────────

  isBotSeat(seat: Seat): boolean {
    const owner = this.seats[seat];
    if (!owner) return true;
    const m = this.members.get(owner);
    return !m || !m.connected;
  }

  private scheduleBot() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    const g = this.game;
    if (!g || this.destroyed) return;
    let seat: Seat | null = null;
    if (g.phase === 'cut') seat = cutterOf(g.dealer);
    else if (g.phase === 'play') seat = g.turn;
    if (seat === null || !this.isBotSeat(seat)) return;
    const [lo, hi] = this.botDelay ?? BOT_DELAY[this.settings.botSpeed ?? 'normal'];
    // give people time to see what just happened before the next card lands
    let extra = 0;
    if (!this.botDelay) {
      for (const e of g.events) {
        if (e.type === 'capture') extra = Math.max(extra, e.basra ? 1900 : 900); // capture sweep / BASTER!
        if (e.type === 'deal') extra = Math.max(extra, 900); // new cards being dealt
        if (e.type === 'cut') extra = Math.max(extra, 1200); // table cards just turned up
      }
    }
    const delay = lo + Math.random() * (hi - lo) + extra;
    const seq = g.eventSeq;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      const cur = this.game;
      if (!cur || cur.eventSeq !== seq || !this.isBotSeat(seat!)) return;
      if (cur.phase === 'cut') this.act({ type: 'CUT', seat: seat!, position: chooseCut() }, null);
      else {
        const view = makeView(cur, seat, true);
        this.act({ type: 'PLAY_CARD', seat: seat!, cardId: chooseCard(view, this.settings.botLevel) }, null);
      }
    }, delay);
  }

  // ───────────────────────── views & sending ─────────────────────────

  private seatViews(): RoomView['seats'] {
    return this.seats.map((owner, i): SeatView => {
      const m = owner ? this.members.get(owner) : null;
      if (!m) {
        return { name: this.stage === 'game' ? BOT_NAMES[i] : null, bot: this.stage === 'game', away: false, host: false };
      }
      return {
        name: m.name,
        bot: !m.connected && this.stage === 'game',
        away: !m.connected,
        host: m.clientId === this.opts.hostClientId,
      };
    }) as RoomView['seats'];
  }

  roomView(clientId: string): RoomView {
    const m = this.members.get(clientId)!;
    return {
      code: this.code,
      stage: this.stage,
      seats: this.seatViews(),
      you: { clientId, name: m.name, seat: m.seat, isHost: clientId === this.opts.hostClientId },
      spectators: [...this.members.values()].filter((x) => x.seat === null && x.connected).map((x) => x.name),
      settings: { ...this.settings },
      game: this.game ? makeView(this.game, m.seat, this.settings.showPlayed) : null,
      chat: this.chat,
      hostVersion: APP_VERSION,
    };
  }

  private sendTo(m: Member, msg: HostMsg) {
    if (m.clientId === this.opts.hostClientId) this.localListeners.forEach((l) => l(msg));
    else if (m.connected) m.conn?.send(msg);
  }

  private broadcastRaw(msg: HostMsg) {
    for (const m of this.members.values()) this.sendTo(m, msg);
  }

  private changed() {
    if (this.destroyed) return;
    for (const m of this.members.values()) {
      if (m.connected) this.sendTo(m, { t: 'room', room: this.roomView(m.clientId) });
    }
    this.scheduleBot();
    this.save();
  }

  private pushChat(c: ChatMsg) {
    this.chat = [...this.chat, c].slice(-40);
  }

  private systemChat(text: string) {
    this.pushChat({ id: ++this.chatSeq, name: '', seat: null, text, ts: Date.now() });
  }

  // ───────────────────────── persistence (host reload) ─────────────────────────

  private save() {
    if (!this.code) return;
    const saved: SavedRoom = {
      code: this.code,
      savedAt: Date.now(),
      hostClientId: this.opts.hostClientId,
      settings: this.settings,
      stage: this.stage,
      game: this.game,
      seats: this.seats.map((id) => {
        const m = id ? this.members.get(id) : null;
        return m ? { name: m.name, clientId: m.clientId } : null;
      }),
      chat: this.chat,
    };
    store.setJSON(SAVE_PREFIX + this.code, saved);
  }

  private restore(saved: SavedRoom) {
    this.settings = saved.settings;
    this.stage = saved.stage;
    this.game = saved.game ? { ...saved.game, events: [] } : null;
    this.chat = saved.chat ?? [];
    this.chatSeq = this.chat.reduce((a, c) => Math.max(a, c.id), 0);
    saved.seats.forEach((s, i) => {
      if (!s) return;
      const seat = i as Seat;
      if (s.clientId === this.opts.hostClientId) {
        this.members.get(s.clientId)!.seat = seat;
      } else {
        // remote players are "away" until they reconnect (bots fill in meanwhile)
        this.members.set(s.clientId, { clientId: s.clientId, name: s.name, seat, conn: null, connected: false, lastSeen: 0, awaySince: Date.now() });
      }
      this.seats[seat] = s.clientId;
    });
    queueMicrotask(() => this.changed());
  }
}
