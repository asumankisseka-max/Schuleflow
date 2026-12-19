import { useState } from 'react';
import {
  Award,
  BookOpenCheck,
  CalendarCheck,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IdCard,
  KeyRound,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { getModuleForTab, isModuleEnabledInList } from '../modules/registry';
import type { GlobalRole, SchoolSettings, UserAccount, UserRole, WorkspaceTab } from '../types';
import { canAccessTab, normalizeUserRole, ROLE_DISPLAY_NAMES } from '../utils/rbac';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  currentUser: UserAccount;
  globalRole: GlobalRole;
  activeTab: WorkspaceTab;
  enabledModules?: string[];
  hasActiveExam?: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  settings: SchoolSettings;
  schoolCode?: string;
  pendingApprovalCount: number;
  returnedCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onChangePassword?: () => void;
  onLogout: () => void;
}

interface SidebarNavEntry {
  id: string;
  label: string;
  targetTab: WorkspaceTab;
  matches: WorkspaceTab[];
  icon: typeof LayoutDashboard;
  badge: number | null;
}

function buildSidebarEntries(
  role: UserRole,
  globalRole: GlobalRole,
  hasActiveExam: boolean,
  pendingApprovalCount: number,
  returnedCount: number,
  enabledModules?: string[]
): SidebarNavEntry[] {
  const can = (tab: WorkspaceTab) => {
    if (!canAccessTab(role, tab, globalRole)) return false;
    const mod = getModuleForTab(tab);
    return mod ? isModuleEnabledInList(mod.key, enabledModules) : true;
  };
  const items: SidebarNavEntry[] = [];

  if (can('dashboard')) {
    items.push({
      id: 'overview',
      label: 'Overview',
      targetTab: 'dashboard',
      matches: ['dashboard'],
      icon: LayoutDashboard,
      badge: null,
    });
  }

  if (can('marks-entry')) {
    items.push({
      id: 'marks-entry',
      label: 'Enter Marks',
      targetTab: 'marks-entry',
      matches: ['marks-entry'],
      icon: FileSpreadsheet,
      badge: returnedCount > 0 ? returnedCount : null,
    });
  }

  if (can('marksheets') || can('examinations')) {
    const targetTab: WorkspaceTab =
      !hasActiveExam && can('examinations')
        ? 'examinations'
        : can('marksheets')
          ? 'marksheets'
          : 'examinations';
    items.push({
      id: 'exams-review',
      label:
        can('marksheets') && can('examinations')
          ? 'Exams & Submissions'
          : can('examinations')
            ? 'Exams'
            : 'Submissions',
      targetTab,
      matches: ['marksheets', 'examinations'],
      icon: ClipboardCheck,
      badge: pendingApprovalCount > 0 ? pendingApprovalCount : null,
    });
  }

  if (can('reports') || can('results-analysis')) {
    items.push({
      id: 'results-reports',
      label:
        can('reports') && can('results-analysis')
          ? 'Results & Reports'
          : can('reports')
            ? 'Report Cards'
            : 'Results',
      targetTab: can('reports') ? 'reports' : 'results-analysis',
      matches: ['reports', 'results-analysis'],
      icon: FileText,
      badge: null,
    });
  }

  if (can('students')) {
    items.push({
      id: 'students',
      label: 'Students',
      targetTab: 'students',
      matches: ['students', 'academic-history'],
      icon: Users,
      badge: null,
    });
  }

  if (can('classes') || can('subjects')) {
    items.push({
      id: 'classes-subjects',
      label:
        can('classes') && can('subjects')
          ? 'Classes & Subjects'
          : can('classes')
            ? 'Classes'
            : 'Subjects',
      targetTab: can('classes') ? 'classes' : 'subjects',
      matches: ['classes', 'subjects'],
      icon: GraduationCap,
      badge: null,
    });
  }

  if (can('users') || can('teachers')) {
    const hasUsers = can('users');
    items.push({
      id: 'staff',
      label: hasUsers ? 'Staff' : 'Teachers',
      targetTab: hasUsers ? 'users' : 'teachers',
      matches: ['users', 'teachers'],
      icon: hasUsers ? Shield : Award,
      badge: null,
    });
  }

  if (can('attendance')) {
    items.push({
      id: 'attendance',
      label: 'Attendance',
      targetTab: 'attendance',
      matches: ['attendance'],
      icon: CalendarCheck,
      badge: null,
    });
  }

  if (can('fees')) {
    items.push({
      id: 'fees',
      label: 'School Fees',
      targetTab: 'fees',
      matches: ['fees'],
      icon: Wallet,
      badge: null,
    });
  }

  if (can('admissions')) {
    items.push({
      id: 'admissions',
      label: 'Admissions',
      targetTab: 'admissions',
      matches: ['admissions'],
      icon: UserPlus,
      badge: null,
    });
  }

  if (can('settings') || can('billing')) {
    const hasSettings = can('settings');
    const hasBilling = can('billing');
    items.push({
      id: 'settings-billing',
      label:
        hasSettings && hasBilling
          ? 'Settings & Subscription'
          : hasSettings
            ? 'Settings'
            : 'School Subscription',
      targetTab: hasSettings ? 'settings' : 'billing',
      matches: ['settings', 'billing'],
      icon: hasSettings ? Settings : CreditCard,
      badge: null,
    });
  }

  return items;
}

