# TOLERANCE X — 3D CAD Tolerance Stack-Up Analysis & Simulation Platform

TOLERANCE X is a full-stack mechanical engineering web application for dimensional tolerance management, Worst-Case & RSS stack-up calculation, Hole-Shaft fit classification, Monte Carlo manufacturing variation simulation, interactive 3D CAD visualization, and PDF engineering report export.

## Local Setup & Execution (Windows 11 / Linux / macOS)

### Prerequisites
- Node.js v22+ (includes built-in `node:sqlite`)
- npm 10+
- Optional: Python 3.11+ with `cadquery-ocp` (Open CASCADE) if full NURBS B-Rep STEP tessellation is needed locally.

### 1. Install & Run Full-Stack Application
```powershell
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### 2. Run Verification Tests
```powershell
npx tsx --test src/engine/engineering.test.ts
```

### 3. Production Build
```powershell
npm run build
npm start
```

### 4. Optional Python Open CASCADE STEP Service (Windows 11)
```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r python_backend\requirements.txt
pip install cadquery-ocp
uvicorn python_backend.main:app --host 127.0.0.1 --port 8000
```
