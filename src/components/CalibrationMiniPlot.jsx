import { useEffect, useRef, useState, useMemo } from 'react';
import Plot from 'plotly.js-dist-min';
import { linearRegression, calculateLOD } from '../parsers/icpParser';
import '../styles/CalibrationMiniPlot.css';

export default function CalibrationMiniPlot({ run, isotope, onRemove }) {
    const plotRef = useRef(null);
    const [excluded, setExcluded] = useState(new Set());

    const calData = useMemo(() => {
        if (!run || !isotope) return null;
        const stds = run.standards;

        const allPts = stds.map(s => ({
            id: s.id,
            label: s.label,
            x: s.analytes[isotope]?.extCalConc ?? null,
            y: s.analytes[isotope]?.rawCPSAvg ?? null,
        })).filter(p => p.x !== null && p.y !== null && !isNaN(p.x) && !isNaN(p.y));

        const inclPts = allPts.filter(p => !excluded.has(p.id));
        const regression = inclPts.length >= 2 ? linearRegression(inclPts) : null;

        const blankCPS = (run.blanks ?? [])
            .map(b => b.analytes[isotope]?.rawCPSAvg)
            .filter(v => v != null && !isNaN(v));
        const lod = regression ? calculateLOD(blankCPS, regression.slope) : { lod: null, loq: null };

        return { allPts, inclPts, regression, lod };
    }, [run, isotope, excluded]);

    useEffect(() => {
        if (!plotRef.current || !calData?.regression) return;
        const { allPts, inclPts, regression, lod } = calData;

        const excl = allPts.filter(p => excluded.has(p.id));
        const xMax = Math.max(...allPts.map(p => p.x)) * 1.1 || 1;
        const lineX = [0, xMax];
        const lineY = lineX.map(x => regression.slope * x + regression.intercept);

        const traces = [
            {
                x: lineX, y: lineY, type: 'scatter', mode: 'lines',
                line: { color: '#388bfd', width: 1.5 }, showlegend: false, hoverinfo: 'skip'
            },
            {
                x: inclPts.map(p => p.x), y: inclPts.map(p => p.y),
                type: 'scatter', mode: 'markers',
                marker: { color: '#388bfd', size: 7, line: { color: '#fff', width: 1 } },
                text: inclPts.map(p => p.label),
                hovertemplate: '<b>%{text}</b><br>%{x:.3f} → %{y:,.0f} cps<extra></extra>',
                showlegend: false
            },
            ...(excl.length ? [{
                x: excl.map(p => p.x), y: excl.map(p => p.y),
                type: 'scatter', mode: 'markers',
                marker: { color: '#f85149', size: 7, symbol: 'x' },
                hoverinfo: 'skip', showlegend: false
            }] : []),
        ];

        const layout = {
            paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
            font: { color: '#8b949e', family: 'Inter, sans-serif', size: 10 },
            margin: { t: 10, r: 10, b: 40, l: 55 },
            xaxis: {
                gridcolor: '#21262d', zerolinecolor: '#30363d',
                title: { text: run.units[isotope] || 'ppb', standoff: 4 }
            },
            yaxis: {
                gridcolor: '#21262d', zerolinecolor: '#30363d',
                title: { text: 'cps', standoff: 4 }
            },
        };

        Plot.react(plotRef.current, traces, layout, { responsive: true, displayModeBar: false });
    }, [calData, excluded, run, isotope]);

    const toggleExclude = (id) => setExcluded(prev => {
        const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
    });

    const r2 = calData?.regression?.r2;

    return (
        <div className="mini-plot-card">
            <div className="mini-plot-header">
                <div className="flex items-center gap-2">
                    <span className="mini-isotope">{isotope}</span>
                    {r2 != null && (
                        <span className={`badge badge-sm ${r2 >= 0.999 ? 'badge-teal' : r2 >= 0.99 ? 'badge-amber' : 'badge-red'}`}>
                            R²={r2.toFixed(4)}
                        </span>
                    )}
                    {calData?.lod?.lod != null && (
                        <span className="badge badge-gray badge-sm">
                            LOD:{calData.lod.lod.toExponential(1)}
                        </span>
                    )}
                </div>
                <button className="mini-close" onClick={onRemove} title="Remove">×</button>
            </div>

            {!calData?.regression ? (
                <div className="mini-no-data">Not enough standards</div>
            ) : (
                <>
                    <div ref={plotRef} style={{ height: 160, width: '100%' }} />
                    <div className="mini-std-list">
                        {calData.allPts.map(p => {
                            const isExcl = excluded.has(p.id);
                            const predicted = calData.regression.slope * p.x + calData.regression.intercept;
                            const resid = p.y ? ((p.y - predicted) / p.y * 100) : null;
                            return (
                                <button
                                    key={p.id}
                                    className={`mini-std-chip ${isExcl ? 'excl' : ''} ${resid != null && Math.abs(resid) > 10 ? 'warn' : ''}`}
                                    onClick={() => toggleExclude(p.id)}
                                    title={resid != null ? `${resid.toFixed(1)}% residual — click to ${isExcl ? 'include' : 'exclude'}` : ''}
                                >
                                    {p.label}
                                    {resid != null && <span className="chip-resid">{resid.toFixed(1)}%</span>}
                                </button>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
}
