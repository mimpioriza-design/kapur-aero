import React, { useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Camera,
  ClipboardCheck,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Menu,
  MonitorPlay,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { School, UserProfile, UserRole } from '../types';

export interface NavItem {
  id: string;
  label: string;
  section?: string;
  icon: React.ReactNode;
}

interface VistaShellProps {
  user: UserProfile;
  school: School;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  windowTitle: string;
  onLogout: () => void;
  onUpdateAvatar?: (dataUrl: string) => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Admin Multi-Sekolah',
  kepala_sekolah: 'Kepala Sekolah',
  guru: 'Guru (User)',
  siswa: 'Siswa CBT',
};

export const VistaShell: React.FC<VistaShellProps> = ({
  user,
  school,
  navItems,
  activeTab,
  onSelectTab,
  windowTitle,
  onLogout,
  onUpdateAvatar,
  headerAction,
  children,
}) => {
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const initials = user.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const groupedNav = navItems.reduce<Array<{ section: string; items: NavItem[] }>>((acc, item) => {
    const sec = item.section || 'Menu Utama';
    const existing = acc.find((g) => g.section === sec);
    if (existing) {
      existing.items.push(item);
    } else {
      acc.push({ section: sec, items: [item] });
    }
    return acc;
  }, []);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setAvatarFailed(false);
        onUpdateAvatar?.(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="vista-desktop min-h-screen lg:h-screen lg:overflow-hidden flex flex-col overflow-x-hidden p-2 sm:p-4 lg:p-5">
      {/* Main Floating Bright Airy Sage-White App Frame */}
      <div className="vista-window flex-1 min-h-0 rounded-[28px] flex overflow-hidden relative">
        {/* Left Matte Charcoal Rail (Matches Reference Dark Dock Rail) */}
        <aside className="vista-sidebar hidden lg:flex w-64 shrink-0 m-3 mr-0 rounded-[22px] flex-col justify-between p-4 overflow-y-auto no-print">
          <div className="space-y-6">
            {/* Clean Minimalist Brand Mark with Botanical Lime Spark */}
            <div className="flex items-center gap-3 px-2 pt-1">
              <div className="w-9 h-9 rounded-xl bg-[#131513] border border-[#a3e635]/35 text-[#a3e635] flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="font-display font-bold text-base tracking-tight text-white block leading-none">
                  KapurAero
                </span>
                <span className="text-[11px] text-[#98a39b] block mt-1 truncate">
                  {user.role === 'admin'
                    ? `Lintas Sekolah · TA ${school.academicYear}`
                    : `${school.schoolCode} · TA ${school.academicYear}`}
                </span>
              </div>
            </div>

            {/* Grouped Navigation */}
            <nav aria-label="Navigasi utama" className="space-y-5">
              {groupedNav.map((group) => (
                <div key={group.section} className="space-y-1.5">
                  <p className="px-3 text-[11px] font-medium text-[#7e8a82]">
                    {group.section}
                  </p>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectTab(item.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-left transition-all cursor-pointer whitespace-nowrap ${
                            isActive
                              ? 'bg-white/[0.14] text-white border border-white/[0.12] shadow-sm'
                              : 'text-[#a2ada5] hover:text-white hover:bg-white/[0.06] border border-transparent'
                          }`}
                        >
                          <span className={`shrink-0 ${isActive ? 'text-[#a3e635]' : 'text-[#89958c]'}`}>
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>

          {/* Bottom User Compact Card & Logout */}
          <div className="pt-4 mt-4 border-t border-white/[0.08] space-y-2.5">
            <div className="flex items-center gap-2.5 px-2">
              <div className="w-9 h-9 rounded-xl overflow-hidden border border-white/15 bg-white/10 shrink-0 flex items-center justify-center">
                {user.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <span className="font-display font-bold text-xs text-white">{initials}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display font-semibold text-xs text-white truncate">
                  {user.displayName}
                </p>
                <p className="text-[11px] text-[#98a39b] truncate">
                  {ROLE_LABEL[user.role]}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-white px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar Akun</span>
            </button>
          </div>
        </aside>

        {/* Right Side: Clean Minimal Bright Top Bar + Scrollable Viewport */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <header className="vista-titlebar px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 no-print shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                aria-label="Buka navigasi menu"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                className="lg:hidden vista-chrome-btn p-2 rounded-xl cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-lg sm:text-xl tracking-tight text-[#18201b] truncate">
                  {windowTitle}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 relative">
              {headerAction}

              {user.role !== 'admin' && (
                <span className="hidden md:inline text-xs font-medium text-[#5e6c63] truncate max-w-[220px]">
                  {school.name}
                </span>
              )}

              {/* Circular User Portrait Button */}
              <button
                type="button"
                aria-label="Buka profil dan ganti foto"
                aria-expanded={profileOpen}
                onClick={() => setProfileOpen((prev) => !prev)}
                className="w-10 h-10 rounded-full overflow-hidden border-2 border-white shadow-sm hover:border-[#8fd13b] bg-[#e5ece6] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                title={`${user.displayName} (@${user.username})`}
              >
                {user.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={`Avatar ${user.displayName}`}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <span className="font-display font-bold text-xs text-[#18201b]">{initials}</span>
                )}
              </button>

              {/* Profile & Photo Upload Popover (Bright Crisp White) */}
              {profileOpen && (
                <div
                  role="dialog"
                  aria-label="Menu Profil Pengguna"
                  className="absolute right-0 top-12 z-50 w-72 rounded-2xl bg-white border border-[#dfe7e0] shadow-xl p-4 space-y-3.5"
                >
                  <div className="flex items-center gap-3 pb-3 border-b border-[#e8efe9]">
                    <div className="w-12 h-12 rounded-full overflow-hidden border border-[#d7e1d9] bg-[#eef3ef] shrink-0 flex items-center justify-center">
                      {user.avatarUrl && !avatarFailed ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <span className="font-display font-bold text-sm text-[#18201b]">{initials}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-sm text-[#18201b] truncate">
                        {user.displayName}
                      </p>
                      <p className="font-mono text-xs text-[#4d7c0f] font-semibold truncate">@{user.username}</p>
                      <p className="text-[11px] text-[#6d7b72] truncate">{ROLE_LABEL[user.role]}</p>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-[#5d6b62]">
                    {user.role === 'admin' ? (
                      <div className="flex justify-between">
                        <span>Cakupan</span>
                        <span className="text-[#18201b] font-medium">Semua Sekolah</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span>Sekolah</span>
                          <span className="text-[#18201b] font-medium truncate max-w-[160px]">{school.name}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>NPSN</span>
                          <span className="font-mono text-[#18201b]">{school.npsn}</span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="space-y-2 pt-1">
                    {onUpdateAvatar && (
                      <>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={handleAvatarUpload}
                        />
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          className="w-full vista-btn-secondary py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Ganti Foto Profil</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="w-full vista-btn-danger py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Ganti Akun / Keluar</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </header>

          {/* Main Inner Content Viewport */}
          <main className="flex-1 vista-surface overflow-y-auto px-4 sm:px-6 pb-6 pt-2.5 min-w-0">
            {children}
          </main>
        </div>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex no-print">
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-50 w-72 max-w-[85vw] bg-[#1e201e] border-r border-white/10 flex flex-col justify-between p-4 overflow-y-auto">
              <div className="space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full overflow-hidden border border-white/15 shrink-0">
                      {user.avatarUrl && !avatarFailed ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full bg-white/10 flex items-center justify-center text-xs font-bold text-white">
                          {initials}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm text-white truncate">
                        {user.displayName}
                      </p>
                      <p className="text-xs text-[#9b9198] truncate">
                        {ROLE_LABEL[user.role]}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Tutup menu"
                    onClick={() => setMobileNavOpen(false)}
                    className="vista-chrome-btn p-1.5 rounded-lg text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <nav aria-label="Navigasi seluler" className="space-y-4">
                  {groupedNav.map((group) => (
                    <div key={group.section} className="space-y-1">
                      <p className="px-2 text-[11px] font-medium text-[#7e757c]">
                        {group.section}
                      </p>
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectTab(item.id);
                            setMobileNavOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-left cursor-pointer ${
                            activeTab === item.id
                              ? 'bg-white/[0.14] text-white border border-white/15'
                              : 'text-[#a39aa0] hover:bg-white/[0.06]'
                          }`}
                        >
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </nav>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onLogout();
                }}
                className="mt-4 vista-btn-secondary px-3 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar Akun</span>
              </button>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
};

export const NavIcons = {
  LayoutGrid,
  BookOpen,
  FileText,
  FileSpreadsheet,
  ClipboardCheck,
  MonitorPlay,
  Users,
  Building2,
  ShieldCheck,
  GraduationCap,
  BarChart3,
  Database,
  Download,
  Trophy,
};
