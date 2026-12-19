/**
 * Qtegra Studio Analytical Quantification Engine
 *
 * Pure-JS reactive ICP-MS calculation engine:
 *  - Weighted & unweighted regression (Linear, Linear thru 0, Quadratic)
 *  - 95% Student-t confidence bands (signature Qtegra green ribbon)
 *  - BEC, LoD (3σ), LoQ (10σ)
 *  - Internal Standard normalization & 80–120% recovery monitoring
 *  - Blank subtraction, Dilution Factor correction, Analytical Flags
 *  - Standard Addition curve grouping & negative x-intercept extrapolation
 *  - Realistic 2-run Demo iCAP RQ LabBooks (STD + KED)
 */

import { inferNominalFromLabel, parseAnalyteMeta } from '../parsers/icpParser.js';

// Two-tailed 95% Student-t critical values (alpha = 0.05) for df = 1..30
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

// ─── Method Settings Factory ─────────────────────────────────────────────────

export function autoAssignInternalStandards(analytes, analyteMeta, internalStandards) {
  const map = {};
  const isSet = new Set(internalStandards);

  analytes.forEach(iso => {
    if (isSet.has(iso)) {
      map[iso] = null;
      return;
    }
    if (!internalStandards.length) {
      map[iso] = null;
      return;
    }
    const meta = analyteMeta?.[iso] || parseAnalyteMeta(iso);
    const sameModeIS = internalStandards.filter(isIso => {
      const im = analyteMeta?.[isIso] || parseAnalyteMeta(isIso);
      return im.mode === meta.mode;
    });
    const candidates = sameModeIS.length ? sameModeIS : internalStandards;

    let bestIS = candidates[0];
    let bestDist = Infinity;
    candidates.forEach(isIso => {
      const im = analyteMeta?.[isIso] || parseAnalyteMeta(isIso);
      const dist = meta.mass != null && im.mass != null ? Math.abs(meta.mass - im.mass) : 999;
      if (dist < bestDist) {
        bestDist = dist;
        bestIS = isIso;
      }
    });
    map[iso] = bestIS;
  });

  return map;
}

export function createDefaultMethodSettings(run) {
  const analytes = run.analytes || [];
  const analyteMeta = run.analyteMeta || {};
  const stdSamples = (run.samples || []).filter(s => s.type === 'standard');

  // Only auto-designate an isotope as an Internal Standard if its signal is roughly
  // constant across calibration standards (true IS is spiked at constant conc, not diluted 1000x)
  const internalStandards = analytes.filter(iso => {
    if (!analyteMeta[iso]?.isDefaultIS) return false;
    if (run.hasRawCPS !== false && stdSamples.length >= 2) {
      const vals = stdSamples
        .map(s => s.analytes[iso]?.rawCPSAvg)
        .filter(v => v !== null && v !== undefined && !isNaN(v) && v > 0);
      if (vals.length >= 2) {
        const ratio = Math.max(...vals) / Math.min(...vals);
        if (ratio > 5) return false; // Varies across standards -> calibrated analyte, not constant IS
      }
    }
    return true;
  });
  const analyteISMap = autoAssignInternalStandards(analytes, analyteMeta, internalStandards);

  // Initialize nominal concentrations for all standards
  const standardNominals = {};
  (run.samples || []).forEach(s => {
    if (s.type === 'standard' || s.type === 'qc') {
      standardNominals[s.id] = {};
      analytes.forEach(iso => {
        const d = s.analytes[iso];
        const meta = analyteMeta[iso] || parseAnalyteMeta(iso, run.units?.[iso]);
        let nom = d?.nominalConc ?? null;
        if (nom === null) {
          nom = inferNominalFromLabel(s.label, meta.unit, meta.element);
        }
        if (nom === null && s.type === 'standard' && d?.extCalConc != null && d.extCalConc >= 0) {
          nom = d.extCalConc;
        }
        standardNominals[s.id][iso] = nom;
      });
    }
  });

  return {
    sampleOverrides: {},
    samplePrep: {},           // { [sampleId]: { prepType, mass, massUnit, digestVolMl, aliquotMl, finalDilVolMl, prepDF } }
    backCalcSolidUnit: 'ug_g',   // 'ug_g' | 'mg_kg' | 'mg_g' | 'ng_g' | 'pct_ww'
    backCalcLiquidUnit: 'ppb',   // 'ppb' | 'ppm' | 'ppt'
    standardNominals,
    internalStandards,
    analyteISMap,
    useISCorrection: internalStandards.length > 0 && run.hasRawCPS !== false,
    isRefMode: 'mean_blank',  // 'mean_blank' | 'first_sample' | 'custom_sample'
    isRefSampleId: null,      // sampleId when isRefMode === 'custom_sample'
    blankSubtraction: 'none', // 'none' | 'mean_blank' | 'custom_sample'
    blankSampleIds: [],       // sampleIds when blankSubtraction === 'custom_sample'
    blankApplyScope: 'unknowns', // 'unknowns' (procedural/digest blank) | 'all'
    fitOrder: 'linear',       // 'linear' | 'linear_zero' | 'quadratic'
    weighting: 'none',        // 'none' | '1/x' | '1/x2'
    analyteOverrides: {},     // { [iso]: { fitOrder?, weighting?, blankSubtraction?, useISCorrection? } }
    globalExcludedStandards: [], // string[] — sampleIds excluded from calibration across ALL analytes
    excludedStandards: {},    // { [iso]: string[] }
    concSource: run.hasRawCPS === false ? 'imported' : 'recalculated',
    qcLimits: {
      stdRecoveryPct: 10,
      qcRecoveryPct: 10,
      maxRSDPct: 5,
      isMinPct: 80,
      isMaxPct: 120,
      minR2: 0.995,
    },
  };
}

// ─── Weighted Regression & Confidence Bands ──────────────────────────────────

function solve3x3(A, b) {
  // Deep copy augmented matrix [A | b]
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < 3; col++) {
    // Partial pivot
    let pivot = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-18) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];

    const div = M[col][col];
    for (let j = col; j < 4; j++) M[col][j] /= div;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j < 4; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

function getWeight(x, weighting) {
  const eps = 1e-6;
  if (weighting === '1/x') return 1 / Math.max(Math.abs(x), eps);
  if (weighting === '1/x2') return 1 / Math.max(x * x, eps * eps);
  return 1;
}

