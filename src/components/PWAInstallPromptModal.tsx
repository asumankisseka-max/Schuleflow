import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallPromptModalProps {
  isAuthenticated: boolean;
  authUid?: string | null;
  blockedByOtherModal?: boolean;
  userName?: string | null;
  schoolName?: string | null;
}

const SESSION_DISMISS_PREFIX = 'schuleflow:pwa_prompt_dismissed:';

function hasDismissedInSession(uid: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(`${SESSION_DISMISS_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function markDismissedInSession(uid: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${SESSION_DISMISS_PREFIX}${uid}`, '1');
  } catch {
    // Ignore storage quota issues
  }
}

export function clearPWAInstallDismissalForSession(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(SESSION_DISMISS_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore
  }
}

export function PWAInstallPromptModal({
  isAuthenticated,
  authUid,
  blockedByOtherModal = false,
}: PWAInstallPromptModalProps) {
  const { isInstallable, isInstalled, isIOS, canInstallOnGadget, install } = usePWAInstall();
  const [open, setOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [iosInstructionsExpanded, setIosInstructionsExpanded] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !authUid) {
      setOpen(false);
      setIosInstructionsExpanded(false);
      return;
    }
    if (blockedByOtherModal || isInstalled || !canInstallOnGadget) {
      return;
    }
    if (hasDismissedInSession(authUid)) {
      return;
    }

    const timer = window.setTimeout(() => {
      setOpen(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, authUid, blockedByOtherModal, isInstalled, canInstallOnGadget]);

  if (!open || isInstalled || !canInstallOnGadget) {
    return null;
  }

  const handleDismiss = () => {
    if (authUid) {
      markDismissedInSession(authUid);
    }
    setOpen(false);
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        const outcome = await install();
        if (authUid) {
          markDismissedInSession(authUid);
        }
        if (outcome === 'accepted' || outcome === 'dismissed') {
          setOpen(false);
        }
      } finally {
        setInstalling(false);
      }
      return;
    }

    if (isIOS) {
      setIosInstructionsExpanded(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-prompt-title"
    >
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="SchuleFlow app icon"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-lg border border-slate-200 bg-white shrink-0"
            />
            <div className="min-w-0">
              <h3
                id="pwa-install-prompt-title"
                className="font-display text-sm sm:text-base font-bold text-slate-900 leading-tight"
              >
                Install SchuleFlow on This Device
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={installing}
            onClick={handleDismiss}
            className="p-2 rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700 shrink-0"
            aria-label="Close install prompt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs text-slate-700 overflow-y-auto">
          <ul className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <li className="flex items-start gap-2">
              <Smartphone className="h-4 w-4 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Runs in its own full-screen app window from your Home Screen or Desktop.</span>
            </li>
            <li className="flex items-start gap-2">
              <WifiOff className="h-4 w-4 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Keep entering marks and viewing records offline — syncs automatically on reconnect.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2
                className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>Automatic security &amp; feature updates without visiting an app store.</span>
            </li>
          </ul>

          {isIOS && (iosInstructionsExpanded || !isInstallable) && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 space-y-2">
              <div className="font-semibold text-blue-950">Install on iPhone / iPad (Safari):</div>
              <ol className="space-y-1.5 list-decimal pl-4 text-slate-700">
                <li>
                  Tap the <Share className="inline h-3.5 w-3.5 text-blue-900 mx-0.5" />{' '}
                  <strong>Share</strong> button in Safari.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to finish installing SchuleFlow.
                </li>
              </ol>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={installing}
              onClick={handleDismiss}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Not Now
            </button>

            {isInstallable ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallClick()}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{installing ? 'Installing...' : 'Install SchuleFlow'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDismiss}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
              >
                <span>Done</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
