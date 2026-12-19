export type LengthUnit = 'mm' | 'cm' | 'in';

export type ToleranceType = 'bilateral' | 'unilateral_plus' | 'unilateral_minus';

export type DistributionType = 'normal' | 'uniform';

export type FitClassification = 'Clearance Fit' | 'Transition Fit' | 'Interference Fit';

export type GeometrySourceType =
  | 'parametric_sample'
  | 'stl_mesh'
  | 'obj_mesh'
  | 'step_brep'
  | 'step_brep_partial';

export type NavSection =
  | 'dashboard'
  | 'new_project'
  | 'cad_import'
  | 'workspace'
  | 'tolerance_analysis'
  | 'stackup_calculator'
  | 'monte_carlo'
  | 'results_reports'
  | 'settings';

export interface Vector3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CadComponent {
  id: string;
  name: string;
  partNumber: string;
  material: string;
  role: 'housing' | 'shaft' | 'bearing' | 'gear' | 'spacer' | 'retainer' | 'plate' | 'pin' | 'imported';
  visible: boolean;
  color: string;
  metalness: number;
  roughness: number;
  /** Parametric shape descriptor for built-in assemblies or imported mesh metadata */
  shapeType:
    | 'hollow_housing'
    | 'stepped_shaft'
    | 'ball_bearing'
    | 'spacer_ring'
    | 'retaining_ring'
    | 'helical_gear'
    | 'end_cap'
    | 'bored_plate'
    | 'dowel_pin'
    | 'imported_mesh'
    | 'step_wireframe';
  dimensions: {
    outerRadius?: number;
    innerRadius?: number;
    length?: number;
    width?: number;
    height?: number;
    depth?: number;
    teeth?: number;
  };
  position: Vector3Tuple;
  explodeVector: Vector3Tuple;
  geometryMeta?: {
    sourceType: GeometrySourceType;
    vertexCount: number;
    triangleCount: number;
    boundingBoxMin: Vector3Tuple;
    boundingBoxMax: Vector3Tuple;
    boundingSize: Vector3Tuple;
    surfaceArea?: number;
    volume?: number;
    hasParametricPmi: boolean;
    notes?: string;
  };
}

export interface ToleranceDimension {
  id: string;
  componentId: string;
  componentName: string;
  featureName: string;
  nominal: number;
  upperTol: number;
  lowerTol: number;
  toleranceType: ToleranceType;
  distribution: DistributionType;
  /** +1 adds to stack dimension, -1 subtracts from stack dimension */
  direction: 1 | -1;
  /** Sensitivity coefficient (default 1.0) */
  sensitivity: number;
  /** Axis along which the dimension acts for 3D chain visualization */
  axis: 'X' | 'Y' | 'Z' | 'Radial';
  /** Include in active stack-up calculation */
  inChain: boolean;
  /** Optional designation for Hole-Shaft fit evaluation */
  fitRole?: 'hole' | 'shaft' | 'none';
  notes?: string;
}

export interface SpecLimits {
  enabled: boolean;
  lowerSpecLimit: number;
  upperSpecLimit: number;
  targetDescription: string;
}

export interface CalculationStep {
  stepNumber: number;
  title: string;
  formula: string;
  substitution: string;
  result: string;
}

export interface ComponentContribution {
  dimensionId: string;
  label: string;
  componentName: string;
  direction: 1 | -1;
  nominalContribution: number;
  halfTol: number;
  worstCaseSharePct: number;
  rssVarianceSharePct: number;
}

export interface StackUpResult {
  nominalStack: number;
  meanShiftStack: number;
  worstCaseMin: number;
  worstCaseMax: number;
  worstCaseVariation: number;
  rssVariation: number;
  rssMin: number;
  rssMax: number;
  sigmaLevel: number;
  contributions: ComponentContribution[];
  steps: CalculationStep[];
  warnings: string[];
}

export interface ClearanceFitResult {
  available: boolean;
  holeDimensionName?: string;
  shaftDimensionName?: string;
  holeMin?: number;
  holeMax?: number;
  shaftMin?: number;
  shaftMax?: number;
  nominalClearance?: number;
  minClearance?: number;
  maxClearance?: number;
  classification?: FitClassification;
  steps: CalculationStep[];
}

export interface HistogramBin {
  binIndex: number;
  rangeStart: number;
  rangeEnd: number;
  midpoint: number;
  count: number;
  frequencyPct: number;
  normalPdfExpectedPct: number;
  withinSpec: boolean;
}

export interface MonteCarloConfig {
  iterations: number;
  sigmaLevel: number;
  seed: number;
  useRandomSeed: boolean;
  overrideDistribution: 'per_dimension' | 'normal' | 'uniform';
}

export interface MonteCarloResult {
  iterations: number;
  seedUsed: number;
  sigmaLevel: number;
  mean: number;
  stdDev: number;
  min: number;
  max: number;
  median: number;
  p05: number;
  p95: number;
  withinSpecCount: number;
  withinSpecPct: number;
  belowLslPct: number;
  aboveUslPct: number;
  outsideSpecPct: number;
  estimatedYieldPct: number;
  cp: number | null;
  cpk: number | null;
  histogram: HistogramBin[];
  assumptions: string[];
  timestamp: string;
}

export interface CadImportSummary {
  filename: string;
  format: 'STEP' | 'STL' | 'OBJ';
  fileSizeBytes: number;
  geometryType: GeometrySourceType;
  hasParametricPmi: boolean;
  unitDetected: string;
  vertexCount: number;
  triangleCount: number;
  faceCount?: number;
  brepValid?: boolean;
  linearDeflectionUsed?: number;
  boundingBoxMin: Vector3Tuple;
  boundingBoxMax: Vector3Tuple;
  boundingSize: Vector3Tuple;
  surfaceArea?: number;
  volume?: number;
  components: Array<{
    name: string;
    triangleCount: number;
    vertexCount: number;
    boundingSize: Vector3Tuple;
  }>;
  stepMetadata?: {
    schema: string;
    productNames: string[];
    assemblyLinks: Array<{ parent: string; child: string }>;
    explicitTolerancesFound: number;
    openCascadeRequiredForBrep: boolean;
  };
  warnings: string[];
}

export interface EngineeringProject {
  id: string;
  name: string;
  description: string;
  isSample: boolean;
  assemblyCode: string;
  author: string;
  unit: LengthUnit;
  sigmaLevel: number;
  updatedAt: string;
  components: CadComponent[];
  dimensions: ToleranceDimension[];
  specLimits: SpecLimits;
  monteCarloConfig: MonteCarloConfig;
  lastMonteCarloResult?: MonteCarloResult | null;
  importedCadSummary?: CadImportSummary | null;
  importedMeshes?: Array<{
    componentId: string;
    name: string;
    positions: number[];
    normals?: number[];
  }>;
}
