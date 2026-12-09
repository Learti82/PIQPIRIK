import type { BotLevel } from '../bot/bot';
import type { PlayerView, Seat } from '../engine';

export type BotSpeed = 'slow' | 'normal' | 'fast';

export const BOT_SPEED_LABEL: Record<BotSpeed, string> = { slow: 'Ngadalë', normal: 'Normale', fast: 'Shpejt' };

/** How long a bot "thinks" before playing, in ms. */
export const BOT_DELAY: Record<BotSpeed, [number, number]> = {
  slow: [2000, 3000],
  normal: [1300, 2000],
  fast: [700, 1100],
};

export interface RoomSettings {
  botLevel: BotLevel;
  /** older saved rooms may not have it → 'normal' */
  botSpeed?: BotSpeed;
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
  /** version of the host's code – the host deals, so its version decides the rules */
  hostVersion: string;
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
  | { t: 'error'; message: string; fatal?: boolean; code?: 'name-taken' };

export const REACTIONS = ['👍', '😂', '😮', '😡', '🔥', '👏', '😭', '🤝'];
export const HEARTBEAT_MS = 3000;
/** No sign of life for this long → the player is "away" and a bot plays for them. */
export const DROP_AFTER_MS = 15000;
/** A nickname can be taken over by a new connection once the old one has been silent this long. */
export const TAKEOVER_SILENCE_MS = 5000;
/** In the lobby, a disconnected player's seat is kept this long before it is freed. */
export const LOBBY_GRACE_MS = 120000;
