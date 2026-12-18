import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateClearanceFit,
  calculateStackUp,
  computeDimensionLimits,
  validateToleranceDimension,
} from './toleranceMath';
import { runMonteCarloSimulation } from './monteCarlo';
import {
  createSampleBinaryStlBuffer,
  createSampleStepText,
  parseCadFile,
  parseObjText,
} from './cadParser';
import { convertLength } from './units';
import { SAMPLE_PROJECTS } from '../data/sampleProjects';

test('computeDimensionLimits handles bilateral and unilateral tolerances', () => {
  const bilateral = computeDimensionLimits({ nominal: 25, upperTol: 0.05, lowerTol: -0.03 });
  assert.ok(Math.abs(bilateral.minLimit - 24.97) < 1e-9);
  assert.ok(Math.abs(bilateral.maxLimit - 25.05) < 1e-9);
  assert.ok(Math.abs(bilateral.midpoint - 25.01) < 1e-9);
  assert.ok(Math.abs(bilateral.halfTol - 0.04) < 1e-9);

  const uniMinus = computeDimensionLimits({ nominal: 12, upperTol: 0, lowerTol: -0.12 });
  assert.ok(Math.abs(uniMinus.minLimit - 11.88) < 1e-9);
  assert.ok(Math.abs(uniMinus.maxLimit - 12.0) < 1e-9);
  assert.ok(Math.abs(uniMinus.midpoint - 11.94) < 1e-9);
});

test('calculateStackUp computes signed Worst-Case and RSS correctly on Gearbox Sample', () => {
  const gearbox = SAMPLE_PROJECTS[0];
  const res = calculateStackUp(gearbox.dimensions, 3, 'mm');

  // Chain dims: +37.35 (+0.15/-0.10), -12.00 (0/-0.12), -22.00 (+0.08/-0.08), -3.00 (+0.05/-0.05)
  // Nominal: 37.35 - 12 - 22 - 3 = 0.35
  assert.ok(Math.abs(res.nominalStack - 0.35) < 1e-9);

  // WC Max = 37.50 - 11.88 - 21.92 - 2.95 = 0.75
  assert.ok(Math.abs(res.worstCaseMax - 0.75) < 1e-9);

  // WC Min = 37.25 - 12.00 - 22.08 - 3.05 = 0.12
  assert.ok(Math.abs(res.worstCaseMin - 0.12) < 1e-9);

  // Half tolerances: 0.125, 0.06, 0.08, 0.05
  const expectedRss = Math.sqrt(0.125 ** 2 + 0.06 ** 2 + 0.08 ** 2 + 0.05 ** 2);
  assert.ok(Math.abs(res.rssVariation - expectedRss) < 1e-9);

  const totalRssPct = res.contributions.reduce((acc, c) => acc + c.rssVarianceSharePct, 0);
  assert.ok(Math.abs(totalRssPct - 100) < 1e-6);
});

test('calculateClearanceFit classifies Clearance, Interference, and Transition fits', () => {
  // Sample 2: H7/g6 -> Clearance Fit
  const h7g6 = calculateClearanceFit(SAMPLE_PROJECTS[1].dimensions, 'mm');
  assert.equal(h7g6.available, true);
  assert.equal(h7g6.classification, 'Clearance Fit');
  assert.ok(Math.abs((h7g6.minClearance ?? 0) - 0.007) < 1e-9);
  assert.ok(Math.abs((h7g6.maxClearance ?? 0) - 0.041) < 1e-9);

  // Sample 3: H7/p6 -> Interference Fit
  const h7p6 = calculateClearanceFit(SAMPLE_PROJECTS[2].dimensions, 'mm');
  assert.equal(h7p6.available, true);
  assert.equal(h7p6.classification, 'Interference Fit');
  assert.ok((h7p6.maxClearance ?? 0) < 0);

  // Transition fit test
  const transition = calculateClearanceFit([
    {
      id: 'h',
      componentId: 'c1',
      componentName: 'Block',
      featureName: 'Hole',
      nominal: 20,
      upperTol: 0.021,
      lowerTol: 0,
      toleranceType: 'unilateral_plus',
      distribution: 'normal',
      direction: 1,
      sensitivity: 1,
      axis: 'Radial',
      inChain: true,
      fitRole: 'hole',
    },
    {
      id: 's',
      componentId: 'c2',
      componentName: 'Pin',
      featureName: 'Shaft',
      nominal: 20,
      upperTol: 0.015,
      lowerTol: 0.002,
      toleranceType: 'bilateral',
      distribution: 'normal',
      direction: -1,
      sensitivity: 1,
      axis: 'Radial',
      inChain: true,
      fitRole: 'shaft',
    },
  ]);
  assert.equal(transition.classification, 'Transition Fit');
});

