import { useMemo } from 'react';
import { buildCrossRunAlignment } from '../engine/sampleSyncEngine';

const WORKFLOW_STEPS = [
  {
    id: 'load',
    num: 1,
    shortTitle: 'Load Data',
    title: 'Step 1: Load Your ICP-MS Runs',
    primaryView: 'sample-list',
    matchingViews: [],
    whatToDo: 'Open one or more Thermo iCAP RQ export files (.xlsx, .xls, .xml, .csv) or reopen a saved .qstudio.json workspace.',
    whyItMatters: 'Your original files are never modified — all renames, standard selections, and prep entries auto-save safely in your browser.',
    actions: [
      { type: 'upload', label: 'Open Files' },
      { type: 'demo', label: 'Load Demo Runs' },
    ],
  },
  {
    id: 'samples',
    num: 2,
    shortTitle: 'Samples & Sync',
    title: 'Step 2: Verify Samples & Sync Names Across Runs',
    primaryView: 'sample-list',
    matchingViews: ['sample-list'],
    whatToDo: 'Check sample types (Blank, Standard, Unknown), enter dilution factors, and switch to Multi-Dataset mode to synchronize slightly different sample names across runs.',
    whyItMatters: 'Consistent sample names ensure multi-year graphs, summary tables, and Ask Your Data line up the same sites cleanly.',
    actions: [
      { view: 'sample-list', label: 'Sample List & Name Sync' },
    ],
  },
  {
    id: 'calibrate',
    num: 3,
    shortTitle: 'Standards & Cal',
    title: 'Step 3: Choose Standards & Inspect Calibration Curves',
    primaryView: 'calibration',
    matchingViews: ['standards', 'calibration', 'analytes', 'quantification'],
    whatToDo: 'Choose which calibration standards from your run to include, verify linearity (R² ≥ 0.995), and adjust fit type or 1/x weighting if low standards drift.',
    whyItMatters: 'Dropping saturated or contaminated standards immediately recalculates every unknown sample and updates LoD/BEC live.',
    actions: [
      { view: 'standards', label: 'Pick Standards' },
      { view: 'calibration', label: 'Calibration Curves' },
    ],
  },
  {
    id: 'prep',
    num: 4,
    shortTitle: 'IS, Blanks & Prep',
    title: 'Step 4: Check Internal Standards, Blanks & Digestion Prep',
    primaryView: 'back-calc',
    matchingViews: ['internal-standards', 'blanks-lod', 'back-calc'],
    whatToDo: 'Verify internal standard recovery (80–120%), optionally subtract a procedural/nitric digest blank, and enter weighed sample mass & digest volume to back-calculate solid concentrations (µg/g).',
    whyItMatters: 'IS drift correction and procedural blank subtraction remove matrix suppression and acid contamination before back-calculating original solid concentrations.',
    actions: [
      { view: 'internal-standards', label: 'Internal Standards' },
      { view: 'blanks-lod', label: 'Blanks & LoD' },
      { view: 'back-calc', label: 'Sample Prep & Back-Calc' },
    ],
  },
  {
    id: 'analyze',
    num: 5,
    shortTitle: 'Results & Graph',
    title: 'Step 5: Review Concentrations & Multi-Dataset Graphs',
    primaryView: 'concentration',
    matchingViews: [
      'concentration', 'intensities', 'qc', 'multi-graph', 'ask-data',
      'multi-overview', 'multi-samples', 'multi-calibration', 'multi-qc',
    ],
    whatToDo: 'Inspect final concentrations (click any value to see the clickable step-by-step math trace), graph across all uploaded datasets, or ask questions in plain English.',
    whyItMatters: 'Every reported number traces back to raw CPS, IS factor, blank offset, calibration slope, and sample prep multiplier.',
    actions: [
      { view: 'concentration', label: 'Concentration Table' },
      { view: 'multi-graph', label: 'Multi-Dataset Graph' },
      { view: 'ask-data', label: 'Ask Your Data' },
      { view: 'qc', label: 'QC Scorecard' },
    ],
  },
  {
    id: 'publish',
    num: 6,
    shortTitle: 'Publish & Save',
    title: 'Step 6: Export Publication Figures, Tables & Workspace',
    primaryView: 'pub-figures',
    matchingViews: ['pub-figures', 'pub-tables', 'pub-methods'],
    whatToDo: 'Style journal or WSU poster figures (Vector SVG & 600 DPI PNG), copy three-line tables to Word/PowerPoint, synthesize Methods text, and save a portable .qstudio.json workspace.',
    whyItMatters: 'Exported vector graphics drop cleanly into PowerPoint, Illustrator, or Canva, and your .qstudio.json file lets colleagues reopen your exact session.',
    actions: [
      { view: 'pub-figures', label: 'Figure Designer' },
      { view: 'pub-tables', label: 'Summary Tables' },
      { view: 'pub-methods', label: 'Methods Text' },
      { type: 'save', label: 'Save Workspace' },
    ],
  },
];

