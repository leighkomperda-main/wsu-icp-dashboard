import { useState, useMemo } from 'react';

export default function QualityControlView({ evRun }) {
  const [displayMode, setDisplayMode] = useState('recovery'); // 'recovery' | 'error'

  const highRSDRows = useMemo(() => {
    if (!evRun) return [];
    const maxRSD = evRun.settings.qcLimits.maxRSDPct;
    const out = [];
    evRun.evaluatedSamples.forEach(smp => {
      evRun.analytes.forEach(iso => {
        if (evRun.calibrations?.[iso]?.isIS) return;
        const d = smp.analytes[iso];
        if (d?.rawRSD != null && d.rawRSD > maxRSD) {
          out.push({
            sample: smp.label,
            type: smp.type,
            isotope: iso,
            rsd: d.rawRSD,
            conc: d.activeConc,
            unit: evRun.units?.[iso] || 'ppb',
          });
        }
      });
    });
    return out.sort((a, b) => b.rsd - a.rsd).slice(0, 50);
  }, [evRun]);

  if (!evRun) return <div className="empty-box">Open a LabBook to view Quality Control results.</div>;

  const qc = evRun.qcSummary;
  const limits = evRun.settings.qcLimits;
  const nonIS = evRun.analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS);
  const stdAndQC = evRun.evaluatedSamples.filter(s => s.type === 'standard' || s.type === 'qc');

  const statusBadge = qc.overallStatus === 'pass'
    ? 'badge-pass'
    : qc.overallStatus === 'warn'
      ? 'badge-warn'
      : 'badge-fail';

  return (
    <div className="flex-col" style={{ height: '100%', overflow: 'hidden' }}>
      <div className="q-view-header">
        <div className="q-view-title">
          Quality Control Scorecard
          <span className={`badge ${statusBadge}`}>Overall: {qc.overallStatus.toUpperCase()}</span>
        </div>
        <div className="seg-group">
          <button className={`seg-btn ${displayMode === 'recovery' ? 'active' : ''}`} onClick={() => setDisplayMode('recovery')}>
            % Recovery (100% target)
          </button>
          <button className={`seg-btn ${displayMode === 'error' ? 'active' : ''}`} onClick={() => setDisplayMode('error')}>
            % Error (0% target)
          </button>
        </div>
      </div>

      <div className="q-view-scroll flex-col gap-3">
        {/* Executive KPI Scorecard */}
        <div className="q-kpi-grid" style={{ marginBottom: 0 }}>
          <div className="q-kpi-card">
            <div className="q-kpi-label">Calibration Linearity</div>
            <div className={`q-kpi-value ${qc.calPassCount === qc.calTotal && qc.calTotal > 0 ? 'text-pass' : 'text-warn'}`}>
              {qc.calPassCount} / {qc.calTotal}
            </div>
            <div className="q-kpi-sub">
              Avg R²: {qc.avgR2 != null ? qc.avgR2.toFixed(4) : 'N/A'} (min {limits.minR2})
            </div>
          </div>

          <div className="q-kpi-card">
            <div className="q-kpi-label">Standard Recoveries</div>
            <div className={`q-kpi-value ${qc.stdTotal > 0 && qc.stdPassCount / qc.stdTotal >= 0.9 ? 'text-pass' : 'text-warn'}`}>
              {qc.stdPassCount} / {qc.stdTotal}
            </div>
            <div className="q-kpi-sub">Within ±{limits.stdRecoveryPct}% tolerance</div>
          </div>

          <div className="q-kpi-card">
            <div className="q-kpi-label">Internal Standards</div>
            <div className={`q-kpi-value ${qc.isFailChecks === 0 ? 'text-pass' : 'text-fail'}`}>
              {qc.isPassChecks} / {qc.isTotalChecks}
            </div>
            <div className="q-kpi-sub">Window: {limits.isMinPct}–{limits.isMaxPct}%</div>
          </div>

          <div className="q-kpi-card">
            <div className="q-kpi-label">Replicate Precision</div>
            <div className={`q-kpi-value ${qc.highRSDCount === 0 ? 'text-pass' : 'text-warn'}`}>
              {qc.highRSDCount}
            </div>
            <div className="q-kpi-sub">Cells &gt; {limits.maxRSDPct}% RSD</div>
          </div>
        </div>

        {/* Standard & QC Recovery Matrix */}
        <div className="q-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: 12 }}>
              Standards &amp; QC Check Recovery Matrix (±{limits.stdRecoveryPct}% Pass / ±{limits.stdRecoveryPct * 2}% Warn)
            </span>
            <span className="text-muted" style={{ fontSize: 11 }}>{stdAndQC.length} standards / QC rows</span>
          </div>
          {stdAndQC.length === 0 ? (
            <div className="empty-box" style={{ padding: 24 }}>No standards or QC rows evaluated.</div>
          ) : (
            <div style={{ overflowX: 'auto', maxHeight: 340 }}>
              <table className="q-table">
                <thead>
                  <tr>
                    <th className="sticky-0" style={{ width: 36 }}>#</th>
                    <th className="sticky-1" style={{ width: 174 }}>Standard / QC</th>
                    <th>Type</th>
                    {nonIS.map(iso => (
                      <th key={iso} className="num">{iso}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stdAndQC.map((smp, idx) => {
                    const tol = smp.type === 'qc' ? limits.qcRecoveryPct : limits.stdRecoveryPct;
                    return (
                      <tr key={smp.id} className={`row-${smp.type}`}>
                        <td className="sticky-0 num text-muted">{idx + 1}</td>
                        <td className="sticky-1" style={{ fontWeight: 600 }}>{smp.label}</td>
                        <td>
                          <span className={`badge ${smp.type === 'qc' ? 'badge-warn' : 'badge-blue'}`}>
                            {smp.type === 'qc' ? 'QC' : 'STD'}
                          </span>
                        </td>
                        {nonIS.map(iso => {
                          const d = smp.analytes[iso];
                          const err = d?.errorPct;
                          const rec = d?.recoveryPct;
                          let cls = 'num';
                          if (err != null) {
                            const abs = Math.abs(err);
                            if (abs <= tol) cls += ' cell-pass';
                            else if (abs <= tol * 2) cls += ' cell-over';
                            else cls += ' cell-fail';
                          }
                          return (
                            <td key={iso} className={cls} title={d?.nominalConc != null ? `Nom: ${d.nominalConc} · Meas: ${d.activeConc?.toFixed(3)}` : ''}>
                              {err == null ? '—' : displayMode === 'recovery'
                                ? `${rec.toFixed(1)}%`
                                : `${err > 0 ? '+' : ''}${err.toFixed(1)}%`}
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

        {/* High %RSD Audit Table */}
        <div className="q-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-subtle)', fontWeight: 700, fontSize: 12 }}>
            Replicate Precision Audit (%RSD &gt; {limits.maxRSDPct}%)
          </div>
          {highRSDRows.length === 0 ? (
            <div style={{ padding: '14px 16px', fontSize: 12 }} className="text-pass">
              All evaluated sample replicates are within the {limits.maxRSDPct}% RSD threshold.
            </div>
          ) : (
            <div style={{ overflowX: 'auto', maxHeight: 240 }}>
              <table className="q-table">
                <thead>
                  <tr>
                    <th>Sample</th>
                    <th>Type</th>
                    <th>Analyte</th>
                    <th className="num">Conc.</th>
                    <th className="num">%RSD</th>
                  </tr>
                </thead>
                <tbody>
                  {highRSDRows.map((r, i) => (
                    <tr key={`${r.sample}-${r.isotope}-${i}`}>
                      <td style={{ fontWeight: 500 }}>{r.sample}</td>
                      <td><span className="badge badge-gray">{r.type}</span></td>
                      <td className="mono">{r.isotope}</td>
                      <td className="num">{r.conc != null ? `${r.conc.toFixed(3)} ${r.unit}` : '—'}</td>
                      <td className="num cell-fail">{r.rsd.toFixed(2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