function buildIdAndParentEntries(
  role: UserRole,
  globalRole: GlobalRole,
  enabledModules?: string[]
): SidebarNavEntry[] {
  const can = (tab: WorkspaceTab) => {
    if (!canAccessTab(role, tab, globalRole)) return false;
    const mod = getModuleForTab(tab);
    return mod ? isModuleEnabledInList(mod.key, enabledModules) : true;
  };
  const items: SidebarNavEntry[] = [];

  if (can('id-cards') || can('id-card-design')) {
    items.push({
      id: 'id-cards-design',
      label:
        can('id-cards') && can('id-card-design')
          ? 'ID Cards & Design'
          : can('id-cards')
            ? 'ID Cards'
            : 'Card Design',
      targetTab: can('id-cards') ? 'id-cards' : 'id-card-design',
      matches: ['id-cards', 'id-card-design'],
      icon: IdCard,
      badge: null,
    });
  }

  if (can('parent-accounts') || can('parent-report-access') || can('qr-management')) {
    items.push({
      id: 'parents-qr-access',
      label: can('parent-accounts') ? 'Parents & QR Access' : 'Reports & QR Control',
      targetTab: can('parent-accounts') ? 'parent-accounts' : 'parent-report-access',
      matches: ['parent-accounts', 'parent-report-access', 'qr-management'],
      icon: UserCheck,
      badge: null,
    });
  }

  return items;
}

