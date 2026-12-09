import type { BotLevel } from '../bot/bot';
import { RoomClient } from '../net/client';
import { localTransport } from '../net/localTransport';
import { peerTransport } from '../net/peerTransport';
import type { BotSpeed, RoomSettings } from '../net/protocol';
import { loadSavedRoom, RoomHost } from '../net/room';
import type { RoomConnection } from '../net/room';
import { clientId } from '../net/storage';
import { makeRoomCode, TransportError } from '../net/transport';
import type { TransportFactory } from '../net/transport';

export interface Session {
  kind: 'offline' | 'host' | 'client';
  conn: RoomConnection;
  code: string | null;
  client?: RoomClient;
  host?: RoomHost;
}

const params = () => new URLSearchParams(location.search);
export const isLocalMode = () => params().has('local');
const transport = (): TransportFactory => (isLocalMode() ? localTransport : peerTransport);

export function roomFromUrl(): string | null {
  const r = params().get('room');
  return r ? r.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || null : null;
}

export function setUrlRoom(code: string | null) {
  try {
    const p = params();
    if (code) p.set('room', code);
    else p.delete('room');
    const q = p.toString();
    history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
  } catch {
    /* ignore */
  }
}

export function shareLink(code: string): string {
  const p = new URLSearchParams();
  p.set('room', code);
  if (isLocalMode()) p.set('local', '1');
  return `${location.origin}${location.pathname}?${p.toString()}`;
}

export function startOffline(name: string, botLevel: BotLevel, showPlayed: boolean, botSpeed: BotSpeed = 'normal'): Session {
  const host = new RoomHost({
    code: null,
    hostName: name,
    hostClientId: 'local-player',
    settings: { botLevel, botSpeed, showPlayed, target: 151 },
  });
  const conn = host.localConnection();
  host.startOffline();
  return { kind: 'offline', conn, code: null, host };
}

export async function createRoom(name: string, settings: RoomSettings): Promise<Session> {
  const t = transport();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeRoomCode();
    try {
      const ht = await t.host(code);
      const host = new RoomHost({ code, hostName: name, hostClientId: clientId(), settings, transport: ht });
      const conn = host.localConnection();
      conn.send({ t: 'sit', seat: 0 });
      setUrlRoom(code);
      return { kind: 'host', conn, code, host };
    } catch (e) {
      if (!(e instanceof TransportError && e.code === 'taken')) throw e;
    }
  }
  throw new Error('Nuk u krijua dot dhoma');
}

/** Re-open a room this tab was hosting before a reload. */
export async function resumeHost(name: string, code: string): Promise<Session | null> {
  const saved = loadSavedRoom(code, clientId());
  if (!saved) return null;
  const t = transport();
  // the old registration can linger on the broker for a few seconds after a reload
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const ht = await t.host(code);
      const host = new RoomHost({
        code,
        hostName: name,
        hostClientId: clientId(),
        settings: saved.settings,
        transport: ht,
        restore: saved,
      });
      return { kind: 'host', conn: host.localConnection(), code, host };
    } catch (e) {
      if (!(e instanceof TransportError && e.code === 'taken')) throw e;
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  return null;
}

const JOINED_KEY = 'pishpirik-joined';

/** The room this tab last joined as a player (survives a page reload, not a new tab). */
export function joinedRoom(): string | null {
  try {
    return sessionStorage.getItem(JOINED_KEY);
  } catch {
    return null;
  }
}

export function forgetJoinedRoom() {
  try {
    sessionStorage.removeItem(JOINED_KEY);
  } catch {
    /* ignore */
  }
}

export async function joinRoom(name: string, code: string): Promise<Session> {
  const client = new RoomClient(transport(), code, name, clientId());
  await client.connect();
  setUrlRoom(code);
  try {
    sessionStorage.setItem(JOINED_KEY, code);
  } catch {
    /* ignore */
  }
  return { kind: 'client', conn: client, code, client };
}

export function errorText(e: unknown): string {
  if (e instanceof TransportError) {
    switch (e.code) {
      case 'not-found':
        return 'Dhoma nuk u gjet. Kontrollo kodin (hosti duhet ta ketë faqen hapur).';
      case 'taken':
        return 'Ky kod dhome është i zënë.';
      case 'timeout':
        return 'Lidhja zgjati shumë. Kontrollo internetin dhe provo përsëri.';
      default:
        return 'Problem me rrjetin. Provo përsëri.';
    }
  }
  return e instanceof Error ? e.message : String(e);
}
