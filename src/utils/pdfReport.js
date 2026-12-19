/**
 * Qtegra-Style Calibration & Analysis PDF Report Generator
 * Uses jsPDF to render a crisp, multi-page report modeled on Thermo Qtegra ISDS reports.
 */
import { jsPDF } from 'jspdf';

function fmtNum(v, digits = 3) {
  if (v === null || v === undefined || isNaN(v)) return 'N/A';
  if (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-2 && v !== 0)) return v.toExponential(2);
  return v.toFixed(digits);
}

export function exportQtegraPDFReport(evRun) {
  if (!evRun) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = 16;

  const drawHeader = (subtitle = 'Calibration & Analysis Report') => {
    doc.setFillColor(0, 102, 179); // Thermo Scientific blue
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('QTEGRA STUDIO', margin, 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(subtitle, margin + 42, 10.5);
    doc.text(new Date().toLocaleString(), pageW - margin, 10.5, { align: 'right' });
    doc.setTextColor(30, 41, 59);
    y = 25;
  };

  const ensureSpace = (neededMm, sectionTitle) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      drawHeader(sectionTitle || 'Calibration & Analysis Report');
    }
  };

  drawHeader();

  // LabBook Metadata Box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, y, pageW - margin * 2, 22, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`LabBook: ${evRun.filename}`, margin + 4, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const s = evRun.settings || {};
  const qc = evRun.qcSummary || {};
  doc.text(
    `Instrument: Thermo iCAP RQ   |   Modes: ${(evRun.modes || []).join(', ')}   |   Method: ${evRun.calibrationMethod}`,
    margin + 4,
    y + 12.5
  );
  doc.text(
    `Fit: ${s.fitOrder || 'linear'} (${s.weighting || 'none'})   |   IS Correction: ${s.useISCorrection ? 'ON' : 'OFF'}   |   Blank Sub: ${s.blankSubtraction || 'none'}   |   QC: ${(qc.overallStatus || 'pass').toUpperCase()}`,
    margin + 4,
    y + 18.2
  );
  y += 29;

  // ── Section 1: Calibration Summary Table ──
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 102, 179);
  doc.text('1. Calibration Curves & Detection Limits', margin, y);
  y += 5;

  const calCols = [
    { label: 'Analyte', x: margin, w: 28 },
    { label: 'Equation f(x)', x: margin + 28, w: 56 },
    { label: 'R²', x: margin + 84, w: 18 },
    { label: 'BEC', x: margin + 102, w: 22 },
    { label: 'LoD (3σ)', x: margin + 124, w: 22 },
    { label: 'LoQ (10σ)', x: margin + 146, w: 22 },
    { label: 'IS', x: margin + 168, w: 20 },
  ];

  const drawTableHeader = (cols) => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    cols.forEach(c => doc.text(c.label, c.x + 1.5, y + 4.4));
    y += 6.5;
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'normal');
  };

  drawTableHeader(calCols);
  const nonISAnalytes = evRun.analytes.filter(iso => !evRun.calibrations?.[iso]?.isIS);
  nonISAnalytes.forEach((iso, idx) => {
    ensureSpace(7, 'Calibration Curves & Detection Limits');
    if (y === 25) drawTableHeader(calCols);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageW - margin * 2, 5.8, 'F');
    }
    const cal = evRun.calibrations?.[iso];
    const f = cal?.fit;
    doc.setFontSize(7.5);
    doc.text(iso.slice(0, 16), calCols[0].x + 1.5, y + 4);
    doc.text((f?.equationStr || 'Pre-calibrated / N/A').slice(0, 34), calCols[1].x + 1.5, y + 4);
    doc.text(f ? f.r2.toFixed(4) : 'N/A', calCols[2].x + 1.5, y + 4);
    doc.text(cal?.bec != null ? `${fmtNum(cal.bec, 2)} ${cal.unit}` : 'N/A', calCols[3].x + 1.5, y + 4);
    doc.text(cal?.lod != null ? fmtNum(cal.lod, 2) : 'N/A', calCols[4].x + 1.5, y + 4);
    doc.text(cal?.loq != null ? fmtNum(cal.loq, 2) : 'N/A', calCols[5].x + 1.5, y + 4);
    doc.text((cal?.assignedIS || '—').slice(0, 12), calCols[6].x + 1.5, y + 4);
    y += 5.8;
  });

  y += 8;

  // ── Section 2: Internal Standards Summary ──
  if (evRun.internalStandards?.length) {
    ensureSpace(24, 'Internal Standards Summary');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 102, 179);
    doc.text('2. Internal Standards Stability', margin, y);
    y += 5;

    const isCols = [
      { label: 'IS Isotope', x: margin, w: 34 },
      { label: 'Reference CPS', x: margin + 34, w: 34 },
      { label: 'Mean Recovery', x: margin + 68, w: 30 },
      { label: 'Min – Max %', x: margin + 98, w: 36 },
      { label: 'Stability %RSD', x: margin + 134, w: 28 },
      { label: 'Out of Range', x: margin + 162, w: 26 },
    ];
    drawTableHeader(isCols);

    evRun.internalStandards.forEach((isIso, idx) => {
      const st = evRun.isStats?.[isIso];
      if (!st) return;
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, pageW - margin * 2, 5.8, 'F');
      }
      doc.setFontSize(7.5);
      doc.text(isIso, isCols[0].x + 1.5, y + 4);
      doc.text(st.refCPS != null ? Math.round(st.refCPS).toLocaleString() : 'N/A', isCols[1].x + 1.5, y + 4);
      doc.text(st.meanPct != null ? `${st.meanPct.toFixed(1)}%` : 'N/A', isCols[2].x + 1.5, y + 4);
      doc.text(st.minPct != null ? `${st.minPct.toFixed(1)}% – ${st.maxPct.toFixed(1)}%` : 'N/A', isCols[3].x + 1.5, y + 4);
      doc.text(st.rsdPct != null ? `${st.rsdPct.toFixed(2)}%` : 'N/A', isCols[4].x + 1.5, y + 4);
      doc.text(`${st.failCount} / ${st.totalEvaluated}`, isCols[5].x + 1.5, y + 4);
      y += 5.8;
    });
    y += 8;
  }

  // ── Section 3: Unknown Sample Concentrations (first 8 analytes per block) ──
  if (evRun.unknowns?.length) {
    ensureSpace(26, 'Sample Concentrations');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 102, 179);
    doc.text('3. Unknown Sample Concentrations', margin, y);
    y += 5;

    const displayAnalytes = nonISAnalytes.slice(0, 7);
    const labelW = 44;
    const dfW = 12;
    const colW = (pageW - margin * 2 - labelW - dfW) / Math.max(1, displayAnalytes.length);
    const smpCols = [
      { label: 'Sample', x: margin, w: labelW },
      { label: 'DF', x: margin + labelW, w: dfW },
      ...displayAnalytes.map((iso, i) => ({
        label: iso.replace(/\s*\([^)]+\)/, ''),
        x: margin + labelW + dfW + i * colW,
        w: colW,
      })),
    ];

    drawTableHeader(smpCols);
    evRun.unknowns.forEach((smp, idx) => {
      ensureSpace(7, 'Sample Concentrations');
      if (y === 25) drawTableHeader(smpCols);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, pageW - margin * 2, 5.8, 'F');
      }
      doc.setFontSize(7.2);
      doc.text(smp.label.slice(0, 24), smpCols[0].x + 1.5, y + 4);
      doc.text(String(smp.dilutionFactor || 1), smpCols[1].x + 1.5, y + 4);
      displayAnalytes.forEach((iso, i) => {
        const val = smp.analytes[iso]?.activeConc;
        doc.text(val != null ? fmtNum(val, 2) : '—', smpCols[i + 2].x + 1.5, y + 4);
      });
      y += 5.8;
    });

    if (nonISAnalytes.length > displayAnalytes.length) {
      y += 3;
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Note: Showing first ${displayAnalytes.length} of ${nonISAnalytes.length} analytes. Use Excel Export for the complete concentration matrix.`,
        margin,
        y + 3
      );
    }
  }

  // Page footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('WSU College of Science · Qtegra Studio ICP-MS', margin, pageH - 8);
    doc.text(`${p} / ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  const outName = evRun.filename.replace(/\.[^.]+$/, '') + '_QtegraReport.pdf';
  doc.save(outName);
}
