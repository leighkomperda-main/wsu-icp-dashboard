import { useState, useMemo, useEffect, useRef } from 'react';
import InfoTip from './InfoTip';
import { IconDownload } from './Icons';
import { exportOriginalSampleExcel } from '../utils/excelExport';

const PREP_PRESETS = [
  {
    id: 'mw_10ml',
    label: 'Microwave Digest (0.5 g / 10 mL HNO₃)',
    patch: { prepType: 'solid', mass: 0.5, massUnit: 'g', digestVolMl: 10, aliquotMl: null, finalDilVolMl: null, prepDF: 1 },
  },
  {
    id: 'mw_10ml_dil10',
    label: 'Digest + 1:10 Dil. (0.5 g / 10 mL, 1→10)',
    patch: { prepType: 'solid', mass: 0.5, massUnit: 'g', digestVolMl: 10, aliquotMl: 1, finalDilVolMl: 10, prepDF: null },
  },
  {
    id: 'std_50ml',
    label: '50 mL Digest (0.5 g / 50 mL)',
    patch: { prepType: 'solid', mass: 0.5, massUnit: 'g', digestVolMl: 50, aliquotMl: null, finalDilVolMl: null, prepDF: 1 },
  },
  {
    id: 'micro_10mg',
    label: 'Micro-Sample (10 mg / 10 mL)',
    patch: { prepType: 'solid', mass: 10, massUnit: 'mg', digestVolMl: 10, aliquotMl: null, finalDilVolMl: null, prepDF: 1 },
  },
  {
    id: 'liq_10x',
    label: 'Liquid 1:10 (1→10 mL)',
    patch: { prepType: 'liquid', mass: null, massUnit: 'g', digestVolMl: null, aliquotMl: 1, finalDilVolMl: 10, prepDF: null },
  },
];

function fmtVal(v) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  if (Math.abs(v) < 0.01 && v !== 0) return v.toExponential(2);
  if (Math.abs(v) >= 10000) return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return v.toFixed(3);
}

