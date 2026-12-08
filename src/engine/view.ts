import { cutterOf, teamOf } from './rules';
import { cardPoints } from './scoring';
import type { Basra, Card, GameEvent, GamePhase, GameState, PlayedEntry, RoundResult, Seat, Team } from './types';

/**
 * What a single player is allowed to see. The host sends each client only this:
 * own hand, other hands as counts, face-down cards as null.
 */
export interface PlayerView {
  phase: GamePhase;
  round: number;
  target: number;
  dealer: Seat;
  cutter: Seat;
  turn: Seat;
  dealNo: number;
  mySeat: Seat | null;
  myHand: Card[];
  handCounts: [number, number, number, number];
  /** bottom → top, null = face-down card */
  pile: (Card | null)[];
  deckCount: number;
  tableCard: Card | null;
  dealerCard: Card | null;
  capturedCounts: [number, number];
  /** Points from captured cards everyone has seen face up (no majority) */
  knownPoints: [number, number];
  basras: Basra[];
  scores: [number, number];
  history: RoundResult[];
  events: GameEvent[];
  eventSeq: number;
  lastCaptureTeam: Team | null;
  winner: Team | null;
  /** Cards played this round – only when the room allows the "Letrat e dalura" panel */
  played: PlayedEntry[] | null;
  /** Revealed captured piles – only once the round is over */
  roundCaptured: [Card[], Card[]] | null;
}

export function makeView(s: GameState, seat: Seat | null, includePlayed: boolean): PlayerView {
  const over = s.phase === 'roundEnd' || s.phase === 'gameOver';
  return {
    phase: s.phase,
    round: s.round,
    target: s.target,
    dealer: s.dealer,
    cutter: cutterOf(s.dealer),
    turn: s.turn,
    dealNo: s.dealNo,
    mySeat: seat,
    myHand: seat === null ? [] : s.hands[seat],
    handCounts: s.hands.map((h) => h.length) as PlayerView['handCounts'],
    pile: s.pile.map((p) => (p.faceUp ? p.card : null)),
    deckCount: s.deck.length,
    tableCard: s.tableCard,
    dealerCard: s.dealerCard,
    capturedCounts: [s.captured[0].length, s.captured[1].length],
    knownPoints: [0, 1].map((t) =>
      s.captured[t].reduce((a, c) => a + (c.hidden ? 0 : cardPoints(c.card)), 0),
    ) as [number, number],
    basras: s.basras,
    scores: s.scores,
    history: s.history,
    events: s.events,
    eventSeq: s.eventSeq,
    lastCaptureTeam: s.lastCaptureTeam,
    winner: s.winner,
    played: includePlayed ? s.played : null,
    roundCaptured: over ? [s.captured[0].map((c) => c.card), s.captured[1].map((c) => c.card)] : null,
  };
}

export const teamName = (t: Team) => `Ekipi ${t + 1}`;
export { teamOf };
