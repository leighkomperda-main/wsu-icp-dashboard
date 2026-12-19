import { useState } from 'react';
import { autoAssignInternalStandards } from '../engine/icpEngine';
import { inferNominalFromLabel } from '../parsers/icpParser';
import InfoTip from './InfoTip';

/* ─── 1. Analytes & Internal Standards Setup ──────────────────────────────── */
export function AnalytesSetupView({ evRun, onUpdateSettings }) {
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('ALL');

  if (!evRun) return <div className="empty-box">Open a LabBook to configure analytes.</div>;

  const s = evRun.settings;
  const isSet = new Set(s.internalStandards || []);

  const toggleIS = (iso) => {
    const nextIS = isSet.has(iso)
      ? s.internalStandards.filter(x => x !== iso)
      : [...s.internalStandards, iso];
    const nextMap = autoAssignInternalStandards(evRun.analytes, evRun.analyteMeta, nextIS);
    onUpdateSettings({
      ...s,
      internalStandards: nextIS,
      analyteISMap: nextMap,
      useISCorrection: nextIS.length > 0 && evRun.hasRawCPS !== false ? s.useISCorrection : false,
    });
  };

  const setAssignedIS = (iso, targetIS) => {
    onUpdateSettings({
      ...s,
      analyteISMap: { ...s.analyteISMap, [iso]: targetIS || null },
    });
  };

  const setAnalyteFit = (iso, fitOrder) => {
    const prev = s.analyteOverrides?.[iso] || {};
    onUpdateSettings({
      ...s,
      analyteOverrides: {
        ...s.analyteOverrides,
        [iso]: { ...prev, fitOrder: fitOrder || undefined },
      },
    });
  };

  const handleAutoAssign = () => {
    const nextMap = autoAssignInternalStandards(evRun.analytes, evRun.analyteMeta, s.internalStandards);
    onUpdateSettings({ ...s, analyteISMap: nextMap });
  };

  const filtered = evRun.analytes.filter(iso => {
    const meta = evRun.analyteMeta?.[iso];
    if (modeFilter !== 'ALL' && meta?.mode !== modeFilter) return false;
    if (search && !iso.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Analytes &amp; Internal Standards
          <span className="badge badge-blue">{evRun.analytes.length} isotopes</span>
          <span className="badge badge-purple">{s.internalStandards.length} IS</span>
        </div>
        <div className="flex gap-2 items-center">
          <button className="btn btn-sm" onClick={handleAutoAssign} disabled={!s.internalStandards.length}>
            Auto-Assign Nearest-Mass IS
          </button>
        </div>
      </div>

      <div className="q-view-toolbar">
        <div className="flex gap-2 items-center">
          <div className="seg-group">
            {['ALL', ...evRun.modes].map(m => (
              <button key={m} className={`seg-btn ${modeFilter === m ? 'active' : ''}`} onClick={() => setModeFilter(m)}>
                {m}
              </button>
            ))}
          </div>
          <input
            className="input"
            placeholder="Filter isotope (e.g. 63Cu, KED)…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: 200 }}
          />
        </div>
        <label className="flex items-center gap-2" style={{ fontSize: 12, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(s.useISCorrection)}
            disabled={!s.internalStandards.length || evRun.hasRawCPS === false}
            onChange={e => onUpdateSettings({ ...s, useISCorrection: e.target.checked })}
          />
          Apply Internal Standard Correction
        </label>
      </div>

      <div className="q-view-scroll" style={{ padding: 0 }}>
        <table className="q-table">
          <thead>
            <tr>
              <th className="num" style={{ width: 64 }}>Mass</th>
              <th>Isotope</th>
              <th>Element</th>
              <th>Mode</th>
              <th>Unit</th>
              <th>Role</th>
              <th>Assigned Internal Standard</th>
              <th>Fit Override</th>
              <th className="num">R²</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(iso => {
              const meta = evRun.analyteMeta?.[iso] || {};
              const isIS = isSet.has(iso);
              const cal = evRun.calibrations?.[iso];
              const ovFit = s.analyteOverrides?.[iso]?.fitOrder || '';
              return (
                <tr key={iso} className={isIS ? 'row-zero_std' : ''}>
                  <td className="num text-muted">{meta.mass ?? '—'}</td>
                  <td className="mono" style={{ fontWeight: 600 }}>{iso}</td>
                  <td>{meta.element || '—'}</td>
                  <td>
                    <span className={`badge ${meta.mode === 'KED' ? 'badge-purple' : 'badge-blue'}`}>
                      {meta.mode || 'STD'}
                    </span>
                  </td>
                  <td className="mono text-secondary">{evRun.units?.[iso] || 'ppb'}</td>
                  <td>
                    <button
                      className={`btn btn-sm ${isIS ? 'btn-primary' : ''}`}
                      onClick={() => toggleIS(iso)}
                      title="Click to toggle between Analyte and Internal Standard"
                    >
                      {isIS ? 'Internal Std' : 'Analyte'}
                    </button>
                  </td>
                  <td>
                    {isIS ? (
                      <span className="text-muted" style={{ fontSize: 11.5 }}>Reference IS</span>
                    ) : (
                      <select
                        className="input input-xs"
                        value={s.analyteISMap?.[iso] || ''}
                        onChange={e => setAssignedIS(iso, e.target.value)}
                        style={{ width: 150 }}
                      >
                        <option value="">None</option>
                        {s.internalStandards.map(isIso => (
                          <option key={isIso} value={isIso}>{isIso}</option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td>
                    {isIS ? '—' : (
                      <select
                        className="input input-xs"
                        value={ovFit}
                        onChange={e => setAnalyteFit(iso, e.target.value)}
                        style={{ width: 135 }}
                      >
                        <option value="">Method Default ({s.fitOrder})</option>
                        <option value="linear">Linear</option>
                        <option value="linear_zero">Linear thru 0</option>
                        <option value="quadratic">Quadratic</option>
                      </select>
                    )}
                  </td>
                  <td className="num">
                    {cal?.fit ? (
                      <span className={cal.fit.r2 >= s.qcLimits.minR2 ? 'text-pass' : 'text-warn'}>
                        {cal.fit.r2.toFixed(4)}
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─── 2. Standards Nominal Concentrations & Selection Setup ───────────────── */
export function StandardsSetupView({ evRun, onUpdateSettings }) {
  const [stockConc, setStockConc] = useState('1000');
  const [showRunPicker, setShowRunPicker] = useState(false);

  if (!evRun) return <div className="empty-box">Open a LabBook to edit standard concentrations.</div>;

  const s = evRun.settings;
  const stdAndQC = evRun.samples.filter(x => x.type === 'standard' || x.type === 'qc');
  const stdOnly = evRun.samples.filter(x => x.type === 'standard');
  const nonIS = evRun.analytes.filter(iso => !(s.internalStandards || []).includes(iso));
  const globalExcl = new Set(s.globalExcludedStandards || []);
  const activeStdCount = stdOnly.filter(smp => smp.evaluate && !globalExcl.has(smp.id)).length;

  const toggleUseStandard = (sampleId) => {
    const prev = s.globalExcludedStandards || [];
    const nextGlobal = prev.includes(sampleId)
      ? prev.filter(id => id !== sampleId)
      : [...prev, sampleId];
    // Clear stale per-analyte exclusion for this standard so global toggle is unambiguous
    const nextPerAnalyte = { ...(s.excludedStandards || {}) };
    Object.keys(nextPerAnalyte).forEach(iso => {
      if (nextPerAnalyte[iso]?.includes(sampleId)) {
        nextPerAnalyte[iso] = nextPerAnalyte[iso].filter(id => id !== sampleId);
      }
    });
    onUpdateSettings({
      ...s,
      globalExcludedStandards: nextGlobal,
      excludedStandards: nextPerAnalyte,
    });
  };

  const setAllStandardsActive = (active) => {
    onUpdateSettings({
      ...s,
      globalExcludedStandards: active ? [] : stdOnly.map(smp => smp.id),
      excludedStandards: active ? {} : (s.excludedStandards || {}),
    });
  };

  const toggleSampleAsStandard = (smp) => {
    const isCurrentlyStd = smp.type === 'standard';
    const nextType = isCurrentlyStd ? 'unknown' : 'standard';
    const prevOv = s.sampleOverrides?.[smp.id] || {};
    const nextOverrides = {
      ...(s.sampleOverrides || {}),
      [smp.id]: { ...prevOv, type: nextType },
    };
    const nextNominals = { ...(s.standardNominals || {}) };
    if (nextType === 'standard' && !nextNominals[smp.id]) {
      nextNominals[smp.id] = {};
      evRun.analytes.forEach(iso => {
        const meta = evRun.analyteMeta?.[iso];
        const parsedNom = inferNominalFromLabel(smp.label, meta?.unit, meta?.element);
        nextNominals[smp.id][iso] = parsedNom ?? smp.analytes[iso]?.nominalConc ?? null;
      });
    }
    onUpdateSettings({
      ...s,
      sampleOverrides: nextOverrides,
      standardNominals: nextNominals,
    });
  };

  const setNominal = (sampleId, iso, valStr) => {
    const val = valStr === '' ? null : parseFloat(valStr);
    const nextRow = { ...(s.standardNominals?.[sampleId] || {}), [iso]: isNaN(val) ? null : val };
    onUpdateSettings({
      ...s,
      standardNominals: { ...s.standardNominals, [sampleId]: nextRow },
    });
  };

  const fillRow = (sampleId, valStr) => {
    const val = parseFloat(valStr);
    if (isNaN(val)) return;
    const nextRow = {};
    nonIS.forEach(iso => { nextRow[iso] = val; });
    onUpdateSettings({
      ...s,
      standardNominals: { ...s.standardNominals, [sampleId]: nextRow },
    });
  };

  const applyStockDF = () => {
    const stock = parseFloat(stockConc);
    if (isNaN(stock) || stock <= 0) return;
    const nextNominals = { ...s.standardNominals };
    stdAndQC.forEach(smp => {
      if (smp.type !== 'standard') return;
      const df = smp.dilutionFactor || 1;
      const val = stock / df;
      const row = { ...(nextNominals[smp.id] || {}) };
      nonIS.forEach(iso => { row[iso] = Number(val.toPrecision(4)); });
      nextNominals[smp.id] = row;
    });
    onUpdateSettings({ ...s, standardNominals: nextNominals });
  };

  const resetFromLabels = () => {
    const nextNominals = {};
    stdAndQC.forEach(smp => {
      nextNominals[smp.id] = {};
      evRun.analytes.forEach(iso => {
        const meta = evRun.analyteMeta?.[iso];
        const parsedNom = inferNominalFromLabel(smp.label, meta?.unit, meta?.element);
        nextNominals[smp.id][iso] = parsedNom ?? smp.analytes[iso]?.nominalConc ?? null;
      });
    });
    onUpdateSettings({ ...s, standardNominals: nextNominals });
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Calibration Standards &amp; QC Nominals
          <span className="badge badge-pass">{activeStdCount} / {stdOnly.length} stds active</span>
        </div>
        <div className="flex gap-2 items-center wrap">
          <button
            className={`btn btn-sm ${showRunPicker ? 'btn-primary' : ''}`}
            onClick={() => setShowRunPicker(v => !v)}
            title="Promote or demote any sample row in this run to serve as a calibration standard"
          >
            {showRunPicker ? 'Done Picking Samples' : 'Pick Standards from Run'}
          </button>
          <button className="btn btn-sm" onClick={() => setAllStandardsActive(true)} disabled={stdOnly.length === 0}>
            Select All Stds
          </button>
          <button className="btn btn-sm" onClick={() => setAllStandardsActive(false)} disabled={stdOnly.length === 0}>
            Unselect All
          </button>
          <span className="text-secondary" style={{ fontSize: 11.5 }}>Stock (ppb):</span>
          <input
            className="input input-mono input-xs"
            style={{ width: 72 }}
            value={stockConc}
            onChange={e => setStockConc(e.target.value)}
          />
          <button className="btn btn-sm" onClick={applyStockDF} title="Compute nominal = Stock ÷ Standard Dilution Factor">
            Fill from Stock ÷ DF
          </button>
          <button className="btn btn-sm" onClick={resetFromLabels}>
            Re-parse from Labels
          </button>
        </div>
      </div>

      {/* Collapsible Run Sample Picker: choose which samples from the run act as calibration standards */}
      {showRunPicker && (
        <div className="q-transect-drawer" style={{ flexDirection: 'column', gap: 8 }}>
          <div className="flex items-center justify-between wrap gap-2">
            <div className="q-pub-section-title" style={{ marginBottom: 0 }}>
              Choose Which Samples in This Run Are Calibration Standards
            </div>
            <span className="text-muted" style={{ fontSize: 11 }}>
              Check any row to classify it as a Calibration Standard (STD); uncheck to return it to Unknown.
            </span>
          </div>
          <div className="flex wrap gap-2" style={{ maxHeight: 130, overflowY: 'auto' }}>
            {evRun.samples.map(smp => {
              const isStd = smp.type === 'standard';
              return (
                <label
                  key={smp.id}
                  className={`q-std-pill ${isStd ? 'active' : ''}`}
                  title={`Currently: ${smp.type.toUpperCase()} — click to toggle Standard role`}
                >
                  <input
                    type="checkbox"
                    checked={isStd}
                    onChange={() => toggleSampleAsStandard(smp)}
                  />
                  <span>{smp.label}</span>
                  <span className="text-muted" style={{ fontSize: 10 }}>({smp.type.toUpperCase()})</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {stdAndQC.length === 0 ? (
        <div className="empty-box">
          <p>No calibration standards or QC samples detected. Click <b>Pick Standards from Run</b> above or reclassify rows in <b>Sample List</b>.</p>
        </div>
      ) : (
        <div className="q-view-scroll" style={{ padding: 0 }}>
          <table className="q-table">
            <thead>
              <tr>
                <th className="sticky-0" style={{ width: 38 }}>#</th>
                <th className="sticky-1" style={{ width: 170 }}>Standard / QC Label</th>
                <th style={{ width: 78, textAlign: 'center' }} title="Include this standard in all analyte calibration curves for this run">
                  Use in Cal
                </th>
                <th>Type</th>
                <th className="num">DF</th>
                <th>Quick Fill Row</th>
                {nonIS.map(iso => (
                  <th key={iso} className="num">
                    {iso}
                    <div className="text-muted" style={{ fontWeight: 400, fontSize: 10 }}>
                      ({evRun.units?.[iso] || 'ppb'})
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stdAndQC.map((smp, idx) => {
                const isStd = smp.type === 'standard';
                const isUsed = isStd && smp.evaluate && !globalExcl.has(smp.id);
                return (
                <tr key={smp.id} className={`row-${smp.type} ${isStd && !isUsed ? 'row-excluded' : ''}`}>
                  <td className="sticky-0 num text-muted">{idx + 1}</td>
                  <td className="sticky-1" style={{ fontWeight: 600 }}>{smp.label}</td>
                  <td style={{ textAlign: 'center' }}>
                    {isStd ? (
                      <input
                        type="checkbox"
                        checked={isUsed}
                        onChange={() => toggleUseStandard(smp.id)}
                        style={{ cursor: 'pointer' }}
                        title={isUsed ? 'Active in all calibration curves — click to exclude' : 'Excluded from calibration curves — click to include'}
                      />
                    ) : (
                      <span className="text-muted" style={{ fontSize: 11 }}>QC</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${smp.type === 'qc' ? 'badge-warn' : 'badge-blue'}`}>
                      {smp.type === 'qc' ? 'QC' : 'STD'}
                    </span>
                  </td>
                  <td className="num">{smp.dilutionFactor}</td>
                  <td>
                    <input
                      className="input input-mono input-xs"
                      placeholder="Set all…"
                      style={{ width: 78 }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          fillRow(smp.id, e.currentTarget.value);
                          e.currentTarget.value = '';
                        }
                      }}
                      title="Type nominal conc and press Enter to fill all analytes in this row"
                    />
                  </td>
                  {nonIS.map(iso => {
                    const val = s.standardNominals?.[smp.id]?.[iso];
                    return (
                      <td key={iso} className="num" style={{ padding: '3px 5px' }}>
                        <input
                          type="number"
                          step="any"
                          className="input input-mono input-xs"
                          style={{ width: 78, textAlign: 'right' }}
                          value={val ?? ''}
                          onChange={e => setNominal(smp.id, iso, e.target.value)}
                        />
                      </td>
                    );
                  })}
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─── 3. Quantification & QC Criteria Setup ───────────────────────────────── */
export function QuantificationSetupView({ evRun, onUpdateSettings }) {
  if (!evRun) return <div className="empty-box">Open a LabBook to configure quantification settings.</div>;

  const s = evRun.settings;
  const qc = s.qcLimits;

  const updateQC = (key, valStr) => {
    const num = parseFloat(valStr);
    if (isNaN(num)) return;
    onUpdateSettings({ ...s, qcLimits: { ...qc, [key]: num } });
  };

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">Quantification &amp; QC Method Parameters</div>
        <span className="text-secondary" style={{ fontSize: 12 }}>
          All changes recalculate live across Calibration, Concentration, and QC views
        </span>
      </div>

      <div className="q-view-scroll">
        <div className="q-setup-grid">
          {/* Calibration Curve Model */}
          <div className="q-card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Calibration Regression Model</div>
            <div className="q-form-row">
              <div>
                <div className="flex items-center gap-1" style={{ fontWeight: 500 }}>Fit Type <InfoTip topic="fit_order" /></div>
                <div className="text-muted" style={{ fontSize: 11 }}>Global default (overridable per analyte)</div>
              </div>
              <select
                className="input"
                style={{ width: 155 }}
                value={s.fitOrder}
                onChange={e => onUpdateSettings({ ...s, fitOrder: e.target.value })}
              >
                <option value="linear">Linear (y = mx + b)</option>
                <option value="linear_zero">Linear thru Zero (y = mx)</option>
                <option value="quadratic">Quadratic (ax² + bx + c)</option>
              </select>
            </div>
            <div className="q-form-row">
              <div>
                <div className="flex items-center gap-1" style={{ fontWeight: 500 }}>Weighting <InfoTip topic="weighting" /></div>
                <div className="text-muted" style={{ fontSize: 11 }}>Improves low-concentration accuracy</div>
              </div>
              <select
                className="input"
                style={{ width: 155 }}
                value={s.weighting}
                onChange={e => onUpdateSettings({ ...s, weighting: e.target.value })}
              >
                <option value="none">Unweighted (1)</option>
                <option value="1/x">1 / x</option>
                <option value="1/x2">1 / x²</option>
              </select>
            </div>
            <div className="q-form-row">
              <div>
                <div className="flex items-center gap-1" style={{ fontWeight: 500 }}>Blank Subtraction <InfoTip topic="blank_subtraction" /></div>
                <div className="text-muted" style={{ fontSize: 11 }}>Subtract method blanks or any chosen procedural/digest blank sample</div>
              </div>
              <select
                className="input"
                style={{ width: 175 }}
                value={s.blankSubtraction}
                onChange={e => {
                  const val = e.target.value;
                  if (val === 'custom_sample' && !(s.blankSampleIds || []).length) {
                    const fallback = evRun.blanks[0]?.id || evRun.samples[0]?.id;
                    onUpdateSettings({ ...s, blankSubtraction: val, blankSampleIds: fallback ? [fallback] : [] });
                  } else {
                    onUpdateSettings({ ...s, blankSubtraction: val });
                  }
                }}
              >
                <option value="none">None (Intercept Fit)</option>
                {evRun.hasRawCPS !== false && <option value="mean_blank">Subtract Mean Blank</option>}
                <option value="custom_sample">Custom Sample(s)…</option>
              </select>
            </div>
            {s.blankSubtraction === 'custom_sample' && (
              <div className="q-form-row">
                <span className="text-secondary" style={{ fontSize: 11.5 }}>Custom Blank &amp; Scope</span>
                <div className="flex gap-2">
                  <select
                    className="input input-xs"
                    style={{ width: 155 }}
                    value={s.blankSampleIds?.[0] || ''}
                    onChange={e => onUpdateSettings({ ...s, blankSampleIds: e.target.value ? [e.target.value] : [] })}
                  >
                    {evRun.samples.map(smp => (
                      <option key={smp.id} value={smp.id}>#{smp.seqIdx + 1} {smp.label}</option>
                    ))}
                  </select>
                  <select
                    className="input input-xs"
                    style={{ width: 115 }}
                    value={s.blankApplyScope || 'unknowns'}
                    onChange={e => onUpdateSettings({ ...s, blankApplyScope: e.target.value })}
                  >
                    <option value="unknowns">Unknowns Only</option>
                    <option value="all">All Samples</option>
                  </select>
                </div>
              </div>
            )}
            <div className="q-form-row">
              <div>
                <div className="flex items-center gap-1" style={{ fontWeight: 500 }}>Internal Standard Normalization <InfoTip topic="is_correction" /></div>
                <div className="text-muted" style={{ fontSize: 11 }}>Normalize signal by assigned IS ratio</div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(s.useISCorrection)}
                  disabled={!s.internalStandards.length || evRun.hasRawCPS === false}
                  onChange={e => onUpdateSettings({ ...s, useISCorrection: e.target.checked })}
                />
                {s.useISCorrection && s.internalStandards.length > 0 && (
                  <select
                    className="input input-xs"
                    style={{ width: 165 }}
                    value={s.isRefMode === 'custom_sample' && s.isRefSampleId ? `sample:${s.isRefSampleId}` : (s.isRefMode || 'mean_blank')}
                    onChange={e => {
                      const v = e.target.value;
                      if (v.startsWith('sample:')) onUpdateSettings({ ...s, isRefMode: 'custom_sample', isRefSampleId: v.slice(7) });
                      else onUpdateSettings({ ...s, isRefMode: v, isRefSampleId: null });
                    }}
                  >
                    <option value="mean_blank">Ref: Mean Blanks</option>
                    <option value="first_sample">Ref: First Sample</option>
                    <optgroup label="Normalize to Specific Sample">
                      {evRun.samples.map(smp => (
                        <option key={smp.id} value={`sample:${smp.id}`}>#{smp.seqIdx + 1} {smp.label}</option>
                      ))}
                    </optgroup>
                  </select>
                )}
              </div>
            </div>
            <div className="q-form-row">
              <div>
                <div className="flex items-center gap-1" style={{ fontWeight: 500 }}>Displayed Concentration Source <InfoTip topic="conc_source" /></div>
                <div className="text-muted" style={{ fontSize: 11 }}>Compare live fit vs Qtegra export</div>
              </div>
              <select
                className="input"
                style={{ width: 155 }}
                value={s.concSource}
                disabled={evRun.hasRawCPS === false}
                onChange={e => onUpdateSettings({ ...s, concSource: e.target.value })}
              >
                <option value="recalculated">Live Recalculated</option>
                <option value="imported">Qtegra Imported</option>
              </select>
            </div>
          </div>

          {/* QC Acceptance Criteria */}
          <div className="q-card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>QC Pass / Fail Acceptance Limits</div>
            <div className="q-form-row">
              <span>Minimum Calibration R²</span>
              <input
                type="number"
                step="0.001"
                className="input input-mono"
                style={{ width: 95, textAlign: 'right' }}
                value={qc.minR2}
                onChange={e => updateQC('minR2', e.target.value)}
              />
            </div>
            <div className="q-form-row">
              <span>Standard Recovery Tolerance (±%)</span>
              <input
                type="number"
                step="1"
                className="input input-mono"
                style={{ width: 95, textAlign: 'right' }}
                value={qc.stdRecoveryPct}
                onChange={e => updateQC('stdRecoveryPct', e.target.value)}
              />
            </div>
            <div className="q-form-row">
              <span>QC Check Recovery Tolerance (±%)</span>
              <input
                type="number"
                step="1"
                className="input input-mono"
                style={{ width: 95, textAlign: 'right' }}
                value={qc.qcRecoveryPct}
                onChange={e => updateQC('qcRecoveryPct', e.target.value)}
              />
            </div>
            <div className="q-form-row">
              <span>Max Replicate %RSD</span>
              <input
                type="number"
                step="0.5"
                className="input input-mono"
                style={{ width: 95, textAlign: 'right' }}
                value={qc.maxRSDPct}
                onChange={e => updateQC('maxRSDPct', e.target.value)}
              />
            </div>
            <div className="q-form-row">
              <span>Internal Standard Window (%)</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  className="input input-mono"
                  style={{ width: 65, textAlign: 'right' }}
                  value={qc.isMinPct}
                  onChange={e => updateQC('isMinPct', e.target.value)}
                />
                <span>to</span>
                <input
                  type="number"
                  className="input input-mono"
                  style={{ width: 65, textAlign: 'right' }}
                  value={qc.isMaxPct}
                  onChange={e => updateQC('isMaxPct', e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
