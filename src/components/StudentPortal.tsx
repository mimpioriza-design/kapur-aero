import React, { useState } from 'react';
import { Award, Clock, KeyRound, MonitorPlay } from 'lucide-react';
import type { CbtAttempt, ExamPackage, School, UserProfile } from '../types';
import { UserHeroBanner } from './UserHeroBanner';

export type StudentTabId = 'exams' | 'history';

interface StudentPortalProps {
  activeTab: StudentTabId;
  user: UserProfile;
  school: School;
  exams: ExamPackage[];
  attempts: CbtAttempt[];
  onStartExam: (exam: ExamPackage) => void;
  onSelectTab?: (tab: StudentTabId) => void;
  onUpdateAvatar?: (dataUrl: string) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  activeTab,
  user,
  school,
  exams,
  attempts,
  onStartExam,
  onSelectTab,
  onUpdateAvatar,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');

  const publishedExams = exams.filter((e) => e.isPublishedCbt);
  const myAttempts = attempts.filter(
    (a) => a.studentUid === user.uid || a.studentName.toLowerCase() === user.displayName.toLowerCase()
  );
  const avgScore =
    myAttempts.length > 0
      ? Math.round(myAttempts.reduce((acc, a) => acc + a.score, 0) / myAttempts.length)
      : 0;

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    const target = publishedExams.find(
      (ex) => ex.cbtCode.toUpperCase() === codeInput.trim().toUpperCase()
    );
    if (!target) {
      setCodeError('Kode ujian CBT tidak ditemukan atau belum diaktifkan oleh guru.');
      return;
    }
    onStartExam(target);
  };

  return (
    <div className="space-y-6">
      {activeTab === 'exams' && (
        <div className="space-y-6">
          {/* Reference-Matched Bento Top Row: Portrait Hero (8 cols) + Quick CBT Code & Latest Score (4 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <div className="xl:col-span-8">
              <UserHeroBanner
                user={user}
                school={school}
                kicker={`Portal Siswa CBT · ${user.subject || 'Kelas VII A'}`}
                headline="Siap Raih Nilai Terbaik Hari Ini"
                ctaLabel={publishedExams[0] ? 'Mulai Ujian Aktif' : 'Lihat Riwayat Nilai'}
                onCtaClick={() => {
                  if (publishedExams[0]) {
                    onStartExam(publishedExams[0]);
                  } else {
                    onSelectTab?.('history');
                  }
                }}
                metrics={[
                  { value: String(publishedExams.length), label: 'Ujian Aktif', accentColor: '#60a5fa' },
                  { value: String(myAttempts.length), label: 'Selesai', accentColor: '#f472b6' },
                  { value: avgScore ? String(avgScore) : '—', label: 'Rata Skor', accentColor: '#bef264' },
                  { value: user.subject || 'VII A', label: 'Rombel', accentColor: '#fb923c' },
                ]}
                onQuickArrowClick={() => onSelectTab?.('history')}
                quickArrowLabel="Buka riwayat nilai ujian"
                onUpdateAvatar={onUpdateAvatar}
              />
            </div>

            <div className="xl:col-span-4 flex flex-col gap-5">
              <form
                onSubmit={handleJoinByCode}
                className="vista-panel rounded-[22px] p-5 flex-1 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#6f7d74]">Akses Cepat Ujian</p>
                  <h3 className="font-display font-bold text-base text-[#18201b]">
                    Masuk Pakai Kode CBT
                  </h3>
                </div>
                <div className="space-y-2.5">
                  <input
                    id="stu-cbt-code"
                    type="text"
                    required
                    aria-label="Masuk Menggunakan Kode Ujian CBT"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="Contoh: MAT-VII202"
                    className="vista-input w-full px-3.5 py-2.5 rounded-xl text-sm font-mono uppercase tracking-wider"
                  />
                  <button
                    type="submit"
                    className="w-full vista-btn-primary py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-4 h-4 text-[#a3e635]" />
                    <span>Buka Ujian</span>
                  </button>
                </div>
              </form>

              <div className="vista-panel rounded-[22px] p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#6f7d74]">Nilai Rata-rata Saya</p>
                  <p className="font-display text-3xl font-extrabold text-[#3f6212] tabular-nums mt-1">
                    {avgScore || '—'}
                  </p>
                  <p className="text-[11px] text-[#6f7d74] mt-0.5">
                    {myAttempts.length} ujian telah dinilai otomatis
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab?.('history')}
                  className="vista-btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Riwayat
                </button>
              </div>
            </div>
          </div>

          {codeError && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {codeError}
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-display font-bold text-base text-[#18201b]">
              Daftar Ujian CBT Tersedia ({publishedExams.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {publishedExams.map((ex) => (
                <article key={ex.id} className="vista-panel rounded-[22px] p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[#6f7d74]">
                      <span>{ex.examType}</span>
                      <span className="font-mono font-bold text-[#3f6212]">{ex.cbtCode}</span>
                    </div>
                    <h3 className="font-display font-bold text-base text-[#18201b]">
                      {ex.title}
                    </h3>
                    <p className="text-xs text-[#5e6c63]">
                      {ex.subject} · Kelas {ex.gradeLevel} · Guru: {ex.ownerName}
                    </p>
                    <div className="flex items-center gap-3 text-xs text-[#6f7d74] pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {ex.durationMinutes} menit
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{ex.questions.length} butir soal</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartExam(ex)}
                    className="w-full vista-btn-lime py-2.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MonitorPlay className="w-4 h-4" />
                    <span>Mulai Kerjakan Ujian</span>
                  </button>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-5">
          <div className="border-b border-[#e4ebe5] pb-4">
            <h1 className="font-display text-2xl font-bold text-[#18201b]">
              Riwayat Nilai Ujian CBT
            </h1>
            <p className="text-sm text-[#5e6c63] mt-1">
              Rekap nilai ujian yang telah diselesaikan oleh {user.displayName}.
            </p>
          </div>

          {myAttempts.length === 0 ? (
            <div className="vista-panel rounded-[22px] p-8 text-center text-sm text-[#5e6c63]">
              Belum ada ujian CBT yang diselesaikan. Pilih ujian pada tab Daftar Ujian CBT untuk memulai.
            </div>
          ) : (
            <div className="space-y-3">
              {myAttempts.map((att) => (
                <div
                  key={att.id}
                  className="vista-panel rounded-[20px] p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#eef6e6] text-[#3f6212] flex items-center justify-center shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm text-[#18201b] truncate">
                        {att.examTitle}
                      </p>
                      <p className="text-xs text-[#6f7d74] font-mono">
                        {att.submittedAt} · {att.correctCount}/{att.totalQuestions} benar · {att.studentClass}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-display text-2xl font-extrabold text-[#3f6212] tabular-nums">
                      {att.score}
                    </p>
                    <p className="text-[11px] text-[#6f7d74]">Nilai Akhir</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
