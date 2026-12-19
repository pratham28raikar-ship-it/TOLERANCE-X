import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  CheckCircle2,
  FileCode2,
  FileUp,
  Info,
  Plus,
} from 'lucide-react';
import type {
  CadComponent,
  CadImportSummary,
  EngineeringProject,
  NavSection,
} from '../types/engineering';
import {
  createSampleBinaryStlBuffer,
  createSampleStepText,
  parseCadFile,
} from '../engine/cadParser';
import { ApiError, importCadFileToServer, type ImportedMeshPayload } from '../services/api';

interface CadImportViewProps {
  project: EngineeringProject;
  onApplyImportedCad: (payload: {
    summary: CadImportSummary;
    components: CadComponent[];
    meshes: Array<{
      componentId: string;
      name: string;
      positions: number[];
      normals?: number[];
    }>;
  }) => void;
  onNavigate: (section: NavSection) => void;
}

export function CadImportView({
  project,
  onApplyImportedCad,
  onNavigate,
}: CadImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<CadImportSummary | null>(
    project.importedCadSummary ?? null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const processBuffer = async (filename: string, buffer: ArrayBuffer) => {
    setLoading(true);
    setError(null);
    setStatusMessage(null);

    try {
      let summary: CadImportSummary;
      let meshes: ImportedMeshPayload[];

      try {
        const remote = await importCadFileToServer(filename, buffer, project.id);
        summary = remote.summary;
        meshes = remote.meshes;
      } catch (remoteErr) {
        const status = remoteErr instanceof ApiError ? remoteErr.status : undefined;
        // Surface real validation errors (400/413/422) instead of masking them with local fallback
        if (status === 400 || status === 413 || status === 422) {
          throw remoteErr;
        }
        const local = parseCadFile(filename, buffer);
        summary = local.summary;
        meshes = local.meshes.map((m) => ({
          name: m.name,
          boundingSize: m.boundingSize,
          positions: Array.from(m.positions),
          normals: m.normals ? Array.from(m.normals) : undefined,
        }));
      }

      const palette = ['#64748b', '#475569', '#94a3b8', '#38bdf8', '#b47b38'];
      const newComponents: CadComponent[] = summary.components.map((c, idx) => {
        const compId = `cad-comp-${Date.now()}-${idx}`;
        const matchedMesh = meshes[idx] || meshes[0];
        if (matchedMesh) {
          matchedMesh.componentId = compId;
        }
        return {
          id: compId,
          name: c.name,
          partNumber: `IMP-${String(idx + 1).padStart(3, '0')}`,
          material:
            summary.format === 'STEP'
              ? 'STEP Assembly Part (Define Material)'
              : 'Imported Mesh Geometry (Unassigned)',
          role: 'imported',
          visible: true,
          color: palette[idx % palette.length],
          metalness: 0.65,
          roughness: 0.35,
          shapeType:
            summary.format === 'STEP' && summary.geometryType !== 'step_brep'
              ? 'step_wireframe'
              : 'imported_mesh',
          dimensions: {
            width: c.boundingSize.x,
            height: c.boundingSize.y,
            depth: c.boundingSize.z,
          },
          position: { x: 0, y: 0, z: 0 },
          explodeVector: { x: (idx - (summary.components.length - 1) / 2) * 20, y: 0, z: 0 },
          geometryMeta: {
            sourceType: summary.geometryType,
            vertexCount: c.vertexCount,
            triangleCount: c.triangleCount,
            boundingBoxMin: summary.boundingBoxMin,
            boundingBoxMax: summary.boundingBoxMax,
            boundingSize: c.boundingSize,
            surfaceArea: summary.surfaceArea,
            volume: summary.volume,
            hasParametricPmi: summary.hasParametricPmi,
            notes: summary.warnings[0],
          },
        };
      });

      const taggedMeshes = meshes.map((m, idx) => ({
        componentId: newComponents[idx]?.id ?? newComponents[0]?.id ?? `cad-${idx}`,
        name: m.name,
        boundingSize: m.boundingSize,
        positions: m.positions,
        normals: m.normals,
      }));

      setLastSummary(summary);
      setStatusMessage(
        `Parsed ${summary.filename} (${summary.format}) with ${summary.components.length} component(s). Ready in 3D Workspace.`,
      );
      onApplyImportedCad({
        summary,
        components: newComponents,
        meshes: taggedMeshes,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CAD file.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    await processBuffer(file.name, buf);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    await processBuffer(file.name, buf);
  };

  const handleTestSampleStl = async () => {
    const buf = createSampleBinaryStlBuffer();
    await processBuffer('calibration_block_40x25x18.stl', buf);
  };

  const handleTestSampleStep = async () => {
    const stepText = createSampleStepText();
    const buf = new TextEncoder().encode(stepText).buffer;
    await processBuffer('sample_flange_bracket.step', buf);
  };

  return (
    <div className="p-6 space-y-6 max-w-[1280px] mx-auto">
      <div className="border-b border-[#303B47] pb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            CAD Geometry Import Pipeline
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Import STEP (.step, .stp), STL (.stl), or Wavefront OBJ (.obj) files. Mesh formats and STEP Part 21 entities are parsed strictly without fabricating parametric PMI.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTestSampleStl}
            disabled={loading}
            className="px-3 py-2 text-xs font-medium rounded border border-[#303B47] bg-[#1B222A] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap"
          >
            Load Sample .STL Mesh
          </button>
          <button
            type="button"
            onClick={handleTestSampleStep}
            disabled={loading}
            className="px-3 py-2 text-xs font-medium rounded border border-[#303B47] bg-[#1B222A] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap"
          >
            Load Sample .STEP Assembly
          </button>
        </div>
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="bg-[#1B222A] border-2 border-dashed border-[#303B47] hover:border-cyan-500/60 rounded-lg p-8 text-center transition-colors"
      >
        <FileUp className="w-8 h-8 text-cyan-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-slate-100">
          Drop CAD file here or browse workstation
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Supported formats: <span className="font-mono-tabular text-slate-300">.step, .stp</span>{' '}
          (ISO-10303-21) · <span className="font-mono-tabular text-slate-300">.stl</span>{' '}
          (ASCII/Binary Mesh) · <span className="font-mono-tabular text-slate-300">.obj</span>{' '}
          (Multi-Group Mesh)
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".step,.stp,.stl,.obj"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload CAD file"
        />

        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="px-5 py-2.5 text-xs font-semibold rounded bg-[#00B8A9] text-[#071A19] hover:bg-[#00A697] disabled:opacity-50 transition-colors"
          >
            {loading ? 'Parsing Geometry…' : 'Select CAD File'}
          </button>
        </div>
      </div>

      {/* Import Status & Error Feedback */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-4 flex items-start gap-3 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">CAD Import Error</div>
            <div className="mt-0.5">{error}</div>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="px-3 py-1.5 rounded-[6px] bg-[#36B37E] text-[#071A19] font-semibold hover:opacity-90 transition-colors"
            >
              Inspect in 3D Viewport
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tolerance_analysis')}
              className="px-3 py-1.5 rounded border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/10 transition-colors"
            >
              Define Tolerances Manually
            </button>
          </div>
        </div>
      )}

      {/* Parsed Geometry Report */}
      {lastSummary ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#303B47] pb-3">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Extracted Geometry &amp; Structure: {lastSummary.filename}
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-400">
                {lastSummary.format} · {(lastSummary.fileSizeBytes / 1024).toFixed(1)} KB
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-400">Data Classification</div>
                <div className="font-semibold text-slate-100 mt-1">
                  {lastSummary.geometryType === 'step_brep'
                    ? `STEP B-Rep Solid Mesh${
                        typeof lastSummary.brepValid === 'boolean'
                          ? lastSummary.brepValid
                            ? ' · Valid'
                            : ' · Topology Warning'
                          : ''
                      }`
                    : lastSummary.hasParametricPmi
                      ? 'CAD + Partial PMI'
                      : lastSummary.format === 'STEP'
                        ? 'STEP Part 21 Envelope'
                        : 'Tessellated Mesh Only'}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Detected Units</div>
                <div className="font-mono-tabular text-slate-200 mt-1">
                  {lastSummary.unitDetected}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Vertices / Triangles</div>
                <div className="font-mono-tabular text-slate-200 mt-1">
                  {lastSummary.vertexCount.toLocaleString()} /{' '}
                  {lastSummary.triangleCount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Bounding Box (X × Y × Z)</div>
                <div className="font-mono-tabular text-cyan-300 mt-1">
                  {lastSummary.boundingSize.x.toFixed(2)} × {lastSummary.boundingSize.y.toFixed(2)} ×{' '}
                  {lastSummary.boundingSize.z.toFixed(2)}
                </div>
              </div>
            </div>

            {(typeof lastSummary.volume === 'number' ||
              typeof lastSummary.faceCount === 'number' ||
              typeof lastSummary.linearDeflectionUsed === 'number') && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-[#222B35] text-xs">
                {typeof lastSummary.surfaceArea === 'number' && (
                  <div>
                    <span className="text-slate-400">
                      {lastSummary.geometryType === 'step_brep' ? 'B-Rep Surface Area: ' : 'Mesh Surface Area: '}
                    </span>
                    <span className="font-mono-tabular text-slate-200">
                      {lastSummary.surfaceArea.toFixed(2)} unit²
                    </span>
                  </div>
                )}
                {typeof lastSummary.volume === 'number' && (
                  <div>
                    <span className="text-slate-400">
                      {lastSummary.geometryType === 'step_brep' ? 'B-Rep Volume: ' : 'Signed Mesh Volume: '}
                    </span>
                    <span className="font-mono-tabular text-slate-200">
                      {lastSummary.volume.toFixed(2)} unit³
                    </span>
                  </div>
                )}
                {typeof lastSummary.faceCount === 'number' && (
                  <div>
                    <span className="text-slate-400">B-Rep Faces: </span>
                    <span className="font-mono-tabular text-slate-200">
                      {lastSummary.faceCount.toLocaleString()}
                    </span>
                  </div>
                )}
                {typeof lastSummary.linearDeflectionUsed === 'number' && (
                  <div>
                    <span className="text-slate-400">Deflection: </span>
                    <span className="font-mono-tabular text-slate-200">
                      {lastSummary.linearDeflectionUsed.toFixed(3)} mm
                    </span>
                  </div>
                )}
              </div>
            )}

            {lastSummary.stepMetadata && lastSummary.stepMetadata.assemblyLinks.length > 0 && (
              <div className="pt-2 border-t border-[#222B35] text-xs">
                <div className="text-slate-400 mb-1.5">
                  Assembly Links ({lastSummary.stepMetadata.assemblyLinks.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {lastSummary.stepMetadata.assemblyLinks.slice(0, 12).map((link, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded bg-[#151A20] border border-[#303B47] font-mono-tabular text-[11px] text-slate-300"
                    >
                      {link.parent} → {link.child}
                    </span>
                  ))}
                  {lastSummary.stepMetadata.assemblyLinks.length > 12 && (
                    <span className="text-[11px] text-slate-500 self-center">
                      +{lastSummary.stepMetadata.assemblyLinks.length - 12} more
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Component Tree Extracted */}
            <div className="pt-3 border-t border-[#303B47]">
              <h4 className="text-xs font-semibold text-slate-300 mb-2">
                Detected Components ({lastSummary.components.length})
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#303B47] text-slate-400">
                      <th className="py-1.5 pr-3">Component</th>
                      <th className="py-1.5 pr-3 text-right">Triangles</th>
                      <th className="py-1.5 pr-3 text-right">Vertices</th>
                      <th className="py-1.5 text-right">Bounds (X × Y × Z)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#222B35]">
                    {lastSummary.components.map((c, i) => (
                      <tr key={i}>
                        <td className="py-1.5 pr-3 text-slate-200 font-medium">{c.name}</td>
                        <td className="py-1.5 pr-3 text-right font-mono-tabular text-slate-300">
                          {c.triangleCount.toLocaleString()}
                        </td>
                        <td className="py-1.5 pr-3 text-right font-mono-tabular text-slate-300">
                          {c.vertexCount.toLocaleString()}
                        </td>
                        <td className="py-1.5 text-right font-mono-tabular text-slate-400">
                          {c.boundingSize.x.toFixed(2)} × {c.boundingSize.y.toFixed(2)} ×{' '}
                          {c.boundingSize.z.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Engineering Honesty & Manual Dimension Workflow */}
          <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <FileCode2 className="w-4 h-4 text-amber-400" />
              <h3>CAD Data Fidelity Notice</h3>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300">
              {lastSummary.warnings.map((w, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded bg-[#151A20] border border-[#303B47] flex items-start gap-2"
                >
                  <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[#303B47] space-y-2">
              <div className="text-xs font-medium text-slate-200">
                Next Step: Manual Tolerance Definition
              </div>
              <p className="text-xs text-slate-400">
                Assign engineering nominal dimensions, bilateral/unilateral tolerances, and chain directions to the imported component(s).
              </p>
              <button
                type="button"
                onClick={() => onNavigate('tolerance_analysis')}
                className="w-full py-2 px-3 rounded-[6px] bg-[#00B8A9] text-[#071A19] text-xs font-semibold hover:bg-[#00A697] transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Define Component Tolerances</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 text-xs text-slate-400 flex items-center gap-3">
          <Info className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>
            No external CAD file has been imported into this project yet. Upload a .STEP, .STL, or .OBJ file above or test with the sample geometry buttons.
          </span>
        </div>
      )}
    </div>
  );
}
