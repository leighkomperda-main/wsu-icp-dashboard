/**
 * Qtegra Studio — Portable Workspace Save / Open (.qstudio.json)
 * Saves all loaded raw runs, method settings (sample renames, selected standards,
 * digestion prep, blank subtraction), custom sample groups, study metadata,
 * publication preferences, and active workspace view into a single non-destructive file.
 */

const SESSION_FORMAT = 'qtegra-studio-session';
const SESSION_VERSION = 2;

export function serializeSession({
  runs,
  settingsByRunId,
  baselineSettingsByRunId,
  customGroupsByRunId,
  studyMeta,
  pubConfig,
  activeRunId,
  activeView,
  selectedCompareIds,
}) {
  return JSON.stringify(
    {
      format: SESSION_FORMAT,
      version: SESSION_VERSION,
      savedAt: new Date().toISOString(),
      runs: runs || [],
      settingsByRunId: settingsByRunId || {},
      baselineSettingsByRunId: baselineSettingsByRunId || settingsByRunId || {},
      customGroupsByRunId: customGroupsByRunId || {},
      studyMeta: studyMeta || null,
      pubConfig: pubConfig || {},
      activeRunId: activeRunId ?? null,
      activeView: activeView || 'concentration',
      selectedCompareIds: selectedCompareIds || (runs || []).map(r => r.id),
    },
    null,
    2
  );
}

export function exportSessionFile(payload) {
  const json = serializeSession(payload);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const firstName = payload.runs?.[0]?.filename?.replace(/\.[^.]+$/, '') || 'LabBook';
  a.href = url;
  a.download = `${firstName}_workspace.qstudio.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseSessionFile(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON workspace file: ${e.message}`);
  }
  if (!parsed || parsed.format !== SESSION_FORMAT || !Array.isArray(parsed.runs)) {
    throw new Error('File is not a valid Qtegra Studio (.qstudio.json) workspace.');
  }
  return {
    version: parsed.version || 1,
    runs: parsed.runs,
    settingsByRunId: parsed.settingsByRunId || {},
    baselineSettingsByRunId: parsed.baselineSettingsByRunId || parsed.settingsByRunId || {},
    customGroupsByRunId: parsed.customGroupsByRunId || {},
    studyMeta: parsed.studyMeta || null,
    pubConfig: parsed.pubConfig || {},
    activeRunId: parsed.activeRunId ?? parsed.runs[0]?.id ?? null,
    activeView: parsed.activeView || null,
    selectedCompareIds: Array.isArray(parsed.selectedCompareIds)
      ? parsed.selectedCompareIds
      : parsed.runs.map(r => r.id),
    savedAt: parsed.savedAt || null,
  };
}
