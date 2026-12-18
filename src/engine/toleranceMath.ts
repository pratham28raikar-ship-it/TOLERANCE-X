import type {
  CalculationStep,
  ClearanceFitResult,
  ComponentContribution,
  LengthUnit,
  StackUpResult,
  ToleranceDimension,
  ToleranceType,
} from '../types/engineering';
import { formatDimension, formatSignedTolerance } from './units';

export interface DimensionLimits {
  minLimit: number;
  maxLimit: number;
  midpoint: number;
  totalBand: number;
  halfTol: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function computeDimensionLimits(dim: Pick<ToleranceDimension, 'nominal' | 'upperTol' | 'lowerTol'>): DimensionLimits {
  const minLimit = dim.nominal + dim.lowerTol;
  const maxLimit = dim.nominal + dim.upperTol;
  const midpoint = (minLimit + maxLimit) / 2;
  const totalBand = maxLimit - minLimit;
  const halfTol = totalBand / 2;
  return { minLimit, maxLimit, midpoint, totalBand, halfTol };
}

export function normalizeToleranceValues(
  toleranceType: ToleranceType,
  upperTol: number,
  lowerTol: number,
): { upperTol: number; lowerTol: number } {
  if (toleranceType === 'unilateral_plus') {
    return { upperTol: Math.abs(upperTol), lowerTol: 0 };
  }
  if (toleranceType === 'unilateral_minus') {
    return { upperTol: 0, lowerTol: -Math.abs(lowerTol) };
  }
  return { upperTol, lowerTol };
}

export function validateToleranceDimension(input: {
  componentName: string;
  featureName: string;
  nominal: number;
  upperTol: number;
  lowerTol: number;
  sensitivity: number;
}): ValidationResult {
  const errors: string[] = [];

  if (!input.componentName.trim()) {
    errors.push('Component name is required.');
  }
  if (!input.featureName.trim()) {
    errors.push('Feature description is required.');
  }
  if (!Number.isFinite(input.nominal) || input.nominal < 0) {
    errors.push('Nominal dimension must be a non-negative finite number.');
  }
  if (!Number.isFinite(input.upperTol)) {
    errors.push('Upper tolerance must be a finite number.');
  }
  if (!Number.isFinite(input.lowerTol)) {
    errors.push('Lower tolerance must be a finite number.');
  }
  if (Number.isFinite(input.upperTol) && Number.isFinite(input.lowerTol) && input.upperTol < input.lowerTol) {
    errors.push('Upper tolerance must be greater than or equal to lower tolerance.');
  }
  if (Number.isFinite(input.nominal) && Number.isFinite(input.lowerTol) && input.nominal + input.lowerTol < 0) {
    errors.push('Minimum physical limit (Nominal + Lower Tolerance) cannot be negative.');
  }
  if (!Number.isFinite(input.sensitivity) || input.sensitivity <= 0) {
    errors.push('Sensitivity factor must be greater than zero.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function calculateStackUp(
  dimensions: ToleranceDimension[],
  sigmaLevel: number = 3,
  unit: LengthUnit = 'mm',
): StackUpResult {
  const chainDims = dimensions.filter((d) => d.inChain);
  const warnings: string[] = [];

  if (chainDims.length === 0) {
    return {
      nominalStack: 0,
      meanShiftStack: 0,
      worstCaseMin: 0,
      worstCaseMax: 0,
      worstCaseVariation: 0,
      rssVariation: 0,
      rssMin: 0,
      rssMax: 0,
      sigmaLevel,
      contributions: [],
      steps: [
        {
          stepNumber: 1,
          title: 'Active Tolerance Chain Empty',
          formula: 'S = Σ (sign_i × a_i × X_i)',
          substitution: 'No dimensions currently assigned to the active stack-up chain.',
          result: `0.000 ${unit}`,
        },
      ],
      warnings: ['No dimensions are currently included in the tolerance chain. Enable at least one dimension.'],
    };
  }

  let nominalStack = 0;
  let meanShiftStack = 0;
  let worstCaseMin = 0;
  let worstCaseMax = 0;
  let rssSumSquares = 0;
  let worstCaseHalfBandSum = 0;

  const rawItems = chainDims.map((dim) => {
    const limits = computeDimensionLimits(dim);
    const coeff = dim.direction * dim.sensitivity;
    const nominalContrib = coeff * dim.nominal;
    const meanContrib = coeff * limits.midpoint;
    const effectiveHalfTol = Math.abs(coeff) * limits.halfTol;

    // Direction-aware Worst-Case limit selection
    const wcMaxContrib = coeff >= 0 ? coeff * limits.maxLimit : coeff * limits.minLimit;
    const wcMinContrib = coeff >= 0 ? coeff * limits.minLimit : coeff * limits.maxLimit;

    nominalStack += nominalContrib;
    meanShiftStack += meanContrib;
    worstCaseMax += wcMaxContrib;
    worstCaseMin += wcMinContrib;
    worstCaseHalfBandSum += effectiveHalfTol;
    rssSumSquares += effectiveHalfTol * effectiveHalfTol;

    return {
      dim,
      limits,
      coeff,
      nominalContrib,
      effectiveHalfTol,
    };
  });

  const worstCaseVariation = (worstCaseMax - worstCaseMin) / 2;
  const rssVariation = Math.sqrt(rssSumSquares);
  const rssMin = meanShiftStack - rssVariation;
  const rssMax = meanShiftStack + rssVariation;

  const contributions: ComponentContribution[] = rawItems.map((item) => {
    const wcShare =
      worstCaseHalfBandSum > 0 ? (item.effectiveHalfTol / worstCaseHalfBandSum) * 100 : 0;
    const rssShare =
      rssSumSquares > 0 ? ((item.effectiveHalfTol * item.effectiveHalfTol) / rssSumSquares) * 100 : 0;
    return {
      dimensionId: item.dim.id,
      label: `${item.dim.componentName} — ${item.dim.featureName}`,
      componentName: item.dim.componentName,
      direction: item.dim.direction,
      nominalContribution: item.nominalContrib,
      halfTol: item.effectiveHalfTol,
      worstCaseSharePct: wcShare,
      rssVarianceSharePct: rssShare,
    };
  });

  if (chainDims.length < 2) {
    warnings.push('Single-dimension chain: RSS variation equals Worst-Case variation.');
  }
  const hasAsymmetric = chainDims.some((d) => Math.abs(d.upperTol + d.lowerTol) > 1e-6);
  if (hasAsymmetric) {
    warnings.push(
      'Asymmetric / unilateral tolerances detected: statistical mean shifts from nominal to the midpoint average.',
    );
  }
  if (worstCaseMin < 0 && chainDims.some((d) => d.direction === -1)) {
    warnings.push('Worst-case minimum stack is negative, indicating potential interference or zero-gap condition.');
  }

  const nominalExpr = rawItems
    .map((i) => `${i.dim.direction === 1 ? '+' : '-'}${i.dim.sensitivity !== 1 ? `${i.dim.sensitivity}×` : ''}${formatDimension(i.dim.nominal, unit)}`)
    .join(' ');

  const wcMaxExpr = rawItems
    .map((i) => {
      const bound = i.coeff >= 0 ? i.limits.maxLimit : i.limits.minLimit;
      return `${i.coeff >= 0 ? '+' : '-'}${i.dim.sensitivity !== 1 ? `${i.dim.sensitivity}×` : ''}${formatDimension(bound, unit)}`;
    })
    .join(' ');

  const wcMinExpr = rawItems
    .map((i) => {
      const bound = i.coeff >= 0 ? i.limits.minLimit : i.limits.maxLimit;
      return `${i.coeff >= 0 ? '+' : '-'}${i.dim.sensitivity !== 1 ? `${i.dim.sensitivity}×` : ''}${formatDimension(bound, unit)}`;
    })
    .join(' ');

  const rssExpr = rawItems
    .map((i) => `(${formatDimension(i.effectiveHalfTol, unit)})²`)
    .join(' + ');

  const steps: CalculationStep[] = [
    {
      stepNumber: 1,
      title: 'Signed Nominal Stack',
      formula: 'S_nom = Σ (sign_i × a_i × X_i)',
      substitution: nominalExpr,
      result: `${formatDimension(nominalStack, unit)} ${unit}`,
    },
    {
      stepNumber: 2,
      title: 'Mean-Shifted Center (Midpoint Stack)',
      formula: 'S_mean = Σ (sign_i × a_i × (X_min,i + X_max,i) / 2)',
      substitution: `Midpoint shift from nominal = ${formatSignedTolerance(meanShiftStack - nominalStack, unit)} ${unit}`,
      result: `${formatDimension(meanShiftStack, unit)} ${unit}`,
    },
    {
      stepNumber: 3,
      title: 'Worst-Case Maximum Stack',
      formula: 'S_max,WC = Σ (coeff_i >= 0 ? coeff_i × X_max,i : coeff_i × X_min,i)',
      substitution: wcMaxExpr,
      result: `${formatDimension(worstCaseMax, unit)} ${unit}`,
    },
    {
      stepNumber: 4,
      title: 'Worst-Case Minimum Stack',
      formula: 'S_min,WC = Σ (coeff_i >= 0 ? coeff_i × X_min,i : coeff_i × X_max,i)',
      substitution: wcMinExpr,
      result: `${formatDimension(worstCaseMin, unit)} ${unit}`,
    },
    {
      stepNumber: 5,
      title: 'Worst-Case Half-Band Variation',
      formula: 'T_WC = (S_max,WC - S_min,WC) / 2',
      substitution: `(${formatDimension(worstCaseMax, unit)} - ${formatDimension(worstCaseMin, unit)}) / 2`,
      result: `±${formatDimension(worstCaseVariation, unit)} ${unit}`,
    },
    {
      stepNumber: 6,
      title: 'Root Sum Square (RSS) Statistical Variation',
      formula: 'T_RSS = √(Σ (a_i × T_i)²)',
      substitution: `√(${rssExpr})`,
      result: `±${formatDimension(rssVariation, unit)} ${unit} (Range: ${formatDimension(rssMin, unit)} to ${formatDimension(rssMax, unit)} ${unit})`,
    },
  ];

  return {
    nominalStack,
    meanShiftStack,
    worstCaseMin,
    worstCaseMax,
    worstCaseVariation,
    rssVariation,
    rssMin,
    rssMax,
    sigmaLevel,
    contributions,
    steps,
    warnings,
  };
}

export function calculateClearanceFit(
  dimensions: ToleranceDimension[],
  unit: LengthUnit = 'mm',
): ClearanceFitResult {
  const hole = dimensions.find((d) => d.fitRole === 'hole');
  const shaft = dimensions.find((d) => d.fitRole === 'shaft');

  if (!hole || !shaft) {
    return {
      available: false,
      steps: [],
    };
  }

  const holeLimits = computeDimensionLimits(hole);
  const shaftLimits = computeDimensionLimits(shaft);

  const nominalClearance = hole.nominal - shaft.nominal;
  const minClearance = holeLimits.minLimit - shaftLimits.maxLimit;
  const maxClearance = holeLimits.maxLimit - shaftLimits.minLimit;

  let classification: ClearanceFitResult['classification'];
  if (minClearance > 1e-9) {
    classification = 'Clearance Fit';
  } else if (maxClearance < -1e-9) {
    classification = 'Interference Fit';
  } else {
    classification = 'Transition Fit';
  }

  const steps: CalculationStep[] = [
    {
      stepNumber: 1,
      title: 'Hole Dimensional Limits',
      formula: 'H_min = H_nom + tol_lower, H_max = H_nom + tol_upper',
      substitution: `${formatDimension(hole.nominal, unit)} (${formatSignedTolerance(hole.lowerTol, unit)} / ${formatSignedTolerance(hole.upperTol, unit)})`,
      result: `[${formatDimension(holeLimits.minLimit, unit)}, ${formatDimension(holeLimits.maxLimit, unit)}] ${unit}`,
    },
    {
      stepNumber: 2,
      title: 'Shaft Dimensional Limits',
      formula: 'S_min = S_nom + tol_lower, S_max = S_nom + tol_upper',
      substitution: `${formatDimension(shaft.nominal, unit)} (${formatSignedTolerance(shaft.lowerTol, unit)} / ${formatSignedTolerance(shaft.upperTol, unit)})`,
      result: `[${formatDimension(shaftLimits.minLimit, unit)}, ${formatDimension(shaftLimits.maxLimit, unit)}] ${unit}`,
    },
    {
      stepNumber: 3,
      title: 'Minimum Clearance (Tightest Condition)',
      formula: 'C_min = H_min - S_max',
      substitution: `${formatDimension(holeLimits.minLimit, unit)} - ${formatDimension(shaftLimits.maxLimit, unit)}`,
      result: `${formatSignedTolerance(minClearance, unit)} ${unit}`,
    },
    {
      stepNumber: 4,
      title: 'Maximum Clearance (Loosest Condition)',
      formula: 'C_max = H_max - S_min',
      substitution: `${formatDimension(holeLimits.maxLimit, unit)} - ${formatDimension(shaftLimits.minLimit, unit)}`,
      result: `${formatSignedTolerance(maxClearance, unit)} ${unit}`,
    },
  ];

  return {
    available: true,
    holeDimensionName: `${hole.componentName} (${hole.featureName})`,
    shaftDimensionName: `${shaft.componentName} (${shaft.featureName})`,
    holeMin: holeLimits.minLimit,
    holeMax: holeLimits.maxLimit,
    shaftMin: shaftLimits.minLimit,
    shaftMax: shaftLimits.maxLimit,
    nominalClearance,
    minClearance,
    maxClearance,
    classification,
    steps,
  };
}
