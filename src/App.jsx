import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import './styles/globals.css';
import './styles/qtegra.css';
import { parseFile } from './parsers/icpParser';
import {
  createDefaultMethodSettings,
  evaluateRun,
  generateDemoLabBooks,
} from './engine/icpEngine';
import {
  exportEvaluatedRunToExcel,
  exportMultiRunComparisonToExcel,
} from './utils/excelExport';
import { exportQtegraPDFReport } from './utils/pdfReport';
import { exportSessionFile, parseSessionFile } from './utils/sessionIO';
import {
  loadWorkspaceFromBrowser,
  saveWorkspaceToBrowser,
  clearWorkspaceInBrowser,
} from './utils/workspaceStore';
import { computeRunImpactSummary } from './utils/formulaExplain';
import { createDefaultStudyMeta, generateDemoMultiYearTransect } from './engine/studyEngine';

import QtegraRibbon from './components/QtegraRibbon';
import ThermoRibbon from './components/ThermoRibbon';
import RibbonLabBookRail from './components/RibbonLabBookRail';
import WorkflowGuideBar from './components/WorkflowGuideBar';
import LabBookSidebar from './components/LabBookSidebar';
import NavigationBar, { VIEW_META } from './components/NavigationBar';
import WelcomeView from './components/WelcomeView';
import SampleListView from './components/SampleListView';
import SamplePrepView from './components/SamplePrepView';
import {
  AnalytesSetupView,
  StandardsSetupView,
  QuantificationSetupView,
} from './components/SetupViews';
import ResultsMatrixView from './components/ResultsMatrixView';
import CalibrationWorkspace from './components/CalibrationWorkspace';
import InternalStandardsView from './components/InternalStandardsView';
import BlanksLodView from './components/BlanksLodView';
import QualityControlView from './components/QualityControlView';
import MultiRunStudio from './components/MultiRunStudio';
import MultiDatasetGraphView from './components/MultiDatasetGraphView';
import PublicationStudio from './components/PublicationStudio';
import AskDataView from './components/AskDataView';

const DEFAULT_PUB_CONFIG = {
  targetUnit: 'ppb',
  digestionCfg: { sampleMassG: 0.5, finalVolMl: 50 },
  styleKey: 'acs',
  paletteKey: 'okabe_ito',
  sizeKey: 'journal_2col',
  dataSourceMode: 'single', // 'single' | 'multi'
  selectedRunIds: [],
  multiDraft: null,
};

function buildNavHash(view, runId) {
  const v = encodeURIComponent(view || 'concentration');
  return runId ? `#view=${v}&run=${encodeURIComponent(runId)}` : `#view=${v}`;
}

function safePushHistory(state, view, runId) {
  const hash = buildNavHash(view, runId);
  try {
    window.history.pushState(state, '', hash);
  } catch {
    try {
      window.location.hash = hash;
    } catch {
      // Ignore in restricted environments
    }
  }
}

function safeReplaceHistory(state, hash = '#home') {
  try {
    window.history.replaceState(state, '', hash);
  } catch {
    // Ignore in restricted environments
  }
}

