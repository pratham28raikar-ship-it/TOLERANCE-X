import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createServer as createViteServer } from 'vite';
import { SAMPLE_PROJECTS } from './src/data/sampleProjects';
import { calculateClearanceFit, calculateStackUp } from './src/engine/toleranceMath';
import { runMonteCarloSimulation } from './src/engine/monteCarlo';
import { parseCadFile } from './src/engine/cadParser';
import type { EngineeringProject, MonteCarloConfig, SpecLimits, ToleranceDimension } from './src/types/engineering';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.resolve(__dirname, 'tolerance_x.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    is_sample INTEGER NOT NULL DEFAULT 0,
    assembly_code TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'mm',
    sigma_level REAL NOT NULL DEFAULT 3,
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cad_uploads (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    format TEXT NOT NULL,
    summary_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Seed verified sample projects if database is empty
const countRow = db.prepare('SELECT COUNT(*) as cnt FROM projects').get() as { cnt: number };
if (countRow.cnt === 0) {
  const insertStmt = db.prepare(`
    INSERT INTO projects (id, name, description, is_sample, assembly_code, unit, sigma_level, updated_at, data_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const sample of SAMPLE_PROJECTS) {
    const initialMc = runMonteCarloSimulation(
      sample.dimensions,
      sample.specLimits,
      sample.monteCarloConfig,
      sample.unit,
    );
    const enriched: EngineeringProject = {
      ...sample,
      lastMonteCarloResult: initialMc,
    };
    insertStmt.run(
      enriched.id,
      enriched.name,
      enriched.description,
      enriched.isSample ? 1 : 0,
      enriched.assemblyCode,
      enriched.unit,
      enriched.sigmaLevel,
      enriched.updatedAt,
      JSON.stringify(enriched),
    );
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  // Health & engine capabilities endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      engine: 'TOLERANCE X Computational Core',
      storage: 'SQLite (node:sqlite)',
      cadParsers: {
        stl: 'native-binary-ascii',
        obj: 'native-wavefront',
        step: 'iso-10303-21-part21-metadata',
        openCascadeBrepService: process.env.OPENCASCADE_URL || null,
      },
    });
  });

  // List all saved projects
  app.get('/api/projects', (_req, res) => {
    try {
      const rows = db
        .prepare('SELECT data_json FROM projects ORDER BY is_sample DESC, updated_at DESC')
        .all() as Array<{ data_json: string }>;
      const projects = rows.map((r) => JSON.parse(r.data_json) as EngineeringProject);
      res.json({ projects });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load projects' });
    }
  });

  // Get single project by ID
  app.get('/api/projects/:id', (req, res) => {
    try {
      const row = db.prepare('SELECT data_json FROM projects WHERE id = ?').get(req.params.id) as
        | { data_json: string }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      res.json({ project: JSON.parse(row.data_json) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load project' });
    }
  });

  // Create or update project
  app.post('/api/projects', (req, res) => {
    try {
      const project = req.body as EngineeringProject;
      if (!project || typeof project.id !== 'string' || typeof project.name !== 'string' || !project.name.trim()) {
        res.status(400).json({ error: 'Invalid project payload: id and name are required.' });
        return;
      }
      const updatedProject: EngineeringProject = {
        ...project,
        updatedAt: new Date().toISOString(),
      };
      const upsert = db.prepare(`
        INSERT INTO projects (id, name, description, is_sample, assembly_code, unit, sigma_level, updated_at, data_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          is_sample = excluded.is_sample,
          assembly_code = excluded.assembly_code,
          unit = excluded.unit,
          sigma_level = excluded.sigma_level,
          updated_at = excluded.updated_at,
          data_json = excluded.data_json
      `);
      upsert.run(
        updatedProject.id,
        updatedProject.name,
        updatedProject.description || '',
        updatedProject.isSample ? 1 : 0,
        updatedProject.assemblyCode || 'TX-CUSTOM',
        updatedProject.unit || 'mm',
        Number(updatedProject.sigmaLevel) || 3,
        updatedProject.updatedAt,
        JSON.stringify(updatedProject),
      );
      res.json({ project: updatedProject });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save project' });
    }
  });

  // Delete project
  app.delete('/api/projects/:id', (req, res) => {
    try {
      const result = db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
      if (result.changes === 0) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete project' });
    }
  });

  // Server-side Tolerance Stack-Up Calculation endpoint
  app.post('/api/analysis/stackup', (req, res) => {
    try {
      const { dimensions, sigmaLevel = 3, unit = 'mm' } = req.body as {
        dimensions: ToleranceDimension[];
        sigmaLevel?: number;
        unit?: 'mm' | 'cm' | 'in';
      };
      if (!Array.isArray(dimensions)) {
        res.status(400).json({ error: 'dimensions array is required.' });
        return;
      }
      const stackUp = calculateStackUp(dimensions, sigmaLevel, unit);
      const clearanceFit = calculateClearanceFit(dimensions, unit);
      res.json({ stackUp, clearanceFit });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Calculation failed' });
    }
  });

  // Server-side Monte Carlo Simulation endpoint
  app.post('/api/analysis/montecarlo', (req, res) => {
    try {
      const { dimensions, specLimits, config, unit = 'mm' } = req.body as {
        dimensions: ToleranceDimension[];
        specLimits: SpecLimits;
        config: MonteCarloConfig;
        unit?: 'mm' | 'cm' | 'in';
      };
      if (!Array.isArray(dimensions) || !specLimits || !config) {
        res.status(400).json({ error: 'dimensions, specLimits, and config are required.' });
        return;
      }
      const result = runMonteCarloSimulation(dimensions, specLimits, config, unit);
      res.json({ result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Simulation failed' });
    }
  });

  // CAD File Import & Geometry Parsing endpoint (accepts base64 JSON payload)
  app.post('/api/cad/import', (req, res) => {
    try {
      const { filename, contentBase64, projectId } = req.body as {
        filename: string;
        contentBase64: string;
        projectId?: string;
      };
      if (!filename || typeof filename !== 'string' || !contentBase64 || typeof contentBase64 !== 'string') {
        res.status(400).json({ error: 'filename and contentBase64 are required.' });
        return;
      }
      const safeName = path.basename(filename);
      const nodeBuf = Buffer.from(contentBase64, 'base64');
      const arrayBuf = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength);
      const parsed = parseCadFile(safeName, arrayBuf);

      if (projectId) {
        const uploadId = `cad-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        db.prepare(`
          INSERT INTO cad_uploads (id, project_id, filename, format, summary_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          uploadId,
          projectId,
          safeName,
          parsed.summary.format,
          JSON.stringify(parsed.summary),
          new Date().toISOString(),
        );
      }

      res.json({
        summary: parsed.summary,
        meshes: parsed.meshes.map((m) => ({
          name: m.name,
          boundingSize: m.boundingSize,
          positions: Array.from(m.positions),
          normals: m.normals ? Array.from(m.normals) : undefined,
        })),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'CAD parsing failed' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TOLERANCE X server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TOLERANCE X server:', err);
  process.exit(1);
});
