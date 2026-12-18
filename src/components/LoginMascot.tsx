import React from 'react';
import type { UserRole } from '../types';

interface LoginMascotProps {
  mode: 'login' | 'register' | 'cbt';
  selectedRole: UserRole;
  isPasswordHiddenTyping: boolean;
}

const ROLE_GREETINGS: Record<UserRole, { badge: string; text: string }> = {
  admin: {
    badge: 'Mode Admin',
    text: 'Halo Admin! Siap memantau mutu semua sekolah hari ini?',
  },
  kepala_sekolah: {
    badge: 'Mode Kepala Sekolah',
    text: 'Selamat datang! Yuk cek supervisi guru & laporan sekolah.',
  },
  guru: {
    badge: 'Mode Guru',
    text: 'Semangat mengajar! Perangkat ajar & absensi QR siap dibantu AI.',
  },
  siswa: {
    badge: 'Mode Siswa',
    text: 'Hai Sobat Belajar! Siap kerjakan ujian CBT dengan fokus?',
  },
};

export const LoginMascot: React.FC<LoginMascotProps> = ({
  mode,
  selectedRole,
  isPasswordHiddenTyping,
}) => {
  const bubble =
    mode === 'register'
      ? {
          badge: 'Daftar Baru',
          text: 'Masukkan NPSN atau kode sekolahmu ya — nanti otomatis jadi grup sekolah bersama!',
        }
      : mode === 'cbt'
        ? {
            badge: 'Ujian CBT',
            text: 'Masukkan kode ujian dari gurumu, lalu kerjakan dengan teliti!',
          }
        : isPasswordHiddenTyping
          ? {
              badge: 'Privasi Terjaga',
              text: 'Ssst… aku tutup mata dulu biar kata sandimu tetap rahasia!',
            }
          : ROLE_GREETINGS[selectedRole];

  return (
    <div
      data-testid="login-cartoon-mascot"
      className="relative flex flex-col sm:flex-row items-center gap-4 bg-white/65 backdrop-blur-md border border-white/85 rounded-2xl p-4 shadow-[0_10px_28px_rgba(24,38,28,0.06)]"
    >
      {/* Animated Cute Eco-Owl Scholar Mascot */}
      <div className="relative w-32 h-32 sm:w-36 sm:h-36 shrink-0 select-none">
        <svg viewBox="0 0 220 215" className="w-full h-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="owlBody" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9ce046" />
              <stop offset="100%" stopColor="#6ab423" />
            </linearGradient>
            <linearGradient id="owlBelly" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f8fcf5" />
              <stop offset="100%" stopColor="#e4f2d9" />
            </linearGradient>
            <linearGradient id="owlWing" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#77c32c" />
              <stop offset="100%" stopColor="#4c8c14" />
            </linearGradient>
            <linearGradient id="capGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2c332e" />
              <stop offset="100%" stopColor="#161a17" />
            </linearGradient>
          </defs>

          {/* Soft Ground Shadow */}
          <ellipse cx="110" cy="198" rx="48" ry="9" fill="#1e2d22" className="mascot-shadow" />

          {/* Floating Sparkles */}
          <g className="mascot-sparkle">
            <path
              d="M30,52 L33,44 L36,52 L44,55 L36,58 L33,66 L30,58 L22,55 Z"
              fill="#84cc16"
            />
          </g>
          <g className="mascot-sparkle" style={{ animationDelay: '0.8s' }}>
            <path
              d="M188,68 L190,62 L192,68 L198,70 L192,72 L190,78 L188,72 L182,70 Z"
              fill="#f59e0b"
            />
          </g>
          <circle cx="178" cy="38" r="3.5" fill="#a3e635" opacity="0.85" />
          <circle cx="42" cy="148" r="3" fill="#84cc16" opacity="0.7" />

          {/* Main Floating Character Group */}
          <g className="mascot-float">
            {/* Sprouting Leaf Antenna on Cap */}
            <g className="mascot-leaf">
              <path
                d="M110,44 C108,28 116,18 128,16 C125,28 119,38 110,44 Z"
                fill="#a3e635"
                stroke="#3f6212"
                strokeWidth="2"
              />
              <path
                d="M110,44 C105,31 94,25 85,26 C90,36 99,42 110,44 Z"
                fill="#84cc16"
                stroke="#3f6212"
                strokeWidth="2"
              />
            </g>

            {/* Cute Little Feet */}
            <ellipse cx="90" cy="180" rx="12" ry="6" fill="#f59e0b" stroke="#b45309" strokeWidth="2" />
            <ellipse cx="130" cy="180" rx="12" ry="6" fill="#f59e0b" stroke="#b45309" strokeWidth="2" />

            {/* Left Ear Tuft & Right Ear Tuft */}
            <path d="M62,74 L52,54 L78,64 Z" fill="#6ab423" stroke="#365314" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M158,74 L168,54 L142,64 Z" fill="#6ab423" stroke="#365314" strokeWidth="2.5" strokeLinejoin="round" />

            {/* Chubby Round Owl Body */}
            <ellipse
              cx="110"
              cy="124"
              rx="58"
              ry="56"
              fill="url(#owlBody)"
              stroke="#2c4414"
              strokeWidth="3"
            />

            {/* Cream Belly Patch */}
            <ellipse cx="110" cy="142" rx="38" ry="33" fill="url(#owlBelly)" />
            {/* Cute Little Feather Arcs on Belly */}
            <path d="M92,140 Q97,146 102,140" fill="none" stroke="#a3c987" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M106,144 Q111,150 116,144" fill="none" stroke="#a3c987" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M120,140 Q125,146 130,140" fill="none" stroke="#a3c987" strokeWidth="2.2" strokeLinecap="round" />

            {/* Little Book Held by Left Wing */}
            <g transform="translate(36, 128) rotate(-10)">
              <rect x="0" y="0" width="28" height="24" rx="4" fill="#ffffff" stroke="#1e2420" strokeWidth="2.2" />
              <line x1="14" y1="2" x2="14" y2="22" stroke="#94a3b8" strokeWidth="1.5" />
              <line x1="4" y1="8" x2="11" y2="8" stroke="#84cc16" strokeWidth="2" strokeLinecap="round" />
              <line x1="4" y1="13" x2="11" y2="13" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="17" y1="8" x2="24" y2="8" stroke="#84cc16" strokeWidth="2" strokeLinecap="round" />
              <line x1="17" y1="13" x2="24" y2="13" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
            </g>

            {/* Left Wing */}
            <path
              d={
                isPasswordHiddenTyping
                  ? 'M56,120 C48,96 68,84 86,96 C92,102 88,116 74,120 Z'
                  : 'M54,116 C38,128 42,154 62,154 C68,144 66,126 54,116 Z'
              }
              fill="url(#owlWing)"
              stroke="#2c4414"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />

            {/* Right Waving Wing (or Covering Eye when Typing Password!) */}
            <g className={isPasswordHiddenTyping ? '' : 'mascot-wave'}>
              <path
                d={
                  isPasswordHiddenTyping
                    ? 'M164,120 C172,96 152,84 134,96 C128,102 132,116 146,120 Z'
                    : 'M162,126 C182,112 194,126 184,142 C176,154 162,150 156,140 Z'
                }
                fill="url(#owlWing)"
                stroke="#2c4414"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </g>

            {/* Scholar Mortarboard Cap */}
            <g transform="translate(0, -4)">
              <polygon
                points="110,44 156,58 110,72 64,58"
                fill="url(#capGrad)"
                stroke="#0f1410"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path d="M84,64 L84,74 C96,80 124,80 136,74 L136,64" fill="#232a25" stroke="#0f1410" strokeWidth="2" />
              {/* Gold Tassel */}
              <path d="M148,60 Q158,72 156,84" fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="156" cy="86" r="4" fill="#fbbf24" stroke="#b45309" strokeWidth="1.5" />
            </g>

            {/* Big Expressive Eyes & Round Glasses */}
            <circle cx="88" cy="102" r="18" fill="#ffffff" stroke="#1e2420" strokeWidth="2.8" />
            <circle cx="132" cy="102" r="18" fill="#ffffff" stroke="#1e2420" strokeWidth="2.8" />
            {/* Glasses Bridge */}
            <path d="M106,102 Q110,98 114,102" fill="none" stroke="#1e2420" strokeWidth="2.8" />

            {isPasswordHiddenTyping ? (
              <>
                {/* Shy Closed Happy Arcs when typing password */}
                <path d="M80,103 Q88,95 96,103" fill="none" stroke="#1e2420" strokeWidth="3" strokeLinecap="round" />
                <path d="M124,103 Q132,95 140,103" fill="none" stroke="#1e2420" strokeWidth="3" strokeLinecap="round" />
              </>
            ) : (
              <g className="mascot-blink">
                <circle cx="90" cy="102" r="8.5" fill="#18201b" />
                <circle cx="130" cy="102" r="8.5" fill="#18201b" />
                {/* Cute Eye Catchlights */}
                <circle cx="93" cy="98.5" r="3" fill="#ffffff" />
                <circle cx="133" cy="98.5" r="3" fill="#ffffff" />
                <circle cx="87" cy="105" r="1.4" fill="#d9f99d" />
                <circle cx="127" cy="105" r="1.4" fill="#d9f99d" />
              </g>
            )}

            {/* Rosy Cheeks */}
            <ellipse cx="67" cy="116" rx="7" ry="4" fill="#fb7185" opacity="0.45" />
            <ellipse cx="153" cy="116" rx="7" ry="4" fill="#fb7185" opacity="0.45" />

            {/* Cute Little Golden Beak / Smile */}
            <polygon
              points="104,111 116,111 110,122"
              fill="#f59e0b"
              stroke="#b45309"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </div>

      {/* Speech Bubble */}
      <div className="flex-1 min-w-0 space-y-1.5 text-center sm:text-left">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1e2420] text-[#a3e635] text-[10px] font-semibold tracking-wide">
          <span className="w-1.5 h-1.5 rounded-full bg-[#a3e635] animate-pulse" />
          <span>Kapi · {bubble.badge}</span>
        </div>
        <p className="font-display font-bold text-sm text-[#162019] leading-snug">
          {bubble.text}
        </p>
      </div>
    </div>
  );
};
