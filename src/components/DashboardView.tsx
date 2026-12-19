import React from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type {
  ClearanceFitResult,
  EngineeringProject,
  MonteCarloResult,
  NavSection,
  StackUpResult,
} from '../types/engineering';
import { formatDimension, formatSignedTolerance } from '../engine/units';
import {
  ComponentContributionChart,
  MonteCarloHistogramChart,
  NominalVsVariationChart,
} from './EngineeringCharts';

interface DashboardViewProps {
  project: EngineeringProject;
  stackUp: StackUpResult;
  clearanceFit: ClearanceFitResult;
  monteCarlo: MonteCarloResult;
  onNavigate: (section: NavSection) => void;
  onRunMonteCarlo: () => void;
}

export function DashboardView({
  project,
  stackUp,
  clearanceFit,
  monteCarlo,
  onNavigate,
  onRunMonteCarlo,
}: DashboardViewProps) {
  const unit = project.unit;
  const activeChainCount = project.dimensions.filter((d) => d.inChain).length;
  const wcPass =
    !project.specLimits.enabled ||
    (stackUp.worstCaseMin >= project.specLimits.lowerSpecLimit &&
      stackUp.worstCaseMax <= project.specLimits.upperSpecLimit);

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      {/* Header strip */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#303B47] pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{project.assemblyCode}</span>
            <span aria-hidden="true">·</span>
            <span>{project.isSample ? 'Verified Sample Assembly' : 'Custom Engineering Project'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">Units: {unit}</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-slate-100 mt-1">
            {project.name}
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-3xl">{project.description}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="px-4 py-2 text-xs font-medium rounded border border-[#303B47] bg-[#1B222A] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap"
          >
            Open 3D Workspace
          </button>
          <button
            type="button"
            onClick={onRunMonteCarlo}
            className="px-4 py-2 text-xs font-semibold rounded bg-[#00B8A9] text-[#071A19] hover:bg-[#00A697] transition-colors whitespace-nowrap"
          >
            Run Monte Carlo ({project.monteCarloConfig.iterations.toLocaleString()})
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Components Analysed</div>
          <div className="font-mono-tabular text-2xl font-semibold text-slate-100 mt-1">
            {project.components.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {project.importedCadSummary ? project.importedCadSummary.format : 'Parametric CAD'}
          </div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Tolerance Dimensions</div>
          <div className="font-mono-tabular text-2xl font-semibold text-slate-100 mt-1">
            {project.dimensions.length}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {activeChainCount} active in chain
          </div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Worst-Case Stack</div>
          <div className="font-mono-tabular text-xl font-semibold text-slate-100 mt-1">
            ±{formatDimension(stackUp.worstCaseVariation, unit)} {unit}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono-tabular">
            {formatDimension(stackUp.worstCaseMin, unit)} to {formatDimension(stackUp.worstCaseMax, unit)}
          </div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">RSS Stack ({project.sigmaLevel}σ)</div>
          <div className="font-mono-tabular text-xl font-semibold text-cyan-400 mt-1">
            ±{formatDimension(stackUp.rssVariation, unit)} {unit}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono-tabular">
            {formatDimension(stackUp.rssMin, unit)} to {formatDimension(stackUp.rssMax, unit)}
          </div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Simulated Yield</div>
          <div
            className={`font-mono-tabular text-2xl font-semibold mt-1 ${
              monteCarlo.estimatedYieldPct >= 99
                ? 'text-emerald-400'
                : monteCarlo.estimatedYieldPct >= 90
                  ? 'text-amber-400'
                  : 'text-rose-400'
            }`}
          >
            {monteCarlo.estimatedYieldPct.toFixed(2)}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            N = {monteCarlo.iterations.toLocaleString()}
          </div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Fit Condition</div>
          {clearanceFit.available ? (
            <>
              <div
                className={`text-sm font-semibold mt-1.5 ${
                  clearanceFit.classification === 'Clearance Fit'
                    ? 'text-emerald-400'
                    : clearanceFit.classification === 'Transition Fit'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {clearanceFit.classification}
              </div>
              <div className="text-xs text-slate-400 mt-1 font-mono-tabular">
                {formatSignedTolerance(clearanceFit.minClearance ?? 0, unit)} to{' '}
                {formatSignedTolerance(clearanceFit.maxClearance ?? 0, unit)} {unit}
              </div>
            </>
          ) : (
            <>
              <div className="text-sm font-medium text-slate-300 mt-1.5">Linear Chain Only</div>
              <div className="text-xs text-slate-500 mt-1">No hole/shaft pair</div>
            </>
          )}
        </div>
      </div>

      {/* Analysis Warnings & Status */}
      <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">Engineering Diagnostics &amp; Warnings</h2>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              wcPass ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {wcPass ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{wcPass ? 'Worst-Case Within Spec' : 'Worst-Case Exceeds Spec Window'}</span>
          </span>
        </div>

        <div className="space-y-1.5 text-xs text-slate-300">
          {stackUp.warnings.length === 0 && !project.importedCadSummary?.warnings.length ? (
            <div className="flex items-center gap-2 text-slate-400">
              <Info className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>All tolerance inputs validated. Stack-up and Monte Carlo calculations synchronized.</span>
            </div>
          ) : (
            <>
              {stackUp.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2 text-amber-300/90">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
              {project.importedCadSummary?.warnings.map((w, i) => (
                <div key={`cad-${i}`} className="flex items-start gap-2 text-cyan-300/90">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Monte Carlo Stack Distribution</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Mean {formatDimension(monteCarlo.mean, unit)} {unit} · σ ={' '}
                {formatDimension(monteCarlo.stdDev, unit)} {unit}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('monte_carlo')}
              className="text-xs text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Configure</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <MonteCarloHistogramChart
            result={monteCarlo}
            specLimits={project.specLimits}
            unit={unit}
          />
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Component Variance Contribution
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                RSS Variance Share (%) vs Worst-Case Band Share (%)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stackup_calculator')}
              className="text-xs text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Stack Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <ComponentContributionChart contributions={stackUp.contributions} />
        </div>
      </div>

      {/* Nominal vs Bandwidth + Fit Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Tolerance Band Width by Feature</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Total dimensional spread (Max Limit − Min Limit) in {unit}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tolerance_analysis')}
              className="text-xs text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Edit Dimensions</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <NominalVsVariationChart dimensions={project.dimensions} unit={unit} />
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Assembly Fit Summary</h3>
            <p className="text-xs text-slate-400 mt-1">
              {project.specLimits.enabled
                ? project.specLimits.targetDescription
                : 'No functional specification window enabled.'}
            </p>

            <div className="mt-4 space-y-3 text-xs border-t border-[#303B47] pt-4">
              <div className="flex justify-between">
                <span className="text-slate-400">Nominal Stack</span>
                <span className="font-mono-tabular text-slate-100">
                  {formatDimension(stackUp.nominalStack, unit)} {unit}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Worst-Case Min / Max</span>
                <span className="font-mono-tabular text-slate-100">
                  {formatDimension(stackUp.worstCaseMin, unit)} /{' '}
                  {formatDimension(stackUp.worstCaseMax, unit)} {unit}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">RSS Min / Max</span>
                <span className="font-mono-tabular text-cyan-300">
                  {formatDimension(stackUp.rssMin, unit)} / {formatDimension(stackUp.rssMax, unit)}{' '}
                  {unit}
                </span>
              </div>
              {project.specLimits.enabled && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Spec Window (LSL / USL)</span>
                  <span className="font-mono-tabular text-amber-300">
                    {formatDimension(project.specLimits.lowerSpecLimit, unit)} to{' '}
                    {formatDimension(project.specLimits.upperSpecLimit, unit)} {unit}
                  </span>
                </div>
              )}
              {monteCarlo.cpk !== null && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Process Capability (Cp / Cpk)</span>
                  <span className="font-mono-tabular text-slate-100">
                    {monteCarlo.cp?.toFixed(3)} / {monteCarlo.cpk.toFixed(3)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('results_reports')}
            className="mt-6 w-full py-2 px-4 text-xs font-medium rounded border border-[#303B47] bg-[#181D27] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors"
          >
            Generate Engineering Report (PDF)
          </button>
        </div>
      </div>
    </div>
  );
}
