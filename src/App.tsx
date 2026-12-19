import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Box,
  Calculator,
  CheckCircle2,
  FilePlus2,
  FileText,
  FileUp,
  LayoutDashboard,
  Menu,
  Redo2,
  Ruler,
  Save,
  Settings,
  Sliders,
  Undo2,
  X,
} from 'lucide-react';
import type {
  CadComponent,
  CadImportSummary,
  EngineeringProject,
  LengthUnit,
  MonteCarloConfig,
  MonteCarloResult,
  NavSection,
  ToleranceDimension,
} from './types/engineering';
import { SAMPLE_PROJECTS } from './data/sampleProjects';
import { calculateClearanceFit, calculateStackUp } from './engine/toleranceMath';
import { runMonteCarloSimulation } from './engine/monteCarlo';
import { convertLength } from './engine/units';
import { createHistory, pushHistory, redoHistory, undoHistory } from './engine/undoRedo';
import {
  deleteProjectFromServer,
  fetchProjects,
  type ImportedMeshPayload,
  runMonteCarloOnServer,
  saveProjectToServer,
} from './services/api';
import type { CadViewportHandle } from './components/CadViewport3D';
import { DashboardView } from './components/DashboardView';
import { NewProjectView } from './components/NewProjectView';
import { CadImportView } from './components/CadImportView';
import { AssemblyWorkspaceView } from './components/AssemblyWorkspaceView';
import { ToleranceAnalysisView } from './components/ToleranceAnalysisView';
import { StackUpCalculatorView } from './components/StackUpCalculatorView';
import { MonteCarloView } from './components/MonteCarloView';
import { ResultsReportsView } from './components/ResultsReportsView';
import { ProjectSettingsView } from './components/ProjectSettingsView';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new_project', label: 'New Project', icon: FilePlus2 },
  { id: 'cad_import', label: 'CAD Import', icon: FileUp },
  { id: 'workspace', label: 'Assembly Workspace', icon: Box },
  { id: 'tolerance_analysis', label: 'Tolerance Analysis', icon: Ruler },
  { id: 'stackup_calculator', label: 'Stack-Up Calculator', icon: Calculator },
  { id: 'monte_carlo', label: 'Monte Carlo Simulation', icon: Activity },
  { id: 'results_reports', label: 'Results & Reports', icon: FileText },
  { id: 'settings', label: 'Project Settings', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'workspace' : 'workspace';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [savedProjects, setSavedProjects] = useState<EngineeringProject[]>(SAMPLE_PROJECTS);
  const [history, setHistory] = useState(() => createHistory<EngineeringProject>(SAMPLE_PROJECTS[0]));
  const project = history.present;

  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(
    SAMPLE_PROJECTS[0].components[0]?.id ?? null,
  );
  const [isSimulating, setIsSimulating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [mcResult, setMcResult] = useState<MonteCarloResult>(() =>
    runMonteCarloSimulation(
      SAMPLE_PROJECTS[0].dimensions,
      SAMPLE_PROJECTS[0].specLimits,
      SAMPLE_PROJECTS[0].monteCarloConfig,
      SAMPLE_PROJECTS[0].unit,
    ),
  );

  const viewportRef = useRef<CadViewportHandle | null>(null);

  // Load projects from SQLite backend on mount
  useEffect(() => {
    let mounted = true;
    fetchProjects()
      .then((projects) => {
        if (!mounted || projects.length === 0) return;
        setSavedProjects(projects);
        const initial = projects[0];
        setHistory(createHistory(initial));
        setSelectedComponentId(initial.components[0]?.id ?? null);
        if (initial.lastMonteCarloResult) {
          setMcResult(initial.lastMonteCarloResult);
        } else {
          setMcResult(
            runMonteCarloSimulation(
              initial.dimensions,
              initial.specLimits,
              initial.monteCarloConfig,
              initial.unit,
            ),
          );
        }
      })
      .catch(() => {
        // Fallback to built-in samples if server is unreachable
      });
    return () => {
      mounted = false;
    };
  }, []);

  const stackUp = useMemo(
    () => calculateStackUp(project.dimensions, project.sigmaLevel, project.unit),
    [project.dimensions, project.sigmaLevel, project.unit],
  );

  const clearanceFit = useMemo(
    () => calculateClearanceFit(project.dimensions, project.unit),
    [project.dimensions, project.unit],
  );

  // Keep Monte Carlo responsive when dimensions or spec limits change
  useEffect(() => {
    const quick = runMonteCarloSimulation(
      project.dimensions,
      project.specLimits,
      project.monteCarloConfig,
      project.unit,
    );
    setMcResult(quick);
  }, [project.dimensions, project.specLimits, project.monteCarloConfig, project.unit]);

  const commitProjectChange = useCallback((updater: (prev: EngineeringProject) => EngineeringProject) => {
    setHistory((prevHist) => {
      const nextProj = updater(prevHist.present);
      return pushHistory(prevHist, {
        ...nextProj,
        updatedAt: new Date().toISOString(),
      });
    });
  }, []);

  const handleSaveProject = async () => {
    setIsSaving(true);
    setSaveNotice(null);
    const toSave: EngineeringProject = {
      ...project,
      lastMonteCarloResult: mcResult,
      updatedAt: new Date().toISOString(),
    };
    try {
      const saved = await saveProjectToServer(toSave);
      setSavedProjects((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
      });
      setSaveNotice('Saved');
      setTimeout(() => setSaveNotice(null), 2500);
    } catch {
      setSaveNotice('Save failed');
      setTimeout(() => setSaveNotice(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadProject = (proj: EngineeringProject) => {
    setHistory(createHistory(proj));
    setSelectedComponentId(proj.components[0]?.id ?? null);
    setMcResult(
      proj.lastMonteCarloResult ??
        runMonteCarloSimulation(proj.dimensions, proj.specLimits, proj.monteCarloConfig, proj.unit),
    );
    setActiveNav('workspace');
  };

  const handleCreateProject = async (newProj: EngineeringProject) => {
    setHistory(createHistory(newProj));
    setSelectedComponentId(newProj.components[0]?.id ?? null);
    setSavedProjects((prev) => [newProj, ...prev]);
    try {
      await saveProjectToServer(newProj);
    } catch {
      // keep local state if offline
    }
    setActiveNav('workspace');
  };

  const handleDeleteProject = async (id: string) => {
    setSavedProjects((prev) => prev.filter((p) => p.id !== id));
    try {
      await deleteProjectFromServer(id);
    } catch {
      // ignore if not persisted yet
    }
  };

  const handleRunMonteCarlo = async () => {
    setIsSimulating(true);
    try {
      const res = await runMonteCarloOnServer(
        project.dimensions,
        project.specLimits,
        project.monteCarloConfig,
        project.unit,
      );
      setMcResult(res);
    } catch {
      const localRes = runMonteCarloSimulation(
        project.dimensions,
        project.specLimits,
        project.monteCarloConfig,
        project.unit,
      );
      setMcResult(localRes);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleChangeUnit = (newUnit: LengthUnit) => {
    if (newUnit === project.unit) return;
    const oldUnit = project.unit;
    commitProjectChange((prev) => ({
      ...prev,
      unit: newUnit,
      dimensions: prev.dimensions.map((d) => ({
        ...d,
        nominal: Number(convertLength(d.nominal, oldUnit, newUnit).toFixed(5)),
        upperTol: Number(convertLength(d.upperTol, oldUnit, newUnit).toFixed(5)),
        lowerTol: Number(convertLength(d.lowerTol, oldUnit, newUnit).toFixed(5)),
      })),
      specLimits: {
        ...prev.specLimits,
        lowerSpecLimit: Number(
          convertLength(prev.specLimits.lowerSpecLimit, oldUnit, newUnit).toFixed(5),
        ),
        upperSpecLimit: Number(
          convertLength(prev.specLimits.upperSpecLimit, oldUnit, newUnit).toFixed(5),
        ),
      },
    }));
  };

  const handleApplyImportedCad = (payload: {
    summary: CadImportSummary;
    components: CadComponent[];
    meshes: Array<{
      componentId: string;
      name: string;
      positions: number[];
      normals?: number[];
    }>;
  }) => {
    commitProjectChange((prev) => ({
      ...prev,
      importedCadSummary: payload.summary,
      components: payload.components,
      importedMeshes: payload.meshes,
    }));
    setSelectedComponentId(payload.components[0]?.id ?? null);
  };

  // Determine overall static analysis status label
  const analysisStatus = useMemo(() => {
    if (project.dimensions.filter((d) => d.inChain).length === 0) {
      return { label: 'Awaiting Dimensions', tone: 'text-slate-400' };
    }
    if (clearanceFit.available && clearanceFit.classification === 'Interference Fit') {
      return { label: 'Interference Detected', tone: 'text-amber-400' };
    }
    if (
      project.specLimits.enabled &&
      (stackUp.worstCaseMin < project.specLimits.lowerSpecLimit ||
        stackUp.worstCaseMax > project.specLimits.upperSpecLimit)
    ) {
      return { label: 'Review Yield / Spec', tone: 'text-amber-400' };
    }
    return { label: 'Analysis Validated', tone: 'text-emerald-400' };
  }, [project.dimensions, project.specLimits, stackUp, clearanceFit]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111418] text-slate-200 overflow-hidden">
      {/* Top Engineering Navigation Bar */}
      <header className="h-13 shrink-0 bg-[#151A20] border-b border-[#303B47] px-4 flex items-center justify-between gap-4 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation sidebar"
            className="lg:hidden p-1.5 rounded text-slate-300 hover:bg-[#222B35]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('dashboard')}
            className="font-display text-base font-bold tracking-wider text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Sliders className="w-4 h-4 text-cyan-400" />
            <span>TOLERANCE X</span>
          </button>

          <span className="hidden sm:inline text-slate-600" aria-hidden="true">
            /
          </span>

          <label htmlFor="active-project-select" className="sr-only">
            Active Project
          </label>
          <select
            id="active-project-select"
            value={project.id}
            onChange={(e) => {
              const found = savedProjects.find((p) => p.id === e.target.value);
              if (found) handleLoadProject(found);
            }}
            className="hidden sm:block max-w-[300px] truncate bg-[#111418] border border-[#303B47] rounded px-2.5 py-1 text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            {savedProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Undo / Redo */}
          <div className="hidden md:flex items-center gap-1 pr-2 border-r border-[#303B47]">
            <button
              type="button"
              onClick={() => setHistory((h) => undoHistory(h))}
              disabled={history.past.length === 0}
              aria-label="Undo last edit"
              title="Undo"
              className="p-1.5 rounded text-slate-300 hover:bg-[#222B35] disabled:opacity-35 transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setHistory((h) => redoHistory(h))}
              disabled={history.future.length === 0}
              aria-label="Redo last edit"
              title="Redo"
              className="p-1.5 rounded text-slate-300 hover:bg-[#222B35] disabled:opacity-35 transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Static Analysis Status Indicator */}
          <div
            className={`hidden md:flex items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap ${analysisStatus.tone}`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{analysisStatus.label}</span>
          </div>

          <button
            type="button"
            onClick={handleSaveProject}
            disabled={isSaving}
            className="px-3 py-1.5 rounded bg-[#00B8A9] hover:bg-[#00A697] text-[#071A19] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saveNotice ? saveNotice : isSaving ? 'Saving…' : 'Save Project'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('settings')}
            aria-label="Project Settings"
            className="p-1.5 rounded border border-[#303B47] text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area: Left Sidebar + Viewport */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Navigation Sidebar */}
        <nav
          aria-label="Primary Engineering Navigation"
          className={`${
            mobileMenuOpen ? 'fixed inset-y-13 left-0 z-40 block' : 'hidden'
          } lg:block w-60 shrink-0 bg-[#151A20] border-r border-[#303B47] flex flex-col justify-between overflow-y-auto`}
        >
          <div className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[6px] text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#123B3A] text-[#00B8A9] border-l-[3px] border-l-[#00B8A9]'
                      : 'text-[#9AA7B4] hover:bg-[#222B35] hover:text-[#E8EDF2] border-l-[3px] border-l-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Quick Live Telemetry Summary in Sidebar Footer */}
          <div className="p-3 m-3 rounded bg-[#111418] border border-[#303B47] space-y-2 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-300">
              <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
              <span>Active Chain Readout</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Worst-Case</span>
              <span className="font-mono-tabular text-slate-200">
                ±{stackUp.worstCaseVariation.toFixed(3)} {project.unit}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>RSS ({project.sigmaLevel}σ)</span>
              <span className="font-mono-tabular text-cyan-300">
                ±{stackUp.rssVariation.toFixed(3)} {project.unit}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Est. Yield</span>
              <span className="font-mono-tabular text-emerald-400">
                {mcResult.estimatedYieldPct.toFixed(1)}%
              </span>
            </div>
          </div>
        </nav>

        {/* Scrollable Active Workspace */}
        <main className="flex-1 min-w-0 overflow-y-auto bg-[#111418]">
          {activeNav === 'dashboard' && (
            <DashboardView
              project={project}
              stackUp={stackUp}
              clearanceFit={clearanceFit}
              monteCarlo={mcResult}
              onNavigate={setActiveNav}
              onRunMonteCarlo={handleRunMonteCarlo}
            />
          )}

          {activeNav === 'new_project' && (
            <NewProjectView
              savedProjects={savedProjects}
              activeProjectId={project.id}
              onCreateProject={handleCreateProject}
              onLoadProject={handleLoadProject}
              onDeleteProject={handleDeleteProject}
            />
          )}

          {activeNav === 'cad_import' && (
            <CadImportView
              project={project}
              onApplyImportedCad={handleApplyImportedCad}
              onNavigate={setActiveNav}
            />
          )}

          {activeNav === 'workspace' && (
            <AssemblyWorkspaceView
              project={project}
              stackUp={stackUp}
              clearanceFit={clearanceFit}
              selectedComponentId={selectedComponentId}
              onSelectComponent={setSelectedComponentId}
              onToggleComponentVisibility={(compId) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  components: prev.components.map((c) =>
                    c.id === compId ? { ...c, visible: !c.visible } : c,
                  ),
                }))
              }
              onNavigate={setActiveNav}
              viewportRef={viewportRef}
            />
          )}

          {activeNav === 'tolerance_analysis' && (
            <ToleranceAnalysisView
              project={project}
              onAddDimension={(dim: ToleranceDimension) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  dimensions: [...prev.dimensions, dim],
                }))
              }
              onUpdateDimension={(dim: ToleranceDimension) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  dimensions: prev.dimensions.map((d) => (d.id === dim.id ? dim : d)),
                }))
              }
              onDeleteDimension={(id: string) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  dimensions: prev.dimensions.filter((d) => d.id !== id),
                }))
              }
              onChangeUnit={handleChangeUnit}
            />
          )}

          {activeNav === 'stackup_calculator' && (
            <StackUpCalculatorView
              project={project}
              stackUp={stackUp}
              clearanceFit={clearanceFit}
              onUpdateDimension={(dim: ToleranceDimension) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  dimensions: prev.dimensions.map((d) => (d.id === dim.id ? dim : d)),
                }))
              }
              onUpdateSpecLimits={(lower, upper, enabled) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  specLimits: {
                    ...prev.specLimits,
                    lowerSpecLimit: lower,
                    upperSpecLimit: upper,
                    enabled,
                  },
                }))
              }
            />
          )}

          {activeNav === 'monte_carlo' && (
            <MonteCarloView
              project={project}
              monteCarlo={mcResult}
              isRunning={isSimulating}
              onUpdateConfig={(config: MonteCarloConfig) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  monteCarloConfig: config,
                }))
              }
              onUpdateSpecLimits={(lower, upper, enabled) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  specLimits: {
                    ...prev.specLimits,
                    lowerSpecLimit: lower,
                    upperSpecLimit: upper,
                    enabled,
                  },
                }))
              }
              onRunSimulation={handleRunMonteCarlo}
            />
          )}

          {activeNav === 'results_reports' && (
            <ResultsReportsView
              project={project}
              stackUp={stackUp}
              clearanceFit={clearanceFit}
              monteCarlo={mcResult}
              captureViewportSnapshot={() => viewportRef.current?.captureSnapshot() ?? null}
            />
          )}

          {activeNav === 'settings' && (
            <ProjectSettingsView
              project={project}
              onUpdateProjectMeta={(patch) =>
                commitProjectChange((prev) => ({
                  ...prev,
                  ...patch,
                }))
              }
              onChangeUnit={handleChangeUnit}
              onSaveProject={handleSaveProject}
            />
          )}
        </main>
      </div>
    </div>
  );
}
