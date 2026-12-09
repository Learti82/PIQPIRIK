import { mixSeed, mulberry32, newDeck, shuffle } from './deck';
import { basraValue, cutterOf, isCapture, MAX_CUT, MIN_CUT, nextSeat, teamOf } from './rules';
import { cancellableBasra, matchWinner, scoreRound } from './scoring';
import type { Card, GameAction, GameEvent, GameState, NewGameOptions, Seat, Team } from './types';

export const DEFAULT_TARGET = 151;
export const HAND_SIZE = 6;
export const DEAL_CHUNK = 3;

type EventInput = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, 'seq'> : never) : never;

function withEvent(state: GameState, ev: EventInput): GameState {
  const seq = state.eventSeq + 1;
  return { ...state, eventSeq: seq, events: [...state.events, { ...ev, seq } as GameEvent] };
}

/** Shuffled deck for a given round (deterministic from the game seed). */
export function deckForRound(seed: number, round: number): Card[] {
  return shuffle(newDeck(), mixSeed(seed, round));
}

function startRound(state: GameState, round: number, dealer: Seat): GameState {
  return {
    ...state,
    phase: 'cut',
    round,
    dealer,
    deck: deckForRound(state.seed, round),
    hands: [[], [], [], []],
    pile: [],
    captured: [[], []],
    basras: [],
    lastCaptureTeam: null,
    turn: cutterOf(dealer),
    dealNo: 0,
    tableCard: null,
    dealerCard: null,
    played: [],
  };
}

export function newGame(opts: NewGameOptions): GameState {
  const firstDealer = opts.firstDealer ?? ((mixSeed(opts.seed, 9999) % 4) as Seat);
  const base: GameState = {
    phase: 'cut',
    seed: opts.seed >>> 0,
    target: opts.target ?? DEFAULT_TARGET,
    round: 1,
    dealer: firstDealer,
    deck: [],
    hands: [[], [], [], []],
    pile: [],
    captured: [[], []],
    basras: [],
    lastCaptureTeam: null,
    turn: cutterOf(firstDealer),
    dealNo: 0,
    tableCard: null,
    dealerCard: null,
    played: [],
    scores: [0, 0],
    history: [],
    events: [],
    eventSeq: opts.eventSeq ?? 0,
    winner: null,
  };
  return startRound(base, 1, firstDealer);
}

/**
 * Deals 3 cards at a time, starting from the dealer's right, twice around:
 * 6 cards each. The dealer receives the last 3 cards, so the bottom card of
 * the deck ("dealer's last card") always ends up in the dealer's hand.
 */
export function deal(state: GameState): GameState {
  const deck = state.deck.slice();
  const hands = state.hands.map((h) => h.slice()) as GameState['hands'];
  const needed = HAND_SIZE * 4;
  if (deck.length < needed) throw new Error('Not enough cards to deal');
  for (let pass = 0; pass < HAND_SIZE / DEAL_CHUNK; pass++) {
    let seat = nextSeat(state.dealer);
    for (let i = 0; i < 4; i++) {
      hands[seat].push(...deck.splice(0, DEAL_CHUNK));
      seat = nextSeat(seat);
    }
  }
  const dealNo = state.dealNo + 1;
  return withEvent({ ...state, deck, hands, dealNo }, { type: 'deal', dealNo });
}

/**
 * Applies the cut. `position` = number of cards the cutter lifts off the top.
 * From the bottom of that portion: 1 card face up on the table, 3 face down under it,
 * then 1 more face up which becomes the bottom card of the deck (goes to the dealer).
 *
 * A Jack is never turned face up: if a card to be shown is a J, it goes back into
 * the deck unseen (at a random place) and the next card from the bottom is shown instead.
 */
export function applyCut(state: GameState, position: number): GameState {
  const pos = Math.max(MIN_CUT, Math.min(MAX_CUT, Math.round(position)));
  const portion = state.deck.slice(0, pos); // the cutter's cards, top → bottom
  const dealerRest = state.deck.slice(pos);
  // take from the bottom of the cutter's portion (in the extreme case of running out, from the dealer's)
  const fromBottom = (): Card => (portion.length ? portion.pop()! : dealerRest.pop()!);
  const returnedJacks: Card[] = [];
  const faceUpCard = (): Card => {
    let c = fromBottom();
    while (c.rank === 'J') {
      returnedJacks.push(c);
      c = fromBottom();
    }
    return c;
  };
  const tableCard = faceUpCard();
  const faceDown = [fromBottom(), fromBottom(), fromBottom()]; // face down – a J is fine here
  const dealerCard = faceUpCard();
  const rest = [...dealerRest, ...portion];
  const rnd = mulberry32(mixSeed(state.seed, state.round * 7919 + 1));
  for (const j of returnedJacks) rest.splice(Math.floor(rnd() * (rest.length + 1)), 0, j);
  const newDeckOrder = [...rest, dealerCard];
  let s: GameState = {
    ...state,
    deck: newDeckOrder,
    pile: [...faceDown.map((card) => ({ card, faceUp: false })), { card: tableCard, faceUp: true }],
    tableCard,
    dealerCard,
    phase: 'play',
    turn: nextSeat(state.dealer),
  };
  s = withEvent(s, { type: 'cut', seat: cutterOf(state.dealer) });
  return deal(s);
}

