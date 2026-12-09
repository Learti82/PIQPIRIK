import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostMsg, RoomView } from './protocol';
import { RoomClient } from './client';
import { memoryTransport } from './memoryTransport';
import { RoomHost } from './room';
import type { RoomConnection } from './room';

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 3000) {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await wait(5);
  }
}

function track(conn: RoomConnection) {
  const state: { room: RoomView | null; errors: string[] } = { room: null, errors: [] };
  conn.subscribe((m: HostMsg) => {
    if (m.t === 'room') state.room = m.room;
    if (m.t === 'error') state.errors.push(m.message);
  });
  return state;
}

RoomClient.nameRetryDelayMs = 30;
const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((f) => f());
});

async function setup() {
  const tr = memoryTransport();
  const hostT = await tr.host('ABCDE');
  const host = new RoomHost({
    code: 'ABCDE',
    hostName: 'Host',
    hostClientId: 'h',
    settings: { botLevel: 'easy', showPlayed: false, target: 151 },
    transport: hostT,
    botDelay: [0, 0],
  });
  cleanups.push(() => host.destroy());
  const hostConn = host.localConnection();
  const hs = track(hostConn);
  const clients: { c: RoomClient; s: ReturnType<typeof track> }[] = [];
  for (const name of ['Ana', 'Bledi', 'Cima']) {
    const c = new RoomClient(tr, 'ABCDE', name, 'id-' + name);
    await c.connect();
    cleanups.push(() => c.leave());
    clients.push({ c, s: track(c) });
  }
  await until(() => clients.every((x) => x.s.room !== null));
  return { tr, host, hostConn, hs, clients };
}

