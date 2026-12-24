import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bot,
  Calculator,
  CheckSquare,
  ChevronDown,
  Home,
  LayoutDashboard,
  Menu,
  Scale,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { Logo } from './Logo';
import { StatusBadge } from './StatusBadge';
import { EmptyState, ErrorPanel, PageSkeleton } from './LoadingState';
import { useProfile } from '../context/ProfileContext';

const NAV_GROUPS = [
  {
    heading: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/onboarding', label: 'Financial Profile', icon: UserCog },
    ],
  },
  {
    heading: 'Analysis & Strategy',
    items: [
      { to: '/diagnostics', label: 'Health Diagnostics', icon: Activity },
      { to: '/optimizer', label: 'Debt Optimizer', icon: Scale },
      { to: '/simulator', label: 'What-If Simulator', icon: Calculator },
    ],
  },
  {
    heading: 'Execution',
    items: [
      { to: '/action-plan', label: 'Action Plan', icon: CheckSquare },
      { to: '/assistant', label: 'AI Assistant', icon: Bot },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/onboarding': 'Financial Profile',
  '/diagnostics': 'Health Diagnostics',
  '/optimizer': 'Debt Optimizer',
  '/simulator': 'What-If Simulator',
  '/action-plan': 'Action Plan',
  '/assistant': 'AI Assistant',
};

export const Layout: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchingDemo, setSwitchingDemo] = useState(false);
  const {
    profiles,
    activeProfile,
    loading,
    error,
    refreshProfiles,
    selectProfile,
    loadDemoProfile,
  } = useProfile();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLoadDemo = async () => {
    setSwitchingDemo(true);
    try {
      await loadDemoProfile();
    } finally {
      setSwitchingDemo(false);
    }
  };

  const currentSection = ROUTE_TITLES[location.pathname] ?? 'Workspace';

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        {/* Matches top utility bar h-16 for clean horizontal hairline alignment */}
        <div className="flex h-16 items-center justify-between border-b border-[#E4EAF1] px-5">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('/');
            }}
            className="text-left rounded-lg focus:outline-none cursor-pointer"
          >
            <Logo />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0B1F3A] cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-4 space-y-5 px-3.5" aria-label="Primary navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors ${
                        isActive
                          ? 'bg-teal-50/90 text-[#0F766E] font-semibold ring-1 ring-inset ring-teal-200/70'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-[#0B1F3A]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#0F766E]"
                          />
                        )}
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-colors ${
                            isActive
                              ? 'text-[#0F766E]'
                              : 'text-slate-400 group-hover:text-slate-600'
                          }`}
                          strokeWidth={isActive ? 2.25 : 1.9}
                        />
                        <span className="truncate">{label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="border-t border-[#E4EAF1] p-4 space-y-2.5">
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E4EAF1] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Local Privacy First</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
            Prototype uses synthetic or user-entered figures. Never enter PAN, Aadhaar, or bank
            credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            navigate('/');
          }}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-[#0B1F3A] transition-colors cursor-pointer"
        >
          <Home className="h-3.5 w-3.5" />
          Back to Landing Page
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F8FA] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E4EAF1] z-30">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#0B1F3A]/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top utility bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#E4EAF1] bg-white/95 backdrop-blur px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden xl:flex items-center gap-2.5 pr-3 border-r border-slate-200">
              <span className="text-xs font-semibold text-slate-400">FinSight</span>
              <span className="text-slate-300">/</span>
              <span className="text-xs font-semibold text-[#0B1F3A]">{currentSection}</span>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:inline text-xs font-medium text-slate-500">
                Profile:
              </span>
              <div className="relative">
                <select
                  aria-label="Switch active financial profile"
                  value={activeProfile?.id ?? ''}
                  disabled={profiles.length === 0}
                  onChange={(e) => selectProfile(Number(e.target.value))}
                  className="appearance-none rounded-xl border border-[#D5DDE7] bg-[#F8FAFC] py-1.5 pl-3 pr-8 text-xs sm:text-sm font-semibold text-[#0B1F3A] hover:border-slate-300 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-teal-100 cursor-pointer disabled:opacity-60 max-w-[180px] sm:max-w-[240px] truncate"
                >
                  {profiles.length === 0 ? (
                    <option value="">No profile</option>
                  ) : (
                    profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.is_demo ? ' (Demo)' : ''}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              </div>
              {activeProfile?.is_demo && (
                <span className="hidden sm:inline-flex">
                  <StatusBadge variant="demo" label="Synthetic Demo" />
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeProfile && !activeProfile.is_demo && (
              <button
                type="button"
                onClick={handleLoadDemo}
                disabled={switchingDemo}
                className="hidden sm:inline-flex btn-secondary py-1.5 px-3 text-xs"
              >
                {switchingDemo ? 'Loading…' : 'Load Rahul Demo'}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/onboarding')}
              className="btn-navy py-1.5 px-3 text-xs"
            >
              Edit Profile
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {loading && !activeProfile ? (
            <PageSkeleton />
          ) : error && !activeProfile ? (
            <ErrorPanel
              title="Cannot reach FinSight backend"
              message={error}
              onRetry={() => void refreshProfiles()}
            />
          ) : !activeProfile && location.pathname !== '/onboarding' ? (
            <EmptyState
              title="No active financial profile"
              description="Load Rahul Sharma’s synthetic demo profile or enter your own cash flow and accounts to begin."
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    className="btn-primary"
                  >
                    Load Rahul Sharma Demo
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/onboarding')}
                    className="btn-secondary"
                  >
                    Create Profile
                  </button>
                </div>
              }
            />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
};
