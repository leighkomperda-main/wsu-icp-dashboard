/**
 * Unified Qtegra ICP-MS Data Parser
 * Supports: .xml (SpreadsheetML), .xlsx, .xls (legacy flat & multi-row), .csv (semicolon/comma)
 */

import * as XLSX from 'xlsx';

// ─── Constants ───────────────────────────────────────────────────────────────

const DATA_CATEGORIES = new Set([
  'Raw.Average',
  'Raw.Intensity',
  'ExtCal.Average',
  'StdAdd.Concentration',
  'StdAdd.ZeroStdConcentration',
]);

const DEFAULT_IS_REGEX = /^(45Sc|72Ge|89Y|103Rh|115In|159Tb|165Ho|175Lu|185Re|193Ir|209Bi)\b/i;

// ─── Main Entry Points ───────────────────────────────────────────────────────

/**
 * Parse a browser File object into the unified Run model.
 * @param {File} file
 * @returns {Promise<Object>}
 */
export async function parseFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv')) {
    const text = await file.text();
    return parseBuffer(text, file.name);
  }
  const arrayBuffer = await file.arrayBuffer();
  return parseBuffer(arrayBuffer, file.name);
}

/**
 * Parse an ArrayBuffer, Buffer/Uint8Array, or CSV string into the unified Run model.
 * Shared between browser uploads and Node tests.
 * @param {ArrayBuffer|Uint8Array|string} input
 * @param {string} filename
 * @returns {Object}
 */
export function parseBuffer(input, filename) {
  const name = filename.toLowerCase();
  let workbook;

  if (name.endsWith('.csv') || typeof input === 'string') {
    const text = stripBom(typeof input === 'string' ? input : new TextDecoder().decode(input));
    workbook = parseCsvToWorkbook(text);
  } else {
    workbook = XLSX.read(input, {
      type: input instanceof ArrayBuffer ? 'array' : 'buffer',
      cellDates: false,
      raw: false,
      cellText: true,
    });
  }

  // Qtegra XML/XLSX exports to sheet named "Test"; XLS/CSV may use Sheet1 or tmpexport
  const sheetName = workbook.SheetNames.find(n => n === 'Test') || workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = sheetToRows(sheet);

  if (isXLSFlatFormat(rows)) {
    return parseXLSFormat(rows, filename);
  }
  return buildRunFromRows(rows, filename);
}

// ─── CSV & Sheet Utilities ───────────────────────────────────────────────────

function stripBom(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/^\uFEFF/, '');
}

function cleanCell(val) {
  if (val === null || val === undefined) return '';
  return stripBom(String(val)).trim();
}

function parseCsvToWorkbook(text) {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semiCount >= commaCount && semiCount > 0 ? ';' : ',';
  return XLSX.read(text, { type: 'string', FS: delimiter });
}

function sheetToRows(sheet) {
  if (!sheet || !sheet['!ref']) return [];
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const rows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cellAddr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[cellAddr];
      row.push(cell && cell.v !== undefined ? stripBom(String(cell.v)) : '');
    }
    rows.push(row);
  }
  return rows;
}

// ─── Analyte Metadata & Nominal Inference ────────────────────────────────────

/**
 * Parse an analyte key like "23Na (KED)", "28Si.16O (STD)", "63Cu" into structured metadata.
 */
export function parseAnalyteMeta(key, unit = 'ppb') {
  const trimmed = cleanCell(key);
  const modeMatch = trimmed.match(/\((KED|STD|CCT|DRC|He|O2|NH3)\)\s*$/i);
  const modeRaw = modeMatch ? modeMatch[1].toUpperCase() : 'STD';
  const mode = modeRaw === 'KED' ? 'KED' : modeRaw === 'CCT' ? 'CCT' : 'STD';
  const rawIsotope = modeMatch ? trimmed.slice(0, modeMatch.index).trim() : trimmed;

  const massElem = rawIsotope.match(/^(\d+)\s*([A-Za-z]+)/);
  const mass = massElem ? parseInt(massElem[1], 10) : null;
  const element = massElem ? massElem[2] : rawIsotope;
  const baseKey = mass && element ? `${mass}${element}` : rawIsotope;
  const isDefaultIS = DEFAULT_IS_REGEX.test(rawIsotope) || unit === '%';

  return {
    key: trimmed,
    rawIsotope,
    baseKey,
    mass,
    element,
    mode,
    unit: unit || 'ppb',
    isDefaultIS,
  };
}

