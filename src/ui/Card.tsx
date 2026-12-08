import type { CSSProperties } from 'react';
import type { Card, Rank, Suit } from '../engine';

const RED: Record<Suit, boolean> = { S: false, H: true, D: true, C: false };
export const SUIT_NAME: Record<Suit, string> = { S: 'Pik', H: 'Kupë', D: 'Karo', C: 'Spathi' };
export const SUIT_CHAR: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };

/** Hidden SVG sprite with the 4 suit shapes – rendered once in <App/>. */
export function SuitSprite() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        <symbol id="suit-H" viewBox="0 0 100 100">
          <path d="M50 92C22 68 4 52 4 32 4 16 16 5 30 5c9 0 16 5 20 13 4-8 11-13 20-13 14 0 26 11 26 27 0 20-18 36-46 60z" />
        </symbol>
        <symbol id="suit-D" viewBox="0 0 100 100">
          <path d="M50 2 88 50 50 98 12 50z" />
        </symbol>
        <symbol id="suit-S" viewBox="0 0 100 100">
          <path d="M50 3C36 27 6 42 6 62c0 14 11 23 23 23 9 0 15-4 19-10-1 10-5 17-12 22h28c-7-5-11-12-12-22 4 6 10 10 19 10 12 0 23-9 23-23C94 42 64 27 50 3z" />
        </symbol>
        <symbol id="suit-C" viewBox="0 0 100 100">
          <circle cx="50" cy="27" r="21" />
          <circle cx="26" cy="60" r="21" />
          <circle cx="74" cy="60" r="21" />
          <path d="M45 50h10c0 20 3 33 13 47H32c10-14 13-27 13-47z" />
        </symbol>
        <pattern id="card-back-pattern" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="10" height="10" fill="#8b1d2c" />
          <rect width="5" height="5" fill="#a4283a" />
          <rect x="5" y="5" width="5" height="5" fill="#a4283a" />
        </pattern>
      </defs>
    </svg>
  );
}

function Pip({ suit, x, y, s, flip }: { suit: Suit; x: number; y: number; s: number; flip?: boolean }) {
  return (
    <use
      href={`#suit-${suit}`}
      x={x - s / 2}
      y={y - s / 2}
      width={s}
      height={s}
      transform={flip ? `rotate(180 ${x} ${y})` : undefined}
    />
  );
}

/** Pip layouts for 2–10 in a 100×140 card (center area x: 28–72, y: 24–116). */
const PIPS: Partial<Record<Rank, [number, number][]>> = {
  '2': [[50, 30], [50, 110]],
  '3': [[50, 30], [50, 70], [50, 110]],
  '4': [[32, 30], [68, 30], [32, 110], [68, 110]],
  '5': [[32, 30], [68, 30], [50, 70], [32, 110], [68, 110]],
  '6': [[32, 30], [68, 30], [32, 70], [68, 70], [32, 110], [68, 110]],
  '7': [[32, 30], [68, 30], [50, 50], [32, 70], [68, 70], [32, 110], [68, 110]],
  '8': [[32, 30], [68, 30], [50, 50], [32, 70], [68, 70], [50, 90], [32, 110], [68, 110]],
  '9': [[32, 30], [68, 30], [32, 56], [68, 56], [50, 70], [32, 84], [68, 84], [32, 110], [68, 110]],
  '10': [[32, 30], [68, 30], [50, 43], [32, 56], [68, 56], [32, 84], [68, 84], [50, 97], [32, 110], [68, 110]],
};

function FaceArt({ card, color }: { card: Card; color: string }) {
  const { rank, suit } = card;
  if (rank === 'A') return <Pip suit={suit} x={50} y={70} s={46} />;
  if (rank === 'J' || rank === 'Q' || rank === 'K') {
    const tint = RED[suit] ? '#fde8e8' : '#e6ecf5';
    return (
      <g>
        <rect x="22" y="22" width="56" height="96" rx="5" fill={tint} stroke={color} strokeWidth="1.5" />
        {/* simple crown / hat ornament */}
        {rank === 'K' && <path d="M36 44l5-12 9 8 9-8 5 12z" fill="#e0a800" stroke={color} strokeWidth="1" />}
        {rank === 'Q' && <path d="M38 44c2-8 6-12 12-12s10 4 12 12z" fill="#e0a800" stroke={color} strokeWidth="1" />}
        {rank === 'J' && <path d="M36 44h28l-4-10H40z" fill="#e0a800" stroke={color} strokeWidth="1" />}
        <text x="50" y="86" textAnchor="middle" fontSize="40" fontFamily="var(--font-card)" fontWeight="700" fill={color}>
          {rank}
        </text>
        <Pip suit={suit} x={50} y={104} s={14} />
      </g>
    );
  }
  return (
    <g>
      {PIPS[rank]!.map(([x, y], i) => (
        <Pip key={i} suit={suit} x={x} y={y} s={17} flip={y > 75} />
      ))}
    </g>
  );
}

export function CardFace({ card }: { card: Card }) {
  const color = RED[card.suit] ? '#c8102e' : '#111827';
  const label = card.rank;
  const small = label === '10' ? 15 : 17;
  return (
    <svg viewBox="0 0 100 140" role="img" aria-label={`${card.rank} ${SUIT_NAME[card.suit]}`}>
      <rect x="0.5" y="0.5" width="99" height="139" rx="8" fill="#fffdf7" stroke="#cbd5e1" />
      <g fill={color}>
        <text x="11" y="20" textAnchor="middle" fontSize={small} fontWeight="700" fontFamily="var(--font-card)" letterSpacing="-1">
          {label}
        </text>
        <Pip suit={card.suit} x={11} y={30} s={11} />
        <g transform="rotate(180 50 70)">
          <text x="11" y="20" textAnchor="middle" fontSize={small} fontWeight="700" fontFamily="var(--font-card)" letterSpacing="-1">
            {label}
          </text>
          <Pip suit={card.suit} x={11} y={30} s={11} />
        </g>
        <FaceArt card={card} color={color} />
      </g>
    </svg>
  );
}

export function CardBackArt() {
  return (
    <svg viewBox="0 0 100 140" aria-hidden>
      <rect x="0.5" y="0.5" width="99" height="139" rx="8" fill="#fff" stroke="#cbd5e1" />
      <rect x="6" y="6" width="88" height="128" rx="5" fill="url(#card-back-pattern)" />
      <rect x="6" y="6" width="88" height="128" rx="5" fill="none" stroke="#5b0f1b" strokeWidth="2" />
      <circle cx="50" cy="70" r="15" fill="#5b0f1b" stroke="#f5d0a9" strokeWidth="2" />
      <text x="50" y="76" textAnchor="middle" fontSize="16" fontWeight="700" fill="#f5d0a9" fontFamily="var(--font-card)">
        P
      </text>
    </svg>
  );
}

type Size = 'lg' | 'md' | 'sm' | 'xs';
const sizeVar = (s: Size) => `var(--card-${s})`;

export function CardView({
  card,
  size = 'md',
  className = '',
  style,
}: {
  card: Card | null;
  size?: Size;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`card ${className}`} style={{ width: sizeVar(size), ...style }}>
      {card ? <CardFace card={card} /> : <CardBackArt />}
    </div>
  );
}

/** Inline text label like "10♦" in the right colour. */
export function CardLabel({ card }: { card: Card }) {
  return (
    <span className={`font-bold ${RED[card.suit] ? 'text-red-500' : 'text-slate-100'}`}>
      {card.rank}
      {SUIT_CHAR[card.suit]}
    </span>
  );
}
