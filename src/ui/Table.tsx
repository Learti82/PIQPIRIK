import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { basraPoints, RANKS, SUITS } from '../engine';
import type { Card, PlayerView, Seat, Team } from '../engine';
import { MAX_CUT, MIN_CUT } from '../engine/rules';
import type { Reaction, RoomView } from '../net/protocol';
import { REACTIONS } from '../net/protocol';
import type { RoomConnection } from '../net/room';
import type { ClientStatus } from '../net/client';
import { CardLabel, CardView, SUIT_CHAR } from './Card';
import { CapturedPile } from './CapturedPile';
import { ChatPanel } from './Chat';
import { BasraChip, Button, Modal, TEAM_TEXT, teamLabel } from './common';
import { SettingsPanel } from './Lobby';
import { GameOver, RoundSummary } from './RoundSummary';
import { RulesText } from './Rules';
import { APP_VERSION } from '../version';

/** Relative position on screen: 0 bottom (me), 1 right, 2 top (partner), 3 left. Play goes to the right. */
type Pos = 0 | 1 | 2 | 3;
const FROM: Record<Pos, [string, string]> = {
  0: ['0px', '38vh'],
  1: ['42vw', '0px'],
  2: ['0px', '-38vh'],
  3: ['-42vw', '0px'],
};

/** Stable pseudo-random tilt for a card so the pile looks hand-made. */
function tilt(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 17) - 8) * 1.2;
}

interface CaptureFx {
  key: number;
  seat: Seat;
  card: Card;
  taken: (Card | null)[];
  basra: number;
  sweeping: boolean;
}

