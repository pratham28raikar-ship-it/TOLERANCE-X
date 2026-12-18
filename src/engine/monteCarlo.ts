import type {
  HistogramBin,
  LengthUnit,
  MonteCarloConfig,
  MonteCarloResult,
  SpecLimits,
  ToleranceDimension,
} from '../types/engineering';
import { computeDimensionLimits } from './toleranceMath';
import { formatDimension } from './units';

/** Deterministic Mulberry32 PRNG */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller transform for standard normal N(0,1) */
function sampleStandardNormal(rng: () => number): number {
  let u1 = rng();
  let u2 = rng();
  while (u1 <= 1e-12) u1 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function normalPdf(x: number, mean: number, stdDev: number): number {
  if (stdDev <= 1e-12) return 0;
  const z = (x - mean) / stdDev;
  return Math.exp(-0.5 * z * z) / (stdDev * Math.sqrt(2 * Math.PI));
}

export function runMonteCarloSimulation(
  dimensions: ToleranceDimension[],
  specLimits: SpecLimits,
  config: MonteCarloConfig,
  unit: LengthUnit = 'mm',
): MonteCarloResult {
  const chainDims = dimensions.filter((d) => d.inChain);
  const iterations = Math.max(100, Math.min(100000, Math.round(config.iterations)));
  const sigmaLevel = Math.max(1, Math.min(6, config.sigmaLevel || 3));
  const seedUsed = config.useRandomSeed
    ? Math.floor(Math.random() * 2147483647)
    : config.seed || 42019;
  const rng = createMulberry32(seedUsed);

  if (chainDims.length === 0) {
    return {
      iterations,
      seedUsed,
      sigmaLevel,
      mean: 0,
      stdDev: 0,
      min: 0,
      max: 0,
      median: 0,
      p05: 0,
      p95: 0,
      withinSpecCount: 0,
      withinSpecPct: 0,
      belowLslPct: 0,
      aboveUslPct: 0,
      outsideSpecPct: 0,
      estimatedYieldPct: 0,
      cp: null,
      cpk: null,
      histogram: [],
      assumptions: ['No active dimensions in tolerance chain.'],
      timestamp: new Date().toISOString(),
    };
  }

  const prepared = chainDims.map((dim) => {
    const limits = computeDimensionLimits(dim);
    const dist =
      config.overrideDistribution === 'per_dimension'
        ? dim.distribution
        : config.overrideDistribution;
    return {
      coeff: dim.direction * dim.sensitivity,
      minLimit: limits.minLimit,
      maxLimit: limits.maxLimit,
      midpoint: limits.midpoint,
      sigma: limits.halfTol / sigmaLevel,
      dist,
    };
  });

  const samples = new Float64Array(iterations);
  let sum = 0;
  let minVal = Infinity;
  let maxVal = -Infinity;
  let withinSpecCount = 0;
  let belowLslCount = 0;
  let aboveUslCount = 0;

  const lsl = specLimits.enabled ? specLimits.lowerSpecLimit : -Infinity;
  const usl = specLimits.enabled ? specLimits.upperSpecLimit : Infinity;

  for (let i = 0; i < iterations; i++) {
    let stack = 0;
    for (let j = 0; j < prepared.length; j++) {
      const p = prepared[j];
      let drawn: number;
      if (p.sigma <= 0 && p.maxLimit === p.minLimit) {
        drawn = p.midpoint;
      } else if (p.dist === 'uniform') {
        drawn = p.minLimit + rng() * (p.maxLimit - p.minLimit);
      } else {
        drawn = p.midpoint + sampleStandardNormal(rng) * p.sigma;
      }
      stack += p.coeff * drawn;
    }

    samples[i] = stack;
    sum += stack;
    if (stack < minVal) minVal = stack;
    if (stack > maxVal) maxVal = stack;

    if (specLimits.enabled) {
      if (stack < lsl) belowLslCount++;
      else if (stack > usl) aboveUslCount++;
      else withinSpecCount++;
    } else {
      withinSpecCount++;
    }
  }

  const mean = sum / iterations;
  let sqDiffSum = 0;
  for (let i = 0; i < iterations; i++) {
    const diff = samples[i] - mean;
    sqDiffSum += diff * diff;
  }
  const stdDev = iterations > 1 ? Math.sqrt(sqDiffSum / (iterations - 1)) : 0;

  const sorted = Array.from(samples).sort((a, b) => a - b);
  const median = sorted[Math.floor(iterations * 0.5)];
  const p05 = sorted[Math.floor(iterations * 0.05)];
  const p95 = sorted[Math.floor(iterations * 0.95)];

  // Build 28-bin histogram
  const binCount = 28;
  const span = maxVal - minVal;
  const effectiveMin = span > 1e-12 ? minVal : minVal - 0.01;
  const effectiveMax = span > 1e-12 ? maxVal : maxVal + 0.01;
  const binWidth = (effectiveMax - effectiveMin) / binCount;
  const counts = new Array<number>(binCount).fill(0);

  for (let i = 0; i < iterations; i++) {
    const idx = Math.min(
      binCount - 1,
      Math.max(0, Math.floor((samples[i] - effectiveMin) / binWidth)),
    );
    counts[idx]++;
  }

  const histogram: HistogramBin[] = counts.map((count, idx) => {
    const rangeStart = effectiveMin + idx * binWidth;
    const rangeEnd = rangeStart + binWidth;
    const midpoint = (rangeStart + rangeEnd) / 2;
    const frequencyPct = (count / iterations) * 100;
    const normalPdfExpectedPct = normalPdf(midpoint, mean, stdDev) * binWidth * 100;
    const withinSpec = !specLimits.enabled || (midpoint >= lsl && midpoint <= usl);
    return {
      binIndex: idx,
      rangeStart,
      rangeEnd,
      midpoint,
      count,
      frequencyPct,
      normalPdfExpectedPct,
      withinSpec,
    };
  });

  const withinSpecPct = (withinSpecCount / iterations) * 100;
  const belowLslPct = (belowLslCount / iterations) * 100;
  const aboveUslPct = (aboveUslCount / iterations) * 100;
  const outsideSpecPct = 100 - withinSpecPct;

  let cp: number | null = null;
  let cpk: number | null = null;
  if (specLimits.enabled && stdDev > 1e-12) {
    cp = (usl - lsl) / (6 * stdDev);
    cpk = Math.min((usl - mean) / (3 * stdDev), (mean - lsl) / (3 * stdDev));
  }

  const normalCount = prepared.filter((p) => p.dist === 'normal').length;
  const uniformCount = prepared.filter((p) => p.dist === 'uniform').length;

  const assumptions: string[] = [
    `Independent dimensional random variables across ${prepared.length} chain contributors (no geometric covariance).`,
    `Normal variables parameterized with μ = midpoint and σ = (±half-tolerance) / ${sigmaLevel} (${sigmaLevel}σ process capability assumption).`,
    `Active distribution mix: ${normalCount} Normal, ${uniformCount} Uniform.`,
    specLimits.enabled
      ? `Specification window: LSL = ${formatDimension(lsl, unit)} ${unit}, USL = ${formatDimension(usl, unit)} ${unit}.`
      : 'Specification limits disabled; all simulated outcomes treated as baseline envelope.',
    `Deterministic Mulberry32 PRNG + Box-Muller transform (Seed: ${seedUsed}, N = ${iterations.toLocaleString()}).`,
  ];

  return {
    iterations,
    seedUsed,
    sigmaLevel,
    mean,
    stdDev,
    min: minVal,
    max: maxVal,
    median,
    p05,
    p95,
    withinSpecCount,
    withinSpecPct,
    belowLslPct,
    aboveUslPct,
    outsideSpecPct,
    estimatedYieldPct: withinSpecPct,
    cp,
    cpk,
    histogram,
    assumptions,
    timestamp: new Date().toISOString(),
  };
}
