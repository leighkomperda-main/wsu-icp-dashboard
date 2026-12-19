import { useMemo, useEffect, useRef } from 'react';
import Plot from 'plotly.js-dist-min';
import { linearRegression } from '../parsers/icpParser';
import '../styles/QCPanel.css';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function recoveryClass(pct) {
    if (pct === null) return '';
    const abs = Math.abs(pct);
    if (abs <= 5) return 'text-success';
    if (abs <= 10) return 'text-warning';
    return 'text-danger';
}

function recoveryBg(pct) {
    if (pct === null) return '';
    const abs = Math.abs(pct);
    if (abs <= 5) return 'cell-good';
    if (abs <= 10) return 'cell-warn';
    return 'cell-bad';
}

/**
 * Back-calculate nominal concentration for a standard from the caliration curve.
 * Approach: use the regression of ALL OTHER standards (leave-one-out)
 * to predict what this standard's conc should be given its cps signal.
 * % recovery = (back-calc conc / nominal) × 100
 *
 * For XLS files we use extCalConc directly as the measured conc.
 * Nominal is parsed from the label when possible.
 */
function computeRecovery(stdSample, allStandards, isotope, regression) {
    const d = stdSample.analytes[isotope];
    if (!d) return { measured: null, nominal: null, pct: null };

    // For XLS files: extCalConc is measured, parse nominal from label
    const fromXLS = stdSample.sourceFormat === 'xls';

    if (fromXLS) {
        const measured = d.extCalConc;
        const nominal = parseNominalFromLabel(stdSample.label);
        const pct = (measured != null && nominal != null && nominal !== 0)
            ? ((measured - nominal) / nominal) * 100
            : null;
        return { measured, nominal, pct };
    }

    // For XML/XLSX: use back-calculated conc from the calibration curve
    // extCalConc is the measured (calibrated) concentration from Qtegra
    // We don't have nominal stored, so compute it from regression: x = (y - b) / m
    const cps = d.rawCPSAvg;
    if (!regression || !cps) return { measured: d.extCalConc, nominal: null, pct: null };

    const backCalc = (cps - regression.intercept) / regression.slope;

    // Leave-one-out regression for this standard
    const otherPts = allStandards
        .filter(s => s.id !== stdSample.id)
        .map(s => ({
            x: s.analytes[isotope]?.extCalConc,
            y: s.analytes[isotope]?.rawCPSAvg,
        }))
        .filter(p => p.x != null && p.y != null && !isNaN(p.x) && !isNaN(p.y));

    if (otherPts.length < 2) return { measured: d.extCalConc, nominal: null, pct: null };

    const looCurve = linearRegression(otherPts);
    const looConc = looCurve.slope !== 0 ? (cps - looCurve.intercept) / looCurve.slope : null;
    const nomConc = d.extCalConc; // use Qtegra's own calibrated value as "nominal"

    const pct = (looConc != null && nomConc != null && nomConc !== 0)
        ? ((looConc - nomConc) / nomConc) * 100
        : null;

    return { measured: looConc, nominal: nomConc, pct };
}

function parseNominalFromLabel(label) {
    // e.g. "Standard 5 100 ppt" → 0.1, "BL_1_2 10 ppb" → 10
    const pptMatch = label.match(/(\d+(?:\.\d+)?)\s*ppt/i);
    if (pptMatch) return parseFloat(pptMatch[1]) / 1000;
    const ppbMatch = label.match(/(\d+(?:\.\d+)?)\s*ppb/i);
    if (ppbMatch) return parseFloat(ppbMatch[1]);
    const ppmMatch = label.match(/(\d+(?:\.\d+)?)\s*ppm/i);
    if (ppmMatch) return parseFloat(ppmMatch[1]) * 1000;
    return null;
}

// ─── IS Drift Plot ───────────────────────────────────────────────────────────

