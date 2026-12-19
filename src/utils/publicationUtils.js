/**
 * Qtegra Studio — Publication & Poster Analytics, Formatting, and Export Utilities
 */
import * as XLSX from 'xlsx';

// ─── Presets & Palettes ──────────────────────────────────────────────────────

export const FIGURE_SIZE_PRESETS = {
  journal_1col: { label: 'Journal 1-Col (3.5" × 2.6")', widthIn: 3.5, heightIn: 2.6 },
  journal_2col: { label: 'Journal 2-Col (7.0" × 4.0")', widthIn: 7.0, heightIn: 4.0 },
  poster_panel: { label: 'Poster Panel (10" × 6")', widthIn: 10.0, heightIn: 6.0 },
  square:       { label: 'Square (4.5" × 4.5")', widthIn: 4.5, heightIn: 4.5 },
};

export const JOURNAL_STYLE_PRESETS = {
  acs: {
    label: 'ACS / Analytical Chemistry',
    fontFamily: 'Arial, Helvetica, sans-serif',
    baseFontSize: 11,
    axisColor: '#000000',
    textColor: '#000000',
    gridColor: '#e5e7eb',
    mirrorBox: true,
    ticks: 'inside',
    defaultGrid: false,
  },
  nature: {
    label: 'Nature / Science',
    fontFamily: 'Helvetica, Arial, sans-serif',
    baseFontSize: 11,
    axisColor: '#111827',
    textColor: '#111827',
    gridColor: '#e2e8f0',
    mirrorBox: false,
    ticks: 'outside',
    defaultGrid: false,
  },
  poster_wsu: {
    label: 'WSU Poster High-Contrast',
    fontFamily: 'Inter, Arial, sans-serif',
    baseFontSize: 15,
    axisColor: '#0f172a',
    textColor: '#0f172a',
    gridColor: '#cbd5e1',
    mirrorBox: false,
    ticks: 'outside',
    defaultGrid: true,
  },
  modern: {
    label: 'Modern Presentation',
    fontFamily: 'Inter, system-ui, sans-serif',
    baseFontSize: 12,
    axisColor: '#334155',
    textColor: '#0f172a',
    gridColor: '#e2e8f0',
    mirrorBox: false,
    ticks: 'outside',
    defaultGrid: true,
  },
};

export const COLOR_PALETTES = {
  okabe_ito: {
    label: 'Okabe–Ito (Colorblind-Safe)',
    colors: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#000000'],
  },
  viridis: {
    label: 'Viridis',
    colors: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725', '#2c728e', '#7ad151', '#472d7b'],
  },
  wsu_purple: {
    label: 'WSU Purple & Slate',
    colors: ['#492365', '#0066b3', '#0f766e', '#d97706', '#9333ea', '#0284c7', '#475569', '#dc2626'],
  },
  grayscale: {
    label: 'Print Grayscale',
    colors: ['#111827', '#4b5563', '#9ca3af', '#374151', '#6b7280', '#d1d5db', '#1f2937', '#e5e7eb'],
  },
};

// Two-tailed 95% Student-t critical values for df = 1..30
const T_CRIT_95 = [
  0,
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086,
  2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
];

function getTCrit95(df) {
  if (df <= 0) return 1.96;
  if (df <= 30) return T_CRIT_95[df];
  return 1.96;
}

// ─── Unit & Dry-Weight Digestion Conversion ──────────────────────────────────

export function formatUnitLabel(targetUnit) {
  switch (targetUnit) {
    case 'ppt':   return 'ppt (ng/L)';
    case 'ppb':   return 'ppb (µg/L)';
    case 'ppm':   return 'ppm (mg/L)';
    case 'ug_g':  return 'µg/g (dry wt.)';
    case 'mg_kg': return 'mg/kg (dry wt.)';
    default:      return targetUnit || 'ppb';
  }
}

export function formatUnitShort(targetUnit) {
  switch (targetUnit) {
    case 'ppt':   return 'ppt';
    case 'ppb':   return 'ppb';
    case 'ppm':   return 'ppm';
    case 'ug_g':  return 'µg/g';
    case 'mg_kg': return 'mg/kg';
    default:      return targetUnit || 'ppb';
  }
}

