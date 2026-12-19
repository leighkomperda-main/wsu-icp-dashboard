# Sharing & Distributing Qtegra Studio

Qtegra Studio runs **100% locally in the browser** — no backend server, no cloud uploads, and complete lab data privacy.

---

## Option 1: Free Web App via GitHub Pages (Recommended)

Anyone with the link can open it on Mac, Windows, Chromebook, or iPad — and click **Install App** in Chrome/Edge to use it offline in the lab (PWA).

1. Create a new GitHub repository (e.g. `wsu-qtegra-studio`) and push the `wsu-icp-dashboard/` folder to the `main` branch.
2. In your GitHub repo, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy-pages.yml`) will automatically build and publish your live URL at:
   `https://<your-username>.github.io/<repo-name>/`

---

## Option 2: Single-File Offline HTML (Canvas / Google Drive / Email / USB)

Build a single self-contained HTML file with zero external dependencies:

```bash
npm run build:singlefile
```

This creates:
`dist-singlefile/QtegraStudio.html`

Upload `QtegraStudio.html` to Canvas, Google Drive, or email it directly — students and colleagues simply **double-click the file** to launch Qtegra Studio in their browser, even with no internet connection.

---

## Option 3: Sharing Edited LabBooks (`.qstudio.json`)

Click **Session** in the top ribbon to save a portable `.qstudio.json` file containing all loaded runs, excluded standards, dilution factors, custom sample groups, and publication settings. Any other user can drop that `.qstudio.json` file into Qtegra Studio to reopen the exact same analysis.
