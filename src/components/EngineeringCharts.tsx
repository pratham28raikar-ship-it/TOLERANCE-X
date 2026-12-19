import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ComponentContribution,
  LengthUnit,
  MonteCarloResult,
  SpecLimits,
  ToleranceDimension,
} from '../types/engineering';
import { computeDimensionLimits } from '../engine/toleranceMath';
import { formatDimension } from '../engine/units';

export function MonteCarloHistogramChart({
  result,
  specLimits,
  unit,
}: {
  result: MonteCarloResult;
  specLimits: SpecLimits;
  unit: LengthUnit;
}) {
  if (!result.histogram.length) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-[#303B47] rounded">
        Run a Monte Carlo simulation to generate the distribution histogram.
      </div>
    );
  }

  const data = result.histogram.map((b) => ({
    label: formatDimension(b.midpoint, unit),
    midpoint: b.midpoint,
    frequencyPct: Number(b.frequencyPct.toFixed(3)),
    normalPdfPct: Number(b.normalPdfExpectedPct.toFixed(3)),
    count: b.count,
    withinSpec: b.withinSpec,
    rangeText: `${formatDimension(b.rangeStart, unit)} to ${formatDimension(b.rangeEnd, unit)} ${unit}`,
  }));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 18, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#222B35" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            stroke="#64748B"
            tick={{ fill: '#94A3B8', fontSize: 11 }}
            interval={3}
          />
          <YAxis
            stroke="#64748B"
            tick={{ fill: '#94A3B8', fontSize: 11 }}
            tickFormatter={(v) => `${v}%`}
            width={44}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#1B222A',
              borderColor: '#303B47',
              borderRadius: '6px',
              fontSize: '12px',
              color: '#E2E8F0',
            }}
            formatter={(val, name) => [
              name === 'frequencyPct' ? `${Number(val).toFixed(2)}%` : `${Number(val).toFixed(2)}% (Normal Fit)`,
              name === 'frequencyPct' ? 'Simulated Frequency' : 'Theoretical PDF',
            ]}
            labelFormatter={(_label, payload) =>
              payload?.[0]?.payload?.rangeText ? `Bin: ${payload[0].payload.rangeText}` : ''
            }
          />
          {specLimits.enabled && (
            <ReferenceLine
              x={formatDimension(specLimits.lowerSpecLimit, unit)}
              stroke="#E5A63B"
              strokeDasharray="4 4"
            />
          )}
          <Bar dataKey="frequencyPct" radius={[2, 2, 0, 0]}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.withinSpec ? '#00B8A9' : '#E05252'} fillOpacity={0.85} />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="normalPdfPct"
            stroke="#93C5FD"
            strokeWidth={2}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ComponentContributionChart({
  contributions,
}: {
  contributions: ComponentContribution[];
}) {
  if (!contributions.length) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-[#303B47] rounded">
        Assign at least one dimension to the tolerance chain to view contribution percentages.
      </div>
    );
  }

  const data = contributions.map((c) => {
    const shortLabel = c.label.includes('—') ? c.label.split('—')[1].trim() : c.label;
    return {
      name: shortLabel.length > 21 ? `${shortLabel.slice(0, 19)}…` : shortLabel,
      fullName: c.label,
      rssShare: Number(c.rssVarianceSharePct.toFixed(1)),
      wcShare: Number(c.worstCaseSharePct.toFixed(1)),
    };
  });

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 20, left: 6, bottom: 8 }}>
          <CartesianGrid stroke="#222B35" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 100]}
            stroke="#64748B"
            tick={{ fill: '#94A3B8', fontSize: 11 }}
            tickFormatter={(v) => `${v}%`}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={145}
            stroke="#64748B"
            tick={{ fill: '#CBD5E1', fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#1B222A',
              borderColor: '#303B47',
              borderRadius: '6px',
              fontSize: '12px',
              color: '#E2E8F0',
            }}
            formatter={(val, name) => [
              `${Number(val).toFixed(1)}%`,
              name === 'rssShare' ? 'RSS Variance Share' : 'Worst-Case Band Share',
            ]}
          />
          <Bar dataKey="rssShare" fill="#00B8A9" radius={[0, 2, 2, 0]} barSize={12} />
          <Bar dataKey="wcShare" fill="#3B82F6" radius={[0, 2, 2, 0]} barSize={12} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NominalVsVariationChart({
  dimensions,
  unit,
}: {
  dimensions: ToleranceDimension[];
  unit: LengthUnit;
}) {
  if (!dimensions.length) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-[#303B47] rounded">
        No dimensions defined yet.
      </div>
    );
  }

  const data = dimensions.slice(0, 8).map((d) => {
    const lim = computeDimensionLimits(d);
    return {
      name: d.featureName.length > 18 ? `${d.featureName.slice(0, 16)}…` : d.featureName,
      nominal: Number(d.nominal.toFixed(4)),
      totalBand: Number(lim.totalBand.toFixed(4)),
      midpointShift: Number((lim.midpoint - d.nominal).toFixed(4)),
    };
  });

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#222B35" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} />
          <YAxis stroke="#64748B" tick={{ fill: '#94A3B8', fontSize: 11 }} width={46} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#1B222A',
              borderColor: '#303B47',
              borderRadius: '6px',
              fontSize: '12px',
              color: '#E2E8F0',
            }}
            formatter={(val, name) => [
              `${Number(val).toFixed(3)} ${unit}`,
              name === 'totalBand' ? 'Tolerance Band Width' : 'Mean Shift',
            ]}
          />
          <Bar dataKey="totalBand" fill="#3B82F6" radius={[2, 2, 0, 0]} barSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
