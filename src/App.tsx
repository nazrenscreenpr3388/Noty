import {useCallback, useEffect, useMemo, useState} from 'react';
import {motion} from 'motion/react';
import {BookOpen, Mic, Moon, Settings, Sun, WifiOff} from 'lucide-react';
import type {AppSettings, LectureRecord, LiveSpeechMode} from './types/lecture';
import {
  clearAllLocalData,
  deleteLecture,
  listLectures,
  loadSettings,
  saveLecture,
  saveSettings,
  updateLecture,
} from './lib/storage';
import {useOnlineStatus} from './hooks/usePWAInstall';
import {LectureList} from './components/LectureList';
import {RecorderView} from './components/RecorderView';
import {LectureDetail} from './components/LectureDetail';
import {SettingsView} from './components/SettingsView';
import {PWAInstallButton} from './components/PWAInstallButton';

type NavTab = 'lectures' | 'record' | 'settings';

function readAudioFileDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    audio.src = url;
  });
}

export default function App() {
  const [lectures, setLectures] = useState<LectureRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('lectures');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const isOnline = useOnlineStatus();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    let active = true;
    listLectures()
      .then((items) => {
        if (!active) return;
        setLectures(items);
        setIsLoading(false);
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedLecture = useMemo(
    () => lectures.find((l) => l.id === selectedId) ?? null,
    [lectures, selectedId],
  );

  const totalStorageBytes = useMemo(
    () => lectures.reduce((sum, l) => sum + (l.audioSizeBytes || 0), 0),
    [lectures],
  );

  const handleUpdateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => ({...prev, ...partial}));
  }, []);

  const handleUpdateLiveSpeechMode = useCallback((mode: LiveSpeechMode) => {
    setSettings((prev) => ({...prev, liveSpeechMode: mode}));
  }, []);

  const handleSaveRecording = useCallback(async (record: LectureRecord, audioBlob: Blob) => {
    await saveLecture(record, audioBlob);
    setLectures((prev) => [record, ...prev]);
    setSelectedId(record.id);
    setActiveTab('lectures');
  }, []);

  const handleImportAudioFile = useCallback(async (file: File) => {
    const durationSec = await readAudioFileDuration(file);
    const now = Date.now();
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const record: LectureRecord = {
      id: `lec_${now}_${Math.random().toString(36).slice(2, 7)}`,
      title: cleanName || 'Imported Lecture',
      subject: '',
      createdAt: now,
      durationSec,
      audioSizeBytes: file.size,
      mimeType: file.type || 'audio/mpeg',
      bookmarks: [],
      transcript: '',
      notes: null,
      hasAudio: true,
    };
    await saveLecture(record, file);
    setLectures((prev) => [record, ...prev]);
    setSelectedId(record.id);
    setActiveTab('lectures');
  }, []);

  const handleUpdateLecture = useCallback(async (updated: LectureRecord) => {
    await updateLecture(updated);
    setLectures((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const handleDeleteLecture = useCallback(async (id: string) => {
    await deleteLecture(id);
    setLectures((prev) => prev.filter((item) => item.id !== id));
    setSelectedId((prev) => (prev === id ? null : prev));
  }, []);

  const handleClearAllData = useCallback(async () => {
    await clearAllLocalData();
    setLectures([]);
    setSelectedId(null);
  }, []);

  const handleSelectLecture = useCallback((id: string) => {
    setSelectedId(id);
    setActiveTab('lectures');
  }, []);

  const openRecorder = useCallback(() => {
    setSelectedId(null);
    setActiveTab('record');
  }, []);

  const navItems: Array<{id: NavTab; label: string; icon: typeof BookOpen; onClick: () => void}> = [
    {id: 'lectures', label: 'Lectures', icon: BookOpen, onClick: () => setActiveTab('lectures')},
    {id: 'record', label: 'Record', icon: Mic, onClick: openRecorder},
    {id: 'settings', label: 'Settings', icon: Settings, onClick: () => setActiveTab('settings')},
  ];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-[#F7F8FA] dark:bg-[#0F1218] text-slate-900 dark:text-slate-100">
      {/* Concise Top App Bar (48px) */}
      <header className="sticky top-0 z-30 h-12 px-3.5 sm:px-5 bg-white/90 dark:bg-[#131822]/90 backdrop-blur-xl border-b border-slate-200/75 dark:border-slate-800/80 flex items-center justify-between gap-6 shrink-0 pt-safe">
        {/* Zone 1: Single-line brand mark + wordmark */}
        <button
          type="button"
          onClick={() => {
            setActiveTab('lectures');
            setSelectedId(null);
          }}
          className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em] text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2451B7] rounded-lg cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-6 h-6 rounded-[7px] bg-gradient-to-br from-[#2C5FD4] to-[#1D439E] flex items-center justify-center shrink-0"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round">
              <line x1="6" y1="9" x2="6" y2="15" />
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="18" y1="10" x2="18" y2="14" />
            </svg>
          </span>
          <span>Noty</span>
        </button>

        {/* Zone 2: Desktop single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-[13px] font-medium h-full"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`relative h-full inline-flex items-center whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-slate-900 dark:text-white font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span>{item.label}</span>
                {active && (
                  <motion.span
                    layoutId="desktop-nav-underline"
                    transition={{duration: 0.18, ease: [0.16, 1, 0.3, 1]}}
                    className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#2451B7] dark:bg-[#6B9BFF]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single contextual action */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="lg:hidden flex items-center gap-1">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({theme: settings.theme === 'dark' ? 'light' : 'dark'})
              }
              aria-label={settings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-8 w-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E2533] active:scale-[0.95] flex items-center justify-center transition-all"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-[15px] h-[15px]" />
              ) : (
                <Moon className="w-[15px] h-[15px]" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={openRecorder}
            className="hidden lg:inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-[#2451B7] hover:bg-[#1E449C] text-white text-[12.5px] font-medium active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Record</span>
          </button>
        </div>
      </header>

      {/* Non-intrusive offline bar shown strictly when offline */}
      {!isOnline && (
        <div
          role="status"
          className="px-3.5 py-1.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200/80 dark:border-amber-900/60 text-amber-900 dark:text-amber-200 text-[11.5px] font-medium flex items-center justify-center gap-1.5 shrink-0"
        >
          <WifiOff className="w-3 h-3 shrink-0" />
          <span>Offline — recordings stay saved locally on your device.</span>
        </div>
      )}

      {/* Adaptive Workspace: Mobile Single-Column / Desktop Master-Detail Split */}
      <main className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* Desktop Left Sidebar Pane */}
        <aside className="hidden lg:flex lg:flex-col lg:w-[290px] xl:w-[310px] shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-[#F7F8FA] dark:bg-[#0F1218] overflow-hidden">
          {isLoading ? (
            <div className="p-4 text-[12.5px] text-slate-500 dark:text-slate-400">
              Loading local storage...
            </div>
          ) : (
            <LectureList
              lectures={lectures}
              selectedId={activeTab === 'lectures' ? selectedId : null}
              fontSize={settings.fontSize}
              onSelectLecture={handleSelectLecture}
              onStartNewRecording={openRecorder}
              onImportAudioFile={handleImportAudioFile}
            />
          )}
        </aside>

        {/* Main Viewport */}
        <section className="flex-1 lg:overflow-y-auto">
          {/* Mobile Routing */}
          <div className="lg:hidden">
            {activeTab === 'record' && (
              <RecorderView
                settings={settings}
                onUpdateLiveSpeechMode={handleUpdateLiveSpeechMode}
                onSaveRecording={handleSaveRecording}
                onImportAudioFile={handleImportAudioFile}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                lectureCount={lectures.length}
                totalStorageBytes={totalStorageBytes}
                onUpdateSettings={handleUpdateSettings}
                onClearAllData={handleClearAllData}
              />
            )}

            {activeTab === 'lectures' &&
              (selectedLecture ? (
                <LectureDetail
                  lecture={selectedLecture}
                  settings={settings}
                  isOnline={isOnline}
                  onBack={() => setSelectedId(null)}
                  onUpdateLecture={handleUpdateLecture}
                  onDeleteLecture={handleDeleteLecture}
                />
              ) : isLoading ? (
                <div className="p-6 text-center text-[13px] text-slate-500 dark:text-slate-400">
                  Loading local storage...
                </div>
              ) : (
                <LectureList
                  lectures={lectures}
                  selectedId={selectedId}
                  fontSize={settings.fontSize}
                  onSelectLecture={handleSelectLecture}
                  onStartNewRecording={openRecorder}
                  onImportAudioFile={handleImportAudioFile}
                />
              ))}
          </div>

          {/* Desktop Right Pane Routing */}
          <div className="hidden lg:block h-full">
            {activeTab === 'settings' ? (
              <SettingsView
                settings={settings}
                lectureCount={lectures.length}
                totalStorageBytes={totalStorageBytes}
                onUpdateSettings={handleUpdateSettings}
                onClearAllData={handleClearAllData}
              />
            ) : activeTab === 'record' || !selectedLecture ? (
              <RecorderView
                settings={settings}
                onUpdateLiveSpeechMode={handleUpdateLiveSpeechMode}
                onSaveRecording={handleSaveRecording}
                onImportAudioFile={handleImportAudioFile}
              />
            ) : (
              <LectureDetail
                lecture={selectedLecture}
                settings={settings}
                isOnline={isOnline}
                onBack={() => setSelectedId(null)}
                onUpdateLecture={handleUpdateLecture}
                onDeleteLecture={handleDeleteLecture}
              />
            )}
          </div>
        </section>
      </main>

      {/* Mobile Compact Extended FAB (shown when browsing non-empty lecture list) */}
      {activeTab === 'lectures' && !selectedLecture && lectures.length > 0 && (
        <motion.button
          type="button"
          initial={{opacity: 0, scale: 0.92}}
          animate={{opacity: 1, scale: 1}}
          transition={{duration: 0.18, ease: [0.16, 1, 0.3, 1]}}
          onClick={openRecorder}
          aria-label="Record new lecture"
          className="lg:hidden fixed right-4 bottom-[68px] z-30 h-10 px-4 rounded-xl bg-[#2451B7] hover:bg-[#1E449C] text-white font-semibold text-[13px] shadow-md shadow-[#2451B7]/25 inline-flex items-center gap-1.5 active:scale-[0.96] transition-transform"
        >
          <Mic className="w-4 h-4" />
          <span>Record</span>
        </motion.button>
      )}

      {/* Slim Bottom Navigation Bar */}
      <nav
        aria-label="Bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131822]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-safe"
      >
        <div className="grid grid-cols-3 h-[56px] max-w-lg mx-auto px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] focus:outline-none"
              >
                <span className="relative flex items-center justify-center w-12 h-6 rounded-full">
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-indicator"
                      transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
                      className="absolute inset-0 rounded-full bg-[#2451B7]/12 dark:bg-[#6B9BFF]/18"
                    />
                  )}
                  <Icon
                    className={`relative z-10 w-[17px] h-[17px] transition-colors ${
                      active
                        ? 'text-[#2451B7] dark:text-[#6B9BFF]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                    strokeWidth={active ? 2.3 : 1.8}
                  />
                </span>
                <span
                  className={`text-[10.5px] tracking-tight whitespace-nowrap transition-colors ${
                    active
                      ? 'font-semibold text-slate-900 dark:text-white'
                      : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