/**
 * Convert a concentration value from srcUnit (ppt/ppb/ppm) to targetUnit
 * (ppt, ppb, ppm, ug_g, or mg_kg using sampleMassG and finalVolMl).
 */
export function convertConcentration(value, srcUnit = 'ppb', targetUnit = 'ppb', digestionCfg = {}) {
  if (value === null || value === undefined || isNaN(value)) return null;
  const src = String(srcUnit || 'ppb').toLowerCase();

  // Normalize to ppb (µg/L)
  let ppb = value;
  if (src === 'ppt' || src === 'ng/l') ppb = value / 1000;
  else if (src === 'ppm' || src === 'mg/l') ppb = value * 1000;

  if (targetUnit === 'ppt') return ppb * 1000;
  if (targetUnit === 'ppb') return ppb;
  if (targetUnit === 'ppm') return ppb / 1000;

  if (targetUnit === 'ug_g' || targetUnit === 'mg_kg') {
    const massG = parseFloat(digestionCfg?.sampleMassG) || 0.5;
    const volMl = parseFloat(digestionCfg?.finalVolMl) || 50;
    if (massG <= 0 || volMl <= 0) return null;
    // µg/g = mg/kg = (ppb [µg/L] * (volMl / 1000) [L]) / massG [g]
    return (ppb * (volMl / 1000)) / massG;
  }

  return ppb;
}

// ─── Sample Grouping & Descriptive Statistics ────────────────────────────────

/**
 * Infer a clean replicate group name from a sample label.
 * Examples:
 *   "SiteA_1" -> "SiteA"
 *   "Well 14A" -> "Well 14"
 *   "Well 14B (1:10)" -> "Well 14"
 *   "Ogden River Rep 2" -> "Ogden River"
 */
