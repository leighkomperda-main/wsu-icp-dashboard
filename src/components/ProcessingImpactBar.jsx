import InfoTip from './InfoTip';

/**
 * Interactive Live Processing Pipeline Strip + Before/After Impact Preview
 * Supports choosing ANY sample in the run as the IS normalization reference
 * and/or custom procedural blank subtraction source (e.g. microwave nitric digest blank).
 */
export default function ProcessingImpactBar({
  evRun,
  onUpdateSettings,
  impactSummary,
  showDeltas,
  onToggleShowDeltas,
  onPinBaseline,
  onUndo,
  canUndo,
}) {
  if (!evRun) return null;
  const s = evRun.settings;
  const hasRaw = evRun.hasRawCPS !== false;
  const hasIS = (s.internalStandards || []).length > 0;
  const allSamples = evRun.samples || [];

  // Encode IS reference dropdown value: 'mean_blank' | 'first_sample' | 'sample:<id>'
  const isRefValue = s.isRefMode === 'custom_sample' && s.isRefSampleId
    ? `sample:${s.isRefSampleId}`
    : (s.isRefMode || 'mean_blank');

  const handleISRefChange = (val) => {
    if (val.startsWith('sample:')) {
      onUpdateSettings({ ...s, isRefMode: 'custom_sample', isRefSampleId: val.slice(7) });
    } else {
      onUpdateSettings({ ...s, isRefMode: val, isRefSampleId: null });
    }
  };

  const handleBlankModeChange = (mode) => {
    if (mode === 'custom_sample') {
      const existing = s.blankSampleIds?.length ? s.blankSampleIds : [];
      const fallbackId = existing[0] || evRun.blanks?.[0]?.id || allSamples[0]?.id || null;
      onUpdateSettings({
        ...s,
        blankSubtraction: 'custom_sample',
        blankSampleIds: fallbackId ? [fallbackId] : [],
      });
    } else {
      onUpdateSettings({ ...s, blankSubtraction: mode });
    }
  };

  const selectedCustomBlankId = s.blankSampleIds?.[0] || '';

  return (
    <div className="q-pipeline-bar">
      {/* Left: Live Processing Controls */}
      <div className="q-pipeline-controls">
        <span className="q-pipeline-label">Pipeline:</span>

        {/* IS Normalization + Reference Sample Selector */}
        <div className="q-pipeline-chip">
          <label className="flex items-center gap-1" style={{ cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(s.useISCorrection)}
              disabled={!hasRaw || !hasIS}
              onChange={e => onUpdateSettings({ ...s, useISCorrection: e.target.checked })}
            />
            <span>IS Norm</span>
          </label>
          {s.useISCorrection && hasRaw && hasIS && (
            <select
              className="q-pipeline-select"
              style={{ maxWidth: 165, borderLeft: '1px solid var(--border-subtle)', paddingLeft: 5 }}
              value={isRefValue}
              onChange={e => handleISRefChange(e.target.value)}
              title="Choose which sample(s) to normalize Internal Standards against"
            >
              <option value="mean_blank">Ref: Mean Blanks</option>
              <option value="first_sample">Ref: First Sample</option>
              <optgroup label="Normalize to Specific Sample">
                {allSamples.map(smp => (
                  <option key={smp.id} value={`sample:${smp.id}`}>
                    Ref: #{smp.seqIdx + 1} {smp.label}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
          <InfoTip topic="is_correction" size={14} />
        </div>

        <span className="q-pipeline-arrow">→</span>

        {/* Blank Subtraction + Custom Sample / Scope Selector */}
        <div className="q-pipeline-chip">
          <select
            className="q-pipeline-select"
            value={s.blankSubtraction}
            onChange={e => handleBlankModeChange(e.target.value)}
            title="Choose blank subtraction mode"
          >
            <option value="none">Blank: Intercept Fit</option>
            {hasRaw && <option value="mean_blank">Blank: Mean of Blanks</option>}
            <option value="custom_sample">Blank: Custom Sample…</option>
          </select>

          {s.blankSubtraction === 'custom_sample' && (
            <>
              <select
                className="q-pipeline-select"
                style={{ maxWidth: 160, borderLeft: '1px solid var(--border-subtle)', paddingLeft: 5 }}
                value={selectedCustomBlankId}
                onChange={e => onUpdateSettings({ ...s, blankSampleIds: e.target.value ? [e.target.value] : [] })}
                title="Choose any sample in the run to subtract (e.g. microwave nitric digest blank)"
              >
                {allSamples.map(smp => (
                  <option key={smp.id} value={smp.id}>
                    #{smp.seqIdx + 1} {smp.label}
                  </option>
                ))}
              </select>
              <select
                className="q-pipeline-select"
                style={{ borderLeft: '1px solid var(--border-subtle)', paddingLeft: 5 }}
                value={s.blankApplyScope || 'unknowns'}
                onChange={e => onUpdateSettings({ ...s, blankApplyScope: e.target.value })}
                title="Procedural digest blanks typically subtract from unknowns & QC only"
              >
                <option value="unknowns">Unknowns Only</option>
                <option value="all">All Samples</option>
              </select>
            </>
          )}
          <InfoTip topic="blank_subtraction" size={14} />
        </div>

        <span className="q-pipeline-arrow">→</span>

        {/* Fit Order & Weighting */}
        <div className="q-pipeline-chip">
          <select
            className="q-pipeline-select"
            value={s.fitOrder}
            disabled={!hasRaw}
            onChange={e => onUpdateSettings({ ...s, fitOrder: e.target.value })}
          >
            <option value="linear">Fit: Linear</option>
            <option value="linear_zero">Fit: Linear thru 0</option>
            <option value="quadratic">Fit: Quadratic</option>
          </select>
          <InfoTip topic="fit_order" size={14} />
        </div>

        <div className="q-pipeline-chip">
          <select
            className="q-pipeline-select"
            value={s.weighting}
            disabled={!hasRaw}
            onChange={e => onUpdateSettings({ ...s, weighting: e.target.value })}
          >
            <option value="none">Weight: None</option>
            <option value="1/x">Weight: 1/x</option>
            <option value="1/x2">Weight: 1/x²</option>
          </select>
          <InfoTip topic="weighting" size={14} />
        </div>
      </div>

      {/* Right: Live Impact Summary + Show Δ% + Pin Baseline + Undo */}
      <div className="q-pipeline-impact">
        {impactSummary?.hasDiff ? (
          <div
            className="q-impact-pill"
            title={
              impactSummary.maxAbsDelta
                ? `Largest shift: ${impactSummary.maxAbsDelta.sampleLabel} · ${impactSummary.maxAbsDelta.isotope} (${impactSummary.maxAbsDelta.deltaPct > 0 ? '+' : ''}${impactSummary.maxAbsDelta.deltaPct.toFixed(1)}%)`
                : ''
            }
          >
            <span className="dot dot-warn" />
            <span>
              Δ vs Baseline: <strong>{impactSummary.medianDeltaPct > 0 ? '+' : ''}{impactSummary.medianDeltaPct.toFixed(1)}%</strong> median
              {impactSummary.avgR2Before != null && impactSummary.avgR2After != null && (
                <> · R² {impactSummary.avgR2Before.toFixed(4)} → {impactSummary.avgR2After.toFixed(4)}</>
              )}
              {impactSummary.stdTotal > 0 && (
                <> · Stds {impactSummary.stdPassBefore}→{impactSummary.stdPassAfter}/{impactSummary.stdTotal}</>
              )}
            </span>
          </div>
        ) : (
          <span className="text-muted" style={{ fontSize: 11 }}>Matches baseline</span>
        )}

        <button
          className={`btn btn-sm ${showDeltas ? 'btn-primary' : ''}`}
          onClick={onToggleShowDeltas}
          disabled={!impactSummary?.hasDiff}
          title="Display inline % change vs baseline directly inside each concentration cell"
        >
          Show Δ%
        </button>

        <button
          className="btn btn-sm"
          onClick={onPinBaseline}
          title="Lock current processing results as the new baseline for What-If comparisons"
        >
          Pin Baseline
        </button>

        <button
          className="btn btn-sm"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo last processing change"
        >
          Undo
        </button>
      </div>
    </div>
  );
}
