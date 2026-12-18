import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  MonitorPlay,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CbtAttempt,
  Classroom,
  ExamPackage,
  ExamType,
  QuestionItem,
  School,
  UserProfile,
} from '../types';
import { SAMPLE_BIOLOGY_IMAGE, SAMPLE_GEOMETRY_IMAGE } from '../data/seedData';
import {
  compressImageFile,
  generateQuestionsWithAi,
  generateSvgDiagramWithAi,
  triggerFileDownload,
} from '../services/aiClient';
import { buildWordExportHtml, escapeHtml, generateCbtCode } from '../utils/academicLogic';
import { KopSuratBlock, PrincipalSignatureBlock } from './KopSuratBlock';

interface ExamCbtStudioProps {
  user: UserProfile;
  school: School;
  classroom: Classroom;
  exams: ExamPackage[];
  attempts: CbtAttempt[];
  onSaveExam: (exam: ExamPackage) => void;
  onDeleteExam: (examId: string) => void;
  onLaunchCbtPreview: (exam: ExamPackage) => void;
}

const PRESET_SVG_CARTESIAN = `<svg viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="210" fill="#ffffff"/><line x1="35" y1="175" x2="335" y2="175" stroke="#0f2942" stroke-width="2"/><line x1="75" y1="195" x2="75" y2="20" stroke="#0f2942" stroke-width="2"/><line x1="75" y1="150" x2="295" y2="40" stroke="#1d74e8" stroke-width="2.5"/><circle cx="75" cy="150" r="4.5" fill="#1d74e8"/><circle cx="185" cy="95" r="4.5" fill="#1d74e8"/><circle cx="295" cy="40" r="4.5" fill="#1d74e8"/><text x="322" y="192" font-size="13" font-family="sans-serif" fill="#0f2942">x</text><text x="58" y="30" font-size="13" font-family="sans-serif" fill="#0f2942">y</text><text x="82" y="156" font-size="12" font-family="sans-serif" fill="#0f2942">(0, 1)</text><text x="192" y="108" font-size="12" font-family="sans-serif" fill="#0f2942">(2, 5)</text><text x="242" y="35" font-size="12" font-family="sans-serif" font-weight="bold" fill="#1d74e8">y = 2x + 1</text></svg>`;

const PRESET_SVG_CIRCUIT = `<svg viewBox="0 0 360 200" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="200" fill="#ffffff"/><rect x="55" y="40" width="250" height="120" fill="none" stroke="#0f2942" stroke-width="2.5"/><rect x="115" y="28" width="54" height="24" fill="#e0f2fe" stroke="#0369a1" stroke-width="2"/><text x="128" y="45" font-size="12" font-family="sans-serif" font-weight="bold" fill="#0c4a6e">R1=4Ω</text><rect x="205" y="28" width="54" height="24" fill="#e0f2fe" stroke="#0369a1" stroke-width="2"/><text x="218" y="45" font-size="12" font-family="sans-serif" font-weight="bold" fill="#0c4a6e">R2=6Ω</text><rect x="148" y="148" width="64" height="24" fill="#fef3c7" stroke="#b45309" stroke-width="2"/><text x="160" y="165" font-size="12" font-family="sans-serif" font-weight="bold" fill="#78350f">V = 12V</text><text x="118" y="106" font-size="13" font-family="sans-serif" fill="#334155">Rangkaian Listrik Seri</text></svg>`;

