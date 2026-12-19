import React from 'react';
import { Info, Play, RefreshCw } from 'lucide-react';
import type {
  EngineeringProject,
  MonteCarloConfig,
  MonteCarloResult,
} from '../types/engineering';
import { formatDimension } from '../engine/units';
import { MonteCarloHistogramChart } from './EngineeringCharts';

interface MonteCarloViewProps {
  project: EngineeringProject;
  monteCarlo: MonteCarloResult;
  isRunning: boolean;
  onUpdateConfig: (config: MonteCarloConfig) => void;
  onUpdateSpecLimits: (lower: number, upper: number, enabled: boolean) => void;
  onRunSimulation: () => void;
}

export function MonteCarloView({
  project,
  monteCarlo,
  isRunning,
  onUpdateConfig,
  onUpdateSpecLimits,
  onRunSimulation,
}: MonteCarloViewProps) {
  const unit = project.unit;
  const cfg = project.monteCarloConfig;

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      <div className="border-b border-[#303B47] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Monte Carlo Manufacturing Simulation
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Simulate manufacturing variations across active tolerance chain dimensions using Normal (Gaussian) and Uniform probability distributions.
          </p>
        </div>

        <button
          type="button"
          onClick={onRunSimulation}
          disabled={isRunning}
          className="px-5 py-2.5 rounded-[6px] bg-[#00B8A9] text-[#071A19] text-xs font-semibold hover:bg-[#00A697] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
        >
          {isRunning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          <span>{isRunning ? 'Simulating…' : `Run ${cfg.iterations.toLocaleString()} Iterations`}</span>
        </button>
      </div>

      {/* Simulation Configuration Panel */}
      <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
        <div className="space-y-1">
          <label htmlFor="mc-iterations" className="block text-xs font-medium text-slate-300">
            Iterations (N)
          </label>
          <select
            id="mc-iterations"
            value={cfg.iterations}
            onChange={(e) => onUpdateConfig({ ...cfg, iterations: Number(e.target.value) })}
            className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100"
          >
            <option value={1000}>1,000</option>
            <option value={5000}>5,000</option>
            <option value={10000}>10,000</option>
            <option value={25000}>25,000</option>
            <option value={50000}>50,000</option>
            <option value={100000}>100,000</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="mc-dist-override" className="block text-xs font-medium text-slate-300">
            Distribution Model
          </label>
          <select
            id="mc-dist-override"
            value={cfg.overrideDistribution}
            onChange={(e) =>
              onUpdateConfig({
                ...cfg,
                overrideDistribution: e.target.value as MonteCarloConfig['overrideDistribution'],
              })
            }
            className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100"
          >
            <option value="per_dimension">Per Dimension</option>
            <option value="normal">All Normal</option>
            <option value="uniform">All Uniform</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="mc-sigma" className="block text-xs font-medium text-slate-300">
            Process Sigma (±kσ)
          </label>
          <select
            id="mc-sigma"
            value={cfg.sigmaLevel}
            onChange={(e) => onUpdateConfig({ ...cfg, sigmaLevel: Number(e.target.value) })}
            className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100"
          >
            <option value={3}>±3σ (Cp = 1.00)</option>
            <option value={4}>±4σ (Cp = 1.33)</option>
            <option value={6}>±6σ (Cp = 2.00)</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="mc-lsl" className="block text-xs font-medium text-slate-300">
            Lower Spec Limit ({unit})
          </label>
          <input
            id="mc-lsl"
            type="number"
            step="any"
            value={project.specLimits.lowerSpecLimit}
            onChange={(e) =>
              onUpdateSpecLimits(
                parseFloat(e.target.value) || 0,
                project.specLimits.upperSpecLimit,
                true,
              )
            }
            className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="mc-usl" className="block text-xs font-medium text-slate-300">
            Upper Spec Limit ({unit})
          </label>
          <input
            id="mc-usl"
            type="number"
            step="any"
            value={project.specLimits.upperSpecLimit}
            onChange={(e) =>
              onUpdateSpecLimits(
                project.specLimits.lowerSpecLimit,
                parseFloat(e.target.value) || 0,
                true,
              )
            }
            className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="mc-seed" className="block text-xs font-medium text-slate-300">
            PRNG Seed
          </label>
          <div className="flex items-center gap-2">
            <input
              id="mc-seed"
              type="number"
              disabled={cfg.useRandomSeed}
              value={cfg.seed}
              onChange={(e) => onUpdateConfig({ ...cfg, seed: parseInt(e.target.value, 10) || 1 })}
              className="w-full px-2.5 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100 disabled:opacity-50"
            />
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.useRandomSeed}
                onChange={(e) => onUpdateConfig({ ...cfg, useRandomSeed: e.target.checked })}
                className="accent-cyan-500"
              />
              <span>Rand</span>
            </label>
          </div>
        </div>
      </div>

      {/* Statistical Outcomes KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Sample Mean (μ)</div>
          <div className="font-mono-tabular text-lg font-semibold text-slate-100 mt-1">
            {formatDimension(monteCarlo.mean, unit)} {unit}
          </div>
        </div>
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Std Dev (s)</div>
          <div className="font-mono-tabular text-lg font-semibold text-slate-100 mt-1">
            {formatDimension(monteCarlo.stdDev, unit)} {unit}
          </div>
        </div>
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Min Simulated</div>
          <div className="font-mono-tabular text-lg font-semibold text-slate-100 mt-1">
            {formatDimension(monteCarlo.min, unit)} {unit}
          </div>
        </div>
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Max Simulated</div>
          <div className="font-mono-tabular text-lg font-semibold text-slate-100 mt-1">
            {formatDimension(monteCarlo.max, unit)} {unit}
          </div>
        </div>
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Within Spec (Yield)</div>
          <div className="font-mono-tabular text-lg font-semibold text-emerald-400 mt-1">
            {monteCarlo.withinSpecPct.toFixed(2)}%
          </div>
        </div>
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Outside Spec</div>
          <div
            className={`font-mono-tabular text-lg font-semibold mt-1 ${
              monteCarlo.outsideSpecPct > 1 ? 'text-rose-400' : 'text-slate-200'
            }`}
          >
            {monteCarlo.outsideSpecPct.toFixed(2)}%
          </div>
        </div>
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-3.5">
          <div className="text-[11px] text-slate-400">Capability (Cpk)</div>
          <div className="font-mono-tabular text-lg font-semibold text-cyan-400 mt-1">
            {monteCarlo.cpk !== null ? monteCarlo.cpk.toFixed(3) : 'N/A'}
          </div>
        </div>
      </div>

      {/* Histogram Plot & Methodology Assumptions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Simulated Assembly Outcome Distribution
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Cyan bars: within spec · Red bars: out of spec · Blue curve: theoretical Normal PDF
              </p>
            </div>
            <div className="text-xs font-mono-tabular text-slate-400">
              P05: {formatDimension(monteCarlo.p05, unit)} · Median:{' '}
              {formatDimension(monteCarlo.median, unit)} · P95:{' '}
              {formatDimension(monteCarlo.p95, unit)} {unit}
            </div>
          </div>
          <MonteCarloHistogramChart
            result={monteCarlo}
            specLimits={project.specLimits}
            unit={unit}
          />
        </div>

        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Info className="w-4 h-4 text-cyan-400" />
            <h2>Simulation Parameters &amp; Assumptions</h2>
          </div>

          <ul className="space-y-2.5 text-xs text-slate-300">
            {monteCarlo.assumptions.map((a, idx) => (
              <li
                key={idx}
                className="p-2.5 rounded bg-[#151A20] border border-[#303B47] leading-relaxed"
              >
                {a}
              </li>
            ))}
          </ul>

          <div className="pt-3 border-t border-[#303B47] text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-400">Below LSL Rejects</span>
              <span className="font-mono-tabular text-rose-300">
                {monteCarlo.belowLslPct.toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Above USL Rejects</span>
              <span className="font-mono-tabular text-rose-300">
                {monteCarlo.aboveUslPct.toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Within-Spec Count</span>
              <span className="font-mono-tabular text-emerald-300">
                {monteCarlo.withinSpecCount.toLocaleString()} /{' '}
                {monteCarlo.iterations.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
