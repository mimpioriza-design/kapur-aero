import React from 'react';

/**
 * Custom architectural isometric 3D eco-school campus SVG centerpiece
 * inspired by the bright sage-mist executive dashboard reference.
 */
export const IsometricCampusIllustration: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 420 270"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <linearGradient id="ecoGroundTop" x1="60" y1="150" x2="350" y2="230" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#e3ede5" />
        <stop offset="100%" stopColor="#c5d6c8" />
      </linearGradient>
      <linearGradient id="ecoGroundLeft" x1="60" y1="190" x2="210" y2="256" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#729659" />
        <stop offset="100%" stopColor="#4f703b" />
      </linearGradient>
      <linearGradient id="ecoGroundRight" x1="210" y1="256" x2="358" y2="190" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#3e5930" />
        <stop offset="100%" stopColor="#587a43" />
      </linearGradient>
      <linearGradient id="ecoRoof" x1="145" y1="104" x2="275" y2="154" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#2b332e" />
        <stop offset="100%" stopColor="#1b211d" />
      </linearGradient>
      <linearGradient id="ecoWallLight" x1="126" y1="148" x2="212" y2="200" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#f5f8f5" />
        <stop offset="100%" stopColor="#d8e3da" />
      </linearGradient>
      <linearGradient id="ecoWallShade" x1="212" y1="150" x2="294" y2="195" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#b9c7bc" />
        <stop offset="100%" stopColor="#94a598" />
      </linearGradient>
      <linearGradient id="ecoTreeBright" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#a3e635" />
        <stop offset="100%" stopColor="#4d7c0f" />
      </linearGradient>
      <linearGradient id="ecoTreeDeep" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#65a30d" />
        <stop offset="100%" stopColor="#365314" />
      </linearGradient>
      <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#1c2b20" floodOpacity="0.16" />
      </filter>
    </defs>

    {/* Subtle Background Campus Signal Towers / Wind Spires */}
    <g opacity="0.65">
      <line x1="158" y1="44" x2="158" y2="128" stroke="#6d8074" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="158" cy="44" r="3.5" fill="#47594e" />
      <path d="M158 44 L141 18 M158 44 L182 32 M158 44 L152 68" stroke="#7c8f83" strokeWidth="2" strokeLinecap="round" />

      <line x1="234" y1="30" x2="234" y2="118" stroke="#5d7064" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="234" cy="30" r="4" fill="#3a4a40" />
      <path d="M234 30 L214 6 M234 30 L262 19 M234 30 L228 58" stroke="#6f8377" strokeWidth="2.2" strokeLinecap="round" />

      <line x1="294" y1="54" x2="294" y2="132" stroke="#7b8e82" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="294" cy="54" r="3" fill="#526459" />
      <path d="M294 54 L279 34 M294 54 L315 44 M294 54 L290 74" stroke="#899c90" strokeWidth="1.8" strokeLinecap="round" />
    </g>

    {/* Isometric Floating Campus Platform */}
    <g filter="url(#softShadow)">
      <polygon points="210,124 358,186 210,248 62,186" fill="url(#ecoGroundTop)" stroke="#ffffff" strokeWidth="1.5" />
      <polygon points="62,186 210,248 210,260 62,198" fill="url(#ecoGroundLeft)" />
      <polygon points="358,186 210,248 210,260 358,198" fill="url(#ecoGroundRight)" />
    </g>

    {/* Campus Courtyard Lines */}
    <polygon points="210,136 334,186 210,236 86,186" fill="none" stroke="#99b19e" strokeWidth="1" strokeDasharray="3 3" />

    {/* Main Modern School Hall (Left & Right Facades) */}
    <polygon points="124,144 210,180 210,218 124,182" fill="url(#ecoWallLight)" />
    <polygon points="210,180 296,144 296,182 210,218" fill="url(#ecoWallShade)" />

    {/* Classroom Windows & Entrance */}
    <g>
      <polygon points="136,158 156,166 156,180 136,172" fill="#2d3c33" opacity="0.82" />
      <polygon points="164,170 184,178 184,192 164,184" fill="#2d3c33" opacity="0.82" />
      <polygon points="190,181 203,187 203,212 190,206" fill="#84cc16" opacity="0.88" />
      {/* Right side classroom bays */}
      <polygon points="224,182 246,173 246,188 224,197" fill="#26332b" opacity="0.72" />
      <polygon points="256,169 278,160 278,175 256,184" fill="#26332b" opacity="0.72" />
    </g>

    {/* Architectural Solar-Panel Smart School Roof */}
    <polygon points="210,104 304,142 210,180 116,142" fill="url(#ecoRoof)" stroke="#4c5c52" strokeWidth="1.2" />
    {/* Solar / Smart Grid Panels on Roof */}
    <g stroke="#8fd13b" strokeWidth="1" opacity="0.65">
      <line x1="148" y1="129" x2="242" y2="167" />
      <line x1="178" y1="117" x2="272" y2="155" />
      <line x1="164" y1="161" x2="258" y2="123" />
      <line x1="138" y1="151" x2="232" y2="113" />
    </g>

    {/* Lush Layered Botanical Campus Trees Perimeter */}
    <g>
      {[
        { cx: 88, cy: 178, r: 12, bright: true },
        { cx: 108, cy: 192, r: 13, bright: false },
        { cx: 132, cy: 204, r: 14, bright: true },
        { cx: 158, cy: 216, r: 13, bright: false },
        { cx: 184, cy: 227, r: 15, bright: true },
        { cx: 210, cy: 235, r: 14, bright: false },
        { cx: 238, cy: 226, r: 14, bright: true },
        { cx: 266, cy: 214, r: 13, bright: false },
        { cx: 294, cy: 202, r: 14, bright: true },
        { cx: 320, cy: 190, r: 13, bright: false },
        { cx: 334, cy: 176, r: 11, bright: true },
        { cx: 114, cy: 156, r: 13, bright: false },
        { cx: 306, cy: 150, r: 12, bright: false },
      ].map((t, i) => (
        <g key={i}>
          <ellipse cx={t.cx} cy={t.cy + t.r * 0.65} rx={t.r * 0.85} ry={t.r * 0.35} fill="#253b1b" opacity="0.24" />
          <circle
            cx={t.cx}
            cy={t.cy}
            r={t.r}
            fill={t.bright ? 'url(#ecoTreeBright)' : 'url(#ecoTreeDeep)'}
          />
          <circle cx={t.cx - t.r * 0.25} cy={t.cy - t.r * 0.25} r={t.r * 0.42} fill="#d9f99d" opacity="0.35" />
        </g>
      ))}
    </g>
  </svg>
);

