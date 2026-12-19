/**
 * Qtegra Studio — Plain-English Scientific Glossary, Step-by-Step Math Explainer
 * (with clickable jump-to-source links), and Live Processing Impact Comparator
 */

export const PROCESSING_GLOSSARY = {
  fit_order: {
    title: 'Calibration Fit Order',
    what: 'Chooses the mathematical equation relating concentration (x) to instrument signal (y).',
    when: 'Use Linear for most ICP-MS work. Use Linear thru Zero only if blanks are already subtracted and intercept is negligible. Use Quadratic if high standards slightly curve due to detector saturation.',
    effect: 'Directly changes the calibration curve slope/intercept and back-calculated concentrations.',
  },
  weighting: {
    title: 'Regression Weighting',
    what: 'Controls how much influence low-concentration vs. high-concentration standards have on the curve fit.',
    when: 'Use 1/x or 1/x² when calibrating across 3–5 orders of magnitude (e.g., 0.1 to 1000 ppb) so the 1000 ppb standard does not dominate the fit.',
    effect: 'Improves accuracy and % recovery on low-concentration samples/standards; may slightly shift unweighted R².',
  },
  blank_subtraction: {
    title: 'Blank Subtraction (Calibration or Procedural Digest Blank)',
    what: 'Subtracts the signal (or concentration in .xls) of method blanks or ANY chosen sample(s) in your run (e.g., a microwave-digested nitric acid run blank).',
    when: 'Use Intercept Fit (None) when aqueous calibration blanks match your samples. Use Custom Sample (Unknowns Only) when you ran a procedural/microwave nitric digest blank as an unknown and want to subtract it without distorting aqueous standards.',
    effect: 'Removes blank/reagent background from unknowns & QC (or from all samples & standards if scope is set to All).',
  },
  is_correction: {
    title: 'Internal Standard (IS) Normalization',
    what: 'Normalizes each analyte signal by the recovery ratio of its assigned Internal Standard (e.g., 45Sc or 103Rh) relative to a reference sample.',
    when: 'Keep ON whenever an IS is spiked across all samples. You can normalize against Mean Blanks, First Sample, or ANY specific sample in the run (such as a matrix-matched or nitric digest blank).',
    effect: 'Compensates for matrix suppression and plasma drift (e.g., if IS drops to 80% of the reference sample, analyte signal scales up by 100/80 = 1.25×).',
  },
  conc_source: {
    title: 'Live Quant vs. Qtegra Imported',
    what: 'Switches between concentrations recalculated live by Qtegra Studio and the static numbers originally exported by Thermo Qtegra.',
    when: 'Use Live Quant whenever you edit standards, weighting, IS correction, blank subtraction, or dilution factors.',
    effect: 'Changes displayed concentrations in tables and figures without modifying raw CPS counts.',
  },
  dilution_factor: {
    title: 'Dilution Factor (DF)',
    what: 'Multiplies the instrument-measured vial concentration back to the original undiluted sample concentration.',
    when: 'Enter 10 for a 1:10 dilution (e.g. 1 mL sample diluted to 10 mL).',
    effect: 'Scales Final Conc = Instrument Conc × DF linearly for unknowns and QC samples.',
  },
  dry_weight: {
    title: 'Per-Sample Dry-Weight Digestion (µg/g)',
    what: 'Converts solution concentration (ppb = µg/L) into solid dry-weight concentration (µg/g = mg/kg) using each sample’s exact weighed mass and final digest volume.',
    when: 'Enter Mass (g) and Digest Vol (mL) in Sample List for digested solids (soils, tissues, food, biological samples).',
    effect: 'Computes Dry Weight = Final Conc (ppb) × (Vol mL / 1000) / Mass (g) per sample automatically.',
  },
  sample_prep: {
    title: 'Sample Prep & Back-Calculation to Original Sample',
    what: 'Converts the ICP-MS measured vial concentration (ppb = µg/L) back to the true concentration in your original solid sample (microwave digestion) or diluted liquid.',
    when: 'Use for microwave-digested solids (e.g., 0.5 g sample in 10 mL HNO₃, plus any secondary dilution) or liquid aliquots diluted prior to ICP-MS.',
    effect: 'Solid: C_solid (µg/g) = C_ICP × (V_digest / 1000) × DF / Mass_g. Liquid: C_orig = C_ICP × (V_final / V_aliquot). Uses the ICP vial concentration directly so dilution factors are never double-counted.',
  },
  bec: {
    title: 'BEC (Background Equivalent Concentration)',
    what: 'The apparent concentration corresponding to the calibration blank/background signal (BEC = intercept / slope).',
    when: 'Check BEC to evaluate contamination or polyatomic interferences (KED mode typically lowers BEC dramatically for Cr, Fe, As).',
    effect: 'Lower BEC means cleaner background and more reliable trace quantification.',
  },
  lod: {
    title: 'LoD — Limit of Detection (3σ)',
    what: 'Smallest concentration statistically distinguishable from blank noise: LoD = (3 × SD_blank) / slope.',
    when: 'Values below LoD are flagged <LoD in Concentration Matrix and formatted as <LoD in Publication Tables.',
    effect: 'Depends on blank stability (SD) and instrument sensitivity (slope).',
  },
  loq: {
    title: 'LoQ — Limit of Quantification (10σ)',
    what: 'Smallest concentration quantifiable with acceptable precision: LoQ = (10 × SD_blank) / slope.',
    when: 'Values between LoD and LoQ are detected but carry higher analytical uncertainty.',
    effect: 'Used for reporting thresholds in environmental and analytical chemistry methods.',
  },
  r2: {
    title: 'Coefficient of Determination (R²)',
    what: 'Measures how tightly the calibration standards follow the regression curve (1.0000 = perfect fit).',
    when: 'Typical ICP-MS QC criteria require R² ≥ 0.995 or ≥ 0.999.',
    effect: 'Poor R² signals a contaminated standard, pipetting error, or detector saturation — try excluding an outlier or switching weighting.',
  },
  is_window: {
    title: 'Internal Standard Acceptance Window',
    what: 'Allowed range for IS signal relative to the reference sample (typically 80%–120%).',
    when: 'Samples falling outside this window indicate severe matrix suppression/enhancement or nebulizer blockage.',
    effect: 'Flags affected samples with IS Fail in the Sample List, Concentration Matrix, and QC Scorecard.',
  },
};

