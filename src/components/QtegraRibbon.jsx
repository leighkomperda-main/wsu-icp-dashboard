import {
  QtegraLogo,
  IconUpload,
  IconDownload,
  IconSun,
  IconMoon,
  IconSparkles,
} from './Icons';

export default function QtegraRibbon({
  runs,
  activeRun,
  activeView,
  onSelectRun,
  onRemoveRun,
  onAddFiles,
  onLoadDemo,
  onSaveSession,
  onExportExcel,
  onExportPDF,
  onToggleConcSource,
  onJumpToView,
  uiLayout = 'classic',
  onSetLayout,
  uiComplexity = 'simple',
  onSetComplexity,
  showWorkflowGuide = false,
  onToggleWorkflowGuide,
  theme,
  onToggleTheme,
}) {
  const isMultiView = activeView.startsWith('multi-');
  const qcStatus = activeRun?.qcSummary?.overallStatus || 'pass';
  const concSource = activeRun?.settings?.concSource || 'recalculated';

  return (
    <header className="q-ribbon">
      {/* Left: Qtegra Studio Branding */}
      <div className="q-brand">
        <QtegraLogo size={24} />
        <div>
          <div className="q-brand-title">QTEGRA STUDIO</div>
          <div className="q-brand-sub">iCAP RQ · ICP-MS LabBook</div>
        </div>
      </div>

      {/* Center: Open LabBook Tabs */}
      <div className="q-ribbon-tabs">
        {runs.map(r => {
          const isActive = !isMultiView && activeRun && r.id === activeRun.id;
          return (
            <div
              key={r.id}
              className={`q-labbook-tab ${isActive ? 'active' : ''}`}
              onClick={() => {
                onSelectRun(r.id);
                if (isMultiView) onJumpToView('concentration');
              }}
              title={r.filename}
            >
              <span className={`dot dot-${r.qcSummary?.overallStatus || 'pass'}`} />
              <span className="q-labbook-tab-name">{r.filename.replace(/\.[^.]+$/, '')}</span>
              <button
                className="q-tab-close"
                onClick={e => { e.stopPropagation(); onRemoveRun(r.id); }}
                title="Close LabBook"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      {/* Right: Status & Actions */}
      <div className="q-ribbon-actions">
        {activeRun && !isMultiView && (
          <>
            {activeRun.hasRawCPS !== false && (
              <button
                className="q-ribbon-btn"
                onClick={onToggleConcSource}
                title="Toggle between live Qtegra Studio recalculation and imported Qtegra values"
              >
                <span className={`dot ${concSource === 'recalculated' ? 'dot-pass' : 'dot-warn'}`} />
                {concSource === 'recalculated' ? 'Live Quant' : 'Imported'}
              </button>
            )}
            <button
              className="q-ribbon-btn"
              onClick={() => onJumpToView('qc')}
              title="Open Quality Control Scorecard"
            >
              <span className={`dot dot-${qcStatus}`} />
              QC: {qcStatus.toUpperCase()}
            </button>
          </>
        )}

        <label className="q-ribbon-btn primary" title="Open Qtegra .xml, .xlsx, .xls, .csv, or .qstudio.json session files">
          <IconUpload size={13} />
          Open Files
          <input
            type="file"
            accept=".xml,.xlsx,.xls,.csv,.json"
            multiple
            onChange={e => {
              if (e.target.files?.length) onAddFiles(e.target.files);
              e.target.value = '';
            }}
            style={{ display: 'none' }}
          />
        </label>

        {runs.length > 0 && (
          <button
            className="q-ribbon-btn"
            onClick={onSaveSession}
            title="Save portable .qstudio.json workspace file (all runs, sample renames, selected standards, digestion prep & settings — original data files remain untouched)"
          >
            <IconDownload size={13} />
            Save Workspace
          </button>
        )}

        {runs.length === 0 && (
          <button className="q-ribbon-btn" onClick={onLoadDemo} title="Load realistic STD + KED demo LabBooks">
            <IconSparkles size={13} />
            Demo
          </button>
        )}

        <button
          className="q-ribbon-btn"
          onClick={onExportExcel}
          disabled={!activeRun && !isMultiView}
          title="Export LabBook or Multi-Run Comparison to Excel (.xlsx)"
        >
          <IconDownload size={13} />
          Excel
        </button>

        <button
          className="q-ribbon-btn"
          onClick={onExportPDF}
          disabled={!activeRun}
          title="Export Qtegra-Style Calibration & Analysis PDF Report"
        >
          <IconDownload size={13} />
          PDF
        </button>

        {onSetComplexity && (
          <div className="q-titlebar-seg" title="Switch between Simple (guided essentials) and Advanced (all controls)">
            <button
              type="button"
              className={`q-titlebar-seg-btn ${uiComplexity === 'simple' ? 'active' : ''}`}
              onClick={() => onSetComplexity('simple')}
            >
              Simple
            </button>
            <button
              type="button"
              className={`q-titlebar-seg-btn ${uiComplexity === 'advanced' ? 'active' : ''}`}
              onClick={() => onSetComplexity('advanced')}
            >
              Adv
            </button>
          </div>
        )}

        {onToggleWorkflowGuide && (
          <button
            type="button"
            className={`q-ribbon-btn ${showWorkflowGuide ? 'primary' : ''}`}
            onClick={onToggleWorkflowGuide}
            title="Show or hide the 6-step ICP-MS workflow guide"
          >
            {showWorkflowGuide ? '✓ Guide' : 'Guide'}
          </button>
        )}

        {onSetLayout && (
          <div className="q-titlebar-seg" title="Switch between Thermo Ribbon layout and Classic Sidebar layout">
            <button
              type="button"
              className={`q-titlebar-seg-btn ${uiLayout === 'ribbon' ? 'active' : ''}`}
              onClick={() => onSetLayout('ribbon')}
            >
              Ribbon
            </button>
            <button
              type="button"
              className={`q-titlebar-seg-btn ${uiLayout === 'classic' ? 'active' : ''}`}
              onClick={() => onSetLayout('classic')}
            >
              Classic
            </button>
          </div>
        )}

        <button
          className="q-ribbon-btn"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to Dark Instrument Theme' : 'Switch to Light Qtegra Theme'}
        >
          {theme === 'light' ? <IconMoon size={13} /> : <IconSun size={13} />}
        </button>
      </div>
    </header>
  );
}
