import { describe, expect, it } from 'vitest';
import {
  applyCut,
  basraValue,
  cardFromId,
  cardPoints,
  cutterOf,
  deckForRound,
  basraPoints,
  isCapture,
  makeView,
  matchWinner,
  newDeck,
  newGame,
  reducer,
  scoreRound,
  shuffle,
  teamOf,
  validate,
} from './index';
import type { Card, GameState, PileCard, Seat } from './index';

const c = (id: string): Card => cardFromId(id);
const up = (...ids: string[]): PileCard[] => ids.map((id) => ({ card: c(id), faceUp: true }));

/** Builds a mid-game state with chosen hands & pile. */
function custom(opts: {
  hands: string[][];
  pile?: PileCard[];
  turn?: Seat;
  deck?: string[];
  dealer?: Seat;
}): GameState {
  const g = newGame({ seed: 1, firstDealer: opts.dealer ?? 0 });
  return {
    ...g,
    phase: 'play',
    deck: (opts.deck ?? []).map(c),
    hands: opts.hands.map((h) => h.map(c)) as GameState['hands'],
    pile: opts.pile ?? [],
    turn: opts.turn ?? 1,
    dealNo: 2,
  };
}

const play = (s: GameState, seat: Seat, id: string) => reducer(s, { type: 'PLAY_CARD', seat, cardId: id });

describe('deck', () => {
  it('has 52 unique cards', () => {
    const d = newDeck();
    expect(d).toHaveLength(52);
    expect(new Set(d.map((x) => x.id)).size).toBe(52);
  });
  it('seeded shuffle is deterministic and a permutation', () => {
    const a = shuffle(newDeck(), 42);
    const b = shuffle(newDeck(), 42);
    const other = shuffle(newDeck(), 43);
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id));
    expect(a.map((x) => x.id)).not.toEqual(other.map((x) => x.id));
    expect(new Set(a.map((x) => x.id)).size).toBe(52);
  });
});

describe('cut & deal', () => {
  it('cutter is the dealer’s left, first player is the dealer’s right', () => {
    const g = newGame({ seed: 7, firstDealer: 2 });
    expect(g.phase).toBe('cut');
    expect(cutterOf(2)).toBe(1);
    expect(g.turn).toBe(1);
    expect(validate(g, { type: 'CUT', seat: 0, position: 20 })).not.toBeNull();
    const s = reducer(g, { type: 'CUT', seat: 1, position: 20 });
    expect(s.phase).toBe('play');
    expect(s.turn).toBe(3);
  });

  it('puts 4 cards on the table (top face up), reveals the dealer card, deals 6 each', () => {
    // pick a seed whose cut does not touch a Jack, so positions are exact
    let seed = 123;
    const pos = 20;
    const touchesJack = (d: Card[]) => [1, 2, 3, 4, 5].some((k) => d[pos - k].rank === 'J');
    while (touchesJack(deckForRound(seed, 1))) seed++;
    const g = newGame({ seed, firstDealer: 0 });
    const deck = deckForRound(seed, 1);
    const s = applyCut(g, pos);
    expect(s.pile).toHaveLength(4);
    expect(s.pile.map((p) => p.faceUp)).toEqual([false, false, false, true]);
    expect(s.tableCard!.id).toBe(deck[pos - 1].id);
    expect(s.pile[3].card.id).toBe(deck[pos - 1].id);
    expect(s.dealerCard!.id).toBe(deck[pos - 5].id);
    for (const h of s.hands) expect(h).toHaveLength(6);
    expect(s.deck).toHaveLength(24);
    // the dealer card is the bottom card of the deck
    expect(s.deck[s.deck.length - 1].id).toBe(s.dealerCard!.id);
    // conservation
    const all = [...s.deck, ...s.hands.flat(), ...s.pile.map((p) => p.card)].map((x) => x.id);
    expect(new Set(all).size).toBe(52);
  });

  it('the dealer’s last card ends up in the dealer’s hand on the second deal', () => {
    for (const dealer of [0, 1, 2, 3] as Seat[]) {
      let s = reducer(newGame({ seed: 99 + dealer, firstDealer: dealer }), {
        type: 'CUT',
        seat: cutterOf(dealer),
        position: 30,
      });
      const dc = s.dealerCard!.id;
      // play out the first deal
      while (s.dealNo === 1) s = play(s, s.turn, s.hands[s.turn][0].id);
      expect(s.dealNo).toBe(2);
      expect(s.deck).toHaveLength(0);
      expect(s.hands[dealer].some((x) => x.id === dc)).toBe(true);
    }
  });
});