describe('room host/client', () => {
  it('lobby: seats, start, hidden information', async () => {
    const { hostConn, hs, clients } = await setup();
    hostConn.send({ t: 'sit', seat: 0 });
    clients.forEach(({ c }, i) => c.send({ t: 'sit', seat: (i + 1) as 1 | 2 | 3 }));
    await until(() => hs.room!.seats.every((s) => s.name));
    // seat already taken
    clients[0].c.send({ t: 'sit', seat: 0 });
    await until(() => clients[0].s.errors.length > 0);
    // only the host can start
    clients[0].c.send({ t: 'start' });
    await wait(20);
    expect(hs.room!.stage).toBe('lobby');
    hostConn.send({ t: 'start' });
    await until(() => clients.every((x) => x.s.room?.game != null));

    // cut by whoever is the cutter
    const g0 = hs.room!.game!;
    const all = [{ conn: hostConn as RoomConnection, s: hs }, ...clients.map((x) => ({ conn: x.c as RoomConnection, s: x.s }))];
    const bySeat = (seat: number) => all.find((x) => x.s.room!.you.seat === seat)!;
    bySeat(g0.cutter).conn.send({ t: 'cut', position: 20 });
    await until(() => all.every((x) => x.s.room!.game!.phase === 'play'));

    for (const x of all) {
      const g = x.s.room!.game!;
      expect(g.myHand).toHaveLength(6);
      expect(g.handCounts).toEqual([6, 6, 6, 6]);
      expect(g.pile.filter((c) => c === null)).toHaveLength(3); // face-down cards hidden
      expect(g.played).toBeNull(); // panel disabled
      expect(JSON.stringify(x.s.room)).not.toContain('"deck"');
    }
    // hands are disjoint and nobody sees another's cards
    const ids = all.flatMap((x) => x.s.room!.game!.myHand.map((c) => c.id));
    expect(new Set(ids).size).toBe(24);

    // out-of-turn play is rejected
    const g = hs.room!.game!;
    const notTurn = bySeat((g.turn + 1) % 4);
    notTurn.conn.send({ t: 'play', cardId: notTurn.s.room!.game!.myHand[0].id });
    await until(() => notTurn.s.errors.includes('Nuk është radha jote'));
    // a card you don't hold is rejected
    const turn = bySeat(g.turn);
    turn.conn.send({ t: 'play', cardId: notTurn.s.room!.game!.myHand[0].id });
    await until(() => turn.s.errors.includes('Nuk e ke këtë letër'));
    // a legal play goes through
    turn.conn.send({ t: 'play', cardId: turn.s.room!.game!.myHand[0].id });
    await until(() => hs.room!.game!.handCounts[g.turn] === 5);
  });

  it('empty seats become bots; disconnect → bot plays; rejoin by nickname reclaims seat', async () => {
    const { tr, hostConn, hs, clients } = await setup();
    hostConn.send({ t: 'sit', seat: 0 });
    clients[0].c.send({ t: 'sit', seat: 1 });
    await until(() => hs.room!.seats[1].name === 'Ana');
    hostConn.send({ t: 'start' });
    await until(() => hs.room!.stage === 'game');
    expect(hs.room!.seats[2].bot).toBe(true);
    expect(hs.room!.seats[3].bot).toBe(true);

    // Ana drops
    clients[0].c.leave();
    await until(() => hs.room!.seats[1].away);
    expect(hs.room!.seats[1].bot).toBe(true);

    // play the game forward: host plays its own cards, bots do the rest
    const drive = async (until_: () => boolean) => {
      const t = Date.now();
      while (!until_() && Date.now() - t < 5000) {
        const g = hs.room!.game!;
        if (g.phase === 'cut' && g.cutter === 0) hostConn.send({ t: 'cut', position: 20 });
        if (g.phase === 'play' && g.turn === 0 && g.myHand.length) hostConn.send({ t: 'play', cardId: g.myHand[0].id });
        await wait(3);
      }
    };
    await drive(() => (hs.room!.game!.handCounts[1] ?? 6) <= 4);
    expect(hs.room!.game!.handCounts[1]).toBeLessThanOrEqual(4);

    // Ana comes back from a different tab (new clientId) with the same nickname
    const ana2 = new RoomClient(tr, 'ABCDE', 'ana', 'id-new');
    await ana2.connect();
    cleanups.push(() => ana2.leave());
    const s2 = track(ana2);
    await until(() => s2.room !== null);
    expect(s2.room!.you.seat).toBe(1);
    expect(hs.room!.seats[1].bot).toBe(false);
    expect(s2.room!.game!.myHand.length).toBe(hs.room!.game!.handCounts[1]);

    // a different person can't steal a connected nickname
    const imp = new RoomClient(tr, 'ABCDE', 'Bledi', 'id-imp');
    await expect(imp.connect()).rejects.toThrow('i zënë');
  });

  it('reconnecting while the host still holds the old link keeps the seat (lobby and game)', async () => {
    const { tr, hostConn, hs, clients } = await setup();
    clients[0].c.send({ t: 'sit', seat: 1 });
    await until(() => hs.room!.seats[1].name === 'Ana');
    // same tab opens a new link before the host noticed the old one died
    const again = new RoomClient(tr, 'ABCDE', 'Ana', 'id-Ana');
    await again.connect();
    cleanups.push(() => again.leave());
    const s = track(again);
    await until(() => s.room !== null);
    expect(s.room!.you.seat).toBe(1);
    expect(hs.room!.seats[1]).toMatchObject({ name: 'Ana', away: false });

    hostConn.send({ t: 'sit', seat: 0 });
    hostConn.send({ t: 'start' });
    await until(() => s.room?.stage === 'game');
    const again2 = new RoomClient(tr, 'ABCDE', 'Ana', 'id-Ana');
    await again2.connect();
    cleanups.push(() => again2.leave());
    const s2 = track(again2);
    await until(() => s2.room?.game != null);
    expect(s2.room!.you.seat).toBe(1);
    expect(hs.room!.seats[1].bot).toBe(false);
  });

  it('lobby: a short disconnect keeps the seat; coming back restores it', async () => {
    const { tr, hs, clients } = await setup();
    clients[1].c.send({ t: 'sit', seat: 3 });
    await until(() => hs.room!.seats[3].name === 'Bledi');
    clients[1].c.leave();
    await until(() => hs.room!.seats[3].away);
    expect(hs.room!.seats[3].name).toBe('Bledi');
    // back from another tab with the same nickname
    const b = new RoomClient(tr, 'ABCDE', 'Bledi', 'id-other-tab');
    await b.connect();
    cleanups.push(() => b.leave());
    const sb = track(b);
    await until(() => sb.room !== null);
    expect(sb.room!.you.seat).toBe(3);
    expect(hs.room!.seats[3].away).toBe(false);
  });

  it('a nickname whose old link went silent can be taken over (page reloaded elsewhere)', async () => {
    const { tr, hs, clients } = await setup();
    clients[2].c.send({ t: 'sit', seat: 2 });
    await until(() => hs.room!.seats[2].name === 'Cima');
    // the old page is frozen: it stops talking but the link is not closed
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 6000);
      const c = new RoomClient(tr, 'ABCDE', 'Cima', 'id-new-tab');
      await c.connect();
      cleanups.push(() => c.leave());
      const sc = track(c);
      await until(() => sc.room !== null);
      expect(sc.room!.you.seat).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('host waking up from a frozen tab does not drop everybody', async () => {
    const { host, hs, clients } = await setup();
    clients[0].c.send({ t: 'sit', seat: 1 });
    await until(() => hs.room!.seats[1].name === 'Ana');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 60000); // host phone was locked for a minute
      (host as unknown as { checkHeartbeats(): void }).checkHeartbeats();
      expect(hs.room!.seats[1].away).toBe(false);
      expect(hs.room!.spectators).toContain('Bledi');
    } finally {
      vi.useRealTimers();
    }
  });

  it('client reconnects automatically when the link drops', async () => {
    const { tr, hs, clients } = await setup();
    clients[0].c.send({ t: 'sit', seat: 2 });
    await until(() => hs.room!.seats[2].name === 'Ana');
    const statuses: string[] = [];
    clients[0].c.onStatus((s) => statuses.push(s));
    tr.kill('ABCDE');
    await until(() => statuses.includes('reconnecting'));
    await until(() => clients[0].c.status === 'connected', 5000);
    await until(() => clients[0].s.room!.you.seat === null || clients[0].s.room!.you.seat === 2);
  });

  it('a new game keeps counting events (so the table keeps animating after game 1)', async () => {
    const host = new RoomHost({
      code: null,
      hostName: 'Solo',
      hostClientId: 'solo',
      settings: { botLevel: 'easy', showPlayed: false, target: 1 }, // first round ends the match
      botDelay: [0, 0],
    });
    cleanups.push(() => host.destroy());
    const conn = host.localConnection();
    const s = track(conn);
    host.startOffline();
    const t = Date.now();
    while (s.room!.game!.phase !== 'gameOver' && Date.now() - t < 5000) {
      const g = s.room!.game!;
      if (g.phase === 'cut' && g.cutter === 0) conn.send({ t: 'cut', position: 20 });
      if (g.phase === 'play' && g.turn === 0) conn.send({ t: 'play', cardId: g.myHand[0].id });
      await wait(2);
    }
    expect(s.room!.game!.phase).toBe('gameOver');
    const before = s.room!.game!.eventSeq;
    conn.send({ t: 'newGame' });
    await until(() => s.room!.game!.phase === 'cut');
    expect(s.room!.game!.scores).toEqual([0, 0]);
    expect(s.room!.game!.eventSeq).toBeGreaterThanOrEqual(before);
    // and it goes on growing in the new game
    await until(() => s.room!.game!.phase === 'play' || s.room!.game!.cutter === 0);
    if (s.room!.game!.phase === 'cut') conn.send({ t: 'cut', position: 20 });
    await until(() => s.room!.game!.phase === 'play');
    expect(s.room!.game!.eventSeq).toBeGreaterThan(before);
  });

  it('bot speed can be changed by the host only', async () => {
    const { hostConn, hs, clients } = await setup();
    clients[0].c.send({ t: 'settings', settings: { botSpeed: 'fast' } });
    await wait(20);
    expect(hs.room!.settings.botSpeed ?? 'normal').toBe('normal');
    hostConn.send({ t: 'settings', settings: { botSpeed: 'slow' } });
    await until(() => hs.room!.settings.botSpeed === 'slow');
  });

  it('offline: plays a whole round against 3 bots with no network', async () => {
    const host = new RoomHost({
      code: null,
      hostName: 'Solo',
      hostClientId: 'solo',
      settings: { botLevel: 'hard', showPlayed: true, target: 151 },
      botDelay: [0, 0],
    });
    cleanups.push(() => host.destroy());
    const conn = host.localConnection();
    const s = track(conn);
    host.startOffline();
    const t = Date.now();
    while (s.room!.game!.phase !== 'roundEnd' && Date.now() - t < 5000) {
      const g = s.room!.game!;
      if (g.phase === 'cut' && g.cutter === 0) conn.send({ t: 'cut', position: 30 });
      if (g.phase === 'play' && g.turn === 0) conn.send({ t: 'play', cardId: g.myHand[0].id });
      await wait(2);
    }
    const g = s.room!.game!;
    expect(g.phase).toBe('roundEnd');
    expect(g.history).toHaveLength(1);
    expect(g.roundCaptured![0].length + g.roundCaptured![1].length).toBe(52);
  });
});
