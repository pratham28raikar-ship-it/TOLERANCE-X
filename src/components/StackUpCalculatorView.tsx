import React from 'react';
import { ArrowDownRight, ArrowUpRight, Calculator, CheckCircle2, AlertTriangle } from 'lucide-react';
import type {
  ClearanceFitResult,
  EngineeringProject,
  StackUpResult,
  ToleranceDimension,
} from '../types/engineering';
import { formatDimension, formatSignedTolerance } from '../engine/units';

interface StackUpCalculatorViewProps {
  project: EngineeringProject;
  stackUp: StackUpResult;
  clearanceFit: ClearanceFitResult;
  onUpdateDimension: (dim: ToleranceDimension) => void;
  onUpdateSpecLimits: (lower: number, upper: number, enabled: boolean) => void;
}

export function StackUpCalculatorView({
  project,
  stackUp,
  clearanceFit,
  onUpdateDimension,
  onUpdateSpecLimits,
}: StackUpCalculatorViewProps) {
  const unit = project.unit;

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      <div className="border-b border-[#303B47] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Tolerance Stack-Up &amp; Clearance Calculator
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure signed dimensional contributions, evaluate Worst-Case and RSS variations, and inspect step-by-step engineering derivations.
          </p>
        </div>

        {/* Target Specification Window */}
        <div className="flex flex-wrap items-center gap-3 bg-[#1B222A] border border-[#303B47] rounded-lg px-3.5 py-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={project.specLimits.enabled}
              onChange={(e) =>
                onUpdateSpecLimits(
                  project.specLimits.lowerSpecLimit,
                  project.specLimits.upperSpecLimit,
                  e.target.checked,
                )
              }
              className="accent-cyan-500"
            />
            <span>Spec Window ({unit})</span>
          </label>
          <label htmlFor="spec-lsl" className="text-slate-400">
            LSL
          </label>
          <input
            id="spec-lsl"
            type="number"
            step="any"
            disabled={!project.specLimits.enabled}
            value={project.specLimits.lowerSpecLimit}
            onChange={(e) =>
              onUpdateSpecLimits(
                parseFloat(e.target.value) || 0,
                project.specLimits.upperSpecLimit,
                project.specLimits.enabled,
              )
            }
            className="w-20 px-2 py-1 rounded bg-[#111418] border border-[#303B47] font-mono-tabular text-slate-100 disabled:opacity-50"
          />
          <label htmlFor="spec-usl" className="text-slate-400">
            USL
          </label>
          <input
            id="spec-usl"
            type="number"
            step="any"
            disabled={!project.specLimits.enabled}
            value={project.specLimits.upperSpecLimit}
            onChange={(e) =>
              onUpdateSpecLimits(
                project.specLimits.lowerSpecLimit,
                parseFloat(e.target.value) || 0,
                project.specLimits.enabled,
              )
            }
            className="w-20 px-2 py-1 rounded bg-[#111418] border border-[#303B47] font-mono-tabular text-slate-100 disabled:opacity-50"
          />
        </div>
      </div>

      {/* Results Comparison Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Nominal Stack Result</div>
          <div className="font-mono-tabular text-xl font-semibold text-slate-100 mt-1">
            {formatDimension(stackUp.nominalStack, unit)} {unit}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            Mean Shift: {formatSignedTolerance(stackUp.meanShiftStack - stackUp.nominalStack, unit)}
          </div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Minimum Result (Worst-Case)</div>
          <div className="font-mono-tabular text-xl font-semibold text-slate-100 mt-1">
            {formatDimension(stackUp.worstCaseMin, unit)} {unit}
          </div>
          <div className="text-xs text-slate-500 mt-1">100% deterministic lower bound</div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Maximum Result (Worst-Case)</div>
          <div className="font-mono-tabular text-xl font-semibold text-slate-100 mt-1">
            {formatDimension(stackUp.worstCaseMax, unit)} {unit}
          </div>
          <div className="text-xs text-slate-500 mt-1">100% deterministic upper bound</div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">Worst-Case Variation</div>
          <div className="font-mono-tabular text-xl font-semibold text-amber-300 mt-1">
            ±{formatDimension(stackUp.worstCaseVariation, unit)} {unit}
          </div>
          <div className="text-xs text-slate-500 mt-1">Arithmetic sum of bands</div>
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-4">
          <div className="text-xs text-slate-400">RSS Variation ({stackUp.sigmaLevel}σ)</div>
          <div className="font-mono-tabular text-xl font-semibold text-cyan-400 mt-1">
            ±{formatDimension(stackUp.rssVariation, unit)} {unit}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono-tabular">
            {formatDimension(stackUp.rssMin, unit)} to {formatDimension(stackUp.rssMax, unit)}
          </div>
        </div>
      </div>

      {/* Tolerance Chain Configuration Table */}
      <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-100 mb-3">
          Signed Tolerance Chain Builder
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#303B47] text-slate-400">
                <th className="py-2 pr-3 font-medium">Include</th>
                <th className="py-2 pr-3 font-medium">Component / Feature</th>
                <th className="py-2 pr-3 font-medium">Direction</th>
                <th className="py-2 pr-3 font-medium text-right">Sensitivity (a)</th>
                <th className="py-2 pr-3 font-medium text-right">Signed Nominal ({unit})</th>
                <th className="py-2 pr-3 font-medium text-right">Half-Tol ({unit})</th>
                <th className="py-2 text-right font-medium">RSS Variance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222B35]">
              {project.dimensions.map((dim) => {
                const contrib = stackUp.contributions.find((c) => c.dimensionId === dim.id);
                return (
                  <tr key={dim.id} className="hover:bg-[#171D28]">
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        checked={dim.inChain}
                        aria-label={`Include ${dim.featureName} in chain`}
                        onChange={(e) => onUpdateDimension({ ...dim, inChain: e.target.checked })}
                        className="accent-cyan-500"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-slate-200">{dim.componentName}</div>
                      <div className="text-[11px] text-slate-400">{dim.featureName}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDimension({
                            ...dim,
                            direction: dim.direction === 1 ? -1 : 1,
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-mono-tabular font-semibold transition-colors ${
                          dim.direction === 1
                            ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {dim.direction === 1 ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        <span>{dim.direction === 1 ? '+1 Add' : '-1 Subtract'}</span>
                      </button>
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        aria-label={`Sensitivity for ${dim.featureName}`}
                        value={dim.sensitivity}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (Number.isFinite(val) && val > 0) {
                            onUpdateDimension({ ...dim, sensitivity: val });
                          }
                        }}
                        className="w-16 px-2 py-1 text-right font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100"
                      />
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-200">
                      {dim.inChain
                        ? formatSignedTolerance(dim.direction * dim.sensitivity * dim.nominal, unit)
                        : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular text-slate-300">
                      {contrib ? `±${formatDimension(contrib.halfTol, unit)}` : '—'}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-cyan-300">
                      {contrib ? `${contrib.rssVarianceSharePct.toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clearance Fit Analyzer & Step-by-Step Mathematical Derivation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Hole–Shaft Clearance &amp; Fit Analysis
            </h2>
            {clearanceFit.available && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  clearanceFit.classification === 'Clearance Fit'
                    ? 'text-emerald-400'
                    : clearanceFit.classification === 'Transition Fit'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {clearanceFit.classification === 'Clearance Fit' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>{clearanceFit.classification}</span>
              </span>
            )}
          </div>

          {clearanceFit.available ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3 p-3 rounded bg-[#151A20] border border-[#303B47]">
                <div>
                  <div className="text-slate-400">Nominal Clearance</div>
                  <div className="font-mono-tabular text-base font-semibold text-slate-100 mt-0.5">
                    {formatSignedTolerance(clearanceFit.nominalClearance ?? 0, unit)} {unit}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Min Clearance (Tightest)</div>
                  <div className="font-mono-tabular text-base font-semibold text-amber-300 mt-0.5">
                    {formatSignedTolerance(clearanceFit.minClearance ?? 0, unit)} {unit}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Max Clearance (Loosest)</div>
                  <div className="font-mono-tabular text-base font-semibold text-cyan-300 mt-0.5">
                    {formatSignedTolerance(clearanceFit.maxClearance ?? 0, unit)} {unit}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {clearanceFit.steps.map((s) => (
                  <div
                    key={s.stepNumber}
                    className="p-2.5 rounded bg-[#111418] border border-[#222B35] space-y-1"
                  >
                    <div className="flex justify-between font-medium text-slate-200">
                      <span>
                        {s.stepNumber}. {s.title}
                      </span>
                      <span className="font-mono-tabular text-cyan-300">{s.result}</span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-400">
                      {s.formula} → {s.substitution}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded border border-dashed border-[#303B47] text-xs text-slate-400">
              Assign one dimension as <span className="text-slate-200 font-medium">Hole</span> and one as{' '}
              <span className="text-slate-200 font-medium">Shaft</span> in Tolerance Analysis to run Clearance / Transition / Interference classification.
            </div>
          )}
        </div>

        {/* Step-by-Step Stack-Up Mathematical Derivation */}
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Step-by-Step Stack-Up Calculation Breakdown
            </h2>
          </div>

          <div className="space-y-2.5 text-xs">
            {stackUp.steps.map((step) => (
              <div
                key={step.stepNumber}
                className="p-3 rounded bg-[#111418] border border-[#222B35] space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200">
                    Step {step.stepNumber}: {step.title}
                  </span>
                  <span className="font-mono-tabular font-semibold text-cyan-300">
                    {step.result}
                  </span>
                </div>
                <div className="font-mono-tabular text-[11px] text-slate-400">{step.formula}</div>
                <div className="font-mono-tabular text-[11px] text-slate-300 break-all">
                  {step.substitution}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