describe('a Jack is never shown face up at the cut', () => {
  const ids = (cs: Card[]) => cs.map((x) => x.id);
  const withDeck = (top: string[]) => {
    const g = newGame({ seed: 5, firstDealer: 0 });
    const rest = g.deck.filter((x) => !top.includes(x.id));
    return { ...g, deck: [...top.map(c), ...rest] };
  };

  it('a J that would be the table card goes back into the deck; the next card is shown', () => {
    // portion of 8: bottom card (index 7) is JS
    const top = ['2C', '3C', '4C', '5C', '6C', '7C', '8C', 'JS'];
    const s = applyCut(withDeck(top), 8);
    expect(s.tableCard!.id).toBe('8C');
    expect(s.pile.map((p) => p.card.id)).toEqual(['7C', '6C', '5C', '8C']);
    expect(s.dealerCard!.id).toBe('4C');
    const all = [...s.deck, ...s.hands.flat()];
    expect(ids(all)).toContain('JS'); // still in play, just never shown
    expect(all).toHaveLength(48);
  });

  it('a J that would be the dealer card is skipped too; face-down Jacks are fine', () => {
    const top = ['2C', '3C', '4C', 'JD', 'JH', 'JC', '8C', '9C', '10C'];
    const s = applyCut(withDeck(top), 9);
    expect(s.tableCard!.id).toBe('10C');
    // face down: 9C 8C JC (a J face down is allowed)
    expect(s.pile.map((p) => p.card.id)).toEqual(['9C', '8C', 'JC', '10C']);
    // JH and JD are skipped for the dealer card → 4C
    expect(s.dealerCard!.id).toBe('4C');
  });

  it('works even with all four Jacks at the bottom of the smallest cut', () => {
    const top = ['2C', '3C', '4C', '5C', 'JS', 'JH', 'JD', 'JC'];
    const s = applyCut(withDeck(top), 8);
    expect(s.tableCard!.id).toBe('5C');
    expect(s.dealerCard!.rank).not.toBe('J');
    const everything = [...s.deck, ...s.hands.flat(), ...s.pile.map((p) => p.card)];
    expect(new Set(ids(everything)).size).toBe(52);
  });

  it('never shows a J for any seed / cut position', () => {
    for (let seed = 0; seed < 300; seed++) {
      const pos = 8 + (seed % 37);
      const s = reducer(newGame({ seed, firstDealer: 0 }), { type: 'CUT', seat: 3, position: pos });
      expect(s.tableCard!.rank).not.toBe('J');
      expect(s.dealerCard!.rank).not.toBe('J');
      const everything = [...s.deck, ...s.hands.flat(), ...s.pile.map((p) => p.card)];
      expect(new Set(ids(everything)).size).toBe(52);
    }
  });
});

describe('capture rules', () => {
  it('captures by matching rank, taking the whole pile incl. face-down cards', () => {
    const pile: PileCard[] = [
      { card: c('3S'), faceUp: false },
      { card: c('4S'), faceUp: false },
      { card: c('5S'), faceUp: false },
      { card: c('9H'), faceUp: true },
    ];
    const s0 = custom({ hands: [['2H'], ['9D'], ['3H'], ['4H']], pile, turn: 1 });
    const s = play(s0, 1, '9D');
    expect(s.pile).toHaveLength(0);
    expect(s.captured[1]).toHaveLength(5);
    expect(s.captured[1].filter((x) => x.hidden)).toHaveLength(3);
    expect(s.lastCaptureTeam).toBe(1);
    expect(s.basras).toHaveLength(0);
    expect(s.turn).toBe(2);
  });

  it('non-matching card is placed on top', () => {
    const s = play(custom({ hands: [['2H'], ['8D'], ['3H'], ['4H']], pile: up('9H'), turn: 1 }), 1, '8D');
    expect(s.pile.map((p) => p.card.id)).toEqual(['9H', '8D']);
    expect(s.captured[1]).toHaveLength(0);
  });

  it('Jack captures any pile', () => {
    expect(isCapture(c('JS'), up('5H', '9C'))).toBe(true);
    const s = play(custom({ hands: [['2H'], ['JD'], ['3H'], ['4H']], pile: up('5H', 'KC'), turn: 1 }), 1, 'JD');
    expect(s.pile).toHaveLength(0);
    expect(s.captured[1].map((x) => x.card.id)).toEqual(['5H', 'KC', 'JD']);
  });

  it('Jack on an empty table is just placed', () => {
    expect(isCapture(c('JS'), [])).toBe(false);
    const s = play(custom({ hands: [['2H'], ['JD'], ['3H'], ['4H']], pile: [], turn: 1 }), 1, 'JD');
    expect(s.pile.map((p) => p.card.id)).toEqual(['JD']);
  });
});

