'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Bot,
  CalendarDays,
  ClipboardCheck,
  GraduationCap,
  Home,
  Languages,
  Library,
  LogOut,
  Menu,
  School,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { PortalGroup, UserRole } from '@/types/domain';
import {
  inferPortalFromPathname,
  PORTAL_NAV_ITEMS,
  ROLE_PORTAL_META,
  STUDENT_NAV_ITEMS,
  type NavItem,
} from '@/config/navigation';
import { canAccessPortal } from '@/lib/security/rbac';
import { INITIAL_NOTIFICATIONS } from '@/modules/users/student';
import { ThemeToggle } from './ThemeToggle';

interface ActiveSessionUser {
  userId: string;
  email: string;
  fullName: string;
  roles: UserRole[];
  homeHref: string;
}

const PORTAL_GROUP_BY_HREF: Record<string, PortalGroup> = {
  '/parent': 'parent',
  '/teacher': 'teacher',
  '/principal': 'principal',
  '/curriculum': 'curriculum',
  '/admin': 'admin',
};

function NavIcon({ name }: { name: NavItem['iconName'] }) {
  const props = { size: 17, 'aria-hidden': true as const };
  switch (name) {
    case 'home':
      return <Home {...props} />;
    case 'bot':
      return <Bot {...props} />;
    case 'book':
      return <BookOpen {...props} />;
    case 'clipboard':
      return <ClipboardCheck {...props} />;
    case 'languages':
      return <Languages {...props} />;
    case 'calendar':
      return <CalendarDays {...props} />;
    case 'trending':
      return <TrendingUp {...props} />;
    case 'user':
      return <UserRound {...props} />;
    case 'users':
      return <Users {...props} />;
    case 'graduation':
      return <GraduationCap {...props} />;
    case 'school':
      return <School {...props} />;
    case 'library':
      return <Library {...props} />;
    case 'shield':
      return <ShieldCheck {...props} />;
  }
}