/**
 * Fit a calibration curve (linear, linear_zero, or quadratic) with optional weighting.
 * @param {Array<{x: number, y: number, id?: string, label?: string, sd?: number|null}>} points
 * @param {'linear'|'linear_zero'|'quadratic'} fitOrder
 * @param {'none'|'1/x'|'1/x2'} weighting
 */
export function fitCalibration(points, fitOrder = 'linear', weighting = 'none') {
  const valid = (points || []).filter(p =>
    p.x !== null && p.x !== undefined && !isNaN(p.x) && isFinite(p.x) &&
    p.y !== null && p.y !== undefined && !isNaN(p.y) && isFinite(p.y)
  );
  const n = valid.length;
  if (n < 2) return null;

  const effectiveOrder = fitOrder === 'quadratic' && n < 3 ? 'linear' : fitOrder;
  const ws = valid.map(p => getWeight(p.x, weighting));

  let a = 0; // x^2 coeff
  let slope = 0; // x coeff
  let intercept = 0; // constant
  let paramCount = 2;

  if (effectiveOrder === 'linear_zero') {
    paramCount = 1;
    let sumWXY = 0, sumWX2 = 0;
    for (let i = 0; i < n; i++) {
      sumWXY += ws[i] * valid[i].x * valid[i].y;
      sumWX2 += ws[i] * valid[i].x * valid[i].x;
    }
    slope = sumWX2 !== 0 ? sumWXY / sumWX2 : 0;
    intercept = 0;
  } else if (effectiveOrder === 'quadratic') {
    paramCount = 3;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
    let t0 = 0, t1 = 0, t2 = 0;
    for (let i = 0; i < n; i++) {
      const w = ws[i], x = valid[i].x, y = valid[i].y;
      const x2 = x * x;
      s0 += w; s1 += w * x; s2 += w * x2; s3 += w * x2 * x; s4 += w * x2 * x2;
      t0 += w * y; t1 += w * x * y; t2 += w * x2 * y;
    }
    const sol = solve3x3(
      [[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]],
      [t0, t1, t2]
    );
    if (sol) {
      intercept = sol[0];
      slope = sol[1];
      a = sol[2];
    } else {
      // Fallback to linear if singular
      return fitCalibration(valid, 'linear', weighting);
    }
  } else {
    paramCount = 2;
    let sumW = 0, sumWX = 0, sumWY = 0, sumWXY = 0, sumWX2 = 0;
    for (let i = 0; i < n; i++) {
      const w = ws[i], x = valid[i].x, y = valid[i].y;
      sumW += w;
      sumWX += w * x;
      sumWY += w * y;
      sumWXY += w * x * y;
      sumWX2 += w * x * x;
    }
    const denom = sumW * sumWX2 - sumWX * sumWX;
    if (Math.abs(denom) < 1e-18) {
      slope = 0;
      intercept = sumW ? sumWY / sumW : 0;
    } else {
      slope = (sumW * sumWXY - sumWX * sumWY) / denom;
      intercept = (sumWY - slope * sumWX) / sumW;
    }
  }

  const predictY = (x) => a * x * x + slope * x + intercept;

  // R² (unweighted for standard reporting, plus weighted)
  const yMean = valid.reduce((acc, p) => acc + p.y, 0) / n;
  const xMean = valid.reduce((acc, p) => acc + p.x, 0) / n;
  const sxx = valid.reduce((acc, p) => acc + (p.x - xMean) ** 2, 0);
  const ssTot = valid.reduce((acc, p) => acc + (p.y - yMean) ** 2, 0);
  const ssRes = valid.reduce((acc, p) => acc + (p.y - predictY(p.x)) ** 2, 0);
  const r2 = ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);

  const df = Math.max(1, n - paramCount);
  const seRegression = Math.sqrt(ssRes / df);
  const tCrit = getTCrit95(df);

  const xValues = valid.map(p => p.x);
  const calMin = Math.min(...xValues);
  const calMax = Math.max(...xValues);

  const invertY = (y) => {
    if (y === null || y === undefined || isNaN(y)) return null;
    if (effectiveOrder === 'quadratic' && Math.abs(a) > 1e-15) {
      const disc = slope * slope - 4 * a * (intercept - y);
      if (disc < 0) return slope !== 0 ? (y - intercept) / slope : null;
      const r1 = (-slope + Math.sqrt(disc)) / (2 * a);
      const r2Root = (-slope - Math.sqrt(disc)) / (2 * a);
      // Choose root closest to [0, calMax]
      const mid = calMax / 2;
      return Math.abs(r1 - mid) <= Math.abs(r2Root - mid) ? r1 : r2Root;
    }
    if (Math.abs(slope) < 1e-18) return null;
    return (y - intercept) / slope;
  };

  const confidenceBand = (xs) => {
    const upper = [];
    const lower = [];
    for (const x of xs) {
      const yHat = predictY(x);
      const leverage = sxx > 0 ? (1 / n) + ((x - xMean) ** 2) / sxx : 1 / n;
      const halfWidth = tCrit * seRegression * Math.sqrt(leverage);
      upper.push(yHat + halfWidth);
      lower.push(yHat - halfWidth);
    }
    return { upper, lower };
  };

  const fmtCoeff = (v) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-2 && v !== 0)) ? v.toExponential(3) : v.toFixed(4);
  let equationStr;
  if (effectiveOrder === 'quadratic') {
    equationStr = `f(x) = ${fmtCoeff(a)}x² + ${fmtCoeff(slope)}x + ${fmtCoeff(intercept)}`;
  } else if (effectiveOrder === 'linear_zero') {
    equationStr = `f(x) = ${fmtCoeff(slope)}x`;
  } else {
    const sign = intercept >= 0 ? '+' : '-';
    equationStr = `f(x) = ${fmtCoeff(slope)}x ${sign} ${fmtCoeff(Math.abs(intercept))}`;
  }

  return {
    fitOrder: effectiveOrder,
    weighting,
    a,
    slope,
    intercept,
    r2,
    seRegression,
    tCrit,
    xMean,
    sxx,
    n,
    calMin,
    calMax,
    equationStr,
    predictY,
    invertY,
    confidenceBand,
  };
}

// ─── Blank Statistics ────────────────────────────────────────────────────────

