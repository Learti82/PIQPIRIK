import type { PlayerView, RoundResult, Team } from '../engine';
import type { RoomView } from '../net/protocol';
import type { RoomConnection } from '../net/room';
import { BasraChip, Button, Modal, TEAM_TEXT, teamLabel } from './common';

function Breakdown({ r, myTeam }: { r: RoundResult; myTeam: Team | null }) {
  const rows: [string, (t: 0 | 1) => number | string][] = [
    ['A, K, Q, J, 10', (t) => r.teams[t].honours],
    ['2♣ (2shi i mirë)', (t) => r.teams[t].twoClubs],
    ['10♦ (pikë shtesë)', (t) => r.teams[t].tenDiamonds],
    [`Shumica e letrave`, (t) => r.teams[t].majority],
    ['Baster', (t) => r.teams[t].basra],
  ];
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-white/60">
          <th className="py-1 text-left font-normal" />
          {([0, 1] as const).map((t) => (
            <th key={t} className={`py-1 text-right font-semibold ${TEAM_TEXT[t]}`}>
              {teamLabel(t)}
              {myTeam === t && <span className="text-white/50"> (ju)</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr className="border-t border-white/10 text-white/60">
          <td className="py-1">Letra të marra</td>
          {([0, 1] as const).map((t) => (
            <td key={t} className="py-1 text-right">
              {r.teams[t].cardCount}
            </td>
          ))}
        </tr>
        {rows.map(([label, f]) => (
          <tr key={label} className="border-t border-white/10">
            <td className="py-1">{label}</td>
            {([0, 1] as const).map((t) => (
              <td key={t} className="py-1 text-right tabular-nums">
                {f(t)}
              </td>
            ))}
          </tr>
        ))}
        <tr className="border-t-2 border-white/30 font-bold">
          <td className="py-1.5">Pikë në raund</td>
          {([0, 1] as const).map((t) => (
            <td key={t} className="py-1.5 text-right tabular-nums text-yellow-300">
              {r.teams[t].total}
            </td>
          ))}
        </tr>
        <tr className="font-bold">
          <td className="py-1">Totali</td>
          {([0, 1] as const).map((t) => (
            <td key={t} className={`py-1 text-right text-lg tabular-nums ${TEAM_TEXT[t]}`}>
              {r.totals[t]}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

export function RoundSummary({ g, room, conn }: { g: PlayerView; room: RoomView; conn: RoomConnection }) {
  const r = g.history[g.history.length - 1];
  if (!r) return null;
  const myTeam = room.you.seat === null ? null : ((room.you.seat % 2) as Team);
  const endEv = g.events.find((e) => e.type === 'roundEnd');
  return (
    <Modal>
      <h2 className="mb-3 text-center text-xl font-bold">Raundi {r.round} mbaroi</h2>
      <Breakdown r={r} myTeam={myTeam} />
      <div className="mt-3 space-y-1 text-xs text-white/60">
        {r.majorityBurned && <p>26–26: 3 pikët e shumicës digjen – nuk i merr askush.</p>}
        {endEv?.type === 'roundEnd' && endEv.leftoverTo !== null && endEv.leftover > 0 && (
          <p>
            {endEv.leftover} letrat e mbetura në tavolinë shkuan te {teamLabel(endEv.leftoverTo)} (mori i fundit).
          </p>
        )}
        {g.basras.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <span>Basterë:</span>
            {g.basras.map((b, i) => (
              <BasraChip key={i} b={b} name={room.seats[b.seat].name ?? 'Bot'} />
            ))}
          </div>
        )}
        <p>Synimi: {g.target} pikë.</p>
      </div>
      <div className="mt-4 flex justify-center">
        {room.you.isHost ? (
          <Button onClick={() => conn.send({ t: 'nextRound' })} className="px-8">
            Raundi tjetër
          </Button>
        ) : (
          <p className="animate-pulse text-sm text-white/70">Në pritje të hostit për raundin tjetër…</p>
        )}
      </div>
    </Modal>
  );
}

export function GameOver({ g, room, conn, onLeave }: { g: PlayerView; room: RoomView; conn: RoomConnection; onLeave: () => void }) {
  const w = g.winner!;
  const myTeam = room.you.seat === null ? null : ((room.you.seat % 2) as Team);
  const last = g.history[g.history.length - 1];
  const names = (t: Team) => [room.seats[t].name ?? 'Bot', room.seats[t + 2].name ?? 'Bot'].join(' & ');
  return (
    <Modal>
      <div className="pop mb-2 text-center text-5xl">{myTeam === null ? '🏆' : myTeam === w ? '🏆' : '😔'}</div>
      <h2 className={`text-center text-2xl font-bold ${TEAM_TEXT[w]}`}>Fitoi {teamLabel(w)}!</h2>
      <p className="mb-3 text-center text-sm text-white/70">{names(w)}</p>
      <p className="mb-4 text-center text-3xl font-bold tabular-nums">
        <span className={TEAM_TEXT[0]}>{g.scores[0]}</span> <span className="text-white/40">–</span>{' '}
        <span className={TEAM_TEXT[1]}>{g.scores[1]}</span>
      </p>
      {last && (
        <details className="mb-3 rounded-xl bg-black/30 p-2">
          <summary className="cursor-pointer text-sm text-white/70">Raundi i fundit</summary>
          <Breakdown r={last} myTeam={myTeam} />
        </details>
      )}
      <table className="mb-4 w-full text-sm">
        <thead>
          <tr className="text-white/60">
            <th className="text-left font-normal">Raundi</th>
            <th className={`text-right ${TEAM_TEXT[0]}`}>{teamLabel(0)}</th>
            <th className={`text-right ${TEAM_TEXT[1]}`}>{teamLabel(1)}</th>
          </tr>
        </thead>
        <tbody>
          {g.history.map((h) => (
            <tr key={h.round} className="border-t border-white/10 tabular-nums">
              <td>{h.round}</td>
              <td className="text-right">
                +{h.teams[0].total} <span className="text-white/50">({h.totals[0]})</span>
              </td>
              <td className="text-right">
                +{h.teams[1].total} <span className="text-white/50">({h.totals[1]})</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap justify-center gap-2">
        {room.you.isHost ? (
          <>
            <Button onClick={() => conn.send({ t: 'newGame' })}>Lojë e re</Button>
            {room.code && (
              <Button variant="secondary" onClick={() => conn.send({ t: 'toLobby' })}>
                Kthehu te dhoma
              </Button>
            )}
          </>
        ) : (
          <p className="animate-pulse text-sm text-white/70">Në pritje të hostit…</p>
        )}
        <Button variant="ghost" onClick={onLeave}>
          Menyja kryesore
        </Button>
      </div>
    </Modal>
  );
}
