import { useState, useMemo, useEffect, useRef } from 'react';
import Plot from 'plotly.js-dist-min';
import { linearRegression, calculateLOD } from '../parsers/icpParser';
import '../styles/CalibrationPlot.css';

export default function CalibrationPlot({ run }) {
    const [selectedIsotope, setSelectedIsotope] = useState('');
    const [excludedIds, setExcludedIds] = useState(new Set());
    const plotRef = useRef(null);
    const residRef = useRef(null);

    // Set default isotope when run changes
    useEffect(() => {
        if (run?.analytes?.length) {
            setSelectedIsotope(run.analytes[0]);
            setExcludedIds(new Set());
        }
    }, [run]);

    // Build calibration data for selected isotope
    const calData = useMemo(() => {
        if (!run || !selectedIsotope) return null;

        const standards = run.standards.filter(s => !excludedIds.has(s.id));
        const allStds = run.standards;

        const points = standards.map(s => ({
            id: s.id,
            label: s.label,
            x: s.analytes[selectedIsotope]?.extCalConc ?? null,
            y: s.analytes[selectedIsotope]?.rawCPSAvg ?? null,
        })).filter(p => p.x !== null && p.y !== null && !isNaN(p.x) && !isNaN(p.y));

        const allPoints = allStds.map(s => ({
            id: s.id,
            label: s.label,
            x: s.analytes[selectedIsotope]?.extCalConc ?? null,
            y: s.analytes[selectedIsotope]?.rawCPSAvg ?? null,
        })).filter(p => p.x !== null && p.y !== null);

        if (points.length < 2) return { points, allPoints, regression: null };
        const regression = linearRegression(points);

        // Blank-based LOD/LOQ
        const blankCPS = run.blanks
            .map(b => b.analytes[selectedIsotope]?.rawCPSAvg)
            .filter(v => v != null && !isNaN(v));
        const lod = calculateLOD(blankCPS, regression.slope);

        return { points, allPoints, regression, lod };
    }, [run, selectedIsotope, excludedIds]);

    // Render plots
    useEffect(() => {
        if (!plotRef.current || !calData?.regression) return;

        const { points, allPoints, regression, lod } = calData;
        const excluded = allPoints.filter(p => excludedIds.has(p.id));
        const included = points;

        const xMin = 0;
        const xMax = Math.max(...allPoints.map(p => p.x)) * 1.1;
        const lineX = [xMin, xMax];
        const lineY = lineX.map(x => regression.slope * x + regression.intercept);

        // Residuals
        const residuals = included.map(p => ({
            x: p.label,
            y: ((p.y - (regression.slope * p.x + regression.intercept)) / p.y) * 100,
            label: p.label,
        }));

        // Main calibration plot
        const traces = [
            // Regression line
            {
                x: lineX, y: lineY,
                type: 'scatter', mode: 'lines',
                line: { color: '#388bfd', width: 2 },
                name: `Fit (R²=${regression.r2.toFixed(4)})`,
                showlegend: true,
            },
            // Included points
            {
                x: included.map(p => p.x),
                y: included.map(p => p.y),
                type: 'scatter', mode: 'markers',
                marker: { color: '#388bfd', size: 9, line: { color: '#fff', width: 1.5 } },
                text: included.map(p => p.label),
                hovertemplate: '<b>%{text}</b><br>Conc: %{x:.4f}<br>CPS: %{y:,.0f}<extra></extra>',
                name: 'Calibration Std.',
            },
            // Excluded points
            ...(excluded.length ? [{
                x: excluded.map(p => p.x),
                y: excluded.map(p => p.y),
                type: 'scatter', mode: 'markers',
                marker: { color: '#f85149', size: 9, symbol: 'x', line: { color: '#f85149', width: 2 } },
                text: excluded.map(p => p.label),
                hovertemplate: '<b>%{text}</b> (excluded)<extra></extra>',
                name: 'Excluded',
            }] : []),
            // LOD line
            ...(lod?.lod ? [{
                x: [lod.lod, lod.lod],
                y: [0, Math.max(...included.map(p => p.y))],
                type: 'scatter', mode: 'lines',
                line: { color: '#d29922', width: 1.5, dash: 'dash' },
                name: `LOD: ${lod.lod.toExponential(2)}`,
            }] : []),
        ];

        const layout = {
            paper_bgcolor: 'transparent',
            plot_bgcolor: 'rgba(13,17,23,0)',
            font: { color: '#8b949e', family: 'Inter, sans-serif', size: 12 },
            margin: { t: 30, r: 20, b: 50, l: 80 },
            xaxis: {
                title: { text: `Concentration (${run.units[selectedIsotope] || 'ppb'})`, standoff: 8 },
                gridcolor: '#21262d', zerolinecolor: '#30363d',
            },
            yaxis: {
                title: { text: 'Signal (cps)', standoff: 8 },
                gridcolor: '#21262d', zerolinecolor: '#30363d',
            },
            legend: { bgcolor: 'rgba(0,0,0,0.3)', bordercolor: '#30363d', borderwidth: 1 },
            annotations: [{
                x: 0.02, y: 0.97,
                xref: 'paper', yref: 'paper',
                text: `y = ${regression.slope.toExponential(3)}x + ${regression.intercept.toExponential(3)}<br>R² = ${regression.r2.toFixed(5)}`,
                showarrow: false,
                font: { size: 11, color: '#e6edf3', family: 'JetBrains Mono, monospace' },
                align: 'left',
                bgcolor: 'rgba(22,27,34,0.85)',
                bordercolor: '#30363d', borderwidth: 1,
                borderpad: 6,
            }],
        };

        Plot.react(plotRef.current, traces, layout, { responsive: true, displayModeBar: false });

        // Residuals plot
        if (residRef.current) {
            const residTraces = [{
                x: residuals.map(r => r.x),
                y: residuals.map(r => r.y),
                type: 'bar',
                marker: {
                    color: residuals.map(r => Math.abs(r.y) > 10 ? '#f85149' : Math.abs(r.y) > 5 ? '#d29922' : '#388bfd'),
                },
                text: residuals.map(r => `${r.y.toFixed(2)}%`),
                textposition: 'auto',
                hovertemplate: '<b>%{x}</b><br>Residual: %{y:.2f}%<extra></extra>',
            }];

            const residLayout = {
                paper_bgcolor: 'transparent',
                plot_bgcolor: 'rgba(13,17,23,0)',
                font: { color: '#8b949e', family: 'Inter, sans-serif', size: 11 },
                margin: { t: 10, r: 20, b: 80, l: 60 },
                xaxis: { gridcolor: '#21262d', tickangle: -35, automargin: true },
                yaxis: { title: { text: '% Residual', standoff: 8 }, gridcolor: '#21262d', zerolinecolor: '#484f58' },
                shapes: [
                    {
                        type: 'line', x0: -0.5, x1: residuals.length - 0.5, y0: 10, y1: 10,
                        line: { color: '#d29922', dash: 'dash', width: 1 }
                    },
                    {
                        type: 'line', x0: -0.5, x1: residuals.length - 0.5, y0: -10, y1: -10,
                        line: { color: '#d29922', dash: 'dash', width: 1 }
                    },
                ],
            };

            Plot.react(residRef.current, residTraces, residLayout, { responsive: true, displayModeBar: false });
        }
    }, [calData, selectedIsotope, run, excludedIds]);

    const toggleExclude = (id) => {
        setExcludedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    if (!run) return (
        <div className="empty-state" style={{ padding: '4rem' }}>
            <h3>No run selected</h3>
            <p>Load a file to view calibration curves</p>
        </div>
    );

    if (!run.standards.length) return (
        <div className="empty-state" style={{ padding: '4rem' }}>
            <h3>No calibration standards found</h3>
            <p>This run may not contain external calibration data</p>
        </div>
    );

    return (
        <div className="cal-container">
            {/* Controls */}
            <div className="cal-toolbar">
                <div className="flex items-center gap-3">
                    <label className="text-secondary" style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>Analyte:</label>
                    <select className="input" value={selectedIsotope} onChange={e => { setSelectedIsotope(e.target.value); setExcludedIds(new Set()); }} style={{ width: 180 }}>
                        {run.analytes.map(iso => (
                            <option key={iso} value={iso}>{iso}</option>
                        ))}
                    </select>
                </div>

                {calData?.regression && (
                    <div className="cal-stats">
                        <div className="stat-item">
                            <span className="stat-label">R²</span>
                            <span className={`stat-value text-mono ${calData.regression.r2 >= 0.999 ? 'text-success' : calData.regression.r2 >= 0.99 ? 'text-warning' : 'text-danger'}`}>
                                {calData.regression.r2.toFixed(5)}
                            </span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-label">Slope</span>
                            <span className="stat-value text-mono">{calData.regression.slope.toExponential(3)}</span>
                        </div>
                        <div className="stat-item">
                            <span className="stat-label">Intercept</span>
                            <span className="stat-value text-mono">{calData.regression.intercept.toExponential(3)}</span>
                        </div>
                        {calData.lod?.lod && (
                            <div className="stat-item">
                                <span className="stat-label">LOD</span>
                                <span className="stat-value text-mono text-warning">{calData.lod.lod.toExponential(2)} {run.units[selectedIsotope] || 'ppb'}</span>
                            </div>
                        )}
                        {calData.lod?.loq && (
                            <div className="stat-item">
                                <span className="stat-label">LOQ</span>
                                <span className="stat-value text-mono text-warning">{calData.lod.loq.toExponential(2)} {run.units[selectedIsotope] || 'ppb'}</span>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="cal-layout">
                {/* Plots column */}
                <div className="cal-plots">
                    <div className="card-elevated cal-plot-card">
                        <div className="cal-plot-title">Calibration Curve — {selectedIsotope}</div>
                        <div ref={plotRef} style={{ height: 340, width: '100%' }} />
                    </div>
                    <div className="card-elevated cal-plot-card">
                        <div className="cal-plot-title">% Residuals</div>
                        <div ref={residRef} style={{ height: 180, width: '100%' }} />
                    </div>
                </div>

                {/* Standards table */}
                <div className="card-elevated cal-std-table-card">
                    <div className="cal-plot-title">Standards — Click to Exclude</div>
                    <div className="cal-std-table-scroll">
                        <table className="data-table" style={{ width: '100%' }}>
                            <thead>
                                <tr>
                                    <th>Standard</th>
                                    <th className="col-numeric">Conc.</th>
                                    <th className="col-numeric">cps avg</th>
                                    <th className="col-numeric">% Resid.</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {run.standards.map(std => {
                                    const x = std.analytes[selectedIsotope]?.extCalConc;
                                    const y = std.analytes[selectedIsotope]?.rawCPSAvg;
                                    const isExcluded = excludedIds.has(std.id);
                                    const predicted = calData?.regression ? calData.regression.slope * x + calData.regression.intercept : null;
                                    const residPct = (predicted && y) ? ((y - predicted) / y * 100) : null;
                                    return (
                                        <tr key={std.id} className={isExcluded ? 'excluded-row' : ''} onClick={() => toggleExclude(std.id)}>
                                            <td style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis' }}>{std.label}</td>
                                            <td className="col-numeric text-mono">{x != null ? x.toFixed(4) : '—'}</td>
                                            <td className="col-numeric text-mono">{y != null ? y.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—'}</td>
                                            <td className={`col-numeric text-mono ${residPct != null ? (Math.abs(residPct) > 10 ? 'text-danger' : Math.abs(residPct) > 5 ? 'text-warning' : 'text-success') : ''}`}>
                                                {residPct != null ? `${residPct.toFixed(2)}%` : '—'}
                                            </td>
                                            <td>
                                                <span className={`badge ${isExcluded ? 'badge-red' : 'badge-gray'}`} style={{ cursor: 'pointer' }}>
                                                    {isExcluded ? 'Excl.' : 'Incl.'}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