test('runMonteCarloSimulation produces deterministic, statistically accurate distributions', () => {
  const gearbox = SAMPLE_PROJECTS[0];
  const stack = calculateStackUp(gearbox.dimensions, 3, 'mm');
  const mc1 = runMonteCarloSimulation(
    gearbox.dimensions,
    gearbox.specLimits,
    { ...gearbox.monteCarloConfig, iterations: 15000, seed: 12345, useRandomSeed: false },
    'mm',
  );
  const mc2 = runMonteCarloSimulation(
    gearbox.dimensions,
    gearbox.specLimits,
    { ...gearbox.monteCarloConfig, iterations: 15000, seed: 12345, useRandomSeed: false },
    'mm',
  );

  // Reproducible with same seed
  assert.equal(mc1.mean, mc2.mean);
  assert.equal(mc1.stdDev, mc2.stdDev);

  // Mean converges closely to midpoint stack (0.435 mm)
  assert.ok(Math.abs(mc1.mean - stack.meanShiftStack) < 0.005);
  assert.ok(mc1.stdDev > 0.03 && mc1.stdDev < 0.09);
  assert.ok(mc1.estimatedYieldPct > 90 && mc1.estimatedYieldPct <= 100);
  assert.equal(mc1.histogram.length, 28);
});

test('CAD parsers parse STL, OBJ, and STEP and never fabricate parametric PMI on meshes', () => {
  // Binary STL 40 x 25 x 18 mm block
  const stlBuf = createSampleBinaryStlBuffer();
  const stlParsed = parseCadFile('calibration_block.stl', stlBuf);
  assert.equal(stlParsed.summary.format, 'STL');
  assert.equal(stlParsed.summary.hasParametricPmi, false);
  assert.equal(stlParsed.summary.triangleCount, 12);
  assert.ok(Math.abs(stlParsed.summary.boundingSize.x - 40) < 1e-4);
  assert.ok(Math.abs(stlParsed.summary.boundingSize.y - 25) < 1e-4);
  assert.ok(Math.abs(stlParsed.summary.boundingSize.z - 18) < 1e-4);
  assert.ok(Math.abs((stlParsed.summary.volume ?? 0) - 40 * 25 * 18) < 1e-2);

  // OBJ
  const objText = `
    o Bracket_Arm
    v 0 0 0
    v 10 0 0
    v 10 5 0
    v 0 5 0
    f 1 2 3 4
  `;
  const objParsed = parseObjText('bracket.obj', objText, objText.length);
  assert.equal(objParsed.summary.format, 'OBJ');
  assert.equal(objParsed.summary.hasParametricPmi, false);
  assert.equal(objParsed.summary.triangleCount, 2);
  assert.equal(objParsed.summary.components[0].name, 'Bracket_Arm');

  // STEP Part 21
  const stepText = createSampleStepText();
  const stepBuf = new TextEncoder().encode(stepText).buffer;
  const stepParsed = parseCadFile('flange.step', stepBuf);
  assert.equal(stepParsed.summary.format, 'STEP');
  assert.equal(stepParsed.summary.components.length, 2);
  assert.equal(stepParsed.summary.stepMetadata?.openCascadeRequiredForBrep, true);
  assert.ok(Math.abs(stepParsed.summary.boundingSize.x - 65) < 1e-6);
});

test('validateToleranceDimension and convertLength enforce engineering constraints', () => {
  const bad = validateToleranceDimension({
    componentName: 'Shaft',
    featureName: 'OD',
    nominal: 10,
    upperTol: -0.05,
    lowerTol: 0.02,
    sensitivity: 1,
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length > 0);

  const inches = convertLength(25.4, 'mm', 'in');
  assert.ok(Math.abs(inches - 1.0) < 1e-9);
});
