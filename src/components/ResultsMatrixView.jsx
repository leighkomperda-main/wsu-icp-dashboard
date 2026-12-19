import { useState, useMemo, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { getPlotlyTheme } from '../utils/plotlyTheme';
import { buildCellExplanation } from '../utils/formulaExplain';
import ProcessingImpactBar from './ProcessingImpactBar';
import FormulaHoverCard from './FormulaHoverCard';

const CONC_METRICS = [
  { key: 'activeConc', label: 'Final Conc. (DF-Corrected)' },
  { key: 'origSampleConc', label: 'Original Sample (Back-Calc)' },
  { key: 'recalcInstConc', label: 'Instrument Conc. (Live)' },
  { key: 'importedConc', label: 'Qtegra Imported Conc.' },
  { key: 'rawRSD', label: 'Replicate %RSD' },
];

const INT_METRICS = [
  { key: 'rawCPSAvg', label: 'Raw Intensity (cps avg)' },
  { key: 'isCorrectedCPS', label: 'IS-Corrected Intensity (cps)' },
  { key: 'rawRSD', label: 'Intensity %RSD' },
  { key: 'rep0', label: 'Replicate 1 (cps)' },
  { key: 'rep1', label: 'Replicate 2 (cps)' },
  { key: 'rep2', label: 'Replicate 3 (cps)' },
];

const TYPE_BADGE = {
  blank: { cls: 'badge-info', label: 'BLK' },
  standard: { cls: 'badge-blue', label: 'STD' },
  zero_std: { cls: 'badge-purple', label: 'ZERO' },
  qc: { cls: 'badge-warn', label: 'QC' },
  unknown: { cls: 'badge-gray', label: 'UNK' },
};

function getMetricValue(entry, metric) {
  if (!entry) return null;
  if (metric === 'rep0') return entry.rawCPS?.[0] ?? entry.repConc?.[0] ?? null;
  if (metric === 'rep1') return entry.rawCPS?.[1] ?? entry.repConc?.[1] ?? null;
  if (metric === 'rep2') return entry.rawCPS?.[2] ?? entry.repConc?.[2] ?? null;
  return entry[metric] ?? null;
}

function fmtCell(val, metric) {
  if (val === null || val === undefined || isNaN(val)) return '—';
  if (metric === 'rawRSD') return `${val.toFixed(2)}%`;
  if (metric === 'rawCPSAvg' || metric === 'isCorrectedCPS' || metric.startsWith('rep')) {
    return Math.abs(val) >= 1000 ? Math.round(val).toLocaleString('en-US') : val.toFixed(1);
  }
  if (Math.abs(val) < 0.01 && val !== 0) return val.toExponential(2);
  if (Math.abs(val) >= 10000) return val.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return val.toFixed(3);
}

export default function ResultsMatrixView({
  evRun,
  viewMode = 'concentration',
  selectedCell: controlledCell,
  onSelectCell,
  onUpdateSettings,
  impactSummary,
  onPinBaseline,
  onUndo,
  canUndo,
  onNavigate,
  navFocus,
  isDark,
}) {
  const metrics = viewMode === 'intensities' ? INT_METRICS : CONC_METRICS;
  const [metric, setMetric] = useState(metrics[0].key);
  const [filterType, setFilterType] = useState('all');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortCfg, setSortCfg] = useState({ key: null, dir: 'desc' });
  const [localCell, setLocalCell] = useState(null);
  const selectedCell = controlledCell || localCell;
  const setSelectedCell = (val) => {
    const next = typeof val === 'function' ? val(selectedCell) : val;
    setLocalCell(next);
    if (onSelectCell) onSelectCell(next);
  };
  const [inspectorHeight, setInspectorHeight] = useState(260);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [hoverMathEnabled, setHoverMathEnabled] = useState(true);
  const [hoverState, setHoverState] = useState(null);
  const [showDeltas, setShowDeltas] = useState(false);

  const draggingRef = useRef(false);
  const hoverTimerRef = useRef(null);
  const rowRefs = useRef({});

  useEffect(() => {
    setMetric(viewMode === 'intensities' ? 'rawCPSAvg' : 'activeConc');
  }, [viewMode]);

  useEffect(() => {
    if (!evRun?.samples?.length || !evRun?.analytes?.length) {
      return;
    }
    // Only auto-select a default cell if none is already persisted for this run
    if (controlledCell?.sampleId && evRun.samples.some(s => s.id === controlledCell.sampleId)) {
      return;
    }
    const firstSample = evRun.unknowns[0] || evRun.standards[0] || evRun.samples[0];
    const firstIso = evRun.analytes.find(a => !evRun.calibrations?.[a]?.isIS) || evRun.analytes[0];
    setSelectedCell({ sampleId: firstSample.id, isotope: firstIso });
  }, [evRun?.id]);

  // Respond to cross-view jump-to-source navigation
  useEffect(() => {
    if (!navFocus?.sampleId || !evRun) return;
    const exists = evRun.samples.some(s => s.id === navFocus.sampleId);
    if (!exists) return;
    setFilterType('all');
    setSearch('');
    setSelectedCell(prev => ({
      sampleId: navFocus.sampleId,
      isotope: (navFocus.isotope && evRun.analytes.includes(navFocus.isotope))
        ? navFocus.isotope
        : (prev?.isotope || evRun.analytes[0]),
    }));
    setInspectorOpen(true);
    setTimeout(() => {
      const el = rowRefs.current[navFocus.sampleId];
      if (el?.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 60);
  }, [navFocus?.seq]);

  useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

  const visibleAnalytes = useMemo(() => {
    if (!evRun) return [];
    return evRun.analytes.filter(iso => {
      if (modeFilter !== 'ALL' && evRun.analyteMeta?.[iso]?.mode !== modeFilter) return false;
      return true;
    });
  }, [evRun, modeFilter]);

  const rows = useMemo(() => {
    if (!evRun) return [];
    let list = evRun.samples;
    if (filterType !== 'all') list = list.filter(s => s.type === filterType);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(s => s.label.toLowerCase().includes(q));
    }
    if (sortCfg.key) {
      list = [...list].sort((a, b) => {
        const av = getMetricValue(a.analytes[sortCfg.key], metric) ?? -Infinity;
        const bv = getMetricValue(b.analytes[sortCfg.key], metric) ?? -Infinity;
        return sortCfg.dir === 'asc' ? av - bv : bv - av;
      });
    }
    return list;
  }, [evRun, filterType, search, sortCfg, metric]);

  const handleSort = (key) => {
    setSortCfg(prev => prev.key === key
      ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: 'desc' }
    );
  };

  const handleCellMouseEnter = (e, sample, isotope) => {
    if (!hoverMathEnabled) return;
    const x = e.clientX;
    const y = e.clientY;
    clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      const explanation = buildCellExplanation(evRun, sample, isotope);
      const delta = impactSummary?.cellDeltas?.[sample.id]?.[isotope] || null;
      if (explanation) {
        setHoverState({ x, y, explanation, delta });
      }
    }, 160);
  };

  const handleCellMouseLeave = () => {
    clearTimeout(hoverTimerRef.current);
    setHoverState(null);
  };

  const onDragStart = (e) => {
    e.preventDefault();
    draggingRef.current = true;
    const startY = e.clientY;
    const startH = inspectorHeight;
    const onMove = (ev) => {
      if (!draggingRef.current) return;
      const next = Math.min(460, Math.max(160, startH - (ev.clientY - startY)));
      setInspectorHeight(next);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!evRun) return <div className="empty-box">Open a LabBook to view evaluation results.</div>;

  const activeSample = selectedCell ? evRun.samples.find(s => s.id === selectedCell.sampleId) : null;
  const activeIso = selectedCell?.isotope || null;

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          {viewMode === 'intensities' ? 'Evaluation Results — Intensities' : 'Evaluation Results — Concentration'}
          <span className="badge badge-blue">{rows.length} samples</span>
          <span className="badge badge-gray">{visibleAnalytes.length} analytes</span>
        </div>
        <div className="flex gap-2 items-center wrap">
          <button
            className={`btn btn-sm ${hoverMathEnabled ? 'btn-primary' : ''}`}
            onClick={() => { setHoverMathEnabled(v => !v); setHoverState(null); }}
            title="Show live step-by-step calculation breakdown when hovering over any cell"
          >
            Hover Math: {hoverMathEnabled ? 'ON' : 'OFF'}
          </button>
          <button className="btn btn-sm" onClick={() => setInspectorOpen(v => !v)}>
            {inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
          </button>
        </div>
      </div>

      {/* Live Interactive Processing Pipeline & Before/After Impact Strip */}
      {viewMode === 'concentration' && onUpdateSettings && (
        <ProcessingImpactBar
          evRun={evRun}
          onUpdateSettings={onUpdateSettings}
          impactSummary={impactSummary}
          showDeltas={showDeltas}
          onToggleShowDeltas={() => setShowDeltas(v => !v)}
          onPinBaseline={onPinBaseline}
          onUndo={onUndo}
          canUndo={canUndo}
        />
      )}

      {evRun.hasRawCPS === false && viewMode === 'intensities' && (
        <div className="q-info-banner">
          Note: Legacy Qtegra .xls exports contain pre-calibrated concentrations only (no raw CPS intensities). Switch to Concentration view to inspect replicate concentrations and %RSD.
        </div>
      )}

      <div className="q-view-toolbar">
        <div className="flex gap-2 items-center wrap">
          <select className="input" value={metric} onChange={e => setMetric(e.target.value)} style={{ width: 205 }}>
            {metrics.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>

          <div className="seg-group">
            {['all', 'unknown', 'standard', 'blank', 'qc'].map(t => (
              <button key={t} className={`seg-btn ${filterType === t ? 'active' : ''}`} onClick={() => setFilterType(t)}>
                {t === 'all' ? 'All' : t.toUpperCase()}
              </button>
            ))}
          </div>

          {evRun.modes.length > 1 && (
            <div className="seg-group">
              {['ALL', ...evRun.modes].map(m => (
                <button key={m} className={`seg-btn ${modeFilter === m ? 'active' : ''}`} onClick={() => setModeFilter(m)}>
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>

        <input
          className="input"
          placeholder="Search samples…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: 185 }}
        />
      </div>

      {/* Split Pane: Top Matrix + Bottom Qtegra Inspector */}
      <div className="q-split-vertical">
        <div className="q-split-top" onScroll={handleCellMouseLeave}>
          <table className="q-table">
            <thead>
              <tr>
                <th className="sticky-0 num">#</th>
                <th className="sticky-1">Sample</th>
                <th className="sticky-2">Type</th>
                <th className="num" style={{ width: 52 }}>DF</th>
                {visibleAnalytes.map(iso => {
                  const isIS = evRun.calibrations?.[iso]?.isIS;
                  return (
                    <th
                      key={iso}
                      className="num"
                      style={{ cursor: 'pointer' }}
                      onClick={() => handleSort(iso)}
                      title="Click to sort"
                    >
                      <div>
                        {iso}
                        {isIS && <span className="badge badge-purple" style={{ marginLeft: 4, fontSize: 8.5, padding: '0 4px' }}>IS</span>}
                        {sortCfg.key === iso && <span style={{ marginLeft: 3 }}>{sortCfg.dir === 'asc' ? '↑' : '↓'}</span>}
                      </div>
                      <div className="text-muted" style={{ fontWeight: 400, fontSize: 10 }}>
                        {viewMode === 'intensities' && metric !== 'rawRSD'
                          ? 'cps'
                          : metric === 'rawRSD'
                            ? '%'
                            : metric === 'origSampleConc'
                              ? (evRun.unknowns[0]?.analytes?.[iso]?.origSampleUnit || 'µg/g')
                              : (evRun.units?.[iso] || 'ppb')}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(smp => {
                const badge = TYPE_BADGE[smp.type] || TYPE_BADGE.unknown;
                const isNavTarget = navFocus?.sampleId === smp.id;
                return (
                  <tr
                    key={smp.id}
                    ref={el => { rowRefs.current[smp.id] = el; }}
                    className={`row-${smp.type} ${!smp.evaluate ? 'row-excluded' : ''} ${isNavTarget ? 'q-row-focus' : ''}`}
                  >
                    <td className="sticky-0 num text-muted">{smp.seqIdx + 1}</td>
                    <td className="sticky-1" style={{ fontWeight: 500 }} title={smp.label}>
                      {smp.label}
                    </td>
                    <td className="sticky-2">
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                    </td>
                    <td className="num text-secondary">
                      {smp.dilutionFactor !== 1 ? `1:${smp.dilutionFactor}` : '1'}
                    </td>
                    {visibleAnalytes.map(iso => {
                      const entry = smp.analytes[iso];
                      const val = getMetricValue(entry, metric);
                      const flags = entry?.flags || [];
                      const isActive = selectedCell?.sampleId === smp.id && selectedCell?.isotope === iso;
                      const delta = showDeltas && metric === 'activeConc'
                        ? impactSummary?.cellDeltas?.[smp.id]?.[iso]
                        : null;

                      let cellCls = 'num cell-clickable';
                      if (isActive) cellCls += ' cell-active';
                      else if (flags.includes('IS Fail') || flags.includes('QC Fail') || flags.includes('Std Fail')) cellCls += ' cell-fail';
                      else if (flags.includes('>CalMax')) cellCls += ' cell-over';
                      else if (flags.includes('<LoD')) cellCls += ' cell-lod';

                      const hasHighRSD = flags.includes('High RSD');

                      return (
                        <td
                          key={iso}
                          className={cellCls}
                          onMouseEnter={e => handleCellMouseEnter(e, smp, iso)}
                          onMouseLeave={handleCellMouseLeave}
                          onClick={() => {
                            handleCellMouseLeave();
                            setSelectedCell({ sampleId: smp.id, isotope: iso });
                            if (!inspectorOpen) setInspectorOpen(true);
                          }}
                        >
                          {fmtCell(val, metric)}
                          {hasHighRSD && <span className="cell-rsd-dot" title="High %RSD" />}
                          {delta && Math.abs(delta.deltaPct) >= 0.1 && (
                            <span className={`q-delta-tag ${Math.abs(delta.deltaPct) > 10 ? 'text-warn' : delta.deltaPct > 0 ? 'text-brand' : 'text-pass'}`}>
                              {delta.deltaPct > 0 ? '+' : ''}{delta.deltaPct.toFixed(1)}%
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {inspectorOpen && activeSample && activeIso && (
          <>
            <div className="q-split-handle" onMouseDown={onDragStart} />
            <div className="q-inspector" style={{ height: inspectorHeight }}>
              <CellInspector
                evRun={evRun}
                sample={activeSample}
                isotope={activeIso}
                onNavigate={onNavigate}
                onRenameSample={onUpdateSettings ? (sampleId, newLabel) => {
                  const s = evRun.settings;
                  const prev = { ...(s.sampleOverrides?.[sampleId] || {}) };
                  if (newLabel === null) delete prev.label;
                  else prev.label = newLabel;
                  const nextOverrides = { ...(s.sampleOverrides || {}) };
                  if (Object.keys(prev).length === 0) delete nextOverrides[sampleId];
                  else nextOverrides[sampleId] = prev;
                  onUpdateSettings({ ...s, sampleOverrides: nextOverrides });
                } : null}
                isDark={isDark}
              />
            </div>
          </>
        )}
      </div>

      {/* Floating Show-My-Math Hover Card */}
      <FormulaHoverCard hoverState={hoverState} />
    </div>
  );
}

/* ─── Bottom Qtegra Cell Inspector Drawer ─────────────────────────────────── */
function CellInspector({ evRun, sample, isotope, onNavigate, onRenameSample, isDark }) {
  const calPlotRef = useRef(null);
  const repPlotRef = useRef(null);

  const entry = sample.analytes[isotope];
  const cal = evRun.calibrations?.[isotope];
  const unit = evRun.units?.[isotope] || 'ppb';
  const theme = getPlotlyTheme(isDark);
  const explanation = useMemo(() => buildCellExplanation(evRun, sample, isotope), [evRun, sample, isotope]);

  useEffect(() => {
    if (!calPlotRef.current || !cal?.fit) return;
    const fit = cal.fit;
    const pts = cal.includedPoints || [];
    const maxPtX = Math.max(...pts.map(p => p.x), entry?.recalcInstConc || 0, 1);
    const xs = [];
    for (let i = 0; i <= 30; i++) xs.push((maxPtX * 1.08 * i) / 30);
    const ys = xs.map(x => fit.predictY(x));
    const band = fit.confidenceBand(xs);

    const traces = [
      {
        x: [...xs, ...[...xs].reverse()],
        y: [...band.upper, ...[...band.lower].reverse()],
        fill: 'toself',
        fillcolor: theme.ciBandFill,
        line: { color: 'transparent' },
        hoverinfo: 'skip',
        showlegend: false,
      },
      {
        x: xs, y: ys, type: 'scatter', mode: 'lines',
        line: { color: theme.primaryBlue, width: 1.5 },
        showlegend: false, hoverinfo: 'skip',
      },
      {
        x: pts.map(p => p.x), y: pts.map(p => p.y),
        type: 'scatter', mode: 'markers',
        marker: { color: theme.primaryBlue, size: 6 },
        text: pts.map(p => p.label),
        hovertemplate: '<b>%{text}</b><br>%{x:.3f} → %{y:,.0f} cps<extra></extra>',
        showlegend: false,
      },
    ];

    if (entry?.recalcInstConc != null && entry?.workingCPS != null) {
      traces.push({
        x: [entry.recalcInstConc],
        y: [entry.workingCPS],
        type: 'scatter',
        mode: 'markers',
        marker: {
          color: theme.unknownMarker,
          size: 11,
          symbol: 'diamond',
          line: { color: '#ffffff', width: 1.5 },
        },
        name: sample.label,
        hovertemplate: `<b>${sample.label}</b><br>Inst Conc: %{x:.3f} ${unit}<br>Signal: %{y:,.0f} cps<extra></extra>`,
        showlegend: false,
      });
    }

    Plotly.react(calPlotRef.current, traces, {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 10, family: 'Inter, sans-serif' },
      margin: { t: 6, r: 10, b: 32, l: 52 },
      xaxis: { title: { text: unit, standoff: 2 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      yaxis: { title: { text: 'cps', standoff: 2 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
    }, { responsive: true, displayModeBar: false });
  }, [cal, entry, sample.label, unit, isDark]);

  useEffect(() => {
    if (!repPlotRef.current || !entry) return;
    const rawReps = (evRun.hasRawCPS !== false ? entry.rawCPS : entry.repConc) || [];
    const validPairs = rawReps
      .map((v, i) => ({ lbl: `Rep ${i + 1}`, v }))
      .filter(p => p.v !== null && !isNaN(p.v));
    if (!validPairs.length) return;

    Plotly.react(repPlotRef.current, [{
      x: validPairs.map(p => p.lbl),
      y: validPairs.map(p => p.v),
      type: 'bar',
      marker: { color: theme.primaryBlue, opacity: 0.85 },
      hovertemplate: '<b>%{x}</b>: %{y:,.2f}<extra></extra>',
    }], {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 10, family: 'Inter, sans-serif' },
      margin: { t: 8, r: 10, b: 26, l: 54 },
      xaxis: { gridcolor: theme.gridColor },
      yaxis: { gridcolor: theme.gridColor, title: { text: evRun.hasRawCPS !== false ? 'cps' : unit, standoff: 2 } },
    }, { responsive: true, displayModeBar: false });
  }, [entry, evRun.hasRawCPS, unit, isDark]);

  const rawReps = (evRun.hasRawCPS !== false ? entry?.rawCPS : entry?.repConc) || [];
  const validReps = rawReps.filter(v => v !== null && !isNaN(v));

  return (
    <>
      <div className="q-inspector-header">
        <div className="flex items-center gap-2 wrap">
          <strong>Inspector:</strong>
          {onRenameSample ? (
            <span className="flex items-center gap-1">
              <input
                className="input input-xs"
                style={{ width: 175, fontWeight: 600 }}
                value={sample.label}
                onChange={e => onRenameSample(sample.id, e.target.value)}
                title="Rename sample display label (saved to workspace, original file untouched)"
              />
              {sample.originalLabel && sample.label !== sample.originalLabel && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '1px 5px' }}
                  onClick={() => onRenameSample(sample.id, null)}
                  title={`Restore original Qtegra label: ${sample.originalLabel}`}
                >
                  ↺
                </button>
              )}
            </span>
          ) : (
            <span className="badge badge-blue">{sample.label}</span>
          )}
          <span className="mono" style={{ fontWeight: 700 }}>{isotope}</span>
          {sample.originalLabel && sample.label !== sample.originalLabel && (
            <span className="text-muted" style={{ fontSize: 10.5 }}>
              (orig: {sample.originalLabel})
            </span>
          )}
          {entry?.flags?.map(f => (
            <span key={f} className={`badge ${f.includes('Fail') ? 'badge-fail' : f === '<LoD' ? 'badge-info' : 'badge-warn'}`}>
              {f}
            </span>
          ))}
        </div>
        <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
          {cal?.fit ? `${cal.fit.equationStr} · R²=${cal.fit.r2.toFixed(4)}` : 'Pre-calibrated / No curve'}
        </div>
      </div>

      <div className="q-inspector-grid">
        <div className="q-inspector-card">
          <div className="q-inspector-card-title">Calibration Context (◆ = Selected Sample)</div>
          {cal?.fit ? (
            <div ref={calPlotRef} style={{ flex: 1, minHeight: 120 }} />
          ) : (
            <div className="empty-box" style={{ padding: 16, fontSize: 11.5 }}>
              No calibration curve available for {isotope}
            </div>
          )}
        </div>

        <div className="q-inspector-card">
          <div className="q-inspector-card-title">
            Replicate Breakdown ({validReps.length} reps · RSD: {entry?.rawRSD != null ? `${entry.rawRSD.toFixed(2)}%` : 'N/A'})
          </div>
          {validReps.length > 0 ? (
            <div ref={repPlotRef} style={{ flex: 1, minHeight: 120 }} />
          ) : (
            <div className="empty-box" style={{ padding: 16, fontSize: 11.5 }}>Single average value only</div>
          )}
        </div>

        {/* Clickable Step-by-Step Math Trace */}
        <div className="q-inspector-card" style={{ overflowY: 'auto' }}>
          <div className="q-inspector-card-title">Step-by-Step Math Trace (Click any source to jump ↗)</div>
          {explanation ? (
            <div className="flex-col gap-1" style={{ marginTop: 2 }}>
              {explanation.steps.map(st => {
                const primaryLink = st.links?.[0];
                return (
                  <div key={st.stepNo} className={`q-hover-step ${st.active ? '' : 'dim'}`} style={{ padding: '4px 6px' }}>
                    <div className="q-hover-step-top">
                      <span className="q-hover-step-name">{st.stepNo}. {st.name}</span>
                      {primaryLink && onNavigate ? (
                        <button
                          type="button"
                          className="q-trace-val-btn"
                          onClick={() => onNavigate(primaryLink)}
                          title={primaryLink.title}
                        >
                          {st.result} ↗
                        </button>
                      ) : (
                        <span className="q-hover-step-res">{st.result}</span>
                      )}
                    </div>
                    <div className="q-hover-sub" style={{ fontSize: 10.5 }}>{st.substituted}</div>
                    {st.links?.length > 0 && onNavigate && (
                      <div className="flex wrap gap-1" style={{ marginTop: 3 }}>
                        {st.links.map((lk, i) => (
                          <button
                            key={i}
                            type="button"
                            className="q-trace-link"
                            onClick={() => onNavigate(lk)}
                            title={lk.title}
                          >
                            {lk.label} ↗
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
