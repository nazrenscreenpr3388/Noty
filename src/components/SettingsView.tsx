import React, {useState} from 'react';
import {motion} from 'motion/react';
import {Moon, Sun, Trash2} from 'lucide-react';
import type {AppSettings, FontSizeScale, LiveSpeechMode, NoteLanguagePref} from '../types/lecture';
import {formatBytes} from '../lib/format';
import {PWAInstallButton} from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  lectureCount: number;
  totalStorageBytes: number;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onClearAllData: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  lectureCount,
  totalStorageBytes,
  onUpdateSettings,
  onClearAllData,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <motion.div
      initial={{opacity: 0, y: 6}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
      className="max-w-md mx-auto w-full px-3.5 sm:px-5 pt-3.5 pb-24 lg:py-5 space-y-3"
    >
      {/* Concise Section Heading */}
      <div className="px-0.5">
        <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-slate-100">
          Settings
        </h1>
      </div>

      {/* Display */}
      <div className="space-y-1.5">
        <h2 className="text-[11px] font-medium text-slate-400 dark:text-slate-500 px-1">
          Display
        </h2>

        <section className="rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/85 divide-y divide-slate-100 dark:divide-slate-800/75 overflow-hidden">
          {/* Font Size */}
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
              Font size
            </span>
            <div className="inline-grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#EEF1F6] dark:bg-[#0F1218] shrink-0">
              {(
                [
                  {value: 'standard', label: 'Small'},
                  {value: 'large', label: 'Medium'},
                  {value: 'xlarge', label: 'Large'},
                ] as {value: FontSizeScale; label: string}[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({fontSize: opt.value})}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                    settings.fontSize === opt.value
                      ? 'bg-white dark:bg-[#1E2533] text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
              Theme
            </span>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EEF1F6] dark:bg-[#0F1218] shrink-0">
              <button
                type="button"
                onClick={() => onUpdateSettings({theme: 'light'})}
                aria-label="Light theme"
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-all cursor-pointer ${
                  settings.theme === 'light'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({theme: 'dark'})}
                aria-label="Dark theme"
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-all cursor-pointer ${
                  settings.theme === 'dark'
                    ? 'bg-[#1E2533] text-white font-semibold shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Moon className="w-3 h-3" />
                <span>Dark</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Language & Speech */}
      <div className="space-y-1.5">
        <h2 className="text-[11px] font-medium text-slate-400 dark:text-slate-500 px-1">
          Language
        </h2>

        <section className="rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/85 divide-y divide-slate-100 dark:divide-slate-800/75 overflow-hidden">
          <div className="px-3.5 py-2.5 space-y-2">
            <span className="block text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
              Notes language
            </span>
            <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[#EEF1F6] dark:bg-[#0F1218]">
              {(
                [
                  {value: 'auto', label: 'Auto'},
                  {value: 'english', label: 'English'},
                  {value: 'hinglish', label: 'Hinglish'},
                  {value: 'hindi', label: 'Hindi'},
                ] as {value: NoteLanguagePref; label: string}[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({noteLanguage: opt.value})}
                  className={`h-7 rounded-md text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                    settings.noteLanguage === opt.value
                      ? 'bg-white dark:bg-[#1E2533] text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100 shrink-0">
              Live captions
            </span>
            <div className="inline-grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#EEF1F6] dark:bg-[#0F1218] shrink-0">
              {(
                [
                  {value: 'off', label: 'Off'},
                  {value: 'en-IN', label: 'Eng'},
                  {value: 'hi-IN', label: 'Hindi'},
                ] as {value: LiveSpeechMode; label: string}[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({liveSpeechMode: opt.value})}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                    settings.liveSpeechMode === opt.value
                      ? 'bg-white dark:bg-[#1E2533] text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Storage */}
      <div className="space-y-1.5">
        <h2 className="text-[11px] font-medium text-slate-400 dark:text-slate-500 px-1">
          Storage
        </h2>

        <section className="rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/85 divide-y divide-slate-100 dark:divide-slate-800/75 overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
              On-device data
            </span>
            <span className="font-mono-tabular text-[12px] font-medium text-slate-500 dark:text-slate-400">
              {lectureCount} {lectureCount === 1 ? 'lecture' : 'lectures'} · {formatBytes(totalStorageBytes)}
            </span>
          </div>

          {lectureCount > 0 && (
            <div className="px-3.5 py-2 flex items-center justify-between gap-2">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="w-full h-8 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete all recordings</span>
                </button>
              ) : (
                <div className="w-full flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="flex-1 h-8 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] text-slate-700 dark:text-slate-200 text-[12px] font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onClearAllData();
                      setConfirmClear(false);
                    }}
                    className="flex-1 h-8 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Delete all
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Install PWA Button (renders only when installable / iOS) */}
      <PWAInstallButton />
    </motion.div>
  );
};
