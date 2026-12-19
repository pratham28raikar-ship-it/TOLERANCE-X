import React, { useState } from 'react';
import { FolderPlus, Layers, Trash2 } from 'lucide-react';
import type { EngineeringProject, LengthUnit } from '../types/engineering';
import { SAMPLE_PROJECTS } from '../data/sampleProjects';

interface NewProjectViewProps {
  savedProjects: EngineeringProject[];
  activeProjectId: string;
  onCreateProject: (project: EngineeringProject) => void;
  onLoadProject: (project: EngineeringProject) => void;
  onDeleteProject: (id: string) => void;
}

export function NewProjectView({
  savedProjects,
  activeProjectId,
  onCreateProject,
  onLoadProject,
  onDeleteProject,
}: NewProjectViewProps) {
  const [name, setName] = useState('');
  const [assemblyCode, setAssemblyCode] = useState('TX-ASM-2001');
  const [author, setAuthor] = useState('Mechanical Engineering');
  const [unit, setUnit] = useState<LengthUnit>('mm');
  const [sigmaLevel, setSigmaLevel] = useState(3);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    setError(null);
    const id = `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newProj: EngineeringProject = {
      id,
      name: name.trim(),
      description:
        description.trim() ||
        'Custom tolerance stack-up engineering project. Import CAD geometry or define dimensions manually.',
      isSample: false,
      assemblyCode: assemblyCode.trim() || 'TX-CUSTOM',
      author: author.trim() || 'Engineering User',
      unit,
      sigmaLevel,
      updatedAt: new Date().toISOString(),
      components: [
        {
          id: `${id}-comp-1`,
          name: 'Primary Reference Housing',
          partNumber: 'PRT-001',
          material: '6061-T6 Aluminum',
          role: 'housing',
          visible: true,
          color: '#475569',
          metalness: 0.72,
          roughness: 0.35,
          shapeType: 'bored_plate',
          dimensions: { width: 50, height: 40, depth: 20, innerRadius: 10 },
          position: { x: 0, y: 0, z: 0 },
          explodeVector: { x: 0, y: 0, z: -15 },
        },
      ],
      dimensions: [],
      specLimits: {
        enabled: true,
        lowerSpecLimit: 0.0,
        upperSpecLimit: 0.5,
        targetDescription: 'Target Functional Clearance Window',
      },
      monteCarloConfig: {
        iterations: 10000,
        sigmaLevel,
        seed: 42019,
        useRandomSeed: false,
        overrideDistribution: 'per_dimension',
      },
    };
    onCreateProject(newProj);
    setName('');
    setDescription('');
  };

  const handleCloneSample = (sample: EngineeringProject) => {
    const id = `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onCreateProject({
      ...JSON.parse(JSON.stringify(sample)),
      id,
      name: `${sample.name.replace('[Sample] ', '')} (Working Copy)`,
      isSample: false,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-[1280px] mx-auto">
      <div className="border-b border-[#303B47] pb-4">
        <h1 className="font-display text-2xl font-semibold text-slate-100">
          Project Management &amp; New Study
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Create a blank tolerance stack-up project, load a verified engineering sample, or open a saved project from SQLite storage.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Blank Project Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <FolderPlus className="w-4 h-4 text-cyan-400" />
            <h2>Create Blank Engineering Project</h2>
          </div>

          {error && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-3 py-2">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="new-proj-name" className="block text-xs font-medium text-slate-300">
              Project Name
            </label>
            <input
              id="new-proj-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Hydraulic Valve Spool Axial Stack"
              className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="new-proj-code" className="block text-xs font-medium text-slate-300">
                Assembly Code
              </label>
              <input
                id="new-proj-code"
                type="text"
                value={assemblyCode}
                onChange={(e) => setAssemblyCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-proj-author" className="block text-xs font-medium text-slate-300">
                Engineer / Lab
              </label>
              <input
                id="new-proj-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="new-proj-unit" className="block text-xs font-medium text-slate-300">
                Dimensional Units
              </label>
              <select
                id="new-proj-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as LengthUnit)}
                className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                <option value="mm">Millimetres (mm)</option>
                <option value="cm">Centimetres (cm)</option>
                <option value="in">Inches (in)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-proj-sigma" className="block text-xs font-medium text-slate-300">
                Process Capability Convention
              </label>
              <select
                id="new-proj-sigma"
                value={sigmaLevel}
                onChange={(e) => setSigmaLevel(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                <option value={3}>±3σ (Standard Industrial)</option>
                <option value={4}>±4σ (High Precision)</option>
                <option value={6}>±6σ (Six Sigma)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-proj-desc" className="block text-xs font-medium text-slate-300">
              Engineering Scope &amp; Objectives
            </label>
            <textarea
              id="new-proj-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the functional gap, fit requirements, and assembly datums..."
              className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-xs font-semibold rounded bg-[#00B8A9] text-[#071A19] hover:bg-[#00A697] transition-colors"
          >
            Create &amp; Open Project
          </button>
        </form>

        {/* Sample Engineering Templates */}
        <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Layers className="w-4 h-4 text-cyan-400" />
            <h2>Verified Sample Engineering Assemblies</h2>
          </div>
          <p className="text-xs text-slate-400">
            Clearly labelled reference assemblies with pre-configured ISO/ASME tolerances for validation and training.
          </p>

          <div className="space-y-3">
            {SAMPLE_PROJECTS.map((sample) => (
              <div
                key={sample.id}
                className="p-3.5 rounded border border-[#303B47] bg-[#151A20] flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">{sample.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {sample.assemblyCode} · {sample.components.length} components ·{' '}
                      {sample.dimensions.length} dimensions ({sample.unit})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadProject(sample)}
                      className="px-3 py-1.5 text-xs font-medium rounded border border-[#303B47] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap"
                    >
                      Open Sample
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCloneSample(sample)}
                      className="px-3 py-1.5 text-xs font-medium rounded bg-[#1D2533] text-cyan-300 hover:bg-[#253042] transition-colors whitespace-nowrap"
                    >
                      Clone
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-400">{sample.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Saved SQLite Projects Table */}
      <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-100 mb-3">
          Saved Projects in Local SQLite Repository ({savedProjects.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#303B47] text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Project Name</th>
                <th className="py-2.5 pr-4 font-medium">Code</th>
                <th className="py-2.5 pr-4 font-medium">Origin</th>
                <th className="py-2.5 pr-4 font-medium text-right">Components</th>
                <th className="py-2.5 pr-4 font-medium text-right">Dimensions</th>
                <th className="py-2.5 pr-4 font-medium">Units</th>
                <th className="py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222B35]">
              {savedProjects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <tr key={proj.id} className="hover:bg-[#1B222A]">
                    <td className="py-2.5 pr-4 font-medium text-slate-200">{proj.name}</td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-slate-400">
                      {proj.assemblyCode}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-400">
                      {proj.isSample ? 'Sample Data' : 'User Project'}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular text-slate-300">
                      {proj.components.length}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular text-slate-300">
                      {proj.dimensions.length}
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-slate-300">{proj.unit}</td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadProject(proj)}
                          disabled={isActive}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                            isActive
                              ? 'text-cyan-400 bg-cyan-500/10 cursor-default'
                              : 'text-slate-200 bg-[#1B2230] hover:bg-[#242D3E]'
                          }`}
                        >
                          {isActive ? 'Active' : 'Load'}
                        </button>
                        {!proj.isSample && (
                          <button
                            type="button"
                            onClick={() => onDeleteProject(proj.id)}
                            aria-label={`Delete project ${proj.name}`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
