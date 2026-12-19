/**
 * Qtegra Studio — Excel Export Utility
 * Generates multi-sheet .xlsx workbooks for single LabBooks and Multi-Run comparisons.
 */
import * as XLSX from 'xlsx';

function setColWidths(sheet, widths) {
  sheet['!cols'] = widths.map(w => ({ wch: w }));
}

function safeSheetName(name, usedNames) {
  let clean = String(name || 'Sheet').replace(/[\\/?*[\]:]/g, '').trim().slice(0, 28) || 'Sheet';
  let candidate = clean;
  let counter = 2;
  while (usedNames.has(candidate)) {
    candidate = `${clean.slice(0, 25)}_${counter++}`;
  }
  usedNames.add(candidate);
  return candidate;
}

/**
 * Export a full evaluated Qtegra LabBook to a multi-sheet .xlsx workbook.
 */
export function exportEvaluatedRunToExcel(evRun) {
  if (!evRun) return;
  const wb = XLSX.utils.book_new();
  const used = new Set();
  const analytes = evRun.analytes || [];
  const s = evRun.settings || {};
  const qc = evRun.qcSummary || {};

  // 1. Summary & Method
  const summaryRows = [
    ['Qtegra Studio — ICP-MS LabBook Export'],
    ['LabBook File', evRun.filename],
    ['Exported At', new Date().toLocaleString()],
    ['Acquisition Modes', (evRun.modes || []).join(', ')],
    ['Calibration Method', evRun.calibrationMethod],
    ['Concentration Source', s.concSource === 'imported' ? 'Qtegra Imported' : 'Live Recalculated'],
    ['Fit Order', s.fitOrder || 'linear'],
    ['Weighting', s.weighting || 'none'],
    ['Blank Subtraction', s.blankSubtraction || 'none'],
    ['IS Correction', s.useISCorrection ? 'Enabled' : 'Disabled'],
    ['Internal Standards', (evRun.internalStandards || []).join(', ') || 'None'],
    [],
    ['QC Summary'],
    ['Overall Status', (qc.overallStatus || 'pass').toUpperCase()],
    ['Calibrations Passing R²', `${qc.calPassCount ?? 0} / ${qc.calTotal ?? 0}`],
    ['Average R²', qc.avgR2 != null ? Number(qc.avgR2.toFixed(5)) : 'N/A'],
    ['Standards Passing Recovery', `${qc.stdPassCount ?? 0} / ${qc.stdTotal ?? 0}`],
    ['Internal Standards Passing', `${qc.isPassChecks ?? 0} / ${qc.isTotalChecks ?? 0}`],
    ['High %RSD Cells', qc.highRSDCount ?? 0],
  ];
  const shSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  setColWidths(shSummary, [28, 42]);
  XLSX.utils.book_append_sheet(wb, shSummary, safeSheetName('Summary & Method', used));

  // 2. Concentrations
  const concHeader = [
    '#', 'Evaluate', 'Label', 'Type', 'Dilution Factor', 'Mass (g)', 'Digest Vol (mL)', 'Timestamp',
    ...analytes.map(iso => `${iso} (${evRun.units?.[iso] || 'ppb'})`),
  ];
  const concRows = evRun.samples.map((smp, idx) => [
    idx + 1,
    smp.evaluate ? 'YES' : 'NO',
    smp.label,
    smp.type.toUpperCase(),
    smp.dilutionFactor,
    smp.sampleMassG ?? '',
    smp.finalVolMl ?? '',
    smp.timestamp || '',
    ...analytes.map(iso => {
      const v = smp.analytes[iso]?.activeConc;
      return v != null && !isNaN(v) ? Number(v.toFixed(4)) : '';
    }),
  ]);
  const shConc = XLSX.utils.aoa_to_sheet([concHeader, ...concRows]);
  setColWidths(shConc, [5, 10, 28, 12, 14, 10, 14, 20, ...analytes.map(() => 15)]);
  XLSX.utils.book_append_sheet(wb, shConc, safeSheetName('Concentrations', used));

  // 2b. Original Sample (Back-Calculated) sheet if any solid prep is configured
  const hasSolidPrep = evRun.samples.some(smp => smp.prep?.isSolidConfigured);
  if (hasSolidPrep) {
    const nonIS = analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS);
    const origHeader = [
      '#', 'Label', 'Prep Type', 'Mass', 'Mass Unit', 'Digest Vol (mL)', 'Secondary DF', 'Output Unit',
      ...nonIS,
    ];
    const origRows = evRun.samples
      .filter(smp => smp.type === 'unknown' || smp.type === 'qc')
      .map((smp, idx) => {
        const p = smp.prep;
        const unitLbl = smp.analytes[nonIS[0]]?.origSampleUnit || 'µg/g';
        return [
          idx + 1,
          smp.label,
          p.prepType,
          p.mass ?? '',
          p.prepType === 'solid' ? p.massUnit : '',
          p.digestVolMl ?? '',
          p.secondaryDF,
          unitLbl,
          ...nonIS.map(iso => {
            const v = smp.analytes[iso]?.origSampleConc;
            return v != null && !isNaN(v) ? Number(v.toFixed(4)) : '';
          }),
        ];
      });
    const shOrig = XLSX.utils.aoa_to_sheet([origHeader, ...origRows]);
    setColWidths(shOrig, [5, 28, 10, 10, 10, 14, 12, 10, ...nonIS.map(() => 14)]);
    XLSX.utils.book_append_sheet(wb, shOrig, safeSheetName('Original Sample (Back-Calc)', used));
  }

  // 3. Raw Intensities & %RSD
  const intHeader = [
    '#', 'Label', 'Type',
    ...analytes.flatMap(iso => [`${iso} (cps)`, `${iso} (%RSD)`]),
  ];
  const intRows = evRun.samples.map((smp, idx) => [
    idx + 1,
    smp.label,
    smp.type.toUpperCase(),
    ...analytes.flatMap(iso => {
      const d = smp.analytes[iso];
      return [
        d?.rawCPSAvg != null ? Math.round(d.rawCPSAvg) : '',
        d?.rawRSD != null ? Number(d.rawRSD.toFixed(2)) : '',
      ];
    }),
  ]);
  const shInt = XLSX.utils.aoa_to_sheet([intHeader, ...intRows]);
  setColWidths(shInt, [5, 28, 12, ...analytes.flatMap(() => [14, 10])]);
  XLSX.utils.book_append_sheet(wb, shInt, safeSheetName('Intensities (cps)', used));

  // 4. Calibration Parameters
  const calHeader = [
    'Analyte', 'Mode', 'Unit', 'Role', 'Assigned IS', 'Fit', 'Weighting',
    'Equation', 'Slope', 'Intercept', 'R²', 'BEC', 'LoD (3σ)', 'LoQ (10σ)', 'Cal Min', 'Cal Max',
  ];
  const calRows = analytes.map(iso => {
    const c = evRun.calibrations?.[iso];
    const f = c?.fit;
    return [
      iso,
      c?.mode || 'STD',
      c?.unit || 'ppb',
      c?.isIS ? 'Internal Std' : 'Analyte',
      c?.assignedIS || 'None',
      c?.fitOrder || 'linear',
      c?.weighting || 'none',
      f?.equationStr || 'N/A',
      f ? Number(f.slope.toFixed(4)) : '',
      f ? Number(f.intercept.toFixed(4)) : '',
      f ? Number(f.r2.toFixed(5)) : '',
      c?.bec != null ? Number(c.bec.toFixed(4)) : '',
      c?.lod != null ? Number(c.lod.toFixed(4)) : '',
      c?.loq != null ? Number(c.loq.toFixed(4)) : '',
      f ? f.calMin : '',
      f ? f.calMax : '',
    ];
  });
  const shCal = XLSX.utils.aoa_to_sheet([calHeader, ...calRows]);
  setColWidths(shCal, [16, 8, 8, 13, 14, 12, 10, 30, 14, 14, 10, 12, 12, 12, 10, 10]);
  XLSX.utils.book_append_sheet(wb, shCal, safeSheetName('Calibration', used));

  // 5. Internal Standards
  if (evRun.internalStandards?.length) {
    const isHeader = [
      '#', 'Label', 'Type',
      ...evRun.internalStandards.flatMap(isIso => [`${isIso} (cps)`, `${isIso} (% Rec)`]),
      'IS Status',
    ];
    const isRows = evRun.samples.map((smp, idx) => [
      idx + 1,
      smp.label,
      smp.type.toUpperCase(),
      ...evRun.internalStandards.flatMap(isIso => {
        const d = smp.analytes[isIso];
        const rec = smp.isRecoveries?.[isIso];
        return [
          d?.rawCPSAvg != null ? Math.round(d.rawCPSAvg) : '',
          rec != null ? Number(rec.toFixed(2)) : '',
        ];
      }),
      smp.isPass ? 'PASS' : 'FAIL',
    ]);
    const shIS = XLSX.utils.aoa_to_sheet([isHeader, ...isRows]);
    setColWidths(shIS, [5, 28, 12, ...evRun.internalStandards.flatMap(() => [14, 12]), 10]);
    XLSX.utils.book_append_sheet(wb, shIS, safeSheetName('Internal Standards', used));
  }

  // 6. QC & Standard Recovery
  const stdAndQC = evRun.samples.filter(x => x.evaluate && (x.type === 'standard' || x.type === 'qc'));
  if (stdAndQC.length) {
    const qcHeader = [
      'Sample', 'Type',
      ...analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS).map(iso => `${iso} (% Rec)`),
    ];
    const nonIS = analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS);
    const qcRows = stdAndQC.map(smp => [
      smp.label,
      smp.type.toUpperCase(),
      ...nonIS.map(iso => {
        const rec = smp.analytes[iso]?.recoveryPct;
        return rec != null ? Number(rec.toFixed(2)) : '';
      }),
    ]);
    const shQC = XLSX.utils.aoa_to_sheet([qcHeader, ...qcRows]);
    setColWidths(shQC, [28, 12, ...nonIS.map(() => 14)]);
    XLSX.utils.book_append_sheet(wb, shQC, safeSheetName('QC & Std Recovery', used));
  }

  // 7. Blanks & LoD
  const blkHeader = ['Analyte', 'Unit', 'Blank Count', 'Blank Mean', 'Blank SD', 'Blank %RSD', 'BEC', 'LoD (3σ)', 'LoQ (10σ)'];
  const blkRows = analytes.map(iso => {
    const c = evRun.calibrations?.[iso];
    return [
      iso,
      c?.unit || 'ppb',
      c?.blankCount ?? 0,
      c?.blankMean != null ? Number(c.blankMean.toFixed(2)) : '',
      c?.blankSD != null ? Number(c.blankSD.toFixed(2)) : '',
      c?.blankRSD != null ? Number(c.blankRSD.toFixed(2)) : '',
      c?.bec != null ? Number(c.bec.toFixed(4)) : '',
      c?.lod != null ? Number(c.lod.toFixed(4)) : '',
      c?.loq != null ? Number(c.loq.toFixed(4)) : '',
    ];
  });
  const shBlk = XLSX.utils.aoa_to_sheet([blkHeader, ...blkRows]);
  setColWidths(shBlk, [16, 8, 12, 14, 14, 12, 12, 12, 12]);
  XLSX.utils.book_append_sheet(wb, shBlk, safeSheetName('Blanks & LoD', used));

  const outName = evRun.filename.replace(/\.[^.]+$/, '') + '_QtegraStudio.xlsx';
  XLSX.writeFile(wb, outName);
}