/**
 * Infer nominal standard concentration from a standard label, normalized to targetUnit (default ppb).
 * Handles labels like:
 *   "Standard 5 100 ppt" → 0.1 (in ppb)
 *   "Standard 4 1 ppb"   → 1
 *   "STD 4 10 ppm/1ppb"  → 10000 for major elements (Na,Mg,K,Ca,Si,S,P) or 1 for trace
 *   "Standard #2 10ppm Major" → 10000 (in ppb) or 10 (in ppm)
 */
export function inferNominalFromLabel(label, targetUnit = 'ppb', element = '') {
  if (!label) return null;
  const s = String(label);
  const unitNorm = (targetUnit || 'ppb').toLowerCase();

  const convertToTarget = (val, srcUnit) => {
    const u = srcUnit.toLowerCase();
    // Convert to ppb first
    let ppb = val;
    if (u === 'ppt' || u === 'ng/l') ppb = val / 1000;
    else if (u === 'ppb' || u === 'ug/l' || u === 'µg/l') ppb = val;
    else if (u === 'ppm' || u === 'mg/l') ppb = val * 1000;

    if (unitNorm === 'ppm' || unitNorm === 'mg/l') return ppb / 1000;
    if (unitNorm === 'ppt' || unitNorm === 'ng/l') return ppb * 1000;
    return ppb;
  };

  // Dual-tier standard label e.g. "STD 5 100 ppb major/100ppt" or "STD 4 10 ppm/1ppb"
  const dualMatch = s.match(/(\d+(?:\.\d+)?)\s*(ppt|ppb|ppm)(?:\s*major)?\s*\/\s*(\d+(?:\.\d+)?)\s*(ppt|ppb|ppm)/i);
  if (dualMatch) {
    const majorElems = new Set(['Na', 'Mg', 'K', 'Ca', 'Si', 'S', 'P', 'Fe', 'Al']);
    if (element && majorElems.has(element)) {
      return convertToTarget(parseFloat(dualMatch[1]), dualMatch[2]);
    }
    return convertToTarget(parseFloat(dualMatch[3]), dualMatch[4]);
  }

  // Single concentration token e.g. "100 ppt", "1 ppb", "10ppm", "50 ppb"
  const singleMatch = s.match(/(\d+(?:\.\d+)?)\s*(ppt|ppb|ppm|ng\/l|ug\/l|µg\/l|mg\/l)\b/i);
  if (singleMatch) {
    return convertToTarget(parseFloat(singleMatch[1]), singleMatch[2]);
  }

  return null;
}

// ─── Statistics Helpers ──────────────────────────────────────────────────────

function computeReplicateStats(vals) {
  const valid = vals.filter(v => v !== null && v !== undefined && !isNaN(v));
  if (!valid.length) return { avg: null, sd: null, rsd: null };
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  if (valid.length < 2) return { avg, sd: null, rsd: null };
  const variance = valid.reduce((a, b) => a + (b - avg) ** 2, 0) / (valid.length - 1);
  const sd = Math.sqrt(variance);
  const rsd = avg !== 0 ? (sd / Math.abs(avg)) * 100 : null;
  return { avg, sd, rsd };
}

// ─── XLS Flat-Format Detection & Parser ──────────────────────────────────────

function isXLSFlatFormat(rows) {
  if (!rows.length) return false;
  const r0 = rows[0];
  if (cleanCell(r0[0]) !== 'No') return false;
  return r0.some(h => /\[(ppb|ppm|ppt|cps|%)\]/i.test(cleanCell(h)));
}

/**
 * Parse XLS cell value, preserving optional parenthetical nominal:
 *   "-6.325 (0.100)" → { value: -6.325, nominal: 0.100 }
 *   "-57.080"        → { value: -57.080, nominal: null }
 */
