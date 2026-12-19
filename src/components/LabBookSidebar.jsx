import { useState } from 'react';
import {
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
  IconUpload,
} from './Icons';

export default function LabBookSidebar({
  runs,
  activeRun,
  activeView,
  selectedCompareIds,
  onSelectRun,
  onToggleCompareRun,
  onSelectView,
  onAddFiles,
  uiComplexity = 'advanced',
  onSetComplexity,
}) {
  const [dragOver, setDragOver] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const isAdvanced = uiComplexity === 'advanced';

  const toggleGroup = (key) => setCollapsed(prev => ({ ...prev, [key]: !prev[key] }));
  const isMultiView = activeView.startsWith('multi-');

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) onAddFiles(e.dataTransfer.files);
  };

  const qcDot = activeRun?.qcSummary?.overallStatus || 'muted';
  const isFailCount = activeRun?.qcSummary?.isFailChecks || 0;
  const isDot = !activeRun?.internalStandards?.length ? 'muted' : isFailCount > 0 ? 'fail' : 'pass';

  return (
    <aside
      className={`q-sidebar ${dragOver ? 'drag-over' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Top: Open LabBooks */}
      <div className="q-sidebar-section">
        <div className="q-sidebar-heading">
          <span>Open LabBooks ({runs.length})</span>
          <label className="btn btn-ghost btn-sm" style={{ padding: '1px 5px', fontSize: 11 }}>
            <IconUpload size={11} /> Add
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
        </div>

        <div className="q-labbook-list">
          {runs.length === 0 ? (
            <div className="text-muted" style={{ fontSize: 11.5, padding: '8px 4px' }}>
              Drop .xml, .xlsx, .xls, or .csv files here
            </div>
          ) : (
            runs.map(r => {
              const isSelected = activeRun?.id === r.id;
              const isChecked = selectedCompareIds.includes(r.id);
              return (
                <div
                  key={r.id}
                  className={`q-labbook-item ${isSelected && !isMultiView ? 'active' : ''}`}
                  onClick={() => {
                    onSelectRun(r.id);
                    if (isMultiView) onSelectView('concentration');
                  }}
                >
                  {runs.length >= 2 && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onClick={e => e.stopPropagation()}
                      onChange={() => onToggleCompareRun(r.id)}
                      title="Include in Multi-Run comparison"
                      style={{ marginTop: 3, cursor: 'pointer' }}
                    />
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="q-labbook-item-name" title={r.filename}>
                      {r.filename.replace(/\.[^.]+$/, '')}
                    </div>
                    <div className="q-labbook-item-meta">
                      {r.modes.map(m => (
                        <span key={m} className={`badge ${m === 'KED' ? 'badge-purple' : 'badge-blue'}`} style={{ padding: '0 5px', fontSize: 9.5 }}>
                          {m}
                        </span>
                      ))}
                      {r.sourceFormat === 'xls' && (
                        <span className="badge badge-warn" style={{ padding: '0 5px', fontSize: 9.5 }}>XLS</span>
                      )}
                      {r.calibrationMethod === 'StdAdd' && (
                        <span className="badge badge-info" style={{ padding: '0 5px', fontSize: 9.5 }}>StdAdd</span>
                      )}
                      <span>{r.samples.length} smp</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom: Qtegra LabBook Content Tree */}
      <nav className="q-tree">
        {/* Method Setup */}
        <div className="q-tree-group">
          <div className="q-tree-group-title" onClick={() => toggleGroup('setup')}>
            <span>Method Setup</span>
            <span>{collapsed.setup ? '+' : '−'}</span>
          </div>
          {!collapsed.setup && (
            <>
              {isAdvanced && (
                <div className={`q-tree-node ${activeView === 'analytes' ? 'active' : ''}`} onClick={() => onSelectView('analytes')}>
                  <span className="q-tree-node-left"><IconAtom /> Analytes &amp; IS</span>
                  {activeRun && <span className="badge badge-gray">{activeRun.analytes.length}</span>}
                </div>
              )}
              <div className={`q-tree-node ${activeView === 'standards' ? 'active' : ''}`} onClick={() => onSelectView('standards')}>
                <span className="q-tree-node-left"><IconFlask /> Standards</span>
                {activeRun && <span className="badge badge-gray">{activeRun.standards.length}</span>}
              </div>
              {isAdvanced && (
                <div className={`q-tree-node ${activeView === 'quantification' ? 'active' : ''}`} onClick={() => onSelectView('quantification')}>
                  <span className="q-tree-node-left"><IconSliders /> Quantification &amp; QC</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Acquisition / Sample List */}
        <div className="q-tree-group">
          <div className="q-tree-group-title" onClick={() => toggleGroup('acq')}>
            <span>Acquisition</span>
            <span>{collapsed.acq ? '+' : '−'}</span>
          </div>
          {!collapsed.acq && (
            <>
              <div className={`q-tree-node ${activeView === 'sample-list' ? 'active' : ''}`} onClick={() => onSelectView('sample-list')}>
                <span className="q-tree-node-left"><IconList /> Sample List</span>
                {activeRun && <span className="badge badge-gray">{activeRun.samples.length}</span>}
              </div>
              <div className={`q-tree-node ${activeView === 'back-calc' ? 'active' : ''}`} onClick={() => onSelectView('back-calc')}>
                <span className="q-tree-node-left"><IconFlask /> Sample Prep &amp; Back-Calc</span>
                {activeRun && (
                  <span className={`badge ${activeRun.unknowns.some(u => u.prep?.isSolidConfigured) ? 'badge-pass' : 'badge-gray'}`}>
                    {activeRun.unknowns.filter(u => u.prep?.isSolidConfigured).length}/{activeRun.unknowns.length}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Evaluation Results */}
        <div className="q-tree-group">
          <div className="q-tree-group-title" onClick={() => toggleGroup('results')}>
            <span>Evaluation Results</span>
            <span>{collapsed.results ? '+' : '−'}</span>
          </div>
          {!collapsed.results && (
            <>
              <div className={`q-tree-node ${activeView === 'concentration' ? 'active' : ''}`} onClick={() => onSelectView('concentration')}>
                <span className="q-tree-node-left"><IconTable /> Concentration</span>
              </div>
              {isAdvanced && (
                <div className={`q-tree-node ${activeView === 'intensities' ? 'active' : ''}`} onClick={() => onSelectView('intensities')}>
                  <span className="q-tree-node-left"><IconActivity /> Intensities (cps)</span>
                </div>
              )}
              <div className={`q-tree-node ${activeView === 'calibration' ? 'active' : ''}`} onClick={() => onSelectView('calibration')}>
                <span className="q-tree-node-left"><IconChart /> Calibration Curves</span>
              </div>
              <div className={`q-tree-node ${activeView === 'internal-standards' ? 'active' : ''}`} onClick={() => onSelectView('internal-standards')}>
                <span className="q-tree-node-left"><IconTarget /> Internal Standards</span>
                <span className={`dot dot-${isDot}`} />
              </div>
              <div className={`q-tree-node ${activeView === 'blanks-lod' ? 'active' : ''}`} onClick={() => onSelectView('blanks-lod')}>
                <span className="q-tree-node-left"><IconFlask /> Blanks &amp; LoD</span>
              </div>
              <div className={`q-tree-node ${activeView === 'qc' ? 'active' : ''}`} onClick={() => onSelectView('qc')}>
                <span className="q-tree-node-left"><IconShield /> Quality Control</span>
                <span className={`dot dot-${qcDot}`} />
              </div>
            </>
          )}
        </div>

        {/* Multi-Run Studio (Beyond Qtegra) */}
        <div className="q-tree-group">
          <div className="q-tree-group-title" onClick={() => toggleGroup('multi')}>
            <span>Multi-Run Studio</span>
            <span className="badge badge-blue" style={{ fontSize: 9.5, padding: '1px 5px' }}>{runs.length}</span>
          </div>
          {!collapsed.multi && (
            <>
              <div className={`q-tree-node ${activeView === 'ask-data' ? 'active' : ''}`} onClick={() => onSelectView('ask-data')}>
                <span className="q-tree-node-left"><IconActivity /> Ask Your Data</span>
              </div>
              <div className={`q-tree-node ${activeView === 'multi-graph' ? 'active' : ''}`} onClick={() => onSelectView('multi-graph')}>
                <span className="q-tree-node-left"><IconChart /> Multi-Dataset Graph</span>
              </div>
              <div className={`q-tree-node ${activeView === 'multi-overview' ? 'active' : ''}`} onClick={() => onSelectView('multi-overview')}>
                <span className="q-tree-node-left"><IconLayers /> Run Comparison</span>
              </div>
              {isAdvanced && (
                <>
                  <div className={`q-tree-node ${activeView === 'multi-samples' ? 'active' : ''}`} onClick={() => onSelectView('multi-samples')}>
                    <span className="q-tree-node-left"><IconTable /> Cross-Run Samples</span>
                  </div>
                  <div className={`q-tree-node ${activeView === 'multi-calibration' ? 'active' : ''}`} onClick={() => onSelectView('multi-calibration')}>
                    <span className="q-tree-node-left"><IconChart /> Calibration Overlay</span>
                  </div>
                  <div className={`q-tree-node ${activeView === 'multi-qc' ? 'active' : ''}`} onClick={() => onSelectView('multi-qc')}>
                    <span className="q-tree-node-left"><IconTarget /> Cross-Run QC &amp; IS</span>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Publication & Poster Studio */}
        <div className="q-tree-group">
          <div className="q-tree-group-title" onClick={() => toggleGroup('pub')}>
            <span>Publication &amp; Poster</span>
            <span>{collapsed.pub ? '+' : '−'}</span>
          </div>
          {!collapsed.pub && (
            <>
              <div className={`q-tree-node ${activeView === 'pub-figures' ? 'active' : ''}`} onClick={() => onSelectView('pub-figures')}>
                <span className="q-tree-node-left"><IconChart /> Figure Designer</span>
              </div>
              <div className={`q-tree-node ${activeView === 'pub-tables' ? 'active' : ''}`} onClick={() => onSelectView('pub-tables')}>
                <span className="q-tree-node-left"><IconTable /> Summary Tables</span>
              </div>
              <div className={`q-tree-node ${activeView === 'pub-methods' ? 'active' : ''}`} onClick={() => onSelectView('pub-methods')}>
                <span className="q-tree-node-left"><IconList /> Methods Text</span>
              </div>
            </>
          )}
        </div>
      </nav>

      <div className="q-sidebar-footer">
        {!isAdvanced && onSetComplexity ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '1px 4px', fontSize: 10.5 }}
            onClick={() => onSetComplexity('advanced')}
          >
            Simple Mode · Show All
          </button>
        ) : (
          <span>WSU College of Science</span>
        )}
        <span className="mono">iCAP RQ</span>
      </div>
    </aside>
  );
}
