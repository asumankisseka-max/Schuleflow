import { PowerOff } from 'lucide-react';
import { MODULE_MAP, type ModuleKey } from '../../modules/registry';

interface ModuleDisabledViewProps {
  moduleKey: ModuleKey;
  canManageModules?: boolean;
  onOpenSettings?: () => void;
}

export function ModuleDisabledView({
  moduleKey,
  canManageModules = false,
  onOpenSettings,
}: ModuleDisabledViewProps) {
  const def = MODULE_MAP[moduleKey];
  return (
    <div className="mx-auto max-w-lg py-12 px-4 text-center space-y-4">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500">
        <PowerOff className="h-5 w-5" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold text-slate-900">
          {def?.label || 'Module'} is turned off
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          This module is currently disabled for your school workspace. Your existing data is safe
          and will return if a School Administrator enables it again.
        </p>
      </div>
      {canManageModules && onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-blue-900 px-5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Open Module Settings
        </button>
      )}
    </div>
  );
}