/**
 * Dedicated Excel export for Sample Prep & Back-Calculated Original Sample Concentrations.
 */
export function exportOriginalSampleExcel(evRun) {
  if (!evRun) return;
  const wb = XLSX.utils.book_new();
  const used = new Set();
  const nonIS = (evRun.analytes || []).filter(iso => !evRun.calibrations?.[iso]?.isIS);
  const targets = evRun.samples.filter(smp => smp.type === 'unknown' || smp.type === 'qc');

  const prepHeader = ['#', 'Sample', 'Type', 'Prep Type', 'Mass', 'Mass Unit', 'Digest Vol (mL)', 'Aliquot (mL)', 'Final Dil Vol (mL)', 'Total DF', 'Output Unit'];
  const prepRows = targets.map((smp, idx) => [
    idx + 1,
    smp.label,
    smp.type.toUpperCase(),
    smp.prep.prepType,
    smp.prep.mass ?? '',
    smp.prep.prepType === 'solid' ? smp.prep.massUnit : '',
    smp.prep.digestVolMl ?? '',
    smp.prep.aliquotMl ?? '',
    smp.prep.finalDilVolMl ?? '',
    smp.prep.secondaryDF,
    smp.analytes[nonIS[0]]?.origSampleUnit || 'µg/g',
  ]);
  const shPrep = XLSX.utils.aoa_to_sheet([prepHeader, ...prepRows]);
  setColWidths(shPrep, [5, 28, 10, 10, 10, 10, 14, 12, 16, 10, 10]);
  XLSX.utils.book_append_sheet(wb, shPrep, safeSheetName('Sample Prep', used));

  const concHeader = ['#', 'Sample', 'Unit', ...nonIS];
  const concRows = targets.map((smp, idx) => [
    idx + 1,
    smp.label,
    smp.analytes[nonIS[0]]?.origSampleUnit || 'µg/g',
    ...nonIS.map(iso => {
      const v = smp.analytes[iso]?.origSampleConc;
      return v != null && !isNaN(v) ? Number(v.toFixed(4)) : '';
    }),
  ]);
  const shConc = XLSX.utils.aoa_to_sheet([concHeader, ...concRows]);
  setColWidths(shConc, [5, 28, 10, ...nonIS.map(() => 14)]);
  XLSX.utils.book_append_sheet(wb, shConc, safeSheetName('Original Concentrations', used));

  const outName = evRun.filename.replace(/\.[^.]+$/, '') + '_OriginalSampleConc.xlsx';
  XLSX.writeFile(wb, outName);
}

