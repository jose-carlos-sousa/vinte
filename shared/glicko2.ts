export interface GlickoRating {
  rating: number;
  ratingDeviation: number;
  volatility: number;
  ratedGames: number;
  lastRatedAt?: string;
}

export interface GlickoConfig {
  initialRating: number;
  initialRatingDeviation: number;
  initialVolatility: number;
  tau: number;
  provisionalRatedGames: number;
  provisionalRatingDeviation: number;
  ratingFloor: number;
  maxRatingDeviation: number;
  inactivityThresholdDays: number;
  inactivityRdPerDay: number;
  scale: number;
  convergence: number;
}

export const GLICKO2_DEFAULTS: GlickoConfig = {
  initialRating: 1200,
  initialRatingDeviation: 350,
  initialVolatility: 0.06,
  tau: 0.5,
  provisionalRatedGames: 10,
  provisionalRatingDeviation: 100,
  ratingFloor: 100,
  maxRatingDeviation: 350,
  inactivityThresholdDays: 30,
  inactivityRdPerDay: 3,
  scale: 173.7178,
  convergence: 1e-6,
};

export interface GlickoOpponent {
  rating: number;
  ratingDeviation: number;
  score: 0 | 0.5 | 1;
}

export function createInitialRating(config: GlickoConfig = GLICKO2_DEFAULTS): GlickoRating {
  return {
    rating: config.initialRating,
    ratingDeviation: config.initialRatingDeviation,
    volatility: config.initialVolatility,
    ratedGames: 0,
  };
}

export function isProvisionalRating(
  rating: Pick<GlickoRating, 'ratingDeviation' | 'ratedGames'>,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): boolean {
  return (
    rating.ratedGames < config.provisionalRatedGames ||
    rating.ratingDeviation > config.provisionalRatingDeviation
  );
}

export function inflateRatingDeviationForInactivity(
  rating: GlickoRating,
  now: number | Date,
  config: GlickoConfig = GLICKO2_DEFAULTS,
): GlickoRating {
  if (!rating.lastRatedAt) return { ...rating };
  const last = Date.parse(rating.lastRatedAt);
  if (!Number.isFinite(last)) return { ...rating };
  const days = Math.floor((new Date(now).getTime() - last) / 86_400_000);
  if (days <= config.inactivityThresholdDays) return { ...rating };
  const extraDays = days - config.inactivityThresholdDays;
  return {
    ...rating,
    ratingDeviation: Math.min(
      config.maxRatingDeviation,
      rating.ratingDeviation + extraDays * config.inactivityRdPerDay,
    ),
  };
}

function gFactor(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function newVolatility(
  phi: number,
  sigma: number,
  v: number,
  delta: number,
  config: GlickoConfig,
): number {
  const a = Math.log(sigma * sigma);
  const phiSquared = phi * phi;
  const deltaSquared = delta * delta;

  const f = (x: number): number => {
    const ex = Math.exp(x);
    const denominator = phiSquared + v + ex;
    return (
      (ex * (deltaSquared - phiSquared - v - ex)) / (2 * denominator * denominator) -
      (x - a) / (config.tau * config.tau)
    );
  };

  let A = a;
  let B: number;
  if (deltaSquared > phiSquared + v) {
    B = Math.log(deltaSquared - phiSquared - v);
  } else {
    let k = 1;
    while (f(a - k * config.tau) < 0) k += 1;
    B = a - k * config.tau;
  }

  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > config.convergence) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }

  return Math.exp(A / 2);
}

function clockOf(now: number | Date): number {
  return now instanceof Date ? now.getTime() : now;
}

export function applyGlicko2(
  rating: GlickoRating,
  opponents: readonly GlickoOpponent[],
  now: number | Date = Date.now(),
  config: GlickoConfig = GLICKO2_DEFAULTS,
): GlickoRating {
  const inflated = inflateRatingDeviationForInactivity(rating, now, config);
  const mu = (inflated.rating - 1500) / config.scale;
  const phi = inflated.ratingDeviation / config.scale;

  if (opponents.length === 0) {
    const phiPrime = Math.sqrt(phi * phi + inflated.volatility * inflated.volatility);
    return {
      ...inflated,
      ratingDeviation: Math.min(config.maxRatingDeviation, phiPrime * config.scale),
    };
  }

  let sumGE = 0;
  let sumGE2 = 0;
  for (const opponent of opponents) {
    const opponentMu = (opponent.rating - 1500) / config.scale;
    const opponentPhi = opponent.ratingDeviation / config.scale;
    const g = gFactor(opponentPhi);
    const expected = 1 / (1 + Math.exp(-g * (mu - opponentMu)));
    sumGE += g * (opponent.score - expected);
    sumGE2 += g * g * expected * (1 - expected);
  }

  const v = 1 / sumGE2;
  const delta = v * sumGE;

  const sigmaPrime = newVolatility(phi, inflated.volatility, v, delta, config);
  const phiStar = Math.sqrt(phi * phi + sigmaPrime * sigmaPrime);
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muPrime = mu + phiPrime * phiPrime * sumGE;

  const nextRating = Math.max(
    config.ratingFloor,
    Math.round(1500 + config.scale * muPrime),
  );
  const nextDeviation = Math.min(
    config.maxRatingDeviation,
    Math.max(1, Math.round(phiPrime * config.scale * 100) / 100),
  );

  return {
    rating: nextRating,
    ratingDeviation: nextDeviation,
    volatility: sigmaPrime,
    ratedGames: inflated.ratedGames + 1,
    lastRatedAt: new Date(clockOf(now)).toISOString(),
  };
}

export interface BattleRatingPair {
  a: GlickoRating;
  b: GlickoRating;
}

export function applyBattleRatingUpdate(
  a: GlickoRating,
  b: GlickoRating,
  scoreA: 0 | 0.5 | 1,
  now: number | Date = Date.now(),
  config: GlickoConfig = GLICKO2_DEFAULTS,
): BattleRatingPair {
  const inflatedA = inflateRatingDeviationForInactivity(a, now, config);
  const inflatedB = inflateRatingDeviationForInactivity(b, now, config);
  const scoreB = (1 - scoreA) as 0 | 0.5 | 1;

  return {
    a: applyGlicko2(
      inflatedA,
      [{ rating: inflatedB.rating, ratingDeviation: inflatedB.ratingDeviation, score: scoreA }],
      now,
      config,
    ),
    b: applyGlicko2(
      inflatedB,
      [{ rating: inflatedA.rating, ratingDeviation: inflatedA.ratingDeviation, score: scoreB }],
      now,
      config,
    ),
  };
}
