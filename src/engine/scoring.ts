import type { Basra, Card, TeamRoundScore } from './types';

const HONOURS = new Set(['A', 'K', 'Q', 'J', '10']);

/** Points a single card is worth (excluding the majority bonus). */
export function cardPoints(card: Card): number {
  let p = 0;
  if (HONOURS.has(card.rank)) p += 1;
  if (card.id === '2C') p += 1;
  if (card.id === '10D') p += 1;
  return p;
}

/** Points a basra actually scores (0 if cancelled or if it cancelled another). */
export function basraPoints(b: Basra): number {
  return b.cancelled || b.cancels ? 0 : b.points;
}

/** The opposing team's most recent basra that still counts (the one a new basra would cancel). */
export function cancellableBasra(basras: readonly Basra[], team: 0 | 1): number {
  for (let i = basras.length - 1; i >= 0; i--) {
    const b = basras[i];
    if (b.team !== team && basraPoints(b) > 0) return i;
  }
  return -1;
}

export const MAJORITY_POINTS = 3;
export const ROUND_CARD_POINTS = 22; // 20 honours + 2♣ + 10♦ extra

export interface RoundScoreInput {
  captured: [Card[], Card[]];
  basras: Basra[];
}

export function scoreRound(input: RoundScoreInput): {
  teams: [TeamRoundScore, TeamRoundScore];
  majorityBurned: boolean;
} {
  const counts = [input.captured[0].length, input.captured[1].length];
  const majorityBurned = counts[0] === counts[1];
  const teams = ([0, 1] as const).map((t) => {
    const cards = input.captured[t];
    const honours = cards.filter((c) => HONOURS.has(c.rank)).length;
    const twoClubs = cards.some((c) => c.id === '2C') ? 1 : 0;
    const tenDiamonds = cards.some((c) => c.id === '10D') ? 1 : 0;
    const majority = !majorityBurned && counts[t] > counts[1 - t] ? MAJORITY_POINTS : 0;
    const basra = input.basras.filter((b) => b.team === t).reduce((s, b) => s + basraPoints(b), 0);
    const cardPointsSum = honours + twoClubs + tenDiamonds + majority;
    return {
      honours,
      twoClubs,
      tenDiamonds,
      majority,
      basra,
      cardCount: counts[t],
      cardPoints: cardPointsSum,
      total: cardPointsSum + basra,
    } satisfies TeamRoundScore;
  }) as [TeamRoundScore, TeamRoundScore];
  return { teams, majorityBurned };
}

/** Winner after totals are updated. Both ≥ target and equal → no winner yet (play on). */
export function matchWinner(totals: [number, number], target: number): 0 | 1 | null {
  const [a, b] = totals;
  if (a < target && b < target) return null;
  if (a === b) return null;
  return a > b ? 0 : 1;
}
