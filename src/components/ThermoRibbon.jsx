import { useState, useEffect } from 'react';
import {
  QtegraLogo,
  IconUpload,
  IconDownload,
  IconSun,
  IconMoon,
  IconSparkles,
  IconAtom,
  IconFlask,
  IconSliders,
  IconList,
  IconTable,
  IconActivity,
  IconChart,
  IconTarget,
  IconShield,
  IconLayers,
} from './Icons';

const RIBBON_TABS = [
  { id: 'home', label: '1. Home & Files', views: [] },
  { id: 'samples', label: '2. Samples & Prep', views: ['sample-list', 'back-calc'] },
  { id: 'calibrate', label: '3. Standards & Cal', views: ['standards', 'calibration', 'analytes', 'quantification'] },
  { id: 'results', label: '4. Results & QC', views: ['concentration', 'intensities', 'internal-standards', 'blanks-lod', 'qc'] },
  { id: 'multi', label: '5. Multi-Dataset & Ask', views: ['multi-graph', 'ask-data', 'multi-overview', 'multi-samples', 'multi-calibration', 'multi-qc'] },
  { id: 'publish', label: '6. Publish & Export', views: ['pub-figures', 'pub-tables', 'pub-methods'] },
];

export default function ThermoRibbon({
  runs,
  activeRun,
  activeView,
  uiLayout,
  onSetLayout,
  uiComplexity,
  onSetComplexity,
  showWorkflowGuide,
  onToggleWorkflowGuide,
  onSelectView,
  onAddFiles,
  onLoadDemo,
  onLoadMultiYearDemo,
  onSaveSession,
  onExportExcel,
  onExportPDF,
  onToggleConcSource,
  onUpdateActiveSettings,
  theme,
  onToggleTheme,
}) {
  const [activeTab, setActiveTab] = useState('results');
  const isAdvanced = uiComplexity === 'advanced';
  const s = activeRun?.settings;

  // Keep Ribbon tab aligned whenever activeView changes
  useEffect(() => {
    if (!runs.length) {
      setActiveTab('home');
      return;
    }
    const matched = RIBBON_TABS.find(t => t.views.includes(activeView));
    if (matched) setActiveTab(matched.id);
  }, [activeView, runs.length]);

  const handleTabClick = (tab) => {
    setActiveTab(tab.id);
    if (runs.length > 0 && tab.views.length > 0 && !tab.views.includes(activeView)) {
      onSelectView(tab.views[0]);
    }
  };

  const qcStatus = activeRun?.qcSummary?.overallStatus || 'pass';
  const concSource = s?.concSource || 'recalculated';

  return (
    <header className="q-thermo-header">
      {/* Row 1: Thermo Desktop Titlebar */}
      <div className="q-thermo-titlebar">
        <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
          <QtegraLogo size={20} />
          <span className="q-thermo-vendor-pill">iCAP RQ</span>
          <span className="q-thermo-app-title">QTEGRA STUDIO</span>
          {activeRun && (
            <span className="q-thermo-doc-name" title={activeRun.filename}>
              — {activeRun.filename.replace(/\.[^.]+$/, '')}
              {runs.length > 1 ? ` (+${runs.length - 1} more)` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 wrap">
          {/* Simple / Advanced Mode Toggle */}
          <div className="q-titlebar-seg" title="Switch between Simple (guided essentials) and Advanced (all instrument controls)">
            <button
              type="button"
              className={`q-titlebar-seg-btn ${!isAdvanced ? 'active' : ''}`}
              onClick={() => onSetComplexity('simple')}
            >
              Simple
            </button>
            <button
              type="button"
              className={`q-titlebar-seg-btn ${isAdvanced ? 'active' : ''}`}
              onClick={() => onSetComplexity('advanced')}
            >
              Advanced
            </button>
          </div>

          {/* Step-by-Step Workflow Guide Toggle */}
          <button
            type="button"
            className={`q-ribbon-btn ${showWorkflowGuide ? 'primary' : ''}`}
            onClick={onToggleWorkflowGuide}
            title="Show or hide the interactive 6-step ICP-MS workflow guide"
          >
            {showWorkflowGuide ? '✓ Step Guide' : 'Step Guide'}
          </button>

          {/* Ribbon / Classic Layout Switcher */}
          <div className="q-titlebar-seg" title="Switch between Thermo Ribbon layout and Classic Qtegra Sidebar layout">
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

          {runs.length > 0 && (
            <button
              type="button"
              className="q-ribbon-btn"
              onClick={onSaveSession}
              title="Save portable .qstudio.json workspace file (original data files untouched)"
            >
              <IconDownload size={12} />
              Save Workspace
            </button>
          )}

          <button
            type="button"
            className="q-ribbon-btn"
            onClick={onToggleTheme}
            title={theme === 'light' ? 'Switch to Dark Workstation Theme' : 'Switch to Light Workstation Theme'}
          >
            {theme === 'light' ? <IconMoon size={13} /> : <IconSun size={13} />}
          </button>
        </div>
      </div>

      {/* Row 2: Ribbon Category Tabs */}
      <div className="q-thermo-tabs">
        {RIBBON_TABS.map(tab => (
          <button
            key={tab.id}
            type="button"
            className={`q-thermo-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => handleTabClick(tab)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Row 3: Grouped Desktop Command Ribbon Strip */}
      <div className="q-thermo-strip">
        {activeTab === 'home' && (
          <>
            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <label className="q-ribbon-tool primary" title="Open Qtegra .xlsx, .xls, .xml, .csv, or .qstudio.json workspace files">
                  <IconUpload size={16} />
                  <span>Open Files</span>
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
                <button type="button" className="q-ribbon-tool" onClick={onLoadDemo}>
                  <IconSparkles size={16} />
                  <span>STD+KED Demo</span>
                </button>
                <button type="button" className="q-ribbon-tool" onClick={onLoadMultiYearDemo}>
                  <IconLayers size={16} />
                  <span>5-Year Demo</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Data Files</div>
            </div>

            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className="q-ribbon-tool" disabled={!runs.length} onClick={onSaveSession}>
                  <IconDownload size={16} />
                  <span>Save Workspace</span>
                </button>
                <button type="button" className="q-ribbon-tool" disabled={!activeRun} onClick={onExportExcel}>
                  <IconTable size={16} />
                  <span>Export Excel</span>
                </button>
                <button type="button" className="q-ribbon-tool" disabled={!activeRun} onClick={onExportPDF}>
                  <IconDownload size={16} />
                  <span>PDF Report</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Workspace &amp; Export</div>
            </div>

            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'concentration' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('concentration')}>
                  <IconTable size={16} />
                  <span>Concentrations</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'calibration' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('calibration')}>
                  <IconChart size={16} />
                  <span>Cal Curves</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'multi-graph' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('multi-graph')}>
                  <IconActivity size={16} />
                  <span>Multi-Graph</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Quick Jump</div>
            </div>
          </>
        )}

        {activeTab === 'samples' && (
          <>
            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'sample-list' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('sample-list')}>
                  <IconList size={16} />
                  <span>Sample List &amp; Sync</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'back-calc' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('back-calc')}>
                  <IconFlask size={16} />
                  <span>Prep &amp; Back-Calc</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Acquisition &amp; Digestion</div>
            </div>

            {isAdvanced && (
              <div className="q-ribbon-group">
                <div className="q-ribbon-group-tools">
                  <button type="button" className={`q-ribbon-tool ${activeView === 'analytes' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('analytes')}>
                    <IconAtom size={16} />
                    <span>Analytes &amp; IS</span>
                  </button>
                  <button type="button" className={`q-ribbon-tool ${activeView === 'quantification' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('quantification')}>
                    <IconSliders size={16} />
                    <span>Method &amp; QC</span>
                  </button>
                </div>
                <div className="q-ribbon-group-label">Advanced Setup</div>
              </div>
            )}
          </>
        )}

        {activeTab === 'calibrate' && (
          <>
            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'standards' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('standards')}>
                  <IconFlask size={16} />
                  <span>Pick Standards</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'calibration' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('calibration')}>
                  <IconChart size={16} />
                  <span>Calibration Curves</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Standards &amp; Fit</div>
            </div>

            {activeRun && s && (
              <div className="q-ribbon-group">
                <div className="q-ribbon-inline-controls">
                  <label className="q-ribbon-inline-field">
                    <span>Fit:</span>
                    <select
                      className="input input-xs"
                      value={s.fitOrder}
                      onChange={e => onUpdateActiveSettings({ ...s, fitOrder: e.target.value })}
                    >
                      <option value="linear">Linear</option>
                      <option value="linear_zero">Linear thru 0</option>
                      <option value="quadratic">Quadratic</option>
                    </select>
                  </label>
                  <label className="q-ribbon-inline-field">
                    <span>Weight:</span>
                    <select
                      className="input input-xs"
                      value={s.weighting}
                      onChange={e => onUpdateActiveSettings({ ...s, weighting: e.target.value })}
                    >
                      <option value="none">None</option>
                      <option value="1/x">1/x</option>
                      <option value="1/x2">1/x²</option>
                    </select>
                  </label>
                </div>
                <div className="q-ribbon-group-label">Regression Model</div>
              </div>
            )}

            {isAdvanced && (
              <div className="q-ribbon-group">
                <div className="q-ribbon-group-tools">
                  <button type="button" className={`q-ribbon-tool ${activeView === 'analytes' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('analytes')}>
                    <IconAtom size={16} />
                    <span>Analytes &amp; IS</span>
                  </button>
                  <button type="button" className={`q-ribbon-tool ${activeView === 'quantification' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('quantification')}>
                    <IconSliders size={16} />
                    <span>QC Limits</span>
                  </button>
                  <button type="button" className={`q-ribbon-tool ${activeView === 'multi-calibration' ? 'active' : ''}`} disabled={runs.length < 2} onClick={() => onSelectView('multi-calibration')}>
                    <IconLayers size={16} />
                    <span>Cal Overlay</span>
                  </button>
                </div>
                <div className="q-ribbon-group-label">Advanced Calibration</div>
              </div>
            )}
          </>
        )}

        {activeTab === 'results' && (
          <>
            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'concentration' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('concentration')}>
                  <IconTable size={16} />
                  <span>Concentration</span>
                </button>
                {isAdvanced && (
                  <button type="button" className={`q-ribbon-tool ${activeView === 'intensities' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('intensities')}>
                    <IconActivity size={16} />
                    <span>Intensities (cps)</span>
                  </button>
                )}
              </div>
              <div className="q-ribbon-group-label">Evaluation Results</div>
            </div>

            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'internal-standards' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('internal-standards')}>
                  <IconTarget size={16} />
                  <span>Internal Stds</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'blanks-lod' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('blanks-lod')}>
                  <IconFlask size={16} />
                  <span>Blanks &amp; LoD</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'qc' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('qc')}>
                  <IconShield size={16} />
                  <span>QC: {qcStatus.toUpperCase()}</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">IS, Blanks &amp; Quality Control</div>
            </div>

            {isAdvanced && activeRun && activeRun.hasRawCPS !== false && (
              <div className="q-ribbon-group">
                <div className="q-ribbon-group-tools">
                  <button type="button" className="q-ribbon-tool" onClick={onToggleConcSource}>
                    <span className={`dot ${concSource === 'recalculated' ? 'dot-pass' : 'dot-warn'}`} />
                    <span>{concSource === 'recalculated' ? 'Live Quant' : 'Imported'}</span>
                  </button>
                </div>
                <div className="q-ribbon-group-label">Engine Mode</div>
              </div>
            )}
          </>
        )}

        {activeTab === 'multi' && (
          <>
            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'multi-graph' ? 'active' : ''}`} onClick={() => onSelectView('multi-graph')}>
                  <IconChart size={16} />
                  <span>Multi-Dataset Graph</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'ask-data' ? 'active' : ''}`} onClick={() => onSelectView('ask-data')}>
                  <IconActivity size={16} />
                  <span>Ask Your Data</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'multi-overview' ? 'active' : ''}`} disabled={runs.length < 2} onClick={() => onSelectView('multi-overview')}>
                  <IconLayers size={16} />
                  <span>Run Comparison</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Cross-Run Analysis</div>
            </div>

            {isAdvanced && (
              <div className="q-ribbon-group">
                <div className="q-ribbon-group-tools">
                  <button type="button" className={`q-ribbon-tool ${activeView === 'multi-samples' ? 'active' : ''}`} disabled={runs.length < 2} onClick={() => onSelectView('multi-samples')}>
                    <IconTable size={16} />
                    <span>Cross-Run Samples</span>
                  </button>
                  <button type="button" className={`q-ribbon-tool ${activeView === 'multi-calibration' ? 'active' : ''}`} disabled={runs.length < 2} onClick={() => onSelectView('multi-calibration')}>
                    <IconChart size={16} />
                    <span>Cal Overlay</span>
                  </button>
                  <button type="button" className={`q-ribbon-tool ${activeView === 'multi-qc' ? 'active' : ''}`} disabled={runs.length < 2} onClick={() => onSelectView('multi-qc')}>
                    <IconTarget size={16} />
                    <span>Cross-Run QC</span>
                  </button>
                </div>
                <div className="q-ribbon-group-label">Advanced Multi-Run</div>
              </div>
            )}
          </>
        )}

        {activeTab === 'publish' && (
          <>
            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className={`q-ribbon-tool ${activeView === 'pub-figures' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('pub-figures')}>
                  <IconChart size={16} />
                  <span>Figure Designer</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'pub-tables' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('pub-tables')}>
                  <IconTable size={16} />
                  <span>Summary Tables</span>
                </button>
                <button type="button" className={`q-ribbon-tool ${activeView === 'pub-methods' ? 'active' : ''}`} disabled={!runs.length} onClick={() => onSelectView('pub-methods')}>
                  <IconList size={16} />
                  <span>Methods Text</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Publication &amp; Poster</div>
            </div>

            <div className="q-ribbon-group">
              <div className="q-ribbon-group-tools">
                <button type="button" className="q-ribbon-tool" disabled={!activeRun} onClick={onExportExcel}>
                  <IconDownload size={16} />
                  <span>Excel (.xlsx)</span>
                </button>
                <button type="button" className="q-ribbon-tool" disabled={!activeRun} onClick={onExportPDF}>
                  <IconDownload size={16} />
                  <span>PDF Report</span>
                </button>
                <button type="button" className="q-ribbon-tool" disabled={!runs.length} onClick={onSaveSession}>
                  <IconDownload size={16} />
                  <span>Save Workspace</span>
                </button>
              </div>
              <div className="q-ribbon-group-label">Exports &amp; Archive</div>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
