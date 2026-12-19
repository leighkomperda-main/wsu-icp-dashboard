/**
 * Qtegra Studio — Multi-Year & Spatial Transect Study Engine
 *
 * Unifies multiple loaded LabBooks into a clean long-format study table with:
 *  - Auto-inferred Collection Year (from filename, editable by user)
 *  - Auto-matched Site Names (across runs) & Upstream -> Downstream Transect Order
 *  - Realistic 5-Year River Transect Demo Generator (2022–2026, 6 ordered sites)
 */

import { parseAnalyteMeta } from '../parsers/icpParser.js';
import { inferSampleGroup } from '../utils/publicationUtils.js';

/**
 * Extract a 4-digit collection year (2015–2035) from a Qtegra filename.
 */
export function inferRunYear(filename, fallbackIndex = 0) {
  const s = String(filename || '');
  const m = s.match(/(?:^|[^0-9])(20(?:1[5-9]|2\d|3[0-5]))(?:[^0-9]|$)/);
  if (m) return m[1];
  return `Run ${fallbackIndex + 1}`;
}

export function normalizeSiteKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Build or update studyMeta from the currently loaded evaluatedRuns,
 * preserving any user-edited years or custom upstream->downstream site ordering.
 */
export function createDefaultStudyMeta(evaluatedRuns, prevMeta = null) {
  const runYears = { ...(prevMeta?.runYears || {}) };
  (evaluatedRuns || []).forEach((r, idx) => {
    if (!runYears[r.id]) {
      runYears[r.id] = inferRunYear(r.filename, idx);
    }
  });

  // Discover all currently active unknown sites across loaded runs
  const activeSitesMap = new Map();
  (evaluatedRuns || []).forEach(r => {
    (r.unknowns || []).forEach(smp => {
      const displayName = inferSampleGroup(smp.label);
      const siteKey = normalizeSiteKey(displayName);
      if (!activeSitesMap.has(siteKey)) {
        activeSitesMap.set(siteKey, displayName);
      }
    });
  });

  // Preserve user-defined order & position for still-present sites, drop stale renamed keys
  const existingOrder = Array.isArray(prevMeta?.siteOrder)
    ? prevMeta.siteOrder
        .filter(x => activeSitesMap.has(x.siteKey))
        .map(x => ({ ...x, displayName: activeSitesMap.get(x.siteKey) || x.displayName }))
    : [];
  const seen = new Set(existingOrder.map(x => x.siteKey));

  activeSitesMap.forEach((displayName, siteKey) => {
    if (!seen.has(siteKey)) {
      seen.add(siteKey);
      existingOrder.push({ siteKey, displayName, riverKm: null });
    }
  });

  return { runYears, siteOrder: existingOrder };
}

/**
 * Flatten all evaluated unknown samples across all loaded LabBooks into a unified record list.
 */
export function buildUnifiedStudyRecords(evaluatedRuns, studyMeta, concMode = 'active') {
  const records = [];
  if (!evaluatedRuns?.length) return records;

  const siteOrder = studyMeta?.siteOrder || [];
  const siteIndexMap = new Map();
  siteOrder.forEach((s, idx) => siteIndexMap.set(s.siteKey, { ...s, orderIdx: idx }));

  evaluatedRuns.forEach((run, rIdx) => {
    const year = studyMeta?.runYears?.[run.id] || inferRunYear(run.filename, rIdx);
    const modeStr = (run.modes || ['STD']).join('/');

    (run.unknowns || []).forEach(smp => {
      const inferredName = inferSampleGroup(smp.label);
      const siteKey = normalizeSiteKey(inferredName);
      const siteInfo = siteIndexMap.get(siteKey) || {
        siteKey,
        displayName: inferredName,
        orderIdx: 999,
        riverKm: null,
      };

      (run.analytes || []).forEach(iso => {
        if (run.calibrations?.[iso]?.isIS) return;
        const entry = smp.analytes?.[iso];
        if (!entry) return;

        const useOrig = concMode === 'orig_prep' && entry.origSampleConc != null;
        const conc = useOrig ? entry.origSampleConc : entry.activeConc;
        if (conc === null || conc === undefined || isNaN(conc)) return;

        const unit = useOrig ? (entry.origSampleUnit || 'µg/g') : (run.units?.[iso] || 'ppb');
        const baseIsotope = run.analyteMeta?.[iso]?.baseKey || iso;

        records.push({
          runId: run.id,
          runName: run.filename.replace(/\.[^.]+$/, ''),
          year: String(year),
          mode: modeStr,
          sampleId: smp.id,
          sampleLabel: smp.label,
          siteKey,
          siteName: siteInfo.displayName,
          orderIdx: siteInfo.orderIdx,
          riverKm: siteInfo.riverKm,
          baseIsotope,
          isotopeKey: iso,
          conc,
          unit,
          isPass: smp.isPass !== false,
        });
      });
    });
  });

  return records;
}

// ─── 5-Year River Transect Demo Generator (2022–2026, 6 Ordered Sites) ───────

