import { describe, expect, it } from 'vitest';
import { cutterOf, makeView, mulberry32, newGame, reducer } from '../engine';
import type { GameState, Seat } from '../engine';
import { chooseCard, chooseCut } from './bot';
import type { BotLevel } from './bot';

function playMatch(seed: number, levels: [BotLevel, BotLevel]): GameState {
  const rnd = mulberry32(seed);
  let s = newGame({ seed });
  let guard = 0;
  while (s.phase !== 'gameOver' && guard++ < 10000) {
    if (s.phase === 'cut') s = reducer(s, { type: 'CUT', seat: cutterOf(s.dealer), position: chooseCut(rnd) });
    else if (s.phase === 'roundEnd') s = reducer(s, { type: 'NEXT_ROUND' });
    else {
      const seat = s.turn as Seat;
      const cardId = chooseCard(makeView(s, seat, true), levels[seat % 2], rnd);
      const next = reducer(s, { type: 'PLAY_CARD', seat, cardId });
      expect(next).not.toBe(s); // bots always play legal cards
      s = next;
    }
  }
  return s;
}

function winRate(levels: [BotLevel, BotLevel], n: number) {
  let wins = 0;
  for (let i = 0; i < n; i++) if (playMatch(1000 + i, levels).winner === 0) wins++;
  return wins / n;
}

describe('bots', () => {
  it('medium beats easy most of the time', () => {
    expect(winRate(['medium', 'easy'], 30)).toBeGreaterThan(0.85);
  });
  it('hard beats easy most of the time', () => {
    expect(winRate(['hard', 'easy'], 30)).toBeGreaterThan(0.85);
  });
  it('hard beats medium', () => {
    expect(winRate(['hard', 'medium'], 40)).toBeGreaterThan(0.65);
  });
});
