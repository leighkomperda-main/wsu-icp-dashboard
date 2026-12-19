# Qtegra Studio — Weber State College of Science ICP-MS Analysis Dashboard

A 100% client-side, browser-based recreation and modernization of **Thermo Scientific Qtegra ISDS** for **Thermo iCAP RQ ICP-MS** data analysis, multi-dataset graphing, and publication/poster figure generation.

- **Live Web App (GitHub Pages):** https://leighkomperda-main.github.io/wsu-icp-dashboard/
- **Privacy & Offline First:** All parsing, calibration math, graphing, and exports run locally in your browser. No lab data is ever uploaded to a server.

---

## Supported File Formats
- **Thermo Qtegra Exports:** `.xlsx`, `.xls` (legacy pre-calibrated reports), `.xml`, `.csv` (STD, KED, External Calibration, Standard Addition)
- **Portable Workspaces:** `.qstudio.json` (saves loaded runs, non-destructive sample renames, selected standards, digestion prep, study years/site order, and publication settings without modifying original data files)

---

## Key Features
- **Dual Layouts & Light/Dark Themes:** Switch in 1 click between the **Thermo Ribbon Suite** (desktop Command Ribbon + collapsible LabBook rail + Instrument Status Bar) and the **Classic** sidebar layout, with **Simple / Advanced** complexity modes and an interactive **6-Step ICP-MS Workflow Guide**.
- **Live Quantification Engine:** Linear, forced-zero, and quadratic regression; `1/x` and `1/x²` weighting; 95% Student-t confidence bands; BEC, LoD (3σ), and LoQ (10σ); custom Internal Standard normalization reference; custom procedural/microwave nitric digest blank subtraction; clickable Step-by-Step Math Trace.
- **Flexible Standards Selection:** Include or exclude calibration standards across the entire run or per isotope, or promote/demote any sample row in the run.
- **Non-Destructive Sample Renaming & Multi-Dataset Sync:** Rename samples inline or via bulk Find & Replace, view all datasets side-by-side in the **Name Sync Matrix**, and merge mismatched names across runs in 1 click.
- **Sample Prep & Back-Calculation:** Convert ICP-MS solution concentrations back to original solid sample values (`µg/g`, `mg/kg`, `mg/g`, `ng/g`, `% w/w`) or diluted liquids.
- **Multi-Dataset Graph Builder & Offline Plain-English Q&A:** Plot Grouped Bar, Line/Trend, Box & Whisker, Scatter, XY Element Correlation (pooled $R^2$), and Heatmaps across all uploaded datasets, or ask questions in plain English offline (no LLM/API key required).
- **Publication & Poster Studio:** Export Vector **SVG** and **300 / 600 DPI PNG** figures styled with ACS, Nature, and WSU Poster presets, copy three-line journal tables to Word/PowerPoint/LaTeX/Excel, and auto-generate single- or multi-run Methods paragraphs.
- **Persistent Browser Workspace:** Automatically saves work locally in IndexedDB with full browser Back/Forward history and a leave-workspace confirmation guard.

---

## Local Development & Offline Build

```bash
# Install dependencies
npm install

# Run local dev server (http://localhost:5173)
npm run dev

# Build production web bundle (./dist)
npm run build

# Build standalone single-file offline HTML (./dist-singlefile/QtegraStudio.html)
npm run build:singlefile
```

## Deployment (GitHub Pages)
Pushing to `main` automatically runs [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) to build and publish `./dist` to GitHub Pages.
