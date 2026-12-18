import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import type { School } from '../types';

/**
 * Default vector school crest rendered whenever a school hasn't uploaded a custom PNG/JPG logo yet.
 */
export const DefaultSchoolCrestSvg: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 80 80" className={className} aria-label="Logo default sekolah">
    <defs>
      <linearGradient id="crestBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#1e293b" />
        <stop offset="100%" stopColor="#334155" />
      </linearGradient>
    </defs>
    <path
      d="M40 6 L68 16 V40 C68 57 55 68 40 74 C25 68 12 57 12 40 V16 Z"
      fill="url(#crestBg)"
      stroke="#4d7c0f"
      strokeWidth="3"
    />
    <path
      d="M40 12 L62 20 V39 C62 52 52 62 40 67 C28 62 18 52 18 39 V20 Z"
      fill="none"
      stroke="#a3e635"
      strokeWidth="1.4"
      opacity="0.85"
    />
    {/* Open Book Emblem */}
    <path
      d="M24 38 C30 35 36 36 40 40 C44 36 50 35 56 38 V52 C50 49 44 50 40 54 C36 50 30 49 24 52 Z"
      fill="#ffffff"
    />
    <line x1="40" y1="40" x2="40" y2="54" stroke="#334155" strokeWidth="1.5" />
    {/* Rising Star */}
    <polygon
      points="40,18 42.5,24 49,24.5 44,28.5 45.5,35 40,31.5 34.5,35 36,28.5 31,24.5 37.5,24"
      fill="#a3e635"
    />
  </svg>
);

export const SchoolLogoImage: React.FC<{
  logoUrl?: string;
  schoolName: string;
  sizeClass?: string;
}> = ({ logoUrl, schoolName, sizeClass = 'w-14 h-14' }) => {
  const [failed, setFailed] = useState(false);
  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={`Logo ${schoolName}`}
        onError={() => setFailed(true)}
        className={`${sizeClass} object-contain shrink-0`}
      />
    );
  }
  return <DefaultSchoolCrestSvg className={`${sizeClass} shrink-0`} />;
};

/**
 * Official Indonesian School Kop Surat (Logo Left + Agency/School Info Center + Double Rule)
 */
export const KopSuratBlock: React.FC<{
  school: School;
  compact?: boolean;
}> = ({ school, compact = false }) => (
  <div
    data-testid="official-kop-surat"
    className={`border-b-[3px] border-double border-slate-900 ${compact ? 'pb-2.5' : 'pb-3.5'}`}
  >
    <div className="flex items-center gap-4">
      <SchoolLogoImage
        logoUrl={school.logoUrl}
        schoolName={school.name}
        sizeClass={compact ? 'w-12 h-12' : 'w-16 h-16'}
      />
      <div className="flex-1 text-center space-y-0.5 pr-4 sm:pr-10">
        <p
          className={`${
            compact ? 'text-[10px]' : 'text-xs'
          } font-bold tracking-wide text-slate-800 uppercase`}
        >
          {school.regencyHeader}
        </p>
        <h2
          className={`font-display ${
            compact ? 'text-sm' : 'text-lg'
          } font-extrabold text-slate-950 uppercase leading-tight`}
        >
          {school.name}
        </h2>
        <p className={`${compact ? 'text-[10px]' : 'text-xs'} text-slate-600`}>
          {school.address} · NPSN: {school.npsn}
        </p>
      </div>
    </div>
  </div>
);

/**
 * Official Indonesian School Signature Block (Mengetahui, Kepala Sekolah + NIP)
 */
