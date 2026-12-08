import type { Card, PileCard, Seat, Team } from './types';

export const nextSeat = (s: Seat): Seat => ((s + 1) % 4) as Seat;
export const prevSeat = (s: Seat): Seat => ((s + 3) % 4) as Seat;
export const partnerOf = (s: Seat): Seat => ((s + 2) % 4) as Seat;
export const teamOf = (s: Seat): Team => (s % 2) as Team;
/** The cutter is the player on the dealer's left (play goes to the right). */
export const cutterOf = (dealer: Seat): Seat => prevSeat(dealer);

export const MIN_CUT = 8;
export const MAX_CUT = 44;

export function topCard(pile: readonly PileCard[]): Card | null {
  return pile.length ? pile[pile.length - 1].card : null;
}

/** Does playing `card` onto `pile` capture it? */
export function isCapture(card: Card, pile: readonly PileCard[]): boolean {
  const top = topCard(pile);
  if (!top) return false; // anything on an empty table is just placed (a J too)
  if (card.rank === 'J') return true;
  return card.rank === top.rank;
}

/**
 * Basra (pishpirik / "baster"): pile holds exactly one card and it is captured
 * with the same rank. J on single J = 25. J on a single non-J is a normal capture.
 */
export function basraValue(card: Card, pile: readonly PileCard[]): 0 | 10 | 25 {
  if (pile.length !== 1) return 0;
  const only = pile[0].card;
  if (only.rank !== card.rank) return 0;
  return card.rank === 'J' ? 25 : 10;
}
