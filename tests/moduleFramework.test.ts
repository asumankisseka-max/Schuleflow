import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractTokenFromScanUrl } from '../src/lib/attendanceOffline.ts';
import {
  CORE_MODULE_KEYS,
  EXISTING_OPTIONAL_MODULE_KEYS,
  getModuleDependencies,
  getModuleDependents,
  getModuleForTab,
  isModuleEnabledInList,
  MODULE_MAP,
  normalizeEnabledModules,
} from '../src/modules/registry.ts';
import { isModuleAllowedOnPlan } from '../src/utils/plans.ts';
import {
  canAccessTab,
  canManageAdmissions,
  canManageGuardians,
  canReadFees,
  canWriteFees,
} from '../src/utils/rbac.ts';

describe('Module Framework Registry & Dependencies', () => {
  it('keeps core modules enabled even when omitted from requested list', () => {
    const enabled = normalizeEnabledModules(['attendance']);
    for (const coreKey of CORE_MODULE_KEYS) {
      assert.equal(enabled.includes(coreKey), true, `Core module ${coreKey} must stay enabled`);
      assert.equal(isModuleEnabledInList(coreKey, ['attendance']), true);
    }
    assert.equal(enabled.includes('attendance'), true);
    assert.equal(enabled.includes('fees'), false);
    assert.equal(enabled.includes('admissions'), false);
  });

  it('auto-enables marks_exams when report_cards is selected', () => {
    const enabled = normalizeEnabledModules(['report_cards']);
    assert.equal(enabled.includes('report_cards'), true);
    assert.equal(enabled.includes('marks_exams'), true);
    assert.deepEqual(getModuleDependencies('report_cards'), ['marks_exams']);
    assert.deepEqual(
      getModuleDependents('marks_exams', new Set(['marks_exams', 'report_cards'])),
      ['report_cards']
    );
  });

  it('defaults new modules OFF while keeping existing optional modules ON when unset', () => {
    for (const key of EXISTING_OPTIONAL_MODULE_KEYS) {
      assert.equal(isModuleEnabledInList(key, undefined), true);
    }
    assert.equal(isModuleEnabledInList('attendance', undefined), false);
    assert.equal(isModuleEnabledInList('fees', undefined), false);
    assert.equal(isModuleEnabledInList('admissions', undefined), false);
  });

  it('maps workspace tabs to owning modules accurately', () => {
    assert.equal(getModuleForTab('attendance')?.key, 'attendance');
    assert.equal(getModuleForTab('fees')?.key, 'fees');
    assert.equal(getModuleForTab('admissions')?.key, 'admissions');
    assert.equal(getModuleForTab('reports')?.key, 'report_cards');
    assert.equal(getModuleForTab('marks-entry')?.key, 'marks_exams');
    assert.equal(getModuleForTab('billing')?.key, 'settings');
    assert.equal(getModuleForTab('platform-admin'), null);
    assert.ok(MODULE_MAP.fees);
  });

  it('respects plan optional allowlist helper', () => {
    assert.equal(isModuleAllowedOnPlan('standard', 'attendance'), true);
    assert.equal(isModuleAllowedOnPlan('enterprise', 'fees'), true);
  });
});

describe('Module RBAC Permissions', () => {
  it('restricts admissions strictly to school_admin', () => {
    assert.equal(canAccessTab('school_admin', 'admissions'), true);
    assert.equal(canManageAdmissions('school_admin'), true);
    for (const role of ['dos', 'headteacher', 'class_teacher', 'teacher', 'bursar', 'parent'] as const) {
      assert.equal(canAccessTab(role, 'admissions'), false, `${role} must not access admissions`);
      assert.equal(canManageAdmissions(role), false);
    }
  });

  it('grants bursar fees write access while keeping subscription billing visible', () => {
    assert.equal(canAccessTab('bursar', 'fees'), true);
    assert.equal(canAccessTab('bursar', 'billing'), true);
    assert.equal(canWriteFees('bursar'), true);
    assert.equal(canWriteFees('school_admin'), true);
    assert.equal(canReadFees('headteacher'), true);
    assert.equal(canWriteFees('headteacher'), false);
    assert.equal(canReadFees('dos'), true);
    assert.equal(canWriteFees('dos'), false);
    assert.equal(canReadFees('teacher'), false);
  });

  it('allows teaching and admin roles into attendance but excludes bursar and parent', () => {
    for (const role of ['school_admin', 'dos', 'headteacher', 'class_teacher', 'teacher'] as const) {
      assert.equal(canAccessTab(role, 'attendance'), true);
    }
    assert.equal(canAccessTab('bursar', 'attendance'), false);
    assert.equal(canAccessTab('parent', 'attendance'), false);
  });

  it('restricts guardian management mutations to school_admin', () => {
    assert.equal(canManageGuardians('school_admin'), true);
    assert.equal(canManageGuardians('dos'), false);
    assert.equal(canManageGuardians('headteacher'), false);
    assert.equal(canManageGuardians('bursar'), false);
  });
});

describe('Attendance Offline Token Parsing', () => {
  it('extracts student_qr token from URL or plain token safely', () => {
    assert.equal(
      extractTokenFromScanUrl('https://example.org/?student_qr=abc123token'),
      'abc123token'
    );
    assert.equal(extractTokenFromScanUrl('  plain_tok_99  '), 'plain_tok_99');
    assert.equal(extractTokenFromScanUrl(''), '');
  });
});
