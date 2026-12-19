import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { AppError, recordAuditLog, withTenantScope } from '../db/repository.ts';
import { schoolModules, schools } from '../db/schema.ts';
import type { SubscriptionPlan } from '../types.ts';
import { isModuleAllowedOnPlan } from '../utils/plans.ts';
import {
  CORE_MODULE_KEYS,
  EXISTING_OPTIONAL_MODULE_KEYS,
  getModuleDependencies,
  getModuleDependents,
  isValidModuleKey,
  MODULE_MAP,
  MODULE_REGISTRY,
  type ModuleKey,
} from './registry.ts';

export interface SchoolModuleState {
  moduleKey: ModuleKey;
  enabled: boolean;
  settings: Record<string, unknown>;
  enabledAt: string | null;
  enabledBy: string | null;
  updatedAt: string | null;
}

export interface ModuleToggleInput {
  moduleKey: ModuleKey;
  enabled: boolean;
  settings?: Record<string, unknown>;
}

export function buildDefaultModuleStates(plan?: SubscriptionPlan | null): SchoolModuleState[] {
  return MODULE_REGISTRY.map((def) => {
    const allowed = def.category === 'core' || isModuleAllowedOnPlan(plan, def.key);
    return {
      moduleKey: def.key,
      enabled: def.category === 'core' || (Boolean(def.existingOptional) && allowed),
      settings: {},
      enabledAt: null,
      enabledBy: null,
      updatedAt: null,
    };
  });
}

export async function getSchoolModulesMap(
  schoolId: string
): Promise<Map<ModuleKey, SchoolModuleState>> {
  const rows = await withTenantScope(
    schoolId,
    async (tx) =>
      tx
        .select()
        .from(schoolModules)
        .where(eq(schoolModules.schoolId, schoolId)),
    { retryOnDisconnect: true }
  );

  const map = new Map<ModuleKey, SchoolModuleState>();

  if (rows.length === 0) {
    // Graceful default for schools provisioned prior to backfill
    for (const def of MODULE_REGISTRY) {
      map.set(def.key, {
        moduleKey: def.key,
        enabled: def.category === 'core' || Boolean(def.existingOptional),
        settings: {},
        enabledAt: null,
        enabledBy: null,
        updatedAt: null,
      });
    }
    return map;
  }

  for (const def of MODULE_REGISTRY) {
    const found = rows.find((r) => r.moduleKey === def.key);
    if (found) {
      map.set(def.key, {
        moduleKey: def.key,
        enabled: def.category === 'core' ? true : Boolean(found.enabled),
        settings:
          found.settings && typeof found.settings === 'object'
            ? (found.settings as Record<string, unknown>)
            : {},
        enabledAt: found.enabledAt ? found.enabledAt.toISOString() : null,
        enabledBy: found.enabledBy ?? null,
        updatedAt: found.updatedAt ? found.updatedAt.toISOString() : null,
      });
    } else {
      map.set(def.key, {
        moduleKey: def.key,
        enabled: def.category === 'core' || Boolean(def.existingOptional),
        settings: {},
        enabledAt: null,
        enabledBy: null,
        updatedAt: null,
      });
    }
  }

  return map;
}

export async function listSchoolModules(schoolId: string): Promise<{
  modules: SchoolModuleState[];
  enabledModuleKeys: ModuleKey[];
  settingsByModule: Record<string, Record<string, unknown>>;
}> {
  const map = await getSchoolModulesMap(schoolId);
  const modules = Array.from(map.values());
  const enabledModuleKeys = modules.filter((m) => m.enabled).map((m) => m.moduleKey);
  const settingsByModule: Record<string, Record<string, unknown>> = {};
  for (const m of modules) {
    settingsByModule[m.moduleKey] = m.settings;
  }
  return { modules, enabledModuleKeys, settingsByModule };
}

export async function getEnabledModuleKeys(schoolId: string): Promise<ModuleKey[]> {
  const map = await getSchoolModulesMap(schoolId);
  const keys: ModuleKey[] = [];
  for (const [key, state] of map.entries()) {
    if (state.enabled) keys.push(key);
  }
  return keys;
}

export async function isSchoolModuleEnabled(
  schoolId: string,
  moduleKey: ModuleKey
): Promise<boolean> {
  const def = MODULE_MAP[moduleKey];
  if (!def) return false;
  if (def.category === 'core') return true;
  const rows = await withTenantScope(
    schoolId,
    async (tx) =>
      tx
        .select({ enabled: schoolModules.enabled })
        .from(schoolModules)
        .where(and(eq(schoolModules.schoolId, schoolId), eq(schoolModules.moduleKey, moduleKey)))
        .limit(1),
    { retryOnDisconnect: true }
  );
  if (!rows[0]) {
    return Boolean(def.existingOptional);
  }
  return Boolean(rows[0].enabled);
}

