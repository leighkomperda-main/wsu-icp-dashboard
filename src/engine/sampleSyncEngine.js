/**
 * Qtegra Studio — Cross-Run Sample Name Alignment & Sync Engine
 *
 * Pure offline JS helpers to:
 *  - Align sample names side-by-side across multiple uploaded LabBooks
 *  - Spot mismatched / partial sample names (e.g., typos or underscore differences)
 *  - Suggest near-duplicate names to merge in 1 click
 *  - Build atomic non-destructive rename patches across multiple runs
 */

export function normalizeSampleSyncKey(label) {
  return String(label || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function alphaNumSkeleton(label) {
  return String(label || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function levenshtein(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const prev = new Array(t.length + 1);
  const curr = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

/**
 * Align samples across selected evaluated runs by normalized display label.
 */
export function buildCrossRunAlignment(runs, options = {}) {
  const {
    sampleTypes = ['unknown'],
    search = '',
    onlyMismatched = false,
  } = options;

  const targetRuns = (runs || []).filter(Boolean);
  const totalRuns = targetRuns.length;
  const includeAllTypes = !sampleTypes?.length || sampleTypes.includes('all');
  const typeSet = new Set(sampleTypes || ['unknown']);
  const q = String(search || '').trim().toLowerCase();

  const buckets = new Map();
  const order = [];

  targetRuns.forEach(run => {
    (run.samples || []).forEach(smp => {
      if (!includeAllTypes && !typeSet.has(smp.type)) return;
      const key = normalizeSampleSyncKey(smp.label);
      if (!key) return;
      if (!buckets.has(key)) {
        buckets.set(key, {
          key,
          canonicalLabel: smp.label.trim(),
          byRunId: {},
          allSamples: [],
        });
        order.push(key);
      }
      const row = buckets.get(key);
      if (!row.byRunId[run.id]) row.byRunId[run.id] = [];
      row.byRunId[run.id].push(smp);
      row.allSamples.push({ runId: run.id, sample: smp });
    });
  });

  const rows = order.map(key => {
    const row = buckets.get(key);
    const runCount = Object.keys(row.byRunId).length;
    return {
      ...row,
      runCount,
      totalRuns,
      isFullMatch: totalRuns > 0 && runCount === totalRuns,
    };
  });

  return rows.filter(row => {
    if (onlyMismatched && row.isFullMatch) return false;
    if (q) {
      const hitCanonical = row.canonicalLabel.toLowerCase().includes(q);
      const hitOrig = row.allSamples.some(x =>
        (x.sample.originalLabel || '').toLowerCase().includes(q)
      );
      if (!hitCanonical && !hitOrig) return false;
    }
    return true;
  });
}

/**
 * Detect likely near-duplicate sample names across partial/mismatched alignment rows.
 */
export function findSimilarNameSuggestions(alignedRows, maxSuggestions = 8) {
  const rows = (alignedRows || []).filter(r => !r.isFullMatch);
  const suggestions = [];
  const seenPairs = new Set();

  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const pairKey = a.key < b.key ? `${a.key}||${b.key}` : `${b.key}||${a.key}`;
      if (seenPairs.has(pairKey)) continue;

      const skelA = alphaNumSkeleton(a.canonicalLabel);
      const skelB = alphaNumSkeleton(b.canonicalLabel);
      if (!skelA || !skelB) continue;

      let reason = null;
      if (skelA === skelB) {
        reason = 'punctuation / spacing difference';
      } else if (
        Math.min(skelA.length, skelB.length) >= 5 &&
        (skelA.includes(skelB) || skelB.includes(skelA))
      ) {
        reason = 'prefix / abbreviation match';
      } else if (
        Math.min(skelA.length, skelB.length) >= 5 &&
        Math.abs(skelA.length - skelB.length) <= 2 &&
        levenshtein(skelA, skelB) <= 2
      ) {
        reason = 'similar spelling';
      }

      if (!reason) continue;
      seenPairs.add(pairKey);

      // Prefer higher-coverage name, then cleaner name with spaces/longer length
      const suggestedName = a.runCount !== b.runCount
        ? (a.runCount > b.runCount ? a.canonicalLabel : b.canonicalLabel)
        : (a.canonicalLabel.length >= b.canonicalLabel.length ? a.canonicalLabel : b.canonicalLabel);

      suggestions.push({
        id: pairKey,
        rowA: a,
        rowB: b,
        suggestedName,
        reason,
      });

      if (suggestions.length >= maxSuggestions) return suggestions;
    }
  }

  return suggestions;
}

/**
 * Build an atomic `{ [runId]: nextSettings }` patch to rename (or reset if newLabel === null)
 * a set of samples across one or more runs without mutating the original run data.
 */
export function buildRenameBatchPatch(runs, sampleRefs, newLabel) {
  const runMap = new Map((runs || []).map(r => [r.id, r]));
  const refsByRun = new Map();

  (sampleRefs || []).forEach(({ runId, sampleId }) => {
    if (!runMap.has(runId) || !sampleId) return;
    if (!refsByRun.has(runId)) refsByRun.set(runId, []);
    refsByRun.get(runId).push(sampleId);
  });

  const updatesByRunId = {};
  refsByRun.forEach((sampleIds, runId) => {
    const run = runMap.get(runId);
    const s = run.settings || {};
    const nextOverrides = { ...(s.sampleOverrides || {}) };

    sampleIds.forEach(sampleId => {
      const prev = { ...(nextOverrides[sampleId] || {}) };
      if (newLabel === null) {
        delete prev.label;
        if (Object.keys(prev).length === 0) delete nextOverrides[sampleId];
        else nextOverrides[sampleId] = prev;
      } else {
        nextOverrides[sampleId] = { ...prev, label: newLabel };
      }
    });

    updatesByRunId[runId] = {
      ...s,
      sampleOverrides: nextOverrides,
    };
  });

  return updatesByRunId;
}
