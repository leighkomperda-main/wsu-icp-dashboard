import '../styles/Sidebar.css';

const RUN_TYPE_COLORS = {
    standard: 'badge-blue',
    KED: 'badge-purple',
    mixed: 'badge-teal',
};

export default function Sidebar({ runs, activeRunId, onSelectRun, onRemoveRun, onAddFiles }) {
    return (
        <aside className="sidebar">
            {/* Header */}
            <div className="sidebar-header">
                <div className="sidebar-logo">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M8 12h8M12 8v8" />
                        <circle cx="12" cy="12" r="3" fill="currentColor" opacity="0.4" />
                    </svg>
                    <div>
                        <div className="sidebar-logo-title">ICP Dashboard</div>
                        <div className="sidebar-logo-sub">Weber State University</div>
                    </div>
                </div>
            </div>

            {/* Add Files Button */}
            <div className="sidebar-section">
                <label className="btn btn-primary sidebar-add-btn">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    Load Files
                    <input
                        type="file"
                        accept=".xml,.xlsx,.xls,.csv"
                        multiple
                        onChange={e => onAddFiles(e.target.files)}
                        style={{ display: 'none' }}
                    />
                </label>
            </div>

            {/* Runs List */}
            <div className="sidebar-runs">
                <div className="sidebar-label">LOADED RUNS ({runs.length})</div>

                {runs.length === 0 ? (
                    <div className="sidebar-empty">
                        <p>No data loaded yet</p>
                    </div>
                ) : (
                    runs.map(run => {
                        const modeKey = run.modes.length > 1 ? 'mixed' : run.modes[0] || 'standard';
                        const isActive = run.id === activeRunId;
                        return (
                            <div
                                key={run.id}
                                className={`run-card ${isActive ? 'active' : ''}`}
                                onClick={() => onSelectRun(run.id)}
                            >
                                <div className="run-card-header">
                                    <span className={`badge ${RUN_TYPE_COLORS[modeKey] || 'badge-gray'}`}>
                                        {modeKey}
                                    </span>
                                    <button
                                        className="run-remove"
                                        onClick={e => { e.stopPropagation(); onRemoveRun(run.id); }}
                                        title="Remove run"
                                    >×</button>
                                </div>
                                <div className="run-filename" title={run.filename}>
                                    {run.filename.replace(/\.[^.]+$/, '')}
                                </div>
                                <div className="run-meta">
                                    <span>{run.analytes.length} analytes</span>
                                    <span>·</span>
                                    <span>{run.samples.length} samples</span>
                                    <span>·</span>
                                    <span>{run.calibrationMethod}</span>
                                </div>
                                <div className="run-counts">
                                    <span className="run-count-item count-std">
                                        {run.standards.length} stds
                                    </span>
                                    <span className="run-count-item count-unk">
                                        {run.unknowns.length} unknowns
                                    </span>
                                    <span className="run-count-item count-blk">
                                        {run.blanks.length} blanks
                                    </span>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Footer */}
            <div className="sidebar-footer">
                <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                    WSU College of Science · ICP-MS Analysis
                </div>
            </div>
        </aside>
    );
}