export async function getSchoolModuleSettings<T = Record<string, unknown>>(
  schoolId: string,
  moduleKey: ModuleKey
): Promise<T> {
  const rows = await withTenantScope(
    schoolId,
    async (tx) =>
      tx
        .select({ settings: schoolModules.settings })
        .from(schoolModules)
        .where(and(eq(schoolModules.schoolId, schoolId), eq(schoolModules.moduleKey, moduleKey)))
        .limit(1),
    { retryOnDisconnect: true }
  );
  return ((rows[0]?.settings as T) ?? ({} as T));
}

export async function updateSchoolModuleSettings(
  schoolId: string,
  moduleKey: ModuleKey,
  patch: Record<string, unknown>,
  actor: { uid: string; email: string; role: string }
): Promise<SchoolModuleState> {
  if (!isValidModuleKey(moduleKey)) {
    throw new AppError(`Unknown module key: ${moduleKey}`, 400);
  }
  const now = new Date();
  const saved = await withTenantScope(schoolId, async (tx) => {
    const existing = await tx
      .select()
      .from(schoolModules)
      .where(and(eq(schoolModules.schoolId, schoolId), eq(schoolModules.moduleKey, moduleKey)))
      .limit(1);

    const prevSettings =
      existing[0]?.settings && typeof existing[0].settings === 'object'
        ? (existing[0].settings as Record<string, unknown>)
        : {};
    const mergedSettings = { ...prevSettings, ...patch };
    const enabledVal =
      MODULE_MAP[moduleKey].category === 'core'
        ? true
        : (existing[0]?.enabled ?? Boolean(MODULE_MAP[moduleKey].existingOptional));

    if (existing[0]) {
      await tx
        .update(schoolModules)
        .set({ settings: mergedSettings, updatedAt: now })
        .where(and(eq(schoolModules.schoolId, schoolId), eq(schoolModules.moduleKey, moduleKey)));
    } else {
      await tx.insert(schoolModules).values({
        id: `${schoolId}:${moduleKey}`,
        schoolId,
        moduleKey,
        enabled: enabledVal,
        settings: mergedSettings,
        enabledAt: enabledVal ? now : null,
        enabledBy: enabledVal ? actor.uid : null,
        updatedAt: now,
      });
    }

    return {
      moduleKey,
      enabled: enabledVal,
      settings: mergedSettings,
      enabledAt: existing[0]?.enabledAt ? existing[0].enabledAt.toISOString() : enabledVal ? now.toISOString() : null,
      enabledBy: existing[0]?.enabledBy ?? (enabledVal ? actor.uid : null),
      updatedAt: now.toISOString(),
    };
  });

  await recordAuditLog({
    userId: actor.uid,
    userEmail: actor.email,
    userRole: actor.role,
    schoolId,
    action: 'MODULE_SETTINGS_UPDATED',
    details: `Updated settings for module "${MODULE_MAP[moduleKey].label}" (${moduleKey}).`,
  });

  return saved;
}

