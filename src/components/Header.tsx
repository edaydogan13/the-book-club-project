import React, { useState, useEffect, useRef } from 'react';
import { Member, AuthUser, PageView } from '../types';
import { Language, TRANSLATIONS } from '../translations';
import { getToggleLanguageAriaLabel } from '../utils/translator';
import { Globe, Lock, ShieldCheck, UserCheck, RefreshCw, AlertCircle, Menu, X, Mail } from 'lucide-react';

interface HeaderProps {
  currentView: PageView;
  onNavigate: (view: PageView) => void;
  onOpenNewsletter: () => void;
  onOpenAdmin: () => void;
  isAdmin: boolean;
  currentUser: AuthUser | null;
  language: Language;
  onToggleLanguage: () => void;
  members: Member[];
  selectedMemberId: string;
  onSelectMember: (id: string) => void;
  brandName?: string;
  syncStatus?: 'synced' | 'syncing' | 'error';
  onManualSync?: () => void;
  onOpenWorkspace?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  onOpenNewsletter,
  onOpenAdmin,
  currentUser,
  language,
  onToggleLanguage,
  brandName,
  syncStatus = 'synced',
  onManualSync,
  onOpenWorkspace,
}) => {
  const t = TRANSLATIONS[language];
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileNavRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileNavOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (mobileNavRef.current && !mobileNavRef.current.contains(e.target as Node)) {
        setMobileNavOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [mobileNavOpen]);

  const handleMobileNavigate = (view: PageView) => {
    setMobileNavOpen(false);
    onNavigate(view);
  };

  const syncLabel =
    syncStatus === 'syncing'
      ? language === 'en'
        ? 'Saving...'
        : 'Kaydediliyor...'
      : syncStatus === 'error'
      ? language === 'en'
        ? 'Retry sync'
        : 'Tekrar dene'
      : language === 'en'
      ? 'Synced'
      : 'Eşitlendi';

  return (
    <header className="sticky top-0 z-40 bg-[#FBFBFA]/90 backdrop-blur-md border-b border-stone-200">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 lg:px-6 xl:px-8">
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 xl:gap-4 h-14 sm:h-20 min-w-0">
          {/* Zone 1: Mobile menu toggle (below md) + Single text element wordmark */}
          <div ref={mobileNavRef} className="relative flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-primary-nav"
              aria-label={language === 'en' ? 'Toggle navigation menu' : 'Gezinme menüsünü aç/kapat'}
              className="md:hidden p-1.5 rounded-lg text-stone-700 hover:text-stone-900 hover:bg-stone-100 border border-stone-200 transition-colors shrink-0 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleMobileNavigate('home')}
              className="font-serif text-[15px] sm:text-xl lg:text-2xl xl:text-3xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 hover:opacity-85 transition-opacity cursor-pointer"
            >
              <span lang="en">{brandName || t.brand}</span>
            </button>

            {mobileNavOpen && (
              <nav
                id="mobile-primary-nav"
                aria-label={language === 'en' ? 'Mobile navigation' : 'Mobil gezinme'}
                className="md:hidden absolute left-0 top-full mt-2 w-56 bg-[#FBFBFA] border border-stone-200 rounded-xl shadow-lg py-1.5 z-50"
              >
                <button
                  type="button"
                  onClick={() => handleMobileNavigate('home')}
                  className={`w-full text-left px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    currentView === 'home'
                      ? 'bg-stone-100 text-stone-950 font-semibold'
                      : 'text-stone-700 hover:bg-stone-50 hover:text-stone-950'
                  }`}
                >
                  {t.navBookshelf}
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileNavigate('book-of-month')}
                  className={`w-full text-left px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    currentView === 'book-of-month'
                      ? 'bg-stone-100 text-stone-950 font-semibold'
                      : 'text-stone-700 hover:bg-stone-50 hover:text-stone-950'
                  }`}
                >
                  {t.navBookOfMonth}
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileNavigate('members')}
                  className={`w-full text-left px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    currentView === 'members'
                      ? 'bg-stone-100 text-stone-950 font-semibold'
                      : 'text-stone-700 hover:bg-stone-50 hover:text-stone-950'
                  }`}
                >
                  {t.navMembers}
                </button>
              </nav>
            )}
          </div>

          {/* Zone 2: 3 clean single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-3 lg:gap-5 xl:gap-7 text-[11px] lg:text-xs font-medium text-stone-600 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className={`hover:text-stone-900 transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                currentView === 'home' ? 'text-stone-950 font-semibold border-b-2 border-stone-900' : ''
              }`}
            >
              {t.navBookshelf}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('book-of-month')}
              className={`hover:text-stone-900 transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                currentView === 'book-of-month' ? 'text-stone-950 font-semibold border-b-2 border-stone-900' : ''
              }`}
            >
              {t.navBookOfMonth}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className={`hover:text-stone-900 transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                currentView === 'members' ? 'text-stone-950 font-semibold border-b-2 border-stone-900' : ''
              }`}
            >
              {t.navMembers}
            </button>
          </nav>

          {/* Zone 3: Authentication, Language toggle & Primary Action */}
          <div className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
            {/* Cloud Sync Status Indicator */}
            {syncStatus === 'syncing' ? (
              <div
                className="flex items-center gap-1.5 px-1.5 sm:px-2 py-1 text-[11px] font-mono text-amber-800 bg-amber-50/80 rounded-lg border border-amber-200"
                title={language === 'en' ? 'Synchronizing with salon backend...' : 'Salon sunucusuyla eşitleniyor...'}
                aria-label={syncLabel}
              >
                <RefreshCw className="w-3 h-3 animate-spin text-amber-700" />
                <span className="hidden xl:inline">{syncLabel}</span>
              </div>
            ) : syncStatus === 'error' ? (
              <button
                type="button"
                onClick={onManualSync}
                className="flex items-center gap-1.5 px-1.5 sm:px-2 py-1 text-[11px] font-mono text-[#BF360C] bg-red-50 hover:bg-red-100 rounded-lg border border-red-200 transition-colors cursor-pointer"
                title={language === 'en' ? 'Sync error. Click to retry.' : 'Eşitleme hatası. Tekrar denemek için tıklayın.'}
                aria-label={syncLabel}
              >
                <AlertCircle className="w-3 h-3 text-[#BF360C]" />
                <span className="hidden xl:inline">{language === 'en' ? 'Retry' : 'Tekrar dene'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onManualSync}
                className="hidden md:flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono text-stone-500 hover:text-stone-800 rounded-lg transition-colors cursor-pointer"
                title={language === 'en' ? 'Salon data synchronized across sessions. Click to check for updates.' : 'Salon verileri oturumlar arasında güncel. Yenilemek için tıklayın.'}
                aria-label={syncLabel}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline text-[10px] uppercase tracking-wider">{syncLabel}</span>
              </button>
            )}

            {/* User / Member / Admin Login Button */}
            <button
              type="button"
              onClick={onOpenAdmin}
              className={`flex items-center gap-1.5 px-1.5 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors border cursor-pointer ${
                currentUser?.role === 'admin'
                  ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-300 shadow-xs'
                  : currentUser?.role === 'member'
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-300 shadow-xs'
                  : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-200'
              }`}
              title={
                currentUser
                  ? `${t.authLoggedInAs} ${currentUser.displayName} (${currentUser.role === 'admin' ? t.authAdminBadge : t.authMemberBadge})`
                  : t.authLogin
              }
              aria-label={currentUser ? currentUser.displayName : t.authLogin}
            >
              {currentUser?.role === 'admin' ? (
                <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
              ) : currentUser?.role === 'member' ? (
                currentUser.avatarUrl ? (
                  <img src={currentUser.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                )
              ) : (
                <Lock className="w-3.5 h-3.5 text-stone-500" />
              )}
              <span className="font-mono text-[11px] hidden lg:inline max-w-[100px] xl:max-w-[120px] truncate">
                {currentUser
                  ? `${currentUser.displayName.split(' ')[0]} (${currentUser.role === 'admin' ? t.authAdminBadge : t.authMemberBadge})`
                  : t.authLogin}
              </span>
            </button>

            {/* TR / EN Language Toggle */}
            <button
              type="button"
              onClick={onToggleLanguage}
              className="flex items-center gap-1 px-1.5 sm:px-2 lg:px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 transition-colors border border-stone-200 cursor-pointer"
              title="Toggle TR / EN"
              aria-label={getToggleLanguageAriaLabel(language)}
            >
              <Globe className="w-3.5 h-3.5 text-stone-500 hidden lg:inline" />
              <span className="font-mono text-[10px] sm:text-xs">{language === 'en' ? 'TR' : 'EN'}</span>
            </button>

            {/* Google Workspace & Firebase Hub button */}
            {onOpenWorkspace && (
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 lg:px-3 py-1.5 sm:py-2 text-[10px] sm:text-[11px] lg:text-xs font-medium text-stone-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
                title={language === 'en' ? 'Gmail & Google Forms Hub' : 'Gmail ve Google Forms Merkezi'}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse hidden sm:inline-block" />
                <span className="font-semibold text-[#C45B38]">
                  {language === 'en' ? 'Workspace' : 'Çalışma Alanı'}
                </span>
              </button>
            )}

            {/* "Sign up for our newsletter" primary button */}
            <button
              type="button"
              onClick={onOpenNewsletter}
              aria-label={t.btnNewsletter}
              title={t.btnNewsletter}
              className="inline-flex items-center gap-1.5 px-2 sm:px-3 xl:px-4 py-1.5 sm:py-2 text-[10px] sm:text-xs font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 shrink-0 xl:hidden" aria-hidden="true" />
              <span className="hidden xl:inline">{t.btnNewsletter}</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

