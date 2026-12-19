import { useState, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { getPlotlyTheme } from '../utils/plotlyTheme';
import InfoTip from './InfoTip';

function fmtVal(v, digits = 3) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-2 && v !== 0)) return v.toExponential(2);
  return v.toFixed(digits);
}

export default function BlanksLodView({ evRun, onUpdateSettings, navFocus, isDark }) {
  const nonIS = (evRun?.analytes || []).filter(a => !evRun?.calibrations?.[a]?.isIS);
  const [selectedIso, setSelectedIso] = useState('');
  const [sampleSearch, setSampleSearch] = useState('');
  const plotRef = useRef(null);
  const theme = getPlotlyTheme(isDark);

  useEffect(() => {
    if (nonIS.length && (!selectedIso || !nonIS.includes(selectedIso))) {
      setSelectedIso(nonIS[0]);
    }
  }, [evRun?.id]);

  // Respond to jump-to-source from Step-by-Step Math Trace
  useEffect(() => {
    if (navFocus?.isotope && nonIS.includes(navFocus.isotope)) {
      setSelectedIso(navFocus.isotope);
    }
  }, [navFocus?.seq]);

  useEffect(() => {
    if (!plotRef.current || !evRun || !selectedIso || !evRun.blanks?.length) return;
    const blanks = evRun.blanks;
    const ys = blanks.map(b =>
      evRun.hasRawCPS !== false
        ? (b.analytes[selectedIso]?.isCorrectedCPS ?? b.analytes[selectedIso]?.rawCPSAvg)
        : b.analytes[selectedIso]?.activeConc
    );

    Plotly.react(plotRef.current, [{
      x: blanks.map(b => `${b.seqIdx + 1}. ${b.label}`),
      y: ys,
      type: 'scatter',
      mode: 'lines+markers',
      line: { color: theme.primaryBlue, width: 2 },
      marker: { size: 8, color: theme.primaryBlue, line: { color: '#fff', width: 1.5 } },
      hovertemplate: '<b>%{x}</b><br>%{y:,.2f}<extra></extra>',
    }], {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, size: 11, family: 'Inter, sans-serif' },
      margin: { t: 14, r: 18, b: 60, l: 70 },
      xaxis: { gridcolor: theme.gridColor, automargin: true },
      yaxis: {
        title: { text: evRun.hasRawCPS !== false ? 'Blank Signal (cps)' : `Blank Conc (${evRun.units?.[selectedIso] || 'ppb'})`, standoff: 8 },
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
      },
    }, { responsive: true, displayModeBar: false });
  }, [evRun, selectedIso, isDark]);

  if (!evRun) return <div className="empty-box">Open a LabBook to inspect blanks and detection limits.</div>;

  const s = evRun.settings;
  const customIds = new Set(s.blankSampleIds || []);

  const toggleCustomBlank = (sampleId) => {
    if (!onUpdateSettings) return;
    const next = customIds.has(sampleId)
      ? (s.blankSampleIds || []).filter(id => id !== sampleId)
      : [...(s.blankSampleIds || []), sampleId];
    onUpdateSettings({ ...s, blankSubtraction: 'custom_sample', blankSampleIds: next });
  };

  const filteredSamples = evRun.samples.filter(smp =>
    !sampleSearch || smp.label.toLowerCase().includes(sampleSearch.toLowerCase())
  );

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Blanks, Procedural Blank Subtraction &amp; Detection Limits
          <span className="badge badge-info">{evRun.blanks.length} BLK rows</span>
        </div>
      </div>

      <div className="q-view-scroll flex-col gap-3">
        {/* Custom Blank Subtraction Card (supports microwave nitric digest blanks!) */}
        {onUpdateSettings && (
          <div className="q-card flex-col gap-2" style={{ padding: 12 }}>
            <div className="flex items-center justify-between wrap gap-2">
              <div className="flex items-center gap-2">
                <strong style={{ fontSize: 12.5 }}>Blank Subtraction Mode</strong>
                <InfoTip topic="blank_subtraction" />
              </div>
              <div className="seg-group">
                <button
                  className={`seg-btn ${s.blankSubtraction === 'none' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ ...s, blankSubtraction: 'none' })}
                >
                  None (Intercept Fit)
                </button>
                {evRun.hasRawCPS !== false && (
                  <button
                    className={`seg-btn ${s.blankSubtraction === 'mean_blank' ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ ...s, blankSubtraction: 'mean_blank' })}
                  >
                    Mean of Blanks ({evRun.blanks.length})
                  </button>
                )}
                <button
                  className={`seg-btn ${s.blankSubtraction === 'custom_sample' ? 'active' : ''}`}
                  onClick={() => {
                    const fallback = s.blankSampleIds?.length ? s.blankSampleIds : (evRun.blanks[0]?.id ? [evRun.blanks[0].id] : []);
                    onUpdateSettings({ ...s, blankSubtraction: 'custom_sample', blankSampleIds: fallback });
                  }}
                >
                  Custom Sample(s) ({customIds.size})
                </button>
              </div>
            </div>

            {s.blankSubtraction === 'custom_sample' && (
              <div className="flex-col gap-2" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
                <div className="flex items-center justify-between wrap gap-2">
                  <span className="text-secondary" style={{ fontSize: 11.5 }}>
                    Check 1 or more samples to subtract (e.g., a microwave-digested nitric acid procedural blank run as an unknown):
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-muted" style={{ fontSize: 11 }}>Subtract from:</span>
                    <select
                      className="input input-xs"
                      value={s.blankApplyScope || 'unknowns'}
                      onChange={e => onUpdateSettings({ ...s, blankApplyScope: e.target.value })}
                    >
                      <option value="unknowns">Unknowns &amp; QC only (Procedural / Digest Blank)</option>
                      <option value="all">All Samples incl. Calibration Standards</option>
                    </select>
                    <input
                      className="input input-xs"
                      style={{ width: 150 }}
                      placeholder="Filter samples…"
                      value={sampleSearch}
                      onChange={e => setSampleSearch(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex wrap gap-1" style={{ maxHeight: 96, overflowY: 'auto' }}>
                  {filteredSamples.map(smp => {
                    const checked = customIds.has(smp.id);
                    return (
                      <button
                        key={smp.id}
                        type="button"
                        className={`btn btn-sm ${checked ? 'btn-primary' : ''}`}
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => toggleCustomBlank(smp.id)}
                      >
                        {checked ? '✓ ' : ''}#{smp.seqIdx + 1} {smp.label} ({smp.type})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Blank Carryover Trend */}
        {evRun.blanks.length > 0 && (
          <div className="q-card" style={{ padding: 12 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
              <div className="q-inspector-card-title" style={{ marginBottom: 0 }}>
                Sequential Blank Monitor (Carryover / Memory Effect Check)
              </div>
              <select className="input input-xs" style={{ width: 170 }} value={selectedIso} onChange={e => setSelectedIso(e.target.value)}>
                {nonIS.map(iso => <option key={iso} value={iso}>{iso}</option>)}
              </select>
            </div>
            <div ref={plotRef} style={{ height: 210, width: '100%' }} />
          </div>
        )}

        {/* Detection Limits Summary Table */}
        <div className="q-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
            Detection Limits &amp; Background Equivalent Concentration (3σ / 10σ Blank Method)
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="q-table">
              <thead>
                <tr>
                  <th>Analyte</th>
                  <th>Mode</th>
                  <th>Unit</th>
                  <th className="num">Blank Mean</th>
                  <th className="num">Blank SD</th>
                  <th className="num">Blank %RSD</th>
                  <th className="num">Slope (cps/unit)</th>
                  <th className="num">BEC</th>
                  <th className="num">LoD (3σ)</th>
                  <th className="num">LoQ (10σ)</th>
                </tr>
              </thead>
              <tbody>
                {nonIS.map(iso => {
                  const c = evRun.calibrations?.[iso];
                  const isFocused = navFocus?.isotope === iso;
                  return (
                    <tr key={iso} className={isFocused ? 'q-row-focus' : ''}>
                      <td className="mono" style={{ fontWeight: 600 }}>{iso}</td>
                      <td><span className={`badge ${c?.mode === 'KED' ? 'badge-purple' : 'badge-blue'}`}>{c?.mode || 'STD'}</span></td>
                      <td className="mono text-secondary">{c?.unit || 'ppb'}</td>
                      <td className="num">{fmtVal(c?.blankMean, 1)}</td>
                      <td className="num">{fmtVal(c?.blankSD, 2)}</td>
                      <td className="num">{c?.blankRSD != null ? `${c.blankRSD.toFixed(1)}%` : '—'}</td>
                      <td className="num">{c?.fit ? fmtVal(c.fit.slope, 2) : '—'}</td>
                      <td className="num">{fmtVal(c?.bec, 3)}</td>
                      <td className="num text-brand" style={{ fontWeight: 600 }}>{fmtVal(c?.lod, 3)}</td>
                      <td className="num">{fmtVal(c?.loq, 3)}</td>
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
