import type {AppSettings, LectureRecord} from '../types/lecture';

const DB_NAME = 'noty-local-db';
const DB_VERSION = 1;
const STORE_LECTURES = 'lectures';
const STORE_AUDIO = 'audioBlobs';

const SETTINGS_KEY = 'noty_settings_v1';
const THEME_KEY = 'noty_theme';

export const DEFAULT_SETTINGS: AppSettings = {
  fontSize: 'standard',
  theme: 'light',
  noteLanguage: 'auto',
  liveSpeechMode: 'en-IN',
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_LECTURES)) {
        const store = db.createObjectStore(STORE_LECTURES, {keyPath: 'id'});
        store.createIndex('createdAt', 'createdAt', {unique: false});
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, {keyPath: 'id'});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open local storage.'));
  });
}

export async function listLectures(): Promise<LectureRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LECTURES, 'readonly');
    const store = tx.objectStore(STORE_LECTURES);
    const req = store.getAll();
    req.onsuccess = () => {
      const records = (req.result as LectureRecord[]).sort((a, b) => b.createdAt - a.createdAt);
      resolve(records);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load saved lectures.'));
  });
}

export async function saveLecture(record: LectureRecord, audioBlob?: Blob): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const stores = audioBlob ? [STORE_LECTURES, STORE_AUDIO] : [STORE_LECTURES];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(STORE_LECTURES).put(record);
    if (audioBlob) {
      tx.objectStore(STORE_AUDIO).put({id: record.id, blob: audioBlob});
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save lecture locally.'));
  });
}

export async function updateLecture(record: LectureRecord): Promise<void> {
  return saveLecture(record);
}

export async function getLectureAudio(id: string): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_AUDIO).get(id);
    req.onsuccess = () => {
      const entry = req.result as {id: string; blob: Blob} | undefined;
      resolve(entry?.blob ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read local audio file.'));
  });
}

export async function deleteLecture(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_LECTURES, STORE_AUDIO], 'readwrite');
    tx.objectStore(STORE_LECTURES).delete(id);
    tx.objectStore(STORE_AUDIO).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete lecture.'));
  });
}

export async function clearAllLocalData(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_LECTURES, STORE_AUDIO], 'readwrite');
    tx.objectStore(STORE_LECTURES).clear();
    tx.objectStore(STORE_AUDIO).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear local storage.'));
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const themeSaved = localStorage.getItem(THEME_KEY);
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolvedTheme: 'light' | 'dark' =
      themeSaved === 'dark' || themeSaved === 'light'
        ? themeSaved
        : prefersDark
          ? 'dark'
          : 'light';

    if (!raw) {
      return {...DEFAULT_SETTINGS, theme: resolvedTheme};
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      fontSize: parsed.fontSize || DEFAULT_SETTINGS.fontSize,
      theme: parsed.theme || resolvedTheme,
      noteLanguage: parsed.noteLanguage || DEFAULT_SETTINGS.noteLanguage,
      liveSpeechMode: parsed.liveSpeechMode || DEFAULT_SETTINGS.liveSpeechMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(THEME_KEY, settings.theme);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    }
  } catch {
    // Ignore storage quota or private mode issues
  }
}
