import React, { useRef, useState } from 'react';
import { ArrowRight, Camera } from 'lucide-react';
import type { School, UserProfile } from '../types';

export interface HeroMetricItem {
  value: string;
  label: string;
  accentColor: string;
}

interface UserHeroBannerProps {
  user: UserProfile;
  school: School;
  kicker: string;
  headline: string;
  ctaLabel: string;
  onCtaClick: () => void;
  metrics: HeroMetricItem[];
  onQuickArrowClick: () => void;
  quickArrowLabel: string;
  onUpdateAvatar?: (dataUrl: string) => void;
}

export const UserHeroBanner: React.FC<UserHeroBannerProps> = ({
  user,
  school,
  kicker,
  headline,
  ctaLabel,
  onCtaClick,
  metrics,
  onQuickArrowClick,
  quickArrowLabel,
  onUpdateAvatar,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const initials = user.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Gunakan file foto PNG, JPG, atau WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError('Ukuran foto maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setImgFailed(false);
        onUpdateAvatar?.(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <section
      data-testid="user-hero-banner"
      aria-label={`Profil dan ringkasan ${user.displayName}`}
      className="hero-portrait-card relative rounded-[26px] overflow-hidden min-h-[308px] flex flex-col justify-between p-5 sm:p-7"
    >
      {/* Subtle Concentric Editorial Rings behind Portrait */}
      <svg
        aria-hidden="true"
        viewBox="0 0 420 420"
        className="pointer-events-none absolute -top-10 right-2 sm:right-8 w-[340px] h-[340px] opacity-[0.14]"
      >
        <circle cx="210" cy="210" r="195" fill="none" stroke="#ffffff" strokeWidth="1" />
        <circle cx="210" cy="210" r="145" fill="none" stroke="#ffffff" strokeWidth="1" />
        <circle cx="210" cy="210" r="95" fill="none" stroke="#ffffff" strokeWidth="1" />
      </svg>

      {/* Right-Side Editorial User Portrait (Seamlessly Feathered into Hero Backdrop) */}
      <div
        className="pointer-events-none absolute top-0 right-0 bottom-0 w-[50%] sm:w-[54%] overflow-hidden"
        style={{
          maskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.18) 14%, rgba(0,0,0,0.72) 30%, #000 46%, #000 100%)',
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.18) 14%, rgba(0,0,0,0.72) 30%, #000 46%, #000 100%)',
        }}
      >
        {user.avatarUrl && !imgFailed ? (
          <>
            <img
              data-testid="hero-portrait-img"
              src={user.avatarUrl}
              alt={`Foto profil ${user.displayName}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-top scale-[1.03]"
            />
            {/* Soft Light Bottom Vignette so portrait blends naturally behind bright frosted metric dock */}
            <div
              className="absolute inset-x-0 bottom-0 h-28"
              style={{
                background:
                  'linear-gradient(180deg, rgba(235, 242, 236, 0) 0%, rgba(212, 225, 215, 0.85) 100%)',
              }}
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#d9f99d]/40 via-[#dde8df] to-[#c7d8cb]">
            <span className="font-display text-6xl font-bold text-[#18201b]/25 tracking-tight">
              {initials}
            </span>
          </div>
        )}
      </div>

      {/* Top Left Copy & Primary Pill CTA */}
      <div className="relative z-10 max-w-[58%] sm:max-w-[56%] space-y-3.5 pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#3f6212] tracking-wide">
            {kicker}
          </p>
          <h1 className="font-display text-2xl sm:text-[34px] font-extrabold text-[#162019] leading-[1.12] tracking-tight text-balance whitespace-pre-line">
            {headline}
          </h1>
          <p className="text-xs sm:text-sm text-[#4a5b50] flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
            <span className="font-semibold text-[#162019]">{user.displayName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs font-semibold text-[#3f6212]">@{user.username}</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline truncate max-w-[200px]">{school.name}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCtaClick}
            className="studio-cta-white px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            {ctaLabel}
          </button>

          {onUpdateAvatar && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                aria-label="Unggah foto profil Anda"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2.5 rounded-full text-xs font-semibold text-[#18201b] bg-white/80 hover:bg-white border border-white/95 shadow-2xs backdrop-blur-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Ganti Foto</span>
              </button>
            </>
          )}
        </div>

        {uploadError && (
          <p role="alert" className="text-xs text-red-700 font-medium">
            {uploadError}
          </p>
        )}
      </div>

      {/* Bottom Bright Frosted Glass 4-Metric Strip + Dark Charcoal Circular Arrow Button */}
      <div className="hero-metrics-dock relative z-20 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 flex-1 min-w-0">
          {metrics.slice(0, 4).map((m) => (
            <div key={m.label} className="min-w-0 space-y-1">
              <p className="font-display font-extrabold text-xl sm:text-2xl text-[#162019] tabular-nums leading-none truncate">
                {m.value}
              </p>
              <div className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-sm shrink-0"
                  style={{ backgroundColor: m.accentColor }}
                />
                <span className="text-[11px] sm:text-xs font-medium text-[#4a5b50] truncate">
                  {m.label}
                </span>
              </div>
              <div className="h-[2.5px] w-10 rounded-full bg-[#18201b]/10 overflow-hidden">
                <div
                  className="h-full w-3/4 rounded-full"
                  style={{ backgroundColor: m.accentColor }}
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onQuickArrowClick}
          aria-label={quickArrowLabel}
          title={quickArrowLabel}
          className="w-10 h-10 rounded-full bg-[#1e2420] hover:bg-[#365314] text-[#a3e635] border border-[#1e2420] flex items-center justify-center shrink-0 cursor-pointer transition-all hover:scale-105"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
