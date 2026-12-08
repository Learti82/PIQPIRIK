import { basraPoints, basraValue, cancellableBasra, cardPoints, isCapture, newDeck, nextSeat, partnerOf, RANKS } from '../engine';
import type { Card, PlayerView, Rank, Seat } from '../engine';
import { MAX_CUT, MIN_CUT } from '../engine/rules';

export type BotLevel = 'easy' | 'medium' | 'hard';

export const BOT_LEVEL_LABEL: Record<BotLevel, string> = {
  easy: 'Lehtë',
  medium: 'Mesatar',
  hard: 'Vështirë',
};

/** Weight of one card towards the 3-point majority bonus. */
const CARD_WEIGHT = 3 / 27;
/** Expected point value of a card nobody has seen. */
const UNKNOWN_CARD_VALUE = 22 / 52;

type Rnd = () => number;

const pick = <T>(arr: T[], rnd: Rnd): T => arr[Math.floor(rnd() * arr.length)];

export function chooseCut(rnd: Rnd = Math.random): number {
  return MIN_CUT + Math.floor(rnd() * (MAX_CUT - MIN_CUT + 1));
}

/** Value of the pile for whoever captures it (points + majority weight). */
function pileValue(pile: (Card | null)[]): number {
  return pile.reduce((s, c) => s + (c ? cardPoints(c) : UNKNOWN_CARD_VALUE) + CARD_WEIGHT, 0);
}

function pileAsPileCards(pile: (Card | null)[]) {
  // face-down cards are never on top and never the only card – rank is irrelevant for them
  return pile.map((c) => ({ card: c ?? { id: '?', rank: '?' as Rank, suit: 'S' as const }, faceUp: !!c }));
}

export function chooseCard(view: PlayerView, level: BotLevel, rnd: Rnd = Math.random): string {
  const hand = view.myHand;
  if (hand.length === 0) throw new Error('Empty hand');
  if (hand.length === 1 || level === 'easy') return pick(hand, rnd).id;
  return level === 'medium' ? chooseMedium(view, rnd) : chooseHard(view, rnd);
}

function bestOf(scored: { card: Card; score: number }[], rnd: Rnd): string {
  const max = Math.max(...scored.map((s) => s.score));
  return pick(
    scored.filter((s) => s.score >= max - 1e-9),
    rnd,
  ).card.id;
}

function chooseMedium(view: PlayerView, rnd: Rnd): string {
  const pile = pileAsPileCards(view.pile);
  const scored = view.myHand.map((card) => {
    let score: number;
    if (isCapture(card, pile)) {
      const basra = basraValue(card, pile);
      score = 20 + basra * 5 + pileValue(view.pile) * 3 + cardPoints(card);
      // prefer capturing with the matching card over spending a Jack
      if (card.rank === 'J' && !basra) score -= 4;
    } else {
      score = -cardPoints(card) * 2;
      if (pile.length === 0) score -= 6; // leaves a single card the opponent can basra
      if (card.rank === 'J') score -= 5; // never waste a Jack
    }
    return { card, score: score + rnd() * 0.01 };
  });
  return bestOf(scored, rnd);
}

/** Card-counting knowledge from the bot's own point of view. */
class Knowledge {
  seenByRank = new Map<Rank, number>();
  /** unseen cards (could be in any other hand, the deck, or face down) */
  unseen: Card[] = [];
  constructor(private view: PlayerView) {
    const seen = new Set<string>();
    const add = (c: Card | null) => {
      if (c && !seen.has(c.id)) {
        seen.add(c.id);
        this.seenByRank.set(c.rank, (this.seenByRank.get(c.rank) ?? 0) + 1);
      }
    };
    view.myHand.forEach(add);
    (view.played ?? []).forEach((p) => add(p.card));
    view.pile.forEach(add);
    view.secretCards.forEach(add); // the face-down cards my team took (partners see them)
    add(view.tableCard);
    add(view.dealerCard);
    this.unseen = newDeck().filter((c) => !seen.has(c.id));
  }
  seen(rank: Rank) {
    return this.seenByRank.get(rank) ?? 0;
  }
  /** Does `seat` hold the dealer's revealed card right now? */
  holdsDealerCard(seat: Seat): boolean {
    const v = this.view;
    if (!v.dealerCard || seat !== v.dealer || v.deckCount > 0) return false;
    return !(v.played ?? []).some((p) => p.card.id === v.dealerCard!.id);
  }
  /** Probability that `seat` holds at least one card of `rank`. */
  pHolds(seat: Seat, rank: Rank): number {
    let h = this.view.handCounts[seat];
    if (h === 0) return 0;
    if (this.holdsDealerCard(seat)) {
      if (this.view.dealerCard!.rank === rank) return 1;
      h -= 1;
    }
    const U = this.unseen.length;
    const k = this.unseen.filter((c) => c.rank === rank).length;
    if (k === 0 || h <= 0 || U === 0) return 0;
    // P(no card of rank among h drawn from U) = C(U-k, h) / C(U, h)
    let pNone = 1;
    for (let i = 0; i < h; i++) pNone *= Math.max(0, U - k - i) / (U - i);
    return 1 - pNone;
  }
}

