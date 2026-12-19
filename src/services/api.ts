import type {
  CadImportSummary,
  ClearanceFitResult,
  EngineeringProject,
  LengthUnit,
  MonteCarloConfig,
  MonteCarloResult,
  SpecLimits,
  StackUpResult,
  ToleranceDimension,
} from '../types/engineering';

export interface ImportedMeshPayload {
  componentId?: string;
  name: string;
  boundingSize: { x: number; y: number; z: number };
  positions: number[];
  normals?: number[];
}

export async function fetchProjects(): Promise<EngineeringProject[]> {
  const res = await fetch('/api/projects');
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to load projects' }));
    throw new Error(err.error || 'Failed to load projects');
  }
  const data = await res.json();
  return data.projects;
}

export async function saveProjectToServer(project: EngineeringProject): Promise<EngineeringProject> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(project),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save project' }));
    throw new Error(err.error || 'Failed to save project');
  }
  const data = await res.json();
  return data.project;
}

export async function deleteProjectFromServer(id: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete project' }));
    throw new Error(err.error || 'Failed to delete project');
  }
}

export async function runStackUpOnServer(
  dimensions: ToleranceDimension[],
  sigmaLevel: number,
  unit: LengthUnit,
): Promise<{ stackUp: StackUpResult; clearanceFit: ClearanceFitResult }> {
  const res = await fetch('/api/analysis/stackup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dimensions, sigmaLevel, unit }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Stack-up calculation failed' }));
    throw new Error(err.error || 'Stack-up calculation failed');
  }
  return res.json();
}

export async function runMonteCarloOnServer(
  dimensions: ToleranceDimension[],
  specLimits: SpecLimits,
  config: MonteCarloConfig,
  unit: LengthUnit,
): Promise<MonteCarloResult> {
  const res = await fetch('/api/analysis/montecarlo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dimensions, specLimits, config, unit }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Simulation failed' }));
    throw new Error(err.error || 'Simulation failed');
  }
  const data = await res.json();
  return data.result;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function importCadFileToServer(
  filename: string,
  buffer: ArrayBuffer,
  projectId?: string,
): Promise<{ summary: CadImportSummary; meshes: ImportedMeshPayload[] }> {
  const contentBase64 = arrayBufferToBase64(buffer);
  const res = await fetch('/api/cad/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, contentBase64, projectId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'CAD import failed' }));
    const message =
      (typeof err.error === 'string' && err.error) ||
      (typeof err.detail === 'string' && err.detail) ||
      'CAD import failed';
    throw new ApiError(message, res.status);
  }
  return res.json();
}
