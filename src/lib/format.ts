import type {LectureRecord} from '../types/lecture';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatLectureDate(timestamp: number): string {
  const date = new Date(timestamp);
  const dateStr = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  const timeStr = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${dateStr} · ${timeStr}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

export function buildNotesMarkdown(lecture: LectureRecord): string {
  const lines: string[] = [];
  lines.push(`# ${lecture.title}`);
  if (lecture.subject) {
    lines.push(`Subject: ${lecture.subject}`);
  }
  lines.push(`Recorded: ${new Date(lecture.createdAt).toLocaleString()}`);
  lines.push(`Duration: ${formatDuration(lecture.durationSec)}`);
  if (lecture.notes?.primaryLanguage) {
    lines.push(`Language: ${lecture.notes.detectedLanguages.join(', ')}`);
  }
  lines.push('');

  if (lecture.notes) {
    lines.push('## Summary');
    lines.push(lecture.notes.summary);
    lines.push('');

    if (lecture.notes.keyPoints.length > 0) {
      lines.push('## Key Points');
      for (const point of lecture.notes.keyPoints) {
        lines.push(`- ${point}`);
      }
      lines.push('');
    }

    for (const sec of lecture.notes.sections) {
      lines.push(`## ${sec.heading}`);
      for (const pt of sec.points) {
        lines.push(`- ${pt}`);
      }
      lines.push('');
    }

    if (lecture.notes.definitions.length > 0) {
      lines.push('## Key Terms');
      for (const def of lecture.notes.definitions) {
        lines.push(`- **${def.term}**: ${def.meaning}`);
      }
      lines.push('');
    }

    if (lecture.notes.actionItems.length > 0) {
      lines.push('## Homework & Reminders');
      for (const item of lecture.notes.actionItems) {
        lines.push(`- [ ] ${item}`);
      }
      lines.push('');
    }
  }

  if (lecture.transcript) {
    lines.push('## Transcript');
    lines.push(lecture.transcript);
  }

  return lines.join('\n');
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
