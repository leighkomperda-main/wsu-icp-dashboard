/**
 * Qtegra Studio — Multi-Dataset Graph Engine
 *
 * Unifies all uploaded LabBooks into a flexible plotting & aggregation spec:
 *  - Supports 1 to N uploaded datasets simultaneously
 *  - Metrics: Final Conc. (DF-Corrected), Original Sample (Back-Calc), Raw Intensity (cps)
 *  - Chart types: Grouped Bar, Line / Trend, Box & Whisker, Scatter / Strip,
 *    XY Element Correlation (with pooled OLS R²), and Category Heatmap
 *  - Flexible X-Axis and Color/Series dimensions: Site, Dataset/Run, Year, Element, Mode
 */

import { fitCalibration } from './icpEngine.js';
import { inferRunYear, normalizeSiteKey } from './studyEngine.js';
import {
  computeGroupStats,
  inferSampleGroup,
  convertConcentration,
  formatUnitShort,
} from '../utils/publicationUtils.js';

const DEFAULT_PALETTE = [
  '#0072B2', '#D55E00', '#009E73', '#CC79A7',
  '#E69F00', '#56B4E9', '#492365', '#334155',
  '#B91C1C', '#0D9488', '#7C3AED', '#CA8A04',
  '#2563EB', '#BE185D',
];

function buildExtendedPalette(baseColors) {
  const base = Array.isArray(baseColors) && baseColors.length ? [...baseColors] : [];
  const seen = new Set(base.map(c => c.toLowerCase()));
  DEFAULT_PALETTE.forEach(c => {
    if (!seen.has(c.toLowerCase())) {
      seen.add(c.toLowerCase());
      base.push(c);
    }
  });
  return base;
}

export const DIM_LABELS = {
  site: 'Sample / Site',
  run: 'Dataset / Run',
  year: 'Collection Year',
  analyte: 'Element / Isotope',
  mode: 'Acquisition Mode',
};

/**
 * Flatten all evaluated samples across selected uploaded runs into a clean record array.
 */