export default function App() {
  const [runs, setRuns] = useState([]);
  const [settingsByRunId, setSettingsByRunId] = useState({});
  const [baselineSettingsByRunId, setBaselineSettingsByRunId] = useState({});
  const [settingsHistoryByRunId, setSettingsHistoryByRunId] = useState({});
  const [customGroupsByRunId, setCustomGroupsByRunId] = useState({});
  const [studyMeta, setStudyMeta] = useState({ runYears: {}, siteOrder: [] });
  const [pubConfig, setPubConfig] = useState(DEFAULT_PUB_CONFIG);
  const [activeRunId, setActiveRunId] = useState(null);
  const [activeView, setActiveView] = useState('concentration');
  const [navFocus, setNavFocus] = useState({ sampleId: null, isotope: null, seq: 0 });
  const [selectedCellByRunId, setSelectedCellByRunId] = useState({});
  const [selectedCompareIds, setSelectedCompareIds] = useState([]);
  const [theme, setTheme] = useState('light');
  const [uiLayout, setUiLayout] = useState('ribbon'); // 'ribbon' | 'classic'
  const [uiComplexity, setUiComplexity] = useState('simple'); // 'simple' | 'advanced'
  const [showWorkflowGuide, setShowWorkflowGuide] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [parseErrors, setParseErrors] = useState([]);

  // Persistence & navigation state
  const [hasHydrated, setHasHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saving' | 'saved'
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [navStack, setNavStack] = useState([{ view: 'concentration', runId: null, sampleId: null, isotope: null }]);
  const [navIndex, setNavIndex] = useState(0);
  const [navToast, setNavToast] = useState(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const navStackRef = useRef(navStack);
  const navIndexRef = useRef(navIndex);
  const runsCountRef = useRef(0);
  const toastTimerRef = useRef(null);
  const historyInitializedRef = useRef(false);
  const allowLeaveRef = useRef(false);

  navStackRef.current = navStack;
  navIndexRef.current = navIndex;
  runsCountRef.current = runs.length;

  const showToast = useCallback((msg) => {
    setNavToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setNavToast(null), 2600);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // 1. Hydrate workspace automatically from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await loadWorkspaceFromBrowser();
        if (cancelled) return;
        if (saved && Array.isArray(saved.runs)) {
          const restoredRunId = saved.activeRunId ?? saved.runs[0]?.id ?? null;
          const restoredView = saved.activeView || 'concentration';
          setRuns(saved.runs);
          setSettingsByRunId(saved.settingsByRunId || {});
          setBaselineSettingsByRunId(saved.baselineSettingsByRunId || saved.settingsByRunId || {});
          setCustomGroupsByRunId(saved.customGroupsByRunId || {});
          if (saved.studyMeta) setStudyMeta(saved.studyMeta);
          if (saved.pubConfig && Object.keys(saved.pubConfig).length) {
            setPubConfig(prev => ({ ...prev, ...saved.pubConfig }));
          }
          setActiveRunId(restoredRunId);
          setActiveView(restoredView);
          setSelectedCompareIds(
            Array.isArray(saved.selectedCompareIds) && saved.selectedCompareIds.length
              ? saved.selectedCompareIds
              : saved.runs.map(r => r.id)
          );
          if (saved.selectedCellByRunId) setSelectedCellByRunId(saved.selectedCellByRunId);
          if (saved.theme === 'dark' || saved.theme === 'light') setTheme(saved.theme);
          if (saved.uiLayout === 'ribbon' || saved.uiLayout === 'classic') setUiLayout(saved.uiLayout);
          if (saved.uiComplexity === 'simple' || saved.uiComplexity === 'advanced') setUiComplexity(saved.uiComplexity);
          if (typeof saved.showWorkflowGuide === 'boolean') setShowWorkflowGuide(saved.showWorkflowGuide);
          if (saved.savedAt) setLastSavedAt(saved.savedAt);

          const initialEntry = { view: restoredView, runId: restoredRunId, sampleId: null, isotope: null };
          setNavStack([initialEntry]);
          setNavIndex(0);
        }
      } finally {
        if (!cancelled) setHasHydrated(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 2. Initialize browser history guard entry right after hydration so accidental Back stays inside app
  useEffect(() => {
    if (!hasHydrated || historyInitializedRef.current) return;
    historyInitializedRef.current = true;
    const initial = navStackRef.current[0] || { view: activeView, runId: activeRunId, sampleId: null, isotope: null };
    safeReplaceHistory({ qtegraGuard: true }, '#home');
    safePushHistory({ qtegraNav: true, idx: 0, ...initial }, initial.view, initial.runId);
  }, [hasHydrated, activeView, activeRunId]);

  // 3. Debounced auto-save to IndexedDB (always saves raw immutable `runs`, never `evaluatedRuns`)
  useEffect(() => {
    if (!hasHydrated) return;
    setSaveStatus('saving');
    const timer = setTimeout(async () => {
      const res = await saveWorkspaceToBrowser({
        runs,
        settingsByRunId,
        baselineSettingsByRunId,
        customGroupsByRunId,
        studyMeta,
        pubConfig,
        activeRunId,
        activeView,
        selectedCompareIds,
        selectedCellByRunId,
        theme,
        uiLayout,
        uiComplexity,
        showWorkflowGuide,
      });
      setSaveStatus('saved');
      if (res?.ok && res.savedAt) setLastSavedAt(res.savedAt);
    }, 450);
    return () => clearTimeout(timer);
  }, [
    hasHydrated,
    runs,
    settingsByRunId,
    baselineSettingsByRunId,
    customGroupsByRunId,
    studyMeta,
    pubConfig,
    activeRunId,
    activeView,
    selectedCompareIds,
    selectedCellByRunId,
    theme,
    uiLayout,
    uiComplexity,
    showWorkflowGuide,
  ]);

  const evaluatedRuns = useMemo(() => {
    return runs.map(r => evaluateRun(r, settingsByRunId[r.id]));
  }, [runs, settingsByRunId]);

  // Keep studyMeta (collection years & site display order) in sync as runs load OR samples are renamed
  const siteLabelSignature = useMemo(
    () => evaluatedRuns.map(r => `${r.id}:${(r.unknowns || []).map(u => u.label).join('|')}`).join(';;'),
    [evaluatedRuns]
  );

  useEffect(() => {
    if (!evaluatedRuns.length) return;
    setStudyMeta(prev => createDefaultStudyMeta(evaluatedRuns, prev));
  }, [siteLabelSignature]);

  const activeRun = useMemo(
    () => evaluatedRuns.find(r => r.id === activeRunId) || evaluatedRuns[0] || null,
    [evaluatedRuns, activeRunId]
  );

  // Baseline evaluated run for live "Before vs After" impact comparison
  const baselineEvaluatedRun = useMemo(() => {
    if (!activeRun) return null;
    const rawRun = runs.find(r => r.id === activeRun.id);
    const baseSettings = baselineSettingsByRunId[activeRun.id];
    if (!rawRun || !baseSettings) return null;
    return evaluateRun(rawRun, baseSettings);
  }, [activeRun, runs, baselineSettingsByRunId]);

  const impactSummary = useMemo(
    () => computeRunImpactSummary(baselineEvaluatedRun, activeRun),
    [baselineEvaluatedRun, activeRun]
  );

  // 4. Unified navigation helper synced with browser History API
  const navigateTo = useCallback(({ view, runId, sampleId = null, isotope = null }) => {
    const cur = navStackRef.current[navIndexRef.current] || { view: 'concentration', runId: null };
    const nextView = view || cur.view || 'concentration';
    const nextRunId = runId !== undefined ? runId : (cur.runId ?? activeRunId);

    const sameTarget = nextView === cur.view && nextRunId === cur.runId && !sampleId && !isotope;
    setActiveView(nextView);
    if (runId !== undefined) setActiveRunId(nextRunId);

    if (sampleId || isotope) {
      setNavFocus({ sampleId, isotope, seq: Date.now() });
      const targetRun = evaluatedRuns.find(r => r.id === nextRunId) || activeRun;
      if (targetRun && sampleId) {
        setSelectedCellByRunId(prev => ({
          ...prev,
          [targetRun.id]: {
            sampleId,
            isotope: isotope || prev[targetRun.id]?.isotope || targetRun.analytes[0],
          },
        }));
      }
    }

    if (sameTarget) return;

    const entry = { view: nextView, runId: nextRunId, sampleId, isotope };
    const truncated = navStackRef.current.slice(0, navIndexRef.current + 1);
    const nextStack = [...truncated, entry].slice(-60);
    const nextIdx = nextStack.length - 1;
    setNavStack(nextStack);
    setNavIndex(nextIdx);
    safePushHistory({ qtegraNav: true, idx: nextIdx, ...entry }, nextView, nextRunId);
  }, [activeRunId, activeRun, evaluatedRuns]);

  const handleSelectView = useCallback((view) => {
    navigateTo({ view });
  }, [navigateTo]);

  const handleSelectRun = useCallback((runId) => {
    navigateTo({ runId });
  }, [navigateTo]);

  const handleNavBack = useCallback(() => {
    if (navIndexRef.current <= 0) return;
    if (window.history.state?.qtegraNav) {
      window.history.back();
    } else {
      const targetIdx = navIndexRef.current - 1;
      const entry = navStackRef.current[targetIdx];
      if (!entry) return;
      setNavIndex(targetIdx);
      setActiveView(entry.view);
      if (entry.runId !== undefined) setActiveRunId(entry.runId);
    }
  }, []);

  const handleNavForward = useCallback(() => {
    if (navIndexRef.current >= navStackRef.current.length - 1) return;
    if (window.history.state?.qtegraNav) {
      window.history.forward();
    } else {
      const targetIdx = navIndexRef.current + 1;
      const entry = navStackRef.current[targetIdx];
      if (!entry) return;
      setNavIndex(targetIdx);
      setActiveView(entry.view);
      if (entry.runId !== undefined) setActiveRunId(entry.runId);
    }
  }, []);

  // Listen to browser Back / Forward (popstate) and guard against accidental exit
  useEffect(() => {
    const onPopState = (e) => {
      const st = e.state;
      if (st?.qtegraNav) {
        const stack = navStackRef.current;
        const idx = typeof st.idx === 'number' && st.idx >= 0 && st.idx < stack.length
          ? st.idx
          : Math.max(0, navIndexRef.current - 1);
        setNavIndex(idx);
        if (st.view) setActiveView(st.view);
        if (st.runId !== undefined) setActiveRunId(st.runId);
        if (st.sampleId || st.isotope) {
          setNavFocus({ sampleId: st.sampleId || null, isotope: st.isotope || null, seq: Date.now() });
        }
        return;
      }

      // Hit our guard state (last step before backing out of workspace) -> show confirmation popup!
      if (st?.qtegraGuard && runsCountRef.current > 0) {
        if (allowLeaveRef.current) return;
        const cur = navStackRef.current[navIndexRef.current] || { view: 'concentration', runId: null };
        safePushHistory({ qtegraNav: true, idx: navIndexRef.current, ...cur }, cur.view, cur.runId);
        setShowLeaveConfirm(true);
      }
    };

    const onBeforeUnload = (e) => {
      if (runsCountRef.current > 0 && !allowLeaveRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowLeaveConfirm(false);
        return;
      }
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleNavBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        handleNavForward();
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleNavBack, handleNavForward, showToast]);

  const registerRuns = useCallback((newRuns) => {
    if (!newRuns.length) return;
    setRuns(prev => {
      const existingNames = new Set(prev.map(r => r.filename));
      const fresh = newRuns.filter(r => !existingNames.has(r.filename));
      if (!fresh.length) return prev;

      setSettingsByRunId(prevSettings => {
        const next = { ...prevSettings };
        fresh.forEach(r => {
          next[r.id] = createDefaultMethodSettings(r);
        });
        return next;
      });

      setBaselineSettingsByRunId(prevBase => {
        const next = { ...prevBase };
        fresh.forEach(r => {
          next[r.id] = createDefaultMethodSettings(r);
        });
        return next;
      });

      setSelectedCompareIds(prevIds => Array.from(new Set([...prevIds, ...fresh.map(r => r.id)])));
      setActiveRunId(fresh[0].id);
      return [...prev, ...fresh];
    });
  }, []);

  const handleAddFiles = useCallback(async (fileList) => {
    const files = Array.from(fileList);
    const sessionFiles = files.filter(f => /\.json$/i.test(f.name));
    const dataFiles = files.filter(f => /\.(xml|xlsx|xls|csv)$/i.test(f.name));

    if (!sessionFiles.length && !dataFiles.length) {
      setParseErrors(['No supported files found. Please select .xml, .xlsx, .xls, .csv, or .qstudio.json files.']);
      return;
    }

    setParsing(true);
    setParseErrors([]);
    const errs = [];

    // Restore portable .qstudio.json workspace if provided
    for (const sf of sessionFiles) {
      try {
        const text = await sf.text();
        const session = parseSessionFile(text);
        setRuns(session.runs);
        setSettingsByRunId(session.settingsByRunId);
        setBaselineSettingsByRunId(session.baselineSettingsByRunId || session.settingsByRunId);
        setSettingsHistoryByRunId({});
        setCustomGroupsByRunId(session.customGroupsByRunId);
        if (session.studyMeta) setStudyMeta(session.studyMeta);
        if (session.pubConfig && Object.keys(session.pubConfig).length) {
          setPubConfig(prev => ({ ...prev, ...session.pubConfig }));
        }
        setSelectedCompareIds(session.selectedCompareIds || session.runs.map(r => r.id));
        const restoredRunId = session.activeRunId ?? session.runs[0]?.id ?? null;
        const restoredView = session.activeView || 'concentration';
        setActiveRunId(restoredRunId);
        setActiveView(restoredView);
        showToast(`Loaded workspace: ${sf.name}`);
      } catch (e) {
        errs.push(`${sf.name}: ${e.message}`);
      }
    }

    const loaded = [];
    for (const file of dataFiles) {
      try {
        loaded.push(await parseFile(file));
      } catch (e) {
        console.error(`Failed to parse ${file.name}:`, e);
        errs.push(`${file.name}: ${e.message}`);
      }
    }

    setParsing(false);
    if (errs.length) setParseErrors(errs);
    if (loaded.length) registerRuns(loaded);
  }, [registerRuns, showToast]);

  const handleLoadDemo = useCallback(() => {
    const demoRuns = generateDemoLabBooks();
    registerRuns(demoRuns);
    setParseErrors([]);
  }, [registerRuns]);

  const handleLoadMultiYearDemo = useCallback(() => {
    const demoRuns = generateDemoMultiYearTransect();
    setRuns(demoRuns);
    const nextSettings = {};
    demoRuns.forEach(r => { nextSettings[r.id] = createDefaultMethodSettings(r); });
    setSettingsByRunId(nextSettings);
    setBaselineSettingsByRunId(nextSettings);
    setSettingsHistoryByRunId({});
    setSelectedCompareIds(demoRuns.map(r => r.id));
    setActiveRunId(demoRuns[0].id);
    setStudyMeta(createDefaultStudyMeta(demoRuns.map(r => evaluateRun(r, nextSettings[r.id])), null));
    navigateTo({ view: 'ask-data', runId: demoRuns[0].id });
    setParseErrors([]);
  }, [navigateTo]);

  const handleSaveSession = useCallback(() => {
    if (!runs.length) return;
    exportSessionFile({
      runs,
      settingsByRunId,
      baselineSettingsByRunId,
      customGroupsByRunId,
      studyMeta,
      pubConfig,
      activeRunId,
      activeView,
      selectedCompareIds,
    });
    showToast('Saved portable .qstudio.json workspace file');
  }, [runs, settingsByRunId, baselineSettingsByRunId, customGroupsByRunId, studyMeta, pubConfig, activeRunId, activeView, selectedCompareIds, showToast]);

  const handleClearWorkspace = useCallback(async () => {
    if (!runs.length) return;
    const ok = window.confirm('Clear all loaded LabBooks and reset the local browser workspace? Your original data files on disk are untouched.');
    if (!ok) return;
    setRuns([]);
    setSettingsByRunId({});
    setBaselineSettingsByRunId({});
    setSettingsHistoryByRunId({});
    setCustomGroupsByRunId({});
    setStudyMeta({ runYears: {}, siteOrder: [] });
    setSelectedCompareIds([]);
    setSelectedCellByRunId({});
    setActiveRunId(null);
    setActiveView('concentration');
    setNavStack([{ view: 'concentration', runId: null, sampleId: null, isotope: null }]);
    setNavIndex(0);
    await clearWorkspaceInBrowser();
    setLastSavedAt(null);
    showToast('Workspace cleared');
  }, [runs.length, showToast]);

  const handleRemoveRun = useCallback((id) => {
    setRuns(prev => {
      const next = prev.filter(r => r.id !== id);
      if (activeRunId === id) setActiveRunId(next[0]?.id ?? null);
      return next;
    });
    setSelectedCompareIds(prev => prev.filter(x => x !== id));
    setSettingsByRunId(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setCustomGroupsByRunId(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }, [activeRunId]);

  const handleUpdateSettingsForRun = useCallback((runId, nextSettings) => {
    if (!runId || !nextSettings) return;
    setSettingsByRunId(prev => {
      const current = prev[runId];
      if (current) {
        setSettingsHistoryByRunId(hPrev => ({
          ...hPrev,
          [runId]: [...(hPrev[runId] || []).slice(-19), current],
        }));
      }
      return { ...prev, [runId]: nextSettings };
    });
  }, []);

  const handleBatchUpdateRunSettings = useCallback((updatesByRunId) => {
    if (!updatesByRunId || !Object.keys(updatesByRunId).length) return;
    setSettingsByRunId(prev => {
      const next = { ...prev };
      setSettingsHistoryByRunId(hPrev => {
        const nextHist = { ...hPrev };
        Object.keys(updatesByRunId).forEach(runId => {
          if (prev[runId]) {
            nextHist[runId] = [...(nextHist[runId] || []).slice(-19), prev[runId]];
          }
        });
        return nextHist;
      });
      Object.entries(updatesByRunId).forEach(([runId, s]) => {
        next[runId] = s;
      });
      return next;
    });
  }, []);

  const handleUpdateActiveSettings = useCallback((nextSettings) => {
    if (!activeRun) return;
    handleUpdateSettingsForRun(activeRun.id, nextSettings);
  }, [activeRun, handleUpdateSettingsForRun]);

  const handleUndoActiveSettings = useCallback(() => {
    if (!activeRun) return;
    const runId = activeRun.id;
    const stack = settingsHistoryByRunId[runId] || [];
    if (!stack.length) return;
    const previous = stack[stack.length - 1];
    setSettingsHistoryByRunId(prev => ({ ...prev, [runId]: stack.slice(0, -1) }));
    setSettingsByRunId(prev => ({ ...prev, [runId]: previous }));
  }, [activeRun, settingsHistoryByRunId]);

  const handlePinBaseline = useCallback(() => {
    if (!activeRun) return;
    const cur = settingsByRunId[activeRun.id];
    if (cur) {
      setBaselineSettingsByRunId(prev => ({ ...prev, [activeRun.id]: cur }));
    }
  }, [activeRun, settingsByRunId]);

  const handleSelectCell = useCallback((cell) => {
    if (!activeRun) return;
    setSelectedCellByRunId(prev => ({ ...prev, [activeRun.id]: cell }));
  }, [activeRun]);

  const handleUpdateCustomGroups = useCallback((nextGroups) => {
    if (!activeRun) return;
    setCustomGroupsByRunId(prev => ({ ...prev, [activeRun.id]: nextGroups }));
  }, [activeRun]);

  const handleToggleConcSource = useCallback(() => {
    if (!activeRun) return;
    const cur = activeRun.settings;
    handleUpdateActiveSettings({
      ...cur,
      concSource: cur.concSource === 'recalculated' ? 'imported' : 'recalculated',
    });
  }, [activeRun, handleUpdateActiveSettings]);

  const handleToggleCompareRun = useCallback((id) => {
    setSelectedCompareIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  }, []);

  const handleExportExcel = useCallback(() => {
    if (activeView.startsWith('multi-')) {
      const selected = evaluatedRuns.filter(r => selectedCompareIds.includes(r.id));
      if (selected.length >= 2) exportMultiRunComparisonToExcel(selected, true);
    } else if (activeRun) {
      exportEvaluatedRunToExcel(activeRun);
    }
  }, [activeView, evaluatedRuns, selectedCompareIds, activeRun]);

  const handleExportPDF = useCallback(() => {
    if (activeRun) exportQtegraPDFReport(activeRun);
  }, [activeRun]);

  const isDark = theme === 'dark';
  const isMultiView = activeView.startsWith('multi-');
  const isPubView = activeView.startsWith('pub-');

  const prevEntry = navIndex > 0 ? navStack[navIndex - 1] : null;
  const nextEntry = navIndex < navStack.length - 1 ? navStack[navIndex + 1] : null;
  const backLabel = prevEntry ? (VIEW_META[prevEntry.view]?.label || prevEntry.view) : '';
  const forwardLabel = nextEntry ? (VIEW_META[nextEntry.view]?.label || nextEntry.view) : '';

  const handleConfirmLeaveWorkspace = useCallback(() => {
    allowLeaveRef.current = true;
    setShowLeaveConfirm(false);
    window.history.go(-2);
  }, []);

  const handleSendToPublication = useCallback((draft, targetView = 'pub-figures') => {
    if (!draft) return;
    setPubConfig(prev => ({
      ...prev,
      dataSourceMode: 'multi',
      selectedRunIds: draft.selectedRunIds || [],
      paletteKey: draft.paletteKey || prev.paletteKey,
      targetUnit: draft.concMode === 'orig_prep'
        ? 'orig_prep'
        : draft.concMode === 'raw_cps'
          ? 'raw_cps'
          : (prev.targetUnit === 'orig_prep' || prev.targetUnit === 'raw_cps' ? 'ppb' : prev.targetUnit),
      multiDraft: { ...draft, seq: Date.now() },
    }));
    navigateTo({ view: targetView });
    showToast(
      targetView === 'pub-tables'
        ? 'Opened selected datasets in Publication Summary Tables'
        : 'Transferred multi-dataset graph to Publication Studio'
    );
  }, [navigateTo, showToast]);

  const renderMainWorkspace = () => {
    if (activeView === 'ask-data') {
      return (
        <AskDataView
          allRuns={evaluatedRuns}
          studyMeta={studyMeta}
          onUpdateStudyMeta={setStudyMeta}
          onLoadMultiYearDemo={handleLoadMultiYearDemo}
          isDark={isDark}
        />
      );
    }

    if (activeView === 'multi-graph') {
      return (
        <MultiDatasetGraphView
          allRuns={evaluatedRuns}
          studyMeta={studyMeta}
          onAddFiles={handleAddFiles}
          onLoadDemo={handleLoadDemo}
          onLoadMultiYearDemo={handleLoadMultiYearDemo}
          onSendToPublication={handleSendToPublication}
          isDark={isDark}
        />
      );
    }

    if (runs.length === 0) {
      return (
        <WelcomeView
          onAddFiles={handleAddFiles}
          onLoadDemo={handleLoadDemo}
          parsing={parsing}
          errors={parseErrors}
        />
      );
    }

    if (isMultiView) {
      return (
        <MultiRunStudio
          allRuns={evaluatedRuns}
          selectedRunIds={selectedCompareIds}
          onToggleCompareRun={handleToggleCompareRun}
          activeView={activeView}
          onAddFiles={handleAddFiles}
          onLoadDemo={handleLoadDemo}
          isDark={isDark}
        />
      );
    }

    if (isPubView) {
      return (
        <PublicationStudio
          activeView={activeView}
          evRun={activeRun}
          allRuns={evaluatedRuns}
          studyMeta={studyMeta}
          customGroups={activeRun ? customGroupsByRunId[activeRun.id] : {}}
          onUpdateCustomGroups={handleUpdateCustomGroups}
          pubConfig={pubConfig}
          onUpdatePubConfig={setPubConfig}
        />
      );
    }

    switch (activeView) {
      case 'analytes':
        return <AnalytesSetupView evRun={activeRun} onUpdateSettings={handleUpdateActiveSettings} />;
      case 'standards':
        return <StandardsSetupView evRun={activeRun} onUpdateSettings={handleUpdateActiveSettings} />;
      case 'quantification':
        return <QuantificationSetupView evRun={activeRun} onUpdateSettings={handleUpdateActiveSettings} />;
      case 'sample-list':
        return (
          <SampleListView
            evRun={activeRun}
            allRuns={evaluatedRuns}
            onUpdateSettings={handleUpdateActiveSettings}
            onUpdateRunSettings={handleUpdateSettingsForRun}
            onBatchUpdateRunSettings={handleBatchUpdateRunSettings}
            navFocus={navFocus}
          />
        );
      case 'back-calc':
        return (
          <SamplePrepView
            evRun={activeRun}
            onUpdateSettings={handleUpdateActiveSettings}
            navFocus={navFocus}
          />
        );
      case 'intensities':
        return (
          <ResultsMatrixView
            evRun={activeRun}
            viewMode="intensities"
            selectedCell={activeRun ? selectedCellByRunId[activeRun.id] : null}
            onSelectCell={handleSelectCell}
            onUpdateSettings={handleUpdateActiveSettings}
            impactSummary={impactSummary}
            onPinBaseline={handlePinBaseline}
            onUndo={handleUndoActiveSettings}
            canUndo={(settingsHistoryByRunId[activeRun?.id] || []).length > 0}
            onNavigate={navigateTo}
            navFocus={navFocus}
            isDark={isDark}
          />
        );
      case 'calibration':
        return (
          <CalibrationWorkspace
            evRun={activeRun}
            onUpdateSettings={handleUpdateActiveSettings}
            navFocus={navFocus}
            isDark={isDark}
          />
        );
      case 'internal-standards':
        return (
          <InternalStandardsView
            evRun={activeRun}
            onUpdateSettings={handleUpdateActiveSettings}
            onOpenAnalytesSetup={() => handleSelectView('analytes')}
            navFocus={navFocus}
            isDark={isDark}
          />
        );
      case 'blanks-lod':
        return (
          <BlanksLodView
            evRun={activeRun}
            onUpdateSettings={handleUpdateActiveSettings}
            navFocus={navFocus}
            isDark={isDark}
          />
        );
      case 'qc':
        return <QualityControlView evRun={activeRun} />;
      case 'concentration':
      default:
        return (
          <ResultsMatrixView
            evRun={activeRun}
            viewMode="concentration"
            selectedCell={activeRun ? selectedCellByRunId[activeRun.id] : null}
            onSelectCell={handleSelectCell}
            onUpdateSettings={handleUpdateActiveSettings}
            impactSummary={impactSummary}
            onPinBaseline={handlePinBaseline}
            onUndo={handleUndoActiveSettings}
            canUndo={(settingsHistoryByRunId[activeRun?.id] || []).length > 0}
            onNavigate={navigateTo}
            navFocus={navFocus}
            isDark={isDark}
          />
        );
    }
  };

  return (
    <div className="q-app">
      {uiLayout === 'ribbon' ? (
        <ThermoRibbon
          runs={evaluatedRuns}
          activeRun={activeRun}
          activeView={activeView}
          uiLayout={uiLayout}
          onSetLayout={setUiLayout}
          uiComplexity={uiComplexity}
          onSetComplexity={setUiComplexity}
          showWorkflowGuide={showWorkflowGuide}
          onToggleWorkflowGuide={() => setShowWorkflowGuide(v => !v)}
          onSelectView={handleSelectView}
          onAddFiles={handleAddFiles}
          onLoadDemo={handleLoadDemo}
          onLoadMultiYearDemo={handleLoadMultiYearDemo}
          onSaveSession={handleSaveSession}
          onExportExcel={handleExportExcel}
          onExportPDF={handleExportPDF}
          onToggleConcSource={handleToggleConcSource}
          onUpdateActiveSettings={handleUpdateActiveSettings}
          theme={theme}
          onToggleTheme={() => setTheme(t => (t === 'light' ? 'dark' : 'light'))}
        />
      ) : (
        <QtegraRibbon
          runs={evaluatedRuns}
          activeRun={activeRun}
          activeView={activeView}
          onSelectRun={handleSelectRun}
          onRemoveRun={handleRemoveRun}
          onAddFiles={handleAddFiles}
          onLoadDemo={handleLoadDemo}
          onSaveSession={handleSaveSession}
          onExportExcel={handleExportExcel}
          onExportPDF={handleExportPDF}
          onToggleConcSource={handleToggleConcSource}
          onJumpToView={handleSelectView}
          uiLayout={uiLayout}
          onSetLayout={setUiLayout}
          uiComplexity={uiComplexity}
          onSetComplexity={setUiComplexity}
          showWorkflowGuide={showWorkflowGuide}
          onToggleWorkflowGuide={() => setShowWorkflowGuide(v => !v)}
          theme={theme}
          onToggleTheme={() => setTheme(t => (t === 'light' ? 'dark' : 'light'))}
        />
      )}

      <div className="q-body">
        {uiLayout === 'ribbon' ? (
          <RibbonLabBookRail
            runs={evaluatedRuns}
            activeRun={activeRun}
            selectedCompareIds={selectedCompareIds}
            onSelectRun={handleSelectRun}
            onRemoveRun={handleRemoveRun}
            onToggleCompareRun={handleToggleCompareRun}
            onAddFiles={handleAddFiles}
          />
        ) : (
          <LabBookSidebar
            runs={evaluatedRuns}
            activeRun={activeRun}
            activeView={activeView}
            selectedCompareIds={selectedCompareIds}
            onSelectRun={handleSelectRun}
            onToggleCompareRun={handleToggleCompareRun}
            onSelectView={handleSelectView}
            onAddFiles={handleAddFiles}
            uiComplexity={uiComplexity}
            onSetComplexity={setUiComplexity}
          />
        )}

        <main className="q-main">
          {runs.length > 0 && (
            <NavigationBar
              runs={evaluatedRuns}
              activeRun={activeRun}
              activeView={activeView}
              canGoBack={navIndex > 0}
              canGoForward={navIndex < navStack.length - 1}
              backLabel={backLabel}
              forwardLabel={forwardLabel}
              onBack={handleNavBack}
              onForward={handleNavForward}
              onSelectView={handleSelectView}
              onSelectRun={handleSelectRun}
              saveStatus={saveStatus}
              lastSavedAt={lastSavedAt}
              onClearWorkspace={handleClearWorkspace}
            />
          )}
          {showWorkflowGuide && (
            <WorkflowGuideBar
              runs={evaluatedRuns}
              activeRun={activeRun}
              activeView={activeView}
              onSelectView={handleSelectView}
              onAddFiles={handleAddFiles}
              onLoadDemo={handleLoadDemo}
              onSaveSession={handleSaveSession}
              onHide={() => setShowWorkflowGuide(false)}
            />
          )}
          <div className="q-main-content">
            {renderMainWorkspace()}
          </div>
          {navToast && <div className="q-toast">{navToast}</div>}
          {showLeaveConfirm && (
            <div
              className="q-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-labelledby="leave-workspace-title"
              onClick={() => setShowLeaveConfirm(false)}
            >
              <div className="q-modal-card" onClick={e => e.stopPropagation()}>
                <h3 id="leave-workspace-title" style={{ margin: '0 0 8px', fontSize: 16 }}>
                  Leave Qtegra Studio Workspace?
                </h3>
                <p className="text-secondary" style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.5 }}>
                  You are at the beginning of your workspace navigation history. Backing out will leave Qtegra Studio.
                  Your {runs.length} loaded LabBook{runs.length === 1 ? '' : 's'} and edits are auto-saved in this browser,
                  or you can save a portable <code>.qstudio.json</code> workspace file first.
                </p>
                <div className="q-modal-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    autoFocus
                    onClick={() => setShowLeaveConfirm(false)}
                  >
                    Stay in Workspace (Cancel)
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={handleSaveSession}
                  >
                    Save Workspace (.qstudio.json)
                  </button>
                  <button
                    type="button"
                    className="btn q-btn-danger"
                    onClick={handleConfirmLeaveWorkspace}
                  >
                    Leave Page
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Desktop Instrument Status Bar (Thermo Ribbon Mode) */}
      {uiLayout === 'ribbon' && (
        <footer className="q-statusbar">
          <div className="flex items-center gap-3">
            <span>Thermo iCAP RQ</span>
            <span>·</span>
            <span>{runs.length} LabBook{runs.length === 1 ? '' : 's'}</span>
            {activeRun && (
              <>
                <span>·</span>
                <span>Mode: {(activeRun.modes || ['STD']).join('/')}</span>
                <span>·</span>
                <span>{activeRun.samples.length} Samples · {activeRun.analytes.length} Analytes</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span>{uiComplexity === 'simple' ? 'Simple Mode' : 'Advanced Mode'}</span>
            {activeRun?.qcSummary?.avgR2 != null && (
              <>
                <span>·</span>
                <span className="mono">Avg R² = {activeRun.qcSummary.avgR2.toFixed(4)}</span>
              </>
            )}
            <span>·</span>
            <span>{saveStatus === 'saving' ? 'Saving…' : 'Workspace Auto-Saved'}</span>
          </div>
        </footer>
      )}
    </div>
  );
}
