export type FontSizeScale = 'standard' | 'large' | 'xlarge';

export type NoteLanguagePref = 'auto' | 'english' | 'hinglish' | 'hindi';

export type LiveSpeechMode = 'off' | 'en-IN' | 'hi-IN';

export interface LectureBookmark {
  id: string;
  timeSec: number;
  label: string;
}

export interface LectureSection {
  heading: string;
  points: string[];
}

export interface LectureDefinition {
  term: string;
  meaning: string;
}

export interface LectureNotes {
  summary: string;
  keyPoints: string[];
  sections: LectureSection[];
  definitions: LectureDefinition[];
  actionItems: string[];
  primaryLanguage: string;
  detectedLanguages: string[];
  processedAt: number;
  processingMode: 'on-device' | 'enhanced';
}

export interface LectureRecord {
  id: string;
  title: string;
  subject: string;
  createdAt: number;
  durationSec: number;
  audioSizeBytes: number;
  mimeType: string;
  bookmarks: LectureBookmark[];
  transcript: string;
  notes: LectureNotes | null;
  hasAudio: boolean;
}

export interface AppSettings {
  fontSize: FontSizeScale;
  theme: 'light' | 'dark';
  noteLanguage: NoteLanguagePref;
  liveSpeechMode: LiveSpeechMode;
}