describe('basra', () => {
  it('same rank on a single card = 10', () => {
    expect(basraValue(c('7S'), up('7H'))).toBe(10);
    const s = play(custom({ hands: [['2H'], ['7S'], ['3H'], ['4H']], pile: up('7H'), turn: 1 }), 1, '7S');
    expect(s.basras).toEqual([{ seat: 1, team: 1, points: 10, card: c('7S'), cancelled: false, cancels: false }]);
    const ev = s.events.find((e) => e.type === 'capture');
    expect(ev && ev.type === 'capture' && ev.basra).toBe(10);
  });

  it('J on a single J = 25', () => {
    expect(basraValue(c('JS'), up('JH'))).toBe(25);
    const s = play(custom({ hands: [['JS'], ['2C'], ['3H'], ['4H']], pile: up('JH'), turn: 0 }), 0, 'JS');
    expect(s.basras[0].points).toBe(25);
    expect(s.basras[0].team).toBe(0);
  });

  it('J on a single non-J is a normal capture, not a basra', () => {
    expect(basraValue(c('JS'), up('5H'))).toBe(0);
    const s = play(custom({ hands: [['JS'], ['2C'], ['3H'], ['4H']], pile: up('5H'), turn: 0 }), 0, 'JS');
    expect(s.basras).toHaveLength(0);
    expect(s.captured[0]).toHaveLength(2);
  });

  it('matching on a pile of 2+ cards is not a basra', () => {
    expect(basraValue(c('7S'), up('2H', '7H'))).toBe(0);
  });

  it('full sequence: throw on empty table then opponent basras', () => {
    let s = custom({ hands: [['QS', '4C'], ['QH', '5C'], ['3H', '6C'], ['4H', '7C']], pile: [], turn: 0 });
    s = play(s, 0, 'QS');
    s = play(s, 1, 'QH');
    expect(s.basras).toHaveLength(1);
    expect(s.basras[0].team).toBe(1);
  });
});

