import React, {useCallback, useEffect, useRef, useState} from 'react';
import {motion} from 'motion/react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  LectureBookmark,
  LectureRecord,
  LiveSpeechMode,
} from '../types/lecture';
import {formatDuration} from '../lib/format';
import {getFontScaleClasses} from '../lib/fontScale';

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event & {error?: string}) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function chooseSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

interface RecorderViewProps {
  settings: AppSettings;
  onUpdateLiveSpeechMode: (mode: LiveSpeechMode) => void;
  onSaveRecording: (record: LectureRecord, audioBlob: Blob) => Promise<void>;
  onImportAudioFile: (file: File) => Promise<void>;
}

export const RecorderView: React.FC<RecorderViewProps> = ({
  settings,
  onUpdateLiveSpeechMode,
  onSaveRecording,
  onImportAudioFile,
}) => {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused' | 'saving'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [bookmarks, setBookmarks] = useState<LectureBookmark[]>([]);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldKeepSpeechRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const elapsedRef = useRef(0);

  const speechSupported = !!getSpeechRecognitionCtor();
  const font = getFontScaleClasses(settings.fontSize);

  const stopVisualizer = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  const stopSpeechRecognition = useCallback(() => {
    shouldKeepSpeechRef.current = false;
    if (speechRef.current) {
      try {
        speechRef.current.onend = null;
        speechRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      speechRef.current = null;
    }
    setInterimTranscript('');
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopTimer();
      stopVisualizer();
      stopSpeechRecognition();
      releaseTracks();
    };
  }, [releaseTracks, stopSpeechRecognition, stopTimer, stopVisualizer]);

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      rafRef.current = requestAnimationFrame(render);
      analyser.getByteFrequencyData(dataArray);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const isDark = document.documentElement.classList.contains('dark');

      // Subtle center reference hairline
      ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
      ctx.fillRect(0, height / 2 - 0.5, width, 1);

      const barCount = Math.min(44, Math.max(28, Math.floor(width / 9)));
      const gap = 4.5;
      const barWidth = (width - gap * (barCount - 1)) / barCount;
      const activeColor = status === 'paused' ? (isDark ? '#475569' : '#CBD5E1') : '#DC2626';
      const baseColor = isDark ? '#2A3344' : '#DCE3EF';

      for (let i = 0; i < barCount; i++) {
        const centerDist = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
        const sampleIdx = Math.floor(centerDist * (bufferLength * 0.55));
        const norm = dataArray[sampleIdx] / 255;
        const minH = 5;
        const barH = status === 'paused' ? minH : Math.max(minH, norm * (height - 14));
        const x = i * (barWidth + gap);
        const y = (height - barH) / 2;

        ctx.fillStyle = norm > 0.07 && status !== 'paused' ? activeColor : baseColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
        ctx.fill();
      }
      ctx.restore();
    };

    render();
  }, [status]);

  useEffect(() => {
    if (status === 'recording' || status === 'paused') {
      drawWaveform();
    }
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [status, drawWaveform]);

  const startLiveSpeech = useCallback((mode: LiveSpeechMode) => {
    if (mode === 'off') return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = mode;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let appended = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const piece = res[0]?.transcript ?? '';
          if (res.isFinal) {
            appended += piece + ' ';
          } else {
            interim += piece;
          }
        }
        if (appended.trim()) {
          setFinalTranscript((prev) => (prev ? `${prev.trim()} ${appended.trim()}` : appended.trim()));
        }
        setInterimTranscript(interim.trim());
      };

      recognition.onerror = () => {
        // Keep audio recording unaffected if browser speech API interrupts
      };

      recognition.onend = () => {
        if (shouldKeepSpeechRef.current) {
          try {
            recognition.start();
          } catch {
            // Ignore restart race
          }
        }
      };

      shouldKeepSpeechRef.current = true;
      speechRef.current = recognition;
      recognition.start();
    } catch {
      // Fallback silently to audio-only recording
    }
  }, []);

  const startRecording = async () => {
    setErrorMsg(null);
    setConfirmDiscard(false);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Microphone recording is not available in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = chooseSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, {mimeType})
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      const audioCtx = new AudioContextCtor();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      audioCtxRef.current = audioCtx;
      analyserRef.current = analyser;

      mediaRecorderRef.current = recorder;
      recorder.start(1000);

      elapsedRef.current = 0;
      setElapsedSec(0);
      setBookmarks([]);
      setFinalTranscript('');
      setInterimTranscript('');
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
      }, 1000);

      if (settings.liveSpeechMode !== 'off' && speechSupported) {
        startLiveSpeech(settings.liveSpeechMode);
      }
    } catch (err) {
      releaseTracks();
      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone access was denied. Allow microphone permission in your browser settings to record lectures.'
          : 'Could not start microphone recording. Check your device microphone and try again.';
      setErrorMsg(message);
    }
  };

  const togglePause = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    if (status === 'recording') {
      if (recorder.state === 'recording') {
        recorder.pause();
      }
      stopTimer();
      stopSpeechRecognition();
      setStatus('paused');
    } else if (status === 'paused') {
      if (recorder.state === 'paused') {
        recorder.resume();
      }
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
      }, 1000);
      if (settings.liveSpeechMode !== 'off' && speechSupported) {
        startLiveSpeech(settings.liveSpeechMode);
      }
      setStatus('recording');
    }
  };

  const addBookmark = () => {
    const t = elapsedRef.current;
    setBookmarks((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length + 1}`,
        timeSec: t,
        label: `Important point #${prev.length + 1}`,
      },
    ]);
  };

  const stopAndSave = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;

    setStatus('saving');
    stopTimer();
    stopSpeechRecognition();

    const capturedDuration = Math.max(1, elapsedRef.current);
    const combinedTranscript = [finalTranscript.trim(), interimTranscript.trim()]
      .filter(Boolean)
      .join(' ')
      .trim();

    recorder.onstop = async () => {
      try {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, {type: mime});
        const now = Date.now();
        const fallbackTitle = `Lecture ${new Date(now).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
        })}, ${new Date(now).toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        })}`;

        const record: LectureRecord = {
          id: `lec_${now}_${Math.random().toString(36).slice(2, 7)}`,
          title: title.trim() || fallbackTitle,
          subject: subject.trim(),
          createdAt: now,
          durationSec: capturedDuration,
          audioSizeBytes: blob.size,
          mimeType: mime,
          bookmarks,
          transcript: combinedTranscript,
          notes: null,
          hasAudio: true,
        };

        await onSaveRecording(record, blob);
        setTitle('');
        setSubject('');
        setBookmarks([]);
        setFinalTranscript('');
        setInterimTranscript('');
        setElapsedSec(0);
        elapsedRef.current = 0;
        setStatus('idle');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save recording locally.');
        setStatus('idle');
      } finally {
        stopVisualizer();
        releaseTracks();
        mediaRecorderRef.current = null;
      }
    };

    try {
      recorder.stop();
    } catch {
      stopVisualizer();
      releaseTracks();
      setStatus('idle');
    }
  };

  const discardRecording = () => {
    const recorder = mediaRecorderRef.current;
    stopTimer();
    stopSpeechRecognition();
    stopVisualizer();
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    releaseTracks();
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    setElapsedSec(0);
    elapsedRef.current = 0;
    setBookmarks([]);
    setFinalTranscript('');
    setInterimTranscript('');
    setConfirmDiscard(false);
    setStatus('idle');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      await onImportAudioFile(file);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not import audio file.');
    } finally {
      e.target.value = '';
    }
  };

  const isActive = status === 'recording' || status === 'paused' || status === 'saving';

  return (
    <motion.div
      initial={{opacity: 0, y: 6}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
      className="flex flex-col min-h-[calc(100vh-7.5rem)] lg:min-h-full max-w-md mx-auto w-full px-3.5 sm:px-5 pt-3.5 pb-24 lg:py-5"
    >
      {/* Concise Section Heading */}
      <div className="flex items-center justify-between px-0.5 mb-2.5">
        <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-slate-100">
          Record
        </h1>
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div
          role="alert"
          className="mb-2.5 flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-2.5 text-red-800 dark:text-red-200"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <p className="text-[12px] leading-snug">{errorMsg}</p>
        </div>
      )}

      {/* Compact grouped lecture info inputs */}
      <div className="rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/85 divide-y divide-slate-100 dark:divide-slate-800/75 mb-2.5 overflow-hidden">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (optional)"
          aria-label="Lecture title"
          className="w-full h-9 px-3 bg-transparent text-[12.5px] font-medium text-slate-900 dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-slate-50/70 dark:focus:bg-[#1C2331]/60 transition-colors"
        />
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject (optional)"
          aria-label="Subject"
          className="w-full h-9 px-3 bg-transparent text-[12px] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-slate-50/70 dark:focus:bg-[#1C2331]/60 transition-colors"
        />
      </div>

      {/* Main Compact Recording Card */}
      <div className="flex flex-col rounded-xl bg-white dark:bg-[#171C26] border border-slate-200/75 dark:border-slate-800/85 p-3.5">
        {/* Status & Compact Tabular Clock */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
            {status === 'recording' && (
              <>
                <span
                  className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse"
                  aria-hidden="true"
                />
                <span className="text-red-600 dark:text-red-400 font-semibold">Recording</span>
              </>
            )}
            {status === 'paused' && (
              <span className="text-slate-600 dark:text-slate-300 font-semibold">Paused</span>
            )}
            {status === 'saving' && <span>Saving...</span>}
            {status === 'idle' && <span>Ready</span>}
          </div>

          <div className="font-mono-tabular text-[24px] sm:text-[26px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-none">
            {formatDuration(elapsedSec)}
          </div>
        </div>

        {/* Compact Mirror-Symmetric Waveform */}
        <div className="my-2.5">
          {isActive ? (
            <canvas
              ref={canvasRef}
              className="w-full h-9 sm:h-10 block"
              aria-label="Live audio waveform"
            />
          ) : (
            <div
              className="relative w-full h-9 sm:h-10 flex items-center justify-center gap-[3.5px]"
              aria-hidden="true"
            >
              <div className="absolute inset-x-0 top-1/2 h-px bg-slate-200/70 dark:bg-slate-800/80" />
              {Array.from({length: 29}).map((_, idx) => {
                const distFromCenter = Math.abs(idx - 14) / 14;
                const h = Math.round(4 + (1 - distFromCenter) * 8 * (0.65 + 0.35 * Math.cos(idx * 1.1)));
                return (
                  <div
                    key={idx}
                    style={{height: `${h}px`}}
                    className="relative z-10 w-[2px] rounded-full bg-slate-200 dark:bg-slate-700/80"
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Live Captions Selector (idle) or Active Captions/Bookmarks */}
        {!isActive ? (
          <div className="mb-3 flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/75">
            <span className="text-[12px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
              Live captions
            </span>
            <div className="inline-grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#EEF1F6] dark:bg-[#0F1218]">
              {(
                [
                  {value: 'off', label: 'Off'},
                  {value: 'en-IN', label: 'Eng'},
                  {value: 'hi-IN', label: 'Hindi'},
                ] as const
              ).map((opt) => {
                const active = settings.liveSpeechMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={opt.value !== 'off' && !speechSupported}
                    onClick={() => onUpdateLiveSpeechMode(opt.value)}
                    className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1E2533] text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    } disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mb-3 space-y-2">
            {(finalTranscript || interimTranscript) && (
              <div className="rounded-lg bg-[#F7F8FA] dark:bg-[#0F1218] border border-slate-200/70 dark:border-slate-800/80 p-2 max-h-20 overflow-y-auto">
                <p className={`${font.body} text-slate-800 dark:text-slate-200`}>
                  {finalTranscript}{' '}
                  <span className="text-slate-400 dark:text-slate-500">{interimTranscript}</span>
                </p>
              </div>
            )}

            {bookmarks.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                <span>Marked:</span>
                {bookmarks.map((bm, i) => (
                  <span
                    key={bm.id}
                    className="font-mono-tabular font-medium text-[#2451B7] dark:text-[#6B9BFF]"
                  >
                    {formatDuration(bm.timeSec)}
                    {i < bookmarks.length - 1 ? ' ·' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Compact Control Row */}
        {!isActive ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startRecording}
              className="flex-1 h-9 px-3.5 rounded-lg bg-[#2451B7] hover:bg-[#1E449C] active:scale-[0.98] text-white text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Start Recording</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] hover:bg-slate-200/80 dark:hover:bg-[#2A3346] active:scale-[0.98] text-slate-700 dark:text-slate-200 text-[12px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              disabled={status === 'saving'}
              onClick={addBookmark}
              className="w-full h-8 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] hover:bg-slate-200/80 dark:hover:bg-[#2A3346] disabled:opacity-50 text-slate-800 dark:text-slate-100 text-[12px] font-medium flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-[#2451B7] dark:text-[#6B9BFF]" />
              <span>Mark</span>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                {formatDuration(elapsedSec)}
              </span>
            </button>

            {confirmDiscard ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="flex-1 h-9 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] text-slate-800 dark:text-slate-200 text-[12px] font-semibold cursor-pointer"
                >
                  Keep
                </button>
                <button
                  type="button"
                  onClick={discardRecording}
                  className="flex-1 h-9 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[12px] font-semibold cursor-pointer"
                >
                  Discard
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={status === 'saving'}
                  onClick={() => setConfirmDiscard(true)}
                  aria-label="Discard recording"
                  className="h-9 w-9 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={status === 'saving'}
                  onClick={togglePause}
                  className="flex-1 h-9 rounded-lg bg-[#EEF1F6] dark:bg-[#222938] hover:bg-slate-200/80 dark:hover:bg-[#2A3346] text-slate-900 dark:text-slate-100 text-[12.5px] font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
                >
                  {status === 'paused' ? (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={status === 'saving'}
                  onClick={stopAndSave}
                  className="flex-[1.2] h-9 rounded-lg bg-[#2451B7] hover:bg-[#1E449C] disabled:opacity-60 text-white text-[12.5px] font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
                >
                  {status === 'saving' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Square className="w-2.5 h-2.5 fill-current" />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};
