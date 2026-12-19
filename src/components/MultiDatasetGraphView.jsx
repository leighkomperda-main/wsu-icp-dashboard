import { useState, useMemo, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import {
  buildMultiDatasetRecords,
  buildMultiDatasetPlotSpec,
  DIM_LABELS,
} from '../engine/multiGraphEngine';
import { getPlotlyTheme, RUN_PALETTE } from '../utils/plotlyTheme';
import {
  COLOR_PALETTES,
  downloadCSVTable,
  copyTableToClipboard,
} from '../utils/publicationUtils';
import { IconDownload, IconSparkles, IconUpload } from './Icons';

const CHART_TYPES = [
  { key: 'grouped_bar', label: 'Grouped Bar' },
  { key: 'line', label: 'Line / Trend' },
  { key: 'box', label: 'Box & Whisker' },
  { key: 'scatter_strip', label: 'Scatter / Points' },
  { key: 'xy_scatter', label: 'XY Element Correlation' },
  { key: 'heatmap', label: 'Heatmap' },
];

const SAMPLE_TYPE_OPTIONS = [
  { key: 'unknown', label: 'Unknowns' },
  { key: 'standard', label: 'Standards' },
  { key: 'qc', label: 'QC' },
  { key: 'blank', label: 'Blanks' },
];

export default function MultiDatasetGraphView({
  allRuns,
  studyMeta,
  onAddFiles,
  onLoadDemo,
  onLoadMultiYearDemo,
  onSendToPublication,
  isDark,
}) {
  const [selectedRunIds, setSelectedRunIds] = useState(() => allRuns.map(r => r.id));
  const [sampleTypes, setSampleTypes] = useState(['unknown']);
  const [concMode, setConcMode] = useState('active'); // 'active' | 'orig_prep' | 'raw_cps'
  const [chartType, setChartType] = useState('grouped_bar');
  const [selectedAnalytes, setSelectedAnalytes] = useState([]);
  const [xyXAnalyte, setXyXAnalyte] = useState('');
  const [xyYAnalyte, setXyYAnalyte] = useState('');
  const [selectedSiteKeys, setSelectedSiteKeys] = useState([]); // empty = All sites
  const [xAxis, setXAxis] = useState('site');
  const [seriesBy, setSeriesBy] = useState('run');
  const [errorBars, setErrorBars] = useState('sd');
  const [paletteKey, setPaletteKey] = useState('okabe_ito');
  const [logY, setLogY] = useState(false);
  const [showValues, setShowValues] = useState(false);
  const [heatmapLog, setHeatmapLog] = useState(false);
  const [analyteSearch, setAnalyteSearch] = useState('');
  const [siteSearch, setSiteSearch] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customXLabel, setCustomXLabel] = useState('');
  const [customYLabel, setCustomYLabel] = useState('');
  const [exportMsg, setExportMsg] = useState('');

  const plotRef = useRef(null);
  const prevRunIdsRef = useRef(new Set(allRuns.map(r => r.id)));

  // Auto-include newly uploaded runs & drop removed runs
  useEffect(() => {
    const currentIds = allRuns.map(r => r.id);
    const currentSet = new Set(currentIds);
    setSelectedRunIds(prev => {
      const kept = prev.filter(id => currentSet.has(id));
      const newlyAdded = currentIds.filter(id => !prevRunIdsRef.current.has(id));
      prevRunIdsRef.current = currentSet;
      const merged = Array.from(new Set([...kept, ...newlyAdded]));
      return merged.length ? merged : currentIds;
    });
  }, [allRuns]);

  const dataset = useMemo(
    () => buildMultiDatasetRecords(allRuns, studyMeta, { selectedRunIds, sampleTypes, concMode }),
    [allRuns, studyMeta, selectedRunIds, sampleTypes, concMode]
  );

  // Initialize default element selection when available analytes change
  useEffect(() => {
    const bases = dataset.availableAnalytes.map(a => a.baseIsotope);
    if (!bases.length) return;
    setSelectedAnalytes(prev => {
      const valid = prev.filter(a => bases.includes(a));
      if (valid.length) return valid;
      const mg = bases.find(b => /Mg$/i.test(b));
      return [mg || bases[0]];
    });
    setXyXAnalyte(prev => (prev && bases.includes(prev) ? prev : bases[0]));
    setXyYAnalyte(prev => (prev && bases.includes(prev) ? prev : (bases[1] || bases[0])));
  }, [dataset.availableAnalytes]);

  const paletteColors = COLOR_PALETTES[paletteKey]?.colors || COLOR_PALETTES.okabe_ito.colors;

  const spec = useMemo(
    () => buildMultiDatasetPlotSpec(dataset.records, {
      chartType,
      selectedAnalytes,
      xyXAnalyte,
      xyYAnalyte,
      selectedSiteKeys,
      xAxis,
      seriesBy,
      errorBars,
      logY,
      showValues,
      heatmapLog,
      paletteColors,
      customTitle,
      customXLabel,
      customYLabel,
      concMode,
    }),
    [
      dataset.records,
      chartType,
      selectedAnalytes,
      xyXAnalyte,
      xyYAnalyte,
      selectedSiteKeys,
      xAxis,
      seriesBy,
      errorBars,
      logY,
      showValues,
      heatmapLog,
      paletteColors,
      customTitle,
      customXLabel,
      customYLabel,
      concMode,
    ]
  );

  const theme = getPlotlyTheme(isDark);

  // Render Plotly figure
  useEffect(() => {
    if (!plotRef.current) return;
    const m = spec.layoutMeta;
    const isHeat = m.isHeatmap;
    Plotly.react(plotRef.current, spec.traces, {
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      font: { color: theme.fontColor, family: 'Inter, sans-serif', size: 11.5 },
      title: { text: m.title, font: { size: 14, color: theme.titleColor }, x: 0.01, xanchor: 'left' },
      margin: { t: 44, r: 22, b: spec.traces.length > 5 ? 125 : 95, l: 74 },
      barmode: m.barmode,
      boxmode: m.boxmode,
      xaxis: {
        title: { text: m.xTitle, standoff: 10 },
        type: isHeat ? 'category' : undefined,
        gridcolor: theme.gridColor,
        tickangle: -25,
        automargin: true,
      },
      yaxis: {
        title: { text: m.yTitle, standoff: 8 },
        type: isHeat ? 'category' : (m.logY ? 'log' : 'linear'),
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        automargin: true,
      },
      legend: {
        bgcolor: theme.legendBg,
        bordercolor: theme.legendBorder,
        borderwidth: 1,
        orientation: 'h',
        y: spec.traces.length > 5 ? -0.44 : -0.34,
        yanchor: 'top',
        x: 0,
      },
    }, { responsive: true, displayModeBar: false });
  }, [spec, theme]);

  const toggleRun = (id) => {
    setSelectedRunIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleSampleType = (t) => {
    setSampleTypes(prev => {
      if (prev.includes(t)) return prev.length > 1 ? prev.filter(x => x !== t) : prev;
      return [...prev, t];
    });
  };

  const toggleAnalyte = (iso) => {
    setSelectedAnalytes(prev => {
      if (prev.includes(iso)) return prev.length > 1 ? prev.filter(x => x !== iso) : prev;
      return [...prev, iso];
    });
  };

  const toggleSite = (siteKey) => {
    setSelectedSiteKeys(prev =>
      prev.includes(siteKey) ? prev.filter(k => k !== siteKey) : [...prev, siteKey]
    );
  };

  const flashMsg = (msg) => {
    setExportMsg(msg);
    setTimeout(() => setExportMsg(''), 2200);
  };

  const handleDownloadImage = async (format) => {
    if (!plotRef.current || !spec.traces.length) return;
    const filename = `QtegraStudio_MultiDataset_${chartType}`;
    await Plotly.downloadImage(plotRef.current, {
      format,
      width: format === 'svg' ? 1100 : 1400,
      height: format === 'svg' ? 620 : 800,
      scale: format === 'png' ? 3 : 1,
      filename,
    });
    flashMsg(`Downloaded ${format.toUpperCase()}`);
  };

  const handleExportCSV = () => {
    if (!spec.table.rows.length) return;
    downloadCSVTable(spec.table.headers, spec.table.rows, `QtegraStudio_MultiDataset_${chartType}.csv`);
    flashMsg('Exported CSV');
  };

  const handleCopyTable = async () => {
    if (!spec.table.rows.length) return;
    await copyTableToClipboard(spec.layoutMeta.title, spec.table.headers, spec.table.rows, spec.summaryNote);
    flashMsg('Copied table to clipboard');
  };

  const buildCurrentDraft = () => ({
    selectedRunIds,
    chartType,
    selectedAnalytes,
    xyXAnalyte,
    xyYAnalyte,
    selectedSiteKeys,
    xAxis,
    seriesBy,
    errorBars,
    logY,
    showValues,
    heatmapLog,
    sampleTypes,
    concMode,
    paletteKey,
    customTitle,
    customXLabel,
    customYLabel,
  });

  if (allRuns.length === 0) {
    return (
      <div className="empty-box" style={{ height: '100%' }}>
        <h3>Multi-Dataset Graph Builder</h3>
        <p style={{ maxWidth: 480 }}>
          Upload one or more Qtegra LabBooks to combine and plot concentrations, intensities, or back-calculated
          solid values across all of your datasets on a single publication-ready graph.
        </p>
        <div className="flex gap-2 wrap" style={{ justifyContent: 'center' }}>
          <label className="btn btn-primary">
            <IconUpload size={14} /> Open LabBook Files
            <input
              type="file"
              accept=".xml,.xlsx,.xls,.csv,.json"
              multiple
              onChange={e => {
                if (e.target.files?.length) onAddFiles(e.target.files);
                e.target.value = '';
              }}
              style={{ display: 'none' }}
            />
          </label>
          <button className="btn" onClick={onLoadMultiYearDemo}>
            <IconSparkles size={14} /> Load 5-Year Multi-Site Demo
          </button>
          <button className="btn" onClick={onLoadDemo}>
            <IconSparkles size={14} /> Load STD + KED Demo
          </button>
        </div>
      </div>
    );
  }

  const filteredAnalytes = dataset.availableAnalytes.filter(a =>
    !analyteSearch || a.baseIsotope.toLowerCase().includes(analyteSearch.toLowerCase())
  );
  const filteredSites = dataset.availableSites.filter(s =>
    !siteSearch || s.siteName.toLowerCase().includes(siteSearch.toLowerCase())
  );

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {/* Header */}
      <div className="q-view-header">
        <div className="q-view-title">
          Multi-Dataset Graph Builder
          <span className="badge badge-blue">{selectedRunIds.length} / {allRuns.length} datasets</span>
          <span className="badge badge-gray">{spec.pointCount} data points</span>
        </div>
        <div className="flex items-center gap-2 wrap">
          {exportMsg && <span className="badge badge-pass">{exportMsg}</span>}
          <button className="btn btn-sm" onClick={() => handleDownloadImage('svg')} disabled={!spec.traces.length}>
            <IconDownload size={12} /> Vector SVG
          </button>
          <button className="btn btn-sm" onClick={() => handleDownloadImage('png')} disabled={!spec.traces.length}>
            <IconDownload size={12} /> 300 DPI PNG
          </button>
          <button className="btn btn-sm" onClick={handleExportCSV} disabled={!spec.table.rows.length}>
            <IconDownload size={12} /> Export CSV
          </button>
          <button className="btn btn-sm" onClick={handleCopyTable} disabled={!spec.table.rows.length}>
            Copy Table
          </button>
          {onSendToPublication && (
            <>
              <button
                className="btn btn-sm"
                disabled={selectedRunIds.length === 0}
                onClick={() => onSendToPublication(buildCurrentDraft(), 'pub-tables')}
                title="Open these selected datasets in Publication Summary Table Builder (ACS/APA, Word/PPT, LaTeX)"
              >
                → Summary Table
              </button>
              <button
                className="btn btn-sm btn-primary"
                disabled={selectedRunIds.length === 0}
                onClick={() => onSendToPublication(buildCurrentDraft(), 'pub-figures')}
                title="Carry this exact multi-dataset graph into Publication Figure Designer (ACS/Nature/WSU Poster presets, exact inches, 600 DPI PNG & Vector SVG)"
              >
                Send to Publication Studio →
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Split: Left Builder Controls + Right Live Graph & Table */}
      <div className="q-mg-layout">
        {/* Left Sidebar Controls */}
        <div className="q-mg-sidebar">
          {/* 1. Data Sources */}
          <div className="q-card" style={{ padding: 10 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
              <span className="q-pub-section-title" style={{ marginBottom: 0 }}>1. Uploaded Data Sources</span>
              <div className="flex items-center gap-1">
                <button type="button" className="btn btn-sm" style={{ padding: '1px 5px', fontSize: 10.5 }} onClick={() => setSelectedRunIds(allRuns.map(r => r.id))}>All</button>
                <button type="button" className="btn btn-sm" style={{ padding: '1px 5px', fontSize: 10.5 }} onClick={() => setSelectedRunIds([])}>None</button>
                <label className="btn btn-sm" style={{ padding: '1px 6px', fontSize: 10.5, cursor: 'pointer' }} title="Upload additional Qtegra files">
                  + Add
                  <input
                    type="file"
                    accept=".xml,.xlsx,.xls,.csv,.json"
                    multiple
                    onChange={e => {
                      if (e.target.files?.length) onAddFiles(e.target.files);
                      e.target.value = '';
                    }}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>
            <div className="flex-col gap-1" style={{ maxHeight: 140, overflowY: 'auto' }}>
              {allRuns.map((r, idx) => {
                const checked = selectedRunIds.includes(r.id);
                const color = RUN_PALETTE[idx % RUN_PALETTE.length];
                return (
                  <label key={r.id} className="flex items-center gap-2" style={{ fontSize: 11.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={checked} onChange={() => toggleRun(r.id)} />
                    <span className="dot" style={{ background: checked ? color : 'var(--text-muted)', flexShrink: 0 }} />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.filename}>
                      {r.filename.replace(/\.[^.]+$/, '')}
                    </span>
                    <span className="badge badge-gray" style={{ fontSize: 9.5, padding: '0 4px' }}>
                      {(r.modes || ['STD']).join('/')}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 2. Chart Type & Axes */}
          <div className="q-card" style={{ padding: 10 }}>
            <div className="q-pub-section-title">2. Chart Type &amp; Axes</div>
            <div className="flex-col gap-2">
              <div>
                <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>Chart Type</div>
                <select className="input input-xs" style={{ width: '100%' }} value={chartType} onChange={e => setChartType(e.target.value)}>
                  {CHART_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </div>
              {chartType !== 'xy_scatter' && (
                <div>
                  <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>X-Axis Dimension</div>
                  <select className="input input-xs" style={{ width: '100%' }} value={xAxis} onChange={e => setXAxis(e.target.value)}>
                    <option value="site">{DIM_LABELS.site}</option>
                    <option value="run">{DIM_LABELS.run}</option>
                    <option value="year">{DIM_LABELS.year}</option>
                    <option value="analyte">{DIM_LABELS.analyte}</option>
                  </select>
                </div>
              )}
              <div>
                <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>
                  {chartType === 'heatmap' ? 'Y-Axis Dimension' : 'Color / Group Series By'}
                </div>
                <select className="input input-xs" style={{ width: '100%' }} value={seriesBy} onChange={e => setSeriesBy(e.target.value)}>
                  <option value="run">{DIM_LABELS.run}</option>
                  <option value="year">{DIM_LABELS.year}</option>
                  {chartType !== 'xy_scatter' && <option value="analyte">{DIM_LABELS.analyte}</option>}
                  <option value="site">{DIM_LABELS.site}</option>
                  <option value="mode">{DIM_LABELS.mode}</option>
                </select>
              </div>
              <div>
                <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>Value Metric</div>
                <select className="input input-xs" style={{ width: '100%' }} value={concMode} onChange={e => setConcMode(e.target.value)}>
                  <option value="active">Final Conc. (DF-Corrected)</option>
                  <option value="orig_prep">Original Sample (Back-Calc)</option>
                  <option value="raw_cps">Raw Intensity (cps)</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. Elements / Isotopes */}
          <div className="q-card" style={{ padding: 10 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
              <span className="q-pub-section-title" style={{ marginBottom: 0 }}>3. Elements / Isotopes</span>
              {chartType !== 'xy_scatter' && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '1px 5px', fontSize: 10 }}
                    onClick={() => setSelectedAnalytes(dataset.availableAnalytes.slice(0, 4).map(a => a.baseIsotope))}
                  >
                    Top 4
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '1px 5px', fontSize: 10 }}
                    onClick={() => setSelectedAnalytes(dataset.availableAnalytes.map(a => a.baseIsotope))}
                  >
                    All
                  </button>
                </div>
              )}
            </div>

            {chartType === 'xy_scatter' ? (
              <div className="flex-col gap-2">
                <div>
                  <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>X-Axis Element</div>
                  <select className="input input-xs" style={{ width: '100%' }} value={xyXAnalyte} onChange={e => setXyXAnalyte(e.target.value)}>
                    {dataset.availableAnalytes.map(a => (
                      <option key={a.baseIsotope} value={a.baseIsotope}>{a.baseIsotope} ({a.runCount}/{a.totalRuns} runs)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>Y-Axis Element</div>
                  <select className="input input-xs" style={{ width: '100%' }} value={xyYAnalyte} onChange={e => setXyYAnalyte(e.target.value)}>
                    {dataset.availableAnalytes.map(a => (
                      <option key={a.baseIsotope} value={a.baseIsotope}>{a.baseIsotope} ({a.runCount}/{a.totalRuns} runs)</option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <>
                <input
                  className="input input-xs"
                  style={{ width: '100%', marginBottom: 6 }}
                  placeholder="Filter elements (e.g. Mg, Pb)…"
                  value={analyteSearch}
                  onChange={e => setAnalyteSearch(e.target.value)}
                />
                <div className="q-mg-chip-list">
                  {filteredAnalytes.map(a => {
                    const active = selectedAnalytes.includes(a.baseIsotope);
                    return (
                      <button
                        key={a.baseIsotope}
                        type="button"
                        className={`q-mg-chip ${active ? 'active' : ''}`}
                        onClick={() => toggleAnalyte(a.baseIsotope)}
                        title={`Present in ${a.runCount} of ${a.totalRuns} selected datasets`}
                      >
                        <span>{a.baseIsotope}</span>
                        <span className="q-mg-chip-count">{a.runCount}/{a.totalRuns}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* 4. Sample Types & Site Filter */}
          <div className="q-card" style={{ padding: 10 }}>
            <div className="q-pub-section-title">4. Sample Filter</div>
            <div className="flex wrap gap-1" style={{ marginBottom: 8 }}>
              {SAMPLE_TYPE_OPTIONS.map(opt => {
                const active = sampleTypes.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={`q-mg-chip ${active ? 'active' : ''}`}
                    onClick={() => toggleSampleType(opt.key)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
              <span className="text-muted" style={{ fontSize: 10.5 }}>
                Sites / Samples ({selectedSiteKeys.length ? `${selectedSiteKeys.length} picked` : 'All'})
              </span>
              {selectedSiteKeys.length > 0 && (
                <button type="button" className="btn btn-sm" style={{ padding: '1px 5px', fontSize: 10 }} onClick={() => setSelectedSiteKeys([])}>
                  Show All
                </button>
              )}
            </div>
            <input
              className="input input-xs"
              style={{ width: '100%', marginBottom: 5 }}
              placeholder="Filter samples/sites…"
              value={siteSearch}
              onChange={e => setSiteSearch(e.target.value)}
            />
            <div className="flex-col gap-1" style={{ maxHeight: 115, overflowY: 'auto' }}>
              {filteredSites.map(site => {
                const checked = selectedSiteKeys.length === 0 || selectedSiteKeys.includes(site.siteKey);
                return (
                  <label key={site.siteKey} className="flex items-center gap-2" style={{ fontSize: 11.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        if (selectedSiteKeys.length === 0) {
                          // First uncheck selects all except this site
                          setSelectedSiteKeys(dataset.availableSites.map(x => x.siteKey).filter(k => k !== site.siteKey));
                        } else {
                          toggleSite(site.siteKey);
                        }
                      }}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{site.siteName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 5. Styling & Labels */}
          <div className="q-card" style={{ padding: 10 }}>
            <div className="q-pub-section-title">5. Style &amp; Labels</div>
            <div className="flex-col gap-2">
              <div className="flex gap-2">
                <div style={{ flex: 1 }}>
                  <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>Error Bars</div>
                  <select className="input input-xs" style={{ width: '100%' }} value={errorBars} onChange={e => setErrorBars(e.target.value)}>
                    <option value="sd">± 1 SD</option>
                    <option value="sem">± SEM</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>Palette</div>
                  <select className="input input-xs" style={{ width: '100%' }} value={paletteKey} onChange={e => setPaletteKey(e.target.value)}>
                    {Object.entries(COLOR_PALETTES).map(([k, v]) => (
                      <option key={k} value={k}>{v.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-3 wrap" style={{ fontSize: 11.5 }}>
                {chartType === 'heatmap' ? (
                  <label className="flex items-center gap-1" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={heatmapLog} onChange={e => setHeatmapLog(e.target.checked)} />
                    Log₁₀ Scale
                  </label>
                ) : (
                  <label className="flex items-center gap-1" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={logY} onChange={e => setLogY(e.target.checked)} />
                    Log Y Scale
                  </label>
                )}
                {(chartType === 'grouped_bar' || chartType === 'line') && (
                  <label className="flex items-center gap-1" style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={showValues} onChange={e => setShowValues(e.target.checked)} />
                    Value Labels
                  </label>
                )}
              </div>
              <input
                className="input input-xs"
                placeholder="Custom title (optional)…"
                value={customTitle}
                onChange={e => setCustomTitle(e.target.value)}
              />
              <div className="flex gap-2">
                <input
                  className="input input-xs"
                  style={{ flex: 1 }}
                  placeholder="X label…"
                  value={customXLabel}
                  onChange={e => setCustomXLabel(e.target.value)}
                />
                <input
                  className="input input-xs"
                  style={{ flex: 1 }}
                  placeholder="Y label…"
                  value={customYLabel}
                  onChange={e => setCustomYLabel(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Live Graph Canvas & Merged Table */}
        <div className="q-mg-canvas">
          {spec.summaryNote && (
            <div className="q-ask-answer" style={{ fontSize: 12 }}>
              {spec.summaryNote}
            </div>
          )}

          <div className="q-card" style={{ padding: 10 }}>
            <div ref={plotRef} style={{ width: '100%', height: 440 }} />
          </div>

          {spec.table.rows.length > 0 && (
            <div className="q-card" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '7px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
                Merged Multi-Dataset Summary Table ({spec.table.rows.length} rows)
              </div>
              <div style={{ overflowX: 'auto', maxHeight: 280 }}>
                <table className="q-table">
                  <thead>
                    <tr>
                      {spec.table.headers.map((h, i) => (
                        <th key={i} className={i === 0 ? '' : 'num'}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {spec.table.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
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
    </div>
  );
}
