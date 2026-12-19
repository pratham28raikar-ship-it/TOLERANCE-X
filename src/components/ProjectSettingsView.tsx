import React, { useState } from 'react';
import { CheckCircle2, Database, Server, Settings } from 'lucide-react';
import type { EngineeringProject, LengthUnit } from '../types/engineering';

interface ProjectSettingsViewProps {
  project: EngineeringProject;
  onUpdateProjectMeta: (patch: Partial<EngineeringProject>) => void;
  onChangeUnit: (unit: LengthUnit) => void;
  onSaveProject: () => void;
}

export function ProjectSettingsView({
  project,
  onUpdateProjectMeta,
  onChangeUnit,
  onSaveProject,
}: ProjectSettingsViewProps) {
  const [name, setName] = useState(project.name);
  const [assemblyCode, setAssemblyCode] = useState(project.assemblyCode);
  const [author, setAuthor] = useState(project.author);
  const [description, setDescription] = useState(project.description);
  const [sigmaLevel, setSigmaLevel] = useState(project.sigmaLevel);
  const [savedToast, setSavedToast] = useState(false);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProjectMeta({
      name: name.trim() || project.name,
      assemblyCode: assemblyCode.trim() || project.assemblyCode,
      author: author.trim() || project.author,
      description: description.trim(),
      sigmaLevel,
      monteCarloConfig: {
        ...project.monteCarloConfig,
        sigmaLevel,
      },
    });
    setTimeout(() => {
      onSaveProject();
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    }, 50);
  };

  return (
    <div className="p-6 space-y-6 max-w-[1200px] mx-auto">
      <div className="border-b border-[#303B47] pb-4">
        <h1 className="font-display text-2xl font-semibold text-slate-100">
          Project &amp; System Settings
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Configure project metadata, global engineering units, process sigma assumptions, and inspect local backend architecture.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleApply}
          className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Settings className="w-4 h-4 text-cyan-400" />
            <h2>Project Configuration</h2>
          </div>

          {savedToast && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Project settings saved to SQLite repository.</span>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="set-name" className="block text-xs font-medium text-slate-300">
              Project Name
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="set-code" className="block text-xs font-medium text-slate-300">
                Assembly Code
              </label>
              <input
                id="set-code"
                type="text"
                value={assemblyCode}
                onChange={(e) => setAssemblyCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded bg-[#111418] border border-[#303B47] text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-author" className="block text-xs font-medium text-slate-300">
                Lead Engineer / Lab
              </label>
              <input
                id="set-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="set-unit" className="block text-xs font-medium text-slate-300">
                Convert All Dimensions To Unit
              </label>
              <select
                id="set-unit"
                value={project.unit}
                onChange={(e) => onChangeUnit(e.target.value as LengthUnit)}
                className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100"
              >
                <option value="mm">Millimetres (mm)</option>
                <option value="cm">Centimetres (cm)</option>
                <option value="in">Inches (in)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="set-sigma" className="block text-xs font-medium text-slate-300">
                Process Sigma Level
              </label>
              <select
                id="set-sigma"
                value={sigmaLevel}
                onChange={(e) => setSigmaLevel(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100"
              >
                <option value={3}>±3σ</option>
                <option value={4}>±4σ</option>
                <option value={6}>±6σ</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="set-desc" className="block text-xs font-medium text-slate-300">
              Engineering Scope
            </label>
            <textarea
              id="set-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded bg-[#111418] border border-[#303B47] text-slate-100"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 text-xs font-semibold rounded bg-[#00B8A9] text-[#071A19] hover:bg-[#00A697] transition-colors"
          >
            Save Configuration
          </button>
        </form>

        {/* Backend & Windows 11 Architecture Info */}
        <div className="space-y-6">
          <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Database className="w-4 h-4 text-cyan-400" />
              <h2>Active Computational &amp; Persistence Stack</h2>
            </div>
            <div className="space-y-2 text-slate-300">
              <div className="flex justify-between py-1.5 border-b border-[#222B35]">
                <span className="text-slate-400">Database Engine</span>
                <span className="font-mono-tabular">SQLite (tolerance_x.db)</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#222B35]">
                <span className="text-slate-400">Stack-Up &amp; Monte Carlo API</span>
                <span className="font-mono-tabular text-emerald-400">Active (/api/analysis/*)</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#222B35]">
                <span className="text-slate-400">STL &amp; OBJ Mesh Parsers</span>
                <span className="font-mono-tabular text-emerald-400">Native Binary &amp; ASCII</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">STEP (.step / .stp)</span>
                <span className="font-mono-tabular text-amber-300">ISO-10303-21 Part 21 Metadata</span>
              </div>
            </div>
          </div>

          <div className="bg-[#1B222A] border border-[#303B47] rounded-lg p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Server className="w-4 h-4 text-amber-400" />
              <h2>Optional Windows 11 Open CASCADE B-Rep Worker</h2>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Full NURBS B-Rep surface tessellation for complex STEP assemblies requires Open CASCADE (<code className="text-slate-200">cadquery-ocp</code>) running locally. A FastAPI worker template is included in <code className="text-slate-200">python_backend/main.py</code>.
            </p>
            <pre className="p-3 rounded bg-[#111418] border border-[#303B47] font-mono-tabular text-[11px] text-cyan-300 overflow-x-auto">
{`pip install -r python_backend/requirements.txt
pip install cadquery-ocp
uvicorn python_backend.main:app --host 127.0.0.1 --port 8000`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
