import { useState, useEffect, useRef, useMemo } from 'react';
import {
  buildCrossRunAlignment,
  findSimilarNameSuggestions,
  buildRenameBatchPatch,
} from '../engine/sampleSyncEngine';
import { RUN_PALETTE } from '../utils/plotlyTheme';
import InfoTip from './InfoTip';

const SAMPLE_TYPES = [
  { value: 'blank', label: 'BLK (Blank)' },
  { value: 'standard', label: 'STD (Standard)' },
  { value: 'zero_std', label: 'ZERO STD' },
  { value: 'qc', label: 'QC (Check)' },
  { value: 'unknown', label: 'UNKNOWN' },
];

export default function SampleListView({
  evRun,
  allRuns = [],
  onUpdateSettings,
  onUpdateRunSettings,
  onBatchUpdateRunSettings,
  navFocus,
}) {
  const hasMultipleRuns = allRuns.length >= 2;
  const [scopeMode, setScopeMode] = useState('single'); // 'single' | 'multi'
  const [selectedRunIds, setSelectedRunIds] = useState(() => allRuns.map(r => r.id));
  const [multiSubView, setMultiSubView] = useState('sync'); // 'sync' | 'combined'

  // Single-run & shared toolbar state
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [bulkMass, setBulkMass] = useState('0.5');
  const [bulkVol, setBulkVol] = useState('50');
  const [showBulkRename, setShowBulkRename] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');

  // Multi-dataset Name Sync Matrix state
  const [syncTypeFilter, setSyncTypeFilter] = useState('unknown'); // 'unknown' | 'all'
  const [onlyMismatched, setOnlyMismatched] = useState(false);
  const [checkedKeys, setCheckedKeys] = useState([]);
  const [mergeTargetName, setMergeTargetName] = useState('');
  const [draftEdits, setDraftEdits] = useState({}); // { [key]: string }
  const [syncToast, setSyncToast] = useState('');

  const rowRefs = useRef({});
  const prevRunIdsRef = useRef(new Set(allRuns.map(r => r.id)));

  // Keep selectedRunIds synced when runs are added/removed
  useEffect(() => {
    const ids = allRuns.map(r => r.id);
    const idSet = new Set(ids);
    setSelectedRunIds(prev => {
      const kept = prev.filter(id => idSet.has(id));
      const newlyAdded = ids.filter(id => !prevRunIdsRef.current.has(id));
      prevRunIdsRef.current = idSet;
      const merged = Array.from(new Set([...kept, ...newlyAdded]));
      return merged.length ? merged : ids;
    });
    if (allRuns.length < 2 && scopeMode === 'multi') {
      setScopeMode('single');
    }
  }, [allRuns, scopeMode]);

  useEffect(() => {
    if (!navFocus?.sampleId) return;
    setScopeMode('single');
    setFilter('all');
    setSearch('');
    setTimeout(() => {
      const el = rowRefs.current[navFocus.sampleId];
      if (el?.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 60);
  }, [navFocus?.seq]);

  const selectedRuns = useMemo(() => {
    if (!hasMultipleRuns) return evRun ? [evRun] : [];
    const picked = allRuns.filter(r => selectedRunIds.includes(r.id));
    return picked.length ? picked : allRuns;
  }, [allRuns, selectedRunIds, evRun, hasMultipleRuns]);

  const alignedRows = useMemo(() => {
    if (scopeMode !== 'multi') return [];
    return buildCrossRunAlignment(selectedRuns, {
      sampleTypes: syncTypeFilter === 'all' ? ['all'] : ['unknown'],
      search,
      onlyMismatched,
    });
  }, [scopeMode, selectedRuns, syncTypeFilter, search, onlyMismatched]);

  const allUnfilteredAligned = useMemo(() => {
    if (scopeMode !== 'multi') return [];
    return buildCrossRunAlignment(selectedRuns, {
      sampleTypes: syncTypeFilter === 'all' ? ['all'] : ['unknown'],
    });
  }, [scopeMode, selectedRuns, syncTypeFilter]);

  const suggestions = useMemo(
    () => (scopeMode === 'multi' ? findSimilarNameSuggestions(allUnfilteredAligned) : []),
    [scopeMode, allUnfilteredAligned]
  );

  // Keep mergeTargetName seeded from the first checked row
  useEffect(() => {
    if (checkedKeys.length === 0) {
      setMergeTargetName('');
      return;
    }
    const validChecked = checkedKeys.filter(k => allUnfilteredAligned.some(r => r.key === k));
    if (validChecked.length !== checkedKeys.length) {
      setCheckedKeys(validChecked);
    }
    if (validChecked.length > 0 && !mergeTargetName) {
      const best = allUnfilteredAligned
        .filter(r => validChecked.includes(r.key))
        .sort((a, b) => b.runCount - a.runCount)[0];
      if (best) setMergeTargetName(best.canonicalLabel);
    }
  }, [checkedKeys, allUnfilteredAligned, mergeTargetName]);

  if (!evRun) return <div className="empty-box">Open a LabBook to view the Sample List.</div>;

  const flashSync = (msg) => {
    setSyncToast(msg);
    setTimeout(() => setSyncToast(''), 2500);
  };

  const toggleScopeRun = (runId) => {
    setSelectedRunIds(prev => {
      if (prev.includes(runId)) return prev.length > 1 ? prev.filter(id => id !== runId) : prev;
      return [...prev, runId];
    });
  };

  const commitBatchRename = (sampleRefs, newLabel, toastMsg = '') => {
    if (!sampleRefs.length) return;
    const patch = buildRenameBatchPatch(allRuns, sampleRefs, newLabel);
    if (onBatchUpdateRunSettings) {
      onBatchUpdateRunSettings(patch);
    } else if (onUpdateRunSettings) {
      Object.entries(patch).forEach(([rId, nextS]) => onUpdateRunSettings(rId, nextS));
    }
    if (toastMsg) flashSync(toastMsg);
  };

  const updateSampleForRun = (run, sampleId, patch) => {
    const rs = run.settings || {};
    const prev = rs.sampleOverrides?.[sampleId] || {};
    const nextSettings = {
      ...rs,
      sampleOverrides: {
        ...rs.sampleOverrides,
        [sampleId]: { ...prev, ...patch },
      },
    };
    if (run.id === evRun.id && !onUpdateRunSettings) {
      onUpdateSettings(nextSettings);
    } else if (onUpdateRunSettings) {
      onUpdateRunSettings(run.id, nextSettings);
    }
  };

  const resetSampleLabelForRun = (run, sampleId) => {
    commitBatchRename([{ runId: run.id, sampleId }], null);
  };

  const resetAllNamesAcrossRuns = (targetRuns) => {
    const refs = [];
    targetRuns.forEach(r => {
      (r.samples || []).forEach(smp => {
        if (smp.originalLabel && smp.label !== smp.originalLabel) {
          refs.push({ runId: r.id, sampleId: smp.id });
        }
      });
    });
    if (refs.length) commitBatchRename(refs, null, `Restored ${refs.length} sample name(s) to original labels`);
  };

  const handleMergeCheckedRows = () => {
    const cleanTarget = mergeTargetName.trim();
    if (!cleanTarget || checkedKeys.length < 2) return;
    const refs = [];
    allUnfilteredAligned
      .filter(r => checkedKeys.includes(r.key))
      .forEach(r => r.allSamples.forEach(x => refs.push({ runId: x.runId, sampleId: x.sample.id })));
    commitBatchRename(refs, cleanTarget, `Synced ${refs.length} samples across runs → "${cleanTarget}"`);
    setCheckedKeys([]);
    setMergeTargetName('');
  };

  const handleApplySuggestion = (sug) => {
    const refs = [
      ...sug.rowA.allSamples.map(x => ({ runId: x.runId, sampleId: x.sample.id })),
      ...sug.rowB.allSamples.map(x => ({ runId: x.runId, sampleId: x.sample.id })),
    ];
    commitBatchRename(refs, sug.suggestedName, `Merged "${sug.rowA.canonicalLabel}" + "${sug.rowB.canonicalLabel}" → "${sug.suggestedName}"`);
  };

  const commitDraftCell = (draftKey, sampleRefs, fallbackLabel) => {
    const val = draftEdits[draftKey];
    setDraftEdits(prev => {
      const copy = { ...prev };
      delete copy[draftKey];
      return copy;
    });
    if (val === undefined) return;
    const trimmed = val.trim();
    if (!trimmed || trimmed === fallbackLabel) return;
    commitBatchRename(sampleRefs, trimmed);
  };

  // Shared Scope Bar (identical visual language to Publication Studio)
  const scopeBar = hasMultipleRuns ? (
    <div className="q-pub-scope-bar">
      <div className="flex items-center gap-2 wrap">
        <span className="text-muted" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Data Scope:
        </span>
        <div className="seg-group">
          <button
            type="button"
            className={`seg-btn ${scopeMode === 'single' ? 'active' : ''}`}
            onClick={() => setScopeMode('single')}
          >
            Active LabBook
          </button>
          <button
            type="button"
            className={`seg-btn ${scopeMode === 'multi' ? 'active' : ''}`}
            onClick={() => setScopeMode('multi')}
          >
            Multi-Dataset ({selectedRuns.length}/{allRuns.length})
          </button>
        </div>

        {scopeMode === 'multi' && (
          <>
            <div className="flex items-center gap-1 wrap">
              {allRuns.map((r, idx) => {
                const active = selectedRuns.some(x => x.id === r.id);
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
              {selectedRuns.length < allRuns.length && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '1px 6px', fontSize: 10.5 }}
                  onClick={() => setSelectedRunIds(allRuns.map(r => r.id))}
                >
                  All
                </button>
              )}
            </div>

            <div className="seg-group" style={{ marginLeft: 'auto' }}>
              <button
                type="button"
                className={`seg-btn ${multiSubView === 'sync' ? 'active' : ''}`}
                onClick={() => setMultiSubView('sync')}
              >
                Name Sync Matrix
              </button>
              <button
                type="button"
                className={`seg-btn ${multiSubView === 'combined' ? 'active' : ''}`}
                onClick={() => setMultiSubView('combined')}
              >
                Combined Sample Table
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  ) : null;

  /* ═══════════════════════════════════════════════════════════════════════════
     MULTI-DATASET MODE (Name Sync Matrix OR Combined Sample Table)
     ═══════════════════════════════════════════════════════════════════════════ */
  if (scopeMode === 'multi' && hasMultipleRuns) {
    const multiRenamedCount = selectedRuns.reduce(
      (acc, r) => acc + (r.samples || []).filter(smp => smp.originalLabel && smp.label !== smp.originalLabel).length,
      0
    );
    const mismatchedCount = allUnfilteredAligned.filter(r => !r.isFullMatch).length;

    // Combined flat list across selected runs
    const combinedRows = [];
    selectedRuns.forEach((r, rIdx) => {
      const color = RUN_PALETTE[allRuns.findIndex(x => x.id === r.id) % RUN_PALETTE.length];
      (r.samples || []).forEach(smp => {
        if (filter !== 'all' && smp.type !== filter) return;
        if (
          search &&
          !smp.label.toLowerCase().includes(search.toLowerCase()) &&
          !(smp.originalLabel || '').toLowerCase().includes(search.toLowerCase()) &&
          !r.filename.toLowerCase().includes(search.toLowerCase())
        ) return;
        combinedRows.push({ run: r, runColor: color, runIdx: rIdx, smp });
      });
    });

    const applyMultiBulkFindReplace = () => {
      if (!findText) return;
      const updatesByRunId = {};
      combinedRows.forEach(({ run, smp }) => {
        if (!smp.label.includes(findText)) return;
        const nextLabel = smp.label.split(findText).join(replaceText);
        const baseSettings = updatesByRunId[run.id] || run.settings || {};
        updatesByRunId[run.id] = {
          ...baseSettings,
          sampleOverrides: {
            ...(baseSettings.sampleOverrides || {}),
            [smp.id]: { ...(baseSettings.sampleOverrides?.[smp.id] || {}), label: nextLabel },
          },
        };
      });
      if (Object.keys(updatesByRunId).length && onBatchUpdateRunSettings) {
        onBatchUpdateRunSettings(updatesByRunId);
        flashSync(`Applied Find & Replace across ${Object.keys(updatesByRunId).length} dataset(s)`);
      }
    };

    const checkedRows = allUnfilteredAligned.filter(r => checkedKeys.includes(r.key));

    return (
      <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
        {scopeBar}

        <div className="q-view-header">
          <div className="q-view-title">
            {multiSubView === 'sync' ? 'Multi-Dataset Sample Name Sync' : 'Combined Sample List'}
            <span className="badge badge-blue">{selectedRuns.length} datasets</span>
            {multiSubView === 'sync' && (
              <span className={`badge ${mismatchedCount > 0 ? 'badge-warn' : 'badge-pass'}`}>
                {mismatchedCount > 0 ? `${mismatchedCount} partial / mismatched` : 'All names aligned'}
              </span>
            )}
            <span className="badge badge-pass">Non-destructive · auto-saved</span>
          </div>
          <div className="flex items-center gap-2 wrap">
            {syncToast && <span className="badge badge-pass">{syncToast}</span>}
            {multiSubView === 'combined' && (
              <button
                className={`btn btn-sm ${showBulkRename ? 'btn-primary' : ''}`}
                onClick={() => setShowBulkRename(v => !v)}
              >
                Bulk Rename All Runs
              </button>
            )}
            {multiRenamedCount > 0 && (
              <button className="btn btn-sm" onClick={() => resetAllNamesAcrossRuns(selectedRuns)}>
                Reset Names ({multiRenamedCount})
              </button>
            )}
          </div>
        </div>

        {/* Sub-view A: Side-by-Side Name Sync Matrix */}
        {multiSubView === 'sync' ? (
          <>
            <div className="q-view-toolbar">
              <div className="flex items-center gap-2 wrap">
                <div className="seg-group">
                  <button className={`seg-btn ${syncTypeFilter === 'unknown' ? 'active' : ''}`} onClick={() => setSyncTypeFilter('unknown')}>
                    Unknowns Only
                  </button>
                  <button className={`seg-btn ${syncTypeFilter === 'all' ? 'active' : ''}`} onClick={() => setSyncTypeFilter('all')}>
                    All Sample Types
                  </button>
                </div>
                <label className="flex items-center gap-1" style={{ fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={onlyMismatched}
                    onChange={e => setOnlyMismatched(e.target.checked)}
                  />
                  Mismatched / Partial Only ({mismatchedCount})
                </label>
              </div>
              <input
                className="input"
                placeholder="Search current or original name…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ width: 220 }}
              />
            </div>

            {/* Smart Similar-Name Suggestions Banner */}
            {suggestions.length > 0 && (
              <div className="q-sync-banner">
                <span style={{ fontWeight: 700, fontSize: 11.5, whiteSpace: 'nowrap' }}>
                  Suggested Matches to Sync:
                </span>
                <div className="flex wrap gap-2" style={{ flex: 1 }}>
                  {suggestions.map(sug => (
                    <div key={sug.id} className="q-sync-suggestion">
                      <span>
                        <b>{sug.rowA.canonicalLabel}</b> + <b>{sug.rowB.canonicalLabel}</b>
                        <span className="text-muted"> ({sug.reason})</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        style={{ padding: '1px 7px', fontSize: 10.5 }}
                        onClick={() => handleApplySuggestion(sug)}
                      >
                        Merge → {sug.suggestedName}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Merge Checked Rows Action Bar */}
            {checkedRows.length >= 2 && (
              <div className="q-merge-bar">
                <span style={{ fontWeight: 700, fontSize: 12 }}>
                  Merge {checkedRows.length} Checked Rows Into One Name:
                </span>
                <div className="flex items-center gap-1 wrap">
                  {checkedRows.map(r => (
                    <button
                      key={r.key}
                      type="button"
                      className={`q-mg-chip ${mergeTargetName === r.canonicalLabel ? 'active' : ''}`}
                      onClick={() => setMergeTargetName(r.canonicalLabel)}
                      title="Use this name as the synced target"
                    >
                      {r.canonicalLabel}
                    </button>
                  ))}
                </div>
                <input
                  className="input input-xs"
                  style={{ width: 200 }}
                  placeholder="Synced target name…"
                  value={mergeTargetName}
                  onChange={e => setMergeTargetName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleMergeCheckedRows(); }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!mergeTargetName.trim()}
                  onClick={handleMergeCheckedRows}
                >
                  Sync Checked Rows
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => { setCheckedKeys([]); setMergeTargetName(''); }}
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="q-view-scroll" style={{ padding: 0 }}>
              {alignedRows.length === 0 ? (
                <div className="empty-box">
                  {onlyMismatched
                    ? 'All sample names match across the selected datasets!'
                    : 'No matching samples found across the selected datasets.'}
                </div>
              ) : (
                <table className="q-table">
                  <thead>
                    <tr>
                      <th style={{ width: 34, textAlign: 'center' }} title="Check 2+ rows to merge them into a single synced sample name">
                        ✓
                      </th>
                      <th style={{ minWidth: 195 }}>Synced Name (Edit Row)</th>
                      <th style={{ width: 78, textAlign: 'center' }}>Match</th>
                      {selectedRuns.map(r => {
                        const color = RUN_PALETTE[allRuns.findIndex(x => x.id === r.id) % RUN_PALETTE.length];
                        return (
                          <th key={r.id} style={{ minWidth: 185 }}>
                            <span className="flex items-center gap-1">
                              <span className="dot" style={{ background: color }} />
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 165 }} title={r.filename}>
                                {r.filename.replace(/\.[^.]+$/, '')}
                              </span>
                            </span>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {alignedRows.map(row => {
                      const isChecked = checkedKeys.includes(row.key);
                      const rowDraftKey = `row::${row.key}`;
                      const rowDraftVal = draftEdits[rowDraftKey] ?? row.canonicalLabel;
                      const rowRefsList = row.allSamples.map(x => ({ runId: x.runId, sampleId: x.sample.id }));
                      return (
                        <tr key={row.key} className={isChecked ? 'q-row-focus' : ''}>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={e => {
                                if (e.target.checked) setCheckedKeys(prev => [...prev, row.key]);
                                else setCheckedKeys(prev => prev.filter(k => k !== row.key));
                              }}
                              style={{ cursor: 'pointer' }}
                            />
                          </td>
                          <td>
                            <div className="flex items-center gap-1">
                              <input
                                className="input input-xs"
                                style={{ width: '100%', minWidth: 155, fontWeight: 600 }}
                                value={rowDraftVal}
                                onChange={e => setDraftEdits(prev => ({ ...prev, [rowDraftKey]: e.target.value }))}
                                onBlur={() => commitDraftCell(rowDraftKey, rowRefsList, row.canonicalLabel)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                title="Edit and press Enter or click away to rename all matched samples in this row across all selected datasets"
                              />
                            </div>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span className={`badge ${row.isFullMatch ? 'badge-pass' : 'badge-warn'}`}>
                              {row.runCount}/{row.totalRuns}
                            </span>
                          </td>
                          {selectedRuns.map(r => {
                            const matchedSmps = row.byRunId[r.id] || [];
                            if (!matchedSmps.length) {
                              return (
                                <td key={r.id} className="text-muted" style={{ textAlign: 'center', fontSize: 11.5 }}>
                                  —
                                </td>
                              );
                            }
                            return (
                              <td key={r.id} className="q-sync-cell">
                                {matchedSmps.map(smp => {
                                  const cellKey = `cell::${r.id}::${smp.id}`;
                                  const cellVal = draftEdits[cellKey] ?? smp.label;
                                  const wasRenamed = smp.originalLabel && smp.label !== smp.originalLabel;
                                  return (
                                    <div key={smp.id} style={{ marginBottom: matchedSmps.length > 1 ? 4 : 0 }}>
                                      <div className="flex items-center gap-1">
                                        <input
                                          className="input input-xs"
                                          style={{ width: '100%', minWidth: 140 }}
                                          value={cellVal}
                                          onChange={e => setDraftEdits(prev => ({ ...prev, [cellKey]: e.target.value }))}
                                          onBlur={() => commitDraftCell(cellKey, [{ runId: r.id, sampleId: smp.id }], smp.label)}
                                          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                          title="Edit this dataset's sample label (press Enter or click away to apply)"
                                        />
                                        {wasRenamed && (
                                          <button
                                            type="button"
                                            className="btn btn-sm"
                                            style={{ padding: '1px 5px', flexShrink: 0 }}
                                            onClick={() => resetSampleLabelForRun(r, smp.id)}
                                            title={`Restore original Qtegra label: ${smp.originalLabel}`}
                                          >
                                            ↺
                                          </button>
                                        )}
                                      </div>
                                      {wasRenamed && (
                                        <div className="q-rename-orig" title={`Original: ${smp.originalLabel}`}>
                                          Orig: {smp.originalLabel}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </>
        ) : (
          /* Sub-view B: Combined Flat Sample Table Across All Selected Datasets */
          <>
            {showBulkRename && (
              <div className="q-view-toolbar" style={{ background: 'var(--bg-subtle)' }}>
                <div className="flex items-center gap-2 wrap" style={{ fontSize: 12 }}>
                  <strong>Find &amp; Replace Across All Selected Datasets:</strong>
                  <input
                    className="input input-xs"
                    placeholder="Find text (e.g. _2025_dil10x)…"
                    value={findText}
                    onChange={e => setFindText(e.target.value)}
                    style={{ width: 195 }}
                  />
                  <span className="text-muted">→</span>
                  <input
                    className="input input-xs"
                    placeholder="Replace with (leave blank to strip)…"
                    value={replaceText}
                    onChange={e => setReplaceText(e.target.value)}
                    style={{ width: 195 }}
                  />
                  <button className="btn btn-primary btn-sm" onClick={applyMultiBulkFindReplace} disabled={!findText}>
                    Apply to {combinedRows.length} Visible Row(s)
                  </button>
                </div>
              </div>
            )}

            <div className="q-view-toolbar">
              <div className="seg-group">
                {['all', 'blank', 'standard', 'qc', 'unknown', 'zero_std'].map(t => (
                  <button key={t} className={`seg-btn ${filter === t ? 'active' : ''}`} onClick={() => setFilter(t)}>
                    {t === 'all' ? 'All' : t === 'zero_std' ? 'Zero Std' : t.toUpperCase()}
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder="Search sample or dataset…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ width: 220 }}
              />
            </div>

            <div className="q-view-scroll" style={{ padding: 0 }}>
              <table className="q-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 165 }}>Dataset</th>
                    <th style={{ width: 68 }}>Evaluate</th>
                    <th style={{ minWidth: 220 }}>Label</th>
                    <th style={{ width: 140 }}>Sample Type</th>
                    <th className="num" style={{ width: 96 }}>Dilution</th>
                    <th className="num" style={{ width: 92 }}>Mass (g)</th>
                    <th className="num" style={{ width: 98 }}>Digest Vol (mL)</th>
                  </tr>
                </thead>
                <tbody>
                  {combinedRows.map(({ run, runColor, smp }) => (
                    <tr key={`${run.id}::${smp.id}`} className={`row-${smp.type} ${!smp.evaluate ? 'row-excluded' : ''}`}>
                      <td>
                        <span className="flex items-center gap-1" style={{ fontSize: 11.5, fontWeight: 600 }}>
                          <span className="dot" style={{ background: runColor, flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150 }} title={run.filename}>
                            {run.filename.replace(/\.[^.]+$/, '')}
                          </span>
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={smp.evaluate}
                          onChange={e => updateSampleForRun(run, smp.id, { evaluate: e.target.checked })}
                          style={{ cursor: 'pointer' }}
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          <input
                            className="input input-xs"
                            style={{ width: '100%', minWidth: 180 }}
                            value={smp.label}
                            onChange={e => updateSampleForRun(run, smp.id, { label: e.target.value })}
                          />
                          {smp.originalLabel && smp.label !== smp.originalLabel && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '1px 5px', flexShrink: 0 }}
                              onClick={() => resetSampleLabelForRun(run, smp.id)}
                              title={`Restore original Qtegra label: ${smp.originalLabel}`}
                            >
                              ↺
                            </button>
                          )}
                        </div>
                        {smp.originalLabel && smp.label !== smp.originalLabel && (
                          <div className="q-rename-orig" title={`Original: ${smp.originalLabel}`}>
                            Original: {smp.originalLabel}
                          </div>
                        )}
                      </td>
                      <td>
                        <select
                          className="input input-xs"
                          value={smp.type}
                          onChange={e => updateSampleForRun(run, smp.id, { type: e.target.value })}
                          style={{ width: 128 }}
                        >
                          {SAMPLE_TYPES.map(t => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        <input
                          type="number" min="0.001" step="any"
                          className="input input-mono input-xs" style={{ width: 74, textAlign: 'right' }}
                          value={smp.dilutionFactor}
                          onChange={e => {
                            const v = parseFloat(e.target.value);
                            if (!isNaN(v) && v > 0) updateSampleForRun(run, smp.id, { dilutionFactor: v });
                          }}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number" min="0" step="any" placeholder="—"
                          className="input input-mono input-xs" style={{ width: 70, textAlign: 'right' }}
                          value={smp.sampleMassG ?? ''}
                          onChange={e => {
                            const raw = e.target.value;
                            updateSampleForRun(run, smp.id, { sampleMassG: raw === '' ? null : parseFloat(raw) });
                          }}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number" min="0" step="any" placeholder="—"
                          className="input input-mono input-xs" style={{ width: 70, textAlign: 'right' }}
                          value={smp.finalVolMl ?? ''}
                          onChange={e => {
                            const raw = e.target.value;
                            updateSampleForRun(run, smp.id, { finalVolMl: raw === '' ? null : parseFloat(raw) });
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     SINGLE-RUN MODE (Active LabBook — Original Full Sample List)
     ═══════════════════════════════════════════════════════════════════════════ */
  const s = evRun.settings;

  const updateSample = (sampleId, patch) => {
    const prev = s.sampleOverrides?.[sampleId] || {};
    onUpdateSettings({
      ...s,
      sampleOverrides: {
        ...s.sampleOverrides,
        [sampleId]: { ...prev, ...patch },
      },
    });
  };

  const applyBulkDigestion = () => {
    const m = parseFloat(bulkMass);
    const v = parseFloat(bulkVol);
    if (isNaN(m) || m <= 0 || isNaN(v) || v <= 0) return;
    const nextOverrides = { ...(s.sampleOverrides || {}) };
    evRun.samples.forEach(smp => {
      if (smp.type === 'unknown' || smp.type === 'qc') {
        nextOverrides[smp.id] = { ...(nextOverrides[smp.id] || {}), sampleMassG: m, finalVolMl: v };
      }
    });
    onUpdateSettings({ ...s, sampleOverrides: nextOverrides });
  };

  const resetSampleLabel = (sampleId) => {
    const prev = { ...(s.sampleOverrides?.[sampleId] || {}) };
    delete prev.label;
    const nextOverrides = { ...(s.sampleOverrides || {}) };
    if (Object.keys(prev).length === 0) delete nextOverrides[sampleId];
    else nextOverrides[sampleId] = prev;
    onUpdateSettings({ ...s, sampleOverrides: nextOverrides });
  };

  const resetAllNames = () => {
    const nextOverrides = { ...(s.sampleOverrides || {}) };
    Object.keys(nextOverrides).forEach(id => {
      const copy = { ...nextOverrides[id] };
      delete copy.label;
      if (Object.keys(copy).length === 0) delete nextOverrides[id];
      else nextOverrides[id] = copy;
    });
    onUpdateSettings({ ...s, sampleOverrides: nextOverrides });
  };

  const filtered = evRun.samples.filter(smp => {
    if (filter !== 'all' && smp.type !== filter) return false;
    if (search && !smp.label.toLowerCase().includes(search.toLowerCase()) && !(smp.originalLabel || '').toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const applyBulkFindReplace = () => {
    if (!findText) return;
    const nextOverrides = { ...(s.sampleOverrides || {}) };
    filtered.forEach(smp => {
      if (smp.label.includes(findText)) {
        const nextLabel = smp.label.split(findText).join(replaceText);
        nextOverrides[smp.id] = { ...(nextOverrides[smp.id] || {}), label: nextLabel };
      }
    });
    onUpdateSettings({ ...s, sampleOverrides: nextOverrides });
  };

  const resetAll = () => {
    onUpdateSettings({ ...s, sampleOverrides: {} });
  };

  const overrideCount = Object.keys(s.sampleOverrides || {}).length;
  const renamedCount = evRun.samples.filter(smp => smp.originalLabel && smp.label !== smp.originalLabel).length;

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {scopeBar}

      <div className="q-view-header">
        <div className="q-view-title">
          Sample List
          <span className="badge badge-blue">{evRun.evaluatedSamples.length} / {evRun.samples.length} evaluated</span>
          <span className="badge badge-pass" title="Sample renames and edits are stored in your local browser workspace and exported .qstudio.json files — original Qtegra data files are never modified">
            Non-destructive · auto-saved
          </span>
        </div>
        <div className="flex gap-2 items-center wrap">
          <button
            className={`btn btn-sm ${showBulkRename ? 'btn-primary' : ''}`}
            onClick={() => setShowBulkRename(v => !v)}
            title="Find & replace text across visible sample names"
          >
            Bulk Rename
          </button>
          {renamedCount > 0 && (
            <button className="btn btn-sm" onClick={resetAllNames} title="Restore all sample names back to their original Qtegra labels">
              Reset Names ({renamedCount})
            </button>
          )}
          <span className="text-secondary" style={{ fontSize: 11.5 }}>Fill Unknowns Digestion:</span>
          <input
            type="number" step="0.05" className="input input-mono input-xs" style={{ width: 62 }}
            value={bulkMass} onChange={e => setBulkMass(e.target.value)} title="Mass (g)"
          />
          <span className="text-muted" style={{ fontSize: 11 }}>g /</span>
          <input
            type="number" step="5" className="input input-mono input-xs" style={{ width: 62 }}
            value={bulkVol} onChange={e => setBulkVol(e.target.value)} title="Digest Vol (mL)"
          />
          <span className="text-muted" style={{ fontSize: 11 }}>mL</span>
          <button className="btn btn-sm" onClick={applyBulkDigestion}>Apply to Unknowns</button>
          {overrideCount > 0 && (
            <button className="btn btn-sm" onClick={resetAll}>
              Reset All Edits ({overrideCount})
            </button>
          )}
        </div>
      </div>

      {showBulkRename && (
        <div className="q-view-toolbar" style={{ background: 'var(--bg-subtle)' }}>
          <div className="flex items-center gap-2 wrap" style={{ fontSize: 12 }}>
            <strong>Find &amp; Replace in Sample Names:</strong>
            <input
              className="input input-xs"
              placeholder="Find text (e.g. _2025_dil10x)…"
              value={findText}
              onChange={e => setFindText(e.target.value)}
              style={{ width: 195 }}
            />
            <span className="text-muted">→</span>
            <input
              className="input input-xs"
              placeholder="Replace with (leave blank to strip)…"
              value={replaceText}
              onChange={e => setReplaceText(e.target.value)}
              style={{ width: 195 }}
            />
            <button className="btn btn-primary btn-sm" onClick={applyBulkFindReplace} disabled={!findText}>
              Apply to {filtered.length} Visible Row(s)
            </button>
          </div>
        </div>
      )}

      <div className="q-view-toolbar">
        <div className="seg-group">
          {['all', 'blank', 'standard', 'qc', 'unknown', 'zero_std'].map(t => (
            <button key={t} className={`seg-btn ${filter === t ? 'active' : ''}`} onClick={() => setFilter(t)}>
              {t === 'all' ? 'All' : t === 'zero_std' ? 'Zero Std' : t.toUpperCase()}
            </button>
          ))}
        </div>
        <input
          className="input"
          placeholder="Search sample label…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: 210 }}
        />
      </div>

      <div className="q-view-scroll" style={{ padding: 0 }}>
        <table className="q-table">
          <thead>
            <tr>
              <th className="num" style={{ width: 42 }}>#</th>
              <th style={{ width: 72 }}>Evaluate</th>
              <th style={{ minWidth: 210 }}>Label</th>
              <th style={{ width: 140 }}>Sample Type</th>
              <th className="num" style={{ width: 108 }}>
                <span className="flex items-center gap-1" style={{ justifyContent: 'flex-end' }}>
                  Dilution <InfoTip topic="dilution_factor" size={13} />
                </span>
              </th>
              <th className="num" style={{ width: 98 }}>
                <span className="flex items-center gap-1" style={{ justifyContent: 'flex-end' }}>
                  Mass (g) <InfoTip topic="dry_weight" size={13} />
                </span>
              </th>
              <th className="num" style={{ width: 102 }}>Digest Vol (mL)</th>
              {evRun.internalStandards.map(isIso => (
                <th key={isIso} className="num">IS {isIso} (%)</th>
              ))}
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(smp => (
              <tr
                key={smp.id}
                ref={el => { rowRefs.current[smp.id] = el; }}
                className={`row-${smp.type} ${!smp.evaluate ? 'row-excluded' : ''} ${navFocus?.sampleId === smp.id ? 'q-row-focus' : ''}`}
              >
                <td className="num text-muted">{smp.seqIdx + 1}</td>
                <td style={{ textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={smp.evaluate}
                    onChange={e => updateSample(smp.id, { evaluate: e.target.checked })}
                    style={{ cursor: 'pointer' }}
                  />
                </td>
                <td>
                  <div className="flex items-center gap-1">
                    <input
                      className="input input-xs"
                      style={{ width: '100%', minWidth: 180 }}
                      value={smp.label}
                      onChange={e => updateSample(smp.id, { label: e.target.value })}
                      title="Edit display name (non-destructive — original file is never overwritten)"
                    />
                    {smp.originalLabel && smp.label !== smp.originalLabel && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '1px 5px', flexShrink: 0 }}
                        onClick={() => resetSampleLabel(smp.id)}
                        title={`Restore original Qtegra label: ${smp.originalLabel}`}
                      >
                        ↺
                      </button>
                    )}
                  </div>
                  {smp.originalLabel && smp.label !== smp.originalLabel && (
                    <div className="q-rename-orig" title={`Original Qtegra label: ${smp.originalLabel}`}>
                      Original: {smp.originalLabel}
                    </div>
                  )}
                </td>
                <td>
                  <select
                    className="input input-xs"
                    value={smp.type}
                    onChange={e => updateSample(smp.id, { type: e.target.value })}
                    style={{ width: 128 }}
                  >
                    {SAMPLE_TYPES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </td>
                <td className="num">
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    className="input input-mono input-xs"
                    style={{ width: 78, textAlign: 'right' }}
                    value={smp.dilutionFactor}
                    onChange={e => {
                      const v = parseFloat(e.target.value);
                      if (!isNaN(v) && v > 0) updateSample(smp.id, { dilutionFactor: v });
                    }}
                  />
                </td>
                <td className="num">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="—"
                    className="input input-mono input-xs"
                    style={{ width: 74, textAlign: 'right' }}
                    value={smp.sampleMassG ?? ''}
                    onChange={e => {
                      const raw = e.target.value;
                      updateSample(smp.id, { sampleMassG: raw === '' ? null : parseFloat(raw) });
                    }}
                  />
                </td>
                <td className="num">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="—"
                    className="input input-mono input-xs"
                    style={{ width: 74, textAlign: 'right' }}
                    value={smp.finalVolMl ?? ''}
                    onChange={e => {
                      const raw = e.target.value;
                      updateSample(smp.id, { finalVolMl: raw === '' ? null : parseFloat(raw) });
                    }}
                  />
                </td>
                {evRun.internalStandards.map(isIso => {
                  const pct = smp.isRecoveries?.[isIso];
                  const outOfRange = pct != null && (pct < s.qcLimits.isMinPct || pct > s.qcLimits.isMaxPct);
                  return (
                    <td key={isIso} className={`num ${outOfRange ? 'cell-fail' : ''}`}>
                      {pct != null ? `${pct.toFixed(1)}%` : '—'}
                    </td>
                  );
                })}
                <td className="mono text-muted" style={{ fontSize: 11 }}>{smp.timestamp || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
