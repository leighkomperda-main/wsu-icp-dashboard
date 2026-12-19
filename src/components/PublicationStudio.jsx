import { useState, useMemo, useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { fitCalibration } from '../engine/icpEngine';
import {
  buildMultiDatasetRecords,
  buildMultiDatasetPlotSpec,
  DIM_LABELS,
} from '../engine/multiGraphEngine';
import { RUN_PALETTE } from '../utils/plotlyTheme';
import {
  FIGURE_SIZE_PRESETS,
  JOURNAL_STYLE_PRESETS,
  COLOR_PALETTES,
  convertConcentration,
  formatUnitLabel,
  formatUnitShort,
  inferSampleGroup,
  computeGroupStats,
  formatPublicationCell,
  copyTableToClipboard,
  copyPlainText,
  buildLaTeXTable,
  downloadCSVTable,
  exportPublicationExcel,
  generateMethodsParagraph,
  generateMultiRunMethodsParagraph,
} from '../utils/publicationUtils';
import { IconDownload } from './Icons';

export default function PublicationStudio({
  activeView,
  evRun,
  allRuns,
  studyMeta,
  customGroups,
  onUpdateCustomGroups,
  pubConfig,
  onUpdatePubConfig,
}) {
  if (!evRun) {
    return (
      <div className="empty-box" style={{ height: '100%' }}>
        <h3>Open a LabBook to use Publication &amp; Poster Studio</h3>
        <p>Load one or more Qtegra export files (or the Demo Dataset) to design vector figures and journal tables.</p>
      </div>
    );
  }

  const hasMultipleRuns = (allRuns?.length || 0) >= 2;
  const dataSourceMode = hasMultipleRuns && pubConfig.dataSourceMode === 'multi' ? 'multi' : 'single';
  const configuredIds = Array.isArray(pubConfig.selectedRunIds) ? pubConfig.selectedRunIds : [];
  const validSelectedRuns = useMemo(() => {
    if (!hasMultipleRuns) return [evRun];
    const picked = allRuns.filter(r => configuredIds.includes(r.id));
    return picked.length > 0 ? picked : allRuns;
  }, [allRuns, configuredIds, evRun, hasMultipleRuns]);

  const setScopeMode = (mode) => {
    onUpdatePubConfig({
      ...pubConfig,
      dataSourceMode: mode,
      selectedRunIds: mode === 'multi' && configuredIds.length === 0
        ? allRuns.map(r => r.id)
        : configuredIds,
    });
  };

  const toggleScopeRun = (runId) => {
    const current = configuredIds.length > 0
      ? configuredIds.filter(id => allRuns.some(r => r.id === id))
      : allRuns.map(r => r.id);
    const next = current.includes(runId)
      ? (current.length > 1 ? current.filter(id => id !== runId) : current)
      : [...current, runId];
    onUpdatePubConfig({ ...pubConfig, dataSourceMode: 'multi', selectedRunIds: next });
  };

  const selectAllScopeRuns = () => {
    onUpdatePubConfig({ ...pubConfig, dataSourceMode: 'multi', selectedRunIds: allRuns.map(r => r.id) });
  };

  const scopeBar = hasMultipleRuns ? (
    <div className="q-pub-scope-bar">
      <div className="flex items-center gap-2 wrap">
        <span className="text-muted" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Data Scope:
        </span>
        <div className="seg-group">
          <button
            type="button"
            className={`seg-btn ${dataSourceMode === 'single' ? 'active' : ''}`}
            onClick={() => setScopeMode('single')}
          >
            Active LabBook
          </button>
          <button
            type="button"
            className={`seg-btn ${dataSourceMode === 'multi' ? 'active' : ''}`}
            onClick={() => setScopeMode('multi')}
          >
            Multi-Dataset ({validSelectedRuns.length}/{allRuns.length})
          </button>
        </div>

        {dataSourceMode === 'multi' && (
          <div className="flex items-center gap-1 wrap">
            {allRuns.map((r, idx) => {
              const active = validSelectedRuns.some(x => x.id === r.id);
              const color = RUN_PALETTE[idx % RUN_PALETTE.length];
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`q-mg-chip ${active ? 'active' : ''}`}
                  onClick={() => toggleScopeRun(r.id)}
                  title={r.filename}
                >
                  <span className="dot" style={{ background: active ? color : 'var(--text-muted)' }} />
                  <span>{r.filename.replace(/\.[^.]+$/, '').slice(0, 22)}</span>
                </button>
              );
            })}
            {validSelectedRuns.length < allRuns.length && (
              <button type="button" className="btn btn-sm" style={{ padding: '1px 6px', fontSize: 10.5 }} onClick={selectAllScopeRuns}>
                All
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {scopeBar}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {activeView === 'pub-tables' ? (
          <PublicationTableBuilder
            evRun={evRun}
            isMultiMode={dataSourceMode === 'multi'}
            selectedRuns={validSelectedRuns}
            studyMeta={studyMeta}
            customGroups={customGroups}
            onUpdateCustomGroups={onUpdateCustomGroups}
            pubConfig={pubConfig}
            onUpdatePubConfig={onUpdatePubConfig}
          />
        ) : activeView === 'pub-methods' ? (
          <MethodsGeneratorView
            evRun={evRun}
            isMultiMode={dataSourceMode === 'multi'}
            selectedRuns={validSelectedRuns}
            studyMeta={studyMeta}
            pubConfig={pubConfig}
          />
        ) : (
          <PublicationFigureDesigner
            evRun={evRun}
            allRuns={allRuns}
            isMultiMode={dataSourceMode === 'multi'}
            selectedRuns={validSelectedRuns}
            studyMeta={studyMeta}
            customGroups={customGroups}
            pubConfig={pubConfig}
            onUpdatePubConfig={onUpdatePubConfig}
          />
        )}
      </div>
    </div>
  );
}

/* ─── Shared Sample Group Helper ──────────────────────────────────────────── */
function getEffectiveGroup(sample, customGroups, autoGroup) {
  if (customGroups && customGroups[sample.id]) return customGroups[sample.id];
  return autoGroup ? inferSampleGroup(sample.label) : sample.label;
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. PUBLICATION FIGURE DESIGNER (Vector SVG + 300/600 DPI PNG)
   ═══════════════════════════════════════════════════════════════════════════ */
function PublicationFigureDesigner({
  evRun,
  allRuns,
  isMultiMode,
  selectedRuns,
  studyMeta,
  customGroups,
  pubConfig,
  onUpdatePubConfig,
}) {
  const nonIS = useMemo(
    () => evRun.analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS),
    [evRun]
  );

  // Multi-dataset specific controls
  const [multiChartType, setMultiChartType] = useState('grouped_bar'); // grouped_bar | line | box | scatter_strip | xy_scatter | heatmap
  const [multiXAxis, setMultiXAxis] = useState('site');
  const [multiSeriesBy, setMultiSeriesBy] = useState('run');
  const [multiSampleTypes, setMultiSampleTypes] = useState(['unknown']);
  const [multiSiteKeys, setMultiSiteKeys] = useState([]);
  const [multiAnalytes, setMultiAnalytes] = useState([]);
  const [multiXyX, setMultiXyX] = useState('');
  const [multiXyY, setMultiXyY] = useState('');
  const [multiShowValues, setMultiShowValues] = useState(false);
  const [importedDraftSeq, setImportedDraftSeq] = useState(null);

  const [chartType, setChartType] = useState('grouped_bar'); // grouped_bar | box_strip | scatter_corr | heatmap | pub_cal
  const [selectedAnalytes, setSelectedAnalytes] = useState(() => nonIS.slice(0, Math.min(3, nonIS.length)));
  const [scatterMode, setScatterMode] = useState('analyte_pair'); // analyte_pair | multi_run
  const [scatterX, setScatterX] = useState(nonIS[0] || '');
  const [scatterY, setScatterY] = useState(nonIS[1] || nonIS[0] || '');
  const [calAnalyte, setCalAnalyte] = useState(nonIS[0] || '');
  const [sampleScope, setSampleScope] = useState('unknowns'); // unknowns | unk_qc | all
  const [autoGroup, setAutoGroup] = useState(true);
  const [errorBarMode, setErrorBarMode] = useState('sd'); // sd | ci95 | none
  const [showJitter, setShowJitter] = useState(true);
  const [showLodLine, setShowLodLine] = useState(false);
  const [heatmapTransform, setHeatmapTransform] = useState('log10'); // linear | log10 | zscore

  // Styling
  const [styleKey, setStyleKey] = useState(pubConfig.styleKey || 'acs');
  const [paletteKey, setPaletteKey] = useState(pubConfig.paletteKey || 'okabe_ito');
  const [sizeKey, setSizeKey] = useState(pubConfig.sizeKey || 'journal_2col');
  const [fontScale, setFontScale] = useState(1.0);
  const [transparentBg, setTransparentBg] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [logY, setLogY] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customXLabel, setCustomXLabel] = useState('');
  const [customYLabel, setCustomYLabel] = useState('');
  const [exportStatus, setExportStatus] = useState('');

  const plotRef = useRef(null);

  const targetUnit = pubConfig.targetUnit || 'ppb';
  const digestionCfg = pubConfig.digestionCfg || { sampleMassG: 0.5, finalVolMl: 50 };

  const multiDataset = useMemo(() => {
    if (!isMultiMode) return { records: [], availableAnalytes: [], availableSites: [], availableYears: [], unit: 'ppb' };
    return buildMultiDatasetRecords(selectedRuns, studyMeta, {
      sampleTypes: multiSampleTypes,
      targetUnit,
      digestionCfg,
    });
  }, [isMultiMode, selectedRuns, studyMeta, multiSampleTypes, targetUnit, digestionCfg]);

  // Apply incoming 1-click handoff draft from Multi-Dataset Graph
  useEffect(() => {
    const d = pubConfig.multiDraft;
    if (!d?.seq || d.seq === importedDraftSeq) return;
    setImportedDraftSeq(d.seq);
    if (d.chartType) setMultiChartType(d.chartType);
    if (d.xAxis) setMultiXAxis(d.xAxis);
    if (d.seriesBy) setMultiSeriesBy(d.seriesBy);
    if (Array.isArray(d.sampleTypes) && d.sampleTypes.length) setMultiSampleTypes(d.sampleTypes);
    if (Array.isArray(d.selectedSiteKeys)) setMultiSiteKeys(d.selectedSiteKeys);
    if (Array.isArray(d.selectedAnalytes) && d.selectedAnalytes.length) setMultiAnalytes(d.selectedAnalytes);
    if (d.xyXAnalyte) setMultiXyX(d.xyXAnalyte);
    if (d.xyYAnalyte) setMultiXyY(d.xyYAnalyte);
    if (d.errorBars) setErrorBarMode(d.errorBars === 'sem' ? 'sd' : d.errorBars);
    if (d.logY !== undefined) setLogY(Boolean(d.logY));
    if (d.showValues !== undefined) setMultiShowValues(Boolean(d.showValues));
    if (d.heatmapLog !== undefined) setHeatmapTransform(d.heatmapLog ? 'log10' : 'linear');
    if (d.paletteKey && COLOR_PALETTES[d.paletteKey]) setPaletteKey(d.paletteKey);
    if (d.customTitle !== undefined) setCustomTitle(d.customTitle);
    if (d.customXLabel !== undefined) setCustomXLabel(d.customXLabel);
    if (d.customYLabel !== undefined) setCustomYLabel(d.customYLabel);
  }, [pubConfig.multiDraft, importedDraftSeq]);

  // Keep multiAnalytes initialized to valid base isotopes
  useEffect(() => {
    if (!isMultiMode) return;
    const bases = multiDataset.availableAnalytes.map(a => a.baseIsotope);
    if (!bases.length) return;
    setMultiAnalytes(prev => {
      const valid = prev.filter(a => bases.includes(a));
      if (valid.length) return valid;
      const mg = bases.find(b => /Mg$/i.test(b));
      return [mg || bases[0]];
    });
    setMultiXyX(prev => (prev && bases.includes(prev) ? prev : bases[0]));
    setMultiXyY(prev => (prev && bases.includes(prev) ? prev : (bases[1] || bases[0])));
  }, [isMultiMode, multiDataset.availableAnalytes]);

  // Reset selected analytes when active run changes
  useEffect(() => {
    setSelectedAnalytes(nonIS.slice(0, Math.min(3, nonIS.length)));
    setScatterX(nonIS[0] || '');
    setScatterY(nonIS[1] || nonIS[0] || '');
    setCalAnalyte(nonIS[0] || '');
  }, [evRun.id]);

  // Sync style default grid when switching style preset
  const handleStyleChange = (nextKey) => {
    setStyleKey(nextKey);
    setShowGrid(JOURNAL_STYLE_PRESETS[nextKey].defaultGrid);
    onUpdatePubConfig({ ...pubConfig, styleKey: nextKey });
  };

  const toggleAnalyte = (iso) => {
    setSelectedAnalytes(prev => {
      if (prev.includes(iso)) return prev.length > 1 ? prev.filter(x => x !== iso) : prev;
      if (prev.length >= 10) return prev;
      return [...prev, iso];
    });
  };

  const targetSamples = useMemo(() => {
    if (sampleScope === 'all') return evRun.evaluatedSamples;
    if (sampleScope === 'unk_qc') return evRun.evaluatedSamples.filter(s => s.type === 'unknown' || s.type === 'qc');
    return evRun.unknowns;
  }, [evRun, sampleScope]);

  const sizePreset = FIGURE_SIZE_PRESETS[sizeKey];
  const previewW = Math.min(760, Math.round(sizePreset.widthIn * 96));
  const previewH = Math.round((previewW * sizePreset.heightIn) / sizePreset.widthIn);

  // Render Plotly publication figure
  useEffect(() => {
    if (!plotRef.current) return;

    const style = JOURNAL_STYLE_PRESETS[styleKey];
    const palette = COLOR_PALETTES[paletteKey].colors;
    const fs = Math.round(style.baseFontSize * fontScale);
    const bgColor = transparentBg ? 'rgba(0,0,0,0)' : '#ffffff';
    const effectiveUnitLabel = targetUnit === 'orig_prep'
      ? (evRun.unknowns[0]?.analytes?.[nonIS[0]]?.origSampleUnit || 'µg/g')
      : formatUnitLabel(targetUnit);
    const unitLbl = effectiveUnitLabel;

    const baseAxis = {
      color: style.textColor,
      linecolor: style.axisColor,
      linewidth: 1.4,
      mirror: style.mirrorBox,
      ticks: style.ticks,
      ticklen: 5,
      tickwidth: 1.2,
      tickcolor: style.axisColor,
      showline: true,
      showgrid: showGrid,
      gridcolor: style.gridColor,
      zeroline: false,
      tickfont: { size: fs - 1, family: style.fontFamily, color: style.textColor },
      titlefont: { size: fs + 1, family: style.fontFamily, color: style.textColor },
    };

    let traces = [];
    let shapes = [];
    let annotations = [];
    let defaultTitle = '';
    let defaultX = '';
    let defaultY = `Concentration (${unitLbl})`;
    let extraLayout = {};

    const getVal = (smp, key) => {
      if (targetUnit === 'orig_prep') {
        return smp.analytes[key]?.origSampleConc ?? null;
      }
      const raw = smp.analytes[key]?.activeConc;
      const effectiveDigestion = (smp.sampleMassG > 0 && smp.finalVolMl > 0)
        ? { sampleMassG: smp.sampleMassG, finalVolMl: smp.finalVolMl }
        : digestionCfg;
      return convertConcentration(raw, evRun.units?.[key] || 'ppb', targetUnit, effectiveDigestion);
    };

    const toggleMultiAnalyte = (iso) => {
      setMultiAnalytes(prev => {
        if (prev.includes(iso)) return prev.length > 1 ? prev.filter(x => x !== iso) : prev;
        return [...prev, iso];
      });
    };

    if (isMultiMode) {
      const mSpec = buildMultiDatasetPlotSpec(multiDataset.records, {
        chartType: multiChartType,
        selectedAnalytes: multiAnalytes,
        xyXAnalyte: multiXyX,
        xyYAnalyte: multiXyY,
        selectedSiteKeys: multiSiteKeys,
        xAxis: multiXAxis,
        seriesBy: multiSeriesBy,
        errorBars: errorBarMode,
        logY,
        showValues: multiShowValues,
        heatmapLog: heatmapTransform === 'log10',
        paletteColors: palette,
        customTitle,
        customXLabel,
        customYLabel,
        concMode: targetUnit === 'raw_cps' ? 'raw_cps' : targetUnit === 'orig_prep' ? 'orig_prep' : 'active',
      });

      const isHeat = mSpec.layoutMeta.isHeatmap;
      const styledTraces = mSpec.traces.map(tr => {
        if (tr.type === 'bar') {
          return { ...tr, marker: { ...tr.marker, line: { color: style.axisColor, width: 0.7 } } };
        }
        return tr;
      });

      const multiLayout = {
        width: previewW,
        height: previewH,
        paper_bgcolor: bgColor,
        plot_bgcolor: bgColor,
        font: { family: style.fontFamily, size: fs, color: style.textColor },
        title: {
          text: mSpec.layoutMeta.title,
          font: { size: fs + 3, family: style.fontFamily, color: style.textColor },
          x: 0.5,
          xanchor: 'center',
        },
        margin: {
          t: Math.round(48 * fontScale),
          r: isHeat ? Math.round(78 * fontScale) : Math.round(24 * fontScale),
          b: Math.round((styledTraces.length > 5 ? 128 : 96) * fontScale),
          l: Math.round(78 * fontScale),
        },
        barmode: mSpec.layoutMeta.barmode,
        boxmode: mSpec.layoutMeta.boxmode,
        xaxis: {
          ...baseAxis,
          type: isHeat ? 'category' : undefined,
          title: { text: mSpec.layoutMeta.xTitle, standoff: 10 },
          tickangle: -25,
          automargin: true,
        },
        yaxis: {
          ...baseAxis,
          type: isHeat ? 'category' : (logY ? 'log' : 'linear'),
          title: { text: mSpec.layoutMeta.yTitle, standoff: 10 },
          automargin: true,
        },
        legend: {
          bgcolor: transparentBg ? 'rgba(0,0,0,0)' : 'rgba(255,255,255,0.9)',
          bordercolor: style.axisColor,
          borderwidth: style.mirrorBox ? 0.8 : 0,
          font: { size: fs - 1, family: style.fontFamily },
          orientation: 'h',
          y: styledTraces.length > 5 ? -0.46 : -0.35,
          yanchor: 'top',
          x: 0.5,
          xanchor: 'center',
        },
        annotations: multiChartType === 'xy_scatter' && mSpec.summaryNote ? [{
          x: 0.03,
          y: 0.96,
          xref: 'paper',
          yref: 'paper',
          xanchor: 'left',
          yanchor: 'top',
          text: mSpec.summaryNote,
          showarrow: false,
          font: { size: Math.max(9, fs - 2), family: style.fontFamily, color: style.textColor },
          bgcolor: 'rgba(255,255,255,0.88)',
          bordercolor: style.axisColor,
          borderwidth: 0.8,
          borderpad: 4,
        }] : [],
      };

      void toggleMultiAnalyte;
      Plotly.react(plotRef.current, styledTraces, multiLayout, { responsive: false, displayModeBar: false });
      return;
    }

    if (chartType === 'grouped_bar' || chartType === 'box_strip') {
      const groupOrder = [];
      const groupBuckets = new Map();
      targetSamples.forEach(smp => {
        const g = getEffectiveGroup(smp, customGroups, autoGroup);
        if (!groupBuckets.has(g)) {
          groupBuckets.set(g, []);
          groupOrder.push(g);
        }
        groupBuckets.get(g).push(smp);
      });

      const activeIsos = selectedAnalytes.length ? selectedAnalytes : nonIS.slice(0, 1);
      defaultTitle = activeIsos.length === 1
        ? `${activeIsos[0]} Concentration Across Samples`
        : 'Elemental Concentrations by Sample Group';
      defaultX = autoGroup ? 'Sample Group' : 'Sample';

      if (chartType === 'grouped_bar') {
        activeIsos.forEach((iso, idx) => {
          const color = palette[idx % palette.length];
          const means = [];
          const errs = [];
          groupOrder.forEach(g => {
            const vals = groupBuckets.get(g).map(smp => getVal(smp, iso)).filter(v => v != null);
            const st = computeGroupStats(vals);
            means.push(st.mean);
            errs.push(errorBarMode === 'ci95' ? st.ci95 : errorBarMode === 'sd' ? st.sd : 0);
          });

          traces.push({
            x: groupOrder,
            y: means,
            type: 'bar',
            name: iso,
            marker: { color, line: { color: style.axisColor, width: 0.7 } },
            error_y: errorBarMode !== 'none' ? {
              type: 'data',
              array: errs,
              visible: true,
              color: style.axisColor,
              thickness: 1.3,
              width: 4,
            } : undefined,
          });

          if (showJitter && activeIsos.length === 1) {
            const jx = [];
            const jy = [];
            groupOrder.forEach(g => {
              groupBuckets.get(g).forEach(smp => {
                const v = getVal(smp, iso);
                if (v != null) { jx.push(g); jy.push(v); }
              });
            });
            traces.push({
              x: jx,
              y: jy,
              type: 'scatter',
              mode: 'markers',
              name: 'Replicates',
              marker: { color: '#ffffff', size: 6, line: { color: style.axisColor, width: 1.3 } },
              showlegend: true,
            });
          }
        });

        if (showLodLine && activeIsos.length === 1) {
          const lodRaw = evRun.calibrations?.[activeIsos[0]]?.lod;
          const lodVal = convertConcentration(lodRaw, evRun.units?.[activeIsos[0]] || 'ppb', targetUnit, digestionCfg);
          if (lodVal != null && lodVal > 0) {
            shapes.push({
              type: 'line', xref: 'paper', x0: 0, x1: 1, y0: lodVal, y1: lodVal,
              line: { color: '#dc2626', width: 1.5, dash: 'dash' },
            });
            annotations.push({
              xref: 'paper', x: 0.99, y: lodVal, xanchor: 'right', yanchor: 'bottom',
              text: `LoD = ${lodVal.toPrecision(2)} ${formatUnitShort(targetUnit)}`,
              showarrow: false,
              font: { size: fs - 2, color: '#dc2626', family: style.fontFamily },
            });
          }
        }
        extraLayout.barmode = 'group';
      } else {
        // Box + Strip plot
        activeIsos.forEach((iso, idx) => {
          const color = palette[idx % palette.length];
          const xs = [];
          const ys = [];
          targetSamples.forEach(smp => {
            const v = getVal(smp, iso);
            if (v != null) {
              xs.push(getEffectiveGroup(smp, customGroups, autoGroup));
              ys.push(v);
            }
          });
          traces.push({
            x: xs,
            y: ys,
            type: 'box',
            name: iso,
            boxpoints: 'all',
            jitter: 0.35,
            pointpos: 0,
            marker: { color, size: 5 },
            line: { color, width: 1.5 },
          });
        });
        extraLayout.boxmode = 'group';
      }
    } else if (chartType === 'scatter_corr') {
      const pts = [];
      if (scatterMode === 'multi_run' && allRuns.length >= 2) {
        const r1 = allRuns[0];
        const r2 = allRuns[1];
        const base = evRun.analyteMeta?.[scatterX]?.baseKey || scatterX;
        const iso1 = r1.analytes.find(a => (r1.analyteMeta?.[a]?.baseKey || a) === base);
        const iso2 = r2.analytes.find(a => (r2.analyteMeta?.[a]?.baseKey || a) === base);
        defaultTitle = `${base}: ${r1.modes.join('/')} vs ${r2.modes.join('/')} Mode Comparison`;
        const short1 = r1.filename.replace(/\.[^.]+$/, '');
        const short2 = r2.filename.replace(/\.[^.]+$/, '');
        defaultX = `${short1.length > 28 ? short1.slice(0, 27) + '…' : short1} (${unitLbl})`;
        defaultY = `${short2.length > 28 ? short2.slice(0, 27) + '…' : short2} (${unitLbl})`;
        if (iso1 && iso2) {
          r1.unknowns.forEach(s1 => {
            const norm = s1.label.trim().toLowerCase();
            const s2 = r2.unknowns.find(x => x.label.trim().toLowerCase() === norm);
            if (!s2) return;
            const xv = convertConcentration(s1.analytes[iso1]?.activeConc, r1.units?.[iso1], targetUnit, digestionCfg);
            const yv = convertConcentration(s2.analytes[iso2]?.activeConc, r2.units?.[iso2], targetUnit, digestionCfg);
            if (xv != null && yv != null) pts.push({ x: xv, y: yv, label: s1.label });
          });
        }
      } else {
        defaultTitle = `${scatterY} vs. ${scatterX} Correlation`;
        defaultX = `${scatterX} (${unitLbl})`;
        defaultY = `${scatterY} (${unitLbl})`;
        targetSamples.forEach(smp => {
          const xv = getVal(smp, scatterX);
          const yv = getVal(smp, scatterY);
          if (xv != null && yv != null) pts.push({ x: xv, y: yv, label: smp.label });
        });
      }

      traces.push({
        x: pts.map(p => p.x),
        y: pts.map(p => p.y),
        text: pts.map(p => p.label),
        type: 'scatter',
        mode: 'markers',
        name: 'Samples',
        marker: { color: palette[0], size: 8, line: { color: '#ffffff', width: 1 } },
        hovertemplate: '<b>%{text}</b><br>X: %{x:.3f}<br>Y: %{y:.3f}<extra></extra>',
      });

      if (pts.length >= 2) {
        const fit = fitCalibration(pts, 'linear', 'none');
        const minX = Math.min(...pts.map(p => p.x));
        const maxX = Math.max(...pts.map(p => p.x));
        if (fit) {
          traces.push({
            x: [minX, maxX],
            y: [fit.predictY(minX), fit.predictY(maxX)],
            type: 'scatter',
            mode: 'lines',
            name: `OLS Fit (R² = ${fit.r2.toFixed(4)})`,
            line: { color: palette[1], width: 2 },
          });
          annotations.push({
            xref: 'paper', yref: 'paper', x: 0.03, y: 0.96, xanchor: 'left', yanchor: 'top',
            text: `${fit.equationStr}<br>R² = ${fit.r2.toFixed(4)} (n = ${pts.length})`,
            showarrow: false,
            align: 'left',
            font: { size: fs - 1, family: style.fontFamily, color: style.textColor },
            bgcolor: transparentBg ? 'rgba(255,255,255,0.75)' : '#ffffff',
            bordercolor: style.axisColor,
            borderwidth: 1,
            borderpad: 5,
          });
        }
        if (scatterMode === 'multi_run') {
          const maxBoth = Math.max(maxX, ...pts.map(p => p.y));
          traces.push({
            x: [0, maxBoth], y: [0, maxBoth],
            type: 'scatter', mode: 'lines', name: '1:1 Line',
            line: { color: '#64748b', width: 1.2, dash: 'dash' },
          });
        }
      }
    } else if (chartType === 'heatmap') {
      const isos = selectedAnalytes.length ? selectedAnalytes : nonIS.slice(0, 8);
      const yLabels = targetSamples.map(s => s.label);
      defaultTitle = `Multi-Element Profile (${heatmapTransform === 'log10' ? 'Log₁₀ ' : heatmapTransform === 'zscore' ? 'Z-Score ' : ''}${formatUnitShort(targetUnit)})`;
      defaultX = 'Analyte';
      defaultY = 'Sample';

      const rawMatrix = targetSamples.map(smp => isos.map(iso => getVal(smp, iso)));
      let zMatrix = rawMatrix;

      if (heatmapTransform === 'log10') {
        zMatrix = rawMatrix.map(row => row.map(v => (v != null && v > 0 ? Math.log10(v) : null)));
      } else if (heatmapTransform === 'zscore') {
        // Column-wise Z-score per analyte
        const colStats = isos.map((_, cIdx) => computeGroupStats(rawMatrix.map(r => r[cIdx])));
        zMatrix = rawMatrix.map(row => row.map((v, cIdx) => {
          const st = colStats[cIdx];
          if (v == null || st.mean == null || !st.sd) return 0;
          return (v - st.mean) / st.sd;
        }));
      }

      traces.push({
        x: isos,
        y: yLabels,
        z: zMatrix,
        type: 'heatmap',
        colorscale: paletteKey === 'grayscale' ? 'Greys' : paletteKey === 'wsu_purple' ? 'Purples' : 'Viridis',
        colorbar: {
          title: { text: heatmapTransform === 'log10' ? `log₁₀(${formatUnitShort(targetUnit)})` : heatmapTransform === 'zscore' ? 'Z-Score' : formatUnitShort(targetUnit), font: { size: fs - 1 } },
          tickfont: { size: fs - 2 },
        },
        hovertemplate: '<b>%{y}</b> · %{x}<br>Value: %{z:.2f}<extra></extra>',
      });
    } else if (chartType === 'pub_cal') {
      const cal = evRun.calibrations?.[calAnalyte];
      const fit = cal?.fit;
      const calUnit = cal?.unit || 'ppb';
      defaultTitle = `Calibration Curve — ${calAnalyte}`;
      defaultX = `Concentration (${calUnit})`;
      defaultY = cal?.useISCorrection ? 'IS-Normalized Intensity (cps)' : 'Intensity (cps)';

      if (fit) {
        const incl = cal.includedPoints || [];
        const maxX = Math.max(...incl.map(p => p.x), 1) * 1.08;
        const xs = Array.from({ length: 45 }, (_, i) => (maxX * i) / 44);
        const band = fit.confidenceBand(xs);

        traces.push(
          {
            x: [...xs, ...[...xs].reverse()],
            y: [...band.upper, ...[...band.lower].reverse()],
            fill: 'toself',
            fillcolor: 'rgba(22, 163, 74, 0.18)',
            line: { color: 'rgba(22, 163, 74, 0.35)', width: 1 },
            name: '95% CI',
            hoverinfo: 'skip',
          },
          {
            x: xs,
            y: xs.map(x => fit.predictY(x)),
            type: 'scatter',
            mode: 'lines',
            line: { color: palette[0], width: 2 },
            name: 'Regression Fit',
          },
          {
            x: incl.map(p => p.x),
            y: incl.map(p => p.y),
            error_y: {
              type: 'data',
              array: incl.map(p => p.sd || 0),
              visible: incl.some(p => p.sd > 0),
              color: style.axisColor,
              thickness: 1.2,
              width: 4,
            },
            type: 'scatter',
            mode: 'markers',
            marker: { color: palette[0], size: 7, line: { color: '#ffffff', width: 1.2 } },
            name: 'Standards',
          }
        );

        annotations.push({
          xref: 'paper', yref: 'paper', x: 0.97, y: 0.05, xanchor: 'right', yanchor: 'bottom',
          text: `${fit.equationStr}<br>R² = ${fit.r2.toFixed(5)}<br>BEC = ${cal.bec != null ? cal.bec.toFixed(2) : 'N/A'} ${calUnit}<br>LoD = ${cal.lod != null ? cal.lod.toFixed(3) : 'N/A'} ${calUnit}`,
          showarrow: false,
          align: 'left',
          font: { size: fs - 1.5, family: style.fontFamily, color: style.textColor },
          bgcolor: transparentBg ? 'rgba(255,255,255,0.85)' : '#ffffff',
          bordercolor: style.axisColor,
          borderwidth: 1,
          borderpad: 5,
        });
      }
    }

    const layout = {
      width: previewW,
      height: previewH,
      paper_bgcolor: bgColor,
      plot_bgcolor: bgColor,
      font: { family: style.fontFamily, size: fs, color: style.textColor },
      title: {
        text: customTitle || defaultTitle,
        font: { size: fs + 3, family: style.fontFamily, color: style.textColor },
        x: 0.5,
      },
      margin: { t: 48, r: 24, b: 70, l: 74 },
      xaxis: {
        ...baseAxis,
        type: chartType === 'heatmap' ? 'category' : undefined,
        title: { text: customXLabel || defaultX, standoff: 10 },
        tickangle: chartType === 'grouped_bar' || chartType === 'box_strip' ? -28 : 0,
        automargin: true,
      },
      yaxis: {
        ...baseAxis,
        type: chartType === 'heatmap' ? 'category' : (logY ? 'log' : 'linear'),
        title: { text: customYLabel || defaultY, standoff: 10 },
        automargin: true,
      },
      legend: {
        bgcolor: transparentBg ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.9)',
        bordercolor: style.gridColor,
        borderwidth: 1,
        font: { size: fs - 1, family: style.fontFamily, color: style.textColor },
      },
      shapes,
      annotations,
      ...extraLayout,
    };

    Plotly.react(plotRef.current, traces, layout, { responsive: false, displayModeBar: false });
  }, [
    isMultiMode, multiDataset, multiChartType, multiAnalytes, multiXyX, multiXyY,
    multiSiteKeys, multiXAxis, multiSeriesBy, multiShowValues,
    chartType, selectedAnalytes, scatterMode, scatterX, scatterY, calAnalyte,
    sampleScope, autoGroup, errorBarMode, showJitter, showLodLine, heatmapTransform,
    styleKey, paletteKey, sizeKey, fontScale, transparentBg, showGrid, logY,
    customTitle, customXLabel, customYLabel, targetUnit, digestionCfg,
    evRun, allRuns, customGroups, previewW, previewH,
  ]);

  const handleDownload = async (format, dpi = 300) => {
    if (!plotRef.current) return;
    const widthPx = Math.round(sizePreset.widthIn * 96);
    const heightPx = Math.round(sizePreset.heightIn * 96);
    const scale = format === 'svg' ? 1 : dpi / 96;
    const prefix = isMultiMode ? `MultiDataset_${selectedRuns.length}runs` : evRun.filename.replace(/\.[^.]+$/, '');
    const activeType = isMultiMode ? multiChartType : chartType;
    const baseName = `${prefix}_${activeType}_${dpi}dpi`;
    try {
      await Plotly.downloadImage(plotRef.current, {
        format,
        width: widthPx,
        height: heightPx,
        scale,
        filename: format === 'svg' ? `${prefix}_${activeType}_vector` : baseName,
      });
      setExportStatus(`Exported ${format === 'svg' ? 'Vector SVG' : `${dpi} DPI PNG`}`);
      setTimeout(() => setExportStatus(''), 2500);
    } catch (e) {
      setExportStatus(`Export failed: ${e.message}`);
    }
  };

  const toggleMultiAnalyteBtn = (iso) => {
    setMultiAnalytes(prev => {
      if (prev.includes(iso)) return prev.length > 1 ? prev.filter(x => x !== iso) : prev;
      return [...prev, iso];
    });
  };

  const toggleMultiSampleType = (t) => {
    setMultiSampleTypes(prev => {
      if (prev.includes(t)) return prev.length > 1 ? prev.filter(x => x !== t) : prev;
      return [...prev, t];
    });
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Publication &amp; Poster Figure Designer
          <span className="badge badge-blue">{sizePreset.widthIn}&quot; × {sizePreset.heightIn}&quot;</span>
          {isMultiMode && <span className="badge badge-pass">Multi-Dataset · {selectedRuns.length} runs</span>}
          {isMultiMode && importedDraftSeq && <span className="badge badge-gray">Imported from Multi-Dataset Graph</span>}
        </div>
        <div className="flex items-center gap-2 wrap">
          {exportStatus && <span className="badge badge-pass">{exportStatus}</span>}
          <button className="btn btn-sm btn-primary" onClick={() => handleDownload('svg')}>
            <IconDownload size={13} /> Vector SVG
          </button>
          <button className="btn btn-sm" onClick={() => handleDownload('png', 300)}>
            <IconDownload size={13} /> 300 DPI PNG
          </button>
          <button className="btn btn-sm" onClick={() => handleDownload('png', 600)}>
            <IconDownload size={13} /> 600 DPI PNG
          </button>
        </div>
      </div>

      <div className="q-pub-layout">
        {/* Left Controls Rail */}
        <div className="q-pub-controls">
          {isMultiMode ? (
            <>
              <div className="q-pub-section">
                <div className="q-pub-section-title">1. Multi-Dataset Chart &amp; Axes</div>
                <div className="flex-col gap-2">
                  <select className="input input-xs" value={multiChartType} onChange={e => setMultiChartType(e.target.value)}>
                    <option value="grouped_bar">Grouped Bar + Error Bars</option>
                    <option value="line">Line / Trend Across Datasets</option>
                    <option value="box">Box &amp; Whisker + Points</option>
                    <option value="scatter_strip">Scatter / Individual Points</option>
                    <option value="xy_scatter">XY Element Correlation (Pooled R²)</option>
                    <option value="heatmap">Multi-Dataset Heatmap</option>
                  </select>

                  {multiChartType !== 'xy_scatter' && (
                    <select className="input input-xs" value={multiXAxis} onChange={e => setMultiXAxis(e.target.value)}>
                      <option value="site">X-Axis: {DIM_LABELS.site}</option>
                      <option value="run">X-Axis: {DIM_LABELS.run}</option>
                      <option value="year">X-Axis: {DIM_LABELS.year}</option>
                      <option value="analyte">X-Axis: {DIM_LABELS.analyte}</option>
                    </select>
                  )}

                  <select className="input input-xs" value={multiSeriesBy} onChange={e => setMultiSeriesBy(e.target.value)}>
                    <option value="run">{multiChartType === 'heatmap' ? 'Y-Axis' : 'Color By'}: {DIM_LABELS.run}</option>
                    <option value="year">{multiChartType === 'heatmap' ? 'Y-Axis' : 'Color By'}: {DIM_LABELS.year}</option>
                    {multiChartType !== 'xy_scatter' && (
                      <option value="analyte">{multiChartType === 'heatmap' ? 'Y-Axis' : 'Color By'}: {DIM_LABELS.analyte}</option>
                    )}
                    <option value="site">{multiChartType === 'heatmap' ? 'Y-Axis' : 'Color By'}: {DIM_LABELS.site}</option>
                    <option value="mode">{multiChartType === 'heatmap' ? 'Y-Axis' : 'Color By'}: {DIM_LABELS.mode}</option>
                  </select>

                  {(multiChartType === 'grouped_bar' || multiChartType === 'line') && (
                    <>
                      <select className="input input-xs" value={errorBarMode} onChange={e => setErrorBarMode(e.target.value)}>
                        <option value="sd">Error Bars: ±1 SD</option>
                        <option value="ci95">Error Bars: ±95% CI</option>
                        <option value="none">No Error Bars</option>
                      </select>
                      <label className="flex items-center gap-2" style={{ fontSize: 11.5 }}>
                        <input type="checkbox" checked={multiShowValues} onChange={e => setMultiShowValues(e.target.checked)} />
                        Show value labels on bars/points
                      </label>
                    </>
                  )}

                  {multiChartType === 'heatmap' && (
                    <select className="input input-xs" value={heatmapTransform} onChange={e => setHeatmapTransform(e.target.value)}>
                      <option value="log10">Scale: Log₁₀</option>
                      <option value="linear">Scale: Linear</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="q-pub-section">
                <div className="q-pub-section-title">2. Elements, Samples &amp; Units</div>
                <div className="flex-col gap-2">
                  <select
                    className="input input-xs"
                    value={targetUnit}
                    onChange={e => onUpdatePubConfig({ ...pubConfig, targetUnit: e.target.value })}
                  >
                    <option value="orig_prep">Unit: Original Sample (from Sample Prep)</option>
                    <option value="ppb">Unit: ppb (µg/L)</option>
                    <option value="ppm">Unit: ppm (mg/L)</option>
                    <option value="ppt">Unit: ppt (ng/L)</option>
                    <option value="ug_g">Unit: µg/g (dry wt.)</option>
                    <option value="mg_kg">Unit: mg/kg (dry wt.)</option>
                    <option value="raw_cps">Metric: Raw Intensity (cps)</option>
                  </select>

                  {(targetUnit === 'ug_g' || targetUnit === 'mg_kg') && (
                    <div className="flex gap-2">
                      <label style={{ flex: 1, fontSize: 11 }}>
                        Mass (g)
                        <input
                          type="number" step="0.05" className="input input-mono input-xs" style={{ width: '100%', marginTop: 2 }}
                          value={digestionCfg.sampleMassG}
                          onChange={e => onUpdatePubConfig({
                            ...pubConfig,
                            digestionCfg: { ...digestionCfg, sampleMassG: parseFloat(e.target.value) || 0.5 },
                          })}
                        />
                      </label>
                      <label style={{ flex: 1, fontSize: 11 }}>
                        Digest Vol (mL)
                        <input
                          type="number" step="5" className="input input-mono input-xs" style={{ width: '100%', marginTop: 2 }}
                          value={digestionCfg.finalVolMl}
                          onChange={e => onUpdatePubConfig({
                            ...pubConfig,
                            digestionCfg: { ...digestionCfg, finalVolMl: parseFloat(e.target.value) || 50 },
                          })}
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex wrap gap-1">
                    {['unknown', 'standard', 'qc', 'blank'].map(t => (
                      <button
                        key={t}
                        type="button"
                        className={`q-mg-chip ${multiSampleTypes.includes(t) ? 'active' : ''}`}
                        onClick={() => toggleMultiSampleType(t)}
                      >
                        {t.toUpperCase()}
                      </button>
                    ))}
                  </div>

                  {multiChartType === 'xy_scatter' ? (
                    <div className="flex-col gap-1">
                      <select className="input input-xs" value={multiXyX} onChange={e => setMultiXyX(e.target.value)}>
                        {multiDataset.availableAnalytes.map(a => <option key={a.baseIsotope} value={a.baseIsotope}>X: {a.baseIsotope}</option>)}
                      </select>
                      <select className="input input-xs" value={multiXyY} onChange={e => setMultiXyY(e.target.value)}>
                        {multiDataset.availableAnalytes.map(a => <option key={a.baseIsotope} value={a.baseIsotope}>Y: {a.baseIsotope}</option>)}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 4 }}>
                        Elements ({multiAnalytes.length} selected):
                      </div>
                      <div className="flex wrap gap-1">
                        {multiDataset.availableAnalytes.map(a => (
                          <button
                            key={a.baseIsotope}
                            type="button"
                            className={`btn btn-sm ${multiAnalytes.includes(a.baseIsotope) ? 'btn-primary' : ''}`}
                            style={{ padding: '2px 6px', fontSize: 10.5 }}
                            onClick={() => toggleMultiAnalyteBtn(a.baseIsotope)}
                          >
                            {a.baseIsotope}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="q-pub-section">
                <div className="q-pub-section-title">1. Chart Type</div>
            <select className="input" style={{ width: '100%' }} value={chartType} onChange={e => setChartType(e.target.value)}>
              <option value="grouped_bar">Grouped Bar + Error Bars</option>
              <option value="box_strip">Box &amp; Whisker + Replicate Dots</option>
              <option value="scatter_corr">Correlation / Mode Comparison Scatter</option>
              <option value="heatmap">Multi-Element Heatmap</option>
              <option value="pub_cal">Publication Calibration Curve</option>
            </select>

            {chartType === 'grouped_bar' && (
              <div className="flex-col gap-2" style={{ marginTop: 8 }}>
                <select className="input input-xs" value={errorBarMode} onChange={e => setErrorBarMode(e.target.value)}>
                  <option value="sd">Error Bars: ±1 SD</option>
                  <option value="ci95">Error Bars: ±95% CI</option>
                  <option value="none">No Error Bars</option>
                </select>
                <label className="flex items-center gap-2" style={{ fontSize: 11.5 }}>
                  <input type="checkbox" checked={showJitter} onChange={e => setShowJitter(e.target.checked)} />
                  Overlay individual replicate dots (single analyte)
                </label>
                <label className="flex items-center gap-2" style={{ fontSize: 11.5 }}>
                  <input type="checkbox" checked={showLodLine} onChange={e => setShowLodLine(e.target.checked)} />
                  Show LoD reference line (single analyte)
                </label>
              </div>
            )}

            {chartType === 'scatter_corr' && (
              <div className="flex-col gap-2" style={{ marginTop: 8 }}>
                <div className="seg-group" style={{ width: '100%' }}>
                  <button className={`seg-btn ${scatterMode === 'analyte_pair' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => setScatterMode('analyte_pair')}>
                    Element vs Element
                  </button>
                  <button className={`seg-btn ${scatterMode === 'multi_run' ? 'active' : ''}`} style={{ flex: 1 }} disabled={allRuns.length < 2} onClick={() => setScatterMode('multi_run')}>
                    Run 1 vs Run 2
                  </button>
                </div>
                <select className="input input-xs" value={scatterX} onChange={e => setScatterX(e.target.value)}>
                  {nonIS.map(iso => <option key={iso} value={iso}>X: {iso}</option>)}
                </select>
                {scatterMode === 'analyte_pair' && (
                  <select className="input input-xs" value={scatterY} onChange={e => setScatterY(e.target.value)}>
                    {nonIS.map(iso => <option key={iso} value={iso}>Y: {iso}</option>)}
                  </select>
                )}
              </div>
            )}

            {chartType === 'heatmap' && (
              <div style={{ marginTop: 8 }}>
                <select className="input input-xs" style={{ width: '100%' }} value={heatmapTransform} onChange={e => setHeatmapTransform(e.target.value)}>
                  <option value="log10">Scale: Log₁₀ Concentration</option>
                  <option value="zscore">Scale: Z-Score (per element)</option>
                  <option value="linear">Scale: Linear Concentration</option>
                </select>
              </div>
            )}

            {chartType === 'pub_cal' && (
              <div style={{ marginTop: 8 }}>
                <select className="input input-xs" style={{ width: '100%' }} value={calAnalyte} onChange={e => setCalAnalyte(e.target.value)}>
                  {nonIS.map(iso => <option key={iso} value={iso}>{iso}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Data & Unit Selection */}
          {chartType !== 'pub_cal' && (
            <div className="q-pub-section">
              <div className="q-pub-section-title">2. Data, Grouping &amp; Units</div>
              <div className="flex-col gap-2">
                <select className="input input-xs" value={sampleScope} onChange={e => setSampleScope(e.target.value)}>
                  <option value="unknowns">Samples: Unknowns Only</option>
                  <option value="unk_qc">Samples: Unknowns + QC</option>
                  <option value="all">Samples: All Evaluated</option>
                </select>
                {(chartType === 'grouped_bar' || chartType === 'box_strip') && (
                  <label className="flex items-center gap-2" style={{ fontSize: 11.5 }}>
                    <input type="checkbox" checked={autoGroup} onChange={e => setAutoGroup(e.target.checked)} />
                    Auto-group replicates (e.g. Well 14A/B)
                  </label>
                )}
                <select
                  className="input input-xs"
                  value={targetUnit}
                  onChange={e => onUpdatePubConfig({ ...pubConfig, targetUnit: e.target.value })}
                >
                  <option value="orig_prep">Unit: Original Sample (from Sample Prep)</option>
                  <option value="ppb">Unit: ppb (µg/L)</option>
                  <option value="ppm">Unit: ppm (mg/L)</option>
                  <option value="ppt">Unit: ppt (ng/L)</option>
                  <option value="ug_g">Unit: µg/g (dry wt.)</option>
                  <option value="mg_kg">Unit: mg/kg (dry wt.)</option>
                </select>

                {(targetUnit === 'ug_g' || targetUnit === 'mg_kg') && (
                  <div className="flex gap-2">
                    <label style={{ flex: 1, fontSize: 11 }}>
                      Mass (g)
                      <input
                        type="number" step="0.05" className="input input-mono input-xs" style={{ width: '100%', marginTop: 2 }}
                        value={digestionCfg.sampleMassG}
                        onChange={e => onUpdatePubConfig({
                          ...pubConfig,
                          digestionCfg: { ...digestionCfg, sampleMassG: parseFloat(e.target.value) || 0.5 },
                        })}
                      />
                    </label>
                    <label style={{ flex: 1, fontSize: 11 }}>
                      Digest Vol (mL)
                      <input
                        type="number" step="5" className="input input-mono input-xs" style={{ width: '100%', marginTop: 2 }}
                        value={digestionCfg.finalVolMl}
                        onChange={e => onUpdatePubConfig({
                          ...pubConfig,
                          digestionCfg: { ...digestionCfg, finalVolMl: parseFloat(e.target.value) || 50 },
                        })}
                      />
                    </label>
                  </div>
                )}

                {(chartType === 'grouped_bar' || chartType === 'box_strip' || chartType === 'heatmap') && (
                  <div>
                    <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 4 }}>Analytes ({selectedAnalytes.length} selected):</div>
                    <div className="flex wrap gap-1">
                      {nonIS.map(iso => (
                        <button
                          key={iso}
                          className={`btn btn-sm ${selectedAnalytes.includes(iso) ? 'btn-primary' : ''}`}
                          style={{ padding: '2px 6px', fontSize: 10.5 }}
                          onClick={() => toggleAnalyte(iso)}
                        >
                          {iso}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
            </>
          )}

          {/* Journal & Poster Styling */}
          <div className="q-pub-section">
            <div className="q-pub-section-title">3. Journal &amp; Poster Style</div>
            <div className="flex-col gap-2">
              <select className="input input-xs" value={styleKey} onChange={e => handleStyleChange(e.target.value)}>
                {Object.entries(JOURNAL_STYLE_PRESETS).map(([k, v]) => (
                  <option key={k} value={k}>Style: {v.label}</option>
                ))}
              </select>
              <select
                className="input input-xs"
                value={paletteKey}
                onChange={e => { setPaletteKey(e.target.value); onUpdatePubConfig({ ...pubConfig, paletteKey: e.target.value }); }}
              >
                {Object.entries(COLOR_PALETTES).map(([k, v]) => (
                  <option key={k} value={k}>Palette: {v.label}</option>
                ))}
              </select>
              <select
                className="input input-xs"
                value={sizeKey}
                onChange={e => { setSizeKey(e.target.value); onUpdatePubConfig({ ...pubConfig, sizeKey: e.target.value }); }}
              >
                {Object.entries(FIGURE_SIZE_PRESETS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <label style={{ fontSize: 11.5 }}>
                Font Scale ({fontScale.toFixed(1)}×)
                <input
                  type="range" min="0.8" max="1.8" step="0.1"
                  value={fontScale} onChange={e => setFontScale(parseFloat(e.target.value))}
                  style={{ width: '100%' }}
                />
              </label>
              <div className="flex wrap gap-3" style={{ fontSize: 11.5 }}>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={transparentBg} onChange={e => setTransparentBg(e.target.checked)} />
                  Transparent BG
                </label>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={showGrid} onChange={e => setShowGrid(e.target.checked)} />
                  Gridlines
                </label>
                {chartType !== 'heatmap' && (
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={logY} onChange={e => setLogY(e.target.checked)} />
                    Log Y
                  </label>
                )}
              </div>
              <input className="input input-xs" placeholder="Custom title (optional)" value={customTitle} onChange={e => setCustomTitle(e.target.value)} />
              <input className="input input-xs" placeholder="Custom X-axis label" value={customXLabel} onChange={e => setCustomXLabel(e.target.value)} />
              <input className="input input-xs" placeholder="Custom Y-axis label" value={customYLabel} onChange={e => setCustomYLabel(e.target.value)} />
            </div>
          </div>
        </div>

        {/* Right Live Paper Canvas */}
        <div className="q-pub-canvas">
          <div className={`q-pub-paper ${transparentBg ? 'checkerboard' : ''}`}>
            <div ref={plotRef} />
          </div>
          <div className="text-muted" style={{ fontSize: 11.5, marginTop: 10 }}>
            Preview scaled to {sizePreset.label} · Vector SVG drops cleanly into Illustrator, Inkscape, PowerPoint &amp; Canva
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   2. PUBLICATION SUMMARY TABLE BUILDER (Word / PowerPoint / LaTeX / Excel)
   ═══════════════════════════════════════════════════════════════════════════ */
function PublicationTableBuilder({
  evRun,
  isMultiMode,
  selectedRuns,
  studyMeta,
  customGroups,
  onUpdateCustomGroups,
  pubConfig,
  onUpdatePubConfig,
}) {
  const targetUnit = pubConfig.targetUnit === 'raw_cps' ? 'ppb' : (pubConfig.targetUnit || 'ppb');
  const digestionCfg = pubConfig.digestionCfg || { sampleMassG: 0.5, finalVolMl: 50 };

  const multiDataset = useMemo(() => {
    if (!isMultiMode) return { records: [], availableAnalytes: [], availableSites: [], availableYears: [], unit: 'ppb' };
    return buildMultiDatasetRecords(selectedRuns, studyMeta, {
      sampleTypes: ['unknown'],
      targetUnit,
      digestionCfg,
    });
  }, [isMultiMode, selectedRuns, studyMeta, targetUnit, digestionCfg]);

  const nonIS = useMemo(
    () => isMultiMode
      ? multiDataset.availableAnalytes.map(a => a.baseIsotope)
      : evRun.analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS),
    [isMultiMode, multiDataset.availableAnalytes, evRun]
  );

  const [groupMode, setGroupMode] = useState('auto'); // auto | individual | custom
  const [multiRowMode, setMultiRowMode] = useState('site_year'); // site_year | site_pooled | by_run
  const [aggMode, setAggMode] = useState('mean_sd'); // mean_sd | mean_ci | median_iqr
  const [sigFigs, setSigFigs] = useState(3);
  const [lodFormat, setLodFormat] = useState('<LoD');
  const [selectedAnalytes, setSelectedAnalytes] = useState(() => nonIS.slice(0, Math.min(8, nonIS.length)));
  const [tableTitle, setTableTitle] = useState(
    isMultiMode
      ? `Table 1. Elemental concentrations across ${selectedRuns.length} datasets`
      : `Table 1. Elemental concentrations (${evRun.filename.replace(/\.[^.]+$/, '')})`
  );
  const [showLatex, setShowLatex] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    setSelectedAnalytes(prev => {
      const draftAnalytes = isMultiMode && pubConfig.multiDraft?.selectedAnalytes?.length
        ? pubConfig.multiDraft.selectedAnalytes.filter(a => nonIS.includes(a))
        : [];
      if (draftAnalytes.length) return draftAnalytes;
      const valid = prev.filter(a => nonIS.includes(a));
      return valid.length ? valid : nonIS.slice(0, Math.min(8, nonIS.length));
    });
    setTableTitle(
      isMultiMode
        ? `Table 1. Elemental concentrations across ${selectedRuns.length} datasets`
        : `Table 1. Elemental concentrations (${evRun.filename.replace(/\.[^.]+$/, '')})`
    );
  }, [evRun.id, isMultiMode, selectedRuns.length, nonIS.join(','), pubConfig.multiDraft?.seq]);

  const toggleAnalyte = (iso) => {
    setSelectedAnalytes(prev =>
      prev.includes(iso) ? (prev.length > 1 ? prev.filter(x => x !== iso) : prev) : [...prev, iso]
    );
  };

  const { headers, rows, footnote, latexStr } = useMemo(() => {
    const aggLabel = aggMode === 'mean_ci' ? 'Mean ± 95% CI' : aggMode === 'median_iqr' ? 'Median (Q1–Q3)' : 'Mean ± SD';

    if (isMultiMode) {
      const unitShort = targetUnit === 'orig_prep'
        ? (multiDataset.unit || 'µg/g')
        : formatUnitShort(targetUnit);
      const firstHeader = multiRowMode === 'site_year'
        ? 'Site — Year / Dataset (n)'
        : multiRowMode === 'by_run'
          ? 'Dataset / Run (n)'
          : 'Site (Pooled, n)';
      const hdrs = [firstHeader, ...selectedAnalytes.map(iso => `${iso} (${unitShort})`)];

      const buckets = new Map();
      const order = [];
      const uniqueYears = new Set(multiDataset.records.map(r => r.year));
      const useYearLabel = uniqueYears.size === selectedRuns.length;

      multiDataset.records.forEach(rec => {
        const key = multiRowMode === 'site_year'
          ? `${rec.siteName} — ${useYearLabel ? rec.year : rec.runName}`
          : multiRowMode === 'by_run'
            ? rec.runName
            : rec.siteName;
        if (!buckets.has(key)) {
          buckets.set(key, []);
          order.push(key);
        }
        buckets.get(key).push(rec);
      });

      const outRows = order.map(grp => {
        const grpRecs = buckets.get(grp);
        const sampleCount = new Set(grpRecs.map(r => `${r.runId}::${r.sampleId}`)).size;
        const firstCol = sampleCount > 1 ? `${grp} (n=${sampleCount})` : grp;
        const cells = selectedAnalytes.map(iso => {
          const isoRecs = grpRecs.filter(r => r.baseIsotope === iso);
          const vals = isoRecs.map(r => r.value).filter(v => v != null && !isNaN(v));
          const st = computeGroupStats(vals);
          const lodVals = isoRecs.map(r => r.lod).filter(v => v != null && !isNaN(v));
          const maxLod = lodVals.length ? Math.max(...lodVals) : null;
          return formatPublicationCell(st, sampleCount === 1 ? 'single' : aggMode, sigFigs, maxLod, lodFormat);
        });
        return [firstCol, ...cells];
      });

      const dryNote = (targetUnit === 'ug_g' || targetUnit === 'mg_kg')
        ? ` Dry-weight basis calculated from ${digestionCfg.sampleMassG} g sample mass in ${digestionCfg.finalVolMl} mL digest volume.`
        : '';
      const fnUnitLabel = targetUnit === 'orig_prep'
        ? `${unitShort} (back-calculated from per-sample digestion/dilution prep)`
        : formatUnitLabel(targetUnit);
      const fn = `Combined across ${selectedRuns.length} analytical datasets. Values reported as ${aggLabel} in ${fnUnitLabel}. Values below the 3σ blank limit of detection are reported as ${lodFormat}.${dryNote}`;

      return {
        headers: hdrs,
        rows: outRows,
        footnote: fn,
        latexStr: buildLaTeXTable(tableTitle, hdrs, outRows, fn),
      };
    }

    const unitShort = targetUnit === 'orig_prep'
      ? (evRun.unknowns[0]?.analytes?.[selectedAnalytes[0]]?.origSampleUnit || 'µg/g')
      : formatUnitShort(targetUnit);
    const hdrs = [
      groupMode === 'individual' ? 'Sample' : 'Sample Group (n)',
      ...selectedAnalytes.map(iso => `${iso} (${unitShort})`),
    ];

    const buckets = new Map();
    const order = [];
    evRun.unknowns.forEach(smp => {
      const key = groupMode === 'individual'
        ? smp.label
        : getEffectiveGroup(smp, customGroups, true);
      if (!buckets.has(key)) {
        buckets.set(key, []);
        order.push(key);
      }
      buckets.get(key).push(smp);
    });

    const outRows = order.map(grp => {
      const smps = buckets.get(grp);
      const firstCol = groupMode === 'individual' ? grp : `${grp} (n=${smps.length})`;
      const cells = selectedAnalytes.map(key => {
        const vals = smps
          .map(s => {
            if (targetUnit === 'orig_prep') return s.analytes[key]?.origSampleConc ?? null;
            const effDig = (s.sampleMassG > 0 && s.finalVolMl > 0)
              ? { sampleMassG: s.sampleMassG, finalVolMl: s.finalVolMl }
              : digestionCfg;
            return convertConcentration(s.analytes[key]?.activeConc, evRun.units?.[key] || 'ppb', targetUnit, effDig);
          })
          .filter(v => v != null);
        const st = computeGroupStats(vals);
        const lodRaw = evRun.calibrations?.[key]?.lod;
        const lodConv = targetUnit === 'orig_prep'
          ? null
          : convertConcentration(lodRaw, evRun.units?.[key] || 'ppb', targetUnit, digestionCfg);
        return formatPublicationCell(st, groupMode === 'individual' ? 'single' : aggMode, sigFigs, lodConv, lodFormat);
      });
      return [firstCol, ...cells];
    });

    const dryNote = (targetUnit === 'ug_g' || targetUnit === 'mg_kg')
      ? ` Dry-weight basis calculated from ${digestionCfg.sampleMassG} g sample mass in ${digestionCfg.finalVolMl} mL digest volume.`
      : '';
    const fnUnitLabel = targetUnit === 'orig_prep'
      ? `${unitShort} (back-calculated from per-sample digestion/dilution prep)`
      : formatUnitLabel(targetUnit);
    const fn = `Values reported as ${groupMode === 'individual' ? 'individual sample concentrations' : aggLabel} in ${fnUnitLabel}. Values below the 3σ blank limit of detection are reported as ${lodFormat}.${dryNote}`;

    return {
      headers: hdrs,
      rows: outRows,
      footnote: fn,
      latexStr: buildLaTeXTable(tableTitle, hdrs, outRows, fn),
    };
  }, [isMultiMode, multiDataset, multiRowMode, selectedRuns.length, evRun, selectedAnalytes, groupMode, aggMode, sigFigs, lodFormat, targetUnit, digestionCfg, customGroups, tableTitle]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2400);
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Publication Summary Table Builder
          <span className="badge badge-blue">{rows.length} rows × {selectedAnalytes.length} analytes</span>
        </div>
        <div className="flex items-center gap-2 wrap">
          {toast && <span className="badge badge-pass">{toast}</span>}
          <button
            className="btn btn-sm btn-primary"
            onClick={async () => {
              await copyTableToClipboard(tableTitle, headers, rows, footnote);
              showToast('Copied formatted table for Word / PowerPoint / Docs');
            }}
          >
            Copy for Word / PPT
          </button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              await copyPlainText(latexStr);
              showToast('Copied LaTeX (booktabs) code');
            }}
          >
            Copy LaTeX
          </button>
          <button className="btn btn-sm" onClick={() => downloadCSVTable(headers, rows, `${evRun.filename.replace(/\.[^.]+$/, '')}_PubTable.csv`)}>
            CSV
          </button>
          <button className="btn btn-sm" onClick={() => exportPublicationExcel(tableTitle, headers, rows, footnote, `${evRun.filename.replace(/\.[^.]+$/, '')}_PubTable.xlsx`)}>
            Excel
          </button>
        </div>
      </div>

      <div className="q-view-toolbar">
        <div className="flex items-center gap-2 wrap">
          {isMultiMode ? (
            <div className="seg-group">
              <button className={`seg-btn ${multiRowMode === 'site_year' ? 'active' : ''}`} onClick={() => setMultiRowMode('site_year')}>Site × Year/Run</button>
              <button className={`seg-btn ${multiRowMode === 'site_pooled' ? 'active' : ''}`} onClick={() => setMultiRowMode('site_pooled')}>Site (Pooled)</button>
              <button className={`seg-btn ${multiRowMode === 'by_run' ? 'active' : ''}`} onClick={() => setMultiRowMode('by_run')}>By Dataset</button>
            </div>
          ) : (
            <div className="seg-group">
              <button className={`seg-btn ${groupMode === 'auto' ? 'active' : ''}`} onClick={() => setGroupMode('auto')}>Auto-Group</button>
              <button className={`seg-btn ${groupMode === 'individual' ? 'active' : ''}`} onClick={() => setGroupMode('individual')}>Individual</button>
              <button className={`seg-btn ${groupMode === 'custom' ? 'active' : ''}`} onClick={() => setGroupMode('custom')}>Edit Groups</button>
            </div>
          )}
          <select className="input input-xs" value={aggMode} onChange={e => setAggMode(e.target.value)} disabled={!isMultiMode && groupMode === 'individual'}>
            <option value="mean_sd">Mean ± SD</option>
            <option value="mean_ci">Mean ± 95% CI</option>
            <option value="median_iqr">Median (IQR)</option>
          </select>
          <select className="input input-xs" value={sigFigs} onChange={e => setSigFigs(Number(e.target.value))}>
            <option value={2}>2 sig figs</option>
            <option value={3}>3 sig figs</option>
            <option value={4}>4 sig figs</option>
          </select>
          <select className="input input-xs" value={lodFormat} onChange={e => setLodFormat(e.target.value)}>
            <option value="<LoD">Below LoD: &lt;LoD</option>
            <option value="value">Below LoD: &lt;value</option>
            <option value="ND">Below LoD: ND</option>
          </select>
          <select
            className="input input-xs"
            value={targetUnit}
            onChange={e => onUpdatePubConfig({ ...pubConfig, targetUnit: e.target.value })}
          >
            <option value="orig_prep">Original Sample (from Sample Prep)</option>
            <option value="ppb">ppb (µg/L)</option>
            <option value="ppm">ppm (mg/L)</option>
            <option value="ppt">ppt (ng/L)</option>
            <option value="ug_g">µg/g (dry wt.)</option>
            <option value="mg_kg">mg/kg (dry wt.)</option>
          </select>
          {(targetUnit === 'ug_g' || targetUnit === 'mg_kg') && (
            <>
              <input
                type="number" step="0.05" className="input input-mono input-xs" style={{ width: 62 }}
                title="Sample dry mass (g)"
                value={digestionCfg.sampleMassG}
                onChange={e => onUpdatePubConfig({ ...pubConfig, digestionCfg: { ...digestionCfg, sampleMassG: parseFloat(e.target.value) || 0.5 } })}
              />
              <span className="text-muted" style={{ fontSize: 11 }}>g /</span>
              <input
                type="number" step="5" className="input input-mono input-xs" style={{ width: 62 }}
                title="Final digestion volume (mL)"
                value={digestionCfg.finalVolMl}
                onChange={e => onUpdatePubConfig({ ...pubConfig, digestionCfg: { ...digestionCfg, finalVolMl: parseFloat(e.target.value) || 50 } })}
              />
              <span className="text-muted" style={{ fontSize: 11 }}>mL</span>
            </>
          )}
        </div>
        <button className="btn btn-sm" onClick={() => setShowLatex(v => !v)}>
          {showLatex ? 'Hide LaTeX' : 'Preview LaTeX'}
        </button>
      </div>

      <div className="q-view-scroll flex-col gap-3">
        {/* Analyte selector + Title */}
        <div className="q-card flex-col gap-2" style={{ padding: 12 }}>
          <div className="flex items-center gap-2 wrap">
            <span className="text-secondary" style={{ fontSize: 11.5, fontWeight: 600 }}>Table Title:</span>
            <input className="input input-xs" style={{ flex: 1, minWidth: 240 }} value={tableTitle} onChange={e => setTableTitle(e.target.value)} />
          </div>
          <div className="flex items-center gap-1 wrap">
            <span className="text-muted" style={{ fontSize: 11, marginRight: 4 }}>Columns:</span>
            {nonIS.map(iso => (
              <button
                key={iso}
                className={`btn btn-sm ${selectedAnalytes.includes(iso) ? 'btn-primary' : ''}`}
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => toggleAnalyte(iso)}
              >
                {iso}
              </button>
            ))}
            <button className="btn btn-sm" onClick={() => setSelectedAnalytes(nonIS)}>All</button>
          </div>
        </div>

        {/* Custom Group Editor (when Edit Groups selected in single-run mode) */}
        {!isMultiMode && groupMode === 'custom' && (
          <div className="q-card" style={{ padding: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>
              Custom Sample Group Assignments (shared with Figure Designer)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
              {evRun.unknowns.map(smp => (
                <div key={smp.id} className="flex items-center gap-2">
                  <span style={{ fontSize: 11.5, width: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={smp.label}>
                    {smp.label}
                  </span>
                  <input
                    className="input input-xs"
                    style={{ flex: 1 }}
                    placeholder={inferSampleGroup(smp.label)}
                    value={customGroups?.[smp.id] ?? ''}
                    onChange={e => onUpdateCustomGroups({ ...(customGroups || {}), [smp.id]: e.target.value })}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Authentic Three-Line ACS / APA Journal Table Preview */}
        <div className="q-journal-paper">
          <div className="q-journal-caption">{tableTitle}</div>
          <div style={{ overflowX: 'auto' }}>
            <table className="q-journal-table">
              <thead>
                <tr>
                  {headers.map((h, i) => (
                    <th key={i} style={{ textAlign: i === 0 ? 'left' : 'right' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, rIdx) => (
                  <tr key={rIdx}>
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} style={{ textAlign: cIdx === 0 ? 'left' : 'right' }}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="q-journal-footnote">{footnote}</div>
        </div>

        {/* LaTeX Code Preview */}
        {showLatex && (
          <div className="q-card" style={{ padding: 12 }}>
            <div className="q-inspector-card-title">LaTeX (booktabs) Source</div>
            <pre className="q-code-pre" style={{ fontSize: 11.5, overflowX: 'auto', padding: 10, background: 'var(--bg-subtle)', borderRadius: 6 }}>
              {latexStr}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   3. METHODS PARAGRAPH AUTO-GENERATOR
   ═══════════════════════════════════════════════════════════════════════════ */
function MethodsGeneratorView({ evRun, isMultiMode, selectedRuns, studyMeta, pubConfig }) {
  const targetUnit = pubConfig.targetUnit === 'raw_cps' ? 'ppb' : (pubConfig.targetUnit || 'ppb');
  const digestionCfg = pubConfig.digestionCfg || { sampleMassG: 0.5, finalVolMl: 50 };

  const buildText = () => (
    isMultiMode && selectedRuns?.length >= 2
      ? generateMultiRunMethodsParagraph(selectedRuns, studyMeta, digestionCfg, targetUnit)
      : generateMethodsParagraph(evRun, digestionCfg, targetUnit)
  );

  const [text, setText] = useState(buildText);
  const [copied, setCopied] = useState(false);

  const runSig = (selectedRuns || []).map(r => r.id).join(',');
  useEffect(() => {
    setText(buildText());
  }, [evRun.id, isMultiMode, runSig, targetUnit, digestionCfg.sampleMassG, digestionCfg.finalVolMl]);

  const handleCopy = async () => {
    await copyPlainText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Methods Section Auto-Generator
          <span className="badge badge-blue">
            {isMultiMode && selectedRuns?.length >= 2
              ? `Multi-Dataset (${selectedRuns.length} runs)`
              : 'Ready for Manuscript / Poster'}
          </span>
        </div>
        <div className="flex gap-2 items-center">
          {copied && <span className="badge badge-pass">Copied to clipboard</span>}
          <button
            className="btn btn-sm"
            onClick={() => setText(buildText())}
          >
            Regenerate from Current Settings
          </button>
          <button className="btn btn-sm btn-primary" onClick={handleCopy}>
            Copy Methods Text
          </button>
        </div>
      </div>

      <div className="q-view-scroll">
        <div className="q-card" style={{ padding: 16, maxWidth: 860 }}>
          <div className="text-secondary" style={{ fontSize: 12, marginBottom: 10 }}>
            {isMultiMode && selectedRuns?.length >= 2
              ? `Automatically synthesized across all ${selectedRuns.length} selected datasets (acquisition modes, shared analytes, calibration R² range, internal standards, blank LoD/LoQ, and QC pass rates). Edit freely before copying:`
              : `Automatically synthesized from your active LabBook's acquisition modes, analytes, calibration regression & weighting, internal standards, blank LoD/LoQ method, and QC thresholds. Edit freely before copying:`}
          </div>
          <textarea
            className="input"
            style={{ width: '100%', minHeight: 210, lineHeight: 1.65, fontSize: 13, padding: 12, resize: 'vertical' }}
            value={text}
            onChange={e => setText(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