function ISDriftChart({ run }) {
    const plotRef = useRef(null);

    // Auto-detect internal standard isotopes (typically Rh, Re, Ir, In, Bi, Lu)
    const IS_PATTERN = /\b(Rh|Re|Ir|In|Bi|Lu|103|185|193|115|209|175)\b/i;
    const isAnalytes = run.analytes.filter(a => IS_PATTERN.test(a));
    const analyte = isAnalytes[0] ?? null;

    const driftData = useMemo(() => {
        if (!analyte || !run.samples) return null;
        return run.samples
            .map((s, i) => ({
                idx: i,
                label: s.label,
                cps: s.analytes[analyte]?.rawCPSAvg ?? null,
            }))
            .filter(d => d.cps !== null);
    }, [analyte, run]);

    useEffect(() => {
        if (!plotRef.current || !driftData?.length) return;
        const mean = driftData.reduce((a, b) => a + b.cps, 0) / driftData.length;
        const pcts = driftData.map(d => ((d.cps - mean) / mean) * 100);

        Plot.react(plotRef.current, [
            {
                x: driftData.map(d => d.label),
                y: driftData.map(d => d.cps),
                type: 'scatter', mode: 'lines+markers',
                line: { color: '#388bfd', width: 2 },
                marker: { size: 6, color: pcts.map(p => Math.abs(p) > 20 ? '#f85149' : Math.abs(p) > 10 ? '#d29922' : '#388bfd') },
                name: analyte,
                hovertemplate: '<b>%{x}</b><br>%{y:,.0f} cps<extra></extra>',
            },
            // Mean reference line
            {
                x: [driftData[0].label, driftData[driftData.length - 1].label],
                y: [mean, mean],
                type: 'scatter', mode: 'lines',
                line: { color: '#484f58', width: 1, dash: 'dash' },
                name: 'Mean', hoverinfo: 'skip',
            },
        ], {
            paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
            font: { color: '#8b949e', family: 'Inter, sans-serif', size: 11 },
            margin: { t: 10, r: 20, b: 80, l: 80 },
            xaxis: { gridcolor: '#21262d', tickangle: -40, automargin: true },
            yaxis: { title: { text: 'cps', standoff: 8 }, gridcolor: '#21262d' },
            legend: { bgcolor: 'rgba(0,0,0,0.3)', bordercolor: '#30363d', borderwidth: 1 },
        }, { responsive: true, displayModeBar: false });
    }, [driftData, analyte]);

    if (!analyte) return (
        <div className="empty-state" style={{ padding: '1.5rem' }}>
            <p style={{ fontSize: '0.82rem' }}>No internal standard (Rh, Re, Ir, In, Bi, Lu) detected in this run</p>
        </div>
    );

    return (
        <div>
            <div className="qc-card-subtitle">IS: {analyte} · Drift across {driftData?.length} samples</div>
            <div ref={plotRef} style={{ height: 220, width: '100%' }} />
        </div>
    );
}

// ─── LOD Table ───────────────────────────────────────────────────────────────