function computeBlankStats(blanks, isotope, signalGetter) {
  const means = blanks.map(b => signalGetter(b)).filter(v => v !== null && !isNaN(v));
  if (!means.length) return { mean: null, sd: null, rsd: null, count: 0 };

  if (means.length >= 2) {
    const mean = means.reduce((a, b) => a + b, 0) / means.length;
    const variance = means.reduce((a, b) => a + (b - mean) ** 2, 0) / (means.length - 1);
    const sd = Math.sqrt(variance);
    const rsd = mean !== 0 ? (sd / Math.abs(mean)) * 100 : null;
    return { mean, sd, rsd, count: means.length };
  }

  // Only 1 blank row: check its individual replicates for SD!
  const b0 = blanks[0];
  const d = b0.analytes[isotope];
  const reps = (d?.rawCPS || d?.repConc || []).filter(v => v !== null && !isNaN(v));
  const mean = means[0];
  if (reps.length >= 2) {
    const repMean = reps.reduce((a, b) => a + b, 0) / reps.length;
    const variance = reps.reduce((a, b) => a + (b - repMean) ** 2, 0) / (reps.length - 1);
    const sd = Math.sqrt(variance);
    const rsd = repMean !== 0 ? (sd / Math.abs(repMean)) * 100 : null;
    return { mean, sd, rsd, count: 1, fromReplicates: true };
  }
  return { mean, sd: null, rsd: null, count: 1 };
}

// ─── Main Run Evaluator ──────────────────────────────────────────────────────