export default function SamplePrepView({ evRun, onUpdateSettings, navFocus }) {
  const nonIS = useMemo(
    () => (evRun?.analytes || []).filter(iso => !evRun.calibrations?.[iso]?.isIS),
    [evRun]
  );

  const [scope, setScope] = useState('unk_qc'); // 'unk_qc' | 'all'
  const [previewIso, setPreviewIso] = useState(nonIS[0] || '');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteUnit, setPasteUnit] = useState('g');
  const [pasteDefaultVol, setPasteDefaultVol] = useState('10');
  const [hoverInfo, setHoverInfo] = useState(null);
  const rowRefs = useRef({});

  useEffect(() => {
    if (nonIS.length && (!previewIso || !nonIS.includes(previewIso))) {
      setPreviewIso(nonIS[0]);
    }
  }, [evRun?.id]);

  useEffect(() => {
    if (!navFocus?.sampleId) return;
    if (navFocus.isotope && nonIS.includes(navFocus.isotope)) setPreviewIso(navFocus.isotope);
    setTimeout(() => {
      const el = rowRefs.current[navFocus.sampleId];
      if (el?.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 60);
  }, [navFocus?.seq]);

  if (!evRun) return <div className="empty-box">Open a LabBook to configure sample prep &amp; back-calculation.</div>;

  const s = evRun.settings;

  const visibleSamples = useMemo(() => {
    if (scope === 'all') return evRun.samples;
    return evRun.samples.filter(x => x.type === 'unknown' || x.type === 'qc');
  }, [evRun, scope]);

  const solidCount = evRun.unknowns.filter(x => x.prep?.isSolidConfigured).length;

  const updatePrep = (sampleId, patch) => {
    const prev = s.samplePrep?.[sampleId] || {};
    onUpdateSettings({
      ...s,
      samplePrep: {
        ...s.samplePrep,
        [sampleId]: { ...prev, ...patch },
      },
    });
  };

  const applyPreset = (presetPatch) => {
    const nextPrep = { ...(s.samplePrep || {}) };
    visibleSamples.forEach(smp => {
      nextPrep[smp.id] = { ...(nextPrep[smp.id] || {}), ...presetPatch };
    });
    onUpdateSettings({ ...s, samplePrep: nextPrep });
  };

  const clearPrep = () => {
    onUpdateSettings({ ...s, samplePrep: {} });
  };

  const handleApplyPaste = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);
    if (!lines.length) return;

    const defVol = parseFloat(pasteDefaultVol) || 10;
    const targets = evRun.unknowns.length ? evRun.unknowns : visibleSamples;
    const nextPrep = { ...(s.samplePrep || {}) };

    lines.forEach((line, idx) => {
      const smp = targets[idx];
      if (!smp) return;
      const parts = line.split(/[\t,;]+/).map(p => parseFloat(p.trim()));
      const mass = !isNaN(parts[0]) && parts[0] > 0 ? parts[0] : null;
      const vol = parts.length >= 2 && !isNaN(parts[1]) && parts[1] > 0 ? parts[1] : defVol;
      const df = parts.length >= 3 && !isNaN(parts[2]) && parts[2] > 0 ? parts[2] : (smp.prep?.secondaryDF || 1);
      if (mass !== null) {
        nextPrep[smp.id] = {
          ...(nextPrep[smp.id] || {}),
          prepType: 'solid',
          mass,
          massUnit: pasteUnit,
          digestVolMl: vol,
          aliquotMl: null,
          finalDilVolMl: null,
          prepDF: df,
        };
      }
    });

    onUpdateSettings({ ...s, samplePrep: nextPrep });
    setPasteOpen(false);
    setPasteText('');
  };

  // Worked example for live formula banner
  const exampleSample = visibleSamples.find(x => x.prep?.isSolidConfigured) || visibleSamples[0];
  const exampleEntry = exampleSample && previewIso ? exampleSample.analytes?.[previewIso] : null;

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      {/* Header */}
      <div className="q-view-header">
        <div className="q-view-title">
          Sample Prep &amp; Original Sample Back-Calculation
          <span className="badge badge-blue">{solidCount} / {evRun.unknowns.length} solid digests</span>
          <InfoTip topic="sample_prep" />
        </div>
        <div className="flex items-center gap-2 wrap">
          <span className="text-secondary" style={{ fontSize: 11.5 }}>Solid Output:</span>
          <select
            className="input input-xs"
            value={s.backCalcSolidUnit || 'ug_g'}
            onChange={e => onUpdateSettings({ ...s, backCalcSolidUnit: e.target.value })}
          >
            <option value="ug_g">µg/g (ppm)</option>
            <option value="mg_kg">mg/kg (ppm)</option>
            <option value="mg_g">mg/g</option>
            <option value="ng_g">ng/g (ppb)</option>
            <option value="pct_ww">% (w/w)</option>
          </select>
          <span className="text-secondary" style={{ fontSize: 11.5 }}>Liquid Output:</span>
          <select
            className="input input-xs"
            value={s.backCalcLiquidUnit || 'ppb'}
            onChange={e => onUpdateSettings({ ...s, backCalcLiquidUnit: e.target.value })}
          >
            <option value="ppb">ppb (µg/L)</option>
            <option value="ppm">ppm (mg/L)</option>
            <option value="ppt">ppt (ng/L)</option>
          </select>
          <button className="btn btn-sm btn-primary" onClick={() => exportOriginalSampleExcel(evRun)}>
            <IconDownload size={13} /> Export Original Conc.
          </button>
        </div>
      </div>

      {/* Quick Presets + Paste from Excel Toolbar */}
      <div className="q-view-toolbar">
        <div className="flex items-center gap-1 wrap">
          <span className="text-muted" style={{ fontSize: 11, fontWeight: 600, marginRight: 4 }}>Presets:</span>
          {PREP_PRESETS.map(p => (
            <button key={p.id} className="btn btn-sm" onClick={() => applyPreset(p.patch)} title="Apply to all visible rows">
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button className={`btn btn-sm ${pasteOpen ? 'btn-primary' : ''}`} onClick={() => setPasteOpen(v => !v)}>
            Paste Masses from Excel
          </button>
          <div className="seg-group">
            <button className={`seg-btn ${scope === 'unk_qc' ? 'active' : ''}`} onClick={() => setScope('unk_qc')}>Unknowns &amp; QC</button>
            <button className={`seg-btn ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>All Samples</button>
          </div>
          {Object.keys(s.samplePrep || {}).length > 0 && (
            <button className="btn btn-sm" onClick={clearPrep}>Reset Prep</button>
          )}
        </div>
      </div>

      {/* Paste from Excel / Balance Drawer */}
      {pasteOpen && (
        <div style={{ padding: '10px 16px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="flex items-center justify-between wrap gap-2" style={{ marginBottom: 6 }}>
            <strong style={{ fontSize: 12 }}>
              Paste column(s) from Excel or balance log — 1 col: Mass · 2 cols: Mass, Digest Vol (mL) · 3 cols: Mass, Vol, DF
            </strong>
            <div className="flex items-center gap-2">
              <span className="text-muted" style={{ fontSize: 11 }}>Mass unit:</span>
              <select className="input input-xs" value={pasteUnit} onChange={e => setPasteUnit(e.target.value)}>
                <option value="g">g</option>
                <option value="mg">mg</option>
              </select>
              <span className="text-muted" style={{ fontSize: 11 }}>Default Vol (mL):</span>
              <input className="input input-mono input-xs" style={{ width: 58 }} value={pasteDefaultVol} onChange={e => setPasteDefaultVol(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-2">
            <textarea
              className="input input-mono"
              rows={3}
              style={{ flex: 1, fontSize: 12 }}
              placeholder={'0.498\n0.512\n0.487\n(or tab-separated: 0.498\\t10\\t1)'}
              value={pasteText}
              onChange={e => setPasteText(e.target.value)}
            />
            <div className="flex-col gap-2">
              <button className="btn btn-primary btn-sm" onClick={handleApplyPaste}>Apply to Unknowns</button>
              <button className="btn btn-sm" onClick={() => setPasteOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Live Formula & Worked Example Banner */}
      <div className="q-info-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <span>
          <strong>Solid Digestion:</strong> C<sub>solid</sub> (µg/g) = C<sub>ICP vial</sub> (µg/L) × (V<sub>digest</sub> mL / 1000) × DF<sub>sec</sub> ÷ Mass (g)
        </span>
        {exampleSample && exampleEntry?.origSampleConc != null && (
          <span className="mono" style={{ fontSize: 11.5 }}>
            Example ({exampleSample.label} · {previewIso}): {exampleEntry.origSampleFormula} = <strong>{fmtVal(exampleEntry.origSampleConc)} {exampleEntry.origSampleUnit}</strong>
          </span>
        )}
      </div>

      {/* Main Scrollable Content: Editable Prep Sheet + Back-Calculated Concentration Matrix */}
      <div className="q-view-scroll flex-col gap-3">
        {/* 1. Editable Per-Sample Prep Sheet */}
        <div className="q-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '7px 12px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 12 }}>1. Sample Prep &amp; Digestion Parameters</strong>
            <div className="flex items-center gap-2">
              <span className="text-muted" style={{ fontSize: 11 }}>Preview Analyte:</span>
              <select className="input input-xs" style={{ width: 130 }} value={previewIso} onChange={e => setPreviewIso(e.target.value)}>
                {nonIS.map(iso => <option key={iso} value={iso}>{iso}</option>)}
              </select>
            </div>
          </div>
          <div style={{ overflowX: 'auto', maxHeight: 310 }}>
            <table className="q-table">
              <thead>
                <tr>
                  <th className="num" style={{ width: 38 }}>#</th>
                  <th style={{ minWidth: 165 }}>Sample</th>
                  <th style={{ width: 118 }}>Prep Type</th>
                  <th className="num" style={{ width: 130 }}>Sample Mass</th>
                  <th className="num" style={{ width: 105 }}>Digest Vol (mL)</th>
                  <th className="num" style={{ width: 160 }}>Secondary Dil. (mL → mL)</th>
                  <th className="num" style={{ width: 78 }}>Total DF</th>
                  <th className="num">ICP Vial ({previewIso})</th>
                  <th className="num">Original Sample ({previewIso})</th>
                </tr>
              </thead>
              <tbody>
                {visibleSamples.map(smp => {
                  const p = smp.prep;
                  const ent = previewIso ? smp.analytes?.[previewIso] : null;
                  const icpVial = ent?.recalcInstConc ?? ent?.importedConc ?? null;
                  const isFocused = navFocus?.sampleId === smp.id;

                  return (
                    <tr
                      key={smp.id}
                      ref={el => { rowRefs.current[smp.id] = el; }}
                      className={`row-${smp.type} ${isFocused ? 'q-row-focus' : ''}`}
                    >
                      <td className="num text-muted">{smp.seqIdx + 1}</td>
                      <td style={{ fontWeight: 500 }}>{smp.label}</td>
                      <td>
                        <select
                          className="input input-xs"
                          style={{ width: 108 }}
                          value={p.prepType}
                          onChange={e => {
                            const nextType = e.target.value;
                            updatePrep(smp.id, {
                              prepType: nextType,
                              mass: nextType === 'solid' && !p.mass ? 0.5 : p.mass,
                              digestVolMl: nextType === 'solid' && !p.digestVolMl ? 10 : p.digestVolMl,
                            });
                          }}
                        >
                          <option value="solid">Solid Digest</option>
                          <option value="liquid">Liquid Dil.</option>
                        </select>
                      </td>
                      <td className="num">
                        {p.prepType === 'solid' ? (
                          <div className="flex items-center gap-1" style={{ justifyContent: 'flex-end' }}>
                            <input
                              type="number" min="0" step="any" placeholder="0.5"
                              className="input input-mono input-xs" style={{ width: 66, textAlign: 'right' }}
                              value={p.mass ?? ''}
                              onChange={e => updatePrep(smp.id, { mass: e.target.value === '' ? null : parseFloat(e.target.value) })}
                            />
                            <select
                              className="input input-xs" style={{ width: 46, padding: '2px 3px' }}
                              value={p.massUnit}
                              onChange={e => updatePrep(smp.id, { massUnit: e.target.value })}
                            >
                              <option value="g">g</option>
                              <option value="mg">mg</option>
                            </select>
                          </div>
                        ) : <span className="text-muted">—</span>}
                      </td>
                      <td className="num">
                        {p.prepType === 'solid' ? (
                          <input
                            type="number" min="0" step="any" placeholder="10"
                            className="input input-mono input-xs" style={{ width: 74, textAlign: 'right' }}
                            value={p.digestVolMl ?? ''}
                            onChange={e => updatePrep(smp.id, { digestVolMl: e.target.value === '' ? null : parseFloat(e.target.value) })}
                          />
                        ) : <span className="text-muted">—</span>}
                      </td>
                      <td className="num">
                        <div className="flex items-center gap-1" style={{ justifyContent: 'flex-end' }}>
                          <input
                            type="number" min="0" step="any" placeholder="aliq"
                            className="input input-mono input-xs" style={{ width: 56, textAlign: 'right' }}
                            value={p.aliquotMl ?? ''}
                            onChange={e => updatePrep(smp.id, { aliquotMl: e.target.value === '' ? null : parseFloat(e.target.value) })}
                            title="Aliquot taken (mL)"
                          />
                          <span className="text-muted">→</span>
                          <input
                            type="number" min="0" step="any" placeholder="final"
                            className="input input-mono input-xs" style={{ width: 56, textAlign: 'right' }}
                            value={p.finalDilVolMl ?? ''}
                            onChange={e => updatePrep(smp.id, { finalDilVolMl: e.target.value === '' ? null : parseFloat(e.target.value) })}
                            title="Diluted final volume (mL)"
                          />
                        </div>
                      </td>
                      <td className="num">
                        {p.aliquotMl > 0 && p.finalDilVolMl > 0 ? (
                          <span className="badge badge-blue">×{Number(p.secondaryDF.toFixed(2))}</span>
                        ) : (
                          <input
                            type="number" min="0.001" step="any"
                            className="input input-mono input-xs" style={{ width: 58, textAlign: 'right' }}
                            value={p.secondaryDF}
                            onChange={e => updatePrep(smp.id, { prepDF: e.target.value === '' ? 1 : parseFloat(e.target.value) })}
                          />
                        )}
                      </td>
                      <td className="num text-secondary">
                        {icpVial != null ? `${fmtVal(icpVial)} ${evRun.units?.[previewIso] || 'ppb'}` : '—'}
                      </td>
                      <td className="num text-brand" style={{ fontWeight: 700 }}>
                        {ent?.origSampleConc != null ? `${fmtVal(ent.origSampleConc)} ${ent.origSampleUnit}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. Full Back-Calculated Original Sample Concentration Matrix */}
        <div className="q-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '7px 12px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 12 }}>2. Back-Calculated Original Sample Concentrations (Hover any cell to see exact math)</strong>
            <span className="text-muted" style={{ fontSize: 11 }}>{visibleSamples.length} samples × {nonIS.length} analytes</span>
          </div>
          <div style={{ overflowX: 'auto', maxHeight: 360 }}>
            <table className="q-table">
              <thead>
                <tr>
                  <th className="sticky-0 num">#</th>
                  <th className="sticky-1">Sample</th>
                  <th className="sticky-2">Unit</th>
                  {nonIS.map(iso => (
                    <th key={iso} className="num">{iso}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleSamples.map(smp => {
                  const firstEnt = smp.analytes?.[nonIS[0]];
                  return (
                    <tr key={smp.id} className={`row-${smp.type}`}>
                      <td className="sticky-0 num text-muted">{smp.seqIdx + 1}</td>
                      <td className="sticky-1" style={{ fontWeight: 500 }}>{smp.label}</td>
                      <td className="sticky-2">
                        <span className={`badge ${smp.prep.isSolidConfigured ? 'badge-pass' : 'badge-gray'}`} style={{ textTransform: 'none' }}>
                          {firstEnt?.origSampleUnit || 'ppb'}
                        </span>
                      </td>
                      {nonIS.map(iso => {
                        const ent = smp.analytes?.[iso];
                        return (
                          <td
                            key={iso}
                            className="num cell-clickable"
                            onMouseEnter={e => {
                              if (!ent?.origSampleFormula) return;
                              setHoverInfo({
                                x: e.clientX,
                                y: e.clientY,
                                title: `${smp.label} · ${iso}`,
                                formula: ent.origSampleFormula,
                                result: `${fmtVal(ent.origSampleConc)} ${ent.origSampleUnit}`,
                              });
                            }}
                            onMouseLeave={() => setHoverInfo(null)}
                          >
                            {fmtVal(ent?.origSampleConc)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Compact Hover Math Popover for Original Sample Matrix */}
      {hoverInfo && (
        <div
          className="q-hover-card"
          style={{
            left: Math.min(window.innerWidth - 360, hoverInfo.x + 14),
            top: Math.min(window.innerHeight - 110, hoverInfo.y + 12),
            width: 345,
          }}
        >
          <div className="q-hover-card-header">
            <strong>{hoverInfo.title}</strong>
            <span className="badge badge-pass" style={{ textTransform: 'none' }}>{hoverInfo.result}</span>
          </div>
          <div style={{ padding: '7px 10px', fontSize: 11.5 }}>
            <div className="text-muted" style={{ fontSize: 10.5, marginBottom: 2 }}>Original Sample Back-Calculation:</div>
            <div className="mono" style={{ fontWeight: 600 }}>{hoverInfo.formula} = {hoverInfo.result}</div>
          </div>
        </div>
      )}
    </div>
  );
}
