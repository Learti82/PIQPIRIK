import type { BotLevel } from '../bot/bot';
import type { PlayerView, Seat } from '../engine';

export interface RoomSettings {
  botLevel: BotLevel;
  /** Allow the "Letrat e dalura" panel (off by default – tracking cards is part of the skill) */
  showPlayed: boolean;
  target: number;
}

export interface SeatView {
  name: string | null;
  /** seat currently played by a bot (empty seat or disconnected player) */
  bot: boolean;
  /** a human owns the seat but is disconnected (bot playing for them) */
  away: boolean;
  host: boolean;
}

export interface ChatMsg {
  id: number;
  name: string;
  seat: Seat | null;
  text: string;
  ts: number;
}

export interface RoomView {
  code: string | null;
  stage: 'lobby' | 'game';
  seats: [SeatView, SeatView, SeatView, SeatView];
  you: { clientId: string; name: string; seat: Seat | null; isHost: boolean };
  spectators: string[];
  settings: RoomSettings;
  game: PlayerView | null;
  chat: ChatMsg[];
}

/** Client → host: intents only. The host validates everything. */
export type ClientMsg =
  | { t: 'hello'; name: string; clientId: string }
  | { t: 'sit'; seat: Seat }
  | { t: 'stand' }
  | { t: 'play'; cardId: string }
  | { t: 'cut'; position: number }
  | { t: 'chat'; text: string }
  | { t: 'react'; emoji: string }
  | { t: 'ping'; ts: number }
  // host only
  | { t: 'start' }
  | { t: 'nextRound' }
  | { t: 'newGame' }
  | { t: 'toLobby' }
  | { t: 'settings'; settings: Partial<RoomSettings> };

export interface Reaction {
  id: number;
  seat: Seat | null;
  name: string;
  emoji: string;
}

/** Host → client */
export type HostMsg =
  | { t: 'room'; room: RoomView }
  | { t: 'react'; reaction: Reaction }
  | { t: 'pong'; ts: number }
  | { t: 'error'; message: string; fatal?: boolean };

export const REACTIONS = ['👍', '😂', '😮', '😡', '🔥', '👏', '😭', '🤝'];
export const HEARTBEAT_MS = 3000;
export const DROP_AFTER_MS = 10000;
