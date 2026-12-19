import { useState, useMemo, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { getPlotlyTheme, RUN_PALETTE } from '../utils/plotlyTheme';
import { exportMultiRunComparisonToExcel } from '../utils/excelExport';
import { IconDownload, IconSparkles, IconUpload } from './Icons';

function normalizeLabel(lbl, fuzzy) {
  const s = String(lbl || '').trim();
  if (!fuzzy) return s;
  return s.toLowerCase().replace(/\s+/g, ' ');
}

function buildBaseAnalyteMap(runs) {
  // Maps baseKey (e.g. "23Na") -> { [runId]: isotopeKeyInRun }
  const map = new Map();
  runs.forEach(r => {
    r.analytes.forEach(iso => {
      const base = r.analyteMeta?.[iso]?.baseKey || iso;
      if (!map.has(base)) map.set(base, {});
      if (!map.get(base)[r.id]) map.get(base)[r.id] = iso;
    });
  });
  return map;
}

export default function MultiRunStudio({
  allRuns,
  selectedRunIds,
  onToggleCompareRun,
  activeView,
  onAddFiles,
  onLoadDemo,
  isDark,
}) {
  const [fuzzyMatch, setFuzzyMatch] = useState(true);

  const selectedRuns = useMemo(
    () => allRuns.filter(r => selectedRunIds.includes(r.id)),
    [allRuns, selectedRunIds]
  );

  const baseMap = useMemo(() => buildBaseAnalyteMap(selectedRuns), [selectedRuns]);
  const sharedBases = useMemo(() => {
    const out = [];
    baseMap.forEach((runMap, base) => {
      if (Object.keys(runMap).length >= 2) out.push(base);
    });
    return out;
  }, [baseMap]);
  const allBases = useMemo(() => Array.from(baseMap.keys()), [baseMap]);

  if (allRuns.length < 2) {
    return (
      <div className="empty-box" style={{ height: '100%' }}>
        <h3>Multi-Run Studio Requires 2+ LabBooks</h3>
        <p style={{ maxWidth: 460 }}>
          Load a second Qtegra export file (e.g. STD mode + KED mode, or two analytical sessions)
          to compare sample concentrations side-by-side, overlay calibration curves, and track instrument drift.
        </p>
        <div className="flex gap-3 wrap" style={{ justifyContent: 'center', marginTop: 6 }}>
          <label className="btn btn-primary">
            <IconUpload size={14} /> Open More Files
            <input
              type="file"
              accept=".xml,.xlsx,.xls,.csv"
              multiple
              onChange={e => {
                if (e.target.files?.length) onAddFiles(e.target.files);
                e.target.value = '';
              }}
              style={{ display: 'none' }}
            />
          </label>
          <button className="btn" onClick={onLoadDemo}>
            <IconSparkles size={14} /> Load Demo Pair (STD + KED)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {/* Shared Multi-Run Header */}
      <div className="q-view-header">
        <div className="flex items-center gap-2 wrap">
          <div className="q-view-title">
            Multi-Run Studio
            <span className="badge badge-blue">{selectedRuns.length} selected</span>
          </div>
          {allRuns.map((r, idx) => {
            const active = selectedRunIds.includes(r.id);
            const color = RUN_PALETTE[idx % RUN_PALETTE.length];
            return (
              <button
                key={r.id}
                className="btn btn-sm"
                onClick={() => onToggleCompareRun(r.id)}
                style={{
                  borderColor: active ? color : undefined,
                  background: active ? `${color}1a` : undefined,
                  color: active ? color : undefined,
                  fontWeight: active ? 600 : 400,
                }}
              >
                <span className="dot" style={{ background: active ? color : 'var(--text-muted)' }} />
                {r.filename.replace(/\.[^.]+$/, '').slice(0, 26)}
              </button>
            );
          })}
        </div>

        <button
          className="btn btn-sm btn-primary"
          disabled={selectedRuns.length < 2}
          onClick={() => exportMultiRunComparisonToExcel(selectedRuns, fuzzyMatch)}
        >
          <IconDownload size={13} /> Export Comparison Excel
        </button>
      </div>

      {selectedRuns.length < 2 ? (
        <div className="empty-box">Select at least 2 LabBooks above to compare.</div>
      ) : activeView === 'multi-samples' ? (
        <CrossRunSamplesPanel
          runs={selectedRuns}
          baseMap={baseMap}
          allBases={allBases}
          fuzzyMatch={fuzzyMatch}
          onToggleFuzzy={() => setFuzzyMatch(v => !v)}
          isDark={isDark}
        />
      ) : activeView === 'multi-calibration' ? (
        <CalibrationOverlayPanel
          runs={selectedRuns}
          baseMap={baseMap}
          sharedBases={sharedBases.length ? sharedBases : allBases}
          isDark={isDark}
        />
      ) : activeView === 'multi-qc' ? (
        <CrossRunQCPanel
          runs={selectedRuns}
          baseMap={baseMap}
          allBases={allBases}
          isDark={isDark}
        />
      ) : (
        <MultiRunOverviewPanel runs={selectedRuns} baseMap={baseMap} sharedBases={sharedBases} />
      )}
    </div>
  );
}

/* ─── 1. Run Comparison Overview ──────────────────────────────────────────── */
function MultiRunOverviewPanel({ runs, baseMap, sharedBases }) {
  return (
    <div className="q-view-scroll flex-col gap-3">
      <div className="q-kpi-grid" style={{ marginBottom: 0 }}>
        {runs.map((r, idx) => {
          const color = RUN_PALETTE[idx % RUN_PALETTE.length];
          return (
            <div key={r.id} className="q-kpi-card" style={{ borderTop: `3px solid ${color}` }}>
              <div className="q-kpi-label" style={{ color }}>{r.filename.replace(/\.[^.]+$/, '')}</div>
              <div className="q-kpi-value" style={{ fontSize: 16, marginTop: 6 }}>
                {r.evaluatedSamples.length} samples · {r.analytes.length} analytes
              </div>
              <div className="q-kpi-sub flex gap-1 wrap" style={{ marginTop: 6 }}>
                {r.modes.map(m => <span key={m} className={`badge ${m === 'KED' ? 'badge-purple' : 'badge-blue'}`}>{m}</span>)}
                <span className="badge badge-gray">{r.calibrationMethod}</span>
                <span className={`badge badge-${r.qcSummary?.overallStatus || 'pass'}`}>
                  QC: {(r.qcSummary?.overallStatus || 'pass').toUpperCase()}
                </span>
              </div>
              <div className="q-kpi-sub mono" style={{ marginTop: 6 }}>
                Avg R²: {r.qcSummary?.avgR2 != null ? r.qcSummary.avgR2.toFixed(4) : 'N/A'} · Stds: {r.standards.length} · Blanks: {r.blanks.length}
              </div>
            </div>
          );
        })}
      </div>

      {/* Shared vs Unique Analyte Coverage Matrix */}
      <div className="q-card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
          Isotope Coverage Matrix ({sharedBases.length} shared base isotopes across runs)
        </div>
        <div style={{ overflowX: 'auto', maxHeight: 420 }}>
          <table className="q-table">
            <thead>
              <tr>
                <th>Base Isotope</th>
                {runs.map((r, idx) => (
                  <th key={r.id} style={{ color: RUN_PALETTE[idx % RUN_PALETTE.length] }}>
                    {r.filename.replace(/\.[^.]+$/, '').slice(0, 24)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from(baseMap.entries()).map(([base, runMap]) => (
                <tr key={base}>
                  <td className="mono" style={{ fontWeight: 600 }}>{base}</td>
                  {runs.map(r => {
                    const iso = runMap[r.id];
                    const cal = iso ? r.calibrations?.[iso] : null;
                    return (
                      <td key={r.id}>
                        {iso ? (
                          <span className="flex items-center gap-2">
                            <span className="mono">{iso}</span>
                            {cal?.fit && <span className="badge badge-pass">R²={cal.fit.r2.toFixed(3)}</span>}
                            {cal?.isIS && <span className="badge badge-purple">IS</span>}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ─── 2. Cross-Run Sample Comparison Matrix ───────────────────────────────── */
function CrossRunSamplesPanel({ runs, baseMap, allBases, fuzzyMatch, onToggleFuzzy, isDark }) {
  const [selectedBase, setSelectedBase] = useState(allBases[0] || '');
  const [includeAllTypes, setIncludeAllTypes] = useState(false);
  const plotRef = useRef(null);
  const theme = getPlotlyTheme(isDark);

  useEffect(() => {
    if (allBases.length && (!selectedBase || !allBases.includes(selectedBase))) {
      setSelectedBase(allBases[0]);
    }
  }, [allBases]);

  const matchedRows = useMemo(() => {
    const runIsoMap = baseMap.get(selectedBase) || {};
    const keyToLabel = new Map();
    runs.forEach(r => {
      const list = includeAllTypes ? r.evaluatedSamples : r.unknowns;
      list.forEach(smp => {
        const k = normalizeLabel(smp.label, fuzzyMatch);
        if (!keyToLabel.has(k)) keyToLabel.set(k, smp.label);
      });
    });

    return Array.from(keyToLabel.entries())
      .map(([k, displayLabel]) => {
        const vals = runs.map(r => {
          const iso = runIsoMap[r.id];
          if (!iso) return null;
          const list = includeAllTypes ? r.evaluatedSamples : r.unknowns;
          const smp = list.find(x => normalizeLabel(x.label, fuzzyMatch) === k);
          return smp?.analytes[iso]?.activeConc ?? null;
        });
        const valid = vals.filter(v => v !== null && !isNaN(v));
        const mean = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
        const sd = valid.length >= 2
          ? Math.sqrt(valid.reduce((a, b) => a + (b - mean) ** 2, 0) / (valid.length - 1))
          : null;
        const rsd = sd !== null && mean ? (sd / Math.abs(mean)) * 100 : null;
        const pctDiff = (vals.length === 2 && vals[0] != null && vals[1] != null && vals[0] !== 0)
          ? ((vals[1] - vals[0]) / Math.abs(vals[0])) * 100
          : null;
        return { key: k, label: displayLabel, vals, mean, sd, rsd, pctDiff };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [runs, baseMap, selectedBase, fuzzyMatch, includeAllTypes]);

  useEffect(() => {
    if (!plotRef.current || !matchedRows.length) return;
    const traces = runs.map((r, idx) => ({
      x: matchedRows.map(m => m.label),
      y: matchedRows.map(m => m.vals[idx]),
      type: 'bar',
      name: r.filename.replace(/\.[^.]+$/, '').slice(0, 26),
      marker: { color: RUN_PALETTE[idx % RUN_PALETTE.length] },
      hovertemplate: '<b>%{x}</b><br>%{y:.3f}<extra></extra>',
    }));

    Plotly.react(plotRef.current, traces, {
      barmode: 'group',
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 11, family: 'Inter, sans-serif' },
      margin: { t: 16, r: 16, b: 78, l: 64 },
      xaxis: { gridcolor: theme.gridColor, tickangle: -30, automargin: true },
      yaxis: { title: { text: `Concentration (${selectedBase})`, standoff: 8 }, gridcolor: theme.gridColor },
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1 },
    }, { responsive: true, displayModeBar: false });
  }, [matchedRows, runs, selectedBase, isDark]);

  const runIsoMap = baseMap.get(selectedBase) || {};

  return (
    <div className="flex-col" style={{ flex: 1, overflow: 'hidden' }}>
      <div className="q-view-toolbar">
        <div className="flex items-center gap-3 wrap">
          <label className="text-secondary" style={{ fontSize: 12 }}>Base Isotope:</label>
          <select className="input" style={{ width: 150 }} value={selectedBase} onChange={e => setSelectedBase(e.target.value)}>
            {allBases.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <label className="flex items-center gap-1" style={{ fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={fuzzyMatch} onChange={onToggleFuzzy} />
            Case-insensitive label match
          </label>
          <label className="flex items-center gap-1" style={{ fontSize: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={includeAllTypes} onChange={e => setIncludeAllTypes(e.target.checked)} />
            Include Standards / Blanks / QC
          </label>
        </div>
        <span className="text-muted mono" style={{ fontSize: 11.5 }}>{matchedRows.length} matched samples</span>
      </div>

      <div className="q-view-scroll flex-col gap-3">
        {matchedRows.length > 0 && (
          <div className="q-card" style={{ padding: 10 }}>
            <div className="q-inspector-card-title">Cross-Run Concentration Comparison — {selectedBase}</div>
            <div ref={plotRef} style={{ height: 245, width: '100%' }} />
          </div>
        )}

        <div className="q-card" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto', maxHeight: 380 }}>
            <table className="q-table">
              <thead>
                <tr>
                  <th>Sample</th>
                  {runs.map((r, idx) => (
                    <th key={r.id} className="num" style={{ color: RUN_PALETTE[idx % RUN_PALETTE.length] }}>
                      <div>{r.filename.replace(/\.[^.]+$/, '').slice(0, 22)}</div>
                      <div className="text-muted" style={{ fontWeight: 400, fontSize: 10 }}>
                        {runIsoMap[r.id] || 'N/A'}
                      </div>
                    </th>
                  ))}
                  <th className="num">Mean</th>
                  <th className="num">%RSD</th>
                  {runs.length === 2 && <th className="num">Δ% (Run 2 vs 1)</th>}
                </tr>
              </thead>
              <tbody>
                {matchedRows.map(m => (
                  <tr key={m.key}>
                    <td style={{ fontWeight: 500 }}>{m.label}</td>
                    {m.vals.map((v, i) => (
                      <td key={i} className="num">{v != null ? v.toFixed(3) : <span className="text-muted">—</span>}</td>
                    ))}
                    <td className="num" style={{ fontWeight: 600 }}>{m.mean != null ? m.mean.toFixed(3) : '—'}</td>
                    <td className={`num ${m.rsd != null && m.rsd > 15 ? 'text-warn' : ''}`}>
                      {m.rsd != null ? `${m.rsd.toFixed(1)}%` : '—'}
                    </td>
                    {runs.length === 2 && (
                      <td className={`num ${m.pctDiff != null ? (Math.abs(m.pctDiff) > 20 ? 'cell-fail' : Math.abs(m.pctDiff) > 10 ? 'cell-over' : 'text-pass') : ''}`}>
                        {m.pctDiff != null ? `${m.pctDiff > 0 ? '+' : ''}${m.pctDiff.toFixed(1)}%` : '—'}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── 3. Calibration Overlay & Sensitivity Drift ──────────────────────────── */
function CalibrationOverlayPanel({ runs, baseMap, sharedBases, isDark }) {
  const [selectedBase, setSelectedBase] = useState(sharedBases[0] || '');
  const overlayRef = useRef(null);
  const driftRef = useRef(null);
  const theme = getPlotlyTheme(isDark);

  useEffect(() => {
    if (sharedBases.length && (!selectedBase || !sharedBases.includes(selectedBase))) {
      setSelectedBase(sharedBases[0]);
    }
  }, [sharedBases]);

  const runIsoMap = baseMap.get(selectedBase) || {};

  useEffect(() => {
    if (!overlayRef.current || !selectedBase) return;
    const traces = [];
    const slopeNames = [];
    const slopeVals = [];
    const slopeColors = [];

    runs.forEach((r, idx) => {
      const iso = runIsoMap[r.id];
      const cal = iso ? r.calibrations?.[iso] : null;
      const fit = cal?.fit;
      if (!fit) return;

      const color = RUN_PALETTE[idx % RUN_PALETTE.length];
      const short = r.filename.replace(/\.[^.]+$/, '').slice(0, 24);
      const pts = cal.includedPoints || [];
      const xMax = Math.max(...pts.map(p => p.x), 1) * 1.08;
      const xs = [0, xMax * 0.25, xMax * 0.5, xMax * 0.75, xMax];

      traces.push({
        x: pts.map(p => p.x),
        y: pts.map(p => p.y),
        type: 'scatter',
        mode: 'markers',
        marker: { color, size: 8, line: { color: '#fff', width: 1 } },
        name: `${short} (${iso})`,
        hovertemplate: `<b>${short}</b><br>%{x:.3f} → %{y:,.0f} cps<extra></extra>`,
      });
      traces.push({
        x: xs,
        y: xs.map(x => fit.predictY(x)),
        type: 'scatter',
        mode: 'lines',
        line: { color, width: 2 },
        showlegend: false,
        hoverinfo: 'skip',
      });

      slopeNames.push(short);
      slopeVals.push(fit.slope);
      slopeColors.push(color);
    });

    Plotly.react(overlayRef.current, traces, {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 11.5, family: 'Inter, sans-serif' },
      margin: { t: 18, r: 18, b: 48, l: 74 },
      xaxis: { title: { text: 'Concentration', standoff: 8 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      yaxis: { title: { text: 'Intensity (cps)', standoff: 8 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1 },
    }, { responsive: true, displayModeBar: false });

    if (driftRef.current) {
      Plotly.react(driftRef.current, [{
        x: slopeNames,
        y: slopeVals,
        type: 'bar',
        marker: { color: slopeColors },
        hovertemplate: '<b>%{x}</b><br>Slope: %{y:,.1f} cps/unit<extra></extra>',
      }], {
        paper_bgcolor: theme.paperBg,
        plot_bgcolor: theme.plotBg,
        font: { color: theme.fontColor, size: 11, family: 'Inter, sans-serif' },
        margin: { t: 14, r: 16, b: 60, l: 70 },
        xaxis: { gridcolor: theme.gridColor, automargin: true },
        yaxis: { title: { text: 'Sensitivity (cps/unit)', standoff: 8 }, gridcolor: theme.gridColor },
      }, { responsive: true, displayModeBar: false });
    }
  }, [runs, selectedBase, isDark]);

  const refSlope = (() => {
    const firstIso = runIsoMap[runs[0]?.id];
    return firstIso ? runs[0]?.calibrations?.[firstIso]?.fit?.slope : null;
  })();

  return (
    <div className="q-view-scroll flex-col gap-3">
      <div className="q-card flex items-center gap-3" style={{ padding: 10 }}>
        <label className="text-secondary" style={{ fontSize: 12 }}>Compare Calibration for Base Isotope:</label>
        <select className="input" style={{ width: 160 }} value={selectedBase} onChange={e => setSelectedBase(e.target.value)}>
          {sharedBases.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      <div className="q-cal-plots-grid">
        <div className="q-card" style={{ padding: 10 }}>
          <div className="q-inspector-card-title">Calibration Curve Overlay — {selectedBase}</div>
          <div ref={overlayRef} style={{ height: 300, width: '100%' }} />
        </div>
        <div className="q-card" style={{ padding: 10 }}>
          <div className="q-inspector-card-title">Sensitivity (Slope) Comparison</div>
          <div ref={driftRef} style={{ height: 300, width: '100%' }} />
        </div>
      </div>

      <div className="q-card" style={{ overflow: 'hidden' }}>
        <table className="q-table">
          <thead>
            <tr>
              <th>LabBook</th>
              <th>Isotope</th>
              <th>Mode</th>
              <th className="num">Slope</th>
              <th className="num">Sensitivity vs Run 1</th>
              <th className="num">Intercept</th>
              <th className="num">R²</th>
              <th className="num">BEC</th>
              <th className="num">LoD (3σ)</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r, idx) => {
              const iso = runIsoMap[r.id];
              const cal = iso ? r.calibrations?.[iso] : null;
              const fit = cal?.fit;
              const sensRatio = fit && refSlope ? (fit.slope / refSlope) * 100 : null;
              return (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600, color: RUN_PALETTE[idx % RUN_PALETTE.length] }}>
                    {r.filename.replace(/\.[^.]+$/, '')}
                  </td>
                  <td className="mono">{iso || '—'}</td>
                  <td><span className={`badge ${cal?.mode === 'KED' ? 'badge-purple' : 'badge-blue'}`}>{cal?.mode || '—'}</span></td>
                  <td className="num">{fit ? fit.slope.toFixed(2) : '—'}</td>
                  <td className="num">{sensRatio != null ? `${sensRatio.toFixed(1)}%` : '—'}</td>
                  <td className="num">{fit ? fit.intercept.toFixed(1) : '—'}</td>
                  <td className="num">{fit ? fit.r2.toFixed(5) : '—'}</td>
                  <td className="num">{cal?.bec != null ? cal.bec.toFixed(3) : '—'}</td>
                  <td className="num">{cal?.lod != null ? cal.lod.toFixed(3) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─── 4. Cross-Run QC, Blanks & IS Trending ───────────────────────────────── */
function CrossRunQCPanel({ runs, baseMap, allBases, isDark }) {
  const [selectedBase, setSelectedBase] = useState(allBases[0] || '');
  const blankPlotRef = useRef(null);
  const theme = getPlotlyTheme(isDark);

  useEffect(() => {
    if (!blankPlotRef.current || !selectedBase) return;
    const runIsoMap = baseMap.get(selectedBase) || {};
    const names = runs.map(r => r.filename.replace(/\.[^.]+$/, '').slice(0, 22));
    const blankMeans = runs.map(r => {
      const iso = runIsoMap[r.id];
      return iso ? (r.calibrations?.[iso]?.blankMean ?? null) : null;
    });
    const becs = runs.map(r => {
      const iso = runIsoMap[r.id];
      return iso ? (r.calibrations?.[iso]?.bec ?? null) : null;
    });

    Plotly.react(blankPlotRef.current, [
      {
        x: names, y: blankMeans, type: 'bar', name: 'Mean Blank (cps)',
        marker: { color: theme.primaryBlue },
      },
      {
        x: names, y: becs, type: 'scatter', mode: 'lines+markers', name: 'BEC',
        yaxis: 'y2', line: { color: theme.warnColor, width: 2 }, marker: { size: 8 },
      },
    ], {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 11, family: 'Inter, sans-serif' },
      margin: { t: 18, r: 60, b: 64, l: 70 },
      xaxis: { gridcolor: theme.gridColor, automargin: true },
      yaxis: { title: { text: 'Blank Mean (cps)', standoff: 6 }, gridcolor: theme.gridColor },
      yaxis2: { title: { text: 'BEC', standoff: 6 }, overlaying: 'y', side: 'right', showgrid: false },
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1 },
    }, { responsive: true, displayModeBar: false });
  }, [runs, baseMap, selectedBase, isDark]);

  return (
    <div className="q-view-scroll flex-col gap-3">
      <div className="q-card" style={{ padding: 12 }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
          <div className="q-inspector-card-title" style={{ marginBottom: 0 }}>
            Cross-Run Blank Background &amp; BEC Trend
          </div>
          <select className="input input-xs" style={{ width: 150 }} value={selectedBase} onChange={e => setSelectedBase(e.target.value)}>
            {allBases.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div ref={blankPlotRef} style={{ height: 250, width: '100%' }} />
      </div>

      {/* Cross-Run Internal Standard & QC Scorecard Table */}
      <div className="q-card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
          Cross-Run Instrument Health &amp; QC Comparison
        </div>
        <table className="q-table">
          <thead>
            <tr>
              <th>LabBook</th>
              <th>Modes</th>
              <th className="num">Avg R²</th>
              <th className="num">Cal Pass</th>
              <th className="num">Std Rec Pass</th>
              <th className="num">IS Stability Pass</th>
              <th className="num">High %RSD</th>
              <th>Overall</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r, idx) => {
              const q = r.qcSummary;
              return (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600, color: RUN_PALETTE[idx % RUN_PALETTE.length] }}>
                    {r.filename.replace(/\.[^.]+$/, '')}
                  </td>
                  <td>{r.modes.join(' / ')}</td>
                  <td className="num">{q.avgR2 != null ? q.avgR2.toFixed(5) : '—'}</td>
                  <td className="num">{q.calPassCount} / {q.calTotal}</td>
                  <td className="num">{q.stdPassCount} / {q.stdTotal}</td>
                  <td className="num">{q.isPassChecks} / {q.isTotalChecks}</td>
                  <td className="num">{q.highRSDCount}</td>
                  <td>
                    <span className={`badge badge-${q.overallStatus}`}>{q.overallStatus.toUpperCase()}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
