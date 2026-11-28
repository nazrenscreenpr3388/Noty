import type {LectureDefinition, LectureNotes, LectureSection} from '../types/lecture';

const HINGLISH_MARKERS = new Set([
  'hai', 'hain', 'tha', 'thi', 'the', 'hoga', 'hogi', 'hote', 'hota', 'hoti',
  'kya', 'kyun', 'kyunki', 'kaise', 'kahan', 'kab', 'kaun', 'nahi', 'nahin', 'mat',
  'aur', 'lekin', 'magar', 'phir', 'toh', 'bhi', 'abhi', 'pehle', 'baad', 'sirf',
  'yeh', 'woh', 'iska', 'uska', 'iske', 'uske', 'inhe', 'unhe', 'hum', 'aap', 'tum',
  'mein', 'me', 'ke', 'ka', 'ki', 'ko', 'se', 'par', 'tak', 'liye', 'sath', 'saath',
  'matlab', 'samjhe', 'samajh', 'dekho', 'dekhiye', 'suno', 'suniye', 'batao', 'batata',
  'padha', 'padhte', 'padhna', 'likho', 'likhna', 'karna', 'karte', 'karta', 'karti',
  'wala', 'wali', 'wale', 'bahut', 'zyada', 'kam', 'sab', 'agar', 'jab', 'tab', 'jaise',
  'chalo', 'theek', 'thik', 'yaad', 'rakhna', 'dhyan', 'zaroori', 'zaruri', 'ek', 'do',
  'teen', 'char', 'paanch', 'aaj', 'kal', 'yahan', 'wahan', 'apna', 'apne', 'apni',
]);

const ENGLISH_STOPWORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'that',
  'this', 'these', 'those', 'of', 'at', 'by', 'for', 'with', 'about', 'against',
  'between', 'into', 'through', 'during', 'before', 'after', 'to', 'from', 'in', 'out',
  'on', 'off', 'over', 'under', 'so', 'we', 'you', 'they', 'it', 'he', 'she', 'will',
  'can', 'could', 'should', 'would', 'very', 'just', 'like', 'okay', 'ok', 'now', 'here',
]);

const EMPHASIS_CUES = [
  'important', 'exam', 'formula', 'remember', 'note', 'key', 'main', 'definition',
  'means', 'defined as', 'because', 'therefore', 'conclusion', 'summary', 'always',
  'matlab', 'yaad rakhna', 'dhyan', 'zaroori', 'zaruri', 'mahatvapurna', 'paribhasha',
  'sutra', 'नियम', 'परिभाषा', 'महत्वपूर्ण', 'याद रखना', 'ध्यान', 'उदाहरण', 'परीक्षा',
];

const ACTION_CUES = [
  'homework', 'assignment', 'submit', 'tomorrow', 'next class', 'revise', 'practice',
  'exercise', 'question', 'test', 'quiz', 'exam', 'chapter', 'page number',
  'kal', 'padh kar aana', 'likh kar lana', 'solve karna', 'याद करना', 'होमवर्क', 'परीक्षा',
];

export interface LanguageDetectionResult {
  primaryLanguage: 'English' | 'Hindi' | 'Hinglish';
  detectedLanguages: string[];
}

export function detectSpokenLanguages(text: string): LanguageDetectionResult {
  const cleaned = text.trim();
  if (!cleaned) {
    return {primaryLanguage: 'English', detectedLanguages: ['English']};
  }

  const devanagariMatches = cleaned.match(/[\u0900-\u097F]/g) ?? [];
  const latinMatches = cleaned.match(/[A-Za-z]/g) ?? [];
  const totalLetters = devanagariMatches.length + latinMatches.length;

  const devanagariRatio = totalLetters > 0 ? devanagariMatches.length / totalLetters : 0;

  const latinWords = (cleaned.toLowerCase().match(/[a-z]+/g) ?? []);
  let hinglishHits = 0;
  for (const w of latinWords) {
    if (HINGLISH_MARKERS.has(w)) {
      hinglishHits++;
    }
  }
  const hinglishRatio = latinWords.length > 0 ? hinglishHits / latinWords.length : 0;

  // Mixed Devanagari + English
  if (devanagariRatio >= 0.15 && devanagariRatio <= 0.78) {
    return {
      primaryLanguage: 'Hinglish',
      detectedLanguages: ['Hinglish', 'Hindi', 'English'],
    };
  }

  // Primarily Devanagari Hindi
  if (devanagariRatio > 0.78) {
    return {
      primaryLanguage: 'Hindi',
      detectedLanguages: latinWords.length > 5 ? ['Hindi', 'English'] : ['Hindi'],
    };
  }

  // Roman script with strong Hinglish markers
  if (hinglishHits >= 3 && hinglishRatio >= 0.08) {
    return {
      primaryLanguage: 'Hinglish',
      detectedLanguages: ['Hinglish', 'English', 'Hindi'],
    };
  }

  return {
    primaryLanguage: 'English',
    detectedLanguages: ['English'],
  };
}

