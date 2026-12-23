import { describe, expect, it } from 'vitest';
import {
  applyBattleRatingUpdate,
  applyGlicko2,
  createInitialRating,
  inflateRatingDeviationForInactivity,
  isProvisionalRating,
  GLICKO2_DEFAULTS,
  type GlickoRating,
} from '../shared/glicko2';

const DAY = 86_400_000;

function settled(rating: number, deviation = 60, now = Date.now()): GlickoRating {
  return {
    rating,
    ratingDeviation: deviation,
    volatility: 0.06,
    ratedGames: 20,
    lastRatedAt: new Date(now - DAY).toISOString(),
  };
}

describe('Glicko-2 ratings', () => {
  it('starts at 1200 with high uncertainty and provisional status', () => {
    const initial = createInitialRating();
    expect(initial.rating).toBe(1200);
    expect(initial.ratingDeviation).toBe(350);
    expect(initial.volatility).toBeCloseTo(0.06, 5);
    expect(initial.ratedGames).toBe(0);
    expect(isProvisionalRating(initial)).toBe(true);
  });

  it('raises rating on a win and lowers deviation', () => {
    const start = createInitialRating();
    const next = applyGlicko2(
      start,
      [{ rating: 1200, ratingDeviation: 350, score: 1 }],
      Date.parse('2026-01-01T00:00:00Z'),
    );
    expect(next.rating).toBeGreaterThan(1200);
    expect(next.ratingDeviation).toBeLessThan(350);
    expect(next.ratedGames).toBe(1);
    expect(next.lastRatedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('lowers rating on a loss', () => {
    const next = applyGlicko2(
      settled(1500),
      [{ rating: 1500, ratingDeviation: 60, score: 0 }],
      Date.now(),
    );
    expect(next.rating).toBeLessThan(1500);
  });

  it('keeps equal settled ratings unchanged on a draw while reducing deviation', () => {
    const now = Date.parse('2026-02-01T00:00:00Z');
    const before = settled(1400, 80, now);
    const next = applyGlicko2(
      before,
      [{ rating: 1400, ratingDeviation: 80, score: 0.5 }],
      now,
    );
    expect(next.rating).toBe(1400);
    expect(next.ratingDeviation).toBeLessThan(80);
    expect(next.ratedGames).toBe(21);
  });

  it('moves unsettled ratings more than established ones', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    const provisional = applyGlicko2(
      { rating: 1200, ratingDeviation: 350, volatility: 0.06, ratedGames: 0 },
      [{ rating: 1200, ratingDeviation: 60, score: 1 }],
      now,
    );
    const established = applyGlicko2(
      settled(1200, 60, now),
      [{ rating: 1200, ratingDeviation: 60, score: 1 }],
      now,
    );
    expect(provisional.rating - 1200).toBeGreaterThan(established.rating - 1200);
  });

  it('updates both players from their pre-match ratings', () => {
    const now = Date.parse('2026-03-01T00:00:00Z');
    const a = settled(1500, 50, now);
    const b = settled(1300, 80, now);
    const pair = applyBattleRatingUpdate(a, b, 1, now);
    expect(pair.a.rating).toBeGreaterThan(1500);
    expect(pair.b.rating).toBeLessThan(1300);
    expect(pair.a.ratedGames).toBe(21);
    expect(pair.b.ratedGames).toBe(21);
  });

  it('treats a draw symmetrically for the same input', () => {
    const now = Date.parse('2026-03-01T00:00:00Z');
    const a = settled(1500, 70, now);
    const b = settled(1500, 70, now);
    const pair = applyBattleRatingUpdate(a, b, 0.5, now);
    expect(pair.a.rating).toBe(pair.b.rating);
    expect(pair.a.ratingDeviation).toBeCloseTo(pair.b.ratingDeviation, 5);
  });

  it('eventually drops provisional status after repeated rated games', () => {
    const start = Date.parse('2026-01-01T00:00:00Z');
    let player = createInitialRating();
    for (let index = 0; index < 60; index += 1) {
      const now = start + index * DAY;
      const opponent = settled(1200, 60, now);
      player = applyBattleRatingUpdate(
        player,
        { ...opponent, lastRatedAt: new Date(now).toISOString() },
        index % 2 === 0 ? 1 : 0,
        now,
      ).a;
    }
    expect(player.ratedGames).toBe(60);
    expect(isProvisionalRating(player)).toBe(false);
  });

  it('inflates deviation after inactivity and caps it', () => {
    const now = Date.parse('2026-06-01T00:00:00Z');
    const player: GlickoRating = {
      rating: 1500,
      ratingDeviation: 60,
      volatility: 0.06,
      ratedGames: 20,
      lastRatedAt: new Date(now - 10 * DAY).toISOString(),
    };
    expect(inflateRatingDeviationForInactivity(player, now).ratingDeviation).toBe(60);

    const inactive: GlickoRating = {
      ...player,
      lastRatedAt: new Date(now - 45 * DAY).toISOString(),
    };
    expect(inflateRatingDeviationForInactivity(inactive, now).ratingDeviation).toBe(
      60 + 15 * GLICKO2_DEFAULTS.inactivityRdPerDay,
    );

    const veryInactive: GlickoRating = {
      ...player,
      lastRatedAt: new Date(now - 500 * DAY).toISOString(),
    };
    expect(inflateRatingDeviationForInactivity(veryInactive, now).ratingDeviation).toBe(
      GLICKO2_DEFAULTS.maxRatingDeviation,
    );
  });

  it('gives an inactive player a larger update than an active one', () => {
    const now = Date.parse('2026-06-01T00:00:00Z');
    const active = { ...settled(1500, 60), lastRatedAt: new Date(now - DAY).toISOString() };
    const inactive = { ...active, lastRatedAt: new Date(now - 120 * DAY).toISOString() };
    const opponent = { rating: 1500, ratingDeviation: 60, score: 1 as const };
    const activeNext = applyGlicko2(active, [opponent], now);
    const inactiveNext = applyGlicko2(inactive, [opponent], now);
    expect(inactiveNext.rating - 1500).toBeGreaterThan(activeNext.rating - 1500);
  });

  it('never drops below the rating floor', () => {
    let player = settled(150, 350);
    for (let index = 0; index < 20; index += 1) {
      const now = Date.parse('2026-01-01T00:00:00Z') + index * 2 * DAY;
      player = applyGlicko2(
        { ...player, lastRatedAt: new Date(now).toISOString() },
        [{ rating: 2800, ratingDeviation: 40, score: 0 }],
        now,
      );
      expect(player.rating).toBeGreaterThanOrEqual(GLICKO2_DEFAULTS.ratingFloor);
    }
  });
});
