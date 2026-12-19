/**
 * Qtegra Studio — Offline Plain-English ICP-MS Query Parser & Executor (Zero LLM)
 *
 * Translates natural-language chemistry questions into deterministic chart/answer specs:
 *  - Single-site multi-year time series ("magnesium at Pineview Outlet across 5 years")
 *  - Spatial river transect per year ("across all sites in the transect per year")
 *  - Compound multi-chart queries (both side-by-side in one prompt!)
 *  - Multi-element comparisons, Element-vs-Element correlations, and Ranking/Threshold Q&A
 */

import { computeGroupStats } from '../utils/publicationUtils.js';
import { fitCalibration } from './icpEngine.js';

const ELEMENT_SYNONYMS = {
  Li: ['lithium', 'li'],
  Be: ['beryllium', 'be'],
  B:  ['boron'],
  Na: ['sodium', 'na'],
  Mg: ['magnesium', 'mg'],
  Al: ['aluminum', 'aluminium', 'al'],
  Si: ['silicon', 'si'],
  P:  ['phosphorus', 'phosphorous'],
  S:  ['sulfur', 'sulphur'],
  K:  ['potassium'],
  Ca: ['calcium', 'ca'],
  Sc: ['scandium', 'sc'],
  Ti: ['titanium', 'ti'],
  V:  ['vanadium'],
  Cr: ['chromium', 'chrome', 'cr'],
  Mn: ['manganese', 'mn'],
  Fe: ['iron', 'fe'],
  Co: ['cobalt', 'co'],
  Ni: ['nickel', 'ni'],
  Cu: ['copper', 'cu'],
  Zn: ['zinc', 'zn'],
  As: ['arsenic'],
  Se: ['selenium', 'se'],
  Sr: ['strontium', 'sr'],
  Mo: ['molybdenum', 'mo'],
  Ag: ['silver', 'ag'],
  Cd: ['cadmium', 'cd'],
  Sn: ['tin', 'sn'],
  Sb: ['antimony', 'sb'],
  Ba: ['barium', 'ba'],
  Hg: ['mercury', 'hg'],
  Pb: ['lead', 'pb'],
  U:  ['uranium'],
  Th: ['thorium', 'th'],
};

const PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#492365', '#111827'];

function extractElementSymbol(baseIso) {
  const m = String(baseIso || '').match(/^\d+([A-Za-z]+)/);
  return m ? m[1] : baseIso;
}

/**
 * Parse a plain-English user query against the currently loaded study context.
 */