/**
 * What a basra is worth to `team` right now: +value normally, or – if the
 * opponents have a basra that counts – the points it takes away from them.
 */
function basraWorth(view: PlayerView, team: 0 | 1, value: number): number {
  if (!value) return 0;
  const idx = cancellableBasra(view.basras, team);
  return idx >= 0 ? basraPoints(view.basras[idx]) : value;
}

function chooseHard(view: PlayerView, rnd: Rnd): string {
  const me = view.mySeat!;
  const myTeam = (me % 2) as 0 | 1;
  const opp = nextSeat(me);
  const partner = partnerOf(me);
  const k = new Knowledge(view);
  const pile = pileAsPileCards(view.pile);
  const curValue = pileValue(view.pile);
  const cardsLeftInRound = view.handCounts.reduce((a, b) => a + b, 0) + view.deckCount;
  const endgame = cardsLeftInRound <= 8;
  const jacksInHand = view.myHand.filter((c) => c.rank === 'J').length;

  const moves = view.myHand.map((card) => {
    let score: number;
    if (isCapture(card, pile)) {
      const basra = basraValue(card, pile);
      score = curValue + cardPoints(card) + CARD_WEIGHT + basraWorth(view, myTeam, basra);
      // the team that captures last also takes what is left on the table
      if (endgame) score += 0.5;
      if (card.rank === 'J' && !basra) {
        // keep Jacks for big piles; a matching card would do the job just as well
        const alt = view.myHand.some((c) => c.rank !== 'J' && isCapture(c, pile));
        if (alt) score -= 3;
        else if (!endgame && curValue < 1.5) score -= 1.2 / jacksInHand;
      }
    } else {
      const after = [...view.pile, card];
      const afterValue = pileValue(after);
      const pRank = k.pHolds(opp, card.rank);
      const pJack = card.rank === 'J' ? 0 : k.pHolds(opp, 'J');
      // an opponent spends a Jack only on a pile worth it
      const jackUse = afterValue >= 1.5 ? 0.9 : 0.3;
      const pOppCapture = 1 - (1 - pRank) * (1 - pJack * jackUse);
      score = -pOppCapture * afterValue;
      if (view.pile.length === 0) {
        score -= pRank * basraWorth(view, (1 - myTeam) as 0 | 1, card.rank === 'J' ? 25 : 10); // basra risk
        // rule of thumb: only throw onto an empty table a rank with ≥3 already seen
        // (not counting the card being thrown) – then nobody can basra it
        const others = k.seen(card.rank) - 1;
        if (others >= 3) score += 3;
        else if (others >= 2) score += 1;
        else score -= 1;
      }
      // chance the partner (after the opponent) takes it instead
      const pPartner = k.pHolds(partner, card.rank);
      score += (1 - pOppCapture) * pPartner * afterValue * 0.5;
      // don't throw away valuable cards or Jacks
      score -= cardPoints(card) * 0.6;
      if (card.rank === 'J') score -= 2.5;
      // dump cards whose rank is mostly out
      score += (k.seen(card.rank) / 4) * 0.3;
    }
    return { card, score: score + rnd() * 0.001 };
  });
  return bestOf(moves, rnd);
}

export { RANKS };