export default function WorkflowGuideBar({
  runs,
  activeRun,
  activeView,
  onSelectView,
  onAddFiles,
  onLoadDemo,
  onSaveSession,
  onHide,
}) {
  const activeStepIdx = useMemo(() => {
    if (!runs.length) return 0;
    const found = WORKFLOW_STEPS.findIndex(st => st.matchingViews.includes(activeView));
    return found >= 0 ? found : 4;
  }, [runs.length, activeView]);

  const statusMeta = useMemo(() => {
    const hasRuns = runs.length > 0;
    let mismatched = 0;
    if (runs.length >= 2) {
      const aligned = buildCrossRunAlignment(runs, { sampleTypes: ['unknown'] });
      mismatched = aligned.filter(r => !r.isFullMatch).length;
    }
    const avgR2 = activeRun?.qcSummary?.avgR2 ?? null;
    const globalExcl = new Set(activeRun?.settings?.globalExcludedStandards || []);
    const activeStds = (activeRun?.standards || []).filter(x => !globalExcl.has(x.id)).length;
    const totalStds = activeRun?.standards?.length || 0;
    const preppedCount = (activeRun?.unknowns || []).filter(u => u.prep?.isSolidConfigured).length;
    const isFail = activeRun?.qcSummary?.isFailChecks || 0;

    return {
      loadDone: hasRuns,
      loadTag: hasRuns ? `${runs.length} run${runs.length === 1 ? '' : 's'}` : 'Empty',
      samplesDone: hasRuns && mismatched === 0,
      samplesTag: !hasRuns ? '' : runs.length >= 2 ? (mismatched === 0 ? 'Aligned' : `${mismatched} partial`) : `${activeRun?.samples?.length || 0} smp`,
      calDone: avgR2 != null && avgR2 >= 0.995,
      calTag: avgR2 != null ? `R² ${avgR2.toFixed(4)} · ${activeStds}/${totalStds}` : '',
      prepDone: hasRuns && isFail === 0,
      prepTag: hasRuns ? (preppedCount > 0 ? `Prep ${preppedCount}` : isFail === 0 ? 'IS OK' : `${isFail} IS warn`) : '',
    };
  }, [runs, activeRun]);

  const step = WORKFLOW_STEPS[activeStepIdx];
  const prevStep = activeStepIdx > 0 ? WORKFLOW_STEPS[activeStepIdx - 1] : null;
  const nextStep = activeStepIdx < WORKFLOW_STEPS.length - 1 ? WORKFLOW_STEPS[activeStepIdx + 1] : null;

  const isStepDone = (id) => {
    if (id === 'load') return statusMeta.loadDone;
    if (id === 'samples') return statusMeta.samplesDone;
    if (id === 'calibrate') return statusMeta.calDone;
    if (id === 'prep') return statusMeta.prepDone;
    return false;
  };

  const stepTag = (id) => {
    if (id === 'load') return statusMeta.loadTag;
    if (id === 'samples') return statusMeta.samplesTag;
    if (id === 'calibrate') return statusMeta.calTag;
    if (id === 'prep') return statusMeta.prepTag;
    return '';
  };

  const goToStep = (st) => {
    if (!st) return;
    if (st.id === 'load' && !runs.length) return;
    onSelectView(st.primaryView);
  };

  return (
    <div className="q-guide-bar">
      {/* Compact 6-Step Progress Strip */}
      <div className="q-guide-steps">
        <div className="q-guide-step-list">
          {WORKFLOW_STEPS.map((st, idx) => {
            const isActive = idx === activeStepIdx;
            const done = isStepDone(st.id);
            const tag = stepTag(st.id);
            return (
              <button
                key={st.id}
                type="button"
                className={`q-guide-step ${isActive ? 'active' : ''} ${done ? 'done' : ''}`}
                onClick={() => goToStep(st)}
                disabled={idx > 0 && !runs.length}
                title={st.title}
              >
                <span className="q-guide-num">{done && !isActive ? '✓' : st.num}</span>
                <span>{st.shortTitle}</span>
                {tag && <span className="q-guide-tag">{tag}</span>}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1" style={{ flexShrink: 0 }}>
          <button
            type="button"
            className="q-nav-btn"
            disabled={!prevStep || !runs.length}
            onClick={() => goToStep(prevStep)}
            title={prevStep ? `Previous: ${prevStep.shortTitle}` : ''}
          >
            ← Prev Step
          </button>
          <button
            type="button"
            className="q-nav-btn"
            disabled={!nextStep || !runs.length}
            onClick={() => goToStep(nextStep)}
            title={nextStep ? `Next: ${nextStep.shortTitle}` : ''}
          >
            Next Step →
          </button>
          <button
            type="button"
            className="q-nav-btn q-nav-clear"
            onClick={onHide}
            title="Hide step-by-step workflow guide (re-enable anytime via Step Guide in the top bar)"
          >
            Hide Guide
          </button>
        </div>
      </div>

      {/* Plain-English Step Explanation & Quick Actions */}
      <div className="q-guide-detail">
        <div className="q-guide-copy">
          <strong>{step.title}:</strong>{' '}
          <span>{step.whatToDo}</span>{' '}
          <span className="text-muted">({step.whyItMatters})</span>
        </div>
        <div className="flex items-center gap-1 wrap" style={{ flexShrink: 0 }}>
          {step.actions.map((act, i) => {
            if (act.type === 'upload') {
              return (
                <label key={i} className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                  {act.label}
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
              );
            }
            if (act.type === 'demo') {
              return (
                <button key={i} type="button" className="btn btn-sm" onClick={onLoadDemo}>
                  {act.label}
                </button>
              );
            }
            if (act.type === 'save') {
              return (
                <button key={i} type="button" className="btn btn-sm btn-primary" disabled={!runs.length} onClick={onSaveSession}>
                  {act.label}
                </button>
              );
            }
            return (
              <button
                key={i}
                type="button"
                className={`btn btn-sm ${activeView === act.view ? 'btn-primary' : ''}`}
                disabled={!runs.length}
                onClick={() => onSelectView(act.view)}
              >
                {act.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