function parseXLSValue(raw) {
  const s = cleanCell(raw);
  if (!s || /^n\/a$/i.test(s)) return { value: null, nominal: null };

  let nominal = null;
  const parenMatch = s.match(/\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const nomNum = parseFloat(parenMatch[1].replace(/,/g, ''));
    if (!isNaN(nomNum)) nominal = nomNum;
  }

  const stripped = s.replace(/\s*\([^)]*\)\s*$/, '').replace(/,/g, '').trim();
  const n = parseFloat(stripped);
  return { value: isNaN(n) ? null : n, nominal };
}

function parseXLSFormat(rows, filename) {
  const header = rows[0];

  const analyteColMap = [];
  for (let c = 4; c < header.length; c++) {
    const h = cleanCell(header[c]);
    const m = h.match(/^([^\[\(]+?)\s*(?:\(([^)]+)\))?\s*\[([^\]]+)\]$/);
    if (!m) continue;
    const rawIso = m[1].trim();
    const modeRaw = (m[2] || '').trim().toUpperCase();
    const mode = modeRaw === 'KED' ? 'KED' : modeRaw === 'CCT' ? 'CCT' : 'STD';
    const unit = m[3].trim();
    const analyteKey = modeRaw ? `${rawIso} (${modeRaw})` : rawIso;
    analyteColMap.push({ colIdx: c, isotope: analyteKey, mode, unit, rawIsotope: rawIso });
  }

  const isHeaderRow = (r) => cleanCell(r[0]) === 'No';
  const isEmpty = (r) => r.every(c => cleanCell(c) === '');
  const isRepRow = (r) => /^\d+$/.test(cleanCell(r[3])) && cleanCell(r[2]) === '';

  const samples = [];
  let currentBlock = null; // { no, timestamp, typeStr, label, avgRow, reps: [], summary: { mean, rsd, sd } }

  const rowHasAnalyteData = (r) =>
    analyteColMap.some(({ colIdx }) => cleanCell(r[colIdx]) !== '');

  const flushBlock = () => {
    if (!currentBlock) return;
    const built = buildXLSSample(currentBlock, analyteColMap);
    if (built) samples.push(built);
    currentBlock = null;
  };

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isEmpty(r) || isHeaderRow(r)) continue;

    const no = cleanCell(r[0]);
    const time = cleanCell(r[1]);
    const typeStr = cleanCell(r[2]);
    const label = cleanCell(r[3]);
    const labelLower = label.toLowerCase();

    // Summary rows belonging to current block
    if (labelLower.startsWith('mean:')) {
      if (currentBlock) currentBlock.summary.mean = r;
      continue;
    }
    if (labelLower.startsWith('rsd')) {
      if (currentBlock) currentBlock.summary.rsd = r;
      continue;
    }
    if (labelLower.startsWith('sd:')) {
      if (currentBlock) currentBlock.summary.sd = r;
      continue;
    }
    if (labelLower.startsWith('residuum:') || labelLower.startsWith('n:')) {
      continue;
    }

    // Replicate sub-row (col 3 = "1", "2", "3", col 2 = "")
    if (isRepRow(r)) {
      if (currentBlock) currentBlock.reps.push(r);
      continue;
    }

    // New sample number OR continuation header row with same sample number (e.g. R22 empty STD followed by R24 populated STD)
    if (no) {
      if (!currentBlock || no !== currentBlock.no) {
        flushBlock();
        currentBlock = {
          no,
          timestamp: time,
          typeStr,
          label,
          avgRow: rowHasAnalyteData(r) ? r : null,
          reps: [],
          summary: { mean: null, rsd: null, sd: null },
        };
      } else {
        // Same sample number! Merge non-empty metadata and data
        if (time && !currentBlock.timestamp) currentBlock.timestamp = time;
        if (typeStr && !currentBlock.typeStr) currentBlock.typeStr = typeStr;
        if (label && !currentBlock.label) currentBlock.label = label;
        if (rowHasAnalyteData(r) && !currentBlock.avgRow) {
          currentBlock.avgRow = r;
        }
      }
    }
  }
  flushBlock();

  const allSamples = samples.filter(Boolean);
  const blanks = allSamples.filter(s => s.type === 'blank');
  const standards = allSamples.filter(s => s.type === 'standard');
  const zeroStds = allSamples.filter(s => s.type === 'zero_std');
  const qcs = allSamples.filter(s => s.type === 'qc');
  const unknowns = allSamples.filter(s => s.type === 'unknown');

  const analytes = [];
  const units = {};
  const analyteMeta = {};
  analyteColMap.forEach(a => {
    if (!analyteMeta[a.isotope]) {
      analytes.push(a.isotope);
      units[a.isotope] = a.unit;
      analyteMeta[a.isotope] = parseAnalyteMeta(a.isotope, a.unit);
    }
  });

  const hasKED = analytes.some(a => analyteMeta[a].mode === 'KED');
  const hasStd = analytes.some(a => analyteMeta[a].mode === 'STD');
  const hasCCT = analytes.some(a => analyteMeta[a].mode === 'CCT');
  const modes = [hasStd && 'STD', hasKED && 'KED', hasCCT && 'CCT'].filter(Boolean);

  return {
    id: `${filename}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filename,
    analytes,
    analyteMeta,
    modes: modes.length ? modes : ['STD'],
    samples: allSamples,
    standards,
    blanks,
    zeroStds,
    qcs,
    unknowns,
    units,
    calibrationMethod: 'ExtCal',
    sourceFormat: 'xls',
    hasRawCPS: false,
  };
}

function buildXLSSample(block, analyteColMap) {
  const { no, timestamp, typeStr, label, avgRow, reps, summary } = block;
  const effectiveLabel = label || `Sample ${no}`;
  const type = classifySampleType(typeStr, effectiveLabel);

  const analyteMap = {};
  analyteColMap.forEach(({ colIdx, isotope, unit }) => {
    const parsedAvg = avgRow ? parseXLSValue(avgRow[colIdx]) : { value: null, nominal: null };
    const repParsed = reps.map(r => parseXLSValue(r[colIdx]));
    const repVals = repParsed.map(p => p.value);
    const repStats = computeReplicateStats(repVals);

    const meanVal = parsedAvg.value ?? (summary.mean ? parseXLSValue(summary.mean[colIdx]).value : null) ?? repStats.avg;
    const summaryRSD = summary.rsd ? parseXLSValue(summary.rsd[colIdx]).value : null;
    const summarySD = summary.sd ? parseXLSValue(summary.sd[colIdx]).value : null;
    const nominal = parsedAvg.nominal ?? repParsed.find(p => p.nominal !== null)?.nominal ?? null;

    analyteMap[isotope] = {
      rawCPS: [null, null, null],
      rawCPSAvg: null,
      rawCPSSD: null,
      rawCPSRSD: null,
      extCalConc: meanVal,
      extCalUnit: unit,
      repConc: repVals.length ? repVals : [null, null, null],
      repSD: summarySD ?? repStats.sd,
      repRSD: summaryRSD ?? repStats.rsd,
      nominalConc: nominal,
      isRecoveryPct: null,
      stdAddConc: null,
      stdAddZeroConc: null,
    };
  });

  return {
    id: String(no),
    label: effectiveLabel,
    type,
    evaluate: true,
    dilutionFactor: 1,
    timestamp: timestamp || '',
    standardName: '',
    amount: null,
    finalQuantity: null,
    analytes: analyteMap,
    sourceFormat: 'xls',
  };
}

// ─── Multi-Row XML / XLSX / CSV Parser ───────────────────────────────────────

function buildRunFromRows(rows, filename) {
  const headerStart = findHeaderStart(rows);
  if (headerStart === -1) {
    throw new Error(`Could not find Qtegra header structure in ${filename}.`);
  }

  const row1 = headerStart >= 0 ? (rows[headerStart] || []) : [];
  const row2 = rows[headerStart + 1] || [];
  const row3 = rows[headerStart + 2] || [];
  const row4 = rows[headerStart + 3] || [];

  const columns = parseHeaderColumns(row1, row2, row3, row4);
  const dataRows = rows.slice(headerStart + 4).filter(r => r.some(c => cleanCell(c) !== ''));

  const samples = dataRows
    .map((row, idx) => parseSampleRow(row, columns, idx))
    .filter(Boolean);

  // Collect analytes ONLY from true data categories
  const analyteSet = new Set();
  const units = {};
  columns.forEach(col => {
    if (!col.isotope || !DATA_CATEGORIES.has(col.category)) return;
    analyteSet.add(col.isotope);
    // Prefer concentration unit (ppb/ppm/ppt) over cps or %
    if (col.unit && col.unit.toLowerCase() !== 'cps') {
      if (!units[col.isotope] || units[col.isotope] === '%') {
        units[col.isotope] = col.unit;
      }
    }
  });

  const analytes = Array.from(analyteSet);
  const analyteMeta = {};
  analytes.forEach(iso => {
    const u = units[iso] || 'ppb';
    units[iso] = u;
    analyteMeta[iso] = parseAnalyteMeta(iso, u);
  });

  // Backfill inferred nominalConc on standards when not explicitly set
  samples.forEach(s => {
    if (s.type === 'standard') {
      analytes.forEach(iso => {
        const entry = s.analytes[iso];
        if (!entry) return;
        if (entry.nominalConc === null || entry.nominalConc === undefined) {
          const meta = analyteMeta[iso];
          const inferred = inferNominalFromLabel(s.label, meta.unit, meta.element);
          entry.nominalConc = inferred;
        }
      });
    }
  });

  const blanks = samples.filter(s => s.type === 'blank');
  const standards = samples.filter(s => s.type === 'standard');
  const zeroStds = samples.filter(s => s.type === 'zero_std');
  const qcs = samples.filter(s => s.type === 'qc');
  const unknowns = samples.filter(s => s.type === 'unknown');

  const hasKED = analytes.some(a => analyteMeta[a].mode === 'KED');
  const hasStd = analytes.some(a => analyteMeta[a].mode === 'STD');
  const hasCCT = analytes.some(a => analyteMeta[a].mode === 'CCT');
  const modes = [hasStd && 'STD', hasKED && 'KED', hasCCT && 'CCT'].filter(Boolean);

  const hasExtCal = columns.some(c => c.category === 'ExtCal.Average');
  const hasStdAdd = columns.some(c => c.category === 'StdAdd.Concentration' || c.category === 'StdAdd.ZeroStdConcentration');
  const hasRawCPS = columns.some(c => c.category === 'Raw.Average' || c.category === 'Raw.Intensity');
  const calibrationMethod = hasStdAdd ? 'StdAdd' : hasExtCal ? 'ExtCal' : hasRawCPS ? 'RawOnly' : 'Unknown';

  const ext = filename.split('.').pop().toLowerCase();

  return {
    id: `${filename}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filename,
    analytes,
    analyteMeta,
    modes: modes.length ? modes : ['STD'],
    samples,
    standards,
    blanks,
    zeroStds,
    qcs,
    unknowns,
    units,
    calibrationMethod,
    sourceFormat: ext,
    hasRawCPS,
  };
}

