import { useState } from 'react';
import { IconUpload } from './Icons';

export default function RibbonLabBookRail({
  runs,
  activeRun,
  selectedCompareIds,
  onSelectRun,
  onRemoveRun,
  onToggleCompareRun,
  onAddFiles,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) onAddFiles(e.dataTransfer.files);
  };

  if (collapsed) {
    return (
      <aside className="q-rail-collapsed">
        <button
          type="button"
          className="q-nav-btn"
          style={{ padding: '4px 6px' }}
          onClick={() => setCollapsed(false)}
          title="Expand Open LabBooks Explorer"
        >
          »
        </button>
        <div className="q-rail-vertical-label">LABBOOKS ({runs.length})</div>
      </aside>
    );
  }

  const globalExcl = new Set(activeRun?.settings?.globalExcludedStandards || []);
  const activeStds = (activeRun?.standards || []).filter(s => !globalExcl.has(s.id)).length;
  const totalStds = activeRun?.standards?.length || 0;
  const renamedCount = (activeRun?.samples || []).filter(s => s.originalLabel && s.label !== s.originalLabel).length;

  return (
    <aside
      className={`q-rail ${dragOver ? 'drag-over' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <div className="q-sidebar-section" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className="q-sidebar-heading" style={{ marginBottom: 6 }}>
          <span>LabBooks ({runs.length})</span>
          <div className="flex items-center gap-1">
            <label className="btn btn-ghost btn-sm" style={{ padding: '1px 5px', fontSize: 10.5, cursor: 'pointer' }}>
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
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '1px 5px', fontSize: 11 }}
              onClick={() => setCollapsed(true)}
              title="Collapse LabBooks panel for wider tables"
            >
              «
            </button>
          </div>
        </div>

        <div className="q-labbook-list" style={{ flex: 1, maxHeight: 'none' }}>
          {runs.length === 0 ? (
            <div className="text-muted" style={{ fontSize: 11, padding: '8px 4px' }}>
              Drop .xlsx, .xls, .xml, .csv, or .qstudio.json files here
            </div>
          ) : (
            runs.map(r => {
              const isSelected = activeRun?.id === r.id;
              const isChecked = selectedCompareIds.includes(r.id);
              return (
                <div
                  key={r.id}
                  className={`q-labbook-item ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectRun(r.id)}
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
                        <span key={m} className={`badge ${m === 'KED' ? 'badge-purple' : 'badge-blue'}`} style={{ padding: '0 4px', fontSize: 9 }}>
                          {m}
                        </span>
                      ))}
                      <span>{r.samples.length} smp</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="q-tab-close"
                    style={{ fontSize: 12 }}
                    onClick={e => { e.stopPropagation(); onRemoveRun(r.id); }}
                    title="Close LabBook"
                  >
                    ×
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Active Run Quick QC Summary */}
      {activeRun && (
        <div className="q-rail-qc">
          <div className="q-sidebar-heading" style={{ marginBottom: 6 }}>
            <span>Active Run QC</span>
            <span className={`dot dot-${activeRun.qcSummary?.overallStatus || 'pass'}`} />
          </div>
          <div className="q-rail-qc-row">
            <span className="text-muted">Avg R²</span>
            <strong className="mono">{activeRun.qcSummary?.avgR2 != null ? activeRun.qcSummary.avgR2.toFixed(4) : '—'}</strong>
          </div>
          <div className="q-rail-qc-row">
            <span className="text-muted">Standards</span>
            <strong className="mono">{activeStds}/{totalStds}</strong>
          </div>
          <div className="q-rail-qc-row">
            <span className="text-muted">IS Recovery</span>
            <strong className={activeRun.qcSummary?.isFailChecks > 0 ? 'text-fail' : 'text-pass'}>
              {activeRun.internalStandards?.length ? (activeRun.qcSummary?.isFailChecks > 0 ? `${activeRun.qcSummary.isFailChecks} warn` : 'Pass') : 'None'}
            </strong>
          </div>
          {renamedCount > 0 && (
            <div className="q-rail-qc-row">
              <span className="text-muted">Renamed</span>
              <strong className="mono">{renamedCount} smp</strong>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
