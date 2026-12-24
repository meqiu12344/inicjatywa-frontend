'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Menu, X, User, UserRound, CalendarDays, Ticket, ChartLine, Heart, Plus, LogIn, Facebook, Instagram, Youtube, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useInitiativeState } from '@/lib/api/initiative';
import { useAdminNotifications } from '@/hooks/useAdminNotifications';
import { usePendingEventsNotifications } from '@/hooks/usePendingEventsNotifications';
import { AdminNotificationBadge } from '@/components/AdminNotificationBadge';
import { PendingEventsBadge } from '@/components/PendingEventsBadge';
import { clsx } from 'clsx';
import Image from 'next/image'

// Katalog organizatorów tymczasowo ukryty w nawigacji — profile pod /organizatorzy/[slug] działają dalej.
const navigation = [
  { name: 'Wydarzenia', href: '/' },
  { name: 'Kalendarz', href: '/kalendarz' },
  { name: 'Mapa', href: '/mapa', prefetch: false },
  { name: 'Newsletter', href: '/newsletter' },
];

function InitiativeLink({ unread, onClick }: { unread: number; onClick?: () => void }) {
  return (
    <Link
      href="/moja-inicjatywa"
      prefetch={false}
      onClick={onClick}
      aria-label="Moja Inicjatywa"
      className={clsx(
        'flex items-center gap-2 px-4 font-medium text-primary-700 hover:bg-primary-50',
        onClick ? 'py-3 text-base rounded-lg' : 'py-2 text-sm',
      )}
    >
      <Heart className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
      Moja Inicjatywa
      {unread > 0 && (
        <span
          title={'Nowe powiadomienia (' + unread + ')'}
          className="ml-auto inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-xs font-semibold text-white"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function AccountLink({ href, icon: Icon, children, onClick, prefetch }: {
  href: string;
  icon: LucideIcon;
  children: string;
  onClick?: () => void;
  prefetch?: boolean;
}) {
  const pathname = usePathname();
  return (
    <Link
      href={href}
      prefetch={prefetch}
      aria-current={pathname === href ? 'page' : undefined}
      onClick={onClick}
      className={clsx(
        'flex items-center gap-2 px-4 font-medium text-primary-700 hover:bg-primary-50 aria-[current=page]:bg-primary-50',
        onClick ? 'py-3 text-base rounded-lg' : 'py-2 text-sm',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {children}
    </Link>
  );
}

function AccountLinks({ isOrganizer, onClick }: { isOrganizer: boolean; onClick?: () => void }) {
  return (
    <>
      <AccountLink href="/profil" icon={UserRound} onClick={onClick}>Mój profil</AccountLink>
      <AccountLink href="/moje-wydarzenia" icon={CalendarDays} onClick={onClick}>Moje wydarzenia</AccountLink>
      {isOrganizer && (
        <AccountLink href="/moje-wydarzenia/statystyki" icon={ChartLine} prefetch={false} onClick={onClick}>
          Centrum Rozwoju Organizatora
        </AccountLink>
      )}
      <AccountLink href="/moje-bilety" icon={Ticket} onClick={onClick}>Moje bilety</AccountLink>
    </>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const mobilePanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const panel = mobilePanel.current;
    const toggle = mobileToggle.current;
    if (!mobileMenuOpen || !panel || !toggle) return;
    const desktop = window.matchMedia('(min-width: 900px)');
    const onResize = () => { if (desktop.matches) setMobileMenuOpen(false); };
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
      .filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileMenuOpen(false);
      } else if (event.key === 'Tab') {
        const items = [toggle, ...controls()];
        const index = items.findIndex(el => el === document.activeElement);
        event.preventDefault();
        items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    (controls()[0] || toggle).focus({ preventScroll: true });
    document.addEventListener('keydown', onKey);
    desktop.addEventListener('change', onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onResize);
      if (!desktop.matches) toggle.focus({ preventScroll: true });
    };
  }, [mobileMenuOpen]);
  const { user, profile, isAuthenticated, isLoading, isOrganizer, isAdmin, canCreateEvent, logout } = useAuth();
  const { notifications: adminNotifications } = useAdminNotifications();
  const { notifications: pendingEventNotifications } = usePendingEventsNotifications();
  const hasAdminBadges = adminNotifications.pending_count > 0 || pendingEventNotifications.pending_count > 0;
  const { data: initiative } = useInitiativeState(true);
  const unread = isAuthenticated && !isLoading ? initiative?.unread ?? 0 : 0;

  return (
    <header className="sticky top-0 z-[1001] bg-white/95 min-[900px]:backdrop-blur-sm border-b border-slate-200">
      <nav className="max-w-7xl 2xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12">
        <div className="flex items-center justify-between h-[var(--ik-nav-height)]">
          {/* Logo */}
          <Link href="/" className="flex items-center shrink-0 transition-transform duration-200 hover:opacity-90 active:scale-95">
            <Image
              src="/images/inicjatywa-logo-granatowe.svg"
              alt="Logo Inicjatywa"
              width={250}
              height={50}
              className="w-auto h-16 min-[400px]:h-20 object-contain"
              priority
            />
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden min-[900px]:flex items-center gap-1 whitespace-nowrap">
            {navigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                prefetch={item.prefetch}
                aria-current={pathname === item.href ? 'page' : undefined}
                className="px-2 xl:px-4 py-3 text-sm font-medium text-slate-600 hover:text-primary-600 hover:bg-primary-50 aria-[current=page]:bg-primary-50 aria-[current=page]:text-primary-700 rounded-lg transition-colors"
              >
                {item.name}
              </Link>
            ))}
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-2">
            {/* Social media links */}
            <div className={clsx('hidden md:max-[900px]:flex items-center gap-1 mr-2', hasAdminBadges ? '2xl:flex' : 'lg:flex')}>
              <a
                href="https://www.facebook.com/inicjatywakatolicka"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 text-[#1877F2] hover:text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="Facebook"
                title="Facebook"
              >
                <Facebook className="w-5 h-5" />
              </a>
              <a
                href="https://www.instagram.com/inicjatywakatolicka/"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 text-[#E4405F] hover:text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="Instagram"
                title="Instagram"
              >
                <Instagram className="w-5 h-5" />
              </a>
              <a
                href="https://www.youtube.com/@inicjatywakatolicka"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 text-[#FF0000] hover:text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="YouTube"
                title="YouTube"
              >
                <Youtube className="w-5 h-5" />
              </a>
            </div>

            {isLoading ? (
              <div className="w-8 h-8 bg-slate-100 rounded-full animate-pulse" />
            ) : isAuthenticated ? (
              <>
                {/* Admin notifications badge - hidden on mobile so the hamburger button stays reachable */}
                {user?.is_staff && (
                  <div className="hidden lg:block max-2xl:[&_.badge-text]:sr-only" title="Nowe wnioski">
                    <AdminNotificationBadge />
                  </div>
                )}

                {/* Pending events badge - hidden on mobile so the hamburger button stays reachable */}
                {user?.is_staff && (
                  <div className="hidden lg:block max-2xl:[&_.badge-text]:sr-only" title="Wydarzenia do zatwierdzenia">
                    <PendingEventsBadge />
                  </div>
                )}

                {/* Add event button - only for organizers/admins */}
                {canCreateEvent && (
                  <Link
                    href="/wydarzenia/dodaj"
                    className="hidden sm:flex btn-primary"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Dodaj wydarzenie</span>
                  </Link>
                )}

                {/* User menu */}
                <div className="relative group">
                  <button
                    type="button"
                    aria-label={user?.first_name || user?.username || 'Menu konta'}
                    className="flex items-center gap-2 p-2 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <div className="relative w-8 h-8 bg-primary-100 rounded-full flex items-center justify-center">
                      <User className="w-4 h-4 text-primary-600" />
                      {unread > 0 && (
                        <span
                          className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-rose-600"
                          title="Nowe powiadomienia w sekcji Moja Inicjatywa"
                        />
                      )}
                    </div>
                    <span className={clsx('hidden max-w-20 truncate text-sm font-medium text-slate-700', hasAdminBadges ? 'xl:block' : 'lg:block')}>
                      {user?.first_name || user?.username}
                    </span>
                  </button>

                  {/* Dropdown */}
                  <div className="absolute right-0 top-full w-72 max-w-[calc(100vw-5rem)] max-h-[calc(100dvh-8rem)] overflow-y-auto bg-white rounded-lg shadow-lg border border-slate-200 py-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-all duration-200">
                    <InitiativeLink unread={unread} />
                    <AccountLinks isOrganizer={isOrganizer} />
                    <Link
                      href="/dla-mediow"
                      prefetch={false}
                      className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      Strefa prasowa
                    </Link>
                    {isOrganizer && (
                      <Link
                        href="/spolecznosc-organizatorow"
                        className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        Społeczność organizatorów
                      </Link>
                    )}
                    {!isOrganizer && (
                      <Link
                        href="/zostan-organizatorem"
                        className="block px-4 py-2 text-sm text-primary-600 hover:bg-primary-50"
                      >
                        Zostań organizatorem
                      </Link>
                    )}
                    {user?.is_staff && (
                      <>
                        <hr className="my-1 border-slate-200" />
                        <Link
                          href="/admin"
                          className="block px-4 py-2 text-sm text-orange-600 hover:bg-orange-50"
                        >
                          Panel admina
                        </Link>
                      </>
                    )}
                    <hr className="my-1 border-slate-200" />
                    <button
                      onClick={() => logout()}
                      className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                    >
                      Wyloguj się
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/logowanie" className="btn-ghost hidden sm:flex">
                  <LogIn className="w-4 h-4" />
                  <span>Zaloguj</span>
                </Link>
                <Link href="/rejestracja?redirect=/wydarzenia/dodaj" className="btn-primary">
                  <span>Dodaj <span className="max-[360px]:sr-only">wydarzenie</span></span>
                </Link>
              </div>
            )}

            {/* Mobile menu button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="min-[900px]:hidden p-3 text-slate-600 hover:bg-slate-100 rounded-lg"
              ref={mobileToggle}
              aria-controls="mobile-navigation"
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

      </nav>

      {/* Mobile menu */}
      <div
        ref={mobilePanel}
        id="mobile-navigation"
        inert={!mobileMenuOpen}
        aria-hidden={!mobileMenuOpen}
        className={clsx(
          'min-[900px]:hidden fixed inset-x-0 bottom-0 top-[var(--ik-nav-height)] z-[1000] overflow-hidden transition-opacity duration-300',
          mobileMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none invisible opacity-0'
        )}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label="Zamknij menu"
          onClick={() => setMobileMenuOpen(false)}
          className="absolute inset-0 z-0 bg-slate-950/35"
        />
        <div
          className={clsx(
            'absolute inset-y-0 right-0 z-10 w-[85vw] max-w-sm overflow-y-auto bg-white p-4 space-y-2 shadow-xl transition-transform duration-300',
            mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
          )}
        >
          {navigation.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              prefetch={item.prefetch}
              aria-current={pathname === item.href ? 'page' : undefined}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-4 py-3 text-base font-medium text-slate-900 hover:bg-slate-50 aria-[current=page]:bg-primary-50 aria-[current=page]:text-primary-700 rounded-lg"
            >
              {item.name}
            </Link>
          ))}

          <hr className="my-4 border-slate-200" />

          {isLoading ? (
            <div className="px-4 py-3">
              <div className="h-4 bg-slate-100 rounded animate-pulse w-32" />
            </div>
          ) : isAuthenticated ? (
            <>
              {canCreateEvent && (
                <Link
                  href="/wydarzenia/dodaj"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-3 text-base font-medium text-primary-600 hover:bg-primary-50 rounded-lg"
                >
                  <Plus className="w-5 h-5" />
                  Dodaj wydarzenie
                </Link>
              )}
              <InitiativeLink unread={unread} onClick={() => setMobileMenuOpen(false)} />
              <AccountLinks isOrganizer={isOrganizer} onClick={() => setMobileMenuOpen(false)} />
              <Link
                href="/dla-mediow"
                prefetch={false}
                onClick={() => setMobileMenuOpen(false)}
                className="block px-4 py-3 text-base text-slate-700 hover:bg-slate-50 rounded-lg"
              >
                Strefa prasowa
              </Link>
              {isOrganizer && (
                <Link
                  href="/spolecznosc-organizatorow"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-4 py-3 text-base text-slate-700 hover:bg-slate-50 rounded-lg"
                >
                  Społeczność organizatorów
                </Link>
              )}
              {!isOrganizer && (
                <Link
                  href="/zostan-organizatorem"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-4 py-3 text-base text-primary-600 hover:bg-primary-50 rounded-lg"
                >
                  Zostań organizatorem
                </Link>
              )}
              {user?.is_staff && (
                <>
                  <Link
                    href="/admin/wnioski-organizatorow"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-base text-orange-600 hover:bg-orange-50 rounded-lg"
                  >
                    Nowe wnioski
                    {adminNotifications.pending_count > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full bg-orange-100 text-xs font-bold">
                        {adminNotifications.pending_count}
                      </span>
                    )}
                  </Link>
                  <Link
                    href="/admin/wydarzenia"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-base text-orange-600 hover:bg-orange-50 rounded-lg"
                  >
                    Wydarzenia do zatwierdzenia
                    {pendingEventNotifications.pending_count > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full bg-orange-100 text-xs font-bold">
                        {pendingEventNotifications.pending_count}
                      </span>
                    )}
                  </Link>
                  <Link
                    href="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-4 py-3 text-base text-orange-600 hover:bg-orange-50 rounded-lg"
                  >
                    Panel admina
                  </Link>
                </>
              )}
              <button
                onClick={() => {
                  logout();
                  setMobileMenuOpen(false);
                }}
                className="w-full text-left px-4 py-3 text-base text-red-600 hover:bg-red-50 rounded-lg"
              >
                Wyloguj się
              </button>
            </>
          ) : (
            <div className="space-y-2 pt-2">
              <Link
                href="/logowanie"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center btn-outline"
              >
                Zaloguj się
              </Link>
              <Link
                href="/rejestracja"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center btn-primary"
              >
                Zarejestruj się
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