function splitSentences(text: string): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return [];

  // Split on English sentence punctuation, Hindi danda (।), or newlines
  const raw = normalized
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);

  if (raw.length === 1 && raw[0].length > 180) {
    // Fallback chunking for unpunctuated live speech recognition transcripts
    const words = raw[0].split(/\s+/);
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += 22) {
      chunks.push(words.slice(i, i + 22).join(' '));
    }
    return chunks;
  }

  return raw;
}

function extractDefinitions(sentences: string[]): LectureDefinition[] {
  const defs: LectureDefinition[] = [];
  const seen = new Set<string>();

  const patterns = [
    /^([A-Za-z0-9\u0900-\u097F\s-]{2,40}?)\s+(?:is defined as|means|refers to|is called|ka matlab hai|ka matlab hota hai|yani|अर्थात|का अर्थ है)\s+(.{8,180})$/i,
    /^([A-Za-z0-9\u0900-\u097F\s-]{2,35}?)\s*[:=-]\s*(.{10,180})$/,
  ];

  for (const s of sentences) {
    for (const pattern of patterns) {
      const match = s.match(pattern);
      if (match) {
        const term = match[1].trim().replace(/^[-•*]\s*/, '');
        const meaning = match[2].trim();
        const key = term.toLowerCase();
        if (term.length >= 2 && term.split(/\s+/).length <= 5 && !seen.has(key)) {
          seen.add(key);
          defs.push({term, meaning});
        }
        break;
      }
    }
    if (defs.length >= 6) break;
  }

  return defs;
}

export function generateOfflineNotes(
  transcript: string,
  currentTitle?: string,
): LectureNotes & {suggestedTitle: string} {
  const cleaned = transcript.trim();
  const lang = detectSpokenLanguages(cleaned);
  const sentences = splitSentences(cleaned);

  if (sentences.length === 0) {
    return {
      suggestedTitle: currentTitle || 'Lecture Notes',
      summary: cleaned,
      keyPoints: cleaned ? [cleaned] : [],
      sections: [],
      definitions: [],
      actionItems: [],
      primaryLanguage: lang.primaryLanguage,
      detectedLanguages: lang.detectedLanguages,
      processedAt: Date.now(),
      processingMode: 'on-device',
    };
  }

  // Word frequency map for extractive scoring
  const freq = new Map<string, number>();
  for (const s of sentences) {
    const tokens = s.toLowerCase().match(/[a-z0-9\u0900-\u097F]{3,}/g) ?? [];
    for (const token of tokens) {
      if (!ENGLISH_STOPWORDS.has(token) && !HINGLISH_MARKERS.has(token)) {
        freq.set(token, (freq.get(token) ?? 0) + 1);
      }
    }
  }

  const scored = sentences.map((sentence, idx) => {
    const lower = sentence.toLowerCase();
    const tokens = lower.match(/[a-z0-9\u0900-\u097F]{3,}/g) ?? [];
    let score = 0;

    for (const t of tokens) {
      score += freq.get(t) ?? 0;
    }
    if (tokens.length > 0) {
      score = score / Math.sqrt(tokens.length);
    }

    for (const cue of EMPHASIS_CUES) {
      if (lower.includes(cue)) {
        score += 4.5;
      }
    }

    if (idx === 0) score += 1.5;
    if (sentence.length < 25) score *= 0.6;

    return {sentence, idx, score};
  });

  // Summary: top 3 sentences restored to chronological order
  const summaryCount = Math.min(3, sentences.length);
  const topForSummary = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, summaryCount)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.sentence);

  const summary = topForSummary.join(' ');

  // Key points: up to 6 distinct high-value sentences
  const keyPointCount = Math.min(6, sentences.length);
  const keyPoints = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, keyPointCount)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.sentence);

  // Action items / exam reminders
  const actionItems = sentences
    .filter((s) => {
      const lower = s.toLowerCase();
      return ACTION_CUES.some((cue) => lower.includes(cue));
    })
    .slice(0, 4);

  const definitions = extractDefinitions(sentences);

  // Group remaining lecture notes into readable chunks
  const sections: LectureSection[] = [];
  if (sentences.length > 3) {
    const midpoint = Math.ceil(sentences.length / 2);
    sections.push({
      heading: 'Opening Concepts',
      points: sentences.slice(0, Math.min(midpoint, 5)),
    });
    const secondHalf = sentences.slice(midpoint, midpoint + 5);
    if (secondHalf.length > 0) {
      sections.push({
        heading: 'Core Explanation',
        points: secondHalf,
      });
    }
  } else {
    sections.push({
      heading: 'Lecture Notes',
      points: sentences,
    });
  }

  // Suggest title from top keywords if title is generic
  let suggestedTitle = currentTitle?.trim() || '';
  if (!suggestedTitle || suggestedTitle.startsWith('Lecture ')) {
    const topWords = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
    suggestedTitle = topWords.length > 0 ? `${topWords.join(' ')} Notes` : 'Lecture Notes';
  }

  return {
    suggestedTitle,
    summary,
    keyPoints,
    sections,
    definitions,
    actionItems,
    primaryLanguage: lang.primaryLanguage,
    detectedLanguages: lang.detectedLanguages,
    processedAt: Date.now(),
    processingMode: 'on-device',
  };
}
