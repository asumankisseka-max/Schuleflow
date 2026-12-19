import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
}

const listeners = new Set<() => void>();

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isClassicIOS = /iphone|ipad|ipod/.test(ua);
  const isIPadOS =
    window.navigator.platform === 'MacIntel' &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  return isClassicIOS || isIPadOS;
}

const state: PWAInstallSnapshot = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  isIOS: detectIOS(),
};

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

let listenersAttached = false;

export function ensurePWAInstallListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    state.deferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  };

  const handleAppInstalled = () => {
    state.isInstalled = true;
    state.deferredPrompt = null;
    notifyListeners();
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', (ev) => {
      if (ev.matches) {
        state.isInstalled = true;
        state.deferredPrompt = null;
        notifyListeners();
      }
    });
  }
}

// Attach immediately at module evaluation so early beforeinstallprompt events are never missed
ensurePWAInstallListeners();

export function usePWAInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    ensurePWAInstallListeners();
    const onChange = () => setTick((n) => n + 1);
    listeners.add(onChange);
    // Sync standalone state once mounted
    const standalone = detectStandalone();
    if (standalone && !state.isInstalled) {
      state.isInstalled = true;
      onChange();
    }
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = state.deferredPrompt;
    if (!promptEvent) return 'unavailable';
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      state.isInstalled = true;
      state.deferredPrompt = null;
      notifyListeners();
      return 'accepted';
    }
    state.deferredPrompt = null;
    notifyListeners();
    return 'dismissed';
  };

  return {
    isInstallable: Boolean(state.deferredPrompt),
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    canInstallOnGadget: !state.isInstalled && (Boolean(state.deferredPrompt) || state.isIOS),
    install,
  };
}
