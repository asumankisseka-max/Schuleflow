import type { UserRole, WorkspaceTab } from '../types';

export type ModuleKey =
  | 'dashboard'
  | 'students'
  | 'classes_subjects'
  | 'users_roles'
  | 'settings'
  | 'marks_exams'
  | 'report_cards'
  | 'id_cards'
  | 'parent_portal'
  | 'attendance'
  | 'fees'
  | 'admissions';

export interface ModuleDefinition {
  key: ModuleKey;
  label: string;
  description: string;
  category: 'core' | 'optional';
  dependencies: ModuleKey[];
  permissions: UserRole[];
  tabs: WorkspaceTab[];
  defaultEnabled: boolean;
  /** Existing optional modules default ON for pre-existing schools on migration */
  existingOptional?: boolean;
}

export const MODULE_REGISTRY: ModuleDefinition[] = [
  {
    key: 'dashboard',
    label: 'Dashboard & Overview',
    description: 'School summary cards, activity highlights, and quick actions.',
    category: 'core',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'],
    tabs: ['dashboard'],
    defaultEnabled: true,
  },
  {
    key: 'students',
    label: 'Students',
    description: 'Student register, class allocation, promotions, and history.',
    category: 'core',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'],
    tabs: ['students', 'academic-history'],
    defaultEnabled: true,
  },
  {
    key: 'classes_subjects',
    label: 'Classes & Subjects',
    description: "Manage classes, streams, subjects, and A'Level combinations.",
    category: 'core',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher'],
    tabs: ['classes', 'subjects'],
    defaultEnabled: true,
  },
  {
    key: 'users_roles',
    label: 'Users & Roles',
    description: 'Staff accounts, teacher assignments, and access control.',
    category: 'core',
    dependencies: [],
    permissions: ['school_admin', 'dos'],
    tabs: ['users', 'teachers'],
    defaultEnabled: true,
  },
  {
    key: 'settings',
    label: 'School Settings & Subscription',
    description: 'School profile, grading scales, module controls, and subscription status.',
    category: 'core',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher', 'bursar'],
    tabs: ['settings', 'billing'],
    defaultEnabled: true,
  },
  {
    key: 'marks_exams',
    label: 'Exams & Marks',
    description: 'Examinations, marks entry, marksheet approval, and results analysis.',
    category: 'optional',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'],
    tabs: ['examinations', 'marks-entry', 'marksheets', 'results-analysis'],
    defaultEnabled: true,
    existingOptional: true,
  },
  {
    key: 'report_cards',
    label: 'Report Cards',
    description: 'Printable A4 report cards, versioned publishing, and QR verification.',
    category: 'optional',
    dependencies: ['marks_exams'],
    permissions: ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'],
    tabs: ['reports'],
    defaultEnabled: true,
    existingOptional: true,
  },
  {
    key: 'id_cards',
    label: 'Student ID Cards',
    description: 'Uniform ID card templates, student QR tokens, and print sheets.',
    category: 'optional',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher'],
    tabs: ['id-cards', 'id-card-design', 'qr-management'],
    defaultEnabled: true,
    existingOptional: true,
  },
  {
    key: 'parent_portal',
    label: 'Parents & QR Access',
    description: 'Multiple guardians per child, activation slips, and parent QR portal.',
    category: 'optional',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher', 'parent'],
    tabs: ['parent-accounts', 'parent-report-access', 'parent-portal'],
    defaultEnabled: true,
    existingOptional: true,
  },
  {
    key: 'attendance',
    label: 'Attendance (QR & Register)',
    description: 'Daily and per-lesson attendance via student ID QR scan, manual roll call, and offline sync.',
    category: 'optional',
    dependencies: [],
    permissions: ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'],
    tabs: ['attendance'],
    defaultEnabled: false,
  },
  {
    key: 'fees',
    label: 'School Fees',
    description: 'UGX fee structures, term invoices, append-only manual payments, receipts, and arrears.',
    category: 'optional',
    dependencies: [],
    permissions: ['school_admin', 'bursar', 'headteacher', 'dos'],
    tabs: ['fees'],
    defaultEnabled: false,
  },
  {
    key: 'admissions',
    label: 'Admissions',
    description: 'Admin-only learner onboarding wizard, atomic admission numbers, and bulk Excel import.',
    category: 'optional',
    dependencies: [],
    permissions: ['school_admin'],
    tabs: ['admissions'],
    defaultEnabled: false,
  },
];