export function parseNaturalQuery(queryText, ctx) {
  const q = String(queryText || '').trim();
  const qLower = q.toLowerCase();
  const { baseIsotopes = [], sites = [], years = [] } = ctx || {};

  // 1. Match analytes (explicit isotope key like "24Mg" OR element name like "magnesium" / "mg")
  const matchedAnalytes = [];
  const seenAnalytes = new Set();

  // Pass A: exact baseIsotope mentions (e.g. "24mg", "208pb")
  baseIsotopes.forEach(iso => {
    const escaped = iso.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(qLower)) {
      if (!seenAnalytes.has(iso)) {
        seenAnalytes.add(iso);
        matchedAnalytes.push(iso);
      }
    }
  });

  // Pass B: element full names & symbols (e.g. "magnesium", "lead", "cu")
  Object.entries(ELEMENT_SYNONYMS).forEach(([sym, words]) => {
    const hit = words.some(w => new RegExp(`\\b${w}\\b`, 'i').test(qLower));
    if (!hit) return;
    // Pick the primary matching baseIsotope in the loaded runs
    const matchingIso = baseIsotopes.find(iso => extractElementSymbol(iso).toLowerCase() === sym.toLowerCase());
    if (matchingIso && !seenAnalytes.has(matchingIso)) {
      seenAnalytes.add(matchingIso);
      matchedAnalytes.push(matchingIso);
    }
  });

  const analytes = matchedAnalytes.length ? matchedAnalytes : (baseIsotopes.length ? [baseIsotopes[0]] : []);

  // 2. Match specific sites mentioned in prompt
  const matchedSites = [];
  sites.forEach(s => {
    const nameLower = s.displayName.toLowerCase();
    if (qLower.includes(nameLower)) {
      matchedSites.push(s.siteKey);
    } else {
      // Partial multi-word token match (e.g., "pineview" -> "Pineview Outlet", "downtown" -> "Downtown Ogden")
      const tokens = nameLower.split(/\s+/).filter(t => t.length >= 4 && !['river', 'water', 'sample', 'spring', 'site', 'lower', 'upper'].includes(t));
      if (tokens.some(t => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(qLower))) {
        matchedSites.push(s.siteKey);
      }
    }
  });

  // 3. Match explicit years mentioned
  const yearMatches = q.match(/\b(20(?:1[5-9]|2\d|3[0-5]))\b/g) || [];
  const selectedYears = yearMatches.length
    ? years.filter(y => yearMatches.includes(String(y)))
    : [...years];

  // 4. Detect chart style & modifiers
  let chartStyle = 'auto';
  if (/\bheatmap\b/i.test(qLower)) chartStyle = 'heatmap';
  else if (/\bscatter\b|\bcorrelat|\bvs\.?\b|\bversus\b|\bagainst\b/i.test(qLower)) chartStyle = 'scatter';
  else if (/\bbox\b|\bwhisker\b/i.test(qLower)) chartStyle = 'box';
  else if (/\bbar\b/i.test(qLower)) chartStyle = 'bar';
  else if (/\bline\b|\btrend\b|\btransect\b|\btraverse\b/i.test(qLower)) chartStyle = 'line';

  const logY = /\blog\b|\blog\s*scale\b|\blog10\b/i.test(qLower);
  const useOrigPrep = /\b(solid|dry\s*weight|µg\/g|ug\/g|mg\/kg|original\s+sample)\b/i.test(qLower);

  // Optional threshold (e.g. "above 50 ppb", "over 100")
  const threshMatch = qLower.match(/(?:above|over|exceed\w*|greater than|>)\s*(\d+(?:\.\d+)?)/);
  const threshold = threshMatch ? parseFloat(threshMatch[1]) : null;

  // 5. Determine analytical task(s) — supports compound queries (2 charts!)
  const wantsTime = /\b(year|years|over time|annual|trend|collection|temporal|history)\b/i.test(qLower);
  const wantsTransect = /\b(transect|traverse|all sites|across sites|across all|along the river|per year|by year|each year|upstream|downstream|spatial)\b/i.test(qLower);
  const wantsSingleSite = matchedSites.length === 1 || /\b(this one site|one site|single site)\b/i.test(qLower);
  const wantsRanking = /\b(highest|lowest|max|maximum|min|minimum|top|which site|most|least|exceed|above|average|mean|summary)\b/i.test(qLower);
  const wantsCorr = chartStyle === 'scatter' && analytes.length >= 2;

  const focusSiteKey = matchedSites[0] || sites[0]?.siteKey || null;
  const tasks = [];

  if (wantsCorr) {
    tasks.push('element_correlation');
  } else if (chartStyle === 'heatmap') {
    tasks.push('heatmap');
  } else {
    // Compound check: e.g. "magnesium across Pineview Outlet across 5 years AND across all sites in the transect per year"
    if (wantsSingleSite && wantsTime && years.length >= 2 && focusSiteKey) {
      tasks.push('site_over_years');
    }
    if (wantsTransect) {
      const multiElementSiteCompare = analytes.length >= 2 && !wantsTime && !/\b(per year|by year|each year)\b/i.test(qLower);
      tasks.push(years.length >= 2 && !multiElementSiteCompare ? 'transect_by_year' : 'elements_by_site');
    }
    if (wantsRanking && tasks.length === 0) {
      tasks.push('ranking_summary');
    }
    if (tasks.length === 0) {
      if (analytes.length >= 2) {
        tasks.push('elements_by_site');
      } else if (years.length >= 2) {
        tasks.push('transect_by_year');
      } else {
        tasks.push('elements_by_site');
      }
    }
  }

  return {
    rawQuery: q,
    analytes,
    focusSiteKey,
    matchedSites,
    years: selectedYears.length ? selectedYears : [...years],
    chartStyle,
    logY,
    useOrigPrep,
    threshold,
    tasks,
  };
}

