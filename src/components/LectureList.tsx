import React, {useMemo, useRef, useState} from 'react';
import {motion} from 'motion/react';
import {ChevronRight, Mic, Search, Upload, X} from 'lucide-react';
import type {FontSizeScale, LectureRecord} from '../types/lecture';

interface LectureListProps {
  lectures: LectureRecord[];
  selectedId: string | null;
  fontSize: FontSizeScale;
  onSelectLecture: (id: string) => void;
  onStartNewRecording: () => void;
  onImportAudioFile: (file: File) => Promise<void>;
}

export const LectureList: React.FC<LectureListProps> = ({
  lectures,
  selectedId,
  onSelectLecture,
  onStartNewRecording,
  onImportAudioFile,
}) => {
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lectures;
    return lectures.filter((lec) => {
      return (
        lec.title.toLowerCase().includes(q) ||
        lec.subject.toLowerCase().includes(q) ||
        lec.transcript.toLowerCase().includes(q) ||
        (lec.notes?.summary.toLowerCase().includes(q) ?? false)
      );
    });
  }, [lectures, query]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onImportAudioFile(file);
    e.target.value = '';
  };

  if (lectures.length === 0) {
    return (
      <motion.div
        initial={{opacity: 0, y: 6}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
        className="flex flex-col items-center justify-center min-h-[calc(100vh-9rem)] lg:min-h-[60vh] px-4 py-6 text-center max-w-sm mx-auto"
      >
        <div className="w-full rounded-2xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/90 px-5 py-7">
          <div className="mb-4 flex items-center justify-center">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2C5FD4] to-[#1D439E] flex items-center justify-center text-white">
              <Mic className="w-5 h-5" strokeWidth={2.1} />
            </div>
          </div>

          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-slate-100 text-balance">
            Ready to record
          </h2>
          <p className="mt-1.5 text-[12.5px] leading-[1.55] text-slate-500 dark:text-slate-400">
            Capture lectures offline and keep recordings privately on your device. Generate notes whenever you want.
          </p>

          <p className="mt-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Offline · Local storage · English, Hindi & Hinglish
          </p>

          <div className="mt-5 w-full space-y-2">
            <button
              type="button"
              onClick={onStartNewRecording}
              className="w-full min-h-[42px] rounded-xl bg-[#2451B7] hover:bg-[#1E449C] active:scale-[0.98] text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>Record Lecture</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[40px] rounded-xl bg-[#EEF1F6] dark:bg-[#222938] hover:bg-slate-200/80 dark:hover:bg-[#2A3346] active:scale-[0.98] text-slate-800 dark:text-slate-200 text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Audio</span>
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Concise Header & Compact Search */}
      <div className="px-3.5 pt-3.5 pb-2.5 space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-slate-100">
            Lectures
          </h1>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lectures"
            aria-label="Search lectures or notes"
            className="w-full h-9 pl-8.5 pr-8 rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/80 dark:border-slate-800/90 focus:border-[#2451B7]/45 dark:focus:border-[#6B9BFF]/50 text-[12.5px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#2451B7]/15 transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Headings-Only Recording List */}
      <div className="flex-1 overflow-y-auto px-3.5 pt-0.5 pb-24 lg:pb-5">
        {filtered.length === 0 ? (
          <div className="py-12 text-center px-4">
            <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
              No matching lectures
            </p>
            <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
              Try a different keyword or clear your search.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/85 divide-y divide-slate-100 dark:divide-slate-800/75 overflow-hidden">
            {filtered.map((lec) => {
              const isSelected = lec.id === selectedId;
              return (
                <button
                  key={lec.id}
                  type="button"
                  onClick={() => onSelectLecture(lec.id)}
                  className={`group w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#2451B7]/[0.08] dark:bg-[#6B9BFF]/[0.14] text-[#2451B7] dark:text-[#8FB4FF]'
                      : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1C2331]'
                  }`}
                >
                  <span className="text-[13px] font-medium tracking-[-0.01em] truncate">
                    {lec.title}
                  </span>
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      isSelected
                        ? 'text-[#2451B7] dark:text-[#8FB4FF]'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
