import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { getPlotlyTheme, RUN_PALETTE } from '../utils/plotlyTheme';
import InfoTip from './InfoTip';

export default function InternalStandardsView({ evRun, onUpdateSettings, onOpenAnalytesSetup, navFocus, isDark }) {
  const plotRef = useRef(null);
  const rowRefs = useRef({});
  const theme = getPlotlyTheme(isDark);

  const isList = evRun?.internalStandards || [];
  const s = evRun?.settings || {};
  const qcLimits = s.qcLimits || { isMinPct: 80, isMaxPct: 120 };

  // Scroll to jumped-to sample row when navigating from Step-by-Step Math Trace
  useEffect(() => {
    if (!navFocus?.sampleId) return;
    setTimeout(() => {
      const el = rowRefs.current[navFocus.sampleId];
      if (el?.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 60);
  }, [navFocus?.seq]);

  useEffect(() => {
    if (!plotRef.current || !evRun || !isList.length) return;

    const traces = isList.map((isIso, idx) => {
      const st = evRun.isStats?.[isIso];
      const series = (st?.series || []).filter(p => p.evaluate && p.pct != null);
      const color = RUN_PALETTE[idx % RUN_PALETTE.length];
      return {
        x: series.map(p => `${p.idx}. ${p.label}`),
        y: series.map(p => p.pct),
        type: 'scatter',
        mode: 'lines+markers',
        name: isIso,
        line: { color, width: 2 },
        marker: {
          size: series.map(p => p.sampleId === navFocus?.sampleId ? 11 : 7),
          color: series.map(p => !p.pass ? theme.failColor : color),
          line: { color: '#ffffff', width: 1.2 },
        },
        hovertemplate: `<b>${isIso}</b><br>%{x}<br>Recovery: %{y:.1f}%<extra></extra>`,
      };
    });

    Plotly.react(plotRef.current, traces, {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, family: 'Inter, sans-serif', size: 11 },
      margin: { t: 18, r: 20, b: 84, l: 64 },
      xaxis: { gridcolor: theme.gridColor, tickangle: -35, automargin: true },
      yaxis: {
        title: { text: 'IS Recovery (%)', standoff: 8 },
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        range: [Math.min(50, qcLimits.isMinPct - 15), Math.max(140, qcLimits.isMaxPct + 15)],
      },
      shapes: [
        {
          type: 'rect', xref: 'paper', x0: 0, x1: 1,
          y0: qcLimits.isMinPct, y1: qcLimits.isMaxPct,
          fillcolor: theme.isBandFill, line: { width: 0 },
        },
        {
          type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 100, y1: 100,
          line: { color: theme.zeroLineColor, dash: 'dot', width: 1.5 },
        },
        {
          type: 'line', xref: 'paper', x0: 0, x1: 1, y0: qcLimits.isMaxPct, y1: qcLimits.isMaxPct,
          line: { color: theme.warnColor, dash: 'dash', width: 1 },
        },
        {
          type: 'line', xref: 'paper', x0: 0, x1: 1, y0: qcLimits.isMinPct, y1: qcLimits.isMinPct,
          line: { color: theme.warnColor, dash: 'dash', width: 1 },
        },
      ],
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1 },
    }, { responsive: true, displayModeBar: false });
  }, [evRun, isList, qcLimits.isMinPct, qcLimits.isMaxPct, navFocus?.sampleId, isDark]);

  if (!evRun) return <div className="empty-box">Open a LabBook to monitor internal standards.</div>;

  const isRefValue = s.isRefMode === 'custom_sample' && s.isRefSampleId
    ? `sample:${s.isRefSampleId}`
    : (s.isRefMode || 'mean_blank');

  const handleISRefChange = (val) => {
    if (!onUpdateSettings) return;
    if (val.startsWith('sample:')) {
      onUpdateSettings({ ...s, isRefMode: 'custom_sample', isRefSampleId: val.slice(7) });
    } else {
      onUpdateSettings({ ...s, isRefMode: val, isRefSampleId: null });
    }
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Internal Standards Monitoring
          <span className="badge badge-purple">{isList.length} IS configured</span>
          <span className="badge badge-gray">Acceptance: {qcLimits.isMinPct}% – {qcLimits.isMaxPct}%</span>
        </div>
        <div className="flex items-center gap-2 wrap">
          {onUpdateSettings && isList.length > 0 && (
            <>
              <label className="flex items-center gap-1" style={{ fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(s.useISCorrection)}
                  disabled={evRun.hasRawCPS === false}
                  onChange={e => onUpdateSettings({ ...s, useISCorrection: e.target.checked })}
                />
                Apply IS Normalization
              </label>
              <select
                className="input input-xs"
                style={{ width: 220 }}
                value={isRefValue}
                onChange={e => handleISRefChange(e.target.value)}
                title="Choose which sample(s) represent 100% IS recovery"
              >
                <option value="mean_blank">Reference (100%): Mean of Blanks</option>
                <option value="first_sample">Reference (100%): First Sample</option>
                <optgroup label="Normalize to Specific Sample">
                  {evRun.samples.map(smp => (
                    <option key={smp.id} value={`sample:${smp.id}`}>
                      Ref: #{smp.seqIdx + 1} {smp.label} ({smp.type})
                    </option>
                  ))}
                </optgroup>
              </select>
              <InfoTip topic="is_correction" />
            </>
          )}
          <button className="btn btn-sm" onClick={onOpenAnalytesSetup}>
            Configure IS Isotopes
          </button>
        </div>
      </div>

      {isList.length === 0 ? (
        <div className="empty-box">
          <h3>No Internal Standards Detected</h3>
          <p>
            No standard IS isotopes (45Sc, 72Ge, 89Y, 103Rh, 115In, 159Tb, 175Lu, 185Re, 193Ir, 209Bi) were found automatically.
            You can designate any isotope as an Internal Standard in <b>Analytes &amp; IS</b>.
          </p>
          <button className="btn btn-primary" onClick={onOpenAnalytesSetup}>Open Analytes &amp; IS Setup</button>
        </div>
      ) : (
        <div className="q-view-scroll flex-col gap-3">
          {/* KPI Cards per IS */}
          <div className="q-kpi-grid" style={{ marginBottom: 0 }}>
            {isList.map(isIso => {
              const st = evRun.isStats?.[isIso];
              if (!st) return null;
              return (
                <div key={isIso} className="q-kpi-card">
                  <div className="flex justify-between items-center">
                    <span className="q-kpi-label">IS · {isIso}</span>
                    <span className={`badge ${st.failCount > 0 ? 'badge-fail' : 'badge-pass'}`}>
                      {st.failCount > 0 ? `${st.failCount} Fail` : 'Pass'}
                    </span>
                  </div>
                  <div className="q-kpi-value">
                    {st.meanPct != null ? `${st.meanPct.toFixed(1)}%` : 'N/A'}
                  </div>
                  <div className="q-kpi-sub mono">
                    100% Ref: <strong>{st.refSourceLabel}</strong> ({st.refCPS != null ? Math.round(st.refCPS).toLocaleString() : '—'} cps)
                    <br />
                    Range: {st.minPct != null ? `${st.minPct.toFixed(1)}–${st.maxPct.toFixed(1)}%` : '—'} · RSD {st.rsdPct != null ? `${st.rsdPct.toFixed(1)}%` : '—'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Recovery Trend Plot */}
          <div className="q-card" style={{ padding: 12 }}>
            <div className="q-inspector-card-title">IS Recovery (%) Across Sample Sequence</div>
            <div ref={plotRef} style={{ height: 290, width: '100%' }} />
          </div>

          {/* Per-Sample IS Table */}
          <div className="q-card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
              Per-Sample Internal Standard Recoveries
            </div>
            <div style={{ overflowX: 'auto', maxHeight: 340 }}>
              <table className="q-table">
                <thead>
                  <tr>
                    <th className="num" style={{ width: 42 }}>#</th>
                    <th>Sample</th>
                    <th>Type</th>
                    {isList.map(isIso => (
                      <th key={`${isIso}-cps`} className="num">{isIso} (cps)</th>
                    ))}
                    {isList.map(isIso => (
                      <th key={`${isIso}-pct`} className="num">{isIso} (% Rec)</th>
                    ))}
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {evRun.samples.map(smp => {
                    const isFocused = navFocus?.sampleId === smp.id;
                    return (
                      <tr
                        key={smp.id}
                        ref={el => { rowRefs.current[smp.id] = el; }}
                        className={`row-${smp.type} ${!smp.evaluate ? 'row-excluded' : ''} ${isFocused ? 'q-row-focus' : ''}`}
                      >
                        <td className="num text-muted">{smp.seqIdx + 1}</td>
                        <td style={{ fontWeight: 500 }}>{smp.label}</td>
                        <td><span className="badge badge-gray">{smp.type}</span></td>
                        {isList.map(isIso => (
                          <td key={`${isIso}-cps`} className="num">
                            {smp.analytes[isIso]?.rawCPSAvg != null
                              ? Math.round(smp.analytes[isIso].rawCPSAvg).toLocaleString()
                              : '—'}
                          </td>
                        ))}
                        {isList.map(isIso => {
                          const pct = smp.isRecoveries?.[isIso];
                          const bad = pct != null && (pct < qcLimits.isMinPct || pct > qcLimits.isMaxPct);
                          return (
                            <td key={`${isIso}-pct`} className={`num ${bad ? 'cell-fail' : pct != null ? 'text-pass' : ''}`}>
                              {pct != null ? `${pct.toFixed(1)}%` : '—'}
                            </td>
                          );
                        })}
                        <td>
                          <span className={`badge ${smp.isPass ? 'badge-pass' : 'badge-fail'}`}>
                            {smp.isPass ? 'Pass' : 'Fail'}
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
      )}
    </div>
  );
}