/**
 * Deterministically execute a parsed query plan against unified study records.
 */
export function executeQueryPlan(plan, records, studyMeta) {
  if (!plan || !records?.length) {
    return { answerSentences: ['No matching concentration data found for the current query.'], charts: [], table: { headers: [], rows: [] } };
  }

  const orderedSites = studyMeta?.siteOrder || [];
  const primaryIso = plan.analytes[0];
  const years = [...plan.years].sort();
  const charts = [];
  const answerSentences = [];
  let table = { headers: [], rows: [] };

  const filterRecs = (iso, siteKey = null, yr = null) =>
    records.filter(r =>
      r.baseIsotope === iso &&
      (siteKey === null || r.siteKey === siteKey) &&
      (yr === null || r.year === String(yr)) &&
      years.includes(r.year)
    );

  const unitFor = (iso) => {
    const sampleRec = records.find(r => r.baseIsotope === iso);
    return sampleRec?.unit || 'ppb';
  };

  // ── Task 1: Single Site Over Years ──
  if (plan.tasks.includes('site_over_years') && plan.focusSiteKey) {
    const siteInfo = orderedSites.find(s => s.siteKey === plan.focusSiteKey);
    const siteLabel = siteInfo?.displayName || plan.focusSiteKey;
    const unit = unitFor(primaryIso);
    const useBar = plan.chartStyle === 'bar';

    const xs = [];
    const ys = [];
    const errs = [];
    years.forEach(yr => {
      const vals = filterRecs(primaryIso, plan.focusSiteKey, yr).map(r => r.conc);
      const st = computeGroupStats(vals);
      if (st.n > 0) {
        xs.push(String(yr));
        ys.push(st.mean);
        errs.push(st.sd || 0);
      }
    });

    if (ys.length >= 2) {
      const pctChange = ys[0] !== 0 ? ((ys[ys.length - 1] - ys[0]) / Math.abs(ys[0])) * 100 : 0;
      const maxVal = Math.max(...ys);
      const maxYr = xs[ys.indexOf(maxVal)];
      answerSentences.push(
        `At ${siteLabel}, ${primaryIso} changed ${pctChange >= 0 ? '+' : ''}${pctChange.toFixed(1)}% from ${xs[0]} (${ys[0].toFixed(2)} ${unit}) to ${xs[xs.length - 1]} (${ys[ys.length - 1].toFixed(2)} ${unit}), peaking in ${maxYr} (${maxVal.toFixed(2)} ${unit}).`
      );
    } else if (ys.length === 1) {
      answerSentences.push(`At ${siteLabel}, ${primaryIso} in ${xs[0]} was ${ys[0].toFixed(2)} ${unit}.`);
    }

    charts.push({
      id: 'site_over_years',
      title: `${primaryIso} at ${siteLabel} Across Collection Years`,
      subtitle: `${xs.length} years · ${unit}`,
      xTitle: 'Collection Year',
      yTitle: `${primaryIso} (${unit})`,
      logY: plan.logY,
      traces: [{
        x: xs,
        y: ys,
        error_y: errs.some(e => e > 0) ? { type: 'data', array: errs, visible: true } : undefined,
        type: useBar ? 'bar' : 'scatter',
        mode: useBar ? undefined : 'lines+markers',
        name: siteLabel,
        line: { color: PALETTE[0], width: 2.5 },
        marker: { color: PALETTE[0], size: 9, line: { color: '#fff', width: 1.5 } },
        hovertemplate: `<b>${siteLabel} (%{x})</b><br>${primaryIso}: %{y:.3f} ${unit}<extra></extra>`,
      }],
    });

    table = {
      headers: ['Site', 'Year', `${primaryIso} (${unit})`],
      rows: xs.map((yr, i) => [siteLabel, yr, ys[i].toFixed(3)]),
    };
  }

  // ── Task 2: Spatial River Transect per Year ──
  if (plan.tasks.includes('transect_by_year')) {
    const unit = unitFor(primaryIso);
    const useBar = plan.chartStyle === 'bar';
    const xLabels = orderedSites.map(s => s.riverKm != null ? `${s.displayName} (${s.riverKm} km)` : s.displayName);

    const traces = years.map((yr, yIdx) => {
      const color = PALETTE[yIdx % PALETTE.length];
      const ys = [];
      const errs = [];
      orderedSites.forEach(site => {
        const vals = filterRecs(primaryIso, site.siteKey, yr).map(r => r.conc);
        const st = computeGroupStats(vals);
        ys.push(st.mean);
        errs.push(st.sd || 0);
      });
      return {
        x: xLabels,
        y: ys,
        error_y: errs.some(e => e > 0) ? { type: 'data', array: errs, visible: true } : undefined,
        type: useBar ? 'bar' : 'scatter',
        mode: useBar ? undefined : 'lines+markers',
        name: String(yr),
        line: { color, width: 2.2 },
        marker: { color, size: 8, line: { color: '#fff', width: 1.2 } },
        hovertemplate: `<b>%{x} · ${yr}</b><br>${primaryIso}: %{y:.3f} ${unit}<extra></extra>`,
      };
    });

    // Compute upstream -> downstream summary
    const latestYr = years[years.length - 1];
    const latestVals = orderedSites.map(s => ({
      site: s.displayName,
      val: computeGroupStats(filterRecs(primaryIso, s.siteKey, latestYr).map(r => r.conc)).mean,
    })).filter(x => x.val != null);

    if (latestVals.length >= 2) {
      const maxPt = latestVals.reduce((a, b) => (b.val > a.val ? b : a));
      const minPt = latestVals.reduce((a, b) => (b.val < a.val ? b : a));
      answerSentences.push(
        `Across all ${orderedSites.length} sites in ${latestYr}, ${primaryIso} ranged from ${minPt.val.toFixed(2)} ${unit} (${minPt.site}) to ${maxPt.val.toFixed(2)} ${unit} (${maxPt.site}).`
      );
    }

    charts.push({
      id: 'transect_by_year',
      title: `${primaryIso} Across Sites by Year`,
      subtitle: `${orderedSites.length} sites · ${years.length} years`,
      xTitle: 'Site',
      yTitle: `${primaryIso} (${unit})`,
      logY: plan.logY,
      barmode: useBar ? 'group' : undefined,
      traces,
    });

    table = {
      headers: ['Site', ...years.map(y => `${y} (${unit})`)],
      rows: orderedSites.map(site => [
        site.displayName,
        ...years.map(yr => {
          const st = computeGroupStats(filterRecs(primaryIso, site.siteKey, yr).map(r => r.conc));
          return st.mean != null ? st.mean.toFixed(3) : '—';
        }),
      ]),
    };
  }

  // ── Task 3: Element Correlation Scatter ──
  if (plan.tasks.includes('element_correlation') && plan.analytes.length >= 2) {
    const isoX = plan.analytes[0];
    const isoY = plan.analytes[1];
    const uX = unitFor(isoX);
    const uY = unitFor(isoY);

    const pts = [];
    const byKey = new Map();
    records.filter(r => years.includes(r.year) && (r.baseIsotope === isoX || r.baseIsotope === isoY)).forEach(r => {
      const k = `${r.runId}::${r.sampleId}`;
      if (!byKey.has(k)) byKey.set(k, { label: `${r.siteName} (${r.year})` });
      if (r.baseIsotope === isoX) byKey.get(k).x = r.conc;
      if (r.baseIsotope === isoY) byKey.get(k).y = r.conc;
    });
    byKey.forEach(p => { if (p.x != null && p.y != null) pts.push(p); });

    const fit = pts.length >= 2 ? fitCalibration(pts, 'linear', 'none') : null;
    if (fit) {
      answerSentences.push(
        `${isoY} vs. ${isoX} across ${pts.length} samples: ${fit.equationStr} (R² = ${fit.r2.toFixed(4)}).`
      );
    }

    const traces = [{
      x: pts.map(p => p.x),
      y: pts.map(p => p.y),
      text: pts.map(p => p.label),
      type: 'scatter',
      mode: 'markers',
      name: 'Samples',
      marker: { color: PALETTE[0], size: 8, line: { color: '#fff', width: 1 } },
      hovertemplate: `<b>%{text}</b><br>${isoX}: %{x:.3f} ${uX}<br>${isoY}: %{y:.3f} ${uY}<extra></extra>`,
    }];
    if (fit) {
      const minX = Math.min(...pts.map(p => p.x));
      const maxX = Math.max(...pts.map(p => p.x));
      traces.push({
        x: [minX, maxX],
        y: [fit.predictY(minX), fit.predictY(maxX)],
        type: 'scatter',
        mode: 'lines',
        name: `Linear Fit (R²=${fit.r2.toFixed(4)})`,
        line: { color: PALETTE[1], width: 2 },
      });
    }

    charts.push({
      id: 'element_correlation',
      title: `${isoY} vs. ${isoX} Correlation`,
      subtitle: fit ? `${fit.equationStr} · R² = ${fit.r2.toFixed(4)}` : `${pts.length} samples`,
      xTitle: `${isoX} (${uX})`,
      yTitle: `${isoY} (${uY})`,
      logY: plan.logY,
      traces,
    });

    table = {
      headers: ['Sample (Year)', `${isoX} (${uX})`, `${isoY} (${uY})`],
      rows: pts.map(p => [p.label, p.x.toFixed(3), p.y.toFixed(3)]),
    };
  }

  // ── Task 4: Heatmap ──
  if (plan.tasks.includes('heatmap')) {
    const isos = plan.analytes.length >= 2 ? plan.analytes : Array.from(new Set(records.map(r => r.baseIsotope))).slice(0, 8);
    const yLabels = orderedSites.map(s => s.displayName);
    const z = orderedSites.map(site =>
      isos.map(iso => {
        const st = computeGroupStats(filterRecs(iso, site.siteKey).map(r => r.conc));
        return st.mean != null && st.mean > 0 ? Math.log10(st.mean) : null;
      })
    );

    answerSentences.push(`Log₁₀ multi-element heatmap across ${orderedSites.length} sites and ${isos.length} analytes.`);
    charts.push({
      id: 'heatmap',
      title: 'Multi-Element Concentration Heatmap (Log₁₀)',
      subtitle: `${orderedSites.length} sites × ${isos.length} analytes`,
      xTitle: 'Analyte',
      yTitle: 'Site',
      isHeatmap: true,
      traces: [{
        x: isos,
        y: yLabels,
        z,
        type: 'heatmap',
        colorscale: 'Viridis',
        colorbar: { title: { text: 'log₁₀(conc)' } },
      }],
    });
    table = {
      headers: ['Site', ...isos],
      rows: orderedSites.map(site => [
        site.displayName,
        ...isos.map(iso => {
          const st = computeGroupStats(filterRecs(iso, site.siteKey).map(r => r.conc));
          return st.mean != null ? st.mean.toFixed(3) : '—';
        }),
      ]),
    };
  }

  // ── Task 5: Ranking / Threshold Summary OR Multi-Element Comparison Across Sites ──
  if (plan.tasks.includes('ranking_summary') || plan.tasks.includes('elements_by_site')) {
    const isRanking = plan.tasks.includes('ranking_summary');
    const isos = plan.analytes;
    const unit = unitFor(primaryIso);

    if (isRanking) {
      const ranked = orderedSites.map(site => {
        const vals = filterRecs(primaryIso, site.siteKey).map(r => r.conc);
        const st = computeGroupStats(vals);
        return { site: site.displayName, mean: st.mean, sd: st.sd, max: st.max, n: st.n };
      }).filter(x => x.mean != null).sort((a, b) => b.mean - a.mean);

      if (ranked.length) {
        const top = ranked[0];
        const low = ranked[ranked.length - 1];
        answerSentences.push(
          `Highest mean ${primaryIso}: ${top.site} (${top.mean.toFixed(2)} ${unit}). Lowest: ${low.site} (${low.mean.toFixed(2)} ${unit}).`
        );
        if (plan.threshold != null) {
          const exceeding = ranked.filter(r => r.mean > plan.threshold);
          answerSentences.push(
            `${exceeding.length} of ${ranked.length} sites exceed ${plan.threshold} ${unit}: ${exceeding.map(e => e.site).join(', ') || 'None'}.`
          );
        }
      }

      charts.push({
        id: 'ranking_summary',
        title: `${primaryIso} Ranked by Site (Highest → Lowest)`,
        subtitle: plan.threshold != null ? `Threshold: ${plan.threshold} ${unit}` : `Mean across ${years.length} year(s)`,
        xTitle: 'Site',
        yTitle: `${primaryIso} (${unit})`,
        logY: plan.logY,
        traces: [{
          x: ranked.map(r => r.site),
          y: ranked.map(r => r.mean),
          error_y: ranked.some(r => r.sd > 0) ? { type: 'data', array: ranked.map(r => r.sd || 0), visible: true } : undefined,
          type: 'bar',
          marker: {
            color: ranked.map(r => (plan.threshold != null && r.mean > plan.threshold ? '#dc2626' : PALETTE[0])),
          },
          name: primaryIso,
        }],
      });

      table = {
        headers: ['Rank', 'Site', `Mean ${primaryIso} (${unit})`, 'SD', 'n'],
        rows: ranked.map((r, i) => [String(i + 1), r.site, r.mean.toFixed(3), (r.sd || 0).toFixed(3), String(r.n)]),
      };
    } else {
      // Multi-element comparison across sites
      const useLine = plan.chartStyle === 'line';
      const traces = isos.map((iso, idx) => {
        const color = PALETTE[idx % PALETTE.length];
        const ys = [];
        const errs = [];
        orderedSites.forEach(site => {
          const st = computeGroupStats(filterRecs(iso, site.siteKey).map(r => r.conc));
          ys.push(st.mean);
          errs.push(st.sd || 0);
        });
        return {
          x: orderedSites.map(s => s.displayName),
          y: ys,
          error_y: errs.some(e => e > 0) ? { type: 'data', array: errs, visible: true } : undefined,
          type: useLine ? 'scatter' : 'bar',
          mode: useLine ? 'lines+markers' : undefined,
          name: iso,
          marker: { color },
          line: { color, width: 2 },
        };
      });

      answerSentences.push(`Comparing ${isos.join(', ')} across ${orderedSites.length} ordered sites.`);
      charts.push({
        id: 'elements_by_site',
        title: `${isos.join(' & ')} Across Sites`,
        subtitle: `Mean across ${years.length} year(s) · ${unit}`,
        xTitle: 'Site',
        yTitle: `Concentration (${unit})`,
        logY: plan.logY,
        barmode: 'group',
        traces,
      });

      table = {
        headers: ['Site', ...isos.map(iso => `${iso} (${unitFor(iso)})`)],
        rows: orderedSites.map(site => [
          site.displayName,
          ...isos.map(iso => {
            const st = computeGroupStats(filterRecs(iso, site.siteKey).map(r => r.conc));
            return st.mean != null ? st.mean.toFixed(3) : '—';
          }),
        ]),
      };
    }
  }

  return { answerSentences, charts, table };
}