export function validate(state: GameState, action: GameAction): string | null {
  switch (action.type) {
    case 'CUT':
      if (state.phase !== 'cut') return 'Nuk është koha për të prerë';
      if (action.seat !== cutterOf(state.dealer)) return 'Nuk je ti që pret letrat';
      if (!Number.isFinite(action.position)) return 'Pozicion i pavlefshëm';
      return null;
    case 'PLAY_CARD': {
      if (state.phase !== 'play') return 'Nuk është koha për të luajtur';
      if (action.seat !== state.turn) return 'Nuk është radha jote';
      const hand = state.hands[action.seat];
      if (!hand.some((c) => c.id === action.cardId)) return 'Nuk e ke këtë letër';
      return null;
    }
    case 'NEXT_ROUND':
      if (state.phase !== 'roundEnd') return 'Raundi nuk ka mbaruar';
      return null;
  }
}

function finishRound(state: GameState): GameState {
  const leftover = state.pile;
  const leftoverTo: Team | null = state.lastCaptureTeam ?? (leftover.length ? teamOf(state.dealer) : null);
  const captured = [state.captured[0].slice(), state.captured[1].slice()] as GameState['captured'];
  if (leftoverTo !== null) {
    captured[leftoverTo].push(...leftover.map((p) => ({ card: p.card, hidden: !p.faceUp })));
  }
  const { teams, majorityBurned } = scoreRound({
    captured: [captured[0].map((c) => c.card), captured[1].map((c) => c.card)],
    basras: state.basras,
  });
  const totals: [number, number] = [state.scores[0] + teams[0].total, state.scores[1] + teams[1].total];
  const winner = matchWinner(totals, state.target);
  const result = { round: state.round, teams, majorityBurned, lastCaptureTeam: state.lastCaptureTeam, totals };
  const s: GameState = {
    ...state,
    pile: [],
    captured,
    scores: totals,
    history: [...state.history, result],
    phase: winner === null ? 'roundEnd' : 'gameOver',
    winner,
  };
  return withEvent(s, { type: 'roundEnd', leftoverTo, leftover: leftover.length });
}

function playCard(state: GameState, seat: Seat, cardId: string): GameState {
  const hand = state.hands[seat];
  const card = hand.find((c) => c.id === cardId)!;
  const hands = state.hands.map((h, i) => (i === seat ? h.filter((c) => c.id !== cardId) : h)) as GameState['hands'];
  const played = [...state.played, { seat, card }];
  let s: GameState;
  if (isCapture(card, state.pile)) {
    const team = teamOf(seat);
    const basra = basraValue(card, state.pile);
    const taken = state.pile;
    let basras = state.basras;
    let cancels = false;
    if (basra) {
      // "baster mbi baster": a basra cancels the opponents' last basra and scores nothing itself
      const idx = cancellableBasra(basras, team);
      cancels = idx >= 0;
      basras = basras.map((b, i) => (i === idx ? { ...b, cancelled: true } : b));
      basras = [...basras, { seat, team, points: basra, card, cancelled: false, cancels }];
    }
    const captured = [state.captured[0].slice(), state.captured[1].slice()] as GameState['captured'];
    captured[team].push(...state.pile.map((p) => ({ card: p.card, hidden: !p.faceUp })), { card, hidden: false });
    s = {
      ...state,
      hands,
      played,
      pile: [],
      captured,
      lastCaptureTeam: team,
      basras,
    };
    s = withEvent(s, { type: 'capture', seat, card, taken, basra, cancels });
  } else {
    s = { ...state, hands, played, pile: [...state.pile, { card, faceUp: true }] };
    s = withEvent(s, { type: 'place', seat, card });
  }
  s = { ...s, turn: nextSeat(seat) };
  if (s.hands.every((h) => h.length === 0)) {
    if (s.deck.length > 0) {
      s = deal(s);
    } else {
      s = finishRound(s);
    }
  }
  return s;
}

/** Pure reducer. Invalid actions return the same state object. */
export function reducer(state: GameState, action: GameAction): GameState {
  if (validate(state, action)) return state;
  state = { ...state, events: [] };
  switch (action.type) {
    case 'CUT':
      return applyCut(state, action.position);
    case 'PLAY_CARD':
      return playCard(state, action.seat, action.cardId);
    case 'NEXT_ROUND':
      return startRound(state, state.round + 1, nextSeat(state.dealer));
  }
}