// ─── Header Detection ────────────────────────────────────────────────────────

function findHeaderStart(rows) {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i++) {
    const r = rows[i] || [];
    const first = cleanCell(r[0]);
    const second = cleanCell(r[1]);

    // Variant A: Standard Qtegra XML/XLSX
    if (first === 'SampleList' && second === 'SampleList') {
      return i;
    }
    // Variant B: Abbreviated header starting at SampleId/SampleLine
    if (first === 'SampleId' && second === 'SampleLine') {
      return i - 1;
    }
    // Variant C: Headerless first two columns, data categories in Row i
    if (r.some(cell => /^(Raw\.Average|Raw\.Intensity|ExtCal\.Average|StdAdd\.Concentration)$/i.test(cleanCell(cell)))) {
      return i;
    }
  }
  return -1;
}

// ─── Column Map Builder ──────────────────────────────────────────────────────

function parseHeaderColumns(row1, row2, row3, row4) {
  const numCols = Math.max(row1.length, row2.length, row3.length, row4.length);
  const columns = [];
  let lastCategory = '';

  for (let c = 0; c < numCols; c++) {
    const catRaw = cleanCell(row1[c]);
    const sub = cleanCell(row2[c]);
    const iso = cleanCell(row3[c]);
    const unitRaw = cleanCell(row4[c]);
    const unit = unitRaw.replace(/^Y\s*\(/i, '').replace(/\)$/, '').trim();

    // Only forward-fill non-empty categories; don't bleed blank leading cols
    if (catRaw) lastCategory = catRaw;
    const category = catRaw || (c >= 2 ? lastCategory : '');

    const repIndex = /^\d+$/.test(sub) ? parseInt(sub, 10) : null;

    columns.push({
      colIdx: c,
      category,
      subfield: sub,
      isotope: iso || null,
      unit: unit || null,
      repIndex,
    });
  }
  return columns;
}

