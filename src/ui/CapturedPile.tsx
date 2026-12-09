import { useEffect, useRef, useState } from 'react';
import { basraPoints } from '../engine';
import type { Basra, Team } from '../engine';
import { CardView } from './Card';
import { TEAM_TEXT, teamLabel } from './common';

const keyOf = (b: Basra) => `${b.seat}-${b.card.id}`;

/**
 * A team's captured cards as on a real table: a face-down stack, with every
 * baster that still counts tucked sideways underneath, face up (like a Q sticking out).
 * When the other team scores a baster back, that card is taken away.
 */
export function CapturedPile({
  team,
  count,
  basras,
  mine,
  flip,
}: {
  team: Team;
  count: number;
  basras: Basra[];
  mine: boolean;
  /** basters stick out to the left instead of the right (pile on the right side of the table) */
  flip?: boolean;
}) {
  const scoring = basras.filter((b) => b.team === team && basraPoints(b) > 0);
  // remember the basters that just got cancelled to fade them out instead of vanishing
  const prev = useRef<Basra[]>(scoring);
  const [leaving, setLeaving] = useState<Basra[]>([]);
  const scoringKeys = scoring.map(keyOf).join(',');
  useEffect(() => {
    const now = new Set(scoring.map(keyOf));
    const gone = prev.current.filter((b) => !now.has(keyOf(b)) && basras.some((x) => keyOf(x) === keyOf(b) && x.cancelled));
    prev.current = scoring;
    if (gone.length) {
      setLeaving((l) => [...l, ...gone]);
      const t = setTimeout(() => setLeaving((l) => l.filter((b) => !gone.includes(b))), 1400);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoringKeys]);

  const shown = [...scoring.map((b) => ({ b, out: false })), ...leaving.map((b) => ({ b, out: true }))];
  const w = 'calc(var(--card-sm) * 1.15)';
  const layers = count === 0 ? 0 : Math.min(4, 1 + Math.floor(count / 8));

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-0.5" title={`${teamLabel(team)}: ${count} letra të marra`}>
      <div className="relative" style={{ width: w, height: `calc(${w} * 1.4 + 8px)` }}>
        {/* basters: face up, sideways, under the stack */}
        {shown.map(({ b, out }, i) => (
          <div
            key={keyOf(b) + (out ? '-out' : '')}
            className={`absolute ${out ? 'basra-out' : 'basra-in'}`}
            style={{
              top: `calc(${w} * 0.2 + ${i * 9}px)`,
              left: flip ? `calc(${w} * -0.55)` : `calc(${w} * 0.55)`,
              zIndex: 1,
            }}
          >
            <CardView card={b.card} size="sm" style={{ width: w, rotate: flip ? '-90deg' : '90deg' }} />
            <span className={`absolute -top-1 ${flip ? '-left-2' : '-right-2'} rounded-full bg-yellow-400 px-1 text-[9px] font-bold text-slate-900`}>
              {out ? '✕' : `+${b.points}`}
            </span>
          </div>
        ))}
        {/* the stack of captured cards, face down */}
        {layers === 0 ? (
          <div className="card absolute inset-x-0 top-0 border border-dashed border-white/25" style={{ width: w }} />
        ) : (
          Array.from({ length: layers }).map((_, i) => (
            <CardView key={i} card={null} size="sm" className="absolute left-0" style={{ width: w, top: 6 - i * 2, zIndex: 2 + i }} />
          ))
        )}
        <span className="absolute -bottom-1 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/70 px-1.5 text-[10px] font-semibold tabular-nums">
          {count}
        </span>
      </div>
      <span className={`whitespace-nowrap text-[10px] font-semibold ${TEAM_TEXT[team]}`}>
        {teamLabel(team)}
        {mine ? ' · ju' : ''}
      </span>
    </div>
  );
}