export function Sidebar({
  currentUser,
  globalRole,
  activeTab,
  enabledModules,
  hasActiveExam = true,
  onSelectTab,
  settings,
  schoolCode,
  pendingApprovalCount,
  returnedCount,
  mobileOpen,
  onCloseMobile,
  onChangePassword,
  onLogout,
}: SidebarProps) {
  const normalizedRole = normalizeUserRole(currentUser.role);
  const [collapsed, setCollapsed] = useState(false);

  const navEntries = buildSidebarEntries(
    normalizedRole,
    globalRole,
    hasActiveExam,
    pendingApprovalCount,
    returnedCount,
    enabledModules
  );
  const idAndParentEntries = buildIdAndParentEntries(normalizedRole, globalRole, enabledModules);

  const schoolBadgeUrl = settings.badgeDataUrl || settings.reportLayout.customLogoDataUrl;

  const renderContent = (isMobileDrawer: boolean) => {
    const isCompact = collapsed && !isMobileDrawer;

    return (
      <div
        className={`flex h-full flex-col bg-white border-r border-slate-200 select-none transition-[width] duration-150 ${
          isCompact ? 'w-[72px]' : isMobileDrawer ? 'w-[min(18.5rem,85vw)]' : 'w-60'
        }`}
      >
        {/* Clean Brand Header */}
        <div
          className={`flex items-center h-14 sm:h-16 border-b-2 border-slate-200 shrink-0 ${
            isCompact ? 'justify-center px-2' : 'justify-between px-4'
          }`}
          style={{ borderBottomColor: 'var(--school-secondary, #e2e8f0)' }}
        >
          {!isCompact && (
            <div className="flex items-center gap-2.5 min-w-0">
              {schoolBadgeUrl ? (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white p-0.5 overflow-hidden">
                  <img
                    src={schoolBadgeUrl}
                    alt={`${settings.schoolName} badge`}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-900 text-white">
                  <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0">
                <span className="font-display text-base font-bold tracking-tight text-slate-900 block leading-tight whitespace-nowrap">
                  SchuleFlow
                </span>
                <span className="text-[11px] text-slate-500 truncate block">
                  {schoolCode ? `${schoolCode} · ${settings.schoolName}` : settings.schoolName}
                </span>
              </div>
            </div>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center -mr-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              className="hidden lg:inline-flex p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              aria-label={isCompact ? 'Expand menu' : 'Collapse menu'}
              title={isCompact ? 'Expand menu' : 'Collapse menu'}
            >
              {isCompact ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Clean, Flat Role-Filtered Menu */}
        <nav
          className={`flex-1 py-4 overflow-y-auto ${isCompact ? 'px-2 space-y-1.5' : 'px-3 space-y-1'}`}
          aria-label="Workspace Menu"
        >
          {navEntries.map((item) => {
            const Icon = item.icon;
            const isActive = item.matches.includes(activeTab);

            return (
              <button
                key={item.id}
                type="button"
                title={isCompact ? item.label : undefined}
                onClick={() => {
                  onSelectTab(item.targetTab);
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={`flex w-full items-center rounded-md text-[13px] font-medium transition-colors whitespace-nowrap min-h-[44px] lg:min-h-[40px] ${
                  isCompact ? 'justify-center px-2 py-2 relative' : 'justify-between px-3 py-2'
                } ${
                  isActive
                    ? 'bg-blue-900 text-white font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className={`flex items-center min-w-0 ${isCompact ? '' : 'gap-2.5'}`}>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? '' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </span>

                {!isCompact && item.badge !== null && (
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : item.id === 'marks-entry'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-50 text-blue-800'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {idAndParentEntries.length > 0 && (
            <div className="pt-3 mt-3 border-t border-slate-200 space-y-1">
              {!isCompact && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Student ID &amp; Parent Access
                </p>
              )}
              {idAndParentEntries.map((item) => {
                const Icon = item.icon;
                const isActive = item.matches.includes(activeTab);

                return (
                  <button
                    key={item.id}
                    type="button"
                    title={isCompact ? item.label : undefined}
                    onClick={() => {
                      onSelectTab(item.targetTab);
                      if (isMobileDrawer) onCloseMobile();
                    }}
                    className={`flex w-full items-center rounded-md text-[13px] font-medium transition-colors whitespace-nowrap min-h-[44px] lg:min-h-[40px] ${
                      isCompact ? 'justify-center px-2 py-2 relative' : 'justify-between px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-blue-900 text-white font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className={`flex items-center min-w-0 ${isCompact ? '' : 'gap-2.5'}`}>
                      <Icon
                        className={`h-4 w-4 shrink-0 ${isActive ? '' : 'text-slate-400'}`}
                        aria-hidden="true"
                      />
                      {!isCompact && <span className="truncate">{item.label}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* Quiet User Profile & Sign Out */}
        <div
          className={`border-t border-slate-200 bg-slate-50/60 shrink-0 ${
            isCompact ? 'p-2 flex flex-col items-center gap-2' : 'px-3.5 py-3 space-y-2.5'
          }`}
        >
          {!isCompact && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{currentUser.name}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {ROLE_DISPLAY_NAMES[normalizedRole]}
                {currentUser.staffId ? ` · ${currentUser.staffId}` : ''}
              </p>
            </div>
          )}

          <PWAInstallButton compact={isCompact} />

          {isCompact ? (
            <>
              {onChangePassword && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePassword();
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  title="Change Password"
                  aria-label="Change Password"
                  className="flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors w-10 h-9 p-0"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                title="Sign Out"
                aria-label="Sign Out"
                className="flex items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors w-10 h-10 p-0"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className={onChangePassword ? 'grid grid-cols-2 gap-2' : ''}>
              {onChangePassword && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePassword();
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  aria-label="Change Password"
                  className="flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Password</span>
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign Out"
                className={`flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap min-h-[38px] ${
                  onChangePassword ? '' : 'w-full'
                }`}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="hidden lg:block shrink-0 no-print">{renderContent(false)}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex h-dvh no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-dvh">{renderContent(true)}</div>
        </div>
      )}
    </>
  );
}