function useTableFx(g: PlayerView) {
  const lastSeq = useRef(g.eventSeq);
  const [capture, setCapture] = useState<CaptureFx | null>(null);
  const [baster, setBaster] = useState<{ key: number; seat: Seat; points: number; cancels: boolean } | null>(null);
  const [placed, setPlaced] = useState<{ seat: Seat; cardId: string } | null>(null);
  const [dealKey, setDealKey] = useState(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  /** setTimeout that forgets itself once it has run (no pile-up over long sessions) */
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  };

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (g.eventSeq < lastSeq.current) {
      // the counter started over (a new game on a host with older code): start fresh
      lastSeq.current = g.eventSeq - g.events.length;
      setCapture(null);
      setBaster(null);
      setPlaced(null);
    }
    const fresh = g.events.filter((e) => e.seq > lastSeq.current);
    if (g.eventSeq > lastSeq.current) lastSeq.current = g.eventSeq;
    for (const e of fresh) {
      if (e.type === 'place') setPlaced({ seat: e.seat, cardId: e.card.id });
      if (e.type === 'deal') setDealKey((k) => k + 1);
      if (e.type === 'capture') {
        const key = e.seq;
        setPlaced({ seat: e.seat, cardId: e.card.id });
        setCapture({ key, seat: e.seat, card: e.card, taken: e.taken, basra: e.basra, sweeping: false });
        later(() => setCapture((c) => (c && c.key === key ? { ...c, sweeping: true } : c)), 650);
        later(() => setCapture((c) => (c && c.key === key ? null : c)), 1100);
        if (e.basra) {
          setBaster({ key, seat: e.seat, points: e.basra, cancels: e.cancels });
          later(() => setBaster((b) => (b && b.key === key ? null : b)), 1900);
          try {
            navigator.vibrate?.([60, 40, 120]);
          } catch {
            /* ignore */
          }
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.eventSeq, g.events]);

  return { capture, baster, placed, dealKey };
}

function SeatBadge({
  seat,
  pos,
  room,
  g,
  reactions,
}: {
  seat: Seat;
  pos: Pos;
  room: RoomView;
  g: PlayerView;
  reactions: Reaction[];
}) {
  const s = room.seats[seat];
  const team = (seat % 2) as Team;
  const isTurn = (g.phase === 'play' && g.turn === seat) || (g.phase === 'cut' && g.cutter === seat);
  const count = g.handCounts[seat];
  const vertical = pos === 1 || pos === 3;
  const myReactions = reactions.filter((r) => r.seat === seat);
  return (
    <div className={`relative flex items-center gap-1.5 ${vertical ? 'flex-col' : 'flex-row'}`}>
      <div
        className={`relative flex ${vertical ? 'max-w-[19vw]' : 'max-w-[40vw]'} flex-col items-center rounded-xl border bg-black/40 px-1.5 py-1 ${isTurn ? 'turn-ring border-yellow-300' : 'border-white/15'}`}
      >
        <span className={`max-w-full truncate text-xs font-semibold sm:text-sm ${TEAM_TEXT[team]}`}>{s.name ?? 'Bot'}</span>
        <span className="flex flex-wrap items-center justify-center gap-x-1 text-center text-[10px] leading-tight text-white/60">
          {g.dealer === seat && <span className="rounded bg-yellow-400 px-1 font-bold text-slate-900">D</span>}
          {s.away ? <span className="text-red-300">jashtë · bot</span> : s.bot ? <span>bot</span> : null}
          <span>{count === 1 ? '1 letër' : `${count} letra`}</span>
        </span>
      </div>
      <div className={`flex ${vertical ? 'flex-col' : 'flex-row'}`}>
        {Array.from({ length: count }).map((_, i) => (
          <CardView
            key={i}
            card={null}
            size="sm"
            style={vertical ? { marginTop: i ? 'calc(var(--card-sm) * -1.05)' : 0 } : { marginLeft: i ? 'calc(var(--card-sm) * -0.7)' : 0 }}
          />
        ))}
      </div>
      {myReactions.map((r) => (
        <span key={r.id} className="float-up pointer-events-none absolute -top-6 left-1/2 z-30 -translate-x-1/2 text-3xl">
          {r.emoji}
        </span>
      ))}
    </div>
  );
}

function Pile({ g, fx, posOf }: { g: PlayerView; fx: ReturnType<typeof useTableFx>; posOf: (s: Seat) => Pos }) {
  const cap = fx.capture;
  const cards = cap ? [...cap.taken, cap.card] : g.pile;
  const shown = cards.slice(-4);
  const hiddenBelow = cards.length - shown.length;
  const sweepTo = cap ? FROM[posOf(cap.seat)] : null;
  const top = cards[cards.length - 1];
  return (
    <div className="relative flex flex-col items-center gap-1">
      <div
        className={`relative ${cap?.sweeping ? 'sweep' : ''}`}
        style={{ width: 'calc(var(--card-md) * 1.3)', height: 'calc(var(--card-md) * 1.4)', ...(sweepTo ? ({ '--sx': sweepTo[0], '--sy': sweepTo[1] } as CSSProperties) : {}) }}
      >
        {cards.length === 0 && (
          <div className="absolute inset-0 m-auto flex items-center justify-center rounded-lg border-2 border-dashed border-white/25 text-center text-xs text-white/40" style={{ width: 'var(--card-md)', height: 'calc(var(--card-md) * 1.4)' }}>
            Tavolina bosh
          </div>
        )}
        {hiddenBelow > 0 &&
          Array.from({ length: Math.min(hiddenBelow, 3) }).map((_, i) => (
            <CardView key={'b' + i} card={null} size="md" className="absolute left-0 right-0 m-auto" style={{ top: -i * 2, transform: `rotate(${(i - 1) * 4}deg)` }} />
          ))}
        {shown.map((c, i) => {
          const isTop = i === shown.length - 1;
          const id = c?.id ?? `fd${i}`;
          const anim = isTop && c && fx.placed?.cardId === c.id;
          const from = anim ? FROM[posOf(fx.placed!.seat)] : null;
          const offset = (i - (shown.length - 1)) * 9;
          return (
            <CardView
              key={id + (anim ? '-a' : '')}
              card={c}
              size="md"
              className={`absolute left-0 right-0 m-auto ${anim ? 'fly-in' : ''}`}
              style={
                {
                  top: 0,
                  marginLeft: 'auto',
                  translate: `${offset}px ${-offset / 3}px`,
                  rotate: c ? `${tilt(c.id)}deg` : '0deg',
                  '--fx': from?.[0],
                  '--fy': from?.[1],
                } as CSSProperties
              }
            />
          );
        })}
      </div>
      <div className="whitespace-nowrap rounded-full bg-black/40 px-2.5 py-0.5 text-[11px] text-white/80">
        Në tavolinë: <b>{cards.length}</b>
        {top && (
          <>
            {' '}
            · sipër <CardLabel card={top} />
          </>
        )}
      </div>
    </div>
  );
}

function CutPanel({ g, room, conn, me }: { g: PlayerView; room: RoomView; conn: RoomConnection; me: Seat | null }) {
  const [pos, setPos] = useState(26);
  const [sent, setSent] = useState(false);
  if (me !== g.cutter) {
    return (
      <div className="rounded-xl bg-black/40 px-4 py-3 text-center text-sm">
        <span className="animate-pulse">{room.seats[g.cutter].name ?? 'Boti'} po pret letrat…</span>
        <p className="mt-1 text-xs text-white/50">Diler: {room.seats[g.dealer].name ?? 'Bot'}</p>
      </div>
    );
  }
  return (
    <div className="pop flex w-[min(90vw,340px)] flex-col items-center gap-3 rounded-2xl border border-yellow-400/50 bg-black/60 p-4">
      <p className="font-semibold text-yellow-300">Prit letrat</p>
      <div className="flex items-end gap-3">
        <div className="flex flex-col items-center">
          <div className="relative" style={{ height: 50, width: 40 }}>
            {Array.from({ length: Math.ceil(pos / 6) }).map((_, i) => (
              <CardView key={i} card={null} size="xs" className="absolute" style={{ bottom: i * 3, left: 6 }} />
            ))}
          </div>
          <span className="text-xs text-white/70">{pos} për ty</span>
        </div>
        <div className="flex flex-col items-center">
          <div className="relative" style={{ height: 50, width: 40 }}>
            {Array.from({ length: Math.ceil((52 - pos) / 6) }).map((_, i) => (
              <CardView key={i} card={null} size="xs" className="absolute" style={{ bottom: i * 3, left: 6 }} />
            ))}
          </div>
          <span className="text-xs text-white/70">{52 - pos} te dileri</span>
        </div>
      </div>
      <input type="range" min={MIN_CUT} max={MAX_CUT} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="w-full" />
      <Button
        disabled={sent}
        onClick={() => {
          setSent(true);
          conn.send({ t: 'cut', position: pos });
        }}
      >
        Prit
      </Button>
      <p className="text-center text-[11px] text-white/50">
        Nga fundi i pjesës tënde: 1 letër e hapur + 3 të mbyllura në tavolinë, dhe 1 e hapur shkon te dileri. Xhandari (J) nuk
        hapet kurrë – kthehet në pako pa u parë.
      </p>
    </div>
  );
}

function PlayedPanel({ g }: { g: PlayerView }) {
  const played = new Set((g.played ?? []).map((p) => p.card.id));
  if (g.tableCard) played.add(g.tableCard.id);
  return (
    <div>
      <p className="mb-2 text-xs text-white/60">Letrat e hapura këtë raund (të luajtura + letra e tavolinës).</p>
      <table className="w-full text-center text-sm">
        <tbody>
          {SUITS.map((s) => (
            <tr key={s}>
              <td className={`pr-1 text-lg ${s === 'H' || s === 'D' ? 'text-red-500' : ''}`}>{SUIT_CHAR[s]}</td>
              {RANKS.map((r) => (
                <td key={r} className={`px-0.5 py-0.5 ${played.has(r + s) ? 'text-white/20 line-through' : 'font-semibold'}`}>
                  {r}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-white/50">
        Xhandarë (J) të dalur: {[...played].filter((id) => id.startsWith('J')).length}/4
      </p>
    </div>
  );
}

export function Table({
  room,
  conn,
  reactions,
  status,
  onLeave,
  offline,
}: {
  room: RoomView;
  conn: RoomConnection;
  reactions: Reaction[];
  status: ClientStatus;
  onLeave: () => void;
  offline: boolean;
}) {
  const g = room.game!;
  const me = room.you.seat;
  const base = me ?? 0;
  const posOf = (seat: Seat) => ((seat - base + 4) % 4) as Pos;
  const seatAt = (pos: Pos) => ((base + pos) % 4) as Seat;
  const fx = useTableFx(g);
  const [panel, setPanel] = useState<null | 'menu' | 'chat' | 'played' | 'scores'>(null);
  const [emojiBar, setEmojiBar] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [seenChat, setSeenChat] = useState(room.chat.length ? room.chat[room.chat.length - 1].id : 0);
  const [showEnd, setShowEnd] = useState(g.phase === 'roundEnd' || g.phase === 'gameOver');
  const myTurn = g.phase === 'play' && me !== null && g.turn === me;
  const myTeam = me === null ? null : ((me % 2) as Team);

  // clear the optimistic "pending" card when the state moves on
  useEffect(() => setPending(null), [g.eventSeq]);

  // let the last capture play out before the round summary pops up
  useEffect(() => {
    if (g.phase === 'roundEnd' || g.phase === 'gameOver') {
      const t = setTimeout(() => setShowEnd(true), 1500);
      return () => clearTimeout(t);
    }
    setShowEnd(false);
  }, [g.phase, g.round]);

  // buzz when it becomes my turn
  useEffect(() => {
    if (myTurn) {
      try {
        navigator.vibrate?.(40);
      } catch {
        /* ignore */
      }
    }
  }, [myTurn]);

  useEffect(() => {
    if (panel === 'chat' && room.chat.length) setSeenChat(room.chat[room.chat.length - 1].id);
  }, [panel, room.chat]);
  const unread = room.chat.filter((c) => c.id > seenChat && c.name).length;

  const play = (card: Card) => {
    if (!myTurn || pending) return;
    setPending(card.id);
    conn.send({ t: 'play', cardId: card.id });
  };

  const roundPoints = (t: Team) => g.knownPoints[t] + g.basras.filter((b) => b.team === t).reduce((a, b) => a + basraPoints(b), 0);
  const turnName = room.seats[g.turn].name ?? 'Bot';

  const ScorePill = ({ t }: { t: Team }) => (
    <button
      onClick={() => setPanel('scores')}
      className={`flex flex-col items-center rounded-xl border px-2.5 py-0.5 leading-tight ${t === 0 ? 'border-sky-400/40 bg-sky-500/15' : 'border-amber-400/40 bg-amber-500/15'}`}
    >
      <span className={`text-[10px] font-semibold uppercase ${TEAM_TEXT[t]}`}>
        {teamLabel(t)}
        {myTeam === t ? ' · ju' : ''}
      </span>
      <span className="text-lg font-bold tabular-nums">{g.scores[t]}</span>
      <span className="text-[10px] text-white/60 tabular-nums">
        +{roundPoints(t)} · {g.capturedCounts[t]} letra
      </span>
    </button>
  );

  const hand = me !== null ? g.myHand : [];

  return (
    <div className="felt fixed inset-0 grid grid-rows-[auto_auto_1fr_auto] overflow-hidden select-none">
      {/* ── top bar ── */}
      <div className="flex items-center justify-between gap-2 bg-black/30 px-2 py-1">
        <button onClick={() => setPanel('menu')} className="rounded-lg px-2 py-1 text-xl hover:bg-white/10" aria-label="Menyja">
          ☰
        </button>
        <div className="flex items-center gap-2">
          <ScorePill t={0} />
          <div className="hidden flex-col items-center text-[10px] text-white/60 sm:flex">
            <span>Raundi {g.round}</span>
            <span>deri {g.target}</span>
          </div>
          <ScorePill t={1} />
        </div>
        <div className="flex items-center">
          {room.settings.showPlayed && (
            <button onClick={() => setPanel('played')} className="rounded-lg px-2 py-1 text-lg hover:bg-white/10" title="Letrat e dalura" aria-label="Letrat e dalura">
              🂠
            </button>
          )}
          {!offline && (
            <button onClick={() => setPanel('chat')} className="relative rounded-lg px-2 py-1 text-xl hover:bg-white/10" aria-label="Biseda">
              💬
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-500 px-1.5 text-[10px] font-bold">{unread}</span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* ── partner ── */}
      <div className="flex justify-center pt-1">
        <SeatBadge seat={seatAt(2)} pos={2} room={room} g={g} reactions={reactions} />
      </div>

      {/* ── middle ── */}
      <div className="grid min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-0.5 px-1">
        <SeatBadge seat={seatAt(3)} pos={3} room={room} g={g} reactions={reactions} />
        <div className="relative flex h-full min-h-0 flex-col items-center justify-center gap-2">
          {g.phase !== 'cut' && (
            <>
              {/* captured piles: ours at the bottom-left, theirs at the top-right */}
              <div className="pointer-events-none absolute bottom-1 left-1 z-10">
                <CapturedPile team={(base % 2) as Team} count={g.capturedCounts[base % 2]} basras={g.basras} mine={me !== null} />
              </div>
              <div className="pointer-events-none absolute right-1 top-1 z-10">
                <CapturedPile team={((base + 1) % 2) as Team} count={g.capturedCounts[(base + 1) % 2]} basras={g.basras} mine={false} flip />
              </div>
            </>
          )}
          {g.phase === 'cut' ? (
            <CutPanel key={g.round} g={g} room={room} conn={conn} me={me} />
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-6">
              {/* deck + dealer's last card */}
              <div className="flex flex-col items-center gap-1">
                <div className="relative" style={{ width: 'var(--card-sm)', height: 'calc(var(--card-sm) * 1.4 + 6px)' }}>
                  {g.deckCount > 0 ? (
                    [0, 1, 2].map((i) => <CardView key={i} card={null} size="sm" className="absolute" style={{ bottom: i * 3 }} />)
                  ) : (
                    <div className="card border border-dashed border-white/20" style={{ width: 'var(--card-sm)' }} />
                  )}
                </div>
                <span className="max-w-14 text-center text-[10px] leading-tight text-white/70">
                  Letrat e mbetura
                  <br />
                  <b className="text-sm text-white">{g.deckCount}</b>
                </span>
              </div>
              <Pile g={g} fx={fx} posOf={posOf} />
              <div className="flex flex-col items-center gap-1 text-[10px] text-white/70">
                {g.dealerCard && (
                  <div className="flex flex-col items-center gap-0.5" title="Letra e fundit e dilerit – i bie dilerit në ndarjen e fundit">
                    <CardView card={g.dealerCard} size="sm" className={g.deckCount === 0 ? 'opacity-50' : ''} />
                    <span className="text-center leading-tight">
                      Letra e
                      <br />
                      dilerit
                    </span>
                  </div>
                )}
                {g.tableCard && (
                  <span className="whitespace-nowrap text-center leading-tight" title="Letra e hapur në tavolinë gjatë prerjes">
                    Hapur: <CardLabel card={g.tableCard} />
                  </span>
                )}
              </div>
            </div>
          )}
          {g.basras.length > 0 && (
            <div className="flex max-w-full flex-wrap justify-center gap-1">
              {g.basras.map((b, i) => (
                <BasraChip key={i} b={b} name={room.seats[b.seat].name ?? 'Bot'} />
              ))}
            </div>
          )}
          {g.secretCards.length > 0 && g.phase === 'play' && (
            <div
              className="flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] text-white/80"
              title="Letrat e mbyllura të tavolinës që i mori ekipi juaj – kundërshtarët nuk i shohin"
            >
              <span>👁 Letrat e para (vetëm ju):</span>
              {g.secretCards.map((c) => (
                <CardLabel key={c.id} card={c} />
              ))}
            </div>
          )}
          {fx.baster && (
            <div key={fx.baster.key} className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center">
              <span className="baster font-[Georgia,serif] text-5xl font-black text-yellow-300 sm:text-7xl">BASTER!</span>
              {fx.baster.cancels ? (
                <span className="baster rounded-xl bg-black/60 px-3 py-1 text-center text-lg font-bold text-white [text-shadow:0_2px_4px_rgba(0,0,0,0.8)]">
                  Ia anuloi basterin kundërshtarit
                </span>
              ) : (
                <span className="baster text-3xl font-bold text-white">+{fx.baster.points}</span>
              )}
            </div>
          )}
        </div>
        <SeatBadge seat={seatAt(1)} pos={1} room={room} g={g} reactions={reactions} />
      </div>

      {/* ── me ── */}
      <div className="safe-bottom relative flex flex-col items-center gap-1 bg-gradient-to-t from-black/40 to-transparent pt-1">
        <div className="flex h-6 items-center gap-2 text-sm">
          {g.phase === 'play' &&
            (myTurn ? (
              <span className="animate-pulse rounded-full bg-yellow-400 px-3 py-0.5 font-bold text-slate-900">Radha jote</span>
            ) : (
              <span className="text-white/70">Radha e {turnName}…</span>
            ))}
          {me !== null && g.dealer === me && <span className="rounded bg-yellow-400 px-1 text-[10px] font-bold text-slate-900">D</span>}
          {me !== null && reactions.filter((r) => r.seat === me).map((r) => (
            <span key={r.id} className="float-up pointer-events-none absolute -top-4 text-3xl">
              {r.emoji}
            </span>
          ))}
        </div>
        {me === null ? (
          <div className="pb-2">
            <SeatBadge seat={seatAt(0)} pos={0} room={room} g={g} reactions={reactions} />
            <p className="text-center text-xs text-white/60">Po e shikon lojën</p>
            <div className="mt-1 flex flex-wrap justify-center gap-1">
              {([0, 1, 2, 3] as Seat[])
                .filter((s) => room.seats[s].bot)
                .map((s) => (
                  <button
                    key={s}
                    onClick={() => conn.send({ t: 'sit', seat: s })}
                    className="rounded-lg bg-yellow-400 px-2 py-1 text-xs font-semibold text-slate-900"
                  >
                    Zër vendin e {room.seats[s].name ?? 'Botit'}
                  </button>
                ))}
            </div>
          </div>
        ) : (
          <div className="flex items-end justify-center px-2 pb-3" style={{ minHeight: 'calc(var(--card-lg) * 1.5)' }}>
            {hand.map((c, i) => (
              <button
                key={c.id + ':' + fx.dealKey}
                onClick={() => play(c)}
                disabled={!myTurn || !!pending}
                className={`hand-card card deal-in ${myTurn && !pending ? 'playable' : ''} ${pending === c.id ? '-translate-y-1/4 opacity-60' : ''}`}
                style={{
                  width: 'var(--card-lg)',
                  marginLeft: i ? 'calc(var(--card-lg) * -0.18)' : 0,
                  animationDelay: `${i * 70}ms`,
                  rotate: `${(i - (hand.length - 1) / 2) * 3}deg`,
                  translate: `0 ${Math.abs(i - (hand.length - 1) / 2) * 3}px`,
                  filter: myTurn ? 'none' : 'brightness(0.85)',
                }}
                aria-label={`Luaj ${c.rank}${SUIT_CHAR[c.suit]}`}
              >
                <CardView card={c} size="lg" style={{ boxShadow: 'none', width: '100%' }} />
              </button>
            ))}
          </div>
        )}
        {!offline && (
          <div className="absolute bottom-2 right-2 flex flex-col items-end gap-1">
            {emojiBar && (
              <div className="pop flex flex-col gap-1 rounded-xl bg-black/70 p-1">
                {REACTIONS.map((e) => (
                  <button
                    key={e}
                    className="rounded-lg px-1.5 text-2xl hover:bg-white/10 active:scale-90"
                    onClick={() => {
                      conn.send({ t: 'react', emoji: e });
                      setEmojiBar(false);
                    }}
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
            <button onClick={() => setEmojiBar((v) => !v)} className="rounded-full bg-black/50 px-2 py-1 text-xl" aria-label="Reagime">
              😀
            </button>
          </div>
        )}
      </div>

      {/* ── connection status ── */}
      {status !== 'connected' && (
        <div className="fixed inset-x-0 top-12 z-50 mx-auto w-fit rounded-xl bg-orange-600/95 px-4 py-2 text-sm font-medium shadow-xl">
          {status === 'reconnecting' ? (
            'Lidhja u ndërpre – duke u rilidhur…'
          ) : (
            <span>
              Nuk po lidhemi me hostin – po provojmë vazhdimisht. A e ka hosti lojën hapur?{' '}
              <button className="underline" onClick={() => location.reload()}>
                Rifresko
              </button>
            </span>
          )}
        </div>
      )}

      {/* ── overlays ── */}
      {showEnd && g.phase === 'roundEnd' && <RoundSummary g={g} room={room} conn={conn} />}
      {showEnd && g.phase === 'gameOver' && <GameOver g={g} room={room} conn={conn} onLeave={onLeave} />}

      {panel === 'menu' && (
        <Modal onClose={() => setPanel(null)}>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Menyja</h2>
              <button onClick={() => setPanel(null)} className="text-2xl leading-none text-white/60">
                ×
              </button>
            </div>
            {room.code && (
              <p className="text-sm">
                Dhoma: <b className="font-mono tracking-widest text-yellow-300">{room.code}</b>
              </p>
            )}
            <p className="text-sm text-white/70">
              Raundi {g.round} · ndarja {g.dealNo}/2 · deri në {g.target} pikë
            </p>
            <p className="text-xs text-white/40">
              Versioni: {APP_VERSION}
              {room.hostVersion !== APP_VERSION && ` · hosti: ${room.hostVersion}`}
            </p>
            <SettingsPanel room={room} conn={conn} />
            <details className="rounded-xl bg-black/30 p-3">
              <summary className="cursor-pointer text-sm">Rregullat</summary>
              <div className="mt-2 text-sm">
                <RulesText />
              </div>
            </details>
            <Button
              variant="danger"
              onClick={() => {
                const msg = room.you.isHost && !offline ? 'Je hosti – nëse del, loja mbaron për të gjithë. Dil?' : 'Dil nga loja?';
                if (confirm(msg)) onLeave();
              }}
            >
              Dil nga loja
            </Button>
          </div>
        </Modal>
      )}
      {panel === 'chat' && (
        <Modal onClose={() => setPanel(null)}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold">Biseda</h2>
            <button onClick={() => setPanel(null)} className="text-2xl leading-none text-white/60">
              ×
            </button>
          </div>
          <div className="h-[55vh]">
            <ChatPanel chat={room.chat} conn={conn} />
          </div>
        </Modal>
      )}
      {panel === 'played' && (
        <Modal onClose={() => setPanel(null)}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold">Letrat e dalura</h2>
            <button onClick={() => setPanel(null)} className="text-2xl leading-none text-white/60">
              ×
            </button>
          </div>
          <PlayedPanel g={g} />
        </Modal>
      )}
      {panel === 'scores' && (
        <Modal onClose={() => setPanel(null)}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold">Pikët</h2>
            <button onClick={() => setPanel(null)} className="text-2xl leading-none text-white/60">
              ×
            </button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-white/60">
                <th />
                {([0, 1] as const).map((t) => (
                  <th key={t} className={`text-right ${TEAM_TEXT[t]}`}>
                    {teamLabel(t)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-white/10">
                <td className="py-1">Lojtarët</td>
                {([0, 1] as const).map((t) => (
                  <td key={t} className="py-1 text-right text-xs">
                    {room.seats[t].name ?? 'Bot'} & {room.seats[t + 2].name ?? 'Bot'}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-white/10">
                <td className="py-1">Letra të marra</td>
                {([0, 1] as const).map((t) => (
                  <td key={t} className="py-1 text-right">
                    {g.capturedCounts[t]}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-white/10">
                <td className="py-1">Pikë nga letrat e njohura</td>
                {([0, 1] as const).map((t) => (
                  <td key={t} className="py-1 text-right">
                    {g.knownPoints[t]}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-white/10">
                <td className="py-1">Baster</td>
                {([0, 1] as const).map((t) => (
                  <td key={t} className="py-1 text-right">
                    {g.basras.filter((b) => b.team === t).reduce((a, b) => a + basraPoints(b), 0)}
                  </td>
                ))}
              </tr>
              <tr className="border-t-2 border-white/30 font-bold">
                <td className="py-1">Totali</td>
                {([0, 1] as const).map((t) => (
                  <td key={t} className={`py-1 text-right text-lg ${TEAM_TEXT[t]}`}>
                    {g.scores[t]}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-white/50">
            Letrat e mbyllura të tavolinës i sheh vetëm ekipi që i merr; kundërshtarët i shohin në fund të raundit. Shumica
            (3 pikë) llogaritet në fund.
            {g.lastCaptureTeam !== null && ` Mori i fundit: ${teamLabel(g.lastCaptureTeam)}.`}
          </p>
        </Modal>
      )}
    </div>
  );
}