export function buildMultiDatasetRecords(evaluatedRuns, studyMeta = null, options = {}) {
  const {
    selectedRunIds = null,
    sampleTypes = ['unknown'],
    concMode = 'active', // 'active' | 'orig_prep' | 'raw_cps'
    targetUnit = null,   // optional: 'ppb' | 'ppm' | 'ppt' | 'ug_g' | 'mg_kg' | 'orig_prep' | 'raw_cps'
    digestionCfg = { sampleMassG: 0.5, finalVolMl: 50 },
  } = options;

  const effectiveMode = targetUnit === 'orig_prep'
    ? 'orig_prep'
    : targetUnit === 'raw_cps'
      ? 'raw_cps'
      : concMode;
  const shouldConvertUnit = Boolean(
    targetUnit && !['orig_prep', 'raw_cps', 'active'].includes(targetUnit)
  );

  const targetRuns = (evaluatedRuns || []).filter(r =>
    !selectedRunIds || selectedRunIds.includes(r.id)
  );
  const typeSet = new Set(sampleTypes && sampleTypes.length ? sampleTypes : ['unknown']);

  const siteOrder = studyMeta?.siteOrder || [];
  const siteOrderMap = new Map();
  siteOrder.forEach((s, idx) => siteOrderMap.set(s.siteKey, { ...s, orderIdx: idx }));

  const records = [];
  const analyteCoverage = new Map(); // baseIso -> { runs: Set, unit }
  const siteMap = new Map(); // siteKey -> { siteKey, siteName, orderIdx }
  const yearSet = new Set();

  targetRuns.forEach((run, rIdx) => {
    const runName = run.filename.replace(/\.[^.]+$/, '');
    const year = String(studyMeta?.runYears?.[run.id] || inferRunYear(run.filename, rIdx));
    const modeStr = (run.modes || ['STD']).join('/');
    yearSet.add(year);

    const samples = (run.samples || []).filter(smp => smp.evaluate !== false && typeSet.has(smp.type));

    samples.forEach(smp => {
      const displaySite = smp.type === 'unknown' ? inferSampleGroup(smp.label) : smp.label;
      const siteKey = normalizeSiteKey(displaySite);
      const orderInfo = siteOrderMap.get(siteKey);
      const orderIdx = orderInfo ? orderInfo.orderIdx : 10000 + siteMap.size;
      const siteName = orderInfo?.displayName || displaySite;

      if (!siteMap.has(siteKey)) {
        siteMap.set(siteKey, { siteKey, siteName, orderIdx });
      }

      (run.analytes || []).forEach(iso => {
        if (run.calibrations?.[iso]?.isIS) return;
        const entry = smp.analytes?.[iso];
        if (!entry) return;

        let val = null;
        let unit = run.units?.[iso] || 'ppb';
        let lod = null;
        if (effectiveMode === 'orig_prep') {
          if (entry.origSampleConc == null || isNaN(entry.origSampleConc)) return;
          val = entry.origSampleConc;
          unit = entry.origSampleUnit || 'µg/g';
        } else if (effectiveMode === 'raw_cps') {
          if (entry.rawCPSAvg == null || isNaN(entry.rawCPSAvg)) return;
          val = entry.rawCPSAvg;
          unit = 'cps';
        } else {
          if (entry.activeConc == null || isNaN(entry.activeConc)) return;
          if (shouldConvertUnit) {
            const effDig = (smp.sampleMassG > 0 && smp.finalVolMl > 0)
              ? { sampleMassG: smp.sampleMassG, finalVolMl: smp.finalVolMl }
              : digestionCfg;
            val = convertConcentration(entry.activeConc, unit, targetUnit, effDig);
            if (val == null || isNaN(val)) return;
            const rawLod = run.calibrations?.[iso]?.lod ?? null;
            lod = rawLod != null ? convertConcentration(rawLod, unit, targetUnit, digestionCfg) : null;
            unit = formatUnitShort(targetUnit);
          } else {
            val = entry.activeConc;
            lod = run.calibrations?.[iso]?.lod ?? null;
          }
        }

        const baseIsotope = run.analyteMeta?.[iso]?.baseKey || iso;
        if (!analyteCoverage.has(baseIsotope)) {
          analyteCoverage.set(baseIsotope, { runs: new Set(), unit });
        }
        analyteCoverage.get(baseIsotope).runs.add(run.id);

        records.push({
          runId: run.id,
          runIdx: rIdx,
          runName,
          year,
          mode: modeStr,
          sampleId: smp.id,
          sampleLabel: smp.label,
          siteKey,
          siteName,
          orderIdx,
          sampleType: smp.type,
          baseIsotope,
          isotopeKey: iso,
          value: val,
          unit,
          lod,
        });
      });
    });
  });

  const availableAnalytes = Array.from(analyteCoverage.entries()).map(([baseIsotope, info]) => ({
    baseIsotope,
    runCount: info.runs.size,
    totalRuns: targetRuns.length,
    unit: info.unit,
  }));

  const availableSites = Array.from(siteMap.values()).sort((a, b) =>
    a.orderIdx !== b.orderIdx ? a.orderIdx - b.orderIdx : a.siteName.localeCompare(b.siteName)
  );

  const availableYears = Array.from(yearSet).sort();
  const unit = records[0]?.unit || (concMode === 'raw_cps' ? 'cps' : concMode === 'orig_prep' ? 'µg/g' : 'ppb');

  return { records, availableAnalytes, availableSites, availableYears, unit };
}

function getDimValue(rec, dim) {
  switch (dim) {
    case 'run': return rec.runName;
    case 'year': return rec.year;
    case 'analyte': return rec.baseIsotope;
    case 'mode': return rec.mode;
    case 'site':
    default: return rec.siteName;
  }
}