export async function initializeSchoolModules(
  schoolId: string,
  requestedEnabledKeys: string[] | undefined,
  actorUid: string,
  plan?: SubscriptionPlan | null
): Promise<void> {
  const effectiveSet = new Set<ModuleKey>(CORE_MODULE_KEYS);
  const source =
    Array.isArray(requestedEnabledKeys) && requestedEnabledKeys.length > 0
      ? requestedEnabledKeys
      : EXISTING_OPTIONAL_MODULE_KEYS;

  for (const raw of source) {
    if (!isValidModuleKey(raw)) continue;
    if (MODULE_MAP[raw].category === 'core') continue;
    if (!isModuleAllowedOnPlan(plan, raw)) continue;
    effectiveSet.add(raw);
    for (const dep of getModuleDependencies(raw)) {
      if (MODULE_MAP[dep].category === 'core' || isModuleAllowedOnPlan(plan, dep)) {
        effectiveSet.add(dep);
      }
    }
  }

  const now = new Date();
  await withTenantScope(schoolId, async (tx) => {
    for (const def of MODULE_REGISTRY) {
      const enabled = effectiveSet.has(def.key);
      await tx
        .insert(schoolModules)
        .values({
          id: `${schoolId}:${def.key}`,
          schoolId,
          moduleKey: def.key,
          enabled,
          settings: {},
          enabledAt: enabled ? now : null,
          enabledBy: enabled ? actorUid : null,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  });
}

export async function updateSchoolModulesBulk(
  schoolId: string,
  updates: ModuleToggleInput[],
  actor: { uid: string; email: string; role: string }
): Promise<{
  modules: SchoolModuleState[];
  enabledModuleKeys: ModuleKey[];
  autoEnabledDependencies: string[];
}> {
  const schoolRows = await db
    .select({ id: schools.id, name: schools.name, plan: schools.plan })
    .from(schools)
    .where(eq(schools.id, schoolId))
    .limit(1);

  const school = schoolRows[0];
  if (!school) {
    throw new AppError('School tenant not found.', 404);
  }

  const plan = school.plan as SubscriptionPlan;
  const currentMap = await getSchoolModulesMap(schoolId);
  const nextEnabled = new Set<ModuleKey>();

  for (const [key, state] of currentMap.entries()) {
    if (state.enabled) nextEnabled.add(key);
  }
  for (const coreKey of CORE_MODULE_KEYS) {
    nextEnabled.add(coreKey);
  }

  const settingsUpdates = new Map<ModuleKey, Record<string, unknown>>();

  for (const item of updates) {
    if (!isValidModuleKey(item.moduleKey)) {
      throw new AppError(`Unknown module key "${item.moduleKey}".`, 400);
    }
    const def = MODULE_MAP[item.moduleKey];
    if (def.category === 'core' && !item.enabled) {
      throw new AppError(`${def.label} is a core module and cannot be disabled.`, 400);
    }
    if (item.enabled && def.category === 'optional' && !isModuleAllowedOnPlan(plan, item.moduleKey)) {
      throw new AppError(
        `${def.label} is not included in the ${plan} subscription plan. Contact platform support to upgrade.`,
        403
      );
    }
    if (item.enabled) {
      nextEnabled.add(item.moduleKey);
    } else {
      nextEnabled.delete(item.moduleKey);
    }
    if (item.settings && typeof item.settings === 'object') {
      settingsUpdates.set(item.moduleKey, item.settings);
    }
  }

  // Check if any disabled module is still depended on by an enabled module
  for (const item of updates) {
    if (!item.enabled && isValidModuleKey(item.moduleKey)) {
      const dependents = getModuleDependents(item.moduleKey, nextEnabled);
      if (dependents.length > 0) {
        const names = dependents.map((d) => MODULE_MAP[d].label).join(', ');
        throw new AppError(
          `Cannot disable "${MODULE_MAP[item.moduleKey].label}" while "${names}" is enabled. Disable "${names}" first.`,
          409
        );
      }
    }
  }

  // Automatically enable missing dependencies when turning an optional module on
  const autoEnabledDependencies: string[] = [];
  for (const key of Array.from(nextEnabled)) {
    for (const dep of getModuleDependencies(key)) {
      if (!nextEnabled.has(dep)) {
        if (MODULE_MAP[dep].category === 'optional' && !isModuleAllowedOnPlan(plan, dep)) {
          throw new AppError(
            `${MODULE_MAP[key].label} requires ${MODULE_MAP[dep].label}, which is not available on the ${plan} plan.`,
            403
          );
        }
        nextEnabled.add(dep);
        autoEnabledDependencies.push(dep);
      }
    }
  }

  const now = new Date();
  const changedLabels: string[] = [];

  await withTenantScope(schoolId, async (tx) => {
    for (const def of MODULE_REGISTRY) {
      const prev = currentMap.get(def.key);
      const wantEnabled = def.category === 'core' ? true : nextEnabled.has(def.key);
      const patchSettings = settingsUpdates.get(def.key);
      const prevSettings = prev?.settings ?? {};
      const nextSettings = patchSettings ? { ...prevSettings, ...patchSettings } : prevSettings;

      const enabledChanged = !prev || prev.enabled !== wantEnabled;
      if (enabledChanged) {
        changedLabels.push(`${def.label}: ${wantEnabled ? 'ON' : 'OFF'}`);
      }

      const enabledAt = wantEnabled
        ? prev?.enabled && prev.enabledAt
          ? new Date(prev.enabledAt)
          : now
        : prev?.enabledAt
          ? new Date(prev.enabledAt)
          : null;
      const enabledBy = wantEnabled
        ? prev?.enabled && prev.enabledBy
          ? prev.enabledBy
          : actor.uid
        : prev?.enabledBy ?? null;

      await tx
        .insert(schoolModules)
        .values({
          id: `${schoolId}:${def.key}`,
          schoolId,
          moduleKey: def.key,
          enabled: wantEnabled,
          settings: nextSettings,
          enabledAt,
          enabledBy,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [schoolModules.schoolId, schoolModules.moduleKey],
          set: {
            enabled: wantEnabled,
            settings: nextSettings,
            enabledAt,
            enabledBy,
            updatedAt: now,
          },
        });
    }
  });

  if (changedLabels.length > 0 || settingsUpdates.size > 0) {
    await recordAuditLog({
      userId: actor.uid,
      userEmail: actor.email,
      userRole: actor.role,
      schoolId,
      action: 'SCHOOL_MODULES_UPDATED',
      details: `Updated modules for ${school.name}: ${
        changedLabels.length > 0 ? changedLabels.join(', ') : 'module settings updated'
      }.`,
    });
  }

  const refreshed = await listSchoolModules(schoolId);
  return {
    ...refreshed,
    autoEnabledDependencies,
  };
}