export function evaluateRun(run, settings) {
  if (!run) return null;
  const s = settings || createDefaultMethodSettings(run);
  const analytes = run.analytes || [];
  const analyteMeta = run.analyteMeta || {};
  const qcLimits = s.qcLimits || {
    stdRecoveryPct: 10, qcRecoveryPct: 10, maxRSDPct: 5,
    isMinPct: 80, isMaxPct: 120, minR2: 0.995,
  };

  // 1. Apply sample overrides + resolve Sample Prep (solid microwave digestion / liquid dilution)
  const SOLID_UNIT_META = {
    ug_g:   { label: 'µg/g',  scaleFromUgG: 1 },
    mg_kg:  { label: 'mg/kg', scaleFromUgG: 1 },
    mg_g:   { label: 'mg/g',  scaleFromUgG: 1 / 1000 },
    ng_g:   { label: 'ng/g',  scaleFromUgG: 1000 },
    pct_ww: { label: '% w/w', scaleFromUgG: 1 / 10000 },
  };
  const LIQUID_UNIT_META = {
    ppb: { label: 'ppb', scaleFromPpb: 1 },
    ppm: { label: 'ppm', scaleFromPpb: 1 / 1000 },
    ppt: { label: 'ppt', scaleFromPpb: 1000 },
  };
  const solidUnitInfo = SOLID_UNIT_META[s.backCalcSolidUnit] || SOLID_UNIT_META.ug_g;
  const liquidUnitInfo = LIQUID_UNIT_META[s.backCalcLiquidUnit] || LIQUID_UNIT_META.ppb;

  const effectiveSamples = (run.samples || []).map((smp, seqIdx) => {
    const ov = s.sampleOverrides?.[smp.id] || {};
    const defaultMass = smp.amount > 0 ? smp.amount : null;
    const defaultVol = smp.finalQuantity > 0 ? smp.finalQuantity : null;
    const sampleMassG = ov.sampleMassG !== undefined ? ov.sampleMassG : defaultMass;
    const finalVolMl = ov.finalVolMl !== undefined ? ov.finalVolMl : defaultVol;
    const dilutionFactor = ov.dilutionFactor !== undefined ? ov.dilutionFactor : (smp.dilutionFactor || 1);

    const rawPrep = s.samplePrep?.[smp.id] || {};
    const massVal = rawPrep.mass !== undefined ? rawPrep.mass : sampleMassG;
    const massUnit = rawPrep.massUnit || 'g';
    const digestVolMl = rawPrep.digestVolMl !== undefined ? rawPrep.digestVolMl : finalVolMl;
    const aliquotMl = rawPrep.aliquotMl ?? null;
    const finalDilVolMl = rawPrep.finalDilVolMl ?? null;
    const prepType = rawPrep.prepType || (massVal > 0 && digestVolMl > 0 ? 'solid' : 'liquid');
    const massG = massVal > 0 ? (massUnit === 'mg' ? massVal / 1000 : massVal) : null;
    const secondaryDF = (aliquotMl > 0 && finalDilVolMl > 0)
      ? (finalDilVolMl / aliquotMl)
      : (rawPrep.prepDF > 0 ? rawPrep.prepDF : dilutionFactor);

    const effectiveMultiplier = prepType === 'solid' && massG > 0 && digestVolMl > 0
      ? ((digestVolMl / 1000) * secondaryDF) / massG
      : secondaryDF;

    return {
      ...smp,
      seqIdx,
      originalLabel: smp.label,
      evaluate: ov.evaluate !== undefined ? ov.evaluate : (smp.evaluate !== false),
      type: ov.type || smp.type,
      label: ov.label !== undefined ? ov.label : smp.label,
      dilutionFactor,
      sampleMassG: massG,
      finalVolMl: digestVolMl,
      prep: {
        prepType,
        mass: massVal,
        massUnit,
        massG,
        digestVolMl,
        aliquotMl,
        finalDilVolMl,
        prepDF: rawPrep.prepDF ?? null,
        secondaryDF,
        effectiveMultiplier,
        isSolidConfigured: prepType === 'solid' && massG > 0 && digestVolMl > 0,
      },
    };
  });

  const evaluatedSamples = effectiveSamples.filter(smp => smp.evaluate);
  const blanks = evaluatedSamples.filter(smp => smp.type === 'blank');
  const standards = evaluatedSamples.filter(smp => smp.type === 'standard');
  const zeroStds = evaluatedSamples.filter(smp => smp.type === 'zero_std');
  const qcs = evaluatedSamples.filter(smp => smp.type === 'qc');
  const unknowns = evaluatedSamples.filter(smp => smp.type === 'unknown');

  // 2. Internal Standard statistics across run
  const isList = s.internalStandards || [];
  const isSet = new Set(isList);
  const isStats = {};
  const sampleISFactor = {}; // { [sampleId]: { [isIso]: { cps, pct, factor, pass } } }

  effectiveSamples.forEach(smp => { sampleISFactor[smp.id] = {}; });

  isList.forEach(isIso => {
    // Reference intensity according to isRefMode:
    //  'custom_sample' -> chosen sample's IS CPS
    //  'first_sample'  -> first evaluated sample with valid IS CPS
    //  'mean_blank'    -> mean of evaluated blanks (fallback to first valid sample)
    let refCPS = null;
    let refSourceLabel = 'None';
    let refSampleId = null;

    if (s.isRefMode === 'custom_sample' && s.isRefSampleId) {
      const refSmp = effectiveSamples.find(x => x.id === s.isRefSampleId);
      const val = refSmp?.analytes[isIso]?.rawCPSAvg;
      if (val != null && !isNaN(val) && val > 0) {
        refCPS = val;
        refSourceLabel = refSmp.label;
        refSampleId = refSmp.id;
      }
    }

    if (refCPS === null && s.isRefMode === 'first_sample') {
      const firstValid = evaluatedSamples.find(smp => smp.analytes[isIso]?.rawCPSAvg > 0);
      if (firstValid) {
        refCPS = firstValid.analytes[isIso].rawCPSAvg;
        refSourceLabel = firstValid.label;
        refSampleId = firstValid.id;
      }
    }

    if (refCPS === null) {
      const blankValid = blanks.filter(b => {
        const v = b.analytes[isIso]?.rawCPSAvg;
        return v !== null && v !== undefined && !isNaN(v) && v > 0;
      });
      if (blankValid.length) {
        refCPS = blankValid.reduce((a, b) => a + b.analytes[isIso].rawCPSAvg, 0) / blankValid.length;
        refSourceLabel = blankValid.length === 1 ? blankValid[0].label : `Mean of ${blankValid.length} Blanks`;
        refSampleId = blankValid[0].id;
      } else {
        const firstValid = evaluatedSamples.find(smp => smp.analytes[isIso]?.rawCPSAvg > 0);
        if (firstValid) {
          refCPS = firstValid.analytes[isIso].rawCPSAvg;
          refSourceLabel = firstValid.label;
          refSampleId = firstValid.id;
        }
      }
    }

    const series = [];
    const validPcts = [];
    let failCount = 0;

    effectiveSamples.forEach((smp, idx) => {
      const entry = smp.analytes[isIso];
      const cps = entry?.rawCPSAvg ?? null;
      let pct = null;
      let factor = 1;

      if (cps !== null && refCPS !== null && refCPS > 0) {
        pct = (cps / refCPS) * 100;
        factor = cps > 0 ? refCPS / cps : 1;
      } else if (entry?.isRecoveryPct != null) {
        pct = entry.isRecoveryPct;
        factor = pct > 0 ? 100 / pct : 1;
      }

      const pass = pct === null ? true : (pct >= qcLimits.isMinPct && pct <= qcLimits.isMaxPct);
      if (smp.evaluate && pct !== null) {
        validPcts.push(pct);
        if (!pass) failCount++;
      }

      sampleISFactor[smp.id][isIso] = { cps, pct, factor, pass };
      series.push({
        idx: idx + 1,
        sampleId: smp.id,
        label: smp.label,
        type: smp.type,
        evaluate: smp.evaluate,
        cps,
        pct,
        pass,
      });
    });

    const meanPct = validPcts.length ? validPcts.reduce((a, b) => a + b, 0) / validPcts.length : null;
    const minPct = validPcts.length ? Math.min(...validPcts) : null;
    const maxPct = validPcts.length ? Math.max(...validPcts) : null;
    let rsdPct = null;
    if (validPcts.length >= 2 && meanPct) {
      const v = validPcts.reduce((a, b) => a + (b - meanPct) ** 2, 0) / (validPcts.length - 1);
      rsdPct = (Math.sqrt(v) / Math.abs(meanPct)) * 100;
    }

    isStats[isIso] = {
      isotope: isIso,
      refCPS,
      refSourceLabel,
      refSampleId,
      meanPct,
      minPct,
      maxPct,
      rsdPct,
      failCount,
      totalEvaluated: validPcts.length,
      series,
    };
  });

  // 3. Calibrate & quantify each analyte
  const calibrations = {};
  const enrichedAnalytesBySample = {};
  effectiveSamples.forEach(smp => { enrichedAnalytesBySample[smp.id] = {}; });

  let calPassCount = 0;
  let calTotal = 0;
  let r2Sum = 0;
  let r2Count = 0;
  let stdPassCount = 0;
  let stdTotal = 0;
  let highRSDCount = 0;

  analytes.forEach(iso => {
    const ov = s.analyteOverrides?.[iso] || {};
    const fitOrder = ov.fitOrder || s.fitOrder || 'linear';
    const weighting = ov.weighting || s.weighting || 'none';
    const blankSub = ov.blankSubtraction || s.blankSubtraction || 'none';
    const assignedIS = s.analyteISMap?.[iso] || null;
    const useIS = (ov.useISCorrection !== undefined ? ov.useISCorrection : s.useISCorrection) && Boolean(assignedIS) && !isSet.has(iso);
    const globalExclSet = new Set(s.globalExcludedStandards || []);
    const exclSet = new Set(s.excludedStandards?.[iso] || []);

    // Helper: get IS-corrected signal for a sample
    const getISCorrected = (smp) => {
      const raw = smp.analytes[iso]?.rawCPSAvg ?? null;
      if (raw === null) return null;
      if (!useIS) return raw;
      const factor = sampleISFactor[smp.id]?.[assignedIS]?.factor ?? 1;
      return raw * factor;
    };

    // Blank stats on IS-corrected signal (or imported conc for XLS)
    const blankStats = computeBlankStats(blanks, iso, (b) =>
      run.hasRawCPS !== false ? getISCorrected(b) : (b.analytes[iso]?.extCalConc ?? null)
    );

    // Custom sample(s) blank subtraction (e.g., microwave nitric digest blank run as UNKNOWN)
    const customBlankIds = s.blankSampleIds || [];
    const customBlankSamples = customBlankIds
      .map(id => effectiveSamples.find(x => x.id === id))
      .filter(Boolean);
    const blankApplyScope = s.blankApplyScope || 'unknowns';

    let customBlankCPS = null;
    let customBlankConc = null;
    let blankSourceLabel = null;
    let blankSourceSampleIds = [];

    if (blankSub === 'custom_sample' && customBlankSamples.length > 0) {
      const cpsVals = customBlankSamples.map(b => getISCorrected(b)).filter(v => v !== null && !isNaN(v));
      if (cpsVals.length) {
        customBlankCPS = cpsVals.reduce((a, b) => a + b, 0) / cpsVals.length;
      }
      const concVals = customBlankSamples.map(b => b.analytes[iso]?.extCalConc).filter(v => v !== null && !isNaN(v));
      if (concVals.length) {
        customBlankConc = concVals.reduce((a, b) => a + b, 0) / concVals.length;
      }
      blankSourceLabel = customBlankSamples.length === 1
        ? customBlankSamples[0].label
        : `Mean of ${customBlankSamples.length} custom blanks`;
      blankSourceSampleIds = customBlankSamples.map(b => b.id);
    } else if (blankSub === 'mean_blank') {
      blankSourceLabel = blanks.length === 1 ? blanks[0].label : `Mean of ${blanks.length} Blanks`;
      blankSourceSampleIds = blanks.map(b => b.id);
    }

    // Decide blank signal offset for standards vs unknowns/QC
    const stdBlankOffset = blankSub === 'mean_blank' && blankStats.mean !== null
      ? blankStats.mean
      : (blankSub === 'custom_sample' && blankApplyScope === 'all' && customBlankCPS !== null ? customBlankCPS : 0);

    const getSampleBlankOffset = (smp) => {
      if (blankSub === 'mean_blank' && blankStats.mean !== null) return blankStats.mean;
      if (blankSub === 'custom_sample' && customBlankCPS !== null) {
        if (blankApplyScope === 'all') return customBlankCPS;
        // Procedural / digest blank: subtract from unknowns, QC, and the blank itself
        if (smp.type === 'unknown' || smp.type === 'qc' || blankSourceSampleIds.includes(smp.id)) {
          return customBlankCPS;
        }
      }
      return 0;
    };

    const getWorkingSignal = (smp) => {
      const sig = getISCorrected(smp);
      if (sig === null) return null;
      const offset = smp.type === 'standard' ? stdBlankOffset : getSampleBlankOffset(smp);
      return sig - offset;
    };

    // Build calibration points from evaluated standards
    const allStdPoints = standards.map(std => {
      const nom = s.standardNominals?.[std.id]?.[iso] ?? std.analytes[iso]?.nominalConc ?? null;
      const y = getWorkingSignal(std);
      const sd = std.analytes[iso]?.rawCPSSD ?? null;
      const rsd = std.analytes[iso]?.rawCPSRSD ?? std.analytes[iso]?.repRSD ?? null;
      const excludedGlobally = globalExclSet.has(std.id);
      const excludedForAnalyte = exclSet.has(std.id);
      return {
        id: std.id,
        label: std.label,
        x: nom,
        y,
        sd,
        rsd,
        importedConc: std.analytes[iso]?.extCalConc ?? null,
        excludedGlobally,
        excludedForAnalyte,
        excluded: excludedGlobally || excludedForAnalyte,
      };
    });

    const validStdPoints = allStdPoints.filter(p => p.x !== null && !isNaN(p.x) && p.y !== null && !isNaN(p.y));
    const includedPoints = validStdPoints.filter(p => !p.excluded);

    const fit = run.hasRawCPS !== false ? fitCalibration(includedPoints, fitOrder, weighting) : null;

    // Compute BEC, LoD, LoQ
    let bec = null;
    let lod = null;
    let loq = null;
    if (fit && Math.abs(fit.slope) > 1e-18) {
      bec = blankSub === 'mean_blank' && blankStats.mean !== null
        ? blankStats.mean / fit.slope
        : fit.intercept / fit.slope;
      if (blankStats.sd !== null) {
        lod = (3 * blankStats.sd) / Math.abs(fit.slope);
        loq = (10 * blankStats.sd) / Math.abs(fit.slope);
      }
      if (!isSet.has(iso)) {
        calTotal++;
        r2Sum += fit.r2;
        r2Count++;
        if (fit.r2 >= qcLimits.minR2) calPassCount++;
      }
    }

    // Back-calculated standard verification rows
    const stdVerification = allStdPoints.map(pt => {
      const backCalc = fit && pt.y !== null ? fit.invertY(pt.y) : pt.importedConc;
      const recoveryPct = (backCalc !== null && pt.x !== null && pt.x !== 0)
        ? (backCalc / pt.x) * 100
        : null;
      const errorPct = recoveryPct !== null ? recoveryPct - 100 : null;
      const predictedY = fit && pt.x !== null ? fit.predictY(pt.x) : null;
      const residualPct = (predictedY !== null && pt.y !== null && pt.y !== 0)
        ? ((pt.y - predictedY) / pt.y) * 100
        : null;
      const pass = errorPct === null ? null : Math.abs(errorPct) <= qcLimits.stdRecoveryPct;

      if (!pt.excluded && pass !== null && !isSet.has(iso)) {
        stdTotal++;
        if (pass) stdPassCount++;
      }

      return {
        ...pt,
        backCalc,
        recoveryPct,
        errorPct,
        residualPct,
        pass,
      };
    });

    calibrations[iso] = {
      isotope: iso,
      unit: run.units?.[iso] || 'ppb',
      mode: analyteMeta[iso]?.mode || 'STD',
      isIS: isSet.has(iso),
      assignedIS: useIS ? assignedIS : null,
      fitOrder,
      weighting,
      blankSubtraction: blankSub,
      blankApplyScope,
      blankSourceLabel,
      blankSourceSampleIds,
      customBlankCPS,
      customBlankConc,
      useISCorrection: useIS,
      fit,
      bec,
      lod,
      loq,
      blankMean: blankStats.mean,
      blankSD: blankStats.sd,
      blankRSD: blankStats.rsd,
      blankCount: blankStats.count,
      allStdPoints,
      includedPoints,
      stdVerification,
    };

    // Quantify every sample for this analyte
    effectiveSamples.forEach(smp => {
      const rawEntry = smp.analytes[iso] || {};
      const rawCPS = rawEntry.rawCPS || [null, null, null];
      const rawCPSAvg = rawEntry.rawCPSAvg ?? null;
      const isCorrectedCPS = getISCorrected(smp);
      const blankOffsetApplied = smp.type === 'standard' ? stdBlankOffset : getSampleBlankOffset(smp);
      const workingCPS = getWorkingSignal(smp);
      const importedConc = rawEntry.extCalConc ?? rawEntry.stdAddZeroConc ?? rawEntry.stdAddConc ?? null;
      const rsd = rawEntry.rawCPSRSD ?? rawEntry.repRSD ?? null;
      const sd = rawEntry.rawCPSSD ?? rawEntry.repSD ?? null;

      let recalcInstConc = null;
      let recalcFinalConc = null;
      if (fit && workingCPS !== null) {
        recalcInstConc = fit.invertY(workingCPS);
        if (recalcInstConc !== null) {
          recalcFinalConc = smp.type === 'unknown' || smp.type === 'qc'
            ? recalcInstConc * (smp.dilutionFactor || 1)
            : recalcInstConc;
        }
      }

      let activeConc = s.concSource === 'imported' || recalcFinalConc === null
        ? importedConc
        : recalcFinalConc;

      // Support custom procedural blank subtraction on pre-calibrated .xls runs too!
      let xlsBlankConcSubtracted = 0;
      if (run.hasRawCPS === false && blankSub === 'custom_sample' && customBlankConc !== null && activeConc !== null) {
        const applies = blankApplyScope === 'all' || smp.type === 'unknown' || smp.type === 'qc' || blankSourceSampleIds.includes(smp.id);
        if (applies) {
          xlsBlankConcSubtracted = customBlankConc;
          activeConc = activeConc - customBlankConc;
        }
      }

      // Back-calculation to original solid or liquid sample concentration
      // Uses ICP vial concentration (recalcInstConc when live-quantified) so dilutionFactor is never double-multiplied
      const icpVialConc = (s.concSource !== 'imported' && recalcInstConc !== null)
        ? recalcInstConc
        : activeConc;
      let origSampleConc = null;
      let origSampleUnit = smp.prep.isSolidConfigured ? solidUnitInfo.label : liquidUnitInfo.label;
      let origSampleUgG = null;
      let origSampleFormula = '';
      let dryWeightConc = null;

      if (icpVialConc !== null && !isNaN(icpVialConc)) {
        const srcU = String(run.units?.[iso] || 'ppb').toLowerCase();
        const vialPpb = srcU === 'ppm' ? icpVialConc * 1000 : srcU === 'ppt' ? icpVialConc / 1000 : icpVialConc;
        const p = smp.prep;

        if (p.isSolidConfigured) {
          // Solid digestion: µg/g (= mg/kg) = vialPpb (µg/L) * (digestVolMl / 1000 L) * secondaryDF / massG (g)
          const cUgG = (vialPpb * (p.digestVolMl / 1000) * p.secondaryDF) / p.massG;
          origSampleUgG = cUgG;
          dryWeightConc = cUgG;
          origSampleConc = cUgG * solidUnitInfo.scaleFromUgG;
          origSampleUnit = solidUnitInfo.label;
          const massStr = p.massUnit === 'mg' ? `${p.mass} mg (${p.massG} g)` : `${p.massG} g`;
          const dfPart = p.secondaryDF !== 1 ? ` × ${Number(p.secondaryDF.toFixed(3))} DF` : '';
          origSampleFormula = `${vialPpb.toFixed(2)} ppb × (${p.digestVolMl} mL / 1000)${dfPart} / ${massStr}`;
        } else {
          // Liquid dilution
          const cOrigPpb = vialPpb * p.secondaryDF;
          origSampleConc = cOrigPpb * liquidUnitInfo.scaleFromPpb;
          origSampleUnit = liquidUnitInfo.label;
          const dilPart = (p.aliquotMl > 0 && p.finalDilVolMl > 0)
            ? ` × (${p.finalDilVolMl} / ${p.aliquotMl} mL)`
            : ` × ${Number(p.secondaryDF.toFixed(3))}`;
          origSampleFormula = `${vialPpb.toFixed(2)} ppb${dilPart}`;
        }
      }

      const nominalConc = s.standardNominals?.[smp.id]?.[iso] ?? rawEntry.nominalConc ?? null;
      const recoveryPct = (activeConc !== null && nominalConc !== null && nominalConc !== 0)
        ? (activeConc / nominalConc) * 100
        : null;
      const errorPct = recoveryPct !== null ? recoveryPct - 100 : null;

      // Analytical flags
      const flags = [];
      if (lod !== null && recalcInstConc !== null && recalcInstConc < lod && smp.type === 'unknown') {
        flags.push('<LoD');
      } else if (loq !== null && recalcInstConc !== null && recalcInstConc < loq && smp.type === 'unknown') {
        flags.push('<LoQ');
      }
      if (fit && recalcInstConc !== null && recalcInstConc > fit.calMax * 1.05 && smp.type === 'unknown') {
        flags.push('>CalMax');
      }
      if (rsd !== null && rsd > qcLimits.maxRSDPct && smp.evaluate) {
        flags.push('High RSD');
        if (!isSet.has(iso)) highRSDCount++;
      }
      if (assignedIS && useIS && sampleISFactor[smp.id]?.[assignedIS]?.pass === false) {
        flags.push('IS Fail');
      }
      if (smp.type === 'standard' && errorPct !== null && Math.abs(errorPct) > qcLimits.stdRecoveryPct) {
        flags.push('Std Fail');
      }
      if (smp.type === 'qc' && errorPct !== null && Math.abs(errorPct) > qcLimits.qcRecoveryPct) {
        flags.push('QC Fail');
      }

      enrichedAnalytesBySample[smp.id][iso] = {
        rawCPS,
        rawCPSAvg,
        rawSD: sd,
        rawRSD: rsd,
        repConc: rawEntry.repConc || null,
        isCorrectedCPS,
        blankOffsetApplied,
        xlsBlankConcSubtracted,
        workingCPS,
        importedConc,
        recalcInstConc,
        recalcFinalConc,
        activeConc,
        dryWeightConc,
        origSampleConc,
        origSampleUnit,
        origSampleUgG,
        origSampleFormula,
        nominalConc,
        recoveryPct,
        errorPct,
        stdAddConc: rawEntry.stdAddConc ?? null,
        stdAddZeroConc: rawEntry.stdAddZeroConc ?? null,
        isRecoveryPct: isSet.has(iso) ? (sampleISFactor[smp.id]?.[iso]?.pct ?? rawEntry.isRecoveryPct ?? null) : null,
        flags,
      };
    });
  });

  // Assemble final enriched samples
  const finalSamples = effectiveSamples.map(smp => {
    const isRecs = {};
    let isPass = true;
    isList.forEach(isIso => {
      const info = sampleISFactor[smp.id]?.[isIso];
      isRecs[isIso] = info?.pct ?? null;
      if (info && info.pass === false) isPass = false;
    });

    return {
      ...smp,
      isRecoveries: isRecs,
      isPass,
      analytes: enrichedAnalytesBySample[smp.id],
    };
  });

  // 4. Standard Addition Groups (for StdAdd runs like Chocolate Analysis)
  const stdAddGroups = buildStdAddGroups(finalSamples, analytes, run.calibrationMethod);

  // 5. Overall QC Summary Scorecard
  const isTotalChecks = Object.values(isStats).reduce((a, b) => a + b.totalEvaluated, 0);
  const isFailChecks = Object.values(isStats).reduce((a, b) => a + b.failCount, 0);
  const isPassChecks = isTotalChecks - isFailChecks;
  const avgR2 = r2Count > 0 ? r2Sum / r2Count : null;

  let overallStatus = 'pass';
  if ((calTotal > 0 && calPassCount / calTotal < 0.7) || isFailChecks > 0 || (stdTotal > 0 && stdPassCount / stdTotal < 0.7)) {
    overallStatus = 'fail';
  } else if ((calTotal > 0 && calPassCount < calTotal) || (stdTotal > 0 && stdPassCount < stdTotal) || highRSDCount > 0) {
    overallStatus = 'warn';
  }

  return {
    ...run,
    settings: s,
    samples: finalSamples,
    evaluatedSamples: finalSamples.filter(x => x.evaluate),
    blanks: finalSamples.filter(x => x.evaluate && x.type === 'blank'),
    standards: finalSamples.filter(x => x.evaluate && x.type === 'standard'),
    zeroStds: finalSamples.filter(x => x.evaluate && x.type === 'zero_std'),
    qcs: finalSamples.filter(x => x.evaluate && x.type === 'qc'),
    unknowns: finalSamples.filter(x => x.evaluate && x.type === 'unknown'),
    internalStandards: isList,
    calibrations,
    isStats,
    stdAddGroups,
    qcSummary: {
      overallStatus,
      calPassCount,
      calTotal,
      avgR2,
      stdPassCount,
      stdTotal,
      isPassChecks,
      isTotalChecks,
      isFailChecks,
      highRSDCount,
    },
  };
}