// ─── Sample Row Parser ───────────────────────────────────────────────────────

function parseSampleRow(row, columns, rowIdx) {
  let id = '';
  let label = '';
  let sampleLine = '';
  let dilutionFactor = 1;
  let sampleTypeStr = '';
  let standardName = '';
  let evaluate = true;
  let amount = null;
  let finalQuantity = null;

  let hasExplicitSampleList = false;

  columns.forEach(col => {
    const val = cleanCell(row[col.colIdx]);
    if (col.category === 'SampleList') {
      hasExplicitSampleList = true;
      if (col.subfield === 'SampleId') id = val;
      if (col.subfield === 'SampleLine') sampleLine = val;
    }
    if (col.category === 'BrigidMS') {
      const fieldKey = (col.isotope || col.subfield || '').toLowerCase();
      if (col.subfield === 'Label' || fieldKey === 'label') {
        if (val) label = val;
      } else if (fieldKey === 'sample type') {
        if (val) sampleTypeStr = val;
      } else if (fieldKey === 'standard') {
        if (val) standardName = val;
      } else if (fieldKey === 'evaluate') {
        if (val !== '') evaluate = !/^(false|0|no)$/i.test(val);
      } else if (fieldKey === 'dilution factor') {
        const df = parseFloat(val);
        if (!isNaN(df) && df > 0) dilutionFactor = df;
      } else if (fieldKey === 'amount') {
        const a = parseFloat(val);
        if (!isNaN(a)) amount = a;
      } else if (fieldKey === 'final quantity') {
        const fq = parseFloat(val);
        if (!isNaN(fq)) finalQuantity = fq;
      }
    }
  });

  // Variant C fallback: col 0 = id, col 1 = label when SampleList header absent
  if (!hasExplicitSampleList) {
    if (!id) id = cleanCell(row[0]);
    if (!label) label = cleanCell(row[1]);
  }

  if (!label) label = sampleLine;
  if (!id) id = sampleLine || String(rowIdx + 1);
  if (!label) return null;

  // Group data columns per isotope
  const byIsotope = {};
  let hasAnyNumericData = false;

  columns.forEach(col => {
    if (!col.isotope || !DATA_CATEGORIES.has(col.category)) return;
    if (!byIsotope[col.isotope]) {
      byIsotope[col.isotope] = {
        rawReps: {},
        rawAvgCol: null,
        extCal: [],
        extCalUnit: null,
        isRecoveryPct: null,
        stdAdd: [],
        stdAddZero: [],
      };
    }

    const rawStr = cleanCell(row[col.colIdx]);
    const rawNum = rawStr && !/^n\/a$/i.test(rawStr) ? parseFloat(rawStr.replace(/,/g, '')) : NaN;
    const val = isNaN(rawNum) ? null : rawNum;
    if (val !== null) hasAnyNumericData = true;

    const bucket = byIsotope[col.isotope];
    if (col.category === 'Raw.Average' || col.category === 'Raw.Intensity') {
      if (col.repIndex !== null) {
        bucket.rawReps[col.repIndex] = val;
      } else {
        bucket.rawAvgCol = val;
      }
    } else if (col.category === 'ExtCal.Average') {
      if (col.unit === '%') {
        if (val !== null) bucket.isRecoveryPct = val;
      } else {
        bucket.extCal.push(val);
        if (col.unit) bucket.extCalUnit = col.unit;
      }
    } else if (col.category === 'StdAdd.Concentration') {
      bucket.stdAdd.push(val);
    } else if (col.category === 'StdAdd.ZeroStdConcentration') {
      bucket.stdAddZero.push(val);
    }
  });

  // Skip completely empty placeholder rows (e.g. tmpexport.csv R4: [1, "BL_1_0", "", "", ...])
  if (!hasAnyNumericData) return null;

  const type = classifySampleType(sampleTypeStr, label);
  const analyteMap = {};

  Object.entries(byIsotope).forEach(([isotope, d]) => {
    const repKeys = Object.keys(d.rawReps).map(Number).sort((a, b) => a - b);
    const reps = repKeys.length > 0
      ? repKeys.map(k => d.rawReps[k] ?? null)
      : [null, null, null];
    const stats = computeReplicateStats(reps);
    const extCalVal = d.extCal.find(v => v !== null) ?? null;

    analyteMap[isotope] = {
      rawCPS: reps,
      rawCPSAvg: d.rawAvgCol ?? stats.avg,
      rawCPSSD: stats.sd,
      rawCPSRSD: stats.rsd,
      extCalConc: extCalVal,
      extCalUnit: d.extCalUnit,
      repConc: null,
      repSD: stats.sd,
      repRSD: stats.rsd,
      nominalConc: null,
      isRecoveryPct: d.isRecoveryPct,
      stdAddConc: d.stdAdd.find(v => v !== null) ?? null,
      stdAddZeroConc: d.stdAddZero.find(v => v !== null) ?? null,
    };
  });

  return {
    id: `${id}-${rowIdx}`,
    sampleIndex: id,
    label,
    type,
    evaluate,
    dilutionFactor,
    timestamp: '',
    standardName,
    amount,
    finalQuantity,
    analytes: analyteMap,
  };
}