function SidebarNavContent({
  pathname,
  sessionUser,
  onSignOut,
  onNavigate,
}: {
  pathname: string;
  sessionUser: ActiveSessionUser | null;
  onSignOut: () => void;
  onNavigate?: () => void;
}) {
  const showStudentNav = !sessionUser || canAccessPortal(sessionUser.roles, 'student');
  const visiblePortalItems = sessionUser
    ? PORTAL_NAV_ITEMS.filter((item) => {
        const group = PORTAL_GROUP_BY_HREF[item.href];
        return group ? canAccessPortal(sessionUser.roles, group) : true;
      })
    : PORTAL_NAV_ITEMS;

  return (
    <>
      <Link href="/" onClick={onNavigate} className="flex items-center gap-3 px-2 py-1">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#2563eb] to-[#60a5fa] text-lg font-extrabold text-white shadow-sm">
          C
        </span>
        <span>
          <span className="block text-base font-extrabold tracking-tight">
            Chutti Master AI
          </span>
          <span className="block text-[10px] font-semibold tracking-wider text-[var(--muted)]">
            PERSONAL AI TEACHER
          </span>
        </span>
      </Link>

      {showStudentNav ? (
        <nav aria-label="Student workspace">
          <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            Student workspace
          </div>
          <ul className="grid gap-1">
            {STUDENT_NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                      active
                        ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                        : 'text-[var(--muted)] hover:bg-[var(--blue-soft)] hover:text-[var(--text)]'
                    }`}
                  >
                    <NavIcon name={item.iconName} />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      {visiblePortalItems.length > 0 ? (
        <nav aria-label="Role portals">
          <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            {sessionUser ? 'Your Portals' : 'Portals'}
          </div>
          <ul className="grid gap-1">
            {visiblePortalItems.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                      active
                        ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                        : 'text-[var(--muted)] hover:bg-[var(--blue-soft)] hover:text-[var(--text)]'
                    }`}
                  >
                    <NavIcon name={item.iconName} />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <div className="mt-auto space-y-3">
        <div className="rounded-2xl bg-gradient-to-br from-[#1d4ed8] to-[#60a5fa] p-4 text-xs leading-relaxed text-white">
          <div className="mb-1 flex items-center gap-1.5 text-sm font-bold">
            <Sparkles size={14} aria-hidden="true" />
            <span>Keep learning!</span>
          </div>
          Small steps every day create big achievements.
        </div>
        <div className="flex items-center justify-between px-2 text-xs text-[var(--muted)]">
          <span>© 2026 Chutti Master AI</span>
          {sessionUser ? (
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                onSignOut();
              }}
              className="inline-flex items-center gap-1 font-bold text-[var(--red)] hover:underline cursor-pointer"
            >
              <LogOut size={13} aria-hidden="true" />
              Sign out
            </button>
          ) : (
            <Link href="/login" onClick={onNavigate} className="font-bold text-[var(--blue)] hover:underline">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { sectionLabel, pageLabel } = inferPortalFromPathname(pathname);
  const isStandaloneAuth =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/accept-invite';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [sessionUser, setSessionUser] = useState<ActiveSessionUser | null>(null);
  const unreadCount = notifications.filter((n) => n.unread).length;

  useEffect(() => {
    let active = true;
    fetch('/api/v1/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; data?: { authenticated?: boolean; user?: ActiveSessionUser | null } } | null) => {
        if (!active) return;
        if (json?.ok && json.data?.authenticated && json.data.user) {
          setSessionUser(json.data.user);
          fetch('/api/v1/notifications', { cache: 'no-store' })
            .then((nRes) => (nRes.ok ? nRes.json() : null))
            .then((nJson: { ok?: boolean; data?: { items?: typeof INITIAL_NOTIFICATIONS } } | null) => {
              if (active && nJson?.ok && Array.isArray(nJson.data?.items)) {
                setNotifications(nJson.data.items);
              }
            })
            .catch(() => undefined);
        } else {
          setSessionUser(null);
        }
      })
      .catch(() => {
        if (active) setSessionUser(null);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleSignOut() {
    await fetch('/api/v1/auth/logout', { method: 'POST' });
    setSessionUser(null);
    setNotifications(INITIAL_NOTIFICATIONS);
    router.push('/login');
    router.refresh();
  }

  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const popoverId = useId();
  const drawerId = useId();

  useEffect(() => {
    const drawer = drawerRef.current;
    const sheet = sheetRef.current;
    if (!drawer || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 320);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && drawer.open) {
          drawer.close();
          setDrawerOpen(false);
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] },
    );
    observer.observe(sheet);
    return () => observer.disconnect();
  }, []);

  async function openDrawer() {
    const drawer = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!drawer || !scroller) return;

    if (!drawer.open) {
      drawer.showModal();
    }
    setDrawerOpen(true);
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' as ScrollBehavior });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    scroller.scrollTo({ left: 0, behavior: 'auto' });
  }

  function closeDrawer() {
    const drawer = drawerRef.current;
    const scroller = scrollerRef.current;
    if (!drawer || !scroller) return;
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      scroller.offsetWidth === 0
    ) {
      drawer.close();
      setDrawerOpen(false);
      return;
    }
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
  }

  function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    if (sessionUser) {
      fetch('/api/v1/notifications', { method: 'POST' }).catch(() => undefined);
    }
  }

  if (isStandaloneAuth) {
    return (
      <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
        <a href="#main-content" className="visually-hidden skip-link">
          Skip to main content
        </a>
        <header className="flex h-16 items-center justify-between border-b border-[var(--line)] bg-[var(--surface)] px-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 font-extrabold">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#2563eb] to-[#60a5fa] text-white">
              C
            </span>
            <span>Chutti Master AI</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/student"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line)] bg-[var(--blue-soft)] px-3.5 text-xs font-bold text-[var(--blue)]"
            >
              Student Demo
            </Link>
          </div>
        </header>
        <main id="main-content">{children}</main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="visually-hidden skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col gap-5 border-r border-[var(--line)] bg-[var(--surface)] px-4 py-6 lg:flex">
        <SidebarNavContent pathname={pathname} sessionUser={sessionUser} onSignOut={handleSignOut} />
      </aside>

      {/* Mobile/Tablet Swipeable <dialog> Drawer */}
      <dialog
        ref={drawerRef}
        id={drawerId}
        aria-label="Navigation menu"
        onClose={() => setDrawerOpen(false)}
        onCancel={(e) => {
          if (e.cancelable) {
            e.preventDefault();
            closeDrawer();
          }
        }}
        onClick={(e) => {
          if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
            closeDrawer();
          }
        }}
        className="cm-drawer"
      >
        <div ref={scrollerRef} className="cm-drawer-scroller">
          <aside ref={sheetRef} className="cm-drawer-sheet">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Navigation
              </span>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close navigation menu"
                autoFocus
                className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-[var(--bg)] text-[var(--text)] cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>
            <SidebarNavContent
              pathname={pathname}
              sessionUser={sessionUser}
              onSignOut={handleSignOut}
              onNavigate={closeDrawer}
            />
          </aside>
        </div>
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={openDrawer}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls={drawerId}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] lg:hidden cursor-pointer"
            >
              <Menu size={18} />
            </button>
            <div className="truncate text-xs text-[var(--muted)] sm:text-sm">
              <span>{sectionLabel}</span>
              <span aria-hidden="true" className="mx-1.5">/</span>
              <strong className="text-[var(--text)]">{pageLabel}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />

            <button
              type="button"
              popoverTarget={popoverId}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--blue-soft)] cursor-pointer"
            >
              <Bell size={17} />
              {unreadCount > 0 ? (
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[var(--blue)]" />
              ) : null}
            </button>

            <div
              id={popoverId}
              popover="auto"
              className="cm-popover cm-popover-anchored"
              aria-label="Notifications"
            >
              <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
                <span className="text-sm font-bold">Notifications</span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs font-bold text-[var(--blue)] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                ) : (
                  <span className="text-xs text-[var(--muted)]">All caught up</span>
                )}
              </div>
              <ul className="divide-y divide-[var(--line)]">
                {notifications.map((n) => (
                  <li key={n.id} className="px-4 py-3 text-xs">
                    {n.href ? (
                      <Link
                        href={n.href}
                        onClick={() => {
                          const el = document.getElementById(popoverId) as
                            | (HTMLElement & { hidePopover?: () => void })
                            | null;
                          el?.hidePopover?.();
                        }}
                        className="block hover:opacity-85"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-[var(--text)]">{n.title}</span>
                          <span className="shrink-0 text-[11px] text-[var(--muted)]">{n.timeLabel}</span>
                        </div>
                        <p className="mt-1 text-[var(--muted)]">{n.detail}</p>
                      </Link>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-[var(--text)]">{n.title}</span>
                          <span className="shrink-0 text-[11px] text-[var(--muted)]">{n.timeLabel}</span>
                        </div>
                        <p className="mt-1 text-[var(--muted)]">{n.detail}</p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {sessionUser ? (
              <Link
                href={sessionUser.homeHref}
                aria-label={`${sessionUser.fullName} (${ROLE_PORTAL_META[sessionUser.roles[0]]?.label ?? 'Member'})`}
                title={`${sessionUser.fullName} · ${ROLE_PORTAL_META[sessionUser.roles[0]]?.label ?? 'Member'}`}
                className="grid h-10 w-10 place-items-center rounded-full bg-[var(--blue-badge)] text-xs font-extrabold text-[var(--blue)]"
              >
                {sessionUser.fullName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex min-h-10 items-center rounded-xl bg-[var(--blue)] px-3.5 text-xs font-bold text-white hover:opacity-95"
              >
                Sign in
              </Link>
            )}
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-24 sm:px-8 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      {!sessionUser || canAccessPortal(sessionUser.roles, 'student') ? (
        <nav
          aria-label="Quick student navigation"
          className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-[var(--line)] bg-[var(--surface)] px-1 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:hidden"
        >
          {STUDENT_NAV_ITEMS.slice(0, 5).map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-w-14 flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-semibold ${
                  active ? 'text-[var(--blue)]' : 'text-[var(--muted)]'
                }`}
              >
                <NavIcon name={item.iconName} />
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}