function buildStdAddGroups(samples, analytes, calibrationMethod) {
  if (calibrationMethod !== 'StdAdd') return [];
  const groups = new Map();

  samples.forEach(smp => {
    if (!smp.evaluate) return;
    const m = smp.label.match(/^(.+?)[_\s-](\d+)$/);
    if (!m) return;
    const base = m[1];
    const level = parseInt(m[2], 10);
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push({ sample: smp, level });
  });

  const result = [];
  groups.forEach((items, groupName) => {
    if (items.length < 3) return;
    items.sort((a, b) => a.level - b.level);
    const curves = {};
    analytes.forEach(iso => {
      const pts = items.map(({ sample, level }) => {
        const d = sample.analytes[iso];
        // Use stdAddConc if available as spike x, else level index
        const x = level === 0 ? 0 : (d?.stdAddConc ?? level);
        const y = d?.isCorrectedCPS ?? d?.rawCPSAvg ?? null;
        return { id: sample.id, label: sample.label, level, x, y };
      }).filter(p => p.x !== null && p.y !== null);

      const fit = fitCalibration(pts, 'linear', 'none');
      const unspikedConc = fit && Math.abs(fit.slope) > 1e-18 ? Math.abs(fit.intercept / fit.slope) : null;
      const importedZeroConc = items[0]?.sample?.analytes[iso]?.stdAddZeroConc ?? null;
      curves[iso] = { points: pts, fit, unspikedConc, importedZeroConc };
    });
    result.push({ groupName, items, curves });
  });

  return result;
}

