import { useState } from 'react';
import { QtegraLogo, IconUpload, IconSparkles } from './Icons';

export default function WelcomeView({ onAddFiles, onLoadDemo, parsing, errors }) {
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) onAddFiles(e.dataTransfer.files);
  };

  return (
    <div className="q-welcome">
      <div className="q-welcome-hero">
        <div className="flex items-center" style={{ justifyContent: 'center', gap: 10 }}>
          <QtegraLogo size={38} />
        </div>
        <h1>Qtegra Studio — ICP-MS Data Analysis</h1>
        <p>
          Modernized Thermo Qtegra ISDS LabBook environment for single-run quantification
          (calibration curves, 95% confidence bands, BEC/LoD, internal standards, blanks, QC)
          and multi-run comparison across sessions and acquisition modes.
        </p>
      </div>

      <div
        className={`q-dropzone ${dragging ? 'dragging' : ''}`}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <IconUpload size={34} />
        <div style={{ fontWeight: 600, fontSize: 14 }}>
          {parsing ? 'Parsing Qtegra LabBook files…' : 'Drop Qtegra export files or a saved .qstudio.json workspace here'}
        </div>
        <div className="text-secondary" style={{ fontSize: 12 }}>
          Supports single or multiple files simultaneously (STD, KED, ExtCal, Standard Addition) · Auto-saves locally in your browser without modifying original files
        </div>
        <div className="flex gap-2">
          {['.xml', '.xlsx', '.xls', '.csv', '.qstudio.json'].map(ext => (
            <span key={ext} className="badge badge-gray">{ext}</span>
          ))}
        </div>

        <div className="flex gap-3 wrap" style={{ marginTop: 8, justifyContent: 'center' }}>
          <label className="btn btn-primary btn-lg">
            <IconUpload size={15} />
            Open LabBook Files
            <input
              type="file"
              accept=".xml,.xlsx,.xls,.csv,.json"
              multiple
              onChange={e => {
                if (e.target.files?.length) onAddFiles(e.target.files);
                e.target.value = '';
              }}
              style={{ display: 'none' }}
            />
          </label>
          <button className="btn btn-lg" onClick={onLoadDemo}>
            <IconSparkles size={15} />
            Load Demo Dataset (STD + KED)
          </button>
        </div>

        {errors?.length > 0 && (
          <div style={{ width: '100%', marginTop: 8, textAlign: 'left' }}>
            {errors.map((err, i) => (
              <div key={i} className="badge badge-fail" style={{ display: 'block', marginTop: 4, textTransform: 'none', padding: '5px 10px' }}>
                {err}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="q-feature-grid">
        <div className="q-feature-card">
          <div className="q-feature-title">Full Qtegra LabBook</div>
          <div className="q-feature-desc">
            Editable Sample List, Dilution Factors, Analytes &amp; IS assignment, and Standards nominal editor.
          </div>
        </div>
        <div className="q-feature-card">
          <div className="q-feature-title">Live Quantification Engine</div>
          <div className="q-feature-desc">
            Linear, forced-zero &amp; quadratic fits, 1/x &amp; 1/x² weighting, 95% CI bands, BEC, LoD (3σ) &amp; LoQ (10σ).
          </div>
        </div>
        <div className="q-feature-card">
          <div className="q-feature-title">IS &amp; QC Monitoring</div>
          <div className="q-feature-desc">
            Internal standard 80–120% recovery bands, blank carryover tracking, standard recovery &amp; %RSD audit.
          </div>
        </div>
        <div className="q-feature-card">
          <div className="q-feature-title">Multi-Run Studio</div>
          <div className="q-feature-desc">
            Compare STD vs KED modes, overlay calibration curves, track sensitivity drift &amp; export Excel/PDF reports.
          </div>
        </div>
      </div>
    </div>
  );
}
