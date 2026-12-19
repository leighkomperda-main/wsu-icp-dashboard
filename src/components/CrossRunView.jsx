import { useState, useMemo, useEffect, useRef } from 'react';
import Plot from 'plotly.js-dist-min';
import { linearRegression } from '../parsers/icpParser';
import { exportComparisonToExcel } from '../utils/excelExport';
import '../styles/CrossRunView.css';

// Distinct colors for up to 8 runs
const RUN_COLORS = ['#388bfd', '#39d353', '#d29922', '#f85149', '#bc8cff', '#58a6ff', '#3fb950', '#e3b341'];

// ─── Cross-Run Calibration Overlay ──────────────────────────────────────────

function MultiRunCalibration({ runs }) {
    const plotRef = useRef(null);
    const [selectedIso, setSelectedIso] = useState('');

    // Get all analytes shared across runs
    const sharedAnalytes = useMemo(() => {
        if (!runs.length) return [];
        const sets = runs.map(r => new Set(r.analytes));
        return runs[0].analytes.filter(iso => sets.every(s => s.has(iso)));
    }, [runs]);

    useEffect(() => {
        if (sharedAnalytes.length && !selectedIso) setSelectedIso(sharedAnalytes[0]);
    }, [sharedAnalytes, selectedIso]);

    useEffect(() => {
        if (!plotRef.current || !selectedIso) return;

        const traces = [];
        runs.forEach((run, ri) => {
            const color = RUN_COLORS[ri % RUN_COLORS.length];
            const stds = run.standards;
            const pts = stds.map(s => ({
                x: s.analytes[selectedIso]?.extCalConc,
                y: s.analytes[selectedIso]?.rawCPSAvg,
                label: s.label,
            })).filter(p => p.x != null && p.y != null);

            if (pts.length < 2) return;
            const reg = linearRegression(pts);
            const xMax = Math.max(...pts.map(p => p.x)) * 1.1;

            // Points
            traces.push({
                x: pts.map(p => p.x), y: pts.map(p => p.y),
                type: 'scatter', mode: 'markers',
                marker: { color, size: 8, opacity: 0.85 },
                name: run.filename.replace(/\.[^.]+$/, ''),
                text: pts.map(p => `${run.filename}: ${p.label}`),
                hovertemplate: '<b>%{text}</b><br>%{x:.4f} → %{y:,.0f} cps<extra></extra>',
            });

            // Regression line
            traces.push({
                x: [0, xMax], y: [reg.intercept, reg.slope * xMax + reg.intercept],
                type: 'scatter', mode: 'lines',
                line: { color, width: 1.5, dash: 'solid' },
                showlegend: false, hoverinfo: 'skip',
            });
        });

        Plot.react(plotRef.current, traces, {
            paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
            font: { color: '#8b949e', family: 'Inter, sans-serif', size: 12 },
            margin: { t: 20, r: 20, b: 60, l: 80 },
            xaxis: { title: { text: 'Concentration', standoff: 8 }, gridcolor: '#21262d', zerolinecolor: '#30363d' },
            yaxis: { title: { text: 'Signal (cps)', standoff: 8 }, gridcolor: '#21262d', zerolinecolor: '#30363d' },
            legend: { bgcolor: 'rgba(0,0,0,0.3)', bordercolor: '#30363d', borderwidth: 1 },
        }, { responsive: true, displayModeBar: false });
    }, [runs, selectedIso]);

    return (
        <div className="card-elevated cr-card">
            <div className="cr-card-header">
                <div className="cr-card-title">Calibration Curve Overlay</div>
                <select className="input" value={selectedIso} onChange={e => setSelectedIso(e.target.value)} style={{ width: 200 }}>
                    {sharedAnalytes.map(iso => <option key={iso} value={iso}>{iso}</option>)}
                </select>
            </div>
            {sharedAnalytes.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem' }}>
                    <p>No analytes shared across all loaded runs</p>
                </div>
            ) : (
                <div ref={plotRef} style={{ height: 320, width: '100%' }} />
            )}
        </div>
    );
}

