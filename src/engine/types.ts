export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface Card {
  /** Unique id, e.g. "10D", "AS", "2C" */
  id: string;
  rank: Rank;
  suit: Suit;
}

/** Seats 0..3, numbered counter-clockwise: next player = (seat + 1) % 4. */
export type Seat = 0 | 1 | 2 | 3;
/** Team 0 = seats 0 & 2, Team 1 = seats 1 & 3. */
export type Team = 0 | 1;

export interface PileCard {
  card: Card;
  /** false for the 3 face-down cards placed on the table at the cut */
  faceUp: boolean;
}

export interface CapturedCard {
  card: Card;
  /** true if the card was never seen face up (face-down cut card) */
  hidden: boolean;
}

export interface Basra {
  seat: Seat;
  team: Team;
  /** nominal value: 10, or 25 for J on J */
  points: 10 | 25;
  card: Card;
  /** cancelled by a later basra of the opposing team → worth 0 */
  cancelled: boolean;
  /** this basra cancelled an earlier opposing basra → worth 0 itself */
  cancels: boolean;
}

export type GamePhase = 'cut' | 'play' | 'roundEnd' | 'gameOver';

export interface TeamRoundScore {
  /** A, K, Q, J, 10 – 1 point each */
  honours: number;
  /** 2♣ */
  twoClubs: number;
  /** 10♦ extra point */
  tenDiamonds: number;
  /** 3 points for 27+ cards */
  majority: number;
  basra: number;
  cardCount: number;
  /** honours + twoClubs + tenDiamonds + majority */
  cardPoints: number;
  total: number;
}

export interface RoundResult {
  round: number;
  teams: [TeamRoundScore, TeamRoundScore];
  /** true when 26–26 and the 3 majority points are burned */
  majorityBurned: boolean;
  lastCaptureTeam: Team | null;
  /** Totals after this round */
  totals: [number, number];
}

export type GameEvent =
  | { seq: number; type: 'place'; seat: Seat; card: Card }
  | {
      seq: number;
      type: 'capture';
      seat: Seat;
      card: Card;
      /** the captured pile (face-down cards are masked per viewer in the view) */
      taken: PileCard[];
      basra: 0 | 10 | 25;
      /** the basra cancelled the opponents' last basra instead of scoring */
      cancels: boolean;
    }
  | { seq: number; type: 'deal'; dealNo: number }
  | { seq: number; type: 'cut'; seat: Seat }
  | { seq: number; type: 'roundEnd'; leftoverTo: Team | null; leftover: number };

export interface PlayedEntry {
  seat: Seat;
  card: Card;
}

export interface GameState {
  phase: GamePhase;
  seed: number;
  target: number;
  round: number;
  dealer: Seat;
  /** index 0 = top of deck (dealt first) */
  deck: Card[];
  hands: [Card[], Card[], Card[], Card[]];
  /** last element = top card */
  pile: PileCard[];
  captured: [CapturedCard[], CapturedCard[]];
  basras: Basra[];
  lastCaptureTeam: Team | null;
  turn: Seat;
  /** Number of the current deal within the round (1 or 2) */
  dealNo: number;
  /** Card turned face up on the table at the cut */
  tableCard: Card | null;
  /** Card turned face up at the bottom of the deck – goes to the dealer on the last deal */
  dealerCard: Card | null;
  /** Every card played from a hand this round, in order */
  played: PlayedEntry[];
  scores: [number, number];
  history: RoundResult[];
  /** Events produced by the most recent action (for UI animations) */
  events: GameEvent[];
  eventSeq: number;
  winner: Team | null;
}

export type GameAction =
  | { type: 'CUT'; seat: Seat; position: number }
  | { type: 'PLAY_CARD'; seat: Seat; cardId: string }
  | { type: 'NEXT_ROUND' };

export interface NewGameOptions {
  seed: number;
  firstDealer?: Seat;
  target?: number;
  /** continue event numbering from a previous game (so UIs never see the counter go back) */
  eventSeq?: number;
}