function fmtN(v, digits = 3) {
  if (v === null || v === undefined || isNaN(v)) return 'N/A';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-2 && v !== 0)) return v.toExponential(3);
  return v.toFixed(digits);
}

function fmtCPS(v) {
  if (v === null || v === undefined || isNaN(v)) return 'N/A';
  return Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1);
}

/**
 * Build a complete, step-by-step calculation breakdown with plugged-in numbers
 * AND clickable jump-to-source navigation links for any (sample, isotope) cell.
 */
export function buildCellExplanation(evRun, sample, isotope) {
  if (!evRun || !sample || !isotope) return null;
  const entry = sample.analytes?.[isotope];
  const cal = evRun.calibrations?.[isotope];
  const unit = evRun.units?.[isotope] || 'ppb';
  if (!entry) return null;

  const steps = [];
  const isXLS = evRun.hasRawCPS === false;

  if (isXLS) {
    const reps = (entry.repConc || []).filter(v => v !== null && !isNaN(v));
    steps.push({
      stepNo: 1,
      name: 'Pre-Calibrated Replicate Mean (XLS)',
      formula: reps.length ? `mean(Rep 1..${reps.length})` : 'Imported Qtegra Value',
      substituted: reps.length ? `(${reps.map(r => fmtN(r, 2)).join(' + ')}) / ${reps.length}` : 'No individual replicates',
      result: entry.importedConc != null ? `${fmtN(entry.importedConc, 3)} ${unit}` : 'N/A',
      active: true,
      links: [
        { label: 'View Sample', view: 'sample-list', sampleId: sample.id, title: 'Jump to this sample in Sample List' },
      ],
    });

    if (entry.xlsBlankConcSubtracted) {
      const customId = cal?.blankSourceSampleIds?.[0] || null;
      steps.push({
        stepNo: 2,
        name: 'Custom Blank Subtraction',
        formula: 'C_imported − C_blank',
        substituted: `${fmtN(entry.importedConc, 3)} − ${fmtN(entry.xlsBlankConcSubtracted, 3)} [${cal?.blankSourceLabel || 'Custom Blank'}]`,
        result: `${fmtN(entry.activeConc, 3)} ${unit}`,
        active: true,
        links: [
          ...(customId ? [{ label: cal.blankSourceLabel, view: 'concentration', sampleId: customId, isotope, title: 'Jump to the blank sample subtracted here' }] : []),
          { label: 'Blanks & LoD', view: 'blanks-lod', isotope, title: 'Configure blank subtraction' },
        ],
      });
    }

    if (entry.nominalConc != null && entry.recoveryPct != null) {
      steps.push({
        stepNo: steps.length + 1,
        name: 'Standard Recovery vs. Nominal',
        formula: '(Measured / Nominal) × 100%',
        substituted: `(${fmtN(entry.activeConc, 3)} / ${fmtN(entry.nominalConc, 3)}) × 100%`,
        result: `${entry.recoveryPct.toFixed(1)}% (${entry.errorPct >= 0 ? '+' : ''}${entry.errorPct.toFixed(1)}%)`,
        active: true,
        links: [
          { label: 'Standards Setup', view: 'standards', sampleId: sample.id, isotope, title: 'View or edit nominal standard concentrations' },
        ],
      });
    }
  } else {
    // Step 1: Replicate Average
    const reps = (entry.rawCPS || []).filter(v => v !== null && !isNaN(v));
    steps.push({
      stepNo: 1,
      name: 'Replicate Intensity Mean',
      formula: reps.length > 1 ? `mean(${reps.length} reps)` : 'Raw CPS',
      substituted: reps.length > 1
        ? `(${reps.map(fmtCPS).join(' + ')}) / ${reps.length}${entry.rawRSD != null ? `  [RSD ${entry.rawRSD.toFixed(2)}%]` : ''}`
        : `Raw signal = ${fmtCPS(entry.rawCPSAvg)} cps`,
      result: `${fmtCPS(entry.rawCPSAvg)} cps`,
      active: true,
      links: [
        { label: 'View Intensities', view: 'intensities', sampleId: sample.id, isotope, title: 'Jump to Intensities (cps) table for this sample & analyte' },
      ],
    });

    // Step 2: Internal Standard Normalization
    const assignedIS = cal?.assignedIS;
    const isEnabled = Boolean(cal?.useISCorrection && assignedIS);
    const isStat = assignedIS ? evRun.isStats?.[assignedIS] : null;
    const isSampleCps = assignedIS ? sample.analytes?.[assignedIS]?.rawCPSAvg : null;
    const isRecPct = assignedIS ? sample.isRecoveries?.[assignedIS] : null;

    const isLinks = [];
    if (assignedIS) {
      isLinks.push({
        label: `${assignedIS}${isRecPct != null ? `: ${isRecPct.toFixed(1)}%` : ''}`,
        view: 'internal-standards',
        sampleId: sample.id,
        isotope: assignedIS,
        title: `Jump to Internal Standards view at ${sample.label}`,
      });
    }
    if (isEnabled && isStat?.refSampleId) {
      isLinks.push({
        label: `Ref: ${isStat.refSourceLabel}`,
        view: 'intensities',
        sampleId: isStat.refSampleId,
        isotope: assignedIS,
        title: `Jump to the IS reference sample (${isStat.refSourceLabel})`,
      });
    }

    steps.push({
      stepNo: 2,
      name: 'Internal Standard Normalization',
      formula: isEnabled ? 'I_raw × (I_IS,ref / I_IS,sample)' : 'Disabled',
      substituted: isEnabled && isStat?.refCPS != null && isSampleCps != null
        ? `${fmtCPS(entry.rawCPSAvg)} × (${fmtCPS(isStat.refCPS)} / ${fmtCPS(isSampleCps)})  [Ref: ${isStat.refSourceLabel}]`
        : 'Raw intensity passed through unchanged',
      result: `${fmtCPS(entry.isCorrectedCPS)} cps`,
      active: isEnabled,
      links: isLinks,
    });

    // Step 3: Blank Subtraction
    const offset = entry.blankOffsetApplied || 0;
    const blankApplied = offset !== 0;
    const customBlankId = cal?.blankSourceSampleIds?.[0] || null;
    const blankLinks = [];
    if (cal?.blankSubtraction === 'custom_sample' && customBlankId) {
      blankLinks.push({
        label: cal.blankSourceLabel || 'Custom Blank',
        view: 'concentration',
        sampleId: customBlankId,
        isotope,
        title: `Jump to ${cal.blankSourceLabel} in Concentration Matrix`,
      });
    }
    blankLinks.push({
      label: 'Blanks & LoD',
      view: 'blanks-lod',
      isotope,
      title: `Configure blank subtraction & inspect ${isotope} LoD`,
    });

    steps.push({
      stepNo: 3,
      name: 'Blank Subtraction',
      formula: blankApplied ? 'I_IS − Blank_signal' : 'Intercept Fit (None)',
      substituted: blankApplied
        ? `${fmtCPS(entry.isCorrectedCPS)} − ${fmtCPS(offset)}  [${cal?.blankSourceLabel || 'Blank'}${cal?.blankSubtraction === 'custom_sample' ? `, ${cal.blankApplyScope}` : ''}]`
        : cal?.blankSubtraction === 'custom_sample' && cal?.blankApplyScope === 'unknowns'
          ? 'Procedural blank applies to unknowns & QC only (aqueous standard unchanged)'
          : 'Background accounted for in curve intercept (b)',
      result: `${fmtCPS(entry.workingCPS)} cps`,
      active: blankApplied,
      links: blankLinks,
    });

    // Step 4: Calibration Curve Inversion
    const fit = cal?.fit;
    if (fit && entry.workingCPS != null) {
      let formula = '(y − b) / m';
      let substituted = `(${fmtCPS(entry.workingCPS)} − ${fmtN(fit.intercept, 1)}) / ${fmtN(fit.slope, 2)}`;
      if (fit.fitOrder === 'linear_zero') {
        formula = 'y / m';
        substituted = `${fmtCPS(entry.workingCPS)} / ${fmtN(fit.slope, 2)}`;
      } else if (fit.fitOrder === 'quadratic') {
        formula = 'Solve ax² + mx + b = y';
        substituted = `a=${fmtN(fit.a, 2)}, m=${fmtN(fit.slope, 2)}, b=${fmtN(fit.intercept, 1)}`;
      }
      steps.push({
        stepNo: 4,
        name: `Calibration (${fit.fitOrder}, ${fit.weighting})`,
        formula,
        substituted,
        result: `${fmtN(entry.recalcInstConc, 4)} ${unit}`,
        active: true,
        links: [
          {
            label: `Calibration Curve (R²=${fit.r2.toFixed(4)})`,
            view: 'calibration',
            isotope,
            title: `Jump to Calibration Curve for ${isotope}`,
          },
        ],
      });
    } else if (cal?.isIS) {
      steps.push({
        stepNo: 4,
        name: 'Internal Standard Recovery',
        formula: '(I_sample / I_ref) × 100%',
        substituted: isStat?.refCPS ? `(${fmtCPS(entry.rawCPSAvg)} / ${fmtCPS(isStat.refCPS)}) × 100%` : 'Reference IS',
        result: entry.isRecoveryPct != null ? `${entry.isRecoveryPct.toFixed(1)}%` : 'N/A',
        active: true,
        links: [
          { label: 'Internal Standards', view: 'internal-standards', sampleId: sample.id, isotope, title: 'Open Internal Standards view' },
        ],
      });
    }

    // Step 5: Dilution Factor
    const df = sample.dilutionFactor || 1;
    const dfApplied = (sample.type === 'unknown' || sample.type === 'qc') && entry.recalcInstConc != null;
    if (dfApplied) {
      steps.push({
        stepNo: 5,
        name: 'Dilution Factor',
        formula: 'C_inst × DF',
        substituted: `${fmtN(entry.recalcInstConc, 4)} × ${df}`,
        result: `${fmtN(entry.recalcFinalConc, 4)} ${unit}`,
        active: df !== 1,
        links: [
          { label: `DF = ${df}`, view: 'sample-list', sampleId: sample.id, title: `Edit Dilution Factor for ${sample.label} in Sample List` },
        ],
      });
    }
  }

  // Step 6: Original Sample Back-Calculation (Solid Microwave Digestion or Custom Liquid Prep)
  if (sample.prep?.isSolidConfigured && entry.origSampleConc != null) {
    steps.push({
      stepNo: steps.length + 1,
      name: 'Original Solid Back-Calculation',
      formula: 'C_ICP × (V_digest / 1000) × DF / Mass_g',
      substituted: entry.origSampleFormula || `${fmtN(entry.activeConc, 3)} × (${sample.prep.digestVolMl} / 1000) / ${sample.prep.massG} g`,
      result: `${fmtN(entry.origSampleConc, 3)} ${entry.origSampleUnit}`,
      active: true,
      links: [
        {
          label: `Sample Prep (${sample.prep.mass}${sample.prep.massUnit} / ${sample.prep.digestVolMl} mL)`,
          view: 'back-calc',
          sampleId: sample.id,
          isotope,
          title: 'Edit sample mass, digest volume, and dilution in Sample Prep & Back-Calc',
        },
      ],
    });
  }

  return {
    title: `${sample.label} · ${isotope}`,
    concSource: evRun.settings?.concSource || 'recalculated',
    finalDisplay: entry.activeConc != null ? `${fmtN(entry.activeConc, 4)} ${unit}` : (cal?.isIS && entry.isRecoveryPct != null ? `${entry.isRecoveryPct.toFixed(1)}%` : '—'),
    importedDisplay: entry.importedConc != null ? `${fmtN(entry.importedConc, 4)} ${unit}` : null,
    steps,
    flags: entry.flags || [],
  };
}

