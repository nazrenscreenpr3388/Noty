import React, {useEffect, useRef, useState} from 'react';
import {motion} from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  Copy,
  Cpu,
  Download,
  FileDown,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {AppSettings, LectureRecord, NoteLanguagePref} from '../types/lecture';
import {
  blobToBase64,
  buildNotesMarkdown,
  downloadBlobFile,
  formatBytes,
  formatDuration,
  formatLectureDate,
} from '../lib/format';
import {getLectureAudio} from '../lib/storage';
import {generateOfflineNotes} from '../lib/localSummarizer';
import {getFontScaleClasses} from '../lib/fontScale';
import {processLectureApi} from '../lib/api';

interface LectureDetailProps {
  lecture: LectureRecord;
  settings: AppSettings;
  isOnline: boolean;
  onBack: () => void;
  onUpdateLecture: (updated: LectureRecord) => Promise<void>;
  onDeleteLecture: (id: string) => Promise<void>;
}

const SPEED_STEPS = [1, 1.25, 1.5, 2];

export const LectureDetail: React.FC<LectureDetailProps> = ({
  lecture,
  settings,
  isOnline,
  onBack,
  onUpdateLecture,
  onDeleteLecture,
}) => {
  const [activeTab, setActiveTab] = useState<'notes' | 'transcript'>('notes');
  const [noteLang, setNoteLang] = useState<NoteLanguagePref>(settings.noteLanguage);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(lecture.durationSec);
  const [playbackSpeedIdx, setPlaybackSpeedIdx] = useState(0);

  const [isProcessing, setIsProcessing] = useState(false);
  const [processStatusText, setProcessStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingTitle, setEditingTitle] = useState(lecture.title);
  const [transcriptDraft, setTranscriptDraft] = useState(lecture.transcript);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioBlobRef = useRef<Blob | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const font = getFontScaleClasses(settings.fontSize);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [lecture.id]);

  useEffect(() => {
    setEditingTitle(lecture.title);
    setTranscriptDraft(lecture.transcript);
    setAudioDuration(lecture.durationSec);
    setErrorMsg(null);
    setConfirmDelete(false);
    setIsPlaying(false);
    setCurrentTime(0);

    let revokedUrl: string | null = null;
    let cancelled = false;

    getLectureAudio(lecture.id)
      .then((blob) => {
        if (cancelled) return;
        audioBlobRef.current = blob;
        if (blob) {
          const url = URL.createObjectURL(blob);
          revokedUrl = url;
          setAudioUrl(url);
        } else {
          setAudioUrl(null);
        }
      })
      .catch(() => {
        if (!cancelled) setAudioUrl(null);
      });

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [lecture.id, lecture.durationSec, lecture.title, lecture.transcript]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (isPlaying) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  const seekTo = (sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const bounded = Math.max(0, Math.min(sec, audioDuration || sec));
    el.currentTime = bounded;
    setCurrentTime(bounded);
  };

  const cycleSpeed = () => {
    const nextIdx = (playbackSpeedIdx + 1) % SPEED_STEPS.length;
    setPlaybackSpeedIdx(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEED_STEPS[nextIdx];
    }
  };

  const commitTitleBlur = async () => {
    const trimmed = editingTitle.trim();
    if (trimmed && trimmed !== lecture.title) {
      await onUpdateLecture({...lecture, title: trimmed});
    } else {
      setEditingTitle(lecture.title);
    }
  };

  const saveTranscriptEdits = async () => {
    if (transcriptDraft !== lecture.transcript) {
      await onUpdateLecture({...lecture, transcript: transcriptDraft});
    }
  };

  const handleProcessOffline = async () => {
    setErrorMsg(null);
    const sourceText = transcriptDraft.trim();
    if (!sourceText) {
      setErrorMsg(
        'No transcript text yet. Turn on Live Captions during recording, type or paste notes in the Transcript tab, or use Generate Notes & Summary when online.',
      );
      setActiveTab('transcript');
      return;
    }

    setIsProcessing(true);
    setProcessStatusText('Summarizing locally on device...');
    try {
      const result = generateOfflineNotes(sourceText, lecture.title);
      const updated: LectureRecord = {
        ...lecture,
        title: lecture.title.startsWith('Lecture ') ? result.suggestedTitle : lecture.title,
        transcript: sourceText,
        notes: {
          summary: result.summary,
          keyPoints: result.keyPoints,
          sections: result.sections,
          definitions: result.definitions,
          actionItems: result.actionItems,
          primaryLanguage: result.primaryLanguage,
          detectedLanguages: result.detectedLanguages,
          processedAt: result.processedAt,
          processingMode: 'on-device',
        },
      };
      await onUpdateLecture(updated);
      setActiveTab('notes');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Offline summarization failed.');
    } finally {
      setIsProcessing(false);
      setProcessStatusText('');
    }
  };

  const handleProcessFullAudio = async () => {
    setErrorMsg(null);

    if (!isOnline) {
      if (transcriptDraft.trim()) {
        await handleProcessOffline();
        return;
      }
      setErrorMsg(
        'You are currently offline. Your recording is safely stored on this device. Connect to transcribe audio, or enter text in the Transcript tab to summarize offline.',
      );
      return;
    }

    const blob = audioBlobRef.current || (await getLectureAudio(lecture.id));
    if (!blob && !transcriptDraft.trim()) {
      setErrorMsg('Audio file could not be found in local storage.');
      return;
    }

    setIsProcessing(true);
    setProcessStatusText(
      blob && !transcriptDraft.trim()
        ? 'Transcribing English, Hindi & Hinglish...'
        : 'Creating structured notes and summary...',
    );

    try {
      let audioBase64: string | undefined;
      let mimeType: string | undefined;

      if (blob) {
        if (blob.size > 30 * 1024 * 1024) {
          throw new Error('Audio file is larger than 30 MB. Try shorter lecture segments for faster processing.');
        }
        audioBase64 = await blobToBase64(blob);
        mimeType = blob.type || lecture.mimeType || 'audio/webm';
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const data = await processLectureApi(
        {
          audioBase64,
          mimeType,
          existingTranscript: !blob ? transcriptDraft.trim() : undefined,
          noteLanguage: noteLang,
          lectureTitle: lecture.title,
        },
        {
          signal: controller.signal,
          onRetry: ({attempt, maxAttempts}) => {
            setProcessStatusText(`Service busy, retrying (${attempt}/${maxAttempts})...`);
          },
        },
      );

      const shouldReplaceTitle =
        lecture.title.startsWith('Lecture ') && typeof data.suggestedTitle === 'string' && data.suggestedTitle.trim();

      const updated: LectureRecord = {
        ...lecture,
        title: shouldReplaceTitle ? data.suggestedTitle.trim() : lecture.title,
        transcript: data.transcript || transcriptDraft,
        notes: {
          summary: data.summary,
          keyPoints: data.keyPoints,
          sections: data.sections,
          definitions: data.definitions,
          actionItems: data.actionItems,
          primaryLanguage: data.primaryLanguage,
          detectedLanguages: data.detectedLanguages,
          processedAt: Date.now(),
          processingMode: 'enhanced',
        },
      };

      await onUpdateLecture(updated);
      setActiveTab('notes');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate notes right now.');
    } finally {
      setIsProcessing(false);
      setProcessStatusText('');
    }
  };

  const handleCopyNotes = async () => {
    const md = buildNotesMarkdown(lecture);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleExportNotes = () => {
    const md = buildNotesMarkdown(lecture);
    const safeName = lecture.title.replace(/[^a-z0-9\u0900-\u097F]+/gi, '_').slice(0, 48) || 'lecture_notes';
    downloadBlobFile(new Blob([md], {type: 'text/markdown;charset=utf-8'}), `${safeName}.md`);
  };

  const handleDownloadAudio = () => {
    const blob = audioBlobRef.current;
    if (!blob) return;
    const ext = blob.type.includes('mp4')
      ? 'm4a'
      : blob.type.includes('mpeg') || blob.type.includes('mp3')
        ? 'mp3'
        : blob.type.includes('wav')
          ? 'wav'
          : 'webm';
    const safeName = lecture.title.replace(/[^a-z0-9\u0900-\u097F]+/gi, '_').slice(0, 48) || 'lecture_audio';
    downloadBlobFile(blob, `${safeName}.${ext}`);
  };

  const progressPct = audioDuration > 0 ? Math.min(100, (currentTime / audioDuration) * 100) : 0;

  return (
    <motion.div
      key={lecture.id}
      initial={{opacity: 0, y: 6}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
      className="max-w-2xl mx-auto w-full px-3.5 sm:px-6 pt-2.5 pb-24 lg:py-5"
    >
      {/* Concise Contextual Top Action Row */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={onBack}
          className="lg:hidden inline-flex items-center gap-1 min-h-[36px] -ml-1.5 px-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 active:scale-[0.98] text-[13px] font-medium transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Lectures</span>
        </button>

        <div className="flex items-center gap-1 ml-auto">
          {lecture.notes && (
            <>
              <button
                type="button"
                onClick={handleCopyNotes}
                aria-label="Copy notes"
                className="min-h-[34px] min-w-[34px] px-2.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-[0.97] inline-flex items-center justify-center gap-1.5 text-[12px] font-medium transition-all cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportNotes}
                aria-label="Export notes"
                className="min-h-[34px] min-w-[34px] px-2.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-[0.97] inline-flex items-center justify-center gap-1.5 text-[12px] font-medium transition-all cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            </>
          )}
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete lecture"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <div className="flex items-center gap-1.5 pl-1">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#EEF1F6] dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[12px] font-medium whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onDeleteLecture(lecture.id)}
                className="min-h-[32px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[12px] font-medium whitespace-nowrap cursor-pointer"
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editable Lecture Title & Clean Unboxed Metadata */}
      <div className="mb-4">
        <input
          type="text"
          value={editingTitle}
          onChange={(e) => setEditingTitle(e.target.value)}
          onBlur={commitTitleBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          aria-label="Lecture title"
          className={`w-full bg-transparent font-semibold tracking-tight text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-[#171C26] focus:px-2.5 focus:py-1 rounded-xl transition-all ${font.title}`}
        />
        <div
          className={`mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${font.meta} text-slate-500 dark:text-slate-400`}
        >
          {lecture.subject && (
            <>
              <span className="font-medium text-slate-700 dark:text-slate-300">{lecture.subject}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>{formatLectureDate(lecture.createdAt)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{formatDuration(audioDuration)}</span>
          {lecture.audioSizeBytes > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{formatBytes(lecture.audioSizeBytes)}</span>
            </>
          )}
          {lecture.notes && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#2451B7] dark:text-[#6B9BFF] font-medium">
                {lecture.notes.detectedLanguages.join(' / ')}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Compact Local Audio Player Card */}
      {audioUrl && (
        <div className="rounded-2xl bg-white dark:bg-[#171C26] border border-slate-200/80 dark:border-slate-800/90 p-3.5 mb-4">
          <audio
            ref={audioRef}
            src={audioUrl}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={(e) => setCurrentTime((e.target as HTMLAudioElement).currentTime)}
            onLoadedMetadata={(e) => {
              const d = (e.target as HTMLAudioElement).duration;
              if (Number.isFinite(d) && d > 0) setAudioDuration(d);
            }}
          />

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
              className="w-10 h-10 rounded-xl bg-[#2451B7] hover:bg-[#1E449C] text-white flex items-center justify-center shrink-0 active:scale-[0.95] transition-all cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <div className="flex-1 min-w-0">
              <div className="relative flex items-center h-5">
                <div className="w-full h-[4px] rounded-full bg-[#E5EAF2] dark:bg-slate-800 overflow-hidden pointer-events-none">
                  <div
                    className="h-full bg-[#2451B7] dark:bg-[#6B9BFF] rounded-full"
                    style={{width: `${progressPct}%`}}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, audioDuration)}
                  step={0.5}
                  value={Math.min(currentTime, Math.max(1, audioDuration))}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Audio timeline"
                  className="noty-slider absolute inset-0 w-full h-full"
                />
              </div>
              <div className="flex items-center justify-between mt-0.5 font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(audioDuration)}</span>
              </div>
            </div>
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => seekTo(currentTime - 10)}
                aria-label="Rewind 10 seconds"
                className="min-h-[34px] px-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-[#EEF1F6] dark:hover:bg-slate-800 text-[12px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>10s</span>
              </button>
              <button
                type="button"
                onClick={() => seekTo(currentTime + 10)}
                aria-label="Forward 10 seconds"
                className="min-h-[34px] px-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-[#EEF1F6] dark:hover:bg-slate-800 text-[12px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCw className="w-3 h-3" />
                <span>10s</span>
              </button>
              <button
                type="button"
                onClick={cycleSpeed}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] text-slate-800 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#2A3346] font-mono-tabular text-[11.5px] font-semibold transition-colors cursor-pointer"
              >
                {SPEED_STEPS[playbackSpeedIdx]}x
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadAudio}
              className="min-h-[34px] px-2.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-[#EEF1F6] dark:hover:bg-slate-800 text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save Audio</span>
            </button>
          </div>

          {lecture.bookmarks.length > 0 && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
              <p className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Marked Moments
              </p>
              <div className="flex flex-wrap gap-1.5">
                {lecture.bookmarks.map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() => seekTo(bm.timeSec)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] text-slate-800 dark:text-slate-200 text-[11.5px] font-medium inline-flex items-center gap-1 hover:bg-slate-200 dark:hover:bg-[#2C3548] active:scale-[0.97] transition-all cursor-pointer"
                  >
                    <Bookmark className="w-3 h-3 text-[#2451B7] dark:text-[#6B9BFF]" />
                    <span className="font-mono-tabular">{formatDuration(bm.timeSec)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-3 text-red-800 dark:text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="text-[12.5px] leading-snug">{errorMsg}</p>
        </div>
      )}

      {/* Compact Notes & Summary Generator Card */}
      <div className="rounded-2xl bg-white dark:bg-[#171C26] border border-slate-200/80 dark:border-slate-800/90 p-3.5 sm:p-4 mb-4">
        <div className="mb-3">
          <h3 className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
            {lecture.notes ? 'Regenerate Notes & Summary' : 'Make Notes & Summary'}
          </h3>
          <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
            Automatically detects English, Hindi, and Hinglish.
          </p>
        </div>

        {/* Language Segmented Selector */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EEF1F6] dark:bg-[#0F1218] mb-3">
          {(
            [
              {value: 'auto', label: 'Auto'},
              {value: 'english', label: 'English'},
              {value: 'hinglish', label: 'Hinglish'},
              {value: 'hindi', label: 'Hindi'},
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setNoteLang(opt.value)}
              className={`min-h-[34px] rounded-lg text-[12px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                noteLang === opt.value
                  ? 'bg-white dark:bg-[#1E2533] text-slate-900 dark:text-white font-semibold shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleProcessFullAudio}
            className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[#2451B7] hover:bg-[#1E449C] disabled:opacity-65 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{processStatusText || 'Processing...'}</span>
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5 shrink-0" />
                <span>{lecture.notes ? 'Refresh from Audio' : 'Generate Notes & Summary'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleProcessOffline}
            className="sm:w-auto min-h-[40px] px-3.5 rounded-xl bg-[#EEF1F6] dark:bg-[#222938] hover:bg-slate-200/80 dark:hover:bg-[#2A3346] disabled:opacity-60 text-slate-800 dark:text-slate-100 text-[12.5px] font-medium flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span>Offline Summary</span>
          </button>
        </div>
      </div>

      {/* Compact Segmented Reading Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EEF1F6] dark:bg-[#171C26] mb-5">
        {(
          [
            {id: 'notes', label: 'Notes & Summary'},
            {id: 'transcript', label: 'Transcript'},
          ] as const
        ).map((tab) => {
          const isCurrent = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[36px] rounded-lg text-[12.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isCurrent
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isCurrent && (
                <motion.span
                  layoutId="detail-reading-tab"
                  transition={{duration: 0.18, ease: [0.16, 1, 0.3, 1]}}
                  className="absolute inset-0 rounded-lg bg-white dark:bg-[#242D3F] shadow-xs"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Typography-First Reading Content */}
      {activeTab === 'notes' ? (
        lecture.notes ? (
          <article className="space-y-5 px-0.5">
            {/* Summary */}
            <section>
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <h2 className={`${font.sectionHeading} font-semibold tracking-tight text-slate-900 dark:text-slate-100`}>
                  Summary
                </h2>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {lecture.notes.processingMode === 'on-device'
                    ? 'Processed on device'
                    : 'Transcribed & structured'}
                </span>
              </div>
              <p className={`${font.body} text-slate-800 dark:text-slate-200`}>
                {lecture.notes.summary}
              </p>
            </section>

            {/* Key Takeaways */}
            {lecture.notes.keyPoints.length > 0 && (
              <section className="pt-4 border-t border-slate-200/80 dark:border-slate-800">
                <h2 className={`${font.sectionHeading} font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-2`}>
                  Key Points
                </h2>
                <ul className="space-y-2 list-disc pl-4 marker:text-[#2451B7] dark:marker:text-[#6B9BFF]">
                  {lecture.notes.keyPoints.map((pt, i) => (
                    <li key={i} className={`${font.bullet} text-slate-800 dark:text-slate-200 pl-0.5`}>
                      {pt}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Topic Breakdown */}
            {lecture.notes.sections.length > 0 && (
              <section className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-4">
                {lecture.notes.sections.map((sec, idx) => (
                  <div key={idx}>
                    <h3 className={`${font.sectionHeading} font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-1.5`}>
                      {sec.heading}
                    </h3>
                    <ul className="space-y-1.5 list-disc pl-4 marker:text-slate-400 dark:marker:text-slate-500">
                      {sec.points.map((pt, j) => (
                        <li key={j} className={`${font.bullet} text-slate-800 dark:text-slate-200 pl-0.5`}>
                          {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            )}

            {/* Key Definitions / Terms */}
            {lecture.notes.definitions.length > 0 && (
              <section className="pt-4 border-t border-slate-200/80 dark:border-slate-800">
                <h2 className={`${font.sectionHeading} font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-2`}>
                  Key Terms
                </h2>
                <dl className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                  {lecture.notes.definitions.map((def, idx) => (
                    <div key={idx} className="py-2 first:pt-0 last:pb-0">
                      <dt className={`${font.body} font-semibold text-slate-900 dark:text-slate-100`}>
                        {def.term}
                      </dt>
                      <dd className={`${font.body} text-slate-600 dark:text-slate-300 mt-0.5`}>
                        {def.meaning}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {/* Homework & Exam Reminders */}
            {lecture.notes.actionItems.length > 0 && (
              <section className="pt-4 border-t border-slate-200/80 dark:border-slate-800">
                <h2 className={`${font.sectionHeading} font-semibold tracking-tight text-slate-900 dark:text-slate-100 mb-2`}>
                  Homework & Reminders
                </h2>
                <ul className="space-y-1.5 list-disc pl-4 marker:text-[#2451B7] dark:marker:text-[#6B9BFF]">
                  {lecture.notes.actionItems.map((item, idx) => (
                    <li key={idx} className={`${font.bullet} text-slate-800 dark:text-slate-200 pl-0.5`}>
                      {item}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
        ) : (
          <div className="py-10 px-4 text-center">
            <p className={`${font.body} text-slate-500 dark:text-slate-400 max-w-sm mx-auto`}>
              Audio is saved privately on this device. Tap Generate Notes & Summary above whenever you are ready.
            </p>
          </div>
        )
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <label
              htmlFor="lecture-transcript-editor"
              className="text-[12px] font-medium text-slate-500 dark:text-slate-400"
            >
              Editable Lecture Transcript
            </label>
            {transcriptDraft !== lecture.transcript && (
              <button
                type="button"
                onClick={saveTranscriptEdits}
                className="min-h-[32px] px-3 rounded-lg bg-[#2451B7] text-white text-[12px] font-semibold cursor-pointer"
              >
                Save Changes
              </button>
            )}
          </div>
          <textarea
            id="lecture-transcript-editor"
            value={transcriptDraft}
            onChange={(e) => setTranscriptDraft(e.target.value)}
            onBlur={saveTranscriptEdits}
            rows={10}
            placeholder="Transcript appears here after live on-device capture or audio processing. You can also type or edit text here and tap Offline Summary."
            className={`w-full rounded-2xl bg-white dark:bg-[#171C26] border border-slate-200/80 dark:border-slate-800 p-3.5 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2451B7]/35 transition-shadow ${font.body}`}
          />
        </div>
      )}
    </motion.div>
  );
};
