import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Calendar,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  ScanLine,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceStatus,
  AttitudePredicate,
  Classroom,
  School,
  StudentRecord,
  UserProfile,
} from '../types';
import {
  buildParentWhatsAppMessage,
  buildStudentQrPayload,
  buildWhatsAppUrl,
  calculateStudentAverage,
  parseStudentQrPayload,
} from '../utils/academicLogic';

interface QrAttendancePanelProps {
  user: UserProfile;
  school: School;
  classroom: Classroom;
  onUpdateClassroom: (updated: Classroom) => void;
  onNotify: (msg: string) => void;
  onOpenStudentDatabase?: () => void;
}

const ATTITUDE_OPTIONS: AttitudePredicate[] = [
  'Sangat Baik',
  'Baik',
  'Cukup',
  'Perlu Bimbingan',
];

export const QrAttendancePanel: React.FC<QrAttendancePanelProps> = ({
  user,
  school,
  classroom,
  onUpdateClassroom,
  onNotify,
  onOpenStudentDatabase,
}) => {
  // Selected attendance date (writes to classroom.attendanceLog[selectedDate] for Leger Absensi)
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  // QR Scanner states
  const [scanInput, setScanInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [lastScanFeedback, setLastScanFeedback] = useState('');
  const [lastScanSuccess, setLastScanSuccess] = useState(true);
  const [scanPopup, setScanPopup] = useState<{
    key: number;
    studentName: string;
    nisn: string;
    rombel: string;
    timeStr: string;
    dateStr: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanPopupTimerRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const classroomRef = useRef<Classroom>(classroom);
  const selectedDateRef = useRef<string>(selectedDate);

  useEffect(() => {
    classroomRef.current = classroom;
  }, [classroom]);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  // QR Cards Modal
  const [showQrCardsModal, setShowQrCardsModal] = useState(false);
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});

  // WhatsApp Parent Composer Modal
  const [waTargetStudentId, setWaTargetStudentId] = useState<string | null>(null);
  const [waIncludeAttendance, setWaIncludeAttendance] = useState(true);
  const [waIncludeAttitude, setWaIncludeAttitude] = useState(true);
  const [waIncludeGrades, setWaIncludeGrades] = useState(true);
  const [waIncludeDismissal, setWaIncludeDismissal] = useState(true);
  const [waDismissalNote, setWaDismissalNote] = useState('');
  const [waExtraNote, setWaExtraNote] = useState('');

  // New Student Quick Form
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentNisn, setNewStudentNisn] = useState('');
  const [newParentName, setNewParentName] = useState('');
  const [newParentPhone, setNewParentPhone] = useState('');

  const nowTimeStr = () =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');

  const nowTimeWithSecondsStr = () =>
    new Date()
      .toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .replace(/\./g, ':');

  const playScanSuccessChime = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 320);
    } catch {
      // Ignore audio block in restricted browsers
    }
  };

  const todayLabel = useMemo(() => {
    const d = new Date(`${selectedDate}T08:00:00`);
    if (Number.isNaN(d.getTime())) return selectedDate;
    return d.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedDate]);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      if (scanPopupTimerRef.current) {
        window.clearTimeout(scanPopupTimerRef.current);
      }
    };
  }, []);

  // Generate QR code images when QR Cards Modal opens
  useEffect(() => {
    if (!showQrCardsModal) return;
    let cancelled = false;
    (async () => {
      const map: Record<string, string> = {};
      for (const stu of classroom.students) {
        try {
          const payload = buildStudentQrPayload(stu);
          map[stu.id] = await QRCode.toDataURL(payload, {
            width: 240,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' },
          });
        } catch {
          // ignore individual failure
        }
      }
      if (!cancelled) setQrDataUrls(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [showQrCardsModal, classroom.students]);

  const updateStudentWithLog = (
    studentId: string,
    patch: Partial<StudentRecord>,
    logStatus?: AttendanceStatus
  ) => {
    const latest = classroomRef.current;
    const dateKey = selectedDateRef.current;
    const nextLog = { ...(latest.attendanceLog || {}) };
    if (logStatus && logStatus !== 'BELUM') {
      nextLog[dateKey] = {
        ...(nextLog[dateKey] || {}),
        [studentId]: logStatus,
      };
    }
    const updated: Classroom = {
      ...latest,
      students: latest.students.map((s) => (s.id === studentId ? { ...s, ...patch } : s)),
      attendanceLog: nextLog,
    };
    classroomRef.current = updated;
    onUpdateClassroom(updated);
  };

  const updateStudent = (studentId: string, patch: Partial<StudentRecord>) => {
    updateStudentWithLog(studentId, patch, patch.attendance);
  };

  const processQrCodeText = (rawText: string) => {
    const parsed = parseStudentQrPayload(rawText);
    if (!parsed) {
      setLastScanSuccess(false);
      setLastScanFeedback('Kode QR / Barcode tidak terbaca. Pastikan format NISN siswa benar.');
      return false;
    }

    const latest = classroomRef.current;
    const matched = latest.students.find(
      (s) =>
        s.nisn.trim() === parsed.nisn ||
        (s.indukNumber && s.indukNumber.trim() === parsed.nisn) ||
        s.name.toLowerCase() === (parsed.name || '').toLowerCase()
    );

    if (!matched) {
      setLastScanSuccess(false);
      setLastScanFeedback(
        `NISN "${parsed.nisn}" tidak ditemukan di daftar siswa ${latest.activeRombel}. Tambahkan siswa di Database Siswa terlebih dahulu.`
      );
      return false;
    }

    const timeExact = nowTimeWithSecondsStr();
    const dateKey = selectedDateRef.current;
    updateStudentWithLog(
      matched.id,
      {
        attendance: 'H',
        attendanceMethod: 'qr',
        checkInTime: timeExact,
      },
      'H'
    );
    const msg = `Berhasil scan QR atas nama ${matched.name} (${matched.nisn}) — Tercatat HADIR pukul ${timeExact} WIB (${dateKey}).`;
    setLastScanSuccess(true);
    setLastScanFeedback(msg);
    setScanPopup({
      key: Date.now(),
      studentName: matched.name,
      nisn: matched.nisn,
      rombel: matched.rombel || latest.activeRombel,
      timeStr: timeExact,
      dateStr: dateKey,
    });
    if (scanPopupTimerRef.current) {
      window.clearTimeout(scanPopupTimerRef.current);
    }
    scanPopupTimerRef.current = window.setTimeout(() => {
      setScanPopup(null);
    }, 6500);
    playScanSuccessChime();
    onNotify(msg);
    return true;
  };

  // Attach MediaStream to <video> and run continuous jsQR scan loop once cameraActive is true
  useEffect(() => {
    if (!cameraActive || !streamRef.current) return;
    const video = videoRef.current;
    if (!video) return;

    video.srcObject = streamRef.current;
    video.setAttribute('playsinline', 'true');
    video.play().catch(() => {});

    let cancelled = false;

    const scanFrame = () => {
      if (cancelled) return;
      const vid = videoRef.current;
      const canvas = canvasRef.current;
      if (vid && canvas && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        const scale = Math.min(1, 640 / Math.max(vid.videoWidth, vid.videoHeight));
        const w = Math.max(1, Math.round(vid.videoWidth * scale));
        const h = Math.max(1, Math.round(vid.videoHeight * scale));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(vid, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const code = jsQR(imgData.data, imgData.width, imgData.height, {
            inversionAttempts: 'attemptBoth',
          });
          if (code?.data) {
            const now = Date.now();
            const prev = lastScannedRef.current;
            if (code.data !== prev.text || now - prev.time > 2500) {
              lastScannedRef.current = { text: code.data, time: now };
              processQrCodeText(code.data);
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(scanFrame);
    };

    rafRef.current = requestAnimationFrame(scanFrame);
    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive]);

  const handleStartCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol "Scan dari Gambar QR" atau input barcode USB di bawah.'
      );
      return;
    }

    setCameraStarting(true);
    let stream: MediaStream | null = null;
    let lastErr: unknown = null;

    const attempts: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false },
    ];

    for (const constraints of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
        const errName = (err as { name?: string })?.name || '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          break;
        }
      }
    }

    setCameraStarting(false);

    if (stream) {
      streamRef.current = stream;
      setCameraActive(true);
      return;
    }

    const errName = (lastErr as { name?: string })?.name || '';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      setCameraError(
        'Izin kamera ditolak oleh browser. Klik ikon kamera/gembok di bilah alamat browser untuk mengizinkan kamera, lalu coba lagi — atau gunakan "Scan dari Gambar QR" / input barcode USB di bawah.'
      );
    } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      setCameraError(
        'Kamera tidak terdeteksi di perangkat ini. Anda tetap bisa memakai "Scan dari Gambar QR" atau scanner barcode USB di bawah.'
      );
    } else {
      setCameraError(
        'Kamera sedang dipakai aplikasi lain atau tidak tersedia di lingkungan ini. Gunakan "Scan dari Gambar QR" atau input barcode USB di bawah.'
      );
    }
  };

  const decodeQrFromImageElement = (img: HTMLImageElement): string | null => {
    const maxDims = [900, 500, Math.max(img.width, img.height)];
    for (const maxDim of maxDims) {
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const code = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (code?.data) return code.data;
    }
    return null;
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setLastScanSuccess(false);
      setLastScanFeedback('Ukuran file gambar QR maksimal 10 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const decoded = decodeQrFromImageElement(img);
        if (decoded) {
          processQrCodeText(decoded);
        } else {
          setLastScanSuccess(false);
          setLastScanFeedback(
            'QR Code tidak terdeteksi pada gambar. Pastikan foto QR terang, tajam, dan tidak terpotong.'
          );
        }
      };
      img.onerror = () => {
        setLastScanSuccess(false);
        setLastScanFeedback('Gagal memuat file gambar QR. Gunakan format PNG, JPG, atau WebP.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleManualScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    if (processQrCodeText(scanInput)) {
      setScanInput('');
    }
  };

  const handleManualStatusAction = (stu: StudentRecord, status: AttendanceStatus) => {
    const patch: Partial<StudentRecord> = {
      attendance: status,
      attendanceMethod: 'manual',
    };
    if (status === 'H' && !stu.checkInTime) {
      patch.checkInTime = nowTimeStr();
    }
    if (status !== 'H') {
      patch.checkInTime = undefined;
    }
    updateStudentWithLog(stu.id, patch, status);
    const labelMap: Record<AttendanceStatus, string> = {
      H: 'Hadir',
      S: 'Sakit',
      I: 'Izin',
      A: 'Alpa / Absen',
      BELUM: 'Belum Scan',
    };
    onNotify(`Status kehadiran ${stu.name} (${selectedDate}) diubah menjadi ${labelMap[status]}.`);
  };

  const handleMarkCheckOut = (stu: StudentRecord) => {
    const timeOut = nowTimeStr();
    updateStudent(stu.id, { checkOutTime: timeOut });
    onNotify(`Jam kepulangan ${stu.name} dicatat pukul ${timeOut} WIB.`);
  };

  const handleAddStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newStudentName.trim().length < 2) return;
    const student: StudentRecord = {
      id: `stu-${Date.now()}`,
      name: newStudentName.trim(),
      nisn:
        newStudentNisn.trim() ||
        String(Math.floor(1000000000 + Math.random() * 899999999)),
      rombel: classroom.activeRombel,
      scores: Object.fromEntries(classroom.tpList.map((t) => [t.id, 80])),
      sumatif: 80,
      attendance: 'BELUM',
      attendanceMethod: 'belum',
      attitude: 'Baik',
      parentName: newParentName.trim() || `Wali Murid ${newStudentName.trim()}`,
      parentPhone: newParentPhone.trim() || '6281234560000',
    };
    onUpdateClassroom({
      ...classroom,
      students: [...classroom.students, student],
    });
    setNewStudentName('');
    setNewStudentNisn('');
    setNewParentName('');
    setNewParentPhone('');
    onNotify(`Siswa "${student.name}" ditambahkan ke ${classroom.activeRombel} & kartu QR siap dicetak.`);
  };

  const visibleStudents = useMemo(() => {
    const matched = classroom.students.filter(
      (s) => (s.rombel || classroom.activeRombel) === classroom.activeRombel
    );
    if (matched.length > 0 || classroom.teacherType === 'guru_mapel') {
      return matched;
    }
    return classroom.students;
  }, [classroom.students, classroom.activeRombel, classroom.teacherType]);

  const summary = useMemo(() => {
    const hadir = visibleStudents.filter((s) => s.attendance === 'H').length;
    const belum = visibleStudents.filter((s) => s.attendance === 'BELUM').length;
    const sakit = visibleStudents.filter((s) => s.attendance === 'S').length;
    const izin = visibleStudents.filter((s) => s.attendance === 'I').length;
    const alpa = visibleStudents.filter((s) => s.attendance === 'A').length;
    return { hadir, belum, sakit, izin, alpa };
  }, [visibleStudents]);

  const waStudent = useMemo(
    () => classroom.students.find((s) => s.id === waTargetStudentId) || null,
    [classroom.students, waTargetStudentId]
  );

  const waMessagePreview = useMemo(() => {
    if (!waStudent) return '';
    return buildParentWhatsAppMessage({
      schoolName: school.name,
      teacherName: user.displayName,
      subject: classroom.subject,
      student: waStudent,
      averageScore: calculateStudentAverage(waStudent, classroom.tpList),
      kktp: classroom.kktp,
      dateLabel: todayLabel,
      includeAttendance: waIncludeAttendance,
      includeAttitude: waIncludeAttitude,
      includeGrades: waIncludeGrades,
      includeDismissal: waIncludeDismissal,
      dismissalNote: waDismissalNote,
      extraNote: waExtraNote,
    });
  }, [
    waStudent,
    school.name,
    user.displayName,
    classroom.subject,
    classroom.tpList,
    classroom.kktp,
    todayLabel,
    waIncludeAttendance,
    waIncludeAttitude,
    waIncludeGrades,
    waIncludeDismissal,
    waDismissalNote,
    waExtraNote,
  ]);

  const waDirectUrl = waStudent
    ? buildWhatsAppUrl(waStudent.parentPhone || '', waMessagePreview)
    : '';

  return (
    <div className="space-y-5">
      {/* Prominent Floating QR Scan Success Toast (Name + Exact Clock Time) */}
      {scanPopup && (
        <div
          key={scanPopup.key}
          data-testid="qr-scan-toast"
          role="alert"
          aria-live="assertive"
          className="fixed top-5 right-5 z-[60] w-[calc(100vw-2.5rem)] max-w-md rounded-2xl bg-[#18201b] text-white border-2 border-[#a3e635] shadow-2xl p-4 no-print"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#a3e635] text-[#18201b] flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#bef264]">
                  Berhasil Scan QR Kehadiran
                </p>
                <button
                  type="button"
                  aria-label="Tutup notifikasi scan QR"
                  onClick={() => setScanPopup(null)}
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="font-display font-bold text-base text-white leading-snug truncate">
                Atas Nama: {scanPopup.studentName}
              </p>
              <p className="text-xs text-slate-300 font-mono">
                NISN {scanPopup.nisn} · Kelas {scanPopup.rombel} · Status: HADIR
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#a3e635]/20 border border-[#a3e635]/40 text-[#d9f99d] font-mono text-xs font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Jam Scan: {scanPopup.timeStr} WIB</span>
                </span>
                <span className="text-[11px] text-slate-400 font-mono">{scanPopup.dateStr}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Attendance Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="vista-panel rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Hadir (QR/Manual)</p>
          <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums">{summary.hadir}</p>
        </div>
        <div className="vista-panel rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Belum Scan QR</p>
          <p className="font-mono text-xl font-bold text-amber-700 tabular-nums">{summary.belum}</p>
        </div>
        <div className="vista-panel rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Sakit (S)</p>
          <p className="font-mono text-xl font-bold text-sky-700 tabular-nums">{summary.sakit}</p>
        </div>
        <div className="vista-panel rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Izin (I)</p>
          <p className="font-mono text-xl font-bold text-indigo-700 tabular-nums">{summary.izin}</p>
        </div>
        <div className="vista-panel rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Alpa / Absen (A)</p>
          <p className="font-mono text-xl font-bold text-red-700 tabular-nums">{summary.alpa}</p>
        </div>
      </div>

      {/* QR / Barcode Scanner Console */}
      <div className="vista-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#4d7c0f]" />
              <span>Pemindai Barcode / QR Kehadiran Siswa</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Siswa yang melakukan scan QR otomatis tercatat <strong>Hadir</strong> &amp; masuk ke <strong>Leger Absensi</strong>. Untuk yang belum scan, pilih <strong>Sakit (S)</strong>, <strong>Izin (I)</strong>, atau <strong>Absen (A)</strong> di tabel bawah.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
              <Calendar className="w-3.5 h-3.5 text-[#4d7c0f]" />
              <span className="sr-only">Tanggal Presensi</span>
              <input
                type="date"
                aria-label="Tanggal Presensi"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent font-mono text-xs text-slate-900 focus:outline-none"
              />
            </label>
            {!cameraActive ? (
              <button
                type="button"
                disabled={cameraStarting}
                onClick={handleStartCamera}
                className="vista-btn-primary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{cameraStarting ? 'Membuka Kamera...' : 'Buka Kamera Scan QR'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="vista-btn-danger px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <CameraOff className="w-3.5 h-3.5" />
                <span>Tutup Kamera</span>
              </button>
            )}
            <label className="vista-btn-secondary px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Scan dari Gambar QR</span>
              <input
                type="file"
                accept="image/*"
                aria-label="Unggah gambar QR Code siswa"
                className="sr-only"
                onChange={handleUploadQrImage}
              />
            </label>
            <button
              type="button"
              onClick={() => setShowQrCardsModal(true)}
              className="vista-btn-emerald px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Kartu QR Siswa ({classroom.students.length})</span>
            </button>
          </div>
        </div>

        {classroom.students.length === 0 && (
          <div className="p-3.5 rounded-xl bg-lime-50 border border-lime-300 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-800">
              <p className="font-bold text-slate-900">Belum ada data siswa pada kelas {classroom.activeRombel}.</p>
              <p className="text-slate-600 mt-0.5">
                Tambahkan siswa secara manual atau import massal dari Excel agar Kartu QR Siswa dan Presensi langsung aktif.
              </p>
            </div>
            {onOpenStudentDatabase && (
              <button
                type="button"
                onClick={onOpenStudentDatabase}
                className="vista-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Buka Database Siswa / Import Excel</span>
              </button>
            )}
          </div>
        )}

        {cameraError && (
          <div role="alert" className="p-2.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800">
            {cameraError}
          </div>
        )}

        {cameraActive && (
          <div className="relative rounded-lg overflow-hidden bg-slate-950 max-w-md mx-auto border-2 border-[#8fd13b]">
            <video ref={videoRef} className="w-full h-56 object-cover" playsInline muted autoPlay />
            <canvas ref={canvasRef} className="hidden" />
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-40 h-40 border-2 border-[#a3e635] rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
            </div>
            <p className="text-center text-[11px] text-lime-100 py-1.5 bg-slate-900/90">
              Kamera Aktif (Scan Berkelanjutan) — Arahkan Kartu QR Siswa ke kotak pemindai...
            </p>
          </div>
        )}

        {/* USB Barcode Scanner / NISN Direct Input */}
        <form onSubmit={handleManualScanSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <ScanLine className="w-4 h-4 text-[#4d7c0f] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Input barcode scanner atau kode QR siswa"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Arahkan scanner barcode USB atau ketik NISN / kode QR (contoh: 0118923402) lalu Enter..."
              className="vista-input w-full pl-9 pr-3 py-2 rounded-md text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            className="vista-btn-primary px-4 py-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>Catat Hadir via QR/Barcode</span>
          </button>
        </form>

        {/* Quick-scan chips for students who haven't scanned yet */}
        {summary.belum > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-slate-600 font-semibold">Simulasi Scan QR Cepat (Belum Scan):</span>
            {visibleStudents
              .filter((s) => s.attendance === 'BELUM')
              .map((stu) => (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => processQrCodeText(buildStudentQrPayload(stu))}
                  className="px-2.5 py-1 rounded bg-lime-50 border border-lime-300 text-slate-900 hover:bg-lime-100 font-medium cursor-pointer flex items-center gap-1"
                >
                  <QrCode className="w-3 h-3 text-[#4d7c0f]" />
                  <span>Scan QR {stu.name}</span>
                </button>
              ))}
          </div>
        )}

        {lastScanFeedback && (
          <div
            role="status"
            className={`p-2.5 rounded-md text-xs flex items-center gap-2 ${
              lastScanSuccess
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border border-amber-200 text-amber-900'
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${lastScanSuccess ? 'text-emerald-700' : 'text-amber-700'}`}
            />
            <span>{lastScanFeedback}</span>
          </div>
        )}
      </div>

      {/* Attendance Action Table (Scroll-Entry Per Class) + Attitude + Dismissal + WhatsApp Parent Button */}
      <div
        data-testid="scroll-entry-attendance-panel"
        className="border border-slate-200 rounded-xl overflow-hidden bg-white"
      >
        <div className="px-4 py-2.5 bg-[#f7fbf2] border-b border-[#cde6ad] flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#18201b]">
            Scroll-Entry Presensi · Kelas {classroom.activeRombel} ({visibleStudents.length} siswa)
          </span>
          <span className="text-[11px] text-[#4b5d51]">
            Gulir daftar siswa untuk menandai Hadir (H), Sakit (S), Izin (I), atau Absen (A)
          </span>
        </div>
        <div className="max-h-[480px] overflow-y-auto overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 shadow-2xs">
              <tr>
                <th className="text-left py-2.5 px-3 font-semibold">Siswa &amp; NISN</th>
                <th className="text-left py-2.5 px-3 font-semibold">Status &amp; Tindakan Guru (S/I/A)</th>
                <th className="text-left py-2.5 px-3 font-semibold">Sikap &amp; Jam Pulang</th>
                <th className="text-right py-2.5 px-3 font-semibold">Kirim WA Wali Murid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStudents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-xs text-slate-500">
                    Belum ada siswa di Kelas {classroom.activeRombel}. Pilih kelas lain pada dropdown di atas.
                  </td>
                </tr>
              ) : (
                visibleStudents.map((stu) => {
                  const avg = calculateStudentAverage(stu, classroom.tpList);
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-slate-900">{stu.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          NISN {stu.nisn} · Rata nilai: <strong className="text-sky-800">{avg}</strong>
                        </p>
                    <p className="text-[11px] text-slate-500">
                      Wali: {stu.parentName || '-'} ({stu.parentPhone || 'Belum diisi'})
                    </p>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleManualStatusAction(stu, 'H')}
                        className={`px-2 py-1 rounded text-xs font-semibold cursor-pointer ${
                          stu.attendance === 'H'
                            ? 'vista-btn-emerald text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {stu.attendance === 'H' && stu.attendanceMethod === 'qr' ? 'Hadir (QR)' : 'Hadir'}
                      </button>
                      {(['S', 'I', 'A'] as const).map((code) => {
                        const label = code === 'S' ? 'Sakit' : code === 'I' ? 'Izin' : 'Absen';
                        return (
                          <button
                            key={code}
                            type="button"
                            aria-label={`Tandai ${stu.name} ${label}`}
                            onClick={() => handleManualStatusAction(stu, code)}
                            className={`px-2 py-1 rounded text-xs font-semibold cursor-pointer ${
                              stu.attendance === code
                                ? code === 'A'
                                  ? 'vista-btn-danger text-white'
                                  : 'vista-btn-primary text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-slate-500">
                      {stu.attendance === 'BELUM' ? (
                        <span className="text-amber-700 font-semibold">
                          Belum scan QR — pilih Sakit / Izin / Absen
                        </span>
                      ) : stu.checkInTime ? (
                        <span className="text-emerald-700">Masuk: {stu.checkInTime} WIB</span>
                      ) : (
                        <span>Ditandai manual oleh guru</span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label={`Sikap ${stu.name}`}
                        value={stu.attitude || 'Baik'}
                        onChange={(e) =>
                          updateStudent(stu.id, {
                            attitude: e.target.value as AttitudePredicate,
                          })
                        }
                        className="vista-input px-2 py-1 rounded text-xs"
                      >
                        {ATTITUDE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleMarkCheckOut(stu)}
                        className="vista-btn-secondary px-2 py-1 rounded text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Catat jam kepulangan siswa"
                      >
                        <Clock className="w-3 h-3" />
                        <span>{stu.checkOutTime ? `Pulang ${stu.checkOutTime}` : 'Catat Pulang'}</span>
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setWaTargetStudentId(stu.id);
                        setWaDismissalNote('');
                        setWaExtraNote('');
                      }}
                      className="vista-btn-emerald px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Kirim WA Wali</span>
                    </button>
                  </td>
                </tr>
              );
            })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Student Form (includes Parent Name & WhatsApp Number) */}
      <form
        onSubmit={handleAddStudentSubmit}
        className="vista-panel rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
      >
        <div className="sm:col-span-3 space-y-1">
          <label htmlFor="add-stu-name" className="block text-xs font-semibold text-slate-700">
            Nama Siswa Baru ({classroom.activeRombel})
          </label>
          <input
            id="add-stu-name"
            type="text"
            required
            value={newStudentName}
            onChange={(e) => setNewStudentName(e.target.value)}
            placeholder="Nama lengkap siswa"
            className="vista-input w-full px-3 py-2 rounded-md text-sm"
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label htmlFor="add-stu-nisn" className="block text-xs font-semibold text-slate-700">
            NISN (Kode QR)
          </label>
          <input
            id="add-stu-nisn"
            type="text"
            value={newStudentNisn}
            onChange={(e) => setNewStudentNisn(e.target.value)}
            placeholder="01189..."
            className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
          />
        </div>
        <div className="sm:col-span-3 space-y-1">
          <label htmlFor="add-stu-parent" className="block text-xs font-semibold text-slate-700">
            Nama Wali Murid
          </label>
          <input
            id="add-stu-parent"
            type="text"
            value={newParentName}
            onChange={(e) => setNewParentName(e.target.value)}
            placeholder="Bapak / Ibu ..."
            className="vista-input w-full px-3 py-2 rounded-md text-sm"
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label htmlFor="add-stu-wa" className="block text-xs font-semibold text-slate-700">
            No. WA Wali
          </label>
          <input
            id="add-stu-wa"
            type="tel"
            value={newParentPhone}
            onChange={(e) => setNewParentPhone(e.target.value)}
            placeholder="0812..."
            className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="w-full vista-btn-primary px-3 py-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Siswa</span>
          </button>
        </div>
      </form>

      {/* MODAL 1: PRINTABLE STUDENT QR CARDS */}
      {showQrCardsModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Kartu QR Kehadiran Siswa"
        >
          <div className="vista-window w-full max-w-4xl max-h-[88vh] rounded-2xl overflow-hidden flex flex-col">
            <div className="vista-titlebar px-5 py-3 flex items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-sky-800" />
                <span className="font-display font-bold text-sm text-slate-900">
                  Kartu Barcode QR Kehadiran — {classroom.activeRombel} ({school.name})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="vista-btn-primary px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Semua Kartu</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrCardsModal(false)}
                  className="vista-btn-danger px-2.5 py-1.5 rounded-lg text-xs text-white font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            <div className="p-5 bg-[#f4f7f4] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 print-only-sheet">
              {classroom.students.length === 0 ? (
                <div className="col-span-full py-10 text-center space-y-3 bg-white rounded-xl border border-slate-200 p-6">
                  <p className="text-sm font-semibold text-slate-800">
                    Belum ada kartu QR karena daftar siswa masih kosong.
                  </p>
                  <p className="text-xs text-slate-500">
                    Tambahkan siswa manual atau import dari Excel terlebih dahulu di Database Siswa.
                  </p>
                  {onOpenStudentDatabase && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQrCardsModal(false);
                        onOpenStudentDatabase();
                      }}
                      className="vista-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Buka Database Siswa</span>
                    </button>
                  )}
                </div>
              ) : (
                classroom.students.map((stu) => (
                  <div
                    key={stu.id}
                    className="print-paper-preview border border-slate-300 rounded-xl p-4 text-center space-y-2 bg-white break-inside-avoid"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-900">
                      {school.name}
                    </p>
                    {qrDataUrls[stu.id] ? (
                      <img
                        src={qrDataUrls[stu.id]}
                        alt={`QR Code ${stu.name}`}
                        className="w-36 h-36 mx-auto border border-slate-200 rounded bg-white p-1"
                      />
                    ) : (
                      <div className="w-36 h-36 mx-auto bg-slate-100 rounded flex items-center justify-center text-xs text-slate-400">
                        Membuat QR...
                      </div>
                    )}
                    <div>
                      <p className="font-display font-bold text-sm text-slate-900">{stu.name}</p>
                      <p className="font-mono text-xs text-slate-600">
                        NISN {stu.nisn} · {stu.rombel}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 no-print">
                      <button
                        type="button"
                        onClick={() => {
                          processQrCodeText(buildStudentQrPayload(stu));
                          setShowQrCardsModal(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#1e2420] text-white hover:bg-[#365314] text-[11px] font-semibold cursor-pointer"
                      >
                        Uji Scan
                      </button>
                      {qrDataUrls[stu.id] && (
                        <a
                          href={qrDataUrls[stu.id]}
                          download={`QR_${stu.nisn}_${stu.name.replace(/\s+/g, '_')}.png`}
                          className="vista-btn-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>PNG</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: WHATSAPP PARENT MESSAGE COMPOSER */}
      {waStudent && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Kirim Pesan WhatsApp ke Wali Murid ${waStudent.name}`}
        >
          <div className="vista-window w-full max-w-2xl max-h-[90vh] rounded-[24px] overflow-hidden flex flex-col">
            <div className="vista-titlebar bg-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="font-display font-bold text-sm text-[#18201b] truncate">
                  Kirim Laporan WhatsApp Wali Murid — {waStudent.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setWaTargetStudentId(null)}
                className="vista-btn-danger px-2.5 py-1 rounded-lg text-xs text-white font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Tutup</span>
              </button>
            </div>

            <div className="p-5 bg-white overflow-y-auto space-y-4">
              {/* Parent contact inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="wa-parent-name" className="block text-xs font-semibold text-slate-700">
                    Nama Wali Murid
                  </label>
                  <input
                    id="wa-parent-name"
                    type="text"
                    value={waStudent.parentName || ''}
                    onChange={(e) => updateStudent(waStudent.id, { parentName: e.target.value })}
                    placeholder="Bapak / Ibu Wali Murid"
                    className="vista-input w-full px-3 py-2 rounded-md text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wa-parent-phone" className="block text-xs font-semibold text-slate-700">
                    Nomor WhatsApp Wali Murid
                  </label>
                  <input
                    id="wa-parent-phone"
                    type="tel"
                    value={waStudent.parentPhone || ''}
                    onChange={(e) => updateStudent(waStudent.id, { parentPhone: e.target.value })}
                    placeholder="Contoh: 081234567890 atau 6281234567890"
                    className="vista-input w-full px-3 py-2 rounded-md text-sm font-mono"
                  />
                </div>
              </div>

              {/* 4 Required Content Sections */}
              <div className="vista-panel rounded-lg p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800">
                  Pilih Informasi yang Disertakan ke Pesan WhatsApp:
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waIncludeAttendance}
                      onChange={(e) => setWaIncludeAttendance(e.target.checked)}
                    />
                    <span>Keterangan Kehadiran ({waStudent.attendance})</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waIncludeAttitude}
                      onChange={(e) => setWaIncludeAttitude(e.target.checked)}
                    />
                    <span>Catatan Sikap ({waStudent.attitude || 'Baik'})</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waIncludeGrades}
                      onChange={(e) => setWaIncludeGrades(e.target.checked)}
                    />
                    <span>
                      Perkembangan Nilai ({calculateStudentAverage(waStudent, classroom.tpList)})
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waIncludeDismissal}
                      onChange={(e) => setWaIncludeDismissal(e.target.checked)}
                    />
                    <span>Info Kepulangan Ananda</span>
                  </label>
                </div>
              </div>

              {/* Editable attitude note, checkout time & extra note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="wa-att-note" className="block text-xs font-semibold text-slate-700">
                    Catatan Sikap / Perilaku di Kelas
                  </label>
                  <input
                    id="wa-att-note"
                    type="text"
                    value={waStudent.attitudeNote || ''}
                    onChange={(e) => updateStudent(waStudent.id, { attitudeNote: e.target.value })}
                    placeholder="Contoh: Aktif berdiskusi dan sopan"
                    className="vista-input w-full px-3 py-1.5 rounded-md text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wa-checkout" className="block text-xs font-semibold text-slate-700">
                    Jam / Keterangan Kepulangan Ananda
                  </label>
                  <input
                    id="wa-checkout"
                    type="text"
                    value={waDismissalNote}
                    onChange={(e) => setWaDismissalNote(e.target.value)}
                    placeholder={`Default: Dipulangkan pukul ${waStudent.checkOutTime || '14:00'} WIB`}
                    className="vista-input w-full px-3 py-1.5 rounded-md text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="wa-extra" className="block text-xs font-semibold text-slate-700">
                  Pesan Tambahan Guru (Opsional)
                </label>
                <input
                  id="wa-extra"
                  type="text"
                  value={waExtraNote}
                  onChange={(e) => setWaExtraNote(e.target.value)}
                  placeholder="Misal: Mohon bantu mengingatkan tugas latihan halaman 24 di rumah."
                  className="vista-input w-full px-3 py-1.5 rounded-md text-xs"
                />
              </div>

              {/* Live WhatsApp Message Preview */}
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-700">Pratinjau Pesan WhatsApp:</p>
                <pre className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                  {waMessagePreview}
                </pre>
              </div>

              {/* Action Buttons: Direct Safe WhatsApp Link + Copy */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(waMessagePreview);
                    onNotify(`Teks pesan WhatsApp untuk wali ${waStudent.name} berhasil disalin.`);
                  }}
                  className="vista-btn-secondary px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Pesan</span>
                </button>

                {waDirectUrl ? (
                  <a
                    href={waDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vista-btn-emerald px-4 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Kirim via WhatsApp Sekarang</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-red-600 font-medium">
                    Isi nomor WhatsApp wali murid yang valid terlebih dahulu.
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