/**
 * Compact Isometric Floating Ecosystem Node Island (Matches Reference "Asset Health" Widget)
 */
export const MiniEcosystemIslandSvg: React.FC<{
  labelTop: string;
  labelLeft: string;
  labelRight: string;
}> = ({ labelTop, labelLeft, labelRight }) => (
  <div className="relative flex items-center justify-center py-1.5 select-none">
    <svg viewBox="0 0 240 136" className="w-full max-w-[185px] h-auto" aria-hidden="true">
      <defs>
        <linearGradient id="miniRock" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6c756e" />
          <stop offset="100%" stopColor="#353b37" />
        </linearGradient>
        <linearGradient id="miniGrass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a3e635" />
          <stop offset="100%" stopColor="#4d7c0f" />
        </linearGradient>
      </defs>
      {/* Floating rock underside */}
      <polygon points="62,74 178,74 146,112 120,124 94,110" fill="url(#miniRock)" />
      {/* Green island platform */}
      <ellipse cx="120" cy="74" rx="64" ry="22" fill="url(#miniGrass)" />
      {/* Tiny modern school blocks */}
      <rect x="86" y="48" width="24" height="22" rx="3" fill="#f8faf8" stroke="#cbd5ce" />
      <rect x="114" y="40" width="28" height="30" rx="3" fill="#232a25" />
      <rect x="118" y="46" width="8" height="6" rx="1" fill="#a3e635" />
      <rect x="130" y="46" width="8" height="6" rx="1" fill="#a3e635" />
      <rect x="146" y="54" width="16" height="16" rx="2" fill="#e4ece6" stroke="#b9c7bc" />
      {/* Trees */}
      <circle cx="76" cy="68" r="8" fill="#65a30d" />
      <circle cx="166" cy="66" r="8" fill="#84cc16" />
      {/* Connecting lines to callouts */}
      <line x1="126" y1="40" x2="126" y2="20" stroke="#94a398" strokeWidth="1" strokeDasharray="2 2" />
      <line x1="76" y1="74" x2="46" y2="96" stroke="#94a398" strokeWidth="1" strokeDasharray="2 2" />
      <line x1="166" y1="74" x2="196" y2="96" stroke="#94a398" strokeWidth="1" strokeDasharray="2 2" />
    </svg>

    <span className="absolute top-0 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#1e2420] text-white text-[10px] font-semibold whitespace-nowrap shadow-sm">
      {labelTop}
    </span>
    <span className="absolute bottom-1 left-1 px-2.5 py-0.5 rounded-full bg-[#1e2420] text-white text-[10px] font-semibold whitespace-nowrap shadow-sm">
      {labelLeft}
    </span>
    <span className="absolute bottom-1 right-1 px-2.5 py-0.5 rounded-full bg-[#1e2420] text-white text-[10px] font-semibold whitespace-nowrap shadow-sm">
      {labelRight}
    </span>
  </div>
);