describe('baster mbi baster (counter-basra)', () => {
  // seat 0 (team 0) basras, then seat 1 (team 1) basras back
  const twoBasras = () => {
    let s = custom({
      hands: [['QS', '4C', '9D'], ['QH', '5C', '9H'], ['3H', '6C', '8D'], ['4H', '7C', '8S']],
      pile: up('QD'),
      turn: 0,
    });
    s = play(s, 0, 'QS'); // team 0: baster +10
    s = play(s, 1, '5C'); // thrown on the empty table
    s = play(s, 2, '6C');
    s = play(s, 3, '7C');
    s = play(s, 0, '4C'); // pile: 5C 6C 7C 4C
    return s;
  };

  it('an opponent basra cancels the earlier +10 and scores nothing itself', () => {
    let s = custom({
      hands: [['QS', '4C'], ['QH', '5C'], ['3H', '6C'], ['4H', '7C']],
      pile: up('QD'),
      turn: 0,
    });
    s = play(s, 0, 'QS'); // team 0 basra on QD → +10
    expect(s.basras.map(basraPoints)).toEqual([10]);
    s = play(s, 1, '5C'); // team 1 throws on empty table
    s = play(s, 2, '3H'); // team 0 places
    s = play(s, 3, '4H'); // team 1 places
    expect(s.basras).toHaveLength(1);
    // now a fresh single card and the opponent basras it
    let t = custom({
      hands: [['8C'], ['8D'], ['2H'], ['3S']],
      pile: [],
      turn: 0,
    });
    t = { ...t, basras: s.basras };
    t = play(t, 0, '8C'); // team 0 throws on empty table
    t = play(t, 1, '8D'); // team 1 basra → cancels team 0's +10
    expect(t.basras).toHaveLength(2);
    expect(t.basras[0].cancelled).toBe(true);
    expect(t.basras[1].cancels).toBe(true);
    expect(t.basras.map(basraPoints)).toEqual([0, 0]);
    const ev = t.events.find((e) => e.type === 'capture');
    expect(ev && ev.type === 'capture' && ev.cancels).toBe(true);
  });

  it('without an earlier opposing basra it is a normal +10', () => {
    const s = twoBasras();
    expect(s.basras.map(basraPoints)).toEqual([10]);
  });

  it('a partner’s basra does not cancel; after a cancel the next basra scores again', () => {
    let s = custom({ hands: [['7C', 'KC'], ['7D', 'KD'], ['7H', 'KH'], ['2S', '3S']], pile: up('7S'), turn: 0 });
    s = play(s, 0, '7C'); // team 0: +10
    s = play(s, 1, '7D'); // placed on empty table
    s = play(s, 2, '7H'); // team 0 (partner) basra: +10, no cancel
    expect(s.basras.map(basraPoints)).toEqual([10, 10]);
    s = play(s, 3, '2S'); // placed
    s = play(s, 0, 'KC'); // placed on 2S
    s = play(s, 1, 'KD'); // capture of 2 cards, not a basra
    expect(s.basras).toHaveLength(2);
    s = play(s, 2, 'KH'); // empty table
    s = play(s, 3, '3S'); // no basra
    expect(s.basras.map(basraPoints)).toEqual([10, 10]);

    // team 1 basras: cancels team 0's most recent one only
    const b = [...s.basras];
    let t = custom({ hands: [['5C', '9C'], ['5D', '9D'], ['5H', '2D'], ['5S', '3D']], pile: [], turn: 0 });
    t = { ...t, basras: b };
    t = play(t, 0, '5C');
    t = play(t, 1, '5D'); // team 1 basra → cancels one of team 0's
    expect(t.basras.map(basraPoints)).toEqual([10, 0, 0]);
    t = play(t, 2, '5H'); // empty table
    t = play(t, 3, '5S'); // team 1 basra again → cancels team 0's remaining one
    expect(t.basras.map(basraPoints)).toEqual([0, 0, 0, 0]);
    t = play(t, 0, '9C'); // empty table
    t = play(t, 1, '9D'); // team 0 has nothing left to cancel → +10
    expect(t.basras.map(basraPoints)).toEqual([0, 0, 0, 0, 10]);
  });

  it('J on J (25) is cancelled in full by an opponent basra', () => {
    let s = custom({ hands: [['JS', '6C'], ['6D', '2C'], ['3H', '4D'], ['4H', '5D']], pile: up('JH'), turn: 0 });
    s = play(s, 0, 'JS'); // +25
    s = play(s, 1, '2C'); // thrown on the empty table
    expect(s.basras.map(basraPoints)).toEqual([25]);
    s = play(s, 2, '3H');
    s = play(s, 3, '4H');
    s = play(s, 0, '6C'); // pile: 2C 3H 4H 6C
    let t = custom({ hands: [['6S'], ['6H'], ['2D'], ['3D']], pile: [], turn: 0 });
    t = { ...t, basras: s.basras };
    t = play(t, 0, '6S');
    t = play(t, 1, '6H');
    expect(t.basras.map(basraPoints)).toEqual([0, 0]);
  });
});

