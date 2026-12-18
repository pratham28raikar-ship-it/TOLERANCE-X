import { jsPDF } from 'jspdf';
import type {
  ClearanceFitResult,
  EngineeringProject,
  MonteCarloResult,
  StackUpResult,
} from '../types/engineering';
import { computeDimensionLimits } from './toleranceMath';
import { formatDimension, formatSignedTolerance } from './units';

export interface ReportExportPayload {
  project: EngineeringProject;
  stackUp: StackUpResult;
  clearanceFit: ClearanceFitResult;
  monteCarlo: MonteCarloResult;
  viewportSnapshotDataUrl?: string | null;
}

export function generateEngineeringPdfReport(payload: ReportExportPayload): void {
  const { project, stackUp, clearanceFit, monteCarlo, viewportSnapshotDataUrl } = payload;
  const unit = project.unit;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(14);
    doc.setFillColor(20, 26, 36);
    doc.rect(margin, y, pageWidth - margin * 2, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(56, 189, 248);
    doc.text(title.toUpperCase(), margin + 2.5, y + 5.2);
    y += 11;
    doc.setTextColor(30, 41, 59);
  };

  // Document Banner
  doc.setFillColor(11, 14, 20);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('TOLERANCE X', margin, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text('3D CAD Dimensional Tolerance Stack-Up & Statistical Simulation Report', margin, 20);
  doc.text(`Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`, pageWidth - margin, 20, {
    align: 'right',
  });

  y = 38;

  // 1. Project Information
  drawSectionHeader('1. Project & Assembly Overview');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  const metaLines = [
    `Project Name: ${project.name}`,
    `Assembly Code: ${project.assemblyCode}   |   Units: ${unit}   |   Process Sigma: ${project.sigmaLevel}σ`,
    `Author / Lab: ${project.author || 'Engineering Workspace'}   |   Components: ${project.components.length}   |   Dimensions: ${project.dimensions.length}`,
  ];
  metaLines.forEach((line) => {
    doc.text(line, margin, y);
    y += 5;
  });

  const descLines = doc.splitTextToSize(`Scope: ${project.description || 'N/A'}`, pageWidth - margin * 2);
  doc.text(descLines, margin, y);
  y += descLines.length * 4.5 + 4;

  // Optional 3D Viewport Snapshot
  if (viewportSnapshotDataUrl && viewportSnapshotDataUrl.startsWith('data:image/')) {
    ensureSpace(64);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Assembly 3D CAD Reference View:', margin, y);
    y += 3;
    try {
      doc.addImage(viewportSnapshotDataUrl, 'PNG', margin, y, 108, 56);
      y += 60;
    } catch {
      y += 4;
    }
  }

  // 2. Component Bill of Materials
  drawSectionHeader('2. Assembly Component Inventory');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Component Name', margin, y);
  doc.text('Part Number', margin + 62, y);
  doc.text('Material', margin + 102, y);
  doc.text('Source', margin + 154, y);
  y += 2;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  project.components.forEach((comp) => {
    ensureSpace(6);
    doc.text(comp.name.slice(0, 32), margin, y);
    doc.text(comp.partNumber.slice(0, 20), margin + 62, y);
    doc.text(comp.material.slice(0, 28), margin + 102, y);
    doc.text(comp.geometryMeta ? comp.geometryMeta.sourceType : 'Parametric CAD', margin + 154, y);
    y += 5;
  });
  y += 4;

  // 3. Dimensional Tolerance Table
  drawSectionHeader('3. Dimensional Tolerance Schedule');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Component / Feature', margin, y);
  doc.text('Sign', margin + 68, y);
  doc.text(`Nominal (${unit})`, margin + 80, y);
  doc.text('Upper Tol', margin + 106, y);
  doc.text('Lower Tol', margin + 128, y);
  doc.text('Min Limit', margin + 150, y);
  doc.text('Max Limit', margin + 170, y);
  y += 2;
  doc.line(margin, y, pageWidth - margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  project.dimensions.forEach((dim) => {
    ensureSpace(6);
    const lim = computeDimensionLimits(dim);
    doc.text(`${dim.componentName} — ${dim.featureName}`.slice(0, 38), margin, y);
    doc.text(dim.inChain ? (dim.direction === 1 ? '+1' : '-1') : 'Fit', margin + 68, y);
    doc.text(formatDimension(dim.nominal, unit), margin + 80, y);
    doc.text(formatSignedTolerance(dim.upperTol, unit), margin + 106, y);
    doc.text(formatSignedTolerance(dim.lowerTol, unit), margin + 128, y);
    doc.text(formatDimension(lim.minLimit, unit), margin + 150, y);
    doc.text(formatDimension(lim.maxLimit, unit), margin + 170, y);
    y += 5;
  });
  y += 4;

  // 4. Worst-Case & RSS Stack-Up Calculations
  drawSectionHeader('4. Worst-Case & RSS Stack-Up Derivation');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const stackSummary = [
    `Nominal Stack: ${formatDimension(stackUp.nominalStack, unit)} ${unit}   |   Midpoint Mean Stack: ${formatDimension(stackUp.meanShiftStack, unit)} ${unit}`,
    `Worst-Case Envelope: ${formatDimension(stackUp.worstCaseMin, unit)} to ${formatDimension(stackUp.worstCaseMax, unit)} ${unit} (±${formatDimension(stackUp.worstCaseVariation, unit)} ${unit})`,
    `RSS Statistical Envelope: ${formatDimension(stackUp.rssMin, unit)} to ${formatDimension(stackUp.rssMax, unit)} ${unit} (±${formatDimension(stackUp.rssVariation, unit)} ${unit})`,
  ];
  stackSummary.forEach((line) => {
    ensureSpace(5);
    doc.text(line, margin, y);
    y += 5;
  });
  y += 2;

  stackUp.steps.forEach((step) => {
    ensureSpace(11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`Step ${step.stepNumber}: ${step.title}  =>  ${step.result}`, margin, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const subLines = doc.splitTextToSize(`${step.formula}  |  ${step.substitution}`, pageWidth - margin * 2);
    doc.text(subLines, margin + 3, y);
    y += subLines.length * 4 + 2;
  });

  // 5. Clearance & Fit Assessment
  drawSectionHeader('5. Assembly Fit Assessment');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (clearanceFit.available) {
    doc.text(`Classification: ${clearanceFit.classification}`, margin, y);
    y += 5;
    doc.text(
      `Hole: ${clearanceFit.holeDimensionName} [${formatDimension(clearanceFit.holeMin ?? 0, unit)}, ${formatDimension(clearanceFit.holeMax ?? 0, unit)}] ${unit}`,
      margin,
      y,
    );
    y += 5;
    doc.text(
      `Shaft: ${clearanceFit.shaftDimensionName} [${formatDimension(clearanceFit.shaftMin ?? 0, unit)}, ${formatDimension(clearanceFit.shaftMax ?? 0, unit)}] ${unit}`,
      margin,
      y,
    );
    y += 5;
    doc.text(
      `Min Clearance: ${formatSignedTolerance(clearanceFit.minClearance ?? 0, unit)} ${unit}   |   Max Clearance: ${formatSignedTolerance(clearanceFit.maxClearance ?? 0, unit)} ${unit}`,
      margin,
      y,
    );
    y += 7;
  } else {
    doc.text('No paired Hole/Shaft dimensions assigned for cylindrical fit evaluation.', margin, y);
    y += 7;
  }

  // 6. Monte Carlo Simulation Results & Assumptions
  drawSectionHeader('6. Monte Carlo Simulation Results & Assumptions');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const mcLines = [
    `Iterations: ${monteCarlo.iterations.toLocaleString()}   |   Seed: ${monteCarlo.seedUsed}   |   Mean: ${formatDimension(monteCarlo.mean, unit)} ${unit}   |   Std Dev: ${formatDimension(monteCarlo.stdDev, unit)} ${unit}`,
    `Simulated Min / Max: ${formatDimension(monteCarlo.min, unit)} to ${formatDimension(monteCarlo.max, unit)} ${unit}   |   P05 / P95: ${formatDimension(monteCarlo.p05, unit)} / ${formatDimension(monteCarlo.p95, unit)} ${unit}`,
    `Estimated Yield Within Spec: ${monteCarlo.estimatedYieldPct.toFixed(2)}%   |   Out-of-Spec: ${monteCarlo.outsideSpecPct.toFixed(2)}%` +
      (monteCarlo.cpk !== null ? `   |   Cp: ${monteCarlo.cp?.toFixed(3)}   |   Cpk: ${monteCarlo.cpk.toFixed(3)}` : ''),
  ];
  mcLines.forEach((line) => {
    ensureSpace(6);
    doc.text(line, margin, y);
    y += 5;
  });

  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Engineering Assumptions:', margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  monteCarlo.assumptions.forEach((assumption) => {
    const lines = doc.splitTextToSize(`• ${assumption}`, pageWidth - margin * 2 - 2);
    ensureSpace(lines.length * 4 + 2);
    doc.text(lines, margin + 2, y);
    y += lines.length * 4 + 1;
  });

  // Draw crisp vector histogram inside PDF
  if (monteCarlo.histogram.length > 0) {
    ensureSpace(46);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Simulated Stack Distribution Histogram:', margin, y);
    y += 4;
    const chartX = margin;
    const chartY = y;
    const chartW = pageWidth - margin * 2;
    const chartH = 34;
    doc.setDrawColor(148, 163, 184);
    doc.rect(chartX, chartY, chartW, chartH);

    const maxPct = Math.max(...monteCarlo.histogram.map((b) => b.frequencyPct), 1);
    const barW = chartW / monteCarlo.histogram.length;
    monteCarlo.histogram.forEach((bin, i) => {
      const h = (bin.frequencyPct / maxPct) * (chartH - 4);
      if (bin.withinSpec) doc.setFillColor(6, 182, 212);
      else doc.setFillColor(239, 68, 68);
      doc.rect(chartX + i * barW + 0.4, chartY + chartH - h, Math.max(0.5, barW - 0.8), h, 'F');
    });
    y += chartH + 6;
  }

  // Final Sign-off Summary
  drawSectionHeader('7. Final Engineering Summary');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const passWorstCase =
    !project.specLimits.enabled ||
    (stackUp.worstCaseMin >= project.specLimits.lowerSpecLimit &&
      stackUp.worstCaseMax <= project.specLimits.upperSpecLimit);
  const summaryText = passWorstCase
    ? `Worst-case envelope (${formatDimension(stackUp.worstCaseMin, unit)} to ${formatDimension(stackUp.worstCaseMax, unit)} ${unit}) sits entirely inside the target specification limits. Monte Carlo yield is ${monteCarlo.estimatedYieldPct.toFixed(2)}%. Design meets functional tolerance requirements.`
    : `Worst-case envelope extends beyond specification limits; statistical Monte Carlo yield is ${monteCarlo.estimatedYieldPct.toFixed(2)}%. Review top RSS variance contributors (${stackUp.contributions[0]?.label ?? 'N/A'}) if 100% deterministic interchangeability is required.`;
  const summaryLines = doc.splitTextToSize(summaryText, pageWidth - margin * 2);
  ensureSpace(summaryLines.length * 5 + 4);
  doc.text(summaryLines, margin, y);

  const safeFile = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  doc.save(`${safeFile || 'tolerance-x'}-report.pdf`);
}
