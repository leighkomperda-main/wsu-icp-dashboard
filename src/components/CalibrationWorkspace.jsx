import { useState, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { getPlotlyTheme } from '../utils/plotlyTheme';
import { buildMetricExplanation } from '../utils/formulaExplain';
import InfoTip from './InfoTip';

function fmtMetric(v, digits = 3) {
  if (v === null || v === undefined || isNaN(v)) return 'N/A';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-2 && v !== 0)) return v.toExponential(2);
  return v.toFixed(digits);
}

export default function CalibrationWorkspace({ evRun, onUpdateSettings, navFocus, isDark }) {
  const hasStdAdd = (evRun?.stdAddGroups?.length || 0) > 0;
  const [subMode, setSubMode] = useState('detail'); // 'detail' | 'grid' | 'stdadd'
  const [selectedIso, setSelectedIso] = useState('');
  const [isoSearch, setIsoSearch] = useState('');
  const [showUnknowns, setShowUnknowns] = useState(false);
  const [logScale, setLogScale] = useState(false);
  const [gridAnalytes, setGridAnalytes] = useState([]);
  const [stdScope, setStdScope] = useState('all'); // 'all' (run-wide) | 'analyte' (this isotope only)

  useEffect(() => {
    if (!evRun?.analytes?.length) return;
    const nonIS = evRun.analytes.filter(a => !evRun.calibrations?.[a]?.isIS);
    const list = nonIS.length ? nonIS : evRun.analytes;
    if (!selectedIso || !evRun.analytes.includes(selectedIso)) {
      setSelectedIso(list[0]);
    }
    setGridAnalytes(list.slice(0, Math.min(4, list.length)));
    if (hasStdAdd && evRun.standards.length === 0) {
      setSubMode('stdadd');
    } else if (subMode === 'stdadd' && !hasStdAdd) {
      setSubMode('detail');
    }
  }, [evRun?.id]);

  // Respond to jump-to-source navigation from Step-by-Step Math Trace
  useEffect(() => {
    if (navFocus?.isotope && evRun?.analytes?.includes(navFocus.isotope)) {
      setSelectedIso(navFocus.isotope);
      setSubMode('detail');
    }
  }, [navFocus?.seq]);

  if (!evRun) return <div className="empty-box">Open a LabBook to inspect calibration curves.</div>;

  const s = evRun.settings;

  const toggleExcludeStandard = (iso, sampleId, scope = stdScope) => {
    const globalList = s.globalExcludedStandards || [];
    const perMap = { ...(s.excludedStandards || {}) };

    if (scope === 'all') {
      const isGlobalExcl = globalList.includes(sampleId);
      const nextGlobal = isGlobalExcl
        ? globalList.filter(id => id !== sampleId)
        : [...globalList, sampleId];
      Object.keys(perMap).forEach(k => {
        if (perMap[k]?.includes(sampleId)) {
          perMap[k] = perMap[k].filter(id => id !== sampleId);
        }
      });
      onUpdateSettings({
        ...s,
        globalExcludedStandards: nextGlobal,
        excludedStandards: perMap,
      });
      return;
    }

    // Per-analyte scope
    if (globalList.includes(sampleId)) {
      // Un-exclude for this analyte only: remove from global and exclude on all OTHER non-IS analytes
      const nextGlobal = globalList.filter(id => id !== sampleId);
      const nonIS = evRun.analytes.filter(a => !(s.internalStandards || []).includes(a));
      nonIS.forEach(otherIso => {
        if (otherIso === iso) return;
        const arr = perMap[otherIso] || [];
        if (!arr.includes(sampleId)) perMap[otherIso] = [...arr, sampleId];
      });
      perMap[iso] = (perMap[iso] || []).filter(id => id !== sampleId);
      onUpdateSettings({
        ...s,
        globalExcludedStandards: nextGlobal,
        excludedStandards: perMap,
      });
      return;
    }

    const prev = perMap[iso] || [];
    const next = prev.includes(sampleId)
      ? prev.filter(id => id !== sampleId)
      : [...prev, sampleId];
    onUpdateSettings({
      ...s,
      excludedStandards: { ...perMap, [iso]: next },
    });
  };

  const applyAnalyteStandardsToAll = (iso) => {
    const cal = evRun.calibrations?.[iso];
    if (!cal) return;
    const excludedIds = (cal.allStdPoints || []).filter(p => p.excluded).map(p => p.id);
    onUpdateSettings({
      ...s,
      globalExcludedStandards: excludedIds,
      excludedStandards: {},
    });
  };

  const updateAnalyteOverride = (iso, patch) => {
    const prev = s.analyteOverrides?.[iso] || {};
    onUpdateSettings({
      ...s,
      analyteOverrides: { ...s.analyteOverrides, [iso]: { ...prev, ...patch } },
    });
  };

  const toggleGridAnalyte = (iso) => {
    setGridAnalytes(prev => {
      if (prev.includes(iso)) return prev.filter(x => x !== iso);
      if (prev.length >= 6) return prev;
      return [...prev, iso];
    });
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {/* Header */}
      <div className="q-view-header">
        <div className="q-view-title">
          Calibration Curves
          <span className="badge badge-blue">{evRun.calibrationMethod}</span>
        </div>

        <div className="seg-group">
          <button className={`seg-btn ${subMode === 'detail' ? 'active' : ''}`} onClick={() => setSubMode('detail')}>
            Qtegra Detail View
          </button>
          <button className={`seg-btn ${subMode === 'grid' ? 'active' : ''}`} onClick={() => setSubMode('grid')}>
            Multi-Curve Grid (up to 6)
          </button>
          {hasStdAdd && (
            <button className={`seg-btn ${subMode === 'stdadd' ? 'active' : ''}`} onClick={() => setSubMode('stdadd')}>
              Standard Addition ({evRun.stdAddGroups.length})
            </button>
          )}
        </div>
      </div>

      {evRun.hasRawCPS === false && (
        <div className="q-info-banner">
          Legacy .xls file detected (pre-calibrated concentrations only, no raw CPS). Calibration curves require raw CPS intensities (.xml, .xlsx, or .csv). See Quality Control for standard recovery verification.
        </div>
      )}

      {subMode === 'stdadd' && hasStdAdd ? (
        <StandardAdditionPanel evRun={evRun} isDark={isDark} />
      ) : subMode === 'grid' ? (
        <MultiCurveGridPanel
          evRun={evRun}
          gridAnalytes={gridAnalytes}
          onToggleAnalyte={toggleGridAnalyte}
          onSetAnalytes={setGridAnalytes}
          onToggleExclude={toggleExcludeStandard}
          isDark={isDark}
        />
      ) : (
        <DetailCalibrationPanel
          evRun={evRun}
          selectedIso={selectedIso}
          onSelectIso={setSelectedIso}
          isoSearch={isoSearch}
          onIsoSearch={setIsoSearch}
          showUnknowns={showUnknowns}
          onToggleUnknowns={() => setShowUnknowns(v => !v)}
          logScale={logScale}
          onToggleLog={() => setLogScale(v => !v)}
          onUpdateOverride={updateAnalyteOverride}
          onToggleExclude={toggleExcludeStandard}
          stdScope={stdScope}
          onChangeStdScope={setStdScope}
          onApplyStdsToAll={applyAnalyteStandardsToAll}
          isDark={isDark}
        />
      )}
    </div>
  );
}