function LODTable({ run }) {
    const lodData = useMemo(() => {
        if (!run?.blanks?.length || !run?.standards?.length) return [];
        return run.analytes.map(iso => {
            const blankVals = run.blanks.map(b => b.analytes[iso]?.rawCPSAvg).filter(v => v != null);
            if (!blankVals.length) return { iso, lod: null, loq: null, unit: run.units[iso] };

            const pts = run.standards.map(s => ({
                x: s.analytes[iso]?.extCalConc,
                y: s.analytes[iso]?.rawCPSAvg,
            })).filter(p => p.x != null && p.y != null);

            if (pts.length < 2) return { iso, lod: null, loq: null, unit: run.units[iso] };
            const reg = linearRegression(pts);
            const mean = blankVals.reduce((a, b) => a + b, 0) / blankVals.length;
            const variance = blankVals.reduce((a, b) => a + (b - mean) ** 2, 0) / blankVals.length;
            const std = Math.sqrt(variance);
            return {
                iso,
                lod: reg.slope ? (3 * std) / reg.slope : null,
                loq: reg.slope ? (10 * std) / reg.slope : null,
                unit: run.units[iso] || 'ppb',
            };
        });
    }, [run]);

    if (!lodData.length) return <div className="empty-state" style={{ padding: '1rem' }}><p>Load a file with blanks and standards to calculate LOD/LOQ</p></div>;

    return (
        <div className="qc-table-scroll">
            <table className="data-table">
                <thead>
                    <tr>
                        <th>Analyte</th>
                        <th className="col-numeric">Unit</th>
                        <th className="col-numeric">LOD (3σ)</th>
                        <th className="col-numeric">LOQ (10σ)</th>
                    </tr>
                </thead>
                <tbody>
                    {lodData.map(({ iso, lod, loq, unit }) => (
                        <tr key={iso}>
                            <td className="text-mono" style={{ fontWeight: 600 }}>{iso}</td>
                            <td className="col-numeric text-muted">{unit}</td>
                            <td className="col-numeric text-mono">{lod != null ? lod.toExponential(3) : '—'}</td>
                            <td className="col-numeric text-mono">{loq != null ? loq.toExponential(3) : '—'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ─── Main QCPanel ─────────────────────────────────────────────────────────────

export default function QCPanel({ run }) {
    const [activeSection, setActiveSection] = [null, () => { }]; // unused placeholder

    const stdRecovery = useMemo(() => {
        if (!run?.standards?.length || !run?.analytes?.length) return null;

        // Compute regression per analyte for back-calc approach (XML/XLSX)
        const regressions = {};
        run.analytes.forEach(iso => {
            const pts = run.standards.map(s => ({
                x: s.analytes[iso]?.extCalConc,
                y: s.analytes[iso]?.rawCPSAvg,
            })).filter(p => p.x != null && p.y != null && !isNaN(p.x) && !isNaN(p.y));
            regressions[iso] = pts.length >= 2 ? linearRegression(pts) : null;
        });

        return run.standards.map(std => ({
            std,
            recoveries: Object.fromEntries(
                run.analytes.map(iso => [iso, computeRecovery(std, run.standards, iso, regressions[iso])])
            ),
        }));
    }, [run]);

    if (!run) return (
        <div className="empty-state" style={{ padding: '4rem' }}>
            <h3>No run selected</h3>
        </div>
    );

    return (
        <div className="qc-container">
            {/* Summary bar */}
            <div className="qc-summary-bar">
                {[
                    ['Standards', run.standards.length],
                    ['Blanks', run.blanks.length],
                    ['Unknowns', run.unknowns.length],
                    ['Analytes', run.analytes.length],
                    ['Method', run.calibrationMethod],
                ].map(([label, val]) => (
                    <div key={label} className="qc-summary-item">
                        <span className="stat-label">{label}</span>
                        <span className="stat-value">{val}</span>
                    </div>
                ))}
            </div>

            <div className="qc-layout">

                {/* ── 1. Standard Recovery Table ── */}
                {stdRecovery && (
                    <div className="card-elevated qc-card">
                        <div className="qc-card-title">Standard Recovery — % Error</div>
                        <div className="qc-card-subtitle text-muted">
                            Green ≤5% · Amber 5–10% · Red &gt;10% · Click column header to sort
                        </div>
                        <div className="qc-table-scroll">
                            <table className="data-table recovery-table">
                                <thead>
                                    <tr>
                                        <th>Standard</th>
                                        {run.analytes.map(iso => (
                                            <th key={iso} className="col-numeric recovery-th">
                                                <div>{iso}</div>
                                                <div className="text-muted" style={{ fontWeight: 400, fontSize: '0.68rem' }}>
                                                    {run.units[iso] || 'ppb'}
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {stdRecovery.map(({ std, recoveries }) => (
                                        <tr key={std.id} className="row-standard">
                                            <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{std.label}</td>
                                            {run.analytes.map(iso => {
                                                const r = recoveries[iso];
                                                return (
                                                    <td key={iso} className={`col-numeric text-mono recovery-cell ${recoveryBg(r.pct)}`}>
                                                        {r.pct != null ? (
                                                            <span className={recoveryClass(r.pct)}>
                                                                {r.pct > 0 ? '+' : ''}{r.pct.toFixed(1)}%
                                                            </span>
                                                        ) : r.measured != null ? (
                                                            <span className="text-muted">{r.measured.toFixed(3)}</span>
                                                        ) : '—'}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* ── 2. IS Drift Chart ── */}
                <div className="card-elevated qc-card">
                    <div className="qc-card-title">Internal Standard Drift</div>
                    <ISDriftChart run={run} />
                </div>

                {/* ── 3. LOD / LOQ Table ── */}
                <div className="card-elevated qc-card">
                    <div className="qc-card-title">Limits of Detection &amp; Quantification</div>
                    <div className="qc-card-subtitle text-muted">3σ blank method (LOD) · 10σ blank method (LOQ)</div>
                    <LODTable run={run} />
                </div>

                {/* ── 4. Blanks ── */}
                {run.blanks.length > 0 && (
                    <div className="card-elevated qc-card">
                        <div className="qc-card-title">Method Blanks</div>
                        <div className="qc-table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>Blank</th>
                                        {run.analytes.map(iso => (
                                            <th key={iso} className="col-numeric">{iso}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {run.blanks.map(b => (
                                        <tr key={b.id} className="row-blank">
                                            <td style={{ fontWeight: 500 }}>{b.label}</td>
                                            {run.analytes.map(iso => {
                                                const avg = b.analytes[iso]?.rawCPSAvg ?? b.analytes[iso]?.extCalConc;
                                                return (
                                                    <td key={iso} className="col-numeric text-mono">
                                                        {avg != null ? avg.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}