function sortDimValues(records, dim, analyteOrder = []) {
  const seen = new Map();
  records.forEach(r => {
    const label = getDimValue(r, dim);
    if (!seen.has(label)) {
      let sortKey = 0;
      if (dim === 'site') sortKey = r.orderIdx;
      else if (dim === 'run') sortKey = r.runIdx;
      else if (dim === 'analyte') {
        const idx = analyteOrder.indexOf(label);
        sortKey = idx >= 0 ? idx : 9999;
      }
      seen.set(label, sortKey);
    }
  });
  const arr = Array.from(seen.keys());
  if (dim === 'year' || dim === 'mode') return arr.sort();
  return arr.sort((a, b) => {
    const ka = seen.get(a);
    const kb = seen.get(b);
    return ka !== kb ? ka - kb : String(a).localeCompare(String(b));
  });
}

function fmtNum(v, digits = 3) {
  if (v == null || isNaN(v)) return '—';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-2 && v !== 0)) return v.toExponential(2);
  return v.toFixed(digits);
}

/**
 * Build Plotly traces, layout metadata, summary note, and merged table
 * for any multi-dataset chart configuration.
 */
export function buildMultiDatasetPlotSpec(records, config = {}) {
  const {
    chartType = 'grouped_bar', // grouped_bar | line | box | scatter_strip | xy_scatter | heatmap
    selectedAnalytes = [],
    xyXAnalyte = '',
    xyYAnalyte = '',
    selectedSiteKeys = [],
    xAxis = 'site',
    seriesBy = 'run',
    errorBars = 'sd', // 'sd' | 'sem' | 'none'
    logY = false,
    showValues = false,
    heatmapLog = false,
    paletteColors = DEFAULT_PALETTE,
    customTitle = '',
    customXLabel = '',
    customYLabel = '',
    concMode = 'active',
  } = config;

  const siteFilterSet = selectedSiteKeys?.length ? new Set(selectedSiteKeys) : null;
  const targetAnalytes = chartType === 'xy_scatter'
    ? [xyXAnalyte, xyYAnalyte].filter(Boolean)
    : selectedAnalytes;
  const analyteSet = targetAnalytes.length ? new Set(targetAnalytes) : null;

  const filtered = (records || []).filter(r =>
    (!siteFilterSet || siteFilterSet.has(r.siteKey)) &&
    (!analyteSet || analyteSet.has(r.baseIsotope))
  );

  if (!filtered.length) {
    return {
      traces: [],
      layoutMeta: {
        title: customTitle || 'No matching data points',
        xTitle: customXLabel || DIM_LABELS[xAxis] || '',
        yTitle: customYLabel || '',
        logY: false,
        isHeatmap: false,
      },
      summaryNote: 'Select at least one dataset, element, and sample type with valid data.',
      table: { headers: [], rows: [] },
      rawExportRows: [],
      pointCount: 0,
      datasetCount: 0,
    };
  }

  const unit = filtered[0].unit || (concMode === 'raw_cps' ? 'cps' : 'ppb');
  const metricLabel = concMode === 'raw_cps'
    ? 'Intensity (cps)'
    : concMode === 'orig_prep'
      ? `Original Sample Conc. (${unit})`
      : `Concentration (${unit})`;
  const datasetCount = new Set(filtered.map(r => r.runId)).size;
  const palette = buildExtendedPalette(paletteColors);

  // ── 1. XY Element-vs-Element Correlation Across All Datasets ──
  if (chartType === 'xy_scatter' && xyXAnalyte && xyYAnalyte) {
    const pairMap = new Map();
    filtered.forEach(r => {
      const k = `${r.runId}::${r.sampleId}`;
      if (!pairMap.has(k)) {
        pairMap.set(k, {
          runName: r.runName,
          year: r.year,
          siteName: r.siteName,
          sampleLabel: r.sampleLabel,
          mode: r.mode,
          groupVal: getDimValue(r, seriesBy === 'analyte' ? 'run' : seriesBy),
          x: null,
          y: null,
          uX: unit,
          uY: unit,
        });
      }
      const p = pairMap.get(k);
      if (r.baseIsotope === xyXAnalyte) { p.x = r.value; p.uX = r.unit; }
      if (r.baseIsotope === xyYAnalyte) { p.y = r.value; p.uY = r.unit; }
    });

    const pts = Array.from(pairMap.values()).filter(p => p.x != null && p.y != null);
    const groups = Array.from(new Set(pts.map(p => p.groupVal)));
    const uX = pts[0]?.uX || unit;
    const uY = pts[0]?.uY || unit;

    const traces = groups.map((grp, idx) => {
      const gPts = pts.filter(p => p.groupVal === grp);
      const color = palette[idx % palette.length];
      return {
        x: gPts.map(p => p.x),
        y: gPts.map(p => p.y),
        text: gPts.map(p => `${p.sampleLabel} (${p.runName})`),
        type: 'scatter',
        mode: 'markers',
        name: grp,
        marker: { color, size: 9, line: { color: '#ffffff', width: 1.2 } },
        hovertemplate: `<b>%{text}</b><br>${xyXAnalyte}: %{x:.3f} ${uX}<br>${xyYAnalyte}: %{y:.3f} ${uY}<extra>${grp}</extra>`,
      };
    });

    let summaryNote = `Showing ${pts.length} paired samples across ${datasetCount} dataset(s).`;
    const fit = pts.length >= 2 ? fitCalibration(pts, 'linear', 'none') : null;
    if (fit) {
      const xs = pts.map(p => p.x);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      traces.push({
        x: [minX, maxX],
        y: [fit.predictY(minX), fit.predictY(maxX)],
        type: 'scatter',
        mode: 'lines',
        name: `Pooled Fit (R² = ${fit.r2.toFixed(4)})`,
        line: { color: '#475569', dash: 'dash', width: 2 },
        hoverinfo: 'skip',
      });
      summaryNote = `Pooled OLS across ${pts.length} samples (${datasetCount} datasets): ${fit.equationStr} · R² = ${fit.r2.toFixed(4)}`;
    }

    const headers = ['Dataset', 'Year', 'Sample', `${xyXAnalyte} (${uX})`, `${xyYAnalyte} (${uY})`];
    const rows = pts.map(p => [p.runName, p.year, p.sampleLabel, fmtNum(p.x), fmtNum(p.y)]);

    return {
      traces,
      layoutMeta: {
        title: customTitle || `${xyYAnalyte} vs. ${xyXAnalyte} Across ${datasetCount} Dataset(s)`,
        xTitle: customXLabel || `${xyXAnalyte} (${uX})`,
        yTitle: customYLabel || `${xyYAnalyte} (${uY})`,
        logY,
        isHeatmap: false,
      },
      summaryNote,
      table: { headers, rows },
      rawExportRows: [headers, ...rows],
      pointCount: pts.length,
      datasetCount,
    };
  }

  // ── 2. Build Series Buckets (NEVER pool/average different elements together!) ──
  const xCats = sortDimValues(filtered, xAxis, selectedAnalytes);
  const effectiveSeriesDim = seriesBy === xAxis ? (xAxis === 'run' ? 'site' : 'run') : seriesBy;
  const sCats = sortDimValues(filtered, effectiveSeriesDim, selectedAnalytes);
  const activeAnalytes = sortDimValues(filtered, 'analyte', selectedAnalytes);
  const needsElementSplit = activeAnalytes.length >= 2 && xAxis !== 'analyte' && effectiveSeriesDim !== 'analyte';

  const seriesBuckets = [];
  if (needsElementSplit) {
    activeAnalytes.forEach(iso => {
      sCats.forEach(sVal => {
        const recs = filtered.filter(
          r => r.baseIsotope === iso && getDimValue(r, effectiveSeriesDim) === sVal
        );
        if (!recs.length) return;
        const label = sCats.length === 1 ? iso : `${iso} · ${sVal}`;
        seriesBuckets.push({ label, records: recs });
      });
    });
  } else {
    sCats.forEach(sVal => {
      const recs = filtered.filter(r => getDimValue(r, effectiveSeriesDim) === sVal);
      if (recs.length) seriesBuckets.push({ label: sVal, records: recs });
    });
  }

  // ── 3. Category Heatmap (X-Axis × Series) ──
  if (chartType === 'heatmap') {
    const yLabels = seriesBuckets.map(b => b.label);
    const z = seriesBuckets.map(bucket =>
      xCats.map(xVal => {
        const vals = bucket.records
          .filter(r => getDimValue(r, xAxis) === xVal)
          .map(r => r.value);
        const st = computeGroupStats(vals);
        if (st.mean == null) return null;
        return heatmapLog ? (st.mean > 0 ? Math.log10(st.mean) : null) : st.mean;
      })
    );

    const traces = [{
      x: xCats,
      y: yLabels,
      z,
      type: 'heatmap',
      colorscale: 'Viridis',
      hoverongaps: false,
      colorbar: { title: heatmapLog ? `log₁₀(${unit})` : unit },
      hovertemplate: `<b>%{y}</b> · %{x}<br>Value: %{z:.3f}<extra></extra>`,
    }];

    const rowHeader = needsElementSplit
      ? `Element · ${DIM_LABELS[effectiveSeriesDim] || effectiveSeriesDim}`
      : (DIM_LABELS[effectiveSeriesDim] || effectiveSeriesDim);
    const headers = [rowHeader, ...xCats];
    const rows = yLabels.map((lbl, rIdx) => [
      lbl,
      ...xCats.map((_, cIdx) => fmtNum(z[rIdx][cIdx])),
    ]);

    return {
      traces,
      layoutMeta: {
        title: customTitle || `${activeAnalytes.join(', ')} Heatmap (${rowHeader} × ${DIM_LABELS[xAxis]})`,
        xTitle: customXLabel || DIM_LABELS[xAxis],
        yTitle: customYLabel || rowHeader,
        logY: false,
        isHeatmap: true,
      },
      summaryNote: `${filtered.length} measurements across ${datasetCount} dataset(s)${needsElementSplit ? ` (${activeAnalytes.length} elements kept separate)` : ''}${heatmapLog ? ' · log₁₀ scale' : ''}.`,
      table: { headers, rows },
      rawExportRows: [headers, ...rows],
      pointCount: filtered.length,
      datasetCount,
    };
  }

  // ── 4. Grouped Bar / Line / Box / Scatter Strip ──
  const traces = seriesBuckets.map((bucket, sIdx) => {
    const color = palette[sIdx % palette.length];
    const sVal = bucket.label;
    const sRecs = bucket.records;

    if (chartType === 'box') {
      return {
        x: sRecs.map(r => getDimValue(r, xAxis)),
        y: sRecs.map(r => r.value),
        text: sRecs.map(r => `${r.sampleLabel} · ${r.baseIsotope} (${r.runName})`),
        type: 'box',
        name: sVal,
        boxpoints: 'all',
        jitter: 0.35,
        pointpos: 0,
        marker: { color, size: 5.5, opacity: 0.85 },
        line: { color, width: 1.5 },
        hovertemplate: `<b>%{text}</b><br>%{y:.3f} ${unit}<extra>${sVal}</extra>`,
      };
    }

    if (chartType === 'scatter_strip') {
      return {
        x: sRecs.map(r => getDimValue(r, xAxis)),
        y: sRecs.map(r => r.value),
        text: sRecs.map(r => `${r.sampleLabel} · ${r.baseIsotope} (${r.runName})`),
        type: 'scatter',
        mode: 'markers',
        name: sVal,
        marker: { color, size: 8.5, opacity: 0.9, line: { color: '#ffffff', width: 1 } },
        hovertemplate: `<b>%{text}</b><br>%{y:.3f} ${unit}<extra>${sVal}</extra>`,
      };
    }

    // Aggregated Mean ± Error for grouped_bar & line
    const ys = [];
    const errs = [];
    const texts = [];
    const hoverCounts = [];

    xCats.forEach(xVal => {
      const vals = sRecs.filter(r => getDimValue(r, xAxis) === xVal).map(r => r.value);
      const st = computeGroupStats(vals);
      ys.push(st.mean);
      const errVal = errorBars === 'sd' ? (st.sd || 0)
        : errorBars === 'sem' ? (st.n > 1 && st.sd != null ? st.sd / Math.sqrt(st.n) : 0)
        : errorBars === 'ci95' ? (st.ci95 || 0)
        : 0;
      errs.push(errVal);
      texts.push(st.mean != null ? fmtNum(st.mean, 2) : '');
      hoverCounts.push(st.n);
    });

    const hasErr = errorBars !== 'none' && errs.some(e => e > 0);
    const isLine = chartType === 'line';

    return {
      x: xCats,
      y: ys,
      customdata: hoverCounts,
      error_y: hasErr ? { type: 'data', array: errs, visible: true, thickness: 1.4, width: 4 } : undefined,
      type: isLine ? 'scatter' : 'bar',
      mode: isLine ? (showValues ? 'lines+markers+text' : 'lines+markers') : undefined,
      text: showValues ? texts : undefined,
      textposition: isLine ? 'top center' : 'outside',
      name: sVal,
      line: isLine ? { color, width: 2.3 } : undefined,
      marker: { color, size: isLine ? 8 : undefined, line: isLine ? { color: '#fff', width: 1.2 } : undefined },
      hovertemplate: `<b>%{x} · ${sVal}</b><br>Value: %{y:.3f} ${unit} (n=%{customdata})<extra></extra>`,
    };
  });

  // Build merged summary table (rows = X categories, cols = Series — never mixing elements)
  const headers = [DIM_LABELS[xAxis] || xAxis, ...seriesBuckets.map(b => `${b.label} (${unit})`)];
  const rows = xCats.map(xVal => [
    xVal,
    ...seriesBuckets.map(bucket => {
      const vals = bucket.records
        .filter(r => getDimValue(r, xAxis) === xVal)
        .map(r => r.value);
      const st = computeGroupStats(vals);
      if (st.mean == null) return '—';
      return st.n > 1 && st.sd != null
        ? `${fmtNum(st.mean, 2)} ± ${fmtNum(st.sd, 2)} (n=${st.n})`
        : fmtNum(st.mean, 3);
    }),
  ]);

  const analyteSummary = activeAnalytes.length <= 3
    ? activeAnalytes.join(', ')
    : `${activeAnalytes.slice(0, 3).join(', ')} +${activeAnalytes.length - 3} more`;

  const summaryNote = needsElementSplit
    ? `Plotted ${activeAnalytes.length} elements × ${sCats.length} ${DIM_LABELS[effectiveSeriesDim].toLowerCase()} series (${seriesBuckets.length} separate bars/traces across ${datasetCount} dataset(s) — elements are plotted individually, never averaged together).`
    : `Merged ${filtered.length} data points across ${datasetCount} dataset(s), ${seriesBuckets.length} series, and ${xCats.length} ${DIM_LABELS[xAxis].toLowerCase()} groups.`;

  return {
    traces,
    layoutMeta: {
      title: customTitle || `${analyteSummary} Across ${datasetCount} Dataset(s)`,
      xTitle: customXLabel || DIM_LABELS[xAxis],
      yTitle: customYLabel || metricLabel,
      barmode: chartType === 'grouped_bar' ? 'group' : undefined,
      boxmode: chartType === 'box' ? 'group' : undefined,
      logY,
      isHeatmap: false,
    },
    summaryNote,
    table: { headers, rows },
    rawExportRows: [headers, ...rows],
    pointCount: filtered.length,
    datasetCount,
  };
}
