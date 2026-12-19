/**
 * Qtegra Studio — Automatic Local Browser Workspace Persistence (IndexedDB)
 *
 * Stores raw immutable runs, method settings (sample renames, selected standards,
 * digestion prep, blank subtraction), study metadata, and active UI state in IndexedDB
 * so reloading, accidentally pressing Back, or reopening the browser never loses work.
 *
 * Original uploaded Qtegra files on disk are NEVER modified.
 */

const DB_NAME = 'qtegra_studio_workspace_v1';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const CURRENT_KEY = 'current';
const WORKSPACE_SCHEMA_VERSION = 2;

function hasIndexedDB() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openWorkspaceDB() {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDB()) {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Load the last auto-saved workspace snapshot from IndexedDB.
 * Returns null if none exists or IndexedDB is unavailable.
 */
export async function loadWorkspaceFromBrowser() {
  try {
    const db = await openWorkspaceDB();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CURRENT_KEY);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        if (val && Array.isArray(val.runs)) {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch (err) {
    console.warn('[Qtegra Studio] Could not load local workspace:', err);
    return null;
  }
}

/**
 * Persist the current workspace snapshot to IndexedDB.
 * IMPORTANT: Always pass raw `runs` (plain JSON-serializable objects),
 * never `evaluatedRuns` (which contain regression function closures).
 */
export async function saveWorkspaceToBrowser(snapshot) {
  const savedAt = new Date().toISOString();
  try {
    const db = await openWorkspaceDB();
    if (!db) return { ok: false, savedAt };

    const record = {
      version: WORKSPACE_SCHEMA_VERSION,
      savedAt,
      runs: snapshot.runs || [],
      settingsByRunId: snapshot.settingsByRunId || {},
      baselineSettingsByRunId: snapshot.baselineSettingsByRunId || {},
      customGroupsByRunId: snapshot.customGroupsByRunId || {},
      studyMeta: snapshot.studyMeta || { runYears: {}, siteOrder: [] },
      pubConfig: snapshot.pubConfig || {},
      activeRunId: snapshot.activeRunId ?? null,
      activeView: snapshot.activeView || 'concentration',
      selectedCompareIds: snapshot.selectedCompareIds || [],
      selectedCellByRunId: snapshot.selectedCellByRunId || {},
      theme: snapshot.theme || 'light',
      uiLayout: snapshot.uiLayout || 'ribbon',
      uiComplexity: snapshot.uiComplexity || 'simple',
      showWorkflowGuide: snapshot.showWorkflowGuide !== false,
    };

    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, CURRENT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, savedAt });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, savedAt });
      };
    });
  } catch (err) {
    console.warn('[Qtegra Studio] Could not auto-save local workspace:', err);
    return { ok: false, savedAt };
  }
}

/**
 * Clear the auto-saved workspace from IndexedDB.
 */
export async function clearWorkspaceInBrowser() {
  try {
    const db = await openWorkspaceDB();
    if (!db) return { ok: false };
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(CURRENT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false });
      };
    });
  } catch (err) {
    console.warn('[Qtegra Studio] Could not clear local workspace:', err);
    return { ok: false };
  }
}