export function inferSampleGroup(label) {
  if (!label) return 'Ungrouped';
  let s = String(label).trim();
  // Remove dilution annotations like "(1:10)" or "(10x)"
  s = s.replace(/\s*\(\s*(?:1:\d+|\d+x)\s*\)\s*$/i, '').trim();
  // Remove explicit replicate markers: "_1", "-2", " #3", " Rep 1", " rep2" (but preserve room numbers like "Rm 215")
  s = s.replace(/(?:[_\-]\d+|\s+rep\.?\s*\d+|\s+#\d+)$/i, '').trim();
  // Remove single trailing replicate letter after a digit (e.g. "Well 14A" -> "Well 14")
  s = s.replace(/(\d)[A-Ca-c]$/, '$1').trim();
  return s || String(label).trim();
}

export function computeGroupStats(values) {
  const valid = (values || [])
    .filter(v => v !== null && v !== undefined && !isNaN(v) && isFinite(v))
    .sort((a, b) => a - b);
  const n = valid.length;
  if (n === 0) {
    return { n: 0, mean: null, sd: null, sem: null, ci95: null, median: null, q1: null, q3: null, iqr: null, min: null, max: null };
  }

  const mean = valid.reduce((a, b) => a + b, 0) / n;
  const sd = n >= 2
    ? Math.sqrt(valid.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1))
    : 0;
  const sem = n >= 2 ? sd / Math.sqrt(n) : 0;
  const ci95 = n >= 2 ? getTCrit95(n - 1) * sem : 0;

  const quantile = (arr, q) => {
    const pos = (arr.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (arr[base + 1] !== undefined) {
      return arr[base] + rest * (arr[base + 1] - arr[base]);
    }
    return arr[base];
  };

  const median = quantile(valid, 0.5);
  const q1 = quantile(valid, 0.25);
  const q3 = quantile(valid, 0.75);

  return {
    n,
    mean,
    sd,
    sem,
    ci95,
    median,
    q1,
    q3,
    iqr: q3 - q1,
    min: valid[0],
    max: valid[n - 1],
  };
}

export function formatSigFigs(val, sigFigs = 3) {
  if (val === null || val === undefined || isNaN(val)) return '—';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e5 || abs < 1e-3) return val.toExponential(Math.max(1, sigFigs - 1));
  const num = Number(val.toPrecision(sigFigs));
  if (abs >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return String(num);
}

export function formatPublicationCell(stats, aggMode = 'mean_sd', sigFigs = 3, lodConverted = null, lodFormat = '<LoD') {
  if (!stats || stats.n === 0 || stats.mean === null) return '—';

  if (lodConverted !== null && !isNaN(lodConverted) && stats.mean < lodConverted) {
    if (lodFormat === 'value') return `<${formatSigFigs(lodConverted, 2)}`;
    return lodFormat; // '<LoD' or 'ND'
  }

  if (aggMode === 'single' || stats.n === 1) {
    return formatSigFigs(stats.mean, sigFigs);
  }
  if (aggMode === 'mean_ci') {
    return `${formatSigFigs(stats.mean, sigFigs)} ± ${formatSigFigs(stats.ci95, Math.max(2, sigFigs - 1))}`;
  }
  if (aggMode === 'median_iqr') {
    return `${formatSigFigs(stats.median, sigFigs)} (${formatSigFigs(stats.q1, Math.max(2, sigFigs - 1))}–${formatSigFigs(stats.q3, Math.max(2, sigFigs - 1))})`;
  }
  // default: mean_sd
  return `${formatSigFigs(stats.mean, sigFigs)} ± ${formatSigFigs(stats.sd, Math.max(2, sigFigs - 1))}`;
}

// ─── Publication Table Exporters (HTML for Word/PPT, LaTeX, CSV, Excel) ──────

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildRichHTMLTable(title, headers, rows, footnote = '') {
  const thCells = headers
    .map((h, i) => `<th style="padding:6px 10px;text-align:${i === 0 ? 'left' : 'right'};font-weight:700;border-top:2px solid #000000;border-bottom:1px solid #000000;">${escapeHtml(h)}</th>`)
    .join('');

  const bodyRows = rows
    .map((r, rIdx) => {
      const isLast = rIdx === rows.length - 1;
      const borderBottom = isLast ? 'border-bottom:2px solid #000000;' : '';
      const tds = r
        .map((c, cIdx) => `<td style="padding:5px 10px;text-align:${cIdx === 0 ? 'left' : 'right'};${borderBottom}">${escapeHtml(c)}</td>`)
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  return `
<div style="font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#000000;">
  ${title ? `<p style="font-weight:700;margin:0 0 6px 0;">${escapeHtml(title)}</p>` : ''}
  <table style="border-collapse:collapse;width:100%;font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#000000;">
    <thead><tr>${thCells}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
  ${footnote ? `<p style="font-size:8.5pt;color:#333333;margin:6px 0 0 0;">${escapeHtml(footnote)}</p>` : ''}
</div>`.trim();
}

export function buildTSVTable(headers, rows) {
  return [headers.join('\t'), ...rows.map(r => r.join('\t'))].join('\n');
}

export async function copyTableToClipboard(title, headers, rows, footnote = '') {
  const html = buildRichHTMLTable(title, headers, rows, footnote);
  const tsv = buildTSVTable(headers, rows);

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([tsv], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
  } catch {
    // Fallback below
  }
  return copyPlainText(tsv);
}

export async function copyPlainText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  return ok;
}

function escapeLatex(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
    .replace(/#/g, '\\#')
    .replace(/±/g, '$\\pm$')
    .replace(/µ/g, '$\\mu$')
    .replace(/σ/g, '$\\sigma$')
    .replace(/</g, '$<$')
    .replace(/>/g, '$>$');
}

export function buildLaTeXTable(title, headers, rows, footnote = '') {
  const colSpec = 'l' + 'r'.repeat(Math.max(0, headers.length - 1));
  const headLine = headers.map(h => `\\textbf{${escapeLatex(h)}}`).join(' & ') + ' \\\\';
  const bodyLines = rows.map(r => r.map(escapeLatex).join(' & ') + ' \\\\').join('\n');

  return [
    '\\begin{table}[htbp]',
    '  \\centering',
    `  \\caption{${escapeLatex(title || 'ICP-MS Elemental Concentrations')}}`,
    `  \\begin{tabular}{${colSpec}}`,
    '    \\toprule',
    `    ${headLine}`,
    '    \\midrule',
    bodyLines.split('\n').map(l => `    ${l}`).join('\n'),
    '    \\bottomrule',
    '  \\end{tabular}',
    footnote ? `  \\\\[4pt]\\footnotesize{${escapeLatex(footnote)}}` : '',
    '\\end{table}',
  ].filter(Boolean).join('\n');
}

export function downloadCSVTable(headers, rows, filename = 'QtegraStudio_Table.csv') {
  const csvEscape = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(csvEscape).join(','), ...rows.map(r => r.map(csvEscape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPublicationExcel(title, headers, rows, footnote = '', filename = 'QtegraStudio_PublicationTable.xlsx') {
  const wb = XLSX.utils.book_new();
  const aoa = [];
  if (title) aoa.push([title]);
  aoa.push(headers);
  rows.forEach(r => aoa.push(r));
  if (footnote) {
    aoa.push([]);
    aoa.push([footnote]);
  }
  const sh = XLSX.utils.aoa_to_sheet(aoa);
  sh['!cols'] = headers.map((_, i) => ({ wch: i === 0 ? 28 : 16 }));
  XLSX.utils.book_append_sheet(wb, sh, 'Publication Table');
  XLSX.writeFile(wb, filename);
}

// ─── Methods Paragraph Auto-Generator ────────────────────────────────────────

export function generateMethodsParagraph(evRun, digestionCfg = {}, targetUnit = 'ppb') {
  if (!evRun) return '';
  const s = evRun.settings || {};
  const qc = evRun.qcSummary || {};
  const limits = s.qcLimits || { stdRecoveryPct: 10, maxRSDPct: 5, isMinPct: 80, isMaxPct: 120, minR2: 0.995 };

  const modesDesc = (evRun.modes || ['STD'])
    .map(m => (m === 'KED' ? 'kinetic energy discrimination (KED, He collision gas)' : m === 'CCT' ? 'collision cell technology (CCT)' : 'standard (STD)'))
    .join(' and ');

  const nonIS = evRun.analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS);
  const analyteList = nonIS.length <= 15
    ? nonIS.join(', ')
    : `${nonIS.slice(0, 12).join(', ')}, and ${nonIS.length - 12} additional isotopes (${nonIS.length} total)`;

  const calDesc = evRun.calibrationMethod === 'StdAdd'
    ? 'standard addition'
    : `external calibration (${evRun.standards.length} calibration standards)`;

  const fitLabel = s.fitOrder === 'quadratic'
    ? 'quadratic regression'
    : s.fitOrder === 'linear_zero'
      ? 'linear regression forced through the origin'
      : 'linear regression';
  const weightLabel = s.weighting === '1/x'
    ? ' with 1/x weighting'
    : s.weighting === '1/x2'
      ? ' with 1/x² weighting'
      : ' (unweighted)';

  const r2Vals = nonIS
    .map(iso => evRun.calibrations?.[iso]?.fit?.r2)
    .filter(v => v != null && !isNaN(v));
  const r2Text = r2Vals.length
    ? ` Calibration linearity yielded R² values ranging from ${Math.min(...r2Vals).toFixed(4)} to ${Math.max(...r2Vals).toFixed(4)} (mean R² = ${(r2Vals.reduce((a, b) => a + b, 0) / r2Vals.length).toFixed(4)}).`
    : '';

  const isText = evRun.internalStandards?.length
    ? ` ${evRun.internalStandards.join(' and ')} ${evRun.internalStandards.length > 1 ? 'were' : 'was'} monitored as internal standard${evRun.internalStandards.length > 1 ? 's' : ''} (${s.useISCorrection ? 'applied for online signal drift normalization' : 'monitored without mathematical correction'}) with an acceptance window of ${limits.isMinPct}–${limits.isMaxPct}%.`
    : '';

  const blankText = s.blankSubtraction === 'mean_blank'
    ? ' Mean method blank intensities were subtracted prior to calibration.'
    : '';

  const lodText = evRun.blanks?.length
    ? ` Limits of detection (LoD) and quantification (LoQ) were determined from ${evRun.blanks.length} method blank${evRun.blanks.length > 1 ? 's' : ''} using the 3σ and 10σ criteria, respectively.`
    : '';

  const solidPrepped = (evRun.unknowns || []).filter(u => u.prep?.isSolidConfigured);
  const dryWeightText = targetUnit === 'orig_prep' && solidPrepped.length > 0
    ? ` Measured ICP-MS solution concentrations were back-calculated to original solid sample concentrations (${solidPrepped[0].analytes?.[nonIS[0]]?.origSampleUnit || 'µg/g'}) using each sample's weighed mass, acid digest volume, and any secondary dilution factor.`
    : (targetUnit === 'ug_g' || targetUnit === 'mg_kg')
      ? ` Solution concentrations were converted to dry-weight basis (${formatUnitShort(targetUnit)}) using a sample mass of ${digestionCfg.sampleMassG ?? 0.5} g and final digest volume of ${digestionCfg.finalVolMl ?? 50} mL.`
      : '';

  return (
    `Elemental concentrations (${analyteList}) were determined by inductively coupled plasma mass spectrometry (ICP-MS; Thermo Scientific iCAP RQ) operating in ${modesDesc} mode. ` +
    `Quantification was performed via ${calDesc} using ${fitLabel}${weightLabel}.${blankText}${r2Text}${isText}${lodText} ` +
    `Quality control criteria required standard recoveries within ±${limits.stdRecoveryPct}% of nominal values, calibration R² ≥ ${limits.minR2}, and replicate precision ≤ ${limits.maxRSDPct}% RSD (overall QC pass rate: ${qc.stdPassCount ?? 0}/${qc.stdTotal ?? 0} standards).${dryWeightText} ` +
    `Data processing, calibration evaluation, and figure generation were conducted in Qtegra Studio.`
  );
}


/**
 * Synthesize a manuscript/poster-ready Methods paragraph spanning multiple analytical runs.
 */
export function generateMultiRunMethodsParagraph(runs, studyMeta = null, digestionCfg = {}, targetUnit = 'ppb') {
  const validRuns = (runs || []).filter(Boolean);
  if (validRuns.length === 0) return '';
  if (validRuns.length === 1) return generateMethodsParagraph(validRuns[0], digestionCfg, targetUnit);

  const modesSet = new Set();
  const baseIsos = new Set();
  const isSet = new Set();
  const yearsSet = new Set();
  const r2Vals = [];
  let totalStds = 0;
  let stdPassTotal = 0;
  let stdCheckTotal = 0;
  let totalBlanks = 0;
  let totalUnknowns = 0;
  let solidPreppedCount = 0;
  let solidUnit = 'µg/g';

  validRuns.forEach(r => {
    (r.modes || ['STD']).forEach(m => modesSet.add(m));
    const yr = studyMeta?.runYears?.[r.id];
    if (yr && /^\d{4}$/.test(String(yr))) yearsSet.add(String(yr));
    totalStds += r.standards?.length || 0;
    totalBlanks += r.blanks?.length || 0;
    totalUnknowns += r.unknowns?.length || 0;
    stdPassTotal += r.qcSummary?.stdPassCount || 0;
    stdCheckTotal += r.qcSummary?.stdTotal || 0;
    (r.internalStandards || []).forEach(isIso => isSet.add(r.analyteMeta?.[isIso]?.baseKey || isIso));

    (r.analytes || []).forEach(iso => {
      const cal = r.calibrations?.[iso];
      if (cal?.isIS) return;
      baseIsos.add(r.analyteMeta?.[iso]?.baseKey || iso);
      if (cal?.fit?.r2 != null && !isNaN(cal.fit.r2)) r2Vals.push(cal.fit.r2);
    });

    (r.unknowns || []).forEach(u => {
      if (u.prep?.isSolidConfigured) {
        solidPreppedCount++;
        const firstIso = (r.analytes || []).find(a => !r.calibrations?.[a]?.isIS);
        if (firstIso && u.analytes?.[firstIso]?.origSampleUnit) {
          solidUnit = u.analytes[firstIso].origSampleUnit;
        }
      }
    });
  });

  const modesDesc = Array.from(modesSet)
    .map(m => (m === 'KED' ? 'kinetic energy discrimination (KED, He collision gas)' : m === 'CCT' ? 'collision cell technology (CCT)' : 'standard (STD)'))
    .join(' and ');

  const isoArr = Array.from(baseIsos);
  const analyteList = isoArr.length <= 15
    ? isoArr.join(', ')
    : `${isoArr.slice(0, 12).join(', ')}, and ${isoArr.length - 12} additional isotopes (${isoArr.length} total)`;

  const sortedYears = Array.from(yearsSet).sort();
  const yearSpanText = sortedYears.length >= 2
    ? ` spanning ${sortedYears[0]}–${sortedYears[sortedYears.length - 1]}`
    : '';

  const s0 = validRuns[0].settings || {};
  const limits = s0.qcLimits || { stdRecoveryPct: 10, maxRSDPct: 5, isMinPct: 80, isMaxPct: 120, minR2: 0.995 };
  const fitLabel = s0.fitOrder === 'quadratic'
    ? 'quadratic regression'
    : s0.fitOrder === 'linear_zero'
      ? 'linear regression forced through the origin'
      : 'linear regression';
  const weightLabel = s0.weighting === '1/x'
    ? ' with 1/x weighting'
    : s0.weighting === '1/x2'
      ? ' with 1/x² weighting'
      : ' (unweighted)';

  const r2Text = r2Vals.length
    ? ` Across all runs, calibration linearity yielded R² values from ${Math.min(...r2Vals).toFixed(4)} to ${Math.max(...r2Vals).toFixed(4)} (mean R² = ${(r2Vals.reduce((a, b) => a + b, 0) / r2Vals.length).toFixed(4)}).`
    : '';

  const isArr = Array.from(isSet);
  const isText = isArr.length
    ? ` Internal standards (${isArr.join(', ')}) were monitored across every analytical sequence with an acceptance window of ${limits.isMinPct}–${limits.isMaxPct}%.`
    : '';

  const lodText = totalBlanks > 0
    ? ` Method detection limits (LoD, 3σ) and quantification limits (LoQ, 10σ) were evaluated from ${totalBlanks} total method blanks across the ${validRuns.length} runs.`
    : '';

  const dryWeightText = targetUnit === 'orig_prep' && solidPreppedCount > 0
    ? ` Measured ICP-MS solution concentrations were back-calculated to original solid sample concentrations (${solidUnit}) using each sample's recorded mass, digest volume, and dilution factor.`
    : (targetUnit === 'ug_g' || targetUnit === 'mg_kg')
      ? ` Solution concentrations were converted to dry-weight basis (${formatUnitShort(targetUnit)}) using a sample mass of ${digestionCfg.sampleMassG ?? 0.5} g and final digest volume of ${digestionCfg.finalVolMl ?? 50} mL.`
      : '';

  return (
    `Elemental concentrations (${analyteList}) were measured across ${validRuns.length} analytical runs${yearSpanText} (${totalUnknowns} total unknown samples) by inductively coupled plasma mass spectrometry (ICP-MS; Thermo Scientific iCAP RQ) operating in ${modesDesc} mode. ` +
    `Each analytical sequence was calibrated externally (${Math.round(totalStds / validRuns.length)} standards per run on average) using ${fitLabel}${weightLabel}.${r2Text}${isText}${lodText} ` +
    `Quality control criteria required standard recoveries within ±${limits.stdRecoveryPct}% of nominal values, calibration R² ≥ ${limits.minR2}, and replicate precision ≤ ${limits.maxRSDPct}% RSD (pooled standard QC pass rate: ${stdPassTotal}/${stdCheckTotal}).${dryWeightText} ` +
    `Cross-run harmonization, statistical aggregation, and publication figure generation were performed in Qtegra Studio.`
  );
}
