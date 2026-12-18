import type { AdminDocType, QuestionItem, TpItem } from '../types';

export interface GenerateDocPayload {
  docType: AdminDocType | 'cp_tp';
  schoolName: string;
  subject: string;
  gradeLevel: string;
  fase: string;
  semester: string;
  academicYear: string;
  cpText: string;
  tpList: TpItem[];
  selectedTp?: string;
  customPrompt?: string;
}

export async function generateAdminDocWithAi(payload: GenerateDocPayload): Promise<string> {
  const res = await fetch('/api/ai/admin-doc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal menghubungi layanan AI.');
  }
  return String(data.content || '');
}

export interface GenerateQuestionsPayload {
  subject: string;
  gradeLevel: string;
  examType: string;
  topic: string;
  tpCode: string;
  count: number;
  questionType: 'pg' | 'esai';
  includeDiagram: boolean;
  difficulty: string;
}

export async function generateQuestionsWithAi(
  payload: GenerateQuestionsPayload
): Promise<QuestionItem[]> {
  const res = await fetch('/api/ai/generate-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal membuat soal dengan AI.');
  }
  return Array.isArray(data.questions) ? data.questions : [];
}

export async function generateSvgDiagramWithAi(prompt: string, subject: string): Promise<string> {
  const res = await fetch('/api/ai/generate-diagram', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, subject }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Gagal membuat diagram SVG.');
  }
  return String(data.svg || '');
}

/**
 * Compresses an uploaded image file cleanly via Canvas so it fits safely in Firestore & Word exports.
 */
export function compressImageFile(file: File, maxWidth = 640, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const ratio = Math.min(1, maxWidth / Math.max(img.width, 1));
        const width = Math.round(img.width * ratio);
        const height = Math.round(img.height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