function seededRand(seed) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function generateDemoMultiYearTransect() {
  const analytesSpec = [
    { raw: '23Na',  slope: 28000, blank: 85000,  base: 180,  unit: 'ppb' },
    { raw: '24Mg',  slope: 19500, blank: 14000,  base: 95,   unit: 'ppb' },
    { raw: '39K',   slope: 23000, blank: 120000, base: 42,   unit: 'ppb' },
    { raw: '44Ca',  slope: 4900,  blank: 16000,  base: 260,  unit: 'ppb' },
    { raw: '45Sc',  slope: 0,     blank: 490000, base: 0,    unit: 'ppb', isIS: true },
    { raw: '55Mn',  slope: 37000, blank: 3200,   base: 8.5,  unit: 'ppb' },
    { raw: '56Fe',  slope: 41000, blank: 28000,  base: 32,   unit: 'ppb' },
    { raw: '63Cu',  slope: 29000, blank: 4100,   base: 4.8,  unit: 'ppb' },
    { raw: '66Zn',  slope: 15200, blank: 6500,   base: 14.5, unit: 'ppb' },
    { raw: '75As',  slope: 11800, blank: 1200,   base: 1.9,  unit: 'ppb' },
    { raw: '103Rh', slope: 0,     blank: 880000, base: 0,    unit: 'ppb', isIS: true },
    { raw: '208Pb', slope: 61000, blank: 950,    base: 0.9,  unit: 'ppb' },
  ];

  // Upstream -> Downstream river transect sites
  const transectSites = [
    { label: 'Headwaters',      km: 0,  grad: 0.45 },
    { label: 'Pineview Outlet', km: 4,  grad: 0.78 },
    { label: 'Canyon Bridge',   km: 10, grad: 1.05 },
    { label: 'Mouth of Canyon', km: 16, grad: 1.38 },
    { label: 'Downtown Ogden',  km: 24, grad: 1.92 },
    { label: 'Lower Weber',     km: 32, grad: 2.35 },
  ];

  const years = [2022, 2023, 2024, 2025, 2026];
  const stdConcs = [0.1, 1, 10, 100, 500, 1000];

  return years.map((year, yIdx) => {
    const filename = `Ogden_River_Study_${year}.xlsx`;
    const analytes = analytesSpec.map(a => a.raw);
    const units = {};
    const analyteMeta = {};
    analytesSpec.forEach(a => {
      units[a.raw] = a.unit;
      analyteMeta[a.raw] = parseAnalyteMeta(a.raw, a.unit);
    });

    // Multi-year climate/runoff trend factor (e.g., gradual rise + wet-year dip in 2023)
    const yearFactor = [0.92, 0.84, 1.02, 1.14, 1.26][yIdx];

    const sampleDefs = [
      { label: 'Blank 1', type: 'blank', nom: 0 },
      ...stdConcs.map((c, i) => ({ label: `STD ${i + 1} (${c} ppb)`, type: 'standard', nom: c })),
      { label: 'Blank 2', type: 'blank', nom: 0 },
      ...transectSites.map(site => ({ label: site.label, type: 'unknown', site })),
      { label: 'Blank 3', type: 'blank', nom: 0 },
    ];

    const samples = sampleDefs.map((spec, sIdx) => {
      const analyteMap = {};
      const isDrift = 0.96 + seededRand(yIdx * 101 + sIdx * 17) * 0.08;

      analytesSpec.forEach((a, aIdx) => {
        const seed = yIdx * 1000 + sIdx * 43 + aIdx * 11;
        let trueConc = 0;
        if (spec.type === 'standard') {
          trueConc = spec.nom;
        } else if (spec.type === 'unknown') {
          const siteFactor = spec.site.grad;
          // Urban metals (Cu, Zn, Pb) spike more strongly at Downtown Ogden & Lower Weber
          const urbanBoost = (['63Cu', '66Zn', '208Pb'].includes(a.raw) && spec.site.km >= 24) ? 1.65 : 1.0;
          const jitter = 0.92 + seededRand(seed) * 0.16;
          trueConc = a.base * siteFactor * yearFactor * urbanBoost * jitter;
        }

        const reps = [0, 1, 2].map(r => {
          const noise = (seededRand(seed + r * 7) - 0.5) * (spec.type === 'blank' ? 0.06 : 0.025);
          if (a.isIS) return Math.max(100, a.blank * isDrift * (1 + noise));
          return Math.max(5, (a.blank + trueConc * a.slope) * isDrift * (1 + noise));
        });

        const avg = reps.reduce((acc, v) => acc + v, 0) / 3;
        const sd = Math.sqrt(reps.reduce((acc, v) => acc + (v - avg) ** 2, 0) / 2);
        const rsd = avg !== 0 ? (sd / Math.abs(avg)) * 100 : null;

        analyteMap[a.raw] = {
          rawCPS: reps,
          rawCPSAvg: avg,
          rawCPSSD: sd,
          rawCPSRSD: rsd,
          extCalConc: a.isIS ? null : Number(trueConc.toFixed(3)),
          extCalUnit: a.unit,
          repConc: null,
          repSD: sd,
          repRSD: rsd,
          nominalConc: spec.type === 'standard' ? spec.nom : null,
          isRecoveryPct: null,
          stdAddConc: null,
          stdAddZeroConc: null,
        };
      });

      return {
        id: `transect-${year}-${sIdx + 1}`,
        sampleIndex: String(sIdx + 1),
        label: spec.label,
        type: spec.type,
        evaluate: true,
        dilutionFactor: 1,
        timestamp: `6/15/${year} 10:${String(sIdx * 3).padStart(2, '0')}:00`,
        standardName: spec.type === 'standard' ? spec.label : '',
        amount: null,
        finalQuantity: null,
        analytes: analyteMap,
      };
    });

    return {
      id: `transect-${year}-${Date.now()}-${yIdx}`,
      filename,
      analytes,
      analyteMeta,
      modes: ['STD'],
      samples,
      standards: samples.filter(x => x.type === 'standard'),
      blanks: samples.filter(x => x.type === 'blank'),
      zeroStds: [],
      qcs: [],
      unknowns: samples.filter(x => x.type === 'unknown'),
      units,
      calibrationMethod: 'ExtCal',
      sourceFormat: 'xlsx',
      hasRawCPS: true,
    };
  });
}