/**
 * Build a live plugged-in formula explanation for a calibration summary metric (BEC, LoD, LoQ, R²).
 */
export function buildMetricExplanation(metricKey, cal) {
  const base = PROCESSING_GLOSSARY[metricKey] || {};
  if (!cal?.fit) return base;
  const unit = cal.unit || 'ppb';
  let liveCalc = '';
  if (metricKey === 'bec' && cal.bec != null) {
    liveCalc = `BEC = b / m = ${fmtN(cal.fit.intercept, 1)} / ${fmtN(cal.fit.slope, 2)} = ${fmtN(cal.bec, 3)} ${unit}`;
  } else if (metricKey === 'lod' && cal.lod != null) {
    liveCalc = `LoD = (3 × ${fmtN(cal.blankSD, 2)}) / ${fmtN(Math.abs(cal.fit.slope), 2)} = ${fmtN(cal.lod, 3)} ${unit}`;
  } else if (metricKey === 'loq' && cal.loq != null) {
    liveCalc = `LoQ = (10 × ${fmtN(cal.blankSD, 2)}) / ${fmtN(Math.abs(cal.fit.slope), 2)} = ${fmtN(cal.loq, 3)} ${unit}`;
  } else if (metricKey === 'r2') {
    liveCalc = `R² = ${cal.fit.r2.toFixed(5)} across ${cal.fit.n} calibration standards (${cal.fit.fitOrder}, ${cal.fit.weighting})`;
  }
  return { ...base, liveCalc };
}

