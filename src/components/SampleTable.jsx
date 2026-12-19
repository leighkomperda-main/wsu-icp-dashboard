import { useState, useMemo } from 'react';
import '../styles/SampleTable.css';

const DATA_MODES = [
    { key: 'rawCPSAvg', label: 'Raw Intensity (cps avg)' },
    { key: 'rawCPS0', label: 'Rep 1 (cps)' },
    { key: 'rawCPS1', label: 'Rep 2 (cps)' },
    { key: 'rawCPS2', label: 'Rep 3 (cps)' },
    { key: 'extCalConc', label: 'Ext. Cal. Conc.' },
    { key: 'stdAddConc', label: 'Std. Addition Conc.' },
];

const TYPE_BADGE = {
    blank: { cls: 'badge-teal', label: 'Blank' },
    standard: { cls: 'badge-blue', label: 'Standard' },
    unknown: { cls: 'badge-gray', label: 'Unknown' },
    qc: { cls: 'badge-amber', label: 'QC' },
};

function formatValue(v, dataMode) {
    if (v === null || v === undefined || v === 'N/A' || v === '') return <span className="text-muted">—</span>;
    const num = typeof v === 'string' ? parseFloat(v) : v;
    if (isNaN(num)) return <span className="text-muted">N/A</span>;

    if (dataMode === 'rawCPSAvg' || dataMode.startsWith('rawCPS')) {
        return num.toLocaleString('en-US', { maximumFractionDigits: 0 });
    }
    if (Math.abs(num) < 0.01 && num !== 0) return num.toExponential(3);
    if (Math.abs(num) >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return num.toFixed(4);
}

function getCellValue(analyte, dataMode) {
    if (!analyte) return null;
    if (dataMode === 'rawCPSAvg') return analyte.rawCPSAvg;
    if (dataMode === 'rawCPS0') return analyte.rawCPS?.[0];
    if (dataMode === 'rawCPS1') return analyte.rawCPS?.[1];
    if (dataMode === 'rawCPS2') return analyte.rawCPS?.[2];
    if (dataMode === 'extCalConc') return analyte.extCalConc;
    if (dataMode === 'stdAddConc') return analyte.stdAddConc;
    return null;
}

export default function SampleTable({ run }) {
    const [dataMode, setDataMode] = useState('rawCPSAvg');
    const [filterType, setFilterType] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: null, dir: 'asc' });
    const [selectedAnalytes, setSelectedAnalytes] = useState(null); // null = all

    const analytes = run?.analytes ?? [];

    const filteredSamples = useMemo(() => {
        if (!run) return [];
        let s = run.samples;
        if (filterType !== 'all') s = s.filter(x => x.type === filterType);
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            s = s.filter(x => x.label.toLowerCase().includes(q) || x.id.toLowerCase().includes(q));
        }
        if (sortConfig.key) {
            s = [...s].sort((a, b) => {
                const av = getCellValue(a.analytes[sortConfig.key], dataMode) ?? -Infinity;
                const bv = getCellValue(b.analytes[sortConfig.key], dataMode) ?? -Infinity;
                return sortConfig.dir === 'asc' ? av - bv : bv - av;
            });
        }
        return s;
    }, [run, filterType, searchQuery, sortConfig, dataMode]);

    const visibleAnalytes = useMemo(() => {
        if (!selectedAnalytes) return analytes;
        return analytes.filter(a => selectedAnalytes.has(a));
    }, [analytes, selectedAnalytes]);

    const handleSort = (isotope) => {
        setSortConfig(prev =>
            prev.key === isotope
                ? { key: isotope, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                : { key: isotope, dir: 'desc' }
        );
    };

    if (!run) {
        return (
            <div className="empty-state" style={{ padding: '4rem' }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <line x1="3" y1="9" x2="21" y2="9" />
                    <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
                <h3>No run selected</h3>
                <p>Load a file and select a run from the sidebar</p>
            </div>
        );
    }

    const units = run.units ?? {};

    return (
        <div className="sample-table-container">
            {/* Toolbar */}
            <div className="table-toolbar">
                <div className="toolbar-left">
                    <select
                        className="input"
                        value={dataMode}
                        onChange={e => setDataMode(e.target.value)}
                        style={{ width: 200 }}
                    >
                        {DATA_MODES.map(m => (
                            <option key={m.key} value={m.key}>{m.label}</option>
                        ))}
                    </select>

                    <div className="filter-tabs">
                        {['all', 'unknown', 'standard', 'blank', 'qc'].map(t => (
                            <button
                                key={t}
                                className={`filter-tab ${filterType === t ? 'active' : ''}`}
                                onClick={() => setFilterType(t)}
                            >
                                {t === 'all' ? `All (${run.samples.length})` : t.charAt(0).toUpperCase() + t.slice(1)}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="toolbar-right">
                    <input
                        className="input"
                        placeholder="Search samples…"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        style={{ width: 180 }}
                    />
                    <div className="text-muted text-mono" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                        {filteredSamples.length} / {run.samples.length} rows
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="table-scroll">
                <table className="data-table">
                    <thead>
                        <tr>
                            <th className="col-sticky col-type">#</th>
                            <th className="col-sticky col-label">Sample</th>
                            <th className="col-sticky col-type">Type</th>
                            <th className="col-numeric">Dilution</th>
                            {visibleAnalytes.map(iso => (
                                <th
                                    key={iso}
                                    className="col-numeric col-analyte sortable"
                                    onClick={() => handleSort(iso)}
                                >
                                    <div className="analyte-header">
                                        <span>{iso}</span>
                                        {units[iso] && <small className="text-muted">({units[iso]})</small>}
                                        {sortConfig.key === iso && (
                                            <span className="sort-arrow">{sortConfig.dir === 'asc' ? '↑' : '↓'}</span>
                                        )}
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {filteredSamples.map((sample, idx) => {
                            const rowCls = `row-${sample.type}`;
                            const badge = TYPE_BADGE[sample.type] || TYPE_BADGE.unknown;
                            return (
                                <tr key={sample.id + idx} className={rowCls}>
                                    <td className="col-sticky col-idx text-muted text-mono">{idx + 1}</td>
                                    <td className="col-sticky col-label">
                                        <div className="sample-label" title={sample.label}>{sample.label}</div>
                                    </td>
                                    <td className="col-sticky col-type">
                                        <span className={`badge ${badge.cls}`}>{badge.label}</span>
                                    </td>
                                    <td className="col-numeric text-mono text-secondary">
                                        {sample.dilutionFactor !== 1 ? `1:${sample.dilutionFactor}` : '—'}
                                    </td>
                                    {visibleAnalytes.map(iso => {
                                        const analyte = sample.analytes[iso];
                                        const val = getCellValue(analyte, dataMode);
                                        return (
                                            <td key={iso} className="col-numeric text-mono">
                                                {formatValue(val, dataMode)}
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