export const PrincipalSignatureBlock: React.FC<{
  school: School;
  teacherName?: string;
  teacherNip?: string;
  teacherRoleLabel?: string;
  cityLabel?: string;
  compact?: boolean;
}> = ({
  school,
  teacherName,
  teacherNip,
  teacherRoleLabel = 'Guru Mata Pelajaran',
  cityLabel,
  compact = false,
}) => {
  const formattedDate = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const resolveCityLabel = (): string => {
    if (cityLabel?.trim()) return cityLabel.trim();
    // Try extracting city from address segment (e.g. "..., Nusantara 40123" or "..., Yogyakarta 55122")
    const addrParts = (school.address || '').split(',').map((p) => p.trim()).filter(Boolean);
    for (let i = addrParts.length - 1; i >= 0; i--) {
      const cleaned = addrParts[i].replace(/\b\d{4,6}\b/g, '').replace(/^Kec\.\s*/i, '').trim();
      if (cleaned.length >= 3 && !/^\d+$/.test(cleaned) && !/^Jl\.?/i.test(cleaned)) {
        return cleaned;
      }
    }
    return '';
  };

  const place = resolveCityLabel();
  const dateLine = place ? `${place}, ${formattedDate}` : formattedDate;

  if (teacherName) {
    return (
      <div
        data-testid="official-signature-block"
        className={`grid grid-cols-2 gap-6 ${compact ? 'pt-4 text-[11px]' : 'pt-8 text-xs'} text-slate-900 break-inside-avoid`}
      >
        <div className="text-center space-y-1">
          <p>Mengetahui,</p>
          <p className="font-semibold">Kepala Sekolah</p>
          <div className={compact ? 'h-12' : 'h-16'} />
          <p className="font-bold underline decoration-slate-900 underline-offset-2">
            {school.principalName || 'Kepala Sekolah'}
          </p>
          <p className="font-mono text-[11px] text-slate-700">
            NIP. {school.principalNip || '-'}
          </p>
        </div>
        <div className="text-center space-y-1">
          <p>{dateLine}</p>
          <p className="font-semibold">{teacherRoleLabel}</p>
          <div className={compact ? 'h-12' : 'h-16'} />
          <p className="font-bold underline decoration-slate-900 underline-offset-2">
            {teacherName}
          </p>
          <p className="font-mono text-[11px] text-slate-700">
            NIP. {teacherNip || '-'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="official-signature-block"
      className={`flex justify-end ${compact ? 'pt-4 text-[11px]' : 'pt-8 text-xs'} text-slate-900 break-inside-avoid`}
    >
      <div className="text-center min-w-[230px] space-y-1">
        <p>{dateLine}</p>
        <p>Mengetahui,</p>
        <p className="font-semibold">Kepala Sekolah</p>
        <div className={compact ? 'h-12' : 'h-16'} />
        <p className="font-bold underline decoration-slate-900 underline-offset-2">
          {school.principalName || 'Kepala Sekolah'}
        </p>
        <p className="font-mono text-[11px] text-slate-700">
          NIP. {school.principalNip || '-'}
        </p>
      </div>
    </div>
  );
};

/**
 * Safe School Logo Upload Control (PNG/JPG/WebP up to 2 MB)
 */
export const SchoolLogoUploader: React.FC<{
  logoUrl?: string;
  schoolName: string;
  onChangeLogo: (logoUrl: string | undefined) => void;
}> = ({ logoUrl, schoolName, onChangeLogo }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState('');

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Gunakan file logo PNG, JPG, atau WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Ukuran file logo maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        onChangeLogo(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="p-1.5 rounded-xl bg-white border border-[#d7e1d9] shadow-2xs">
        <SchoolLogoImage logoUrl={logoUrl} schoolName={schoolName} sizeClass="w-12 h-12" />
      </div>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleFile}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="vista-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#4d7c0f]" />
            <span>{logoUrl ? 'Ganti Logo Sekolah' : 'Unggah Logo Sekolah'}</span>
          </button>
          {logoUrl && (
            <button
              type="button"
              onClick={() => onChangeLogo(undefined)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset Logo</span>
            </button>
          )}
        </div>
        <p className="text-[11px] text-[#6f7d74]">
          Logo tampil di Kop Surat saat mencetak atau mengunduh Word (.doc).
        </p>
        {error && <p className="text-[11px] text-red-600">{error}</p>}
      </div>
    </div>
  );
};
