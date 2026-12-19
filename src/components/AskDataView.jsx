import { useState, useMemo, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { buildUnifiedStudyRecords } from '../engine/studyEngine';
import { parseNaturalQuery, executeQueryPlan } from '../engine/naturalQueryParser';
import { getPlotlyTheme } from '../utils/plotlyTheme';
import { IconDownload, IconSparkles } from './Icons';

export default function AskDataView({
  allRuns,
  studyMeta,
  onUpdateStudyMeta,
  onLoadMultiYearDemo,
  isDark,
}) {
  const [concMode, setConcMode] = useState('active'); // 'active' | 'orig_prep'
  const [showMetaDrawer, setShowMetaDrawer] = useState(false);

  const records = useMemo(
    () => buildUnifiedStudyRecords(allRuns, studyMeta, concMode),
    [allRuns, studyMeta, concMode]
  );

  const availableContext = useMemo(() => {
    const baseSet = new Set();
    const yearSet = new Set();
    records.forEach(r => {
      baseSet.add(r.baseIsotope);
      yearSet.add(r.year);
    });
    return {
      baseIsotopes: Array.from(baseSet),
      sites: studyMeta?.siteOrder || [],
      years: Array.from(yearSet).sort(),
      runs: allRuns,
    };
  }, [records, studyMeta, allRuns]);

  // Tailored default prompt & clickable examples based on loaded runs
  const defaultPrompt = useMemo(() => {
    const firstSite = availableContext.sites[1]?.displayName || availableContext.sites[0]?.displayName || 'Site 1';
    const hasMg = availableContext.baseIsotopes.some(i => /Mg$/i.test(i));
    const elemWord = hasMg ? 'magnesium' : (availableContext.baseIsotopes[0] || 'magnesium');
    if (availableContext.years.length >= 2) {
      return `Show ${elemWord} at ${firstSite} across all years and across all sites per year`;
    }
    return `Compare ${elemWord} across all sites`;
  }, [availableContext.sites.length, availableContext.years.length, availableContext.baseIsotopes[0]]);

  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [overrides, setOverrides] = useState({}); // { analyte, focusSiteKey, chartStyle, logY }

  useEffect(() => {
    if (!submittedQuery && defaultPrompt && allRuns.length > 0) {
      setQueryInput(defaultPrompt);
      setSubmittedQuery(defaultPrompt);
    }
  }, [defaultPrompt, allRuns.length]);

  const parsedPlan = useMemo(() => {
    if (!submittedQuery || !availableContext.baseIsotopes.length) return null;
    const base = parseNaturalQuery(submittedQuery, availableContext);
    return {
      ...base,
      analytes: overrides.analyte ? [overrides.analyte, ...base.analytes.filter(a => a !== overrides.analyte)] : base.analytes,
      focusSiteKey: overrides.focusSiteKey || base.focusSiteKey,
      chartStyle: overrides.chartStyle || base.chartStyle,
      logY: overrides.logY !== undefined ? overrides.logY : base.logY,
    };
  }, [submittedQuery, availableContext, overrides]);

  const result = useMemo(
    () => (parsedPlan ? executeQueryPlan(parsedPlan, records, studyMeta) : null),
    [parsedPlan, records, studyMeta]
  );

  const runQuery = (text) => {
    const clean = String(text ?? queryInput).trim();
    if (!clean) return;
    setQueryInput(clean);
    setSubmittedQuery(clean);
    setOverrides({});
  };

  const exampleChips = useMemo(() => {
    const s1 = availableContext.sites[1]?.displayName || availableContext.sites[0]?.displayName || 'Site 1';
    const isos = availableContext.baseIsotopes;
    const mg = isos.some(i => /Mg$/i.test(i)) ? 'magnesium' : (isos[0] || '24Mg');
    const ca = isos.some(i => /Ca$/i.test(i)) ? 'calcium' : (isos[1] || '44Ca');
    const pb = isos.some(i => /Pb$/i.test(i)) ? 'lead' : (isos[isos.length - 1] || '208Pb');
    const fe = isos.some(i => /Fe$/i.test(i)) ? 'iron' : (isos[2] || '56Fe');
    const mn = isos.some(i => /Mn$/i.test(i)) ? 'manganese' : (isos[3] || '55Mn');
    return [
      `Show ${mg} at ${s1} across all years and across all sites per year`,
      `Which site has the highest ${pb}?`,
      `Compare ${fe} and ${mn} across all sites`,
      `Plot ${mg} vs ${ca} correlation`,
      `Heatmap of ${mg}, ${ca}, ${fe}, ${pb} across all sites`,
    ];
  }, [availableContext.sites, availableContext.baseIsotopes]);

  const moveSite = (idx, dir) => {
    const nextIdx = idx + dir;
    const arr = [...(studyMeta?.siteOrder || [])];
    if (nextIdx < 0 || nextIdx >= arr.length) return;
    [arr[idx], arr[nextIdx]] = [arr[nextIdx], arr[idx]];
    onUpdateStudyMeta({ ...studyMeta, siteOrder: arr });
  };

  const updateSiteKm = (idx, kmStr) => {
    const arr = [...(studyMeta?.siteOrder || [])];
    const km = kmStr === '' ? null : parseFloat(kmStr);
    arr[idx] = { ...arr[idx], riverKm: isNaN(km) ? null : km };
    onUpdateStudyMeta({ ...studyMeta, siteOrder: arr });
  };

  const updateRunYear = (runId, yearVal) => {
    onUpdateStudyMeta({
      ...studyMeta,
      runYears: { ...(studyMeta?.runYears || {}), [runId]: yearVal },
    });
  };

  if (allRuns.length === 0) {
    return (
      <div className="empty-box" style={{ height: '100%' }}>
        <h3>Ask Your Data — Offline Plain-English Query</h3>
        <p style={{ maxWidth: 480 }}>
          Load one or more Qtegra LabBooks (or load the 5-Year Multi-Site Demo) to ask plain-English
          questions about your elements, sites, and collection years — 100% offline in JavaScript with no LLM required.
        </p>
        <button className="btn btn-primary" onClick={onLoadMultiYearDemo}>
          <IconSparkles size={14} /> Load 5-Year Multi-Site Demo (2022–2026)
        </button>
      </div>
    );
  }

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {/* Header */}
      <div className="q-view-header">
        <div className="q-view-title">
          Ask Your Data
          <span className="badge badge-pass">Offline JS · No LLM</span>
          <span className="badge badge-blue">{availableContext.years.length} yr(s) · {availableContext.sites.length} sites</span>
        </div>
        <div className="flex items-center gap-2 wrap">
          <button
            className={`btn btn-sm ${showMetaDrawer ? 'btn-primary' : ''}`}
            onClick={() => setShowMetaDrawer(v => !v)}
          >
            Edit Years &amp; Site Order
          </button>
          {availableContext.years.length < 3 && (
            <button className="btn btn-sm" onClick={onLoadMultiYearDemo}>
              <IconSparkles size={13} /> Load 5-Year Demo
            </button>
          )}
        </div>
      </div>

      {/* Plain-English Query Bar */}
      <div className="q-ask-bar">
        <form
          className="flex gap-2"
          onSubmit={e => { e.preventDefault(); runQuery(queryInput); }}
        >
          <input
            className="input"
            style={{ flex: 1, fontSize: 13, padding: '7px 11px' }}
            placeholder='Ask in plain English, e.g. "Show magnesium at Pineview Outlet across 5 years and across all sites per year"'
            value={queryInput}
            onChange={e => setQueryInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">Ask / Plot</button>
        </form>

        {/* Clickable Example Chips */}
        <div className="flex wrap gap-1" style={{ marginTop: 7 }}>
          <span className="text-muted" style={{ fontSize: 11, marginRight: 4, alignSelf: 'center' }}>Try:</span>
          {exampleChips.map((chip, i) => (
            <button
              key={i}
              type="button"
              className="q-std-chip"
              onClick={() => runQuery(chip)}
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Transparent Editable Interpretation Strip */}
        {parsedPlan && (
          <div className="flex items-center gap-2 wrap" style={{ marginTop: 8, paddingTop: 7, borderTop: '1px solid var(--border-subtle)', fontSize: 11.5 }}>
            <span className="text-muted" style={{ fontWeight: 600 }}>Interpreted as:</span>
            <select
              className="input input-xs"
              value={parsedPlan.analytes[0] || ''}
              onChange={e => setOverrides(prev => ({ ...prev, analyte: e.target.value }))}
              title="Primary analyte"
            >
              {availableContext.baseIsotopes.map(iso => <option key={iso} value={iso}>Element: {iso}</option>)}
            </select>
            {parsedPlan.tasks.includes('site_over_years') && (
              <select
                className="input input-xs"
                value={parsedPlan.focusSiteKey || ''}
                onChange={e => setOverrides(prev => ({ ...prev, focusSiteKey: e.target.value }))}
                title="Focus site for single-site time series"
              >
                {availableContext.sites.map(s => <option key={s.siteKey} value={s.siteKey}>Site: {s.displayName}</option>)}
              </select>
            )}
            <select
              className="input input-xs"
              value={parsedPlan.chartStyle}
              onChange={e => setOverrides(prev => ({ ...prev, chartStyle: e.target.value }))}
            >
              <option value="auto">Chart: Auto</option>
              <option value="line">Chart: Line</option>
              <option value="bar">Chart: Bar</option>
              <option value="heatmap">Chart: Heatmap</option>
            </select>
            <select
              className="input input-xs"
              value={concMode}
              onChange={e => setConcMode(e.target.value)}
            >
              <option value="active">Data: Solution Conc.</option>
              <option value="orig_prep">Data: Original Sample (Prep)</option>
            </select>
            <label className="flex items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(parsedPlan.logY)}
                onChange={e => setOverrides(prev => ({ ...prev, logY: e.target.checked }))}
              />
              Log Y
            </label>
          </div>
        )}
      </div>

      {/* Collapsible Study Metadata & River Transect Order Drawer */}
      {showMetaDrawer && (
        <div className="q-transect-drawer">
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="q-pub-section-title">Loaded Datasets → Collection Year</div>
            <div className="flex-col gap-1" style={{ maxHeight: 155, overflowY: 'auto' }}>
              {allRuns.map(r => (
                <div key={r.id} className="flex items-center justify-between gap-2">
                  <span style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.filename}>
                    {r.filename.replace(/\.[^.]+$/, '')}
                  </span>
                  <input
                    className="input input-mono input-xs"
                    style={{ width: 72, textAlign: 'center' }}
                    value={studyMeta?.runYears?.[r.id] || ''}
                    onChange={e => updateRunYear(r.id, e.target.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          <div style={{ flex: 1.4, minWidth: 280 }}>
            <div className="q-pub-section-title">Site Display Order</div>
            <div className="flex-col gap-1" style={{ maxHeight: 155, overflowY: 'auto' }}>
              {(studyMeta?.siteOrder || []).map((site, idx) => (
                <div key={site.siteKey} className="flex items-center gap-2">
                  <span className="text-muted mono" style={{ width: 20, fontSize: 11 }}>{idx + 1}.</span>
                  <span style={{ flex: 1, fontSize: 12, fontWeight: 500 }}>{site.displayName}</span>
                  <input
                    type="number" step="any" placeholder="pos"
                    className="input input-mono input-xs" style={{ width: 62, textAlign: 'right' }}
                    value={site.riverKm ?? ''}
                    onChange={e => updateSiteKm(idx, e.target.value)}
                    title="Optional numeric position or distance (e.g., km, depth, or index)"
                  />
                  <button className="btn btn-sm" style={{ padding: '1px 6px' }} disabled={idx === 0} onClick={() => moveSite(idx, -1)}>↑</button>
                  <button className="btn btn-sm" style={{ padding: '1px 6px' }} disabled={idx === (studyMeta?.siteOrder?.length || 1) - 1} onClick={() => moveSite(idx, 1)}>↓</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Results Area */}
      <div className="q-view-scroll flex-col gap-3">
        {result?.answerSentences?.length > 0 && (
          <div className="q-ask-answer">
            {result.answerSentences.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}

        {result?.charts?.length > 0 && (
          <div className={`q-ask-charts-grid ${result.charts.length >= 2 ? 'two-col' : ''}`}>
            {result.charts.map(chart => (
              <AskChartCard key={chart.id} chart={chart} isDark={isDark} />
            ))}
          </div>
        )}

        {result?.table?.rows?.length > 0 && (
          <div className="q-card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '7px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
              Underlying Data Table
            </div>
            <div style={{ overflowX: 'auto', maxHeight: 300 }}>
              <table className="q-table">
                <thead>
                  <tr>
                    {result.table.headers.map((h, i) => (
                      <th key={i} className={i === 0 ? '' : 'num'}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.table.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {r.map((cell, cIdx) => (
                        <td key={cIdx} className={cIdx === 0 ? '' : 'num'} style={cIdx === 0 ? { fontWeight: 500 } : undefined}>
                          {cell}
                        </td>
                      ))}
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

function AskChartCard({ chart, isDark }) {
  const plotRef = useRef(null);
  const theme = getPlotlyTheme(isDark);

  useEffect(() => {
    if (!plotRef.current) return;
    Plotly.react(plotRef.current, chart.traces, {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, family: 'Inter, sans-serif', size: 11.5 },
      margin: { t: 16, r: 18, b: 70, l: 68 },
      barmode: chart.barmode,
      xaxis: {
        type: chart.isHeatmap ? 'category' : undefined,
        title: { text: chart.xTitle, standoff: 8 },
        gridcolor: theme.gridColor,
        tickangle: -25,
        automargin: true,
      },
      yaxis: {
        type: chart.isHeatmap ? 'category' : (chart.logY ? 'log' : 'linear'),
        title: { text: chart.yTitle, standoff: 8 },
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        automargin: true,
      },
      legend: { bgcolor: theme.legendBg, bordercolor: theme.legendBorder, borderwidth: 1 },
    }, { responsive: true, displayModeBar: false });
  }, [chart, isDark]);

  const download = (format) => {
    if (!plotRef.current) return;
    Plotly.downloadImage(plotRef.current, {
      format,
      width: 720,
      height: 420,
      scale: format === 'svg' ? 1 : 3.125,
      filename: `QtegraStudio_${chart.id}`,
    });
  };

  return (
    <div className="q-card" style={{ padding: 12 }}>
      <div className="flex items-center justify-between gap-2" style={{ marginBottom: 6 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{chart.title}</div>
          <div className="text-muted" style={{ fontSize: 11 }}>{chart.subtitle}</div>
        </div>
        <div className="flex gap-1">
          <button className="btn btn-sm" onClick={() => download('svg')} title="Export Vector SVG">
            <IconDownload size={12} /> SVG
          </button>
          <button className="btn btn-sm" onClick={() => download('png')} title="Export 300 DPI PNG">
            <IconDownload size={12} /> PNG
          </button>
        </div>
      </div>
      <div ref={plotRef} style={{ height: 300, width: '100%' }} />
    </div>
  );
}
