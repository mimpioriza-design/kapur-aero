import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Image as ImageIcon,
  Send,
  X,
} from 'lucide-react';
import type { CbtAttempt, ExamPackage } from '../types';
import { gradeCbtSubmission, type GradeSummary } from '../utils/academicLogic';

interface CbtRunnerModalProps {
  exam: ExamPackage;
  studentUid: string;
  studentName: string;
  studentClass: string;
  onClose: () => void;
  onComplete: (attempt: CbtAttempt) => void;
}

export const CbtRunnerModal: React.FC<CbtRunnerModalProps> = ({
  exam,
  studentUid,
  studentName,
  studentClass,
  onClose,
  onComplete,
}) => {
  const orderedQuestions = useMemo(() => {
    const copy = [...exam.questions];
    if (exam.shuffleQuestions) {
      return copy.sort((a, b) => a.id.localeCompare(b.id));
    }
    return copy;
  }, [exam.questions, exam.shuffleQuestions]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(Math.max(exam.durationMinutes, 5) * 60);
  const [result, setResult] = useState<GradeSummary | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const currentQuestion = orderedQuestions[currentIndex];

  const handleSubmitExam = () => {
    if (result) return;
    const summary = gradeCbtSubmission(orderedQuestions, answers);
    setResult(summary);
    setConfirmSubmit(false);
    const attempt: CbtAttempt = {
      id: `att-${Date.now()}`,
      studentUid,
      studentName,
      studentClass,
      examId: exam.id,
      examTitle: exam.title,
      examOwnerId: exam.ownerId,
      schoolId: exam.schoolId,
      cbtCode: exam.cbtCode,
      answers,
      score: summary.score,
      correctCount: summary.correctCount,
      totalQuestions: summary.totalQuestions,
      submittedAt: new Date().toLocaleString('id-ID', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
      status: 'submitted',
    };
    onComplete(attempt);
  };

  useEffect(() => {
    if (result) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [result]);

  useEffect(() => {
    if (secondsLeft === 0 && !result) {
      handleSubmitExam();
    }
  }, [secondsLeft, result]);

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const answeredCount = orderedQuestions.filter((q) => (answers[q.id] || '').trim().length > 0).length;

  return (
    <div
      className="fixed inset-0 z-50 vista-desktop flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Ujian CBT ${exam.title}`}
    >
      <div className="vista-window w-full max-w-6xl min-h-[84vh] rounded-[26px] overflow-hidden flex flex-col">
        {/* CBT Window Titlebar */}
        <div className="vista-titlebar bg-white/85 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-sm sm:text-base text-[#18201b]">
              Ujian CBT · {exam.title}
            </h2>
            <p className="text-xs text-[#5d6b62]">
              {studentName} ({studentClass}) · {exam.schoolName} · Kode:{' '}
              <span className="font-mono font-bold text-[#3f6212]">{exam.cbtCode}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {!result && (
              <div
                className={`px-3 py-1.5 rounded-xl border font-mono text-sm font-semibold tabular-nums flex items-center gap-1.5 ${
                  secondsLeft < 180
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : 'bg-[#f4f7f4] border-[#dce5de] text-[#18201b]'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{formatTimer(secondsLeft)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup jendela CBT"
              className="vista-btn-danger px-3 py-1.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Tutup</span>
            </button>
          </div>
        </div>

        {/* Main Content */}
        {!result ? (
          <div className="flex-1 bg-white grid grid-cols-1 lg:grid-cols-12 min-h-0">
            {/* Left Question Stage */}
            <div className="lg:col-span-8 p-5 sm:p-7 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#e4ebe5]">
              {currentQuestion ? (
                <div className="space-y-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-200 pb-3">
                    <span className="font-display font-bold text-sm text-slate-900">
                      Soal Nomor {currentIndex + 1} dari {orderedQuestions.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>TP {currentQuestion.tpCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>Level {currentQuestion.cognitiveLevel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{currentQuestion.points} poin</span>
                    </div>
                  </div>

                  {/* Question Image or SVG Diagram */}
                  {(currentQuestion.imageUrl || currentQuestion.svgDiagram) && (
                    <figure className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col items-center gap-2">
                      {currentQuestion.imageUrl ? (
                        <img
                          src={currentQuestion.imageUrl}
                          alt={currentQuestion.imageCaption || `Gambar soal ${currentIndex + 1}`}
                          referrerPolicy="no-referrer"
                          className="max-h-64 w-auto object-contain rounded border border-slate-200 bg-white"
                        />
                      ) : currentQuestion.svgDiagram ? (
                        <div
                          className="w-full max-w-md bg-white border border-slate-200 rounded p-2 overflow-hidden"
                          dangerouslySetInnerHTML={{ __html: currentQuestion.svgDiagram }}
                        />
                      ) : (
                        <div className="h-32 w-full flex items-center justify-center text-slate-400">
                          <ImageIcon className="w-8 h-8" />
                        </div>
                      )}
                      {currentQuestion.imageCaption && (
                        <figcaption className="text-xs text-slate-600">
                          {currentQuestion.imageCaption}
                        </figcaption>
                      )}
                    </figure>
                  )}

                  {/* Question Text */}
                  <p className="text-base text-slate-900 leading-relaxed font-medium">
                    {currentQuestion.stem}
                  </p>

                  {/* Answer Controls */}
                  {currentQuestion.type === 'pg' ? (
                    <div className="space-y-2.5">
                      {currentQuestion.options.map((opt, idx) => {
                        const letter = ['A', 'B', 'C', 'D'][idx] || String(idx + 1);
                        const selected = answers[currentQuestion.id] === letter;
                        return (
                          <button
                            key={letter}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [currentQuestion.id]: letter }))
                            }
                            className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-all flex items-center gap-3 cursor-pointer ${
                              selected
                                ? 'bg-sky-50 border-sky-600 text-slate-950 font-semibold ring-2 ring-sky-200'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-sky-300 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                                selected
                                  ? 'vista-btn-primary text-white'
                                  : 'bg-slate-100 text-slate-700 border border-slate-300'
                              }`}
                            >
                              {letter}
                            </span>
                            <span>{opt.replace(/^[A-D]\.\s*/i, '')}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label htmlFor="cbt-essay" className="block text-xs font-semibold text-slate-700">
                        Jawaban Uraian Anda
                      </label>
                      <textarea
                        id="cbt-essay"
                        rows={4}
                        value={answers[currentQuestion.id] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [currentQuestion.id]: e.target.value,
                          }))
                        }
                        placeholder="Tuliskan jawaban lengkap Anda di sini..."
                        className="vista-input w-full p-3 rounded-lg text-sm"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-600">Belum ada butir soal pada paket ini.</p>
              )}

              {/* Bottom Navigation Controls */}
              <div className="pt-6 mt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="vista-btn-secondary px-4 py-2 rounded-md text-sm font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>

                {currentQuestion && (
                  <button
                    type="button"
                    onClick={() =>
                      setFlagged((prev) => ({
                        ...prev,
                        [currentQuestion.id]: !prev[currentQuestion.id],
                      }))
                    }
                    className={`px-3.5 py-2 rounded-md text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                      flagged[currentQuestion.id]
                        ? 'bg-amber-100 border-amber-400 text-amber-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{flagged[currentQuestion.id] ? 'Ditandai Ragu-ragu' : 'Ragu-ragu'}</span>
                  </button>
                )}

                {currentIndex < orderedQuestions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIndex((i) => Math.min(orderedQuestions.length - 1, i + 1))
                    }
                    className="vista-btn-primary px-4 py-2 rounded-md text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmit(true)}
                    className="vista-btn-emerald px-5 py-2 rounded-md text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Kumpulkan Ujian</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Question Map Panel */}
            <aside className="lg:col-span-4 p-5 bg-slate-50/90 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">
                    Navigasi Nomor Soal
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    Terjawab {answeredCount} dari {orderedQuestions.length} soal
                  </p>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {orderedQuestions.map((q, idx) => {
                    const isCurrent = idx === currentIndex;
                    const isAnswered = (answers[q.id] || '').trim().length > 0;
                    const isFlagged = Boolean(flagged[q.id]);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        className={`h-10 rounded-md text-xs font-mono font-bold border transition-all cursor-pointer ${
                          isCurrent
                            ? 'vista-btn-primary text-white ring-2 ring-sky-300'
                            : isFlagged
                              ? 'bg-amber-100 border-amber-400 text-amber-900'
                              : isAnswered
                                ? 'bg-emerald-600 border-emerald-700 text-white'
                                : 'bg-white border-slate-300 text-slate-700 hover:border-sky-400'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="text-xs text-slate-600 space-y-1.5 pt-3 border-t border-slate-200">
                  <p>Hijau: Sudah dijawab</p>
                  <p>Kuning: Ditandai ragu-ragu</p>
                  <p>Putih: Belum dijawab</p>
                </div>
              </div>

              {confirmSubmit ? (
                <div className="vista-panel rounded-lg p-4 space-y-3 border-amber-300">
                  <p className="text-xs font-semibold text-slate-900">
                    Konfirmasi Pengumpulan Ujian
                  </p>
                  <p className="text-xs text-slate-600">
                    Anda telah menjawab {answeredCount} dari {orderedQuestions.length} soal. Nilai akan langsung dihitung setelah dikumpulkan.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSubmitExam}
                      className="flex-1 vista-btn-emerald py-2 px-3 rounded-md text-xs font-semibold cursor-pointer"
                    >
                      Ya, Kumpulkan
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(false)}
                      className="vista-btn-secondary py-2 px-3 rounded-md text-xs font-semibold cursor-pointer"
                    >
                      Cek Lagi
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmSubmit(true)}
                  className="w-full vista-btn-emerald py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Selesai & Hitung Nilai</span>
                </button>
              )}
            </aside>
          </div>
        ) : (
          /* Graded Result Screen */
          <div className="flex-1 bg-white/95 p-6 sm:p-8 overflow-y-auto space-y-6">
            <div className="vista-panel rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Ujian CBT Berhasil Dikumpulkan</span>
                </div>
                <h3 className="font-display text-2xl font-bold text-slate-900">
                  {studentName} · {studentClass}
                </h3>
                <p className="text-xs text-slate-600">
                  {exam.title} · Benar {result.correctCount} dari {result.totalQuestions} soal
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-500">Nilai Akhir CBT</p>
                <p className="font-mono text-4xl font-bold text-sky-700 tabular-nums">
                  {result.score}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-display font-bold text-sm text-slate-900">
                Umpan Balik & Pembahasan Soal
              </h4>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                {orderedQuestions.map((q, idx) => {
                  const detail = result.details[idx];
                  return (
                    <div key={q.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          Nomor {idx + 1} · {detail?.isCorrect ? 'Benar' : 'Belum Tepat'}
                        </span>
                        <span className="font-mono text-slate-600">
                          Jawaban Anda: {detail?.studentAnswer} · Kunci: {detail?.correctAnswer}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800">{q.stem}</p>
                      {q.explanation && (
                        <p className="text-xs text-slate-600">Pembahasan: {q.explanation}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="vista-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
              >
                Kembali ke Dashboard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
