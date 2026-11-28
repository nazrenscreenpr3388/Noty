import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, Type, ThinkingLevel} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(apiVersion: 'v1beta' | 'v1' = 'v1beta'): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'status' in err) {
    const s = (err as {status?: unknown}).status;
    if (typeof s === 'number' && s >= 400 && s < 600) return s;
  }
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {error?: {code?: number}};
    if (typeof parsed?.error?.code === 'number') return parsed.error.code;
  } catch {
    // ignore non-JSON message
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) return 503;
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) return 429;
  if (raw.includes('404') || raw.includes('NOT_FOUND')) return 404;
  return 500;
}

function isNotFoundError(err: unknown): boolean {
  return extractErrorStatus(err) === 404;
}

function isTransientHighDemandError(err: unknown): boolean {
  const status = extractErrorStatus(err);
  if (status === 503 || status === 500 || status === 502 || status === 504) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2, baseDelayMs = 900): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientHighDemandError(err) || attempt === maxAttempts) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 250);
      await sleep(baseDelayMs * attempt + jitter);
    }
  }
  throw lastError;
}

function extractReadableErrorMessage(err: unknown): string {
  const status = extractErrorStatus(err);
  if (status === 503) {
    return 'The AI service is temporarily experiencing high demand. Your recording is safely saved on this device — please try again in a few moments, or use Offline Summary.';
  }
  const raw = err instanceof Error ? err.message : 'Failed to process lecture recording.';
  try {
    const parsed = JSON.parse(raw) as {error?: {message?: string}};
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Raw message is already plain text
  }
  return raw;
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
  'audio/flac',
]);

function normalizeMimeType(rawMime: string | undefined): string {
  if (!rawMime) return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
}

interface ProcessLectureBody {
  audioBase64?: string;
  mimeType?: string;
  existingTranscript?: string;
  noteLanguage?: 'auto' | 'english' | 'hinglish' | 'hindi';
  lectureTitle?: string;
}

const NOTES_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    suggestedTitle: {
      type: Type.STRING,
      description: 'Short, clear lecture title (3 to 7 words).',
    },
    primaryLanguage: {
      type: Type.STRING,
      description: 'Primary detected spoken language: "English", "Hindi", or "Hinglish".',
    },
    detectedLanguages: {
      type: Type.ARRAY,
      items: {type: Type.STRING},
      description: 'Languages detected in the lecture, chosen from: English, Hindi, Hinglish.',
    },
    summary: {
      type: Type.STRING,
      description: 'Clear 3 to 5 sentence summary of the lecture.',
    },
    keyPoints: {
      type: Type.ARRAY,
      items: {type: Type.STRING},
      description: 'Concise, study-ready bullet points covering the core concepts taught.',
    },
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: {type: Type.STRING},
          points: {
            type: Type.ARRAY,
            items: {type: Type.STRING},
          },
        },
        required: ['heading', 'points'],
      },
      description: 'Topic-by-topic organized notes from the lecture.',
    },
    definitions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          term: {type: Type.STRING},
          meaning: {type: Type.STRING},
        },
        required: ['term', 'meaning'],
      },
      description: 'Important terms, formulas, or definitions explained in the lecture.',
    },
    actionItems: {
      type: Type.ARRAY,
      items: {type: Type.STRING},
      description: 'Homework, assignments, exam hints, or revision reminders mentioned by the teacher.',
    },
  },
  required: [
    'suggestedTitle',
    'primaryLanguage',
    'detectedLanguages',
    'summary',
    'keyPoints',
    'sections',
    'definitions',
    'actionItems',
  ],
};