/* ─── 1. Authentic Qtegra Detail View ─────────────────────────────────────── */
function DetailCalibrationPanel({
  evRun,
  selectedIso,
  onSelectIso,
  isoSearch,
  onIsoSearch,
  showUnknowns,
  onToggleUnknowns,
  logScale,
  onToggleLog,
  onUpdateOverride,
  onToggleExclude,
  stdScope,
  onChangeStdScope,
  onApplyStdsToAll,
  isDark,
}) {
  const mainPlotRef = useRef(null);
  const residPlotRef = useRef(null);

  const cal = evRun.calibrations?.[selectedIso];
  const fit = cal?.fit;
  const s = evRun.settings;
  const theme = getPlotlyTheme(isDark);
  const unit = cal?.unit || 'ppb';

  // Render main calibration curve + residuals subplot
  useEffect(() => {
    if (!mainPlotRef.current || !fit) return;

    const incl = cal.includedPoints || [];
    const excl = (cal.allStdPoints || []).filter(p => p.excluded && p.x != null && p.y != null);
    const maxX = Math.max(...(cal.allStdPoints || []).map(p => p.x || 0), 1) * 1.1;

    const xs = [];
    for (let i = 0; i <= 50; i++) xs.push((maxX * i) / 50);
    const ys = xs.map(x => fit.predictY(x));
    const band = fit.confidenceBand(xs);

    const traces = [
      // Qtegra green 95% confidence band
      {
        x: [...xs, ...[...xs].reverse()],
        y: [...band.upper, ...[...band.lower].reverse()],
        fill: 'toself',
        fillcolor: theme.ciBandFill,
        line: { color: theme.ciBandLine, width: 1 },
        name: '95% Confidence Band',
        hoverinfo: 'skip',
      },
      // Regression line
      {
        x: xs,
        y: ys,
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.primaryBlue, width: 2 },
        name: `Fit (R²=${fit.r2.toFixed(4)})`,
      },
      // Included standards with ±1σ replicate error bars
      {
        x: incl.map(p => p.x),
        y: incl.map(p => p.y),
        error_y: {
          type: 'data',
          array: incl.map(p => p.sd || 0),
          visible: incl.some(p => p.sd > 0),
          color: theme.failColor,
          thickness: 1.5,
          width: 4,
        },
        type: 'scatter',
        mode: 'markers',
        marker: { color: theme.primaryBlue, size: 8, line: { color: '#ffffff', width: 1.5 } },
        text: incl.map(p => p.label),
        hovertemplate: `<b>%{text}</b><br>Nominal: %{x:.4f} ${unit}<br>Signal: %{y:,.0f} cps<extra></extra>`,
        name: 'Standards',
      },
    ];

    if (excl.length) {
      traces.push({
        x: excl.map(p => p.x),
        y: excl.map(p => p.y),
        type: 'scatter',
        mode: 'markers',
        marker: { color: theme.failColor, size: 9, symbol: 'x', line: { width: 2 } },
        text: excl.map(p => p.label),
        hovertemplate: '<b>%{text}</b> (Excluded)<extra></extra>',
        name: 'Excluded',
      });
    }

    if (showUnknowns) {
      const unks = evRun.unknowns
        .map(u => ({
          label: u.label,
          x: u.analytes[selectedIso]?.recalcInstConc,
          y: u.analytes[selectedIso]?.workingCPS,
        }))
        .filter(p => p.x != null && p.y != null && !isNaN(p.x) && !isNaN(p.y));
      if (unks.length) {
        traces.push({
          x: unks.map(u => u.x),
          y: unks.map(u => u.y),
          type: 'scatter',
          mode: 'markers',
          marker: { color: theme.unknownMarker, size: 8, symbol: 'diamond', line: { color: '#fff', width: 1 } },
          text: unks.map(u => u.label),
          hovertemplate: `<b>%{text}</b><br>Inst Conc: %{x:.3f} ${unit}<br>Signal: %{y:,.0f} cps<extra></extra>`,
          name: 'Unknowns',
        });
      }
    }

    Plotly.react(mainPlotRef.current, traces, {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, family: 'Inter, sans-serif', size: 11.5 },
      margin: { t: 18, r: 18, b: 48, l: 74 },
      xaxis: {
        title: { text: `Concentration (${unit})`, standoff: 8 },
        type: logScale ? 'log' : 'linear',
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
      yaxis: {
        title: { text: cal.useISCorrection ? 'IS-Normalized Intensity (cps)' : 'Intensity (cps)', standoff: 8 },
        type: logScale ? 'log' : 'linear',
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1, x: 0.02, y: 0.98 },
      annotations: [{
        x: 0.98, y: 0.04,
        xref: 'paper', yref: 'paper',
        xanchor: 'right', yanchor: 'bottom',
        text: `${fit.equationStr}<br>R² = ${fit.r2.toFixed(5)}<br>BEC = ${cal.bec != null ? `${fmtMetric(cal.bec, 3)} ${unit}` : 'N/A'}<br>LoD = ${cal.lod != null ? `${fmtMetric(cal.lod, 3)} ${unit}` : 'N/A'}`,
        showarrow: false,
        align: 'left',
        font: { size: 11.5, family: 'Inter, system-ui, sans-serif', color: theme.titleColor },
        bgcolor: theme.annotationBg,
        bordercolor: theme.legendBorder,
        borderwidth: 1,
        borderpad: 6,
      }],
    }, { responsive: true, displayModeBar: false });

    // Residuals (% Error) subplot
    if (residPlotRef.current) {
      const activeVerif = (cal.stdVerification || []).filter(v => !v.excluded && v.errorPct != null);
      const tol = s.qcLimits.stdRecoveryPct;
      Plotly.react(residPlotRef.current, [{
        x: activeVerif.map(v => v.label),
        y: activeVerif.map(v => v.errorPct),
        type: 'bar',
        marker: {
          color: activeVerif.map(v =>
            Math.abs(v.errorPct) > tol ? theme.failColor : Math.abs(v.errorPct) > tol / 2 ? theme.warnColor : theme.passColor
          ),
        },
        hovertemplate: '<b>%{x}</b><br>% Error: %{y:+.2f}%<extra></extra>',
      }], {
        paper_bgcolor: theme.paperBg,
        plot_bgcolor: theme.plotBg,
        font: { color: theme.fontColor, family: 'Inter, sans-serif', size: 10.5 },
        margin: { t: 10, r: 16, b: 64, l: 54 },
        xaxis: { gridcolor: theme.gridColor, tickangle: -30, automargin: true },
        yaxis: { title: { text: '% Error', standoff: 6 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
        shapes: activeVerif.length ? [
          { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: tol, y1: tol, line: { color: theme.warnColor, dash: 'dash', width: 1 } },
          { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: -tol, y1: -tol, line: { color: theme.warnColor, dash: 'dash', width: 1 } },
        ] : [],
      }, { responsive: true, displayModeBar: false });
    }
  }, [cal, fit, showUnknowns, logScale, isDark, selectedIso, evRun, s.qcLimits.stdRecoveryPct]);

  const filteredIsos = evRun.analytes.filter(iso =>
    !isoSearch || iso.toLowerCase().includes(isoSearch.toLowerCase())
  );

  return (
    <div className="q-cal-layout">
      {/* Left Analyte Navigator */}
      <div className="q-cal-list">
        <div style={{ padding: 8, borderBottom: '1px solid var(--border-subtle)' }}>
          <input
            className="input input-xs"
            style={{ width: '100%' }}
            placeholder="Filter analytes…"
            value={isoSearch}
            onChange={e => onIsoSearch(e.target.value)}
          />
        </div>
        <div className="q-cal-list-scroll">
          {filteredIsos.map(iso => {
            const c = evRun.calibrations?.[iso];
            const r2 = c?.fit?.r2;
            const dotCls = c?.isIS ? 'dot-muted' : r2 == null ? 'dot-muted' : r2 >= s.qcLimits.minR2 ? 'dot-pass' : r2 >= 0.98 ? 'dot-warn' : 'dot-fail';
            return (
              <div
                key={iso}
                className={`q-cal-item ${selectedIso === iso ? 'active' : ''}`}
                onClick={() => onSelectIso(iso)}
              >
                <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
                  <span className={`dot ${dotCls}`} />
                  <span className="mono" style={{ fontSize: 12, fontWeight: selectedIso === iso ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {iso}
                  </span>
                </div>
                <span className="mono text-muted" style={{ fontSize: 10.5 }}>
                  {c?.isIS ? 'IS' : r2 != null ? r2.toFixed(4) : '—'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Calibration Detail Workspace */}
      <div className="q-cal-detail">
        {/* Per-Analyte Controls */}
        <div className="q-card flex items-center justify-between wrap gap-2" style={{ padding: '8px 12px' }}>
          <div className="flex items-center gap-2 wrap">
            <span className="mono" style={{ fontWeight: 700, fontSize: 14 }}>{selectedIso}</span>
            <select
              className="input input-xs"
              value={cal?.fitOrder || 'linear'}
              onChange={e => onUpdateOverride(selectedIso, { fitOrder: e.target.value })}
            >
              <option value="linear">Linear</option>
              <option value="linear_zero">Linear thru 0</option>
              <option value="quadratic">Quadratic</option>
            </select>
            <InfoTip topic="fit_order" size={14} />
            <select
              className="input input-xs"
              value={cal?.weighting || 'none'}
              onChange={e => onUpdateOverride(selectedIso, { weighting: e.target.value })}
            >
              <option value="none">Weight: None</option>
              <option value="1/x">Weight: 1/x</option>
              <option value="1/x2">Weight: 1/x²</option>
            </select>
            <InfoTip topic="weighting" size={14} />
            <select
              className="input input-xs"
              value={cal?.blankSubtraction || 'none'}
              onChange={e => onUpdateOverride(selectedIso, { blankSubtraction: e.target.value })}
            >
              <option value="none">Blank: Intercept Fit</option>
              <option value="mean_blank">Blank: Subtract Mean</option>
            </select>
            <InfoTip topic="blank_subtraction" size={14} />
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1" style={{ fontSize: 11.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={showUnknowns} onChange={onToggleUnknowns} />
              Show Unknowns
            </label>
            <label className="flex items-center gap-1" style={{ fontSize: 11.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={logScale} onChange={onToggleLog} />
              Log-Log
            </label>
          </div>
        </div>

        {/* Stat Strip with live plugged-in formula InfoTips */}
        <div className="q-stat-strip">
          <div className="q-stat-pill">
            <span className="q-stat-label flex items-center gap-1">R² <InfoTip customInfo={buildMetricExplanation('r2', cal)} size={13} /></span>
            <span className={`q-stat-value ${fit ? (fit.r2 >= s.qcLimits.minR2 ? 'text-pass' : 'text-warn') : ''}`}>
              {fit ? fit.r2.toFixed(5) : 'N/A'}
            </span>
          </div>
          <div className="q-stat-pill">
            <span className="q-stat-label flex items-center gap-1">BEC ({unit}) <InfoTip customInfo={buildMetricExplanation('bec', cal)} size={13} /></span>
            <span className="q-stat-value">{fmtMetric(cal?.bec, 3)}</span>
          </div>
          <div className="q-stat-pill">
            <span className="q-stat-label flex items-center gap-1">LoD 3σ ({unit}) <InfoTip customInfo={buildMetricExplanation('lod', cal)} size={13} /></span>
            <span className="q-stat-value">{fmtMetric(cal?.lod, 3)}</span>
          </div>
          <div className="q-stat-pill">
            <span className="q-stat-label flex items-center gap-1">LoQ 10σ ({unit}) <InfoTip customInfo={buildMetricExplanation('loq', cal)} size={13} /></span>
            <span className="q-stat-value">{fmtMetric(cal?.loq, 3)}</span>
          </div>
          <div className="q-stat-pill">
            <span className="q-stat-label">Sensitivity (Slope)</span>
            <span className="q-stat-value">{fit ? fmtMetric(fit.slope, 2) : 'N/A'}</span>
          </div>
          <div className="q-stat-pill">
            <span className="q-stat-label flex items-center gap-1">Assigned IS <InfoTip topic="is_correction" size={13} /></span>
            <span className="q-stat-value">{cal?.assignedIS || 'None'}</span>
          </div>
        </div>

        {/* Standards Used in Fit — Quick Toggle Strip */}
        {(cal?.allStdPoints?.length || 0) > 0 && (
          <div className="q-std-picker-bar">
            <div className="flex items-center gap-2 wrap">
              <span className="text-muted" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Standards in Fit:
              </span>
              {(cal.allStdPoints || []).map(pt => (
                <button
                  key={pt.id}
                  type="button"
                  className={`q-std-pill ${!pt.excluded ? 'active' : 'excluded'}`}
                  onClick={() => onToggleExclude(selectedIso, pt.id, stdScope)}
                  title={pt.excluded
                    ? `Excluded (${pt.excludedGlobally ? 'All analytes' : selectedIso}) — click to include`
                    : `Included (${pt.x ?? '?'} ${unit}) — click to exclude`}
                >
                  <span>{pt.excluded ? '✗' : '✓'}</span>
                  <span>{pt.label}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <select
                className="input input-xs"
                value={stdScope}
                onChange={e => onChangeStdScope(e.target.value)}
                title="Choose whether toggling a standard applies to all analytes in the run or only the selected analyte"
              >
                <option value="all">Apply to: All Analytes in Run</option>
                <option value="analyte">Apply to: {selectedIso} Only</option>
              </select>
              {Object.values(s.excludedStandards || {}).some(arr => arr?.length > 0) && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onApplyStdsToAll(selectedIso)}
                  title="Copy this analyte's active standards to all analytes in the run"
                >
                  Apply to All Analytes
                </button>
              )}
            </div>
          </div>
        )}

        {!fit ? (
          <div className="q-card empty-box">
            <h3>No calibration curve for {selectedIso}</h3>
            <p>Requires at least 2 evaluated standards with valid nominal concentrations and raw CPS intensities.</p>
          </div>
        ) : (
          <>
            <div className="q-cal-plots-grid">
              <div className="q-card" style={{ padding: 10 }}>
                <div className="q-inspector-card-title">Calibration Curve — 95% Confidence Band</div>
                <div ref={mainPlotRef} style={{ height: 320, width: '100%' }} />
              </div>
              <div className="q-card" style={{ padding: 10 }}>
                <div className="q-inspector-card-title">Back-Calculated Standard % Error</div>
                <div ref={residPlotRef} style={{ height: 320, width: '100%' }} />
              </div>
            </div>

            {/* Standards Verification Table */}
            <div className="q-card" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
                Standards Verification (click checkbox to include/exclude from fit)
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="q-table">
                  <thead>
                    <tr>
                      <th style={{ width: 50 }}>Incl.</th>
                      <th>Standard</th>
                      <th className="num">Nominal ({unit})</th>
                      <th className="num">Back-Calc ({unit})</th>
                      <th className="num">Signal (cps)</th>
                      <th className="num">%RSD</th>
                      <th className="num">% Recovery</th>
                      <th className="num">% Error</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(cal.stdVerification || []).map(v => (
                      <tr key={v.id} className={v.excluded ? 'row-excluded' : ''}>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={!v.excluded}
                            onChange={() => onToggleExclude(selectedIso, v.id, stdScope)}
                            style={{ cursor: 'pointer' }}
                          />
                        </td>
                        <td style={{ fontWeight: 500 }}>{v.label}</td>
                        <td className="num">{v.x != null ? v.x.toFixed(3) : '—'}</td>
                        <td className="num">{v.backCalc != null ? v.backCalc.toFixed(3) : '—'}</td>
                        <td className="num">{v.y != null ? Math.round(v.y).toLocaleString() : '—'}</td>
                        <td className="num">{v.rsd != null ? `${v.rsd.toFixed(2)}%` : '—'}</td>
                        <td className="num">{v.recoveryPct != null ? `${v.recoveryPct.toFixed(1)}%` : '—'}</td>
                        <td className={`num ${v.errorPct != null ? (Math.abs(v.errorPct) > s.qcLimits.stdRecoveryPct ? 'text-fail' : 'text-pass') : ''}`}>
                          {v.errorPct != null ? `${v.errorPct > 0 ? '+' : ''}${v.errorPct.toFixed(2)}%` : '—'}
                        </td>
                        <td>
                          {v.excluded ? (
                            <span className="badge badge-gray">
                              Excluded ({v.excludedGlobally ? 'All' : selectedIso})
                            </span>
                          ) : v.pass === true ? (
                            <span className="badge badge-pass">Pass</span>
                          ) : v.pass === false ? (
                            <span className="badge badge-fail">Fail</span>
                          ) : (
                            <span className="badge badge-gray">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ─── 2. Multi-Curve Grid View (Qtegra Calibration PDF Style) ─────────────── */
function MultiCurveGridPanel({ evRun, gridAnalytes, onToggleAnalyte, onSetAnalytes, onToggleExclude, isDark }) {
  const nonIS = evRun.analytes.filter(a => !evRun.calibrations?.[a]?.isIS);

  return (
    <div className="flex-col" style={{ flex: 1, overflow: 'hidden' }}>
      <div className="q-view-toolbar">
        <div className="flex items-center gap-2 wrap" style={{ flex: 1 }}>
          <span className="text-muted" style={{ fontSize: 11.5 }}>Select up to 6:</span>
          {nonIS.map(iso => (
            <button
              key={iso}
              className={`btn btn-sm ${gridAnalytes.includes(iso) ? 'btn-primary' : ''}`}
              onClick={() => onToggleAnalyte(iso)}
            >
              {iso}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <button className="btn btn-sm" onClick={() => onSetAnalytes(nonIS.slice(0, 6))}>First 6</button>
          <button className="btn btn-sm" onClick={() => onSetAnalytes([])}>Clear</button>
        </div>
      </div>

      <div className="q-view-scroll">
        {gridAnalytes.length === 0 ? (
          <div className="empty-box">Select one or more analytes above to display side-by-side calibration curves.</div>
        ) : (
          <div className="q-multi-cal-grid">
            {gridAnalytes.map(iso => (
              <MiniCurveCard
                key={iso}
                evRun={evRun}
                isotope={iso}
                onRemove={() => onToggleAnalyte(iso)}
                onToggleExclude={(id) => onToggleExclude(iso, id)}
                isDark={isDark}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MiniCurveCard({ evRun, isotope, onRemove, onToggleExclude, isDark }) {
  const plotRef = useRef(null);
  const cal = evRun.calibrations?.[isotope];
  const fit = cal?.fit;
  const theme = getPlotlyTheme(isDark);
  const unit = cal?.unit || 'ppb';

  useEffect(() => {
    if (!plotRef.current || !fit) return;
    const incl = cal.includedPoints || [];
    const excl = (cal.allStdPoints || []).filter(p => p.excluded && p.x != null && p.y != null);
    const maxX = Math.max(...(cal.allStdPoints || []).map(p => p.x || 0), 1) * 1.1;
    const xs = [];
    for (let i = 0; i <= 30; i++) xs.push((maxX * i) / 30);
    const ys = xs.map(x => fit.predictY(x));
    const band = fit.confidenceBand(xs);

    const traces = [
      {
        x: [...xs, ...[...xs].reverse()],
        y: [...band.upper, ...[...band.lower].reverse()],
        fill: 'toself', fillcolor: theme.ciBandFill, line: { color: 'transparent' },
        hoverinfo: 'skip', showlegend: false,
      },
      {
        x: xs, y: ys, type: 'scatter', mode: 'lines',
        line: { color: theme.primaryBlue, width: 1.5 }, showlegend: false, hoverinfo: 'skip',
      },
      {
        x: incl.map(p => p.x), y: incl.map(p => p.y), type: 'scatter', mode: 'markers',
        marker: { color: theme.primaryBlue, size: 6 }, text: incl.map(p => p.label),
        hovertemplate: '<b>%{text}</b><br>%{x:.3f} → %{y:,.0f} cps<extra></extra>', showlegend: false,
      },
      ...(excl.length ? [{
        x: excl.map(p => p.x), y: excl.map(p => p.y), type: 'scatter', mode: 'markers',
        marker: { color: theme.failColor, size: 7, symbol: 'x' }, hoverinfo: 'skip', showlegend: false,
      }] : []),
    ];

    Plotly.react(plotRef.current, traces, {
      paper_bgcolor: theme.paperBg, plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 9.5, family: 'Inter, sans-serif' },
      margin: { t: 8, r: 10, b: 32, l: 54 },
      xaxis: { title: { text: unit, standoff: 2 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      yaxis: { title: { text: 'cps', standoff: 2 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
    }, { responsive: true, displayModeBar: false });
  }, [cal, fit, unit, isDark]);

  return (
    <div className="q-mini-cal-card">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="mono" style={{ fontWeight: 700 }}>{isotope}</span>
          {fit && (
            <span className={`badge ${fit.r2 >= evRun.settings.qcLimits.minR2 ? 'badge-pass' : 'badge-warn'}`}>
              R²={fit.r2.toFixed(4)}
            </span>
          )}
          {cal?.bec != null && <span className="badge badge-gray">BEC: {fmtMetric(cal.bec, 2)}</span>}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onRemove}>×</button>
      </div>
      {fit ? (
        <>
          <div className="mono text-secondary" style={{ fontSize: 10.5 }}>{fit.equationStr}</div>
          <div ref={plotRef} style={{ height: 170, width: '100%' }} />
          <div className="flex wrap gap-1">
            {(cal.stdVerification || []).map(v => (
              <button
                key={v.id}
                className={`q-std-chip ${v.excluded ? 'excluded' : ''}`}
                onClick={() => onToggleExclude(v.id)}
                title="Click to exclude/include standard"
              >
                <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.label}</span>
                {v.errorPct != null && <span className="mono text-muted">({v.errorPct > 0 ? '+' : ''}{v.errorPct.toFixed(1)}%)</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="empty-box" style={{ padding: 20 }}>Not enough standards</div>
      )}
    </div>
  );
}

/* ─── 3. Standard Addition View ───────────────────────────────────────────── */
function StandardAdditionPanel({ evRun, isDark }) {
  const groups = evRun.stdAddGroups || [];
  const nonIS = evRun.analytes.filter(a => !evRun.calibrations?.[a]?.isIS);
  const [groupIdx, setGroupIdx] = useState(0);
  const [selectedIso, setSelectedIso] = useState(nonIS[0] || evRun.analytes[0] || '');
  const plotRef = useRef(null);
  const theme = getPlotlyTheme(isDark);

  const activeGroup = groups[groupIdx];
  const curve = activeGroup?.curves?.[selectedIso];
  const unit = evRun.units?.[selectedIso] || 'ppb';

  useEffect(() => {
    if (!plotRef.current || !curve?.fit) return;
    const fit = curve.fit;
    const pts = curve.points;
    const xIntercept = fit.slope !== 0 ? -fit.intercept / fit.slope : 0;
    const xMin = Math.min(xIntercept * 1.15, 0);
    const xMax = Math.max(...pts.map(p => p.x)) * 1.1;

    Plotly.react(plotRef.current, [
      {
        x: [xMin, xMax],
        y: [fit.predictY(xMin), fit.predictY(xMax)],
        type: 'scatter', mode: 'lines',
        line: { color: theme.primaryBlue, width: 2 },
        name: `Fit (R²=${fit.r2.toFixed(4)})`,
      },
      {
        x: pts.map(p => p.x),
        y: pts.map(p => p.y),
        type: 'scatter', mode: 'markers',
        marker: { color: theme.primaryBlue, size: 9, line: { color: '#fff', width: 1.5 } },
        text: pts.map(p => p.label),
        name: 'Spikes',
      },
      ...(xIntercept < 0 ? [{
        x: [xIntercept], y: [0], type: 'scatter', mode: 'markers',
        marker: { color: theme.passColor, size: 11, symbol: 'diamond' },
        name: `Unspiked Conc = ${Math.abs(xIntercept).toFixed(3)} ${unit}`,
      }] : []),
    ], {
      paper_bgcolor: theme.paperBg, plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 11.5, family: 'Inter, sans-serif' },
      margin: { t: 20, r: 20, b: 50, l: 75 },
      xaxis: { title: { text: `Added Spike (${unit})`, standoff: 8 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      yaxis: { title: { text: 'Signal (cps)', standoff: 8 }, gridcolor: theme.gridColor, zerolinecolor: theme.zeroLineColor },
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1 },
    }, { responsive: true, displayModeBar: false });
  }, [curve, unit, isDark]);

  return (
    <div className="q-view-scroll flex-col gap-3">
      <div className="q-card flex items-center gap-3 wrap" style={{ padding: 12 }}>
        <label className="text-secondary" style={{ fontSize: 12 }}>Sample Group:</label>
        <select className="input" style={{ width: 180 }} value={groupIdx} onChange={e => setGroupIdx(Number(e.target.value))}>
          {groups.map((g, i) => <option key={g.groupName} value={i}>{g.groupName} ({g.items.length} pts)</option>)}
        </select>
        <label className="text-secondary" style={{ fontSize: 12 }}>Analyte:</label>
        <select className="input" style={{ width: 160 }} value={selectedIso} onChange={e => setSelectedIso(e.target.value)}>
          {nonIS.map(iso => <option key={iso} value={iso}>{iso}</option>)}
        </select>
        {curve && (
          <div className="flex gap-3 items-center" style={{ marginLeft: 'auto' }}>
            <span className="badge badge-pass">
              Extrapolated: {curve.unspikedConc != null ? `${curve.unspikedConc.toFixed(3)} ${unit}` : 'N/A'}
            </span>
            <span className="badge badge-gray">
              Qtegra ZeroStd: {curve.importedZeroConc != null ? `${curve.importedZeroConc.toFixed(3)} ${unit}` : 'N/A'}
            </span>
          </div>
        )}
      </div>

      <div className="q-card" style={{ padding: 12 }}>
        <div ref={plotRef} style={{ height: 340, width: '100%' }} />
      </div>
    </div>
  );
}
