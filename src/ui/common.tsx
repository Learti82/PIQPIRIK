import type { ReactNode } from 'react';
import type { Basra, Team } from '../engine';

export const TEAM_TEXT = ['text-sky-300', 'text-amber-300'] as const;
export const TEAM_BG = ['bg-sky-500/20 border-sky-400/50', 'bg-amber-500/20 border-amber-400/50'] as const;
export const teamLabel = (t: Team) => `Ekipi ${t + 1}`;

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled,
  className = '',
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const styles = {
    primary: 'bg-yellow-400 text-slate-900 hover:bg-yellow-300 shadow-lg shadow-yellow-900/30',
    secondary: 'bg-white/10 text-white hover:bg-white/20 border border-white/20',
    ghost: 'text-white/80 hover:bg-white/10',
    danger: 'bg-red-600 text-white hover:bg-red-500',
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-xl px-4 py-2.5 font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Modal({ children, onClose, className = '' }: { children: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-3" onClick={onClose}>
      <div
        className={`pop max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-slate-900/95 p-4 shadow-2xl ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function Toast({ text }: { text: string }) {
  return (
    <div className="pop pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-xl bg-red-600/95 px-4 py-2 text-sm font-medium shadow-xl">
      {text}
    </div>
  );
}

/** "Baster Ana +10", crossed out when cancelled, or "anuloi" when it cancelled the opponents' basra. */
export function BasraChip({ b, name }: { b: Basra; name: string }) {
  const title = b.cancelled
    ? 'Anuluar nga basteri i kundërshtarit'
    : b.cancels
      ? 'Ky baster anuloi basterin e kundërshtarit – nuk jep pikë'
      : undefined;
  return (
    <span title={title} className={`rounded-full bg-black/40 px-2 py-0.5 text-[10px] ${TEAM_TEXT[b.team]} ${b.cancelled ? 'opacity-60' : ''}`}>
      Baster {name}{' '}
      {b.cancelled ? <s>+{b.points}</s> : b.cancels ? <span className="text-white/70">anuloi</span> : `+${b.points}`}
    </span>
  );
}