/**
 * Compare baselineEvaluatedRun vs currentEvaluatedRun to quantify the exact effect
 * of any processing setting change across all samples & analytes.
 */
export function computeRunImpactSummary(baselineRun, currentRun) {
  if (!baselineRun || !currentRun) return null;

  const cellDeltas = {};
  const unknownDeltas = [];
  let changedCells = 0;
  let maxAbsDelta = null;

  currentRun.samples.forEach(curSmp => {
    const baseSmp = baselineRun.samples.find(x => x.id === curSmp.id);
    if (!baseSmp) return;
    cellDeltas[curSmp.id] = {};

    currentRun.analytes.forEach(iso => {
      if (currentRun.calibrations?.[iso]?.isIS) return;
      const before = baseSmp.analytes?.[iso]?.activeConc ?? null;
      const after = curSmp.analytes?.[iso]?.activeConc ?? null;
      if (before === null || after === null || isNaN(before) || isNaN(after)) return;

      const deltaPct = Math.abs(before) > 1e-9
        ? ((after - before) / Math.abs(before)) * 100
        : (Math.abs(after - before) > 1e-9 ? 100 : 0);

      cellDeltas[curSmp.id][iso] = { before, after, deltaPct };

      if (curSmp.evaluate && curSmp.type === 'unknown') {
        unknownDeltas.push(deltaPct);
        if (Math.abs(deltaPct) >= 0.1) changedCells++;
        if (!maxAbsDelta || Math.abs(deltaPct) > Math.abs(maxAbsDelta.deltaPct)) {
          maxAbsDelta = {
            sampleLabel: curSmp.label,
            isotope: iso,
            before,
            after,
            deltaPct,
          };
        }
      }
    });
  });

  unknownDeltas.sort((a, b) => a - b);
  const medianDeltaPct = unknownDeltas.length
    ? unknownDeltas[Math.floor(unknownDeltas.length / 2)]
    : 0;

  const avgR2Before = baselineRun.qcSummary?.avgR2 ?? null;
  const avgR2After = currentRun.qcSummary?.avgR2 ?? null;
  const stdPassBefore = baselineRun.qcSummary?.stdPassCount ?? 0;
  const stdPassAfter = currentRun.qcSummary?.stdPassCount ?? 0;
  const stdTotal = currentRun.qcSummary?.stdTotal ?? 0;

  const hasDiff =
    changedCells > 0 ||
    stdPassBefore !== stdPassAfter ||
    (avgR2Before != null && avgR2After != null && Math.abs(avgR2After - avgR2Before) > 1e-6);

  return {
    hasDiff,
    changedCells,
    medianDeltaPct,
    maxAbsDelta,
    avgR2Before,
    avgR2After,
    stdPassBefore,
    stdPassAfter,
    stdTotal,
    cellDeltas,
  };
}
