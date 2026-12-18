import React from 'react';
import { Eye, EyeOff, Plus, Sliders } from 'lucide-react';
import type {
  ClearanceFitResult,
  EngineeringProject,
  NavSection,
  StackUpResult,
} from '../types/engineering';
import { computeDimensionLimits } from '../engine/toleranceMath';
import { formatDimension, formatSignedTolerance } from '../engine/units';
import { CadViewport3D, type CadViewportHandle } from './CadViewport3D';

interface AssemblyWorkspaceViewProps {
  project: EngineeringProject;
  stackUp: StackUpResult;
  clearanceFit: ClearanceFitResult;
  selectedComponentId: string | null;
  onSelectComponent: (id: string | null) => void;
  onToggleComponentVisibility: (id: string) => void;
  onNavigate: (section: NavSection) => void;
  viewportRef: React.RefObject<CadViewportHandle | null>;
}

export function AssemblyWorkspaceView({
  project,
  stackUp,
  clearanceFit,
  selectedComponentId,
  onSelectComponent,
  onToggleComponentVisibility,
  onNavigate,
  viewportRef,
}: AssemblyWorkspaceViewProps) {
  const unit = project.unit;
  const selectedComponent =
    project.components.find((c) => c.id === selectedComponentId) ?? project.components[0] ?? null;

  const selectedDims = selectedComponent
    ? project.dimensions.filter((d) => d.componentId === selectedComponent.id)
    : [];

  return (
    <div className="h-full flex flex-col lg:flex-row gap-4 p-4 min-h-[640px]">
      {/* Left Panel: Component Tree & Assembly Metadata */}
      <aside className="w-full lg:w-72 shrink-0 bg-[#12161F] border border-[#242B38] rounded-lg flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#242B38]">
          <div className="text-xs font-semibold text-slate-200">Component Tree</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {project.assemblyCode} · {project.components.length} parts
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {project.components.map((comp) => {
            const isSelected = selectedComponent?.id === comp.id;
            const dimCount = project.dimensions.filter((d) => d.componentId === comp.id).length;
            return (
              <div
                key={comp.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded text-xs transition-colors ${
                  isSelected
                    ? 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-200'
                    : 'hover:bg-[#19202C] border border-transparent text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectComponent(comp.id)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="font-medium truncate">{comp.name}</div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                    {comp.partNumber} · {dimCount} dim{dimCount === 1 ? '' : 's'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleComponentVisibility(comp.id)}
                  aria-label={comp.visible ? `Hide ${comp.name}` : `Show ${comp.name}`}
                  className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-[#242D3E] shrink-0"
                >
                  {comp.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-[#242B38] bg-[#0F131B] space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Nominal Stack</span>
            <span className="font-mono-tabular text-slate-100">
              {formatDimension(stackUp.nominalStack, unit)} {unit}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Worst-Case</span>
            <span className="font-mono-tabular text-slate-100">
              ±{formatDimension(stackUp.worstCaseVariation, unit)} {unit}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">RSS Variation</span>
            <span className="font-mono-tabular text-cyan-400">
              ±{formatDimension(stackUp.rssVariation, unit)} {unit}
            </span>
          </div>
        </div>
      </aside>

      {/* Center: Interactive 3D CAD Viewport */}
      <div className="flex-1 min-w-0 min-h-[480px]">
        <CadViewport3D
          ref={viewportRef}
          components={project.components}
          dimensions={project.dimensions}
          stackUp={stackUp}
          clearanceFit={clearanceFit}
          unit={unit}
          selectedComponentId={selectedComponent?.id ?? null}
          onSelectComponent={onSelectComponent}
          importedMeshes={project.importedMeshes}
        />
      </div>

      {/* Right Panel: Selected Component Properties & Dimensional Tolerances */}
      <aside className="w-full lg:w-80 shrink-0 bg-[#12161F] border border-[#242B38] rounded-lg flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#242B38] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-200">Component Inspector</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Properties &amp; Assigned Tolerances</div>
          </div>
          <Sliders className="w-4 h-4 text-slate-400" />
        </div>

        {selectedComponent ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
            <div className="space-y-2">
              <div className="text-sm font-semibold text-slate-100">{selectedComponent.name}</div>
              <div className="grid grid-cols-2 gap-y-2 gap-x-3 pt-2 border-t border-[#1D2430]">
                <span className="text-slate-400">Part Number</span>
                <span className="font-mono-tabular text-slate-200 text-right">
                  {selectedComponent.partNumber}
                </span>
                <span className="text-slate-400">Material</span>
                <span className="text-slate-200 text-right">{selectedComponent.material}</span>
                <span className="text-slate-400">Geometry Source</span>
                <span className="text-slate-200 text-right">
                  {selectedComponent.geometryMeta
                    ? selectedComponent.geometryMeta.sourceType
                    : 'Parametric Assembly'}
                </span>
              </div>

              {selectedComponent.geometryMeta && (
                <div className="p-2.5 rounded bg-[#0F131B] border border-[#242B38] space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Mesh Triangles</span>
                    <span className="font-mono-tabular text-slate-200">
                      {selectedComponent.geometryMeta.triangleCount.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bounds (X×Y×Z)</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {selectedComponent.geometryMeta.boundingSize.x.toFixed(2)}×
                      {selectedComponent.geometryMeta.boundingSize.y.toFixed(2)}×
                      {selectedComponent.geometryMeta.boundingSize.z.toFixed(2)}
                    </span>
                  </div>
                  <div className="text-slate-400 pt-1">
                    {selectedComponent.geometryMeta.hasParametricPmi
                      ? 'Parametric PMI metadata detected.'
                      : 'No CAD PMI embedded; tolerances are defined manually below.'}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#242B38] pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Dimensional Tolerances ({selectedDims.length})
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('tolerance_analysis')}
                  className="text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Manage</span>
                </button>
              </div>

              {selectedDims.length === 0 ? (
                <div className="p-3 rounded border border-dashed border-[#242B38] text-slate-400">
                  No tolerance features assigned to this component yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedDims.map((dim) => {
                    const lim = computeDimensionLimits(dim);
                    return (
                      <div
                        key={dim.id}
                        className="p-2.5 rounded bg-[#0F131B] border border-[#242B38] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-200 truncate">
                            {dim.featureName}
                          </span>
                          <span
                            className={`font-mono-tabular text-[11px] ${
                              dim.inChain
                                ? dim.direction === 1
                                  ? 'text-cyan-400'
                                  : 'text-amber-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {dim.inChain ? (dim.direction === 1 ? '+Chain' : '-Chain') : 'Fit Only'}
                          </span>
                        </div>
                        <div className="font-mono-tabular text-slate-100">
                          {formatDimension(dim.nominal, unit)} {unit}{' '}
                          <span className="text-slate-400">
                            ({formatSignedTolerance(dim.upperTol, unit)} /{' '}
                            {formatSignedTolerance(dim.lowerTol, unit)})
                          </span>
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-400">
                          Limits: {formatDimension(lim.minLimit, unit)} to{' '}
                          {formatDimension(lim.maxLimit, unit)} {unit}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 text-xs text-slate-400">Select a component to inspect properties.</div>
        )}
      </aside>
    </div>
  );
}