// ─── Demo LabBooks Generator (2 Realistic iCAP RQ Runs: STD + KED) ──────────

function seededNoise(seed) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function generateDemoLabBooks() {
  const baseAnalytes = [
    { raw: '23Na',  slopeSTD: 28500, slopeKED: 1620, blankSTD: 112000, blankKED: 1850, unit: 'ppb' },
    { raw: '24Mg',  slopeSTD: 19400, slopeKED: 890,  blankSTD: 18400,  blankKED: 420,  unit: 'ppb' },
    { raw: '27Al',  slopeSTD: 16200, slopeKED: 740,  blankSTD: 12100,  blankKED: 260,  unit: 'ppb' },
    { raw: '39K',   slopeSTD: 24100, slopeKED: 1180, blankSTD: 245000, blankKED: 2100, unit: 'ppb' },
    { raw: '44Ca',  slopeSTD: 4800,  slopeKED: 310,  blankSTD: 19500,  blankKED: 540,  unit: 'ppb' },
    { raw: '45Sc',  slopeSTD: 0,     slopeKED: 0,    blankSTD: 485000, blankKED: 92000, unit: 'ppb', isIS: true },
    { raw: '52Cr',  slopeSTD: 31000, slopeKED: 4200, blankSTD: 89000,  blankKED: 310,  unit: 'ppb', polyatomicBiasSTD: 8.5 },
    { raw: '55Mn',  slopeSTD: 38500, slopeKED: 5100, blankSTD: 4200,   blankKED: 140,  unit: 'ppb' },
    { raw: '56Fe',  slopeSTD: 44000, slopeKED: 6800, blankSTD: 410000, blankKED: 980,  unit: 'ppb', polyatomicBiasSTD: 14.2 },
    { raw: '63Cu',  slopeSTD: 29500, slopeKED: 8400, blankSTD: 6400,   blankKED: 280,  unit: 'ppb' },
    { raw: '66Zn',  slopeSTD: 14800, slopeKED: 3900, blankSTD: 9200,   blankKED: 410,  unit: 'ppb' },
    { raw: '75As',  slopeSTD: 11200, slopeKED: 2150, blankSTD: 26500,  blankKED: 85,   unit: 'ppb', polyatomicBiasSTD: 6.4 },
    { raw: '103Rh', slopeSTD: 0,     slopeKED: 0,    blankSTD: 910000, blankKED: 215000, unit: 'ppb', isIS: true },
    { raw: '111Cd', slopeSTD: 18900, slopeKED: 5800, blankSTD: 320,    blankKED: 45,   unit: 'ppb' },
    { raw: '208Pb', slopeSTD: 62000, slopeKED: 24500,blankSTD: 1850,   blankKED: 190,  unit: 'ppb' },
  ];

  const sampleSpecs = [
    { label: 'Blank 1',              type: 'blank',    nom: 0,    df: 1,  isDrift: 1.00 },
    { label: 'STD 1 (0.1 ppb)',      type: 'standard', nom: 0.1,  df: 1,  isDrift: 1.005 },
    { label: 'STD 2 (1 ppb)',        type: 'standard', nom: 1,    df: 1,  isDrift: 1.01 },
    { label: 'STD 3 (10 ppb)',       type: 'standard', nom: 10,   df: 1,  isDrift: 0.995 },
    { label: 'STD 4 (100 ppb)',      type: 'standard', nom: 100,  df: 1,  isDrift: 0.99 },
    { label: 'STD 5 (500 ppb)',      type: 'standard', nom: 500,  df: 1,  isDrift: 0.98 },
    { label: 'STD 6 (1000 ppb)',     type: 'standard', nom: 1000, df: 1,  isDrift: 0.975 },
    { label: 'Blank 2',              type: 'blank',    nom: 0,    df: 1,  isDrift: 0.99 },
    { label: 'ICV QC (50 ppb)',      type: 'qc',       nom: 50,   df: 1,  isDrift: 0.985 },
    { label: 'Ogden River Upper',    type: 'unknown',  concScale: 0.25, df: 1,  isDrift: 0.94 },
    { label: 'Ogden River Lower',    type: 'unknown',  concScale: 0.65, df: 1,  isDrift: 0.91 },
    { label: 'Well 14A',             type: 'unknown',  concScale: 1.15, df: 1,  isDrift: 0.88 },
    { label: 'Well 14B (1:10)',      type: 'unknown',  concScale: 0.42, df: 10, isDrift: 0.96 },
    { label: 'Tap Water Rm 215',     type: 'unknown',  concScale: 0.85, df: 1,  isDrift: 0.93 },
    { label: 'Pineview Inlet',       type: 'unknown',  concScale: 0.35, df: 1,  isDrift: 0.95 },
    { label: 'Weber Canyon Spring',  type: 'unknown',  concScale: 0.18, df: 1,  isDrift: 0.97 },
    { label: 'Brine Matrix Sample',  type: 'unknown',  concScale: 1.40, df: 5,  isDrift: 0.76 }, // triggers IS warning!
    { label: 'CCV QC (50 ppb)',      type: 'qc',       nom: 50,   df: 1,  isDrift: 0.95 },
    { label: 'Blank 3',              type: 'blank',    nom: 0,    df: 1,  isDrift: 0.96 },
  ];

  // Base true concentrations (ppb in measured vial) for unknowns
  const unknownBaseProfile = {
    '23Na': 340, '24Mg': 210, '27Al': 18.5, '39K': 95, '44Ca': 420,
    '52Cr': 4.2, '55Mn': 14.8, '56Fe': 62.5, '63Cu': 22.4, '66Zn': 48.0,
    '75As': 3.1, '111Cd': 0.45, '208Pb': 2.8,
  };

  const makeRun = (mode) => {
    const isKED = mode === 'KED';
    const filename = isKED
      ? 'WSU_Groundwater_KED_Demo.xlsx'
      : 'WSU_Groundwater_STD_Demo.xlsx';
    const suffix = isKED ? ' (KED)' : '';

    const analytes = baseAnalytes.map(a => `${a.raw}${suffix}`);
    const units = {};
    const analyteMeta = {};
    baseAnalytes.forEach((a, i) => {
      const key = analytes[i];
      units[key] = a.unit;
      analyteMeta[key] = parseAnalyteMeta(key, a.unit);
    });

    const samples = sampleSpecs.map((spec, sIdx) => {
      const analyteMap = {};
      baseAnalytes.forEach((a, aIdx) => {
        const key = analytes[aIdx];
        const slope = isKED ? a.slopeKED : a.slopeSTD;
        const blankBase = isKED ? a.blankKED : a.blankSTD;
        const seedBase = (isKED ? 1000 : 100) + sIdx * 37 + aIdx * 13;

        let trueConc = 0;
        if (spec.type === 'standard' || spec.type === 'qc') {
          trueConc = spec.nom;
        } else if (spec.type === 'unknown') {
          const baseVal = unknownBaseProfile[a.raw] ?? 5;
          const sampleVar = 0.75 + seededNoise(sIdx * 19 + aIdx * 7) * 0.5;
          trueConc = baseVal * spec.concScale * sampleVar;
        }

        // Polyatomic interference bias in STD mode for Cr, Fe, As on unknowns
        const polyBias = (!isKED && spec.type === 'unknown' && a.polyatomicBiasSTD)
          ? a.polyatomicBiasSTD * spec.concScale
          : 0;

        const reps = [0, 1, 2].map(r => {
          const jitter = (seededNoise(seedBase + r * 5) - 0.5) * (spec.type === 'blank' ? 0.08 : 0.025);
          if (a.isIS) {
            return Math.max(100, blankBase * spec.isDrift * (1 + jitter));
          }
          const signal = (blankBase + (trueConc + polyBias) * slope) * spec.isDrift * (1 + jitter);
          return Math.max(5, signal);
        });

        const avg = reps.reduce((acc, v) => acc + v, 0) / 3;
        const variance = reps.reduce((acc, v) => acc + (v - avg) ** 2, 0) / 2;
        const sd = Math.sqrt(variance);
        const rsd = avg !== 0 ? (sd / Math.abs(avg)) * 100 : null;

        analyteMap[key] = {
          rawCPS: reps,
          rawCPSAvg: avg,
          rawCPSSD: sd,
          rawCPSRSD: rsd,
          extCalConc: a.isIS ? null : Number(((trueConc + polyBias) * (1 + (seededNoise(seedBase + 99) - 0.5) * 0.02)).toFixed(4)),
          extCalUnit: a.unit,
          repConc: null,
          repSD: sd,
          repRSD: rsd,
          nominalConc: (spec.type === 'standard' || spec.type === 'qc') ? spec.nom : null,
          isRecoveryPct: null,
          stdAddConc: null,
          stdAddZeroConc: null,
        };
      });

      const minOffset = sIdx * 3;
      const hrs = 14 + Math.floor(minOffset / 60);
      const mins = String(minOffset % 60).padStart(2, '0');

      return {
        id: `demo-${mode}-${sIdx + 1}`,
        sampleIndex: String(sIdx + 1),
        label: spec.label,
        type: spec.type,
        evaluate: true,
        dilutionFactor: spec.df,
        timestamp: `2/12/2026 ${hrs}:${mins}:12`,
        standardName: spec.type === 'standard' ? spec.label : '',
        amount: null,
        finalQuantity: null,
        analytes: analyteMap,
      };
    });

    return {
      id: `demo-${mode}-${Date.now()}`,
      filename,
      analytes,
      analyteMeta,
      modes: [mode],
      samples,
      standards: samples.filter(x => x.type === 'standard'),
      blanks: samples.filter(x => x.type === 'blank'),
      zeroStds: [],
      qcs: samples.filter(x => x.type === 'qc'),
      unknowns: samples.filter(x => x.type === 'unknown'),
      units,
      calibrationMethod: 'ExtCal',
      sourceFormat: 'xlsx',
      hasRawCPS: true,
    };
  };

  return [makeRun('STD'), makeRun('KED')];
}