// ─── Cross-Run Sample Comparison Table ───────────────────────────────────────

function CrossRunSampleTable({ runs, analytes }) {
    const [selectedIso, setSelectedIso] = useState('');

    const allAnalytes = useMemo(() => {
        const s = new Set();
        runs.forEach(r => r.analytes.forEach(a => s.add(a)));
        return Array.from(s);
    }, [runs]);

    useEffect(() => {
        if (allAnalytes.length && !selectedIso) setSelectedIso(allAnalytes[0]);
    }, [allAnalytes, selectedIso]);

    // Get all unique sample labels across runs (unknowns only)
    const allLabels = useMemo(() => {
        const s = new Set();
        runs.forEach(r => r.unknowns.forEach(smp => s.add(smp.label)));
        return Array.from(s).sort();
    }, [runs]);

    if (!allLabels.length) return (
        <div className="empty-state" style={{ padding: '2rem' }}>
            <p>No unknown samples found across these runs</p>
        </div>
    );

    return (
        <div className="card-elevated cr-card">
            <div className="cr-card-header">
                <div className="cr-card-title">Sample Comparison — Concentrations</div>
                <select className="input" value={selectedIso} onChange={e => setSelectedIso(e.target.value)} style={{ width: 200 }}>
                    {allAnalytes.map(iso => <option key={iso} value={iso}>{iso}</option>)}
                </select>
            </div>
            <div className="cr-table-scroll">
                <table className="data-table">
                    <thead>
                        <tr>
                            <th>Sample</th>
                            {runs.map((r, ri) => (
                                <th key={r.id} className="col-numeric" style={{ color: RUN_COLORS[ri % RUN_COLORS.length] }}>
                                    <div style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}
                                        title={r.filename}>
                                        {r.filename.replace(/\.[^.]+$/, '')}
                                    </div>
                                    <div className="text-muted" style={{ fontWeight: 400, fontSize: '0.68rem' }}>
                                        {r.modes.join('/')} · {r.units[selectedIso] || 'ppb'}
                                    </div>
                                </th>
                            ))}
                            {runs.length >= 2 && <th className="col-numeric">Δ (%)</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {allLabels.map(lbl => {
                            const vals = runs.map(r => {
                                const s = r.unknowns.find(x => x.label === lbl) ?? r.samples.find(x => x.label === lbl);
                                return s?.analytes[selectedIso]?.extCalConc ?? s?.analytes[selectedIso]?.rawCPSAvg ?? null;
                            });
                            const numVals = vals.filter(v => v !== null);
                            const pctDiff = (numVals.length === 2 && numVals[0] !== 0)
                                ? ((numVals[1] - numVals[0]) / Math.abs(numVals[0])) * 100
                                : null;
                            return (
                                <tr key={lbl}>
                                    <td style={{ fontWeight: 500 }}>{lbl}</td>
                                    {vals.map((v, ri) => (
                                        <td key={ri} className="col-numeric text-mono">
                                            {v != null ? (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(3) : v.toFixed(4)) : <span className="text-muted">—</span>}
                                        </td>
                                    ))}
                                    {runs.length >= 2 && (
                                        <td className={`col-numeric text-mono ${pctDiff != null ? (Math.abs(pctDiff) > 20 ? 'text-danger' : Math.abs(pctDiff) > 10 ? 'text-warning' : 'text-success') : ''}`}>
                                            {pctDiff != null ? `${pctDiff > 0 ? '+' : ''}${pctDiff.toFixed(1)}%` : '—'}
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ─── Cross-Run Standard Recovery Trend ───────────────────────────────────────

function StandardRecoveryTrend({ runs }) {
    const plotRef = useRef(null);
    const [selectedIso, setSelectedIso] = useState('');

    const allAnalytes = useMemo(() => {
        const s = new Set();
        runs.forEach(r => r.analytes.forEach(a => s.add(a)));
        return Array.from(s);
    }, [runs]);

    useEffect(() => {
        if (allAnalytes.length && !selectedIso) setSelectedIso(allAnalytes[0]);
    }, [allAnalytes, selectedIso]);

    useEffect(() => {
        if (!plotRef.current || !selectedIso) return;

        const traces = runs.map((run, ri) => {
            const color = RUN_COLORS[ri % RUN_COLORS.length];
            const pts = run.standards.map(std => {
                const d = std.analytes[selectedIso];
                if (!d?.extCalConc) return null;
                // Simple % recovery: measured vs first non-zero standard as reference
                return { label: std.label, val: d.extCalConc };
            }).filter(Boolean);

            if (pts.length < 2) return null;
            const ref = pts[0].val;
            const pcts = pts.map(p => ((p.val - ref) / Math.abs(ref)) * 100);

            return {
                x: pts.map(p => p.label),
                y: pcts,
                type: 'scatter', mode: 'lines+markers',
                line: { color, width: 2 },
                marker: { size: 7, color },
                name: run.filename.replace(/\.[^.]+$/, ''),
                hovertemplate: '<b>%{x}</b><br>%{y:.1f}% vs. Std 1<extra></extra>',
            };
        }).filter(Boolean);

        Plot.react(plotRef.current, traces, {
            paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
            font: { color: '#8b949e', family: 'Inter, sans-serif', size: 11 },
            margin: { t: 20, r: 20, b: 80, l: 70 },
            xaxis: { gridcolor: '#21262d', tickangle: -35, automargin: true },
            yaxis: { title: { text: '% vs. Std 1', standoff: 8 }, gridcolor: '#21262d', zerolinecolor: '#484f58' },
            shapes: [
                {
                    type: 'rect', x0: 0, x1: 1, y0: -10, y1: 10, xref: 'paper',
                    fillcolor: 'rgba(57,211,83,0.06)', line: { width: 0 }
                },
            ],
            legend: { bgcolor: 'rgba(0,0,0,0.3)', bordercolor: '#30363d', borderwidth: 1 },
        }, { responsive: true, displayModeBar: false });
    }, [runs, selectedIso]);

    return (
        <div className="card-elevated cr-card">
            <div className="cr-card-header">
                <div className="cr-card-title">Cross-Run Standard Trend</div>
                <select className="input" value={selectedIso} onChange={e => setSelectedIso(e.target.value)} style={{ width: 200 }}>
                    {allAnalytes.map(iso => <option key={iso} value={iso}>{iso}</option>)}
                </select>
            </div>
            <div ref={plotRef} style={{ height: 260, width: '100%' }} />
        </div>
    );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CrossRunView({ runs }) {
    const allLabels = useMemo(() => {
        const s = new Set();
        runs.forEach(r => r.unknowns.forEach(x => s.add(x.label)));
        return Array.from(s).sort();
    }, [runs]);

    const allAnalytes = useMemo(() => {
        const s = new Set();
        runs.forEach(r => r.analytes.forEach(a => s.add(a)));
        return Array.from(s);
    }, [runs]);

    const handleExport = () => exportComparisonToExcel(runs, allLabels, allAnalytes);

    return (
        <div className="cr-container">
            {/* Header bar */}
            <div className="cr-header-bar">
                <div className="flex items-center gap-3">
                    <div className="text-primary" style={{ fontWeight: 600 }}>
                        Comparing {runs.length} runs
                    </div>
                    <div className="flex gap-2">
                        {runs.map((r, i) => (
                            <span key={r.id} className="badge" style={{
                                background: `${RUN_COLORS[i % RUN_COLORS.length]}22`,
                                color: RUN_COLORS[i % RUN_COLORS.length],
                                border: `1px solid ${RUN_COLORS[i % RUN_COLORS.length]}55`,
                            }}>
                                {r.filename.replace(/\.[^.]+$/, '').slice(0, 30)}
                            </span>
                        ))}
                    </div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={handleExport}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    Export Comparison
                </button>
            </div>

            {/* Content */}
            <div className="cr-layout">
                <MultiRunCalibration runs={runs} />
                <CrossRunSampleTable runs={runs} analytes={allAnalytes} />
                {runs.some(r => r.standards.length > 1) && <StandardRecoveryTrend runs={runs} />}
            </div>
        </div>
    );
}
