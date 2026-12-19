import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import type {
  ClearanceFitResult,
  EngineeringProject,
  MonteCarloResult,
  StackUpResult,
} from '../types/engineering';
import { formatDimension, formatSignedTolerance } from '../engine/units';
import { generateEngineeringPdfReport } from '../engine/pdfReport';
import {
  ComponentContributionChart,
  MonteCarloHistogramChart,
} from './EngineeringCharts';

interface ResultsReportsViewProps {
  project: EngineeringProject;
  stackUp: StackUpResult;
  clearanceFit: ClearanceFitResult;
  monteCarlo: MonteCarloResult;
  captureViewportSnapshot: () => string | null;
}

export function ResultsReportsView({
  project,
  stackUp,
  clearanceFit,
  monteCarlo,
  captureViewportSnapshot,
}: ResultsReportsViewProps) {
  const unit = project.unit;
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const handleExportPdf = () => {
    const snap = captureViewportSnapshot();
    generateEngineeringPdfReport({
      project,
      stackUp,
      clearanceFit,
      monteCarlo,
      viewportSnapshotDataUrl: snap,
    });
    setExportStatus(`PDF Report generated for "${project.name}".`);
  };

  const handleExportJson = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      project,
      stackUp,
      clearanceFit,
      monteCarlo,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.assemblyCode.toLowerCase()}-analysis.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus('Structured JSON project & analysis archive downloaded.');
  };

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      <div className="border-b border-[#303B47] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Engineering Results &amp; Documentation Export
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Review complete stack-up, RSS, fit classification, and Monte Carlo yield outcomes before exporting formal PDF engineering documentation.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="px-4 py-2 text-xs font-medium rounded border border-[#303B47] bg-[#1B222A] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export JSON Data</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="px-5 py-2.5 text-xs font-semibold rounded bg-[#00B8A9] text-[#071A19] hover:bg-[#00A697] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export PDF Report</span>
          </button>
        </div>
      </div>

      {exportStatus && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <FileText className="w-4 h-4 text-emerald-400" />
          <span>{exportStatus}</span>
        </div>
      )}

      {/* Report Contents Checklist & Executive Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">PDF Report Dossier Structure</h2>
          <ol className="space-y-1.5 text-xs text-slate-300 list-decimal list-inside">
            <li>Project Information &amp; Assembly Metadata</li>
            <li>Assembly Overview &amp; 3D CAD Reference Capture</li>
            <li>Component Bill of Materials &amp; Geometry Source</li>
            <li>Dimensional Tolerance Schedule ({project.dimensions.length} features)</li>
            <li>Signed Tolerance-Chain Definition</li>
            <li>Worst-Case Stack-Up Calculations</li>
            <li>RSS Statistical Calculations ({project.sigmaLevel}σ)</li>
            <li>Monte Carlo Methodology &amp; Results ({monteCarlo.iterations.toLocaleString()} runs)</li>
            <li>Assembly Fit Assessment ({clearanceFit.available ? clearanceFit.classification : 'Linear Stack'})</li>
            <li>Distribution Histogram &amp; Engineering Assumptions</li>
            <li>Final Engineering Sign-Off Summary</li>
          </ol>
        </div>

        <div className="lg:col-span-2 bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Executive Analysis Summary</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs border-b border-[#303B47] pb-4">
            <div>
              <div className="text-slate-400">Nominal Stack</div>
              <div className="font-mono-tabular text-base font-semibold text-slate-100 mt-0.5">
                {formatDimension(stackUp.nominalStack, unit)} {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Worst-Case Range</div>
              <div className="font-mono-tabular text-base font-semibold text-amber-300 mt-0.5">
                {formatDimension(stackUp.worstCaseMin, unit)} to{' '}
                {formatDimension(stackUp.worstCaseMax, unit)} {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-400">RSS Range</div>
              <div className="font-mono-tabular text-base font-semibold text-cyan-300 mt-0.5">
                {formatDimension(stackUp.rssMin, unit)} to {formatDimension(stackUp.rssMax, unit)}{' '}
                {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Monte Carlo Mean / σ</div>
              <div className="font-mono-tabular text-base font-semibold text-slate-100 mt-0.5">
                {formatDimension(monteCarlo.mean, unit)} / {formatDimension(monteCarlo.stdDev, unit)}{' '}
                {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Estimated Assembly Yield</div>
              <div className="font-mono-tabular text-base font-semibold text-emerald-400 mt-0.5">
                {monteCarlo.estimatedYieldPct.toFixed(2)}%
              </div>
            </div>
            <div>
              <div className="text-slate-400">Clearance / Fit Status</div>
              <div className="text-base font-semibold text-slate-100 mt-0.5">
                {clearanceFit.available
                  ? `${clearanceFit.classification} (${formatSignedTolerance(clearanceFit.minClearance ?? 0, unit)} to ${formatSignedTolerance(clearanceFit.maxClearance ?? 0, unit)} ${unit})`
                  : 'Linear Stack Evaluated'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">
                Monte Carlo Distribution Preview
              </div>
              <MonteCarloHistogramChart
                result={monteCarlo}
                specLimits={project.specLimits}
                unit={unit}
              />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">
                Variance Contribution Preview
              </div>
              <ComponentContributionChart contributions={stackUp.contributions} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
