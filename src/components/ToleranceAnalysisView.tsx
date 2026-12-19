import React, { useState } from 'react';
import { Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import type {
  DistributionType,
  EngineeringProject,
  LengthUnit,
  ToleranceDimension,
  ToleranceType,
} from '../types/engineering';
import {
  computeDimensionLimits,
  normalizeToleranceValues,
  validateToleranceDimension,
} from '../engine/toleranceMath';
import { formatDimension, formatSignedTolerance } from '../engine/units';

interface ToleranceAnalysisViewProps {
  project: EngineeringProject;
  onAddDimension: (dim: ToleranceDimension) => void;
  onUpdateDimension: (dim: ToleranceDimension) => void;
  onDeleteDimension: (id: string) => void;
  onChangeUnit: (newUnit: LengthUnit) => void;
}

export function ToleranceAnalysisView({
  project,
  onAddDimension,
  onUpdateDimension,
  onDeleteDimension,
  onChangeUnit,
}: ToleranceAnalysisViewProps) {
  const unit = project.unit;
  const defaultComp = project.components[0];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [componentId, setComponentId] = useState(defaultComp?.id ?? '');
  const [featureName, setFeatureName] = useState('');
  const [nominal, setNominal] = useState('25.000');
  const [toleranceType, setToleranceType] = useState<ToleranceType>('bilateral');
  const [upperTol, setUpperTol] = useState('0.050');
  const [lowerTol, setLowerTol] = useState('-0.050');
  const [direction, setDirection] = useState<1 | -1>(1);
  const [sensitivity, setSensitivity] = useState('1.0');
  const [distribution, setDistribution] = useState<DistributionType>('normal');
  const [fitRole, setFitRole] = useState<'none' | 'hole' | 'shaft'>('none');
  const [inChain, setInChain] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  const resetForm = () => {
    setEditingId(null);
    setComponentId(project.components[0]?.id ?? '');
    setFeatureName('');
    setNominal('25.000');
    setToleranceType('bilateral');
    setUpperTol('0.050');
    setLowerTol('-0.050');
    setDirection(1);
    setSensitivity('1.0');
    setDistribution('normal');
    setFitRole('none');
    setInChain(true);
    setErrors([]);
  };

  const handleEditStart = (dim: ToleranceDimension) => {
    setEditingId(dim.id);
    setComponentId(dim.componentId);
    setFeatureName(dim.featureName);
    setNominal(String(dim.nominal));
    setToleranceType(dim.toleranceType);
    setUpperTol(String(dim.upperTol));
    setLowerTol(String(dim.lowerTol));
    setDirection(dim.direction);
    setSensitivity(String(dim.sensitivity));
    setDistribution(dim.distribution);
    setFitRole(dim.fitRole ?? 'none');
    setInChain(dim.inChain);
    setErrors([]);
  };

  const handleTypeChange = (nextType: ToleranceType) => {
    setToleranceType(nextType);
    if (nextType === 'unilateral_plus') {
      setLowerTol('0');
    } else if (nextType === 'unilateral_minus') {
      setUpperTol('0');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const comp = project.components.find((c) => c.id === componentId) ?? project.components[0];
    const compName = comp?.name ?? 'Assembly Component';

    const nomNum = parseFloat(nominal);
    const rawUp = parseFloat(upperTol);
    const rawLow = parseFloat(lowerTol);
    const sensNum = parseFloat(sensitivity);

    const normalized = normalizeToleranceValues(toleranceType, rawUp, rawLow);

    const validation = validateToleranceDimension({
      componentName: compName,
      featureName,
      nominal: nomNum,
      upperTol: normalized.upperTol,
      lowerTol: normalized.lowerTol,
      sensitivity: sensNum,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const payload: ToleranceDimension = {
      id: editingId ?? `dim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      componentId: comp?.id ?? 'custom-comp',
      componentName: compName,
      featureName: featureName.trim(),
      nominal: nomNum,
      upperTol: normalized.upperTol,
      lowerTol: normalized.lowerTol,
      toleranceType,
      distribution,
      direction,
      sensitivity: sensNum,
      axis: fitRole !== 'none' ? 'Radial' : 'X',
      inChain,
      fitRole,
    };

    if (editingId) {
      onUpdateDimension(payload);
    } else {
      onAddDimension(payload);
    }
    resetForm();
  };

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      <div className="border-b border-[#303B47] pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Dimension &amp; Tolerance Management
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Define nominal dimensions, bilateral/unilateral tolerances, signed chain directions, and Hole/Shaft fit pairings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="unit-select-ta" className="text-xs text-slate-400">
            Active Unit:
          </label>
          <select
            id="unit-select-ta"
            value={unit}
            onChange={(e) => onChangeUnit(e.target.value as LengthUnit)}
            className="px-3 py-1.5 text-xs font-mono-tabular rounded bg-[#1B222A] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
          >
            <option value="mm">mm (Millimetres)</option>
            <option value="cm">cm (Centimetres)</option>
            <option value="in">in (Inches)</option>
          </select>
        </div>
      </div>

      {/* Add / Edit Dimension Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            {editingId ? 'Edit Dimensional Tolerance' : 'Add Dimensional Tolerance'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        {errors.length > 0 && (
          <div className="bg-rose-500/10 border border-rose-500/30 rounded p-3 text-xs text-rose-200 space-y-1">
            {errors.map((err, i) => (
              <div key={i}>• {err}</div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1">
            <label htmlFor="dim-comp" className="block text-xs font-medium text-slate-300">
              Component
            </label>
            <select
              id="dim-comp"
              value={componentId}
              onChange={(e) => setComponentId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              {project.components.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-feature" className="block text-xs font-medium text-slate-300">
              Feature Name
            </label>
            <input
              id="dim-feature"
              type="text"
              value={featureName}
              onChange={(e) => setFeatureName(e.target.value)}
              placeholder="e.g., Shoulder Length"
              className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-nominal" className="block text-xs font-medium text-slate-300">
              Nominal ({unit})
            </label>
            <input
              id="dim-nominal"
              type="number"
              step="any"
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-tol-type" className="block text-xs font-medium text-slate-300">
              Tolerance Type
            </label>
            <select
              id="dim-tol-type"
              value={toleranceType}
              onChange={(e) => handleTypeChange(e.target.value as ToleranceType)}
              className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value="bilateral">Bilateral (± / asymmetric)</option>
              <option value="unilateral_plus">Unilateral (+tol / 0)</option>
              <option value="unilateral_minus">Unilateral (0 / -tol)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
          <div className="space-y-1">
            <label htmlFor="dim-upper" className="block text-xs font-medium text-slate-300">
              Upper Tol ({unit})
            </label>
            <input
              id="dim-upper"
              type="number"
              step="any"
              disabled={toleranceType === 'unilateral_minus'}
              value={toleranceType === 'unilateral_minus' ? '0' : upperTol}
              onChange={(e) => setUpperTol(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100 disabled:opacity-50 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-lower" className="block text-xs font-medium text-slate-300">
              Lower Tol ({unit})
            </label>
            <input
              id="dim-lower"
              type="number"
              step="any"
              disabled={toleranceType === 'unilateral_plus'}
              value={toleranceType === 'unilateral_plus' ? '0' : lowerTol}
              onChange={(e) => setLowerTol(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100 disabled:opacity-50 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-dir" className="block text-xs font-medium text-slate-300">
              Chain Direction
            </label>
            <select
              id="dim-dir"
              value={direction}
              onChange={(e) => setDirection(Number(e.target.value) as 1 | -1)}
              className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value={1}>+1 (Positive / Opening)</option>
              <option value={-1}>-1 (Negative / Closing)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-dist" className="block text-xs font-medium text-slate-300">
              Distribution
            </label>
            <select
              id="dim-dist"
              value={distribution}
              onChange={(e) => setDistribution(e.target.value as DistributionType)}
              className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value="normal">Normal (Gaussian)</option>
              <option value="uniform">Uniform (Rectangular)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="dim-fit-role" className="block text-xs font-medium text-slate-300">
              Clearance Fit Role
            </label>
            <select
              id="dim-fit-role"
              value={fitRole}
              onChange={(e) => setFitRole(e.target.value as 'none' | 'hole' | 'shaft')}
              className="w-full px-3 py-2 text-xs rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value="none">None (Stack Only)</option>
              <option value="hole">Hole (Internal Bore)</option>
              <option value="shaft">Shaft (External OD)</option>
            </select>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={inChain}
                onChange={(e) => setInChain(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>In Chain</span>
            </label>

            <button
              type="submit"
              className="flex-1 py-2 px-3 rounded-[6px] bg-[#00B8A9] text-[#071A19] text-xs font-semibold hover:bg-[#00A697] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{editingId ? 'Save' : 'Add Dimension'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Engineering Tolerance Table */}
      <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Engineering Tolerance Schedule ({project.dimensions.length})
          </h2>
          <span className="text-xs text-slate-400 font-mono-tabular">All limits in {unit}</span>
        </div>

        {project.dimensions.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-[#303B47] rounded">
            No dimensional tolerances defined yet. Use the form above to add nominal dimensions and tolerance bounds.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#303B47] text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Component</th>
                  <th className="py-2.5 pr-4 font-medium">Feature</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Nominal Dimension</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Upper Tolerance</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Lower Tolerance</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Minimum Limit</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Maximum Limit</th>
                  <th className="py-2.5 pr-4 font-medium">Chain / Role</th>
                  <th className="py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222B35]">
                {project.dimensions.map((dim) => {
                  const lim = computeDimensionLimits(dim);
                  return (
                    <tr key={dim.id} className="hover:bg-[#171D28]">
                      <td className="py-2.5 pr-4 font-medium text-slate-200">{dim.componentName}</td>
                      <td className="py-2.5 pr-4 text-slate-300">{dim.featureName}</td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular text-slate-100">
                        {formatDimension(dim.nominal, unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular text-cyan-300">
                        {formatSignedTolerance(dim.upperTol, unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular text-amber-300">
                        {formatSignedTolerance(dim.lowerTol, unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular text-slate-300">
                        {formatDimension(lim.minLimit, unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono-tabular text-slate-300">
                        {formatDimension(lim.maxLimit, unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400">
                        <span className="font-mono-tabular">
                          {dim.inChain ? (dim.direction === 1 ? '+1 Chain' : '-1 Chain') : 'Excluded'}
                        </span>
                        {dim.fitRole && dim.fitRole !== 'none' ? ` · ${dim.fitRole}` : ''}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditStart(dim)}
                            aria-label={`Edit ${dim.featureName}`}
                            className="p-1.5 rounded text-slate-400 hover:text-cyan-300 hover:bg-[#222B3B] transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDimension(dim.id)}
                            aria-label={`Delete ${dim.featureName}`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