// ─── Sample Type Classification ──────────────────────────────────────────────

export function classifySampleType(sampleTypeStr, label) {
  const s = (sampleTypeStr || '').trim().toLowerCase();
  const l = (label || '').trim().toLowerCase();

  if (s.includes('zero std') || s.includes('zerostd')) return 'zero_std';
  if (s === 'blk' || s === 'blank') return 'blank';
  if (s === 'qc' || s === 'ccv' || s === 'icv' || s === 'srm' || s === 'crm') return 'qc';
  if (s === 'cal' || s === 'calibration' || s === 'std' || s === 'standard') return 'standard';
  if (s === 'unknown') {
    // Even if Qtegra XLS exported "Blank" as UNKNOWN, recognize obvious blanks/QCs
    if (/^(method\s+)?blank\b|^blk\b|ultrapure\s+water\s+blank/i.test(l)) return 'blank';
    if (/\b(qc|ccv|icv|srm|crm|check\s*std)\b/i.test(l)) return 'qc';
    return 'unknown';
  }

  // Label-based fallback when sampleTypeStr is absent
  if (/\b(blank|blk)\b/i.test(l)) return 'blank';
  if (/\b(qc|quality control|ccv|icv|srm|crm|check\s*std)\b/i.test(l)) return 'qc';
  if (/^(std|standard|cal)\b/i.test(l) || /\bstandard\s*#?\d/i.test(l)) return 'standard';

  return 'unknown';
}

// ─── Backward-Compatible Calibration Helpers ─────────────────────────────────

export function linearRegression(points) {
  const n = points.length;
  if (n < 2) return { slope: 0, intercept: 0, r2: 0 };

  const sumX = points.reduce((a, p) => a + p.x, 0);
  const sumY = points.reduce((a, p) => a + p.y, 0);
  const sumXY = points.reduce((a, p) => a + p.x * p.y, 0);
  const sumX2 = points.reduce((a, p) => a + p.x * p.x, 0);

  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, r2: 0 };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const yBar = sumY / n;
  const ssTot = points.reduce((a, p) => a + (p.y - yBar) ** 2, 0);
  const ssRes = points.reduce((a, p) => a + (p.y - (slope * p.x + intercept)) ** 2, 0);
  const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;

  return { slope, intercept, r2 };
}

export function calculateLOD(blankValues, slope) {
  if (!blankValues || blankValues.length < 2 || !slope) return { lod: null, loq: null };
  const mean = blankValues.reduce((a, b) => a + b, 0) / blankValues.length;
  const variance = blankValues.reduce((a, b) => a + (b - mean) ** 2, 0) / (blankValues.length - 1);
  const std = Math.sqrt(variance);
  return {
    lod: (3 * std) / Math.abs(slope),
    loq: (10 * std) / Math.abs(slope),
  };
}