/**
 * Export multi-run comparison workbook (Run Summary, Calibration Drift, and per-base-analyte sample matrices).
 */
export function exportMultiRunComparisonToExcel(evRuns, normalizeLabels = true) {
  if (!evRuns || evRuns.length < 2) return;
  const wb = XLSX.utils.book_new();
  const used = new Set();

  // 1. Run Summary
  const sumHeader = ['LabBook', 'Modes', 'Method', 'Samples', 'Standards', 'Blanks', 'Analytes', 'Avg R²', 'QC Status'];
  const sumRows = evRuns.map(r => [
    r.filename,
    (r.modes || []).join('/'),
    r.calibrationMethod,
    r.evaluatedSamples.length,
    r.standards.length,
    r.blanks.length,
    r.analytes.length,
    r.qcSummary?.avgR2 != null ? Number(r.qcSummary.avgR2.toFixed(5)) : '',
    (r.qcSummary?.overallStatus || '').toUpperCase(),
  ]);
  const shSum = XLSX.utils.aoa_to_sheet([sumHeader, ...sumRows]);
  setColWidths(shSum, [34, 12, 10, 10, 10, 10, 10, 12, 12]);
  XLSX.utils.book_append_sheet(wb, shSum, safeSheetName('Run Summary', used));

  // Collect shared base isotopes
  const baseMap = new Map();
  evRuns.forEach(r => {
    r.analytes.forEach(iso => {
      const base = r.analyteMeta?.[iso]?.baseKey || iso;
      if (!baseMap.has(base)) baseMap.set(base, {});
      if (!baseMap.get(base)[r.id]) baseMap.get(base)[r.id] = iso;
    });
  });

  // 2. Calibration Comparison
  const calHeader = [
    'Base Isotope',
    ...evRuns.flatMap(r => {
      const short = r.filename.replace(/\.[^.]+$/, '').slice(0, 18);
      return [`${short} Slope`, `${short} R²`, `${short} BEC`];
    }),
  ];
  const calRows = [];
  baseMap.forEach((runToIso, base) => {
    calRows.push([
      base,
      ...evRuns.flatMap(r => {
        const iso = runToIso[r.id];
        const c = iso ? r.calibrations?.[iso] : null;
        return [
          c?.fit ? Number(c.fit.slope.toFixed(3)) : '',
          c?.fit ? Number(c.fit.r2.toFixed(5)) : '',
          c?.bec != null ? Number(c.bec.toFixed(4)) : '',
        ];
      }),
    ]);
  });
  const shCal = XLSX.utils.aoa_to_sheet([calHeader, ...calRows]);
  setColWidths(shCal, [14, ...evRuns.flatMap(() => [16, 12, 12])]);
  XLSX.utils.book_append_sheet(wb, shCal, safeSheetName('Calibration Drift', used));

  // 3. Per-analyte matched sample sheets (up to 20)
  const norm = (lbl) => normalizeLabels ? String(lbl || '').trim().toLowerCase().replace(/\s+/g, ' ') : String(lbl || '');
  const labelDisplay = new Map();
  evRuns.forEach(r => {
    r.unknowns.forEach(smp => {
      const k = norm(smp.label);
      if (!labelDisplay.has(k)) labelDisplay.set(k, smp.label);
    });
  });
  const keys = Array.from(labelDisplay.keys()).sort();

  Array.from(baseMap.entries()).slice(0, 20).forEach(([base, runToIso]) => {
    const header = [
      'Sample',
      ...evRuns.map(r => r.filename.replace(/\.[^.]+$/, '')),
      'Mean', 'SD', '%RSD',
    ];
    const rows = keys.map(k => {
      const vals = evRuns.map(r => {
        const iso = runToIso[r.id];
        if (!iso) return null;
        const smp = r.unknowns.find(x => norm(x.label) === k);
        return smp?.analytes[iso]?.activeConc ?? null;
      });
      const valid = vals.filter(v => v !== null && !isNaN(v));
      const mean = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
      const sd = valid.length >= 2
        ? Math.sqrt(valid.reduce((a, b) => a + (b - mean) ** 2, 0) / (valid.length - 1))
        : null;
      const rsd = sd !== null && mean ? (sd / Math.abs(mean)) * 100 : null;
      return [
        labelDisplay.get(k),
        ...vals.map(v => v != null ? Number(v.toFixed(4)) : ''),
        mean != null ? Number(mean.toFixed(4)) : '',
        sd != null ? Number(sd.toFixed(4)) : '',
        rsd != null ? Number(rsd.toFixed(2)) : '',
      ];
    });
    const sh = XLSX.utils.aoa_to_sheet([header, ...rows]);
    setColWidths(sh, [28, ...evRuns.map(() => 20), 14, 14, 10]);
    XLSX.utils.book_append_sheet(wb, sh, safeSheetName(base, used));
  });

  XLSX.writeFile(wb, `QtegraStudio_MultiRun_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