/**
 * Custom Stacked Rounded-Block Column Chart (Matches Reference "Power Efficiency" Widget)
 * Signature palette: Charcoal (#212622) + Botanical Lime (#92d63b) + Mist Gray (#dfe5e0)
 */
export const StackedBlockBarChart: React.FC<{
  title: string;
  subtitle?: string;
  legend: [string, string, string];
  items: Array<{ label: string; dark: number; lime: number; light: number }>;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, subtitle, legend, items, actionLabel, onAction }) => (
  <div className="vista-panel rounded-[22px] p-4 flex flex-col justify-between gap-2.5 h-full">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h3 className="font-display font-bold text-sm sm:text-[15px] text-[#18201b]">{title}</h3>
        {subtitle && <p className="text-[11px] text-[#6f7d74] mt-0.5">{subtitle}</p>}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-3 py-1 rounded-full border border-[#dce4de] bg-[#f7faf8] hover:bg-[#edf3ee] text-[11px] font-semibold text-[#1e2420] cursor-pointer whitespace-nowrap transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>

    <div className="flex flex-wrap items-center justify-end gap-3.5 text-[11px] text-[#5e6c63]">
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-[#222623]" />
        {legend[0]}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-[#92d63b]" />
        {legend[1]}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-[#d8e0da]" />
        {legend[2]}
      </span>
    </div>

    <div className="grid gap-2 items-end h-[118px] pt-1" style={{ gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }}>
      {items.map((item, idx) => {
        const dH = Math.max(12, Math.min(28, Math.round((item.dark / 100) * 32)));
        const lH = Math.max(14, Math.min(34, Math.round((item.lime / 100) * 38)));
        const gH = Math.max(10, Math.min(24, Math.round((item.light / 100) * 28)));
        return (
          <div key={`${item.label}-${idx}`} className="flex flex-col items-center gap-1.5 h-full justify-end">
            <div className="w-full max-w-[44px] flex flex-col gap-1 justify-end">
              <div
                className="w-full rounded-md bg-[#dde3de] transition-all"
                style={{ height: `${gH}px` }}
                title={`${legend[2]}: ${item.light}%`}
              />
              <div
                className="w-full rounded-md bg-[#92d63b] transition-all"
                style={{ height: `${lH}px` }}
                title={`${legend[1]}: ${item.lime}%`}
              />
              <div
                className="w-full rounded-md bg-[#222623] transition-all"
                style={{ height: `${dH}px` }}
                title={`${legend[0]}: ${item.dark}%`}
              />
            </div>
            <span className="text-[11px] font-medium text-[#6c7a71] truncate max-w-full">
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  </div>
);

/**
 * Custom Vertical Lollipop-Stem Analytics Chart (Matches Reference "Energy Production" Widget)
 */
export const LollipopMetricChart: React.FC<{
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
  data: Array<{ label: string; value: number; target?: number }>;
  unit?: string;
  testId?: string;
}> = ({ title, subtitle, actionLabel, onAction, data, unit = '', testId }) => {
  const maxVal = Math.max(100, ...data.map((d) => d.value));
  const peakIdx = data.reduce(
    (best, curr, idx) => (curr.value > (data[best]?.value ?? -1) ? idx : best),
    0
  );
  const dotColors = ['#ea8c55', '#5aa1d8', '#8fd13b', '#6d7870', '#ea8c55', '#5aa1d8', '#8fd13b'];

  return (
    <div className="vista-panel rounded-[22px] p-4 flex flex-col justify-between gap-2.5 h-full" data-testid={testId}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-[15px] text-[#18201b]">{title}</h3>
          <p className="text-[11px] text-[#6f7d74] mt-0.5">{subtitle}</p>
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="px-3 py-1 rounded-full border border-[#dce4de] bg-[#f7faf8] hover:bg-[#edf3ee] text-[11px] font-semibold text-[#1e2420] cursor-pointer whitespace-nowrap transition-colors"
          >
            {actionLabel}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3.5 text-[11px] text-[#5e6c63]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#8fd13b]" />
          Tertinggi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#5aa1d8]" />
          Stabil
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#ea8c55]" />
          Perhatian
        </span>
      </div>

      {/* Lollipop Grid Area */}
      <div className="relative pt-5 pb-1">
        {/* Horizontal dashed reference lines */}
        <div className="pointer-events-none absolute inset-x-0 top-5 bottom-8 flex flex-col justify-between">
          {[100, 75, 50, 25, 0].map((tick) => (
            <div key={tick} className="flex items-center gap-2">
              <span className="w-6 text-[10px] font-mono text-[#94a298] tabular-nums text-right">
                {tick}
              </span>
              <div className="flex-1 border-b border-dashed border-[#e7ede8]" />
            </div>
          ))}
        </div>

        {/* Stems & Markers */}
        <div
          className="relative z-10 pl-8 grid gap-2 items-end h-[156px]"
          style={{ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }}
        >
          {data.map((d, idx) => {
            const isPeak = idx === peakIdx;
            const pct = Math.max(12, Math.min(100, Math.round((d.value / maxVal) * 100)));
            const color = isPeak ? '#8fd13b' : dotColors[idx % dotColors.length];
            return (
              <div key={`${d.label}-${idx}`} className="flex flex-col items-center justify-end h-full">
                <div className="relative flex flex-col items-center justify-end w-full h-[126px]">
                  {isPeak && (
                    <div
                      className="absolute inset-x-1 bottom-0 rounded-t-xl pointer-events-none"
                      style={{
                        height: `${pct}%`,
                        background:
                          'linear-gradient(180deg, rgba(143, 209, 59, 0.24) 0%, rgba(143, 209, 59, 0.03) 100%)',
                      }}
                    />
                  )}
                  {isPeak && (
                    <span
                      className="mb-1.5 px-2.5 py-0.5 rounded-full bg-[#1e2420] text-white font-mono text-[11px] font-bold tabular-nums shadow-sm whitespace-nowrap"
                    >
                      {d.value}
                      {unit}
                    </span>
                  )}
                  <span
                    className="w-2.5 h-2.5 rounded-full border-2 border-white shadow-xs shrink-0"
                    style={{ backgroundColor: color }}
                    title={`${d.label}: ${d.value}${unit}`}
                  />
                  <div
                    className="w-[2px] rounded-full"
                    style={{
                      height: `${Math.max(10, pct - 14)}%`,
                      backgroundColor: isPeak ? '#8fd13b' : '#cbd5cd',
                    }}
                  />
                </div>
                <span
                  className={`mt-2 px-2 py-0.5 rounded-full text-[11px] font-semibold truncate max-w-full ${
                    isPeak
                      ? 'bg-[#92d63b] text-[#14200c]'
                      : 'bg-[#f1f5f2] text-[#55635a]'
                  }`}
                >
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
