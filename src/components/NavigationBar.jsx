export const VIEW_META = {
  analytes: { section: 'Method Setup', label: 'Analytes & IS' },
  standards: { section: 'Method Setup', label: 'Standards' },
  quantification: { section: 'Method Setup', label: 'Quantification & QC' },
  'sample-list': { section: 'Acquisition', label: 'Sample List' },
  'back-calc': { section: 'Acquisition', label: 'Sample Prep & Back-Calc' },
  concentration: { section: 'Evaluation Results', label: 'Concentration' },
  intensities: { section: 'Evaluation Results', label: 'Intensities (cps)' },
  calibration: { section: 'Evaluation Results', label: 'Calibration Curves' },
  'internal-standards': { section: 'Evaluation Results', label: 'Internal Standards' },
  'blanks-lod': { section: 'Evaluation Results', label: 'Blanks & LoD' },
  qc: { section: 'Evaluation Results', label: 'Quality Control' },
  'ask-data': { section: 'Multi-Run Studio', label: 'Ask Your Data' },
  'multi-graph': { section: 'Multi-Run Studio', label: 'Multi-Dataset Graph' },
  'multi-overview': { section: 'Multi-Run Studio', label: 'Run Comparison' },
  'multi-samples': { section: 'Multi-Run Studio', label: 'Cross-Run Samples' },
  'multi-calibration': { section: 'Multi-Run Studio', label: 'Calibration Overlay' },
  'multi-qc': { section: 'Multi-Run Studio', label: 'Cross-Run QC & IS' },
  'pub-figures': { section: 'Publication & Poster', label: 'Figure Designer' },
  'pub-tables': { section: 'Publication & Poster', label: 'Summary Tables' },
  'pub-methods': { section: 'Publication & Poster', label: 'Methods Text' },
};

const QUICK_JUMPS = [
  { view: 'sample-list', label: 'Samples' },
  { view: 'standards', label: 'Standards' },
  { view: 'calibration', label: 'Calibration' },
  { view: 'concentration', label: 'Concentration' },
  { view: 'back-calc', label: 'Prep' },
  { view: 'multi-graph', label: 'Multi Graph' },
  { view: 'ask-data', label: 'Ask Data' },
];

function fmtSavedTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

export default function NavigationBar({
  runs,
  activeRun,
  activeView,
  canGoBack,
  canGoForward,
  backLabel,
  forwardLabel,
  onBack,
  onForward,
  onSelectView,
  onSelectRun,
  saveStatus,
  lastSavedAt,
  onClearWorkspace,
}) {
  const meta = VIEW_META[activeView] || { section: 'Workspace', label: activeView };
  const isGlobalView = activeView.startsWith('multi-') || activeView === 'ask-data';

  return (
    <div className="q-nav-bar">
      {/* Left: Back / Forward + Breadcrumbs */}
      <div className="q-nav-left">
        <div className="q-nav-arrows">
          <button
            type="button"
            className="q-nav-btn"
            onClick={onBack}
            disabled={!canGoBack}
            title={canGoBack ? `Back to ${backLabel} (Alt+←)` : 'No previous view'}
          >
            ← Back
          </button>
          <button
            type="button"
            className="q-nav-btn"
            onClick={onForward}
            disabled={!canGoForward}
            title={canGoForward ? `Forward to ${forwardLabel} (Alt+→)` : 'No forward view'}
          >
            →
          </button>
        </div>

        <div className="q-breadcrumbs">
          {runs.length > 0 && !isGlobalView && activeRun ? (
            runs.length > 1 ? (
              <select
                className="q-crumb-select"
                value={activeRun.id}
                onChange={e => onSelectRun(e.target.value)}
                title="Switch active LabBook"
              >
                {runs.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.filename.replace(/\.[^.]+$/, '')}
                  </option>
                ))}
              </select>
            ) : (
              <span className="q-crumb-run" title={activeRun.filename}>
                {activeRun.filename.replace(/\.[^.]+$/, '')}
              </span>
            )
          ) : (
            <span className="q-crumb-run">Workspace ({runs.length})</span>
          )}
          <span className="q-crumb-sep">›</span>
          <span className="q-crumb-section">{meta.section}</span>
          <span className="q-crumb-sep">›</span>
          <span className="q-crumb-current">{meta.label}</span>
        </div>
      </div>

      {/* Center/Right: Quick-Jump Pills & Auto-Save Status */}
      <div className="q-nav-right">
        {runs.length > 0 && (
          <div className="q-quick-jumps" role="navigation" aria-label="Quick view navigation">
            {QUICK_JUMPS.map(q => (
              <button
                key={q.view}
                type="button"
                className={`q-quick-pill ${activeView === q.view ? 'active' : ''}`}
                onClick={() => onSelectView(q.view)}
              >
                {q.label}
              </button>
            ))}
          </div>
        )}

        {runs.length > 0 && (
          <div className="q-autosave-wrap">
            <span
              className={`q-autosave-pill ${saveStatus === 'saving' ? 'saving' : ''}`}
              title={
                lastSavedAt
                  ? `Workspace automatically saved in this browser at ${fmtSavedTime(lastSavedAt)} (original files untouched)`
                  : 'Workspace persists automatically in this browser'
              }
            >
              <span className={`dot ${saveStatus === 'saving' ? 'dot-warn' : 'dot-pass'}`} />
              {saveStatus === 'saving' ? 'Saving…' : 'Saved locally'}
            </span>
            <button
              type="button"
              className="q-nav-btn q-nav-clear"
              onClick={onClearWorkspace}
              title="Clear all loaded LabBooks and reset local browser workspace"
            >
              Clear
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