async function startServer() {
  const app = express();

  app.use(express.json({limit: '45mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.post('/api/process-lecture', async (req, res) => {
    try {
      const body = req.body as ProcessLectureBody;
      const hasAudio = typeof body.audioBase64 === 'string' && body.audioBase64.length > 0;
      const existingTranscript = typeof body.existingTranscript === 'string' ? body.existingTranscript.trim() : '';
      const noteLanguage = body.noteLanguage || 'auto';
      const lectureTitle = typeof body.lectureTitle === 'string' ? body.lectureTitle.trim() : '';

      if (!hasAudio && !existingTranscript) {
        res.status(400).json({error: 'Provide an audio recording or transcript to process.'});
        return;
      }

      const aiBeta = getGeminiClient('v1beta');
      let transcript = existingTranscript;

      // Step 1: Transcribe pre-recorded lecture audio with retry & resilient fallback chain
      if (hasAudio && !transcript) {
        const cleanMime = normalizeMimeType(body.mimeType);
        const transcribeContents = {
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: body.audioBase64!,
              },
            },
            {
              text:
                'Transcribe this classroom lecture accurately. The teacher may speak English, Hindi, or natural mixed Hinglish (code-switching between Hindi and English). ' +
                'Preserve the exact spoken words clearly: write English parts in English, pure Hindi in Devanagari or clear natural Hinglish matching how it was spoken, and omit filler noise. Return only the clean transcript text.',
            },
          ],
        };

        const transcribeCandidates: Array<{
          model: string;
          config?: {thinkingConfig?: {thinkingLevel: ThinkingLevel}};
        }> = [
          {model: 'gemini-3.5-transcribe'},
          {model: 'gemini-4-hydrogen', config: {thinkingConfig: {thinkingLevel: ThinkingLevel.LOW}}},
          {model: 'gemini-3.1-flash-lite', config: {thinkingConfig: {thinkingLevel: ThinkingLevel.MINIMAL}}},
        ];

        let transcribeResponse;
        let lastTranscribeErr: unknown;
        for (const candidate of transcribeCandidates) {
          try {
            transcribeResponse = await withRetry(
              () =>
                aiBeta.models.generateContent({
                  model: candidate.model,
                  contents: transcribeContents,
                  ...(candidate.config ? {config: candidate.config} : {}),
                }),
              2,
              850,
            );
            break;
          } catch (err: unknown) {
            lastTranscribeErr = err;
            if (!isNotFoundError(err) && !isTransientHighDemandError(err)) {
              throw err;
            }
          }
        }

        if (!transcribeResponse) {
          throw lastTranscribeErr;
        }

        transcript = (transcribeResponse.text ?? '').trim();
        if (!transcript) {
          res.status(422).json({
            error: 'No clear speech was detected in this recording. Try recording closer to the speaker.',
          });
          return;
        }
      }

      // Step 2: Generate structured study notes and summary with retry & fallback to gemini-3.1-flash-lite on 503
      const outputLanguageInstruction =
        noteLanguage === 'english'
          ? 'Write all notes, headings, and the summary in clear, simple English.'
          : noteLanguage === 'hindi'
            ? 'Write all notes, headings, and the summary in clear Hindi (Devanagari script), keeping standard technical terms readable.'
            : noteLanguage === 'hinglish'
              ? 'Write all notes, headings, and the summary in easy-to-read Hinglish (Roman script mixing Hindi and English naturally, just like Indian students take class notes).'
              : 'Match the teacher’s primary language naturally: if English, write in English; if pure Hindi, write in Devanagari Hindi; if mixed Hinglish, write clean, easy-to-study notes in Hinglish or simple English keeping key technical terms intact.';

      const notesSystemInstruction =
        'You are an academic note-taking assistant for students. Convert the lecture transcript into clean, concise, easy-to-read study notes and a summary. ' +
        'Detect whether the teacher spoke English, Hindi, or Hinglish (mixed Hindi + English). ' +
        `${outputLanguageInstruction} ` +
        'Only include facts actually present in the transcript. Never invent extra lecture topics or examples. ' +
        'Keep bullet points scannable on a mobile phone screen (short, direct sentences). If no definitions or homework/action items were mentioned, return empty arrays for those fields.';

      const notesContents = [
        {
          role: 'user' as const,
          parts: [
            {
              text:
                `Lecture Title (if user set one): ${lectureTitle || 'Untitled Lecture'}\n\n` +
                `Transcript:\n"""\n${transcript}\n"""`,
            },
          ],
        },
      ];

      const notesCandidates: Array<{model: string; thinkingLevel: ThinkingLevel}> = [
        {model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW},
        {model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL},
      ];

      let notesResponse;
      let lastNotesErr: unknown;
      for (const candidate of notesCandidates) {
        try {
          notesResponse = await withRetry(
            () =>
              aiBeta.models.generateContent({
                model: candidate.model,
                contents: notesContents,
                config: {
                  systemInstruction: notesSystemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: NOTES_RESPONSE_SCHEMA,
                  thinkingConfig: {
                    thinkingLevel: candidate.thinkingLevel,
                  },
                },
              }),
            2,
            1000,
          );
          break;
        } catch (err: unknown) {
          lastNotesErr = err;
          if (!isNotFoundError(err) && !isTransientHighDemandError(err)) {
            throw err;
          }
        }
      }

      if (!notesResponse) {
        throw lastNotesErr;
      }

      const rawJson = (notesResponse.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({error: 'Unable to generate notes from this transcript. Please try again.'});
        return;
      }

      const parsed = JSON.parse(rawJson);

      res.json({
        transcript,
        suggestedTitle: parsed.suggestedTitle || lectureTitle || 'Lecture Notes',
        primaryLanguage: parsed.primaryLanguage || 'English',
        detectedLanguages: Array.isArray(parsed.detectedLanguages) && parsed.detectedLanguages.length > 0
          ? parsed.detectedLanguages
          : [parsed.primaryLanguage || 'English'],
        summary: parsed.summary || '',
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        definitions: Array.isArray(parsed.definitions) ? parsed.definitions : [],
        actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
      });
    } catch (err: unknown) {
      console.error('[Noty] /api/process-lecture error:', err);
      const status = extractErrorStatus(err);
      const message = extractReadableErrorMessage(err);
      res.status(status).json({error: message});
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });

    // When HMR is disabled in middlewareMode, Vite's @vite/client still opens a
    // WebSocket (causing "WebSocket closed without opened."), while skipping connect()
    // causes plugins like vite-plugin-pwa to throw "SendBeforeConnectError".
    // Replace the WS transport factory with a clean no-op connected transport so
    // connect() succeeds without opening a socket and hot.send() becomes a safe no-op.
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl || '/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patchedCode = result.code.replace(
          'const createWebSocketModuleRunnerTransport = (options) => {',
          'const createWebSocketModuleRunnerTransport = () => ({ connect() {}, disconnect() {}, send() {} }); const _disabledWsTransport = (options) => {',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patchedCode);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Noty server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
