import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const SESSION_FS_ATTEMPTED_KEY = 'koopal_fs_attempted_v1';
let sessionFsAttempted = false;

export function hasAttemptedSessionFullscreen(): boolean {
  if (sessionFsAttempted) return true;
  try {
    if (sessionStorage.getItem(SESSION_FS_ATTEMPTED_KEY) === '1') {
      sessionFsAttempted = true;
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

export function markSessionFullscreenAttempted(): void {
  sessionFsAttempted = true;
  try {
    sessionStorage.setItem(SESSION_FS_ATTEMPTED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export async function requestFullscreenWithLock(lockLandscape = false): Promise<boolean> {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
    }
    if (lockLandscape) {
      const orientation = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      if (orientation?.lock) {
        await orientation.lock('landscape').catch(() => {});
      }
    }
    return Boolean(document.fullscreenElement);
  } catch {
    return false;
  }
}

export async function enterFullscreenOncePerSession(lockLandscape = false): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (document.fullscreenElement) return true;
  const isMobileTouch =
    window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!isMobileTouch) return false;
  markSessionFullscreenAttempted();
  return requestFullscreenWithLock(lockLandscape);
}

export const enterFullscreenForPlay = enterFullscreenOncePerSession;

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    setIsInstalled(checkStandalone());
    setIsFullscreen(Boolean(document.fullscreenElement));

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const handleFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        markSessionFullscreenAttempted();
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    document.addEventListener('fullscreenchange', handleFsChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      document.removeEventListener('fullscreenchange', handleFsChange);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const enterFullscreen = useCallback(async (lockLandscape = false) => {
    markSessionFullscreenAttempted();
    return requestFullscreenWithLock(lockLandscape);
  }, []);

  const exitFullscreen = useCallback(async () => {
    markSessionFullscreenAttempted();
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isFullscreen,
    install,
    enterFullscreen,
    exitFullscreen,
  };
}