export const MODULE_MAP: Record<ModuleKey, ModuleDefinition> = MODULE_REGISTRY.reduce(
  (acc, def) => {
    acc[def.key] = def;
    return acc;
  },
  {} as Record<ModuleKey, ModuleDefinition>
);

export const CORE_MODULE_KEYS: ModuleKey[] = MODULE_REGISTRY.filter(
  (m) => m.category === 'core'
).map((m) => m.key);

export const OPTIONAL_MODULE_KEYS: ModuleKey[] = MODULE_REGISTRY.filter(
  (m) => m.category === 'optional'
).map((m) => m.key);

export const EXISTING_OPTIONAL_MODULE_KEYS: ModuleKey[] = MODULE_REGISTRY.filter(
  (m) => m.category === 'optional' && m.existingOptional
).map((m) => m.key);

export function isValidModuleKey(value: string): value is ModuleKey {
  return Object.prototype.hasOwnProperty.call(MODULE_MAP, value);
}

export function getModuleForTab(tab: WorkspaceTab): ModuleDefinition | null {
  if (tab === 'platform-admin') return null;
  return MODULE_REGISTRY.find((m) => m.tabs.includes(tab)) ?? null;
}

export function getModuleDependencies(key: ModuleKey): ModuleKey[] {
  const visited = new Set<ModuleKey>();
  const stack = [...(MODULE_MAP[key]?.dependencies ?? [])];
  while (stack.length > 0) {
    const dep = stack.pop()!;
    if (!visited.has(dep)) {
      visited.add(dep);
      const next = MODULE_MAP[dep]?.dependencies ?? [];
      for (const n of next) stack.push(n);
    }
  }
  return Array.from(visited);
}

export function getModuleDependents(key: ModuleKey, enabledKeys?: Set<ModuleKey>): ModuleKey[] {
  return MODULE_REGISTRY.filter(
    (m) => m.dependencies.includes(key) && (!enabledKeys || enabledKeys.has(m.key))
  ).map((m) => m.key);
}

export function normalizeEnabledModules(
  requested?: string[] | null,
  allowedModules?: ModuleKey[] | null
): ModuleKey[] {
  const allowedSet = allowedModules ? new Set<ModuleKey>(allowedModules) : null;
  const result = new Set<ModuleKey>(CORE_MODULE_KEYS);

  const source =
    Array.isArray(requested) && requested.length > 0
      ? requested
      : EXISTING_OPTIONAL_MODULE_KEYS;

  for (const raw of source) {
    if (!isValidModuleKey(raw)) continue;
    const def = MODULE_MAP[raw];
    if (def.category === 'core') {
      result.add(raw);
      continue;
    }
    if (allowedSet && !allowedSet.has(raw)) continue;
    result.add(raw);
    for (const dep of getModuleDependencies(raw)) {
      if (!allowedSet || allowedSet.has(dep) || MODULE_MAP[dep].category === 'core') {
        result.add(dep);
      }
    }
  }

  return Array.from(result);
}

export function isModuleEnabledInList(
  key: ModuleKey,
  enabledModules?: string[] | null
): boolean {
  const def = MODULE_MAP[key];
  if (!def) return false;
  if (def.category === 'core') return true;
  if (!enabledModules) {
    return Boolean(def.existingOptional);
  }
  return enabledModules.includes(key);
}