describe('letrat e para – the first face-down cards', () => {
  it('only the team that takes them can see them', () => {
    let s = reducer(newGame({ seed: 11, firstDealer: 0 }), { type: 'CUT', seat: 3, position: 20 });
    const hidden = s.pile.filter((p) => !p.faceUp).map((p) => p.card.id).sort();
    // play until the first capture
    while (s.captured[0].length + s.captured[1].length === 0) s = play(s, s.turn, s.hands[s.turn][0].id);
    const team = s.captured[0].length ? 0 : 1;
    const seats = [0, 1, 2, 3] as Seat[];
    for (const seat of seats) {
      const v = makeView(s, seat, false);
      const ev = v.events.find((e) => e.type === 'capture');
      if (seat % 2 === team) {
        expect(v.secretCards.map((x) => x.id).sort()).toEqual(hidden);
        expect(ev && ev.type === 'capture' && ev.taken.every((x) => x !== null)).toBe(true);
      } else {
        expect(v.secretCards).toEqual([]);
        expect(ev && ev.type === 'capture' && ev.taken.filter((x) => x === null)).toHaveLength(3);
        for (const id of hidden) {
          const leaked = JSON.stringify({ ...v, roundCaptured: null }).includes(`"id":"${id}"`);
          const publiclyKnown = v.myHand.some((x) => x.id === id) || (v.played ?? []).some((p) => p.card.id === id);
          expect(leaked && !publiclyKnown).toBe(false);
        }
      }
    }
    // knownPoints differ: the taking team counts its secret cards, opponents don't
    const own = makeView(s, team as Seat, false).knownPoints[team];
    const opp = makeView(s, (team + 1) as Seat, false).knownPoints[team];
    const secretPts = s.captured[team].filter((x) => x.hidden).reduce((a, x) => a + cardPoints(x.card), 0);
    expect(own - opp).toBe(secretPts);
  });
});

describe('end of round', () => {
  it('remaining table cards go to the team that captured last', () => {
    // seat 1 captures, then seats 2,3,0 place cards; hands then empty & deck empty → round ends
    let s = custom({ hands: [['8C'], ['9S'], ['3H'], ['4H']], pile: up('9H'), turn: 1 });
    s = play(s, 1, '9S'); // team 1 captures 2 cards
    s = play(s, 2, '3H');
    s = play(s, 3, '4H');
    s = play(s, 0, '8C');
    expect(s.phase === 'roundEnd' || s.phase === 'gameOver').toBe(true);
    expect(s.captured[1].map((x) => x.card.id).sort()).toEqual(['3H', '4H', '8C', '9H', '9S'].sort());
    expect(s.captured[0]).toHaveLength(0);
    const ev = s.events.find((e) => e.type === 'roundEnd');
    expect(ev && ev.type === 'roundEnd' && ev.leftoverTo).toBe(1);
    expect(s.history).toHaveLength(1);
  });

  it('after the first deal is played out, a new deal of 6 each follows', () => {
    let s = reducer(newGame({ seed: 5, firstDealer: 3 }), { type: 'CUT', seat: 2, position: 25 });
    for (let i = 0; i < 24; i++) s = play(s, s.turn, s.hands[s.turn][0].id);
    expect(s.dealNo).toBe(2);
    for (const h of s.hands) expect(h).toHaveLength(6);
    expect(s.deck).toHaveLength(0);
    expect(s.phase).toBe('play');
  });
});

describe('scoring', () => {
  it('card point values', () => {
    expect(cardPoints(c('AS'))).toBe(1);
    expect(cardPoints(c('KH'))).toBe(1);
    expect(cardPoints(c('QD'))).toBe(1);
    expect(cardPoints(c('JC'))).toBe(1);
    expect(cardPoints(c('10S'))).toBe(1);
    expect(cardPoints(c('10D'))).toBe(2);
    expect(cardPoints(c('2C'))).toBe(1);
    expect(cardPoints(c('2D'))).toBe(0);
    expect(cardPoints(c('9H'))).toBe(0);
    expect(newDeck().reduce((s, x) => s + cardPoints(x), 0)).toBe(22);
  });

  it('a round totals 25 points (excluding basras) for any split with a majority', () => {
    for (let seed = 0; seed < 50; seed++) {
      const d = shuffle(newDeck(), seed);
      const k = 10 + (seed % 33); // never 26
      if (k === 26) continue;
      const r = scoreRound({ captured: [d.slice(0, k), d.slice(k)], basras: [] });
      expect(r.majorityBurned).toBe(false);
      expect(r.teams[0].cardPoints + r.teams[1].cardPoints).toBe(25);
      expect(r.teams[0].majority + r.teams[1].majority).toBe(3);
      expect(k > 26 ? r.teams[0].majority : r.teams[1].majority).toBe(3);
    }
  });

  it('26–26: the 3 majority points are burned → 22 total', () => {
    const d = shuffle(newDeck(), 77);
    const r = scoreRound({ captured: [d.slice(0, 26), d.slice(26)], basras: [] });
    expect(r.majorityBurned).toBe(true);
    expect(r.teams[0].majority).toBe(0);
    expect(r.teams[1].majority).toBe(0);
    expect(r.teams[0].cardPoints + r.teams[1].cardPoints).toBe(22);
  });

  it('basras are added on top', () => {
    const d = newDeck();
    const r = scoreRound({
      captured: [d.slice(0, 30), d.slice(30)],
      basras: [
        { seat: 0, team: 0, points: 10, card: c('5S'), cancelled: false, cancels: false },
        { seat: 3, team: 1, points: 25, card: c('JS'), cancelled: false, cancels: false },
        // cancelled pair: neither scores
        { seat: 1, team: 1, points: 10, card: c('6S'), cancelled: true, cancels: false },
        { seat: 2, team: 0, points: 10, card: c('6H'), cancelled: false, cancels: true },
      ],
    });
    expect(r.teams[0].basra).toBe(10);
    expect(r.teams[1].basra).toBe(25);
    expect(r.teams[0].total + r.teams[1].total).toBe(25 + 35);
  });

  it('match winner at 151; both over → higher wins; tie → play on', () => {
    expect(matchWinner([150, 100], 151)).toBeNull();
    expect(matchWinner([151, 100], 151)).toBe(0);
    expect(matchWinner([160, 170], 151)).toBe(1);
    expect(matchWinner([160, 160], 151)).toBeNull();
  });
});