export const ExamCbtStudio: React.FC<ExamCbtStudioProps> = ({
  user,
  school,
  classroom,
  exams,
  attempts,
  onSaveExam,
  onDeleteExam,
  onLaunchCbtPreview,
}) => {
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || '');
  const [viewMode, setViewMode] = useState<'editor' | 'print' | 'results'>('editor');
  const [printTab, setPrintTab] = useState<'lembar' | 'kunci' | 'kisi'>('lembar');
  const [notice, setNotice] = useState('');

  // AI Question generator controls
  const [aiTopic, setAiTopic] = useState(classroom.tpList[0]?.title || 'Operasi bilangan bulat');
  const [aiTpCode, setAiTpCode] = useState(classroom.tpList[0]?.code || '7.1');
  const [aiCount, setAiCount] = useState(3);
  const [aiQType, setAiQType] = useState<'pg' | 'esai'>('pg');
  const [aiIncludeDiagram, setAiIncludeDiagram] = useState(true);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  // Single question AI SVG diagram generator
  const [diagramTargetQId, setDiagramTargetQId] = useState<string | null>(null);
  const [diagramPrompt, setDiagramPrompt] = useState('');
  const [diagramLoading, setDiagramLoading] = useState(false);

  const activeExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) || exams[0],
    [exams, selectedExamId]
  );

  const examAttempts = useMemo(
    () => (activeExam ? attempts.filter((a) => a.examId === activeExam.id) : []),
    [attempts, activeExam]
  );

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const isGuruMapel = user.teacherType === 'guru_mapel';

  const handleCreateExamPackage = () => {
    const defaultType: ExamType = isGuruMapel ? 'Ulangan Harian' : 'Asesmen Sumatif';
    const newExam: ExamPackage = {
      id: `exam-${Date.now()}`,
      ownerId: user.uid,
      ownerName: user.displayName,
      schoolId: school.id,
      schoolName: school.name,
      classroomId: classroom.id,
      title: isGuruMapel
        ? `Ulangan Harian ${classroom.subject} ${classroom.activeRombel}`
        : `Asesmen Sumatif ${classroom.subject} ${classroom.activeRombel}`,
      examType: defaultType,
      subject: classroom.subject,
      gradeLevel: classroom.gradeLevel,
      cbtCode: generateCbtCode(classroom.subject, classroom.gradeLevel),
      durationMinutes: isGuruMapel ? 30 : 45,
      isPublishedCbt: false,
      shuffleQuestions: false,
      updatedAt: new Date().toISOString().slice(0, 10),
      questions: [],
    };
    onSaveExam(newExam);
    setSelectedExamId(newExam.id);
    setViewMode('editor');
    flash(`Paket ${isGuruMapel ? 'PR / Ulangan' : 'soal'} baru "${newExam.title}" siap disusun.`);
  };

  const updateActiveExam = (patch: Partial<ExamPackage>) => {
    if (!activeExam) return;
    onSaveExam({
      ...activeExam,
      ...patch,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleAddManualQuestion = () => {
    if (!activeExam) return;
    const nextNum = activeExam.questions.length + 1;
    const newQ: QuestionItem = {
      id: `q-${Date.now()}`,
      number: nextNum,
      tpCode: classroom.tpList[0]?.code || '7.1',
      type: 'pg',
      cognitiveLevel: 'C3',
      indicator: `Menyelesaikan soal ${classroom.subject} nomor ${nextNum}`,
      stem: 'Tuliskan pertanyaan soal di sini...',
      options: ['A. Pilihan pertama', 'B. Pilihan kedua', 'C. Pilihan ketiga', 'D. Pilihan keempat'],
      correctAnswer: 'A',
      explanation: 'Tuliskan pembahasan singkat jawaban benar.',
      points: 20,
    };
    updateActiveExam({ questions: [...activeExam.questions, newQ] });
    flash(`Butir soal nomor ${nextNum} ditambahkan.`);
  };

  const updateQuestion = (qId: string, patch: Partial<QuestionItem>) => {
    if (!activeExam) return;
    updateActiveExam({
      questions: activeExam.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q)),
    });
  };

  const removeQuestion = (qId: string) => {
    if (!activeExam) return;
    const filtered = activeExam.questions
      .filter((q) => q.id !== qId)
      .map((q, idx) => ({ ...q, number: idx + 1 }));
    updateActiveExam({ questions: filtered });
  };

  const handleUploadQuestionImage = async (qId: string, file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 640, 0.8);
      updateQuestion(qId, {
        imageUrl: dataUrl,
        svgDiagram: '',
        imageCaption: file.name.replace(/\.[^.]+$/, ''),
      });
      flash('Gambar berhasil disisipkan ke butir soal.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    }
  };

  const handleGenerateAiQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam) return;
    setAiError('');
    setAiLoading(true);
    try {
      const generated = await generateQuestionsWithAi({
        subject: activeExam.subject,
        gradeLevel: activeExam.gradeLevel,
        examType: activeExam.examType,
        topic: aiTopic.trim() || activeExam.subject,
        tpCode: aiTpCode,
        count: aiCount,
        questionType: aiQType,
        includeDiagram: aiIncludeDiagram,
        difficulty: 'Sedang hingga HOTS (C2-C4)',
      });

      const baseOffset = activeExam.questions.length;
      const renumbered = generated.map((q, idx) => ({
        ...q,
        number: baseOffset + idx + 1,
      }));

      updateActiveExam({
        questions: [...activeExam.questions, ...renumbered],
      });
      flash(`${renumbered.length} soal AI (lengkap kisi-kisi & kunci) berhasil ditambahkan.`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membuat soal dengan AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleGenerateAiDiagram = async (qId: string) => {
    if (!activeExam || !diagramPrompt.trim()) return;
    setAiError('');
    setDiagramLoading(true);
    try {
      const svg = await generateSvgDiagramWithAi(diagramPrompt.trim(), activeExam.subject);
      updateQuestion(qId, {
        svgDiagram: svg,
        imageUrl: '',
        imageCaption: diagramPrompt.trim(),
      });
      setDiagramTargetQId(null);
      setDiagramPrompt('');
      flash('Diagram SVG buatan AI berhasil disisipkan ke soal.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membuat diagram SVG AI.');
    } finally {
      setDiagramLoading(false);
    }
  };

  const handleExportExamWord = () => {
    if (!activeExam) return;
    let bodyHtml = '';

    if (printTab === 'lembar') {
      bodyHtml = activeExam.questions
        .map((q) => {
          const mediaHtml = q.imageUrl
            ? `<div><img src="${q.imageUrl}" alt="${escapeHtml(q.imageCaption || 'Gambar soal')}" /></div>`
            : q.svgDiagram
              ? `<div>${q.svgDiagram}</div>`
              : '';
          const optionsHtml =
            q.type === 'pg'
              ? `<div style="margin-left:18px;">${q.options
                  .map((o) => `<div>${escapeHtml(o)}</div>`)
                  .join('')}</div>`
              : `<div style="margin:8px 0 18px 18px;border-bottom:1px dashed #666;height:42px;"></div>`;
          return `<div style="margin-bottom:14px;">
            <p><strong>${q.number}.</strong> ${escapeHtml(q.stem)}</p>
            ${mediaHtml}
            ${optionsHtml}
          </div>`;
        })
        .join('');
    } else if (printTab === 'kunci') {
      bodyHtml = `<table class="grid">
        <thead><tr><th>No</th><th>Kunci Jawaban</th><th>Poin</th><th>Pembahasan</th></tr></thead>
        <tbody>
          ${activeExam.questions
            .map(
              (q) =>
                `<tr><td>${q.number}</td><td><strong>${escapeHtml(q.correctAnswer)}</strong></td><td>${q.points}</td><td>${escapeHtml(q.explanation)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>`;
    } else {
      bodyHtml = `<table class="grid">
        <thead><tr><th>No</th><th>Kode TP</th><th>Indikator Pencapaian</th><th>Level</th><th>Bentuk</th><th>Kunci</th></tr></thead>
        <tbody>
          ${activeExam.questions
            .map(
              (q) =>
                `<tr><td>${q.number}</td><td>${escapeHtml(q.tpCode)}</td><td>${escapeHtml(q.indicator)}</td><td>${escapeHtml(q.cognitiveLevel)}</td><td>${q.type === 'pg' ? 'Pilihan Ganda' : 'Uraian'}</td><td>${escapeHtml(q.correctAnswer)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>`;
    }

    const tabLabel =
      printTab === 'lembar'
        ? 'LEMBAR SOAL SISWA'
        : printTab === 'kunci'
          ? 'KUNCI JAWABAN & PEMBAHASAN'
          : 'KISI-KISI PENULISAN SOAL';

    const docHtml = buildWordExportHtml(
      school,
      classroom,
      `${tabLabel} — ${activeExam.title}`,
      bodyHtml
    );
    triggerFileDownload(
      `${tabLabel.replace(/\s+/g, '_')}_${activeExam.cbtCode}.doc`,
      docHtml,
      'application/msword;charset=utf-8'
    );
    flash(`Berkas Word (${tabLabel}) berhasil diunduh.`);
  };

  return (
    <div className="space-y-5">
      {/* Top Header & Package Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isGuruMapel
              ? 'CBT Ringkas Guru Mapel — Khusus PR & Ulangan Harian'
              : 'Studio Pembuat Soal Bergambar → CBT & Cetak'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isGuruMapel
              ? 'Mode praktis khusus Guru Mata Pelajaran untuk membuat PR (Pekerjaan Rumah) atau Ulangan Harian ringan tanpa pengaturan ujian semester yang kompleks.'
              : 'Susun soal manual atau berbantuan AI, sisipkan gambar/diagram, lalu terbitkan ke CBT atau cetak lengkap kisi-kisi & kunci jawaban.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateExamPackage}
          className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{isGuruMapel ? 'Buat PR / Ulangan Baru' : 'Buat Paket Soal Baru'}</span>
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2 no-print"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {aiError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 no-print"
        >
          {aiError}
        </div>
      )}

      {/* Package Selector + Mode Tabs + Output Actions */}
      <div className="vista-panel rounded-xl p-4 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <label htmlFor="exam-select" className="text-xs font-semibold text-slate-700 shrink-0">
              Paket Aktif:
            </label>
            <select
              id="exam-select"
              value={activeExam?.id || ''}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="vista-input px-3 py-1.5 rounded-md text-sm font-medium w-full sm:w-auto max-w-full sm:max-w-xs"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.questions.length} soal)
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 max-w-full">
            <button
              type="button"
              onClick={() => setViewMode('editor')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                viewMode === 'editor' ? 'vista-btn-primary text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              Editor Soal ({activeExam?.questions.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('print')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                viewMode === 'print' ? 'vista-btn-primary text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              Cetak / Word &amp; Kisi-Kisi
            </button>
            <button
              type="button"
              onClick={() => setViewMode('results')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                viewMode === 'results' ? 'vista-btn-primary text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              Hasil CBT ({examAttempts.length})
            </button>
          </div>
        </div>

        {activeExam && (
          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3 space-y-1">
              <label htmlFor="ex-title" className="block text-xs font-semibold text-slate-700">
                Judul Paket Ujian
              </label>
              <input
                id="ex-title"
                type="text"
                value={activeExam.title}
                onChange={(e) => updateActiveExam({ title: e.target.value })}
                className="vista-input w-full px-3 py-1.5 rounded-md text-sm"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label htmlFor="ex-type" className="block text-xs font-semibold text-slate-700">
                {isGuruMapel ? 'Jenis (Khusus PR / Ulangan)' : 'Jenis Asesmen'}
              </label>
              <select
                id="ex-type"
                data-testid="cbt-exam-type-select"
                value={
                  isGuruMapel &&
                  activeExam.examType !== 'PR (Pekerjaan Rumah)' &&
                  activeExam.examType !== 'Ulangan Harian'
                    ? 'Ulangan Harian'
                    : activeExam.examType
                }
                onChange={(e) => updateActiveExam({ examType: e.target.value as ExamType })}
                className="vista-input w-full px-2.5 py-1.5 rounded-md text-sm"
              >
                {isGuruMapel ? (
                  <>
                    <option value="PR (Pekerjaan Rumah)">PR (Pekerjaan Rumah)</option>
                    <option value="Ulangan Harian">Ulangan Harian</option>
                  </>
                ) : (
                  <>
                    <option value="PR (Pekerjaan Rumah)">PR (Pekerjaan Rumah)</option>
                    <option value="Ulangan Harian">Ulangan Harian</option>
                    <option value="Soal Harian & Kuis">Soal Harian &amp; Kuis</option>
                    <option value="Asesmen Sumatif">Asesmen Sumatif</option>
                    <option value="STS">STS</option>
                    <option value="SAS">SAS</option>
                  </>
                )}
              </select>
            </div>

            <div className="md:col-span-2 space-y-1">
              <label htmlFor="ex-dur" className="block text-xs font-semibold text-slate-700">
                Durasi CBT (Menit)
              </label>
              <input
                id="ex-dur"
                type="number"
                min={5}
                max={180}
                value={activeExam.durationMinutes}
                onChange={(e) =>
                  updateActiveExam({ durationMinutes: Math.max(5, Number(e.target.value) || 30) })
                }
                className="vista-input w-full px-3 py-1.5 rounded-md text-sm font-mono"
              />
            </div>

            <div className="md:col-span-5 flex flex-wrap xl:flex-nowrap items-center justify-start md:justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextPub = !activeExam.isPublishedCbt;
                  updateActiveExam({ isPublishedCbt: nextPub });
                  flash(
                    nextPub
                      ? `Ujian CBT diterbitkan dengan kode ${activeExam.cbtCode}.`
                      : 'Ujian CBT dinonaktifkan sementara.'
                  );
                }}
                className={`px-3 py-2 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  activeExam.isPublishedCbt ? 'vista-btn-emerald' : 'vista-btn-secondary'
                }`}
              >
                {activeExam.isPublishedCbt ? `CBT Aktif: ${activeExam.cbtCode}` : 'Terbitkan ke CBT'}
              </button>

              <button
                type="button"
                disabled={activeExam.questions.length === 0}
                onClick={() => onLaunchCbtPreview(activeExam)}
                className="vista-btn-primary px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <MonitorPlay className="w-3.5 h-3.5" />
                <span>Uji Coba Mode CBT</span>
              </button>

              <button
                type="button"
                aria-label="Salin kode CBT"
                onClick={() => {
                  navigator.clipboard?.writeText(activeExam.cbtCode);
                  flash(`Kode CBT ${activeExam.cbtCode} disalin.`);
                }}
                className="vista-btn-secondary p-2 rounded-md cursor-pointer shrink-0"
                title="Salin kode CBT"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* VIEW MODE 1: EDITOR SOAL BERGAMBAR + AI GENERATOR */}
      {activeExam && viewMode === 'editor' && (
        <div className="space-y-5">
          {/* AI Question Generator Panel */}
          <form onSubmit={handleGenerateAiQuestions} className="vista-panel rounded-xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-sky-700" />
                  <span>Generator Soal Otomatis AI (Lengkap Kisi-Kisi, Kunci & Diagram SVG)</span>
                </h2>
                <p className="text-xs text-slate-600">
                  Isi topik materi, pilih jumlah butir, lalu AI akan menyusun soal siap CBT dan cetak.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4 space-y-1">
                <label htmlFor="ai-q-topic" className="block text-xs font-semibold text-slate-700">
                  Topik / Materi Soal
                </label>
                <input
                  id="ai-q-topic"
                  type="text"
                  required
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="Contoh: Teorema Pythagoras & Pecahan"
                  className="vista-input w-full px-3 py-2 rounded-md text-sm"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="ai-q-tp" className="block text-xs font-semibold text-slate-700">
                  Kode TP
                </label>
                <select
                  id="ai-q-tp"
                  value={aiTpCode}
                  onChange={(e) => setAiTpCode(e.target.value)}
                  className="vista-input w-full px-2.5 py-2 rounded-md text-sm font-mono"
                >
                  {classroom.tpList.map((tp) => (
                    <option key={tp.id} value={tp.code}>
                      TP {tp.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="ai-q-type" className="block text-xs font-semibold text-slate-700">
                  Bentuk Soal
                </label>
                <select
                  id="ai-q-type"
                  value={aiQType}
                  onChange={(e) => setAiQType(e.target.value as 'pg' | 'esai')}
                  className="vista-input w-full px-2.5 py-2 rounded-md text-sm"
                >
                  <option value="pg">Pilihan Ganda</option>
                  <option value="esai">Uraian / Esai</option>
                </select>
              </div>

              <div className="sm:col-span-1 space-y-1">
                <label htmlFor="ai-q-count" className="block text-xs font-semibold text-slate-700">
                  Jumlah
                </label>
                <input
                  id="ai-q-count"
                  type="number"
                  min={1}
                  max={10}
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value) || 3)}
                  className="vista-input w-full px-2.5 py-2 rounded-md text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="w-full vista-btn-primary py-2 px-3.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiLoading ? 'AI Menyusun Soal...' : 'Buat Soal dengan AI'}</span>
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={aiIncludeDiagram}
                onChange={(e) => setAiIncludeDiagram(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Minta AI menyertakan diagram ilustrasi SVG pada soal yang relevan</span>
            </label>
          </form>

          {/* Question List Header */}
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              Daftar Butir Soal ({activeExam.questions.length} Butir)
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddManualQuestion}
                className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Soal Manual</span>
              </button>
              {exams.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteExam(activeExam.id);
                    const next = exams.find((e) => e.id !== activeExam.id);
                    if (next) setSelectedExamId(next.id);
                  }}
                  className="vista-btn-danger px-3 py-2 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Hapus Paket
                </button>
              )}
            </div>
          </div>

          {/* Individual Question Cards */}
          {activeExam.questions.length === 0 ? (
            <div className="vista-panel rounded-xl p-10 text-center space-y-3">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-display font-semibold text-sm text-slate-800">
                Belum ada butir soal pada paket ini
              </p>
              <p className="text-xs text-slate-500">
                Gunakan tombol "Buat Soal dengan AI" di atas atau klik "Tambah Soal Manual" untuk mulai menyusun.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeExam.questions.map((q) => (
                <article key={q.id} className="vista-panel rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-display font-bold text-sm text-slate-900">
                        Soal #{q.number}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <select
                        aria-label={`Tipe soal ${q.number}`}
                        value={q.type}
                        onChange={(e) =>
                          updateQuestion(q.id, { type: e.target.value as 'pg' | 'esai' })
                        }
                        className="vista-input px-2 py-1 rounded text-xs"
                      >
                        <option value="pg">Pilihan Ganda</option>
                        <option value="esai">Uraian</option>
                      </select>
                      <select
                        aria-label={`Level kognitif soal ${q.number}`}
                        value={q.cognitiveLevel}
                        onChange={(e) =>
                          updateQuestion(q.id, {
                            cognitiveLevel: e.target.value as QuestionItem['cognitiveLevel'],
                          })
                        }
                        className="vista-input px-2 py-1 rounded text-xs font-mono"
                      >
                        {['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        aria-label={`Kode TP soal ${q.number}`}
                        value={q.tpCode}
                        onChange={(e) => updateQuestion(q.id, { tpCode: e.target.value })}
                        className="vista-input w-16 px-2 py-1 rounded text-xs font-mono"
                        placeholder="TP"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Hapus soal nomor ${q.number}`}
                      onClick={() => removeQuestion(q.id)}
                      className="text-xs text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>

                  {/* Image / Diagram Insertion Toolbar */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-sky-700" />
                        <span>Media Gambar / Diagram Soal</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="vista-btn-secondary px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Unggah Gambar</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => handleUploadQuestionImage(q.id, e.target.files?.[0])}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDiagramTargetQId(diagramTargetQId === q.id ? null : q.id)
                          }
                          className="vista-btn-primary px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Diagram SVG AI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.id, {
                              imageUrl: SAMPLE_GEOMETRY_IMAGE,
                              svgDiagram: '',
                              imageCaption: 'Segitiga Siku-siku ABC (6 cm, 8 cm, x)',
                            })
                          }
                          className="vista-btn-secondary px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          Segitiga
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.id, {
                              imageUrl: SAMPLE_BIOLOGY_IMAGE,
                              svgDiagram: '',
                              imageCaption: 'Penampang Struktur Sel Tumbuhan',
                            })
                          }
                          className="vista-btn-secondary px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          Sel Tumbuhan
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.id, {
                              svgDiagram: PRESET_SVG_CARTESIAN,
                              imageUrl: '',
                              imageCaption: 'Grafik Fungsi Linear y = 2x + 1',
                            })
                          }
                          className="vista-btn-secondary px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          Grafik
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.id, {
                              svgDiagram: PRESET_SVG_CIRCUIT,
                              imageUrl: '',
                              imageCaption: 'Rangkaian Listrik Seri',
                            })
                          }
                          className="vista-btn-secondary px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          Listrik
                        </button>
                        {(q.imageUrl || q.svgDiagram) && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, {
                                imageUrl: '',
                                svgDiagram: '',
                                imageCaption: '',
                              })
                            }
                            className="px-2 py-1.5 rounded text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            Hapus Gambar
                          </button>
                        )}
                      </div>
                    </div>

                    {diagramTargetQId === q.id && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={diagramPrompt}
                          onChange={(e) => setDiagramPrompt(e.target.value)}
                          placeholder="Deskripsikan diagram, misal: Bangun balok panjang 10 cm lebar 6 cm tinggi 4 cm..."
                          className="vista-input flex-1 px-3 py-1.5 rounded text-xs"
                        />
                        <button
                          type="button"
                          disabled={diagramLoading || !diagramPrompt.trim()}
                          onClick={() => handleGenerateAiDiagram(q.id)}
                          className="vista-btn-primary px-3.5 py-1.5 rounded text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {diagramLoading ? 'Membuat...' : 'Generate SVG'}
                        </button>
                      </div>
                    )}

                    {(q.imageUrl || q.svgDiagram) && (
                      <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                        {q.imageUrl ? (
                          <img
                            src={q.imageUrl}
                            alt={q.imageCaption || `Gambar soal ${q.number}`}
                            referrerPolicy="no-referrer"
                            className="max-h-44 w-auto object-contain rounded border border-slate-200 bg-white p-1"
                          />
                        ) : (
                          <div
                            className="w-full max-w-xs bg-white border border-slate-200 rounded p-2"
                            dangerouslySetInnerHTML={{ __html: q.svgDiagram || '' }}
                          />
                        )}
                        <div className="flex-1 w-full space-y-1.5">
                          <label
                            htmlFor={`cap-${q.id}`}
                            className="block text-xs font-semibold text-slate-600"
                          >
                            Keterangan Gambar (Caption)
                          </label>
                          <input
                            id={`cap-${q.id}`}
                            type="text"
                            value={q.imageCaption || ''}
                            onChange={(e) =>
                              updateQuestion(q.id, { imageCaption: e.target.value })
                            }
                            placeholder="Contoh: Gambar 1. Segitiga siku-siku ABC"
                            className="vista-input w-full px-3 py-1.5 rounded text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Stem & Options */}
                  <div className="space-y-2">
                    <label htmlFor={`stem-${q.id}`} className="block text-xs font-semibold text-slate-700">
                      Pertanyaan Soal
                    </label>
                    <textarea
                      id={`stem-${q.id}`}
                      rows={2}
                      value={q.stem}
                      onChange={(e) => updateQuestion(q.id, { stem: e.target.value })}
                      className="vista-input w-full p-2.5 rounded-md text-sm"
                    />
                  </div>

                  {q.type === 'pg' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {['A', 'B', 'C', 'D'].map((letter, idx) => (
                        <div key={letter} className="flex items-center gap-2">
                          <span className="w-6 text-center font-mono text-xs font-bold text-slate-700">
                            {letter}
                          </span>
                          <input
                            type="text"
                            aria-label={`Opsi ${letter} soal ${q.number}`}
                            value={q.options[idx] || `${letter}. `}
                            onChange={(e) => {
                              const nextOpts = [...q.options];
                              nextOpts[idx] = e.target.value;
                              updateQuestion(q.id, { options: nextOpts });
                            }}
                            className="vista-input flex-1 px-2.5 py-1.5 rounded text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                    <div className="sm:col-span-2 space-y-1">
                      <label htmlFor={`key-${q.id}`} className="block text-xs font-semibold text-slate-700">
                        Kunci Jawaban
                      </label>
                      {q.type === 'pg' ? (
                        <select
                          id={`key-${q.id}`}
                          value={q.correctAnswer}
                          onChange={(e) => updateQuestion(q.id, { correctAnswer: e.target.value })}
                          className="vista-input w-full px-2.5 py-1.5 rounded text-xs font-mono font-bold"
                        >
                          {['A', 'B', 'C', 'D'].map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={`key-${q.id}`}
                          type="text"
                          value={q.correctAnswer}
                          onChange={(e) => updateQuestion(q.id, { correctAnswer: e.target.value })}
                          className="vista-input w-full px-2.5 py-1.5 rounded text-xs"
                        />
                      )}
                    </div>
                    <div className="sm:col-span-5 space-y-1">
                      <label htmlFor={`ind-${q.id}`} className="block text-xs font-semibold text-slate-700">
                        Indikator Kisi-Kisi
                      </label>
                      <input
                        id={`ind-${q.id}`}
                        type="text"
                        value={q.indicator}
                        onChange={(e) => updateQuestion(q.id, { indicator: e.target.value })}
                        className="vista-input w-full px-2.5 py-1.5 rounded text-xs"
                      />
                    </div>
                    <div className="sm:col-span-5 space-y-1">
                      <label htmlFor={`exp-${q.id}`} className="block text-xs font-semibold text-slate-700">
                        Pembahasan Singkat
                      </label>
                      <input
                        id={`exp-${q.id}`}
                        type="text"
                        value={q.explanation}
                        onChange={(e) => updateQuestion(q.id, { explanation: e.target.value })}
                        className="vista-input w-full px-2.5 py-1.5 rounded text-xs"
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 2: PRINT & WORD PREVIEW (LEMBAR SISWA, KUNCI JAWABAN, KISI-KISI) */}
      {activeExam && viewMode === 'print' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 max-w-full">
              {(
                [
                  { id: 'lembar', label: 'Lembar Soal Siswa' },
                  { id: 'kunci', label: 'Kunci & Pembahasan' },
                  { id: 'kisi', label: 'Tabel Kisi-Kisi' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPrintTab(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    printTab === t.id ? 'vista-btn-primary text-white' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / Simpan PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportExamWord}
                className="vista-btn-secondary px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Word (.doc)</span>
              </button>
            </div>
          </div>

          {/* Printable A4 Sheet with Official School Kop Surat */}
          <div className="print-only-sheet bg-white border border-slate-300 rounded-xl p-6 sm:p-10 max-w-4xl mx-auto shadow-xs space-y-6">
            {/* Official School Header with Logo */}
            <KopSuratBlock school={school} />

            <div className="text-center space-y-1">
              <h3 className="font-display font-bold text-base text-slate-900 uppercase">
                {printTab === 'lembar'
                  ? activeExam.title
                  : printTab === 'kunci'
                    ? `Kunci Jawaban & Pembahasan — ${activeExam.title}`
                    : `Kisi-Kisi Soal — ${activeExam.title}`}
              </h3>
              <p className="text-xs text-slate-600">
                Mata Pelajaran: {activeExam.subject} · Kelas: {activeExam.gradeLevel} · Waktu:{' '}
                {activeExam.durationMinutes} Menit · TA {classroom.academicYear}
              </p>
            </div>

            {printTab === 'lembar' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 text-xs border border-slate-300 rounded p-3">
                  <div>Nama Siswa : ___________________________</div>
                  <div>Kelas / Absen : ___________________________</div>
                </div>
                <ol className="space-y-5">
                  {activeExam.questions.map((q) => (
                    <li key={q.id} className="space-y-2 text-sm text-slate-900 break-inside-avoid">
                      <p className="leading-relaxed">
                        <strong className="mr-1.5">{q.number}.</strong>
                        {q.stem}
                      </p>
                      {(q.imageUrl || q.svgDiagram) && (
                        <div className="pl-5 py-1">
                          {q.imageUrl ? (
                            <img
                              src={q.imageUrl}
                              alt={q.imageCaption || `Gambar soal ${q.number}`}
                              referrerPolicy="no-referrer"
                              className="max-h-52 w-auto object-contain border border-slate-200 rounded"
                            />
                          ) : (
                            <div
                              className="max-w-sm border border-slate-200 rounded p-2"
                              dangerouslySetInnerHTML={{ __html: q.svgDiagram || '' }}
                            />
                          )}
                          {q.imageCaption && (
                            <p className="text-xs text-slate-500 mt-1">{q.imageCaption}</p>
                          )}
                        </div>
                      )}
                      {q.type === 'pg' ? (
                        <div className="pl-5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-sm">
                          {q.options.map((o, idx) => (
                            <div key={idx}>{o}</div>
                          ))}
                        </div>
                      ) : (
                        <div className="pl-5 pt-4 space-y-3">
                          <div className="border-b border-dashed border-slate-400" />
                          <div className="border-b border-dashed border-slate-400" />
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {printTab === 'kunci' && (
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-2 text-center w-12">No</th>
                    <th className="border border-slate-300 p-2 text-center w-20">Kunci</th>
                    <th className="border border-slate-300 p-2 text-center w-16">Poin</th>
                    <th className="border border-slate-300 p-2 text-left">Pembahasan</th>
                  </tr>
                </thead>
                <tbody>
                  {activeExam.questions.map((q) => (
                    <tr key={q.id}>
                      <td className="border border-slate-300 p-2 text-center font-mono">{q.number}</td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                        {q.correctAnswer}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono">{q.points}</td>
                      <td className="border border-slate-300 p-2">{q.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {printTab === 'kisi' && (
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-2 text-center w-10">No</th>
                    <th className="border border-slate-300 p-2 text-center w-16">TP</th>
                    <th className="border border-slate-300 p-2 text-left">Indikator Soal</th>
                    <th className="border border-slate-300 p-2 text-center w-16">Level</th>
                    <th className="border border-slate-300 p-2 text-center w-24">Bentuk</th>
                    <th className="border border-slate-300 p-2 text-center w-16">Kunci</th>
                  </tr>
                </thead>
                <tbody>
                  {activeExam.questions.map((q) => (
                    <tr key={q.id}>
                      <td className="border border-slate-300 p-2 text-center font-mono">{q.number}</td>
                      <td className="border border-slate-300 p-2 text-center font-mono">{q.tpCode}</td>
                      <td className="border border-slate-300 p-2">{q.indicator}</td>
                      <td className="border border-slate-300 p-2 text-center font-mono">
                        {q.cognitiveLevel}
                      </td>
                      <td className="border border-slate-300 p-2 text-center">
                        {q.type === 'pg' ? 'Pilihan Ganda' : 'Uraian'}
                      </td>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                        {q.correctAnswer}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Official Signature Block: Kepala Sekolah + NIP & Guru Mata Pelajaran */}
            <PrincipalSignatureBlock
              school={school}
              teacherName={user.displayName}
              teacherNip={user.nipOrNisn}
            />
          </div>
        </div>
      )}

      {/* VIEW MODE 3: REKAP HASIL CBT */}
      {activeExam && viewMode === 'results' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Rekap Hasil Ujian CBT — {activeExam.title}
              </h2>
              <p className="text-xs text-slate-600">
                Kode Ujian: <span className="font-mono font-bold text-sky-800">{activeExam.cbtCode}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLaunchCbtPreview(activeExam)}
              className="vista-btn-primary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span>Simulasi Ujian CBT</span>
            </button>
          </div>

          {examAttempts.length === 0 ? (
            <div className="vista-panel rounded-xl p-8 text-center text-sm text-slate-600">
              Belum ada peserta yang mengumpulkan ujian ini. Bagikan kode{' '}
              <strong className="font-mono text-sky-800">{activeExam.cbtCode}</strong> ke siswa atau klik "Simulasi Ujian CBT".
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="text-left py-2.5 px-4 font-semibold">Nama Siswa</th>
                    <th className="text-left py-2.5 px-4 font-semibold">Kelas</th>
                    <th className="text-center py-2.5 px-4 font-semibold">Benar</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Nilai</th>
                    <th className="text-right py-2.5 px-4 font-semibold">Waktu Kumpul</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examAttempts.map((att) => (
                    <tr key={att.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{att.studentName}</td>
                      <td className="py-2.5 px-4 text-slate-600">{att.studentClass}</td>
                      <td className="py-2.5 px-4 text-center font-mono tabular-nums">
                        {att.correctCount}/{att.totalQuestions}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-sky-800 tabular-nums">
                        {att.score}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500">
                        {att.submittedAt}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