describe('full random games', () => {
  it('conserve cards and score 25 (or 22) + basras every round, until 151', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = newGame({ seed });
      let rnd = seed;
      const next = () => (rnd = (rnd * 1103515245 + 12345) >>> 0);
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 5000) {
        if (s.phase === 'cut') s = reducer(s, { type: 'CUT', seat: cutterOf(s.dealer), position: 8 + (next() % 37) });
        else if (s.phase === 'play') {
          const hand = s.hands[s.turn];
          const before = s;
          s = play(s, s.turn, hand[next() % hand.length].id);
          expect(s).not.toBe(before);
          if (s.phase === 'play') {
            const ids = [
              ...s.deck,
              ...s.hands.flat(),
              ...s.pile.map((p) => p.card),
              ...s.captured.flat().map((x) => x.card),
            ].map((x) => x.id);
            expect(ids).toHaveLength(52);
            expect(new Set(ids).size).toBe(52);
          }
        } else if (s.phase === 'roundEnd') {
          const r = s.history[s.history.length - 1];
          const basra = s.basras.reduce((a, b) => a + basraPoints(b), 0);
          expect(r.teams[0].cardCount + r.teams[1].cardCount).toBe(52);
          expect(r.teams[0].total + r.teams[1].total).toBe((r.majorityBurned ? 22 : 25) + basra);
          const prevDealer = s.dealer;
          s = reducer(s, { type: 'NEXT_ROUND' });
          expect(s.dealer).toBe((prevDealer + 1) % 4);
        }
      }
      expect(s.phase).toBe('gameOver');
      expect(s.winner).not.toBeNull();
      const [a, b] = s.scores;
      expect(Math.max(a, b)).toBeGreaterThanOrEqual(151);
      expect(s.winner === 0 ? a > b : b > a).toBe(true);
    }
  });

  it('dealer rotates to the right each round', () => {
    let s = newGame({ seed: 3, firstDealer: 1 });
    s = reducer(s, { type: 'CUT', seat: 0, position: 20 });
    while (s.phase === 'play') s = play(s, s.turn, s.hands[s.turn][0].id);
    expect(s.phase).toBe('roundEnd');
    s = reducer(s, { type: 'NEXT_ROUND' });
    expect(s.dealer).toBe(2);
    expect(s.round).toBe(2);
    expect(s.phase).toBe('cut');
    expect(s.turn).toBe(cutterOf(2));
  });

  it('rejects invalid actions without changing state', () => {
    const s = reducer(newGame({ seed: 1, firstDealer: 0 }), { type: 'CUT', seat: 3, position: 20 });
    const wrongSeat = ((s.turn + 1) % 4) as Seat;
    expect(reducer(s, { type: 'PLAY_CARD', seat: wrongSeat, cardId: s.hands[wrongSeat][0].id })).toBe(s);
    expect(reducer(s, { type: 'PLAY_CARD', seat: s.turn, cardId: 'XX' })).toBe(s);
    expect(reducer(s, { type: 'NEXT_ROUND' })).toBe(s);
    expect(teamOf(0)).toBe(teamOf(2));
    expect(teamOf(1)).toBe(teamOf(3));
  });
});
