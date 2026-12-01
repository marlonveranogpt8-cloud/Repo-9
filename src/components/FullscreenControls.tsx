import React, { useState } from 'react';
import { Download, Maximize2, Minimize2, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface FullscreenControlsProps {
  compact?: boolean;
  lockLandscape?: boolean;
  variant?: 'light' | 'dark';
}

export const FullscreenControls: React.FC<FullscreenControlsProps> = ({
  compact = false,
  lockLandscape = false,
  variant = 'light',
}) => {
  const { isInstallable, isInstalled, isIOS, isFullscreen, install, enterFullscreen, exitFullscreen } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const canUseFullscreenApi =
    typeof document !== 'undefined' && Boolean(document.documentElement?.requestFullscreen);

  const toggleFs = () => {
    if (isFullscreen) {
      void exitFullscreen();
    } else if (canUseFullscreenApi) {
      void enterFullscreen(lockLandscape);
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonTheme =
    variant === 'dark'
      ? 'bg-white/10 hover:bg-white/18 border border-white/15 text-slate-200'
      : 'bg-white/80 hover:bg-white border border-slate-300/90 text-slate-800';

  return (
    <>
      <div className="flex items-center gap-1.5">
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            title="Install Fullscreen App (No URL Bar)"
            className={`rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-500 text-slate-950 font-semibold flex items-center gap-1.5 transition shadow-sm cursor-pointer ${
              compact ? 'min-h-[32px] sm:min-h-[36px] px-2 text-[10px] sm:text-[11px]' : 'min-h-[38px] px-3 text-xs'
            }`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{compact ? 'App' : 'Install App'}</span>
          </button>
        )}

        {!isInstalled && isIOS && (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            title="Hide Safari URL Bar"
            className={`rounded-lg ${buttonTheme} font-semibold flex items-center gap-1.5 transition shadow-sm cursor-pointer ${
              compact ? 'min-h-[32px] sm:min-h-[36px] px-2 text-[10px] sm:text-[11px]' : 'min-h-[38px] px-3 text-xs'
            }`}
          >
            <Smartphone className={`w-3.5 h-3.5 shrink-0 ${variant === 'dark' ? 'text-amber-400' : 'text-amber-700'}`} />
            <span>{compact ? 'Full' : 'Fullscreen App'}</span>
          </button>
        )}

        {canUseFullscreenApi && (
          <button
            type="button"
            data-testid="fullscreen-toggle-btn"
            onClick={toggleFs}
            title={isFullscreen ? 'Exit Fullscreen' : 'Cover Whole Screen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Cover Whole Screen'}
            className={`ui-interactive rounded-lg ${buttonTheme} font-display font-bold flex items-center gap-1 transition shadow-sm cursor-pointer ${
              compact ? 'min-h-[30px] min-w-[30px] sm:min-h-[36px] sm:px-2 px-1.5 text-[11px]' : 'min-h-[38px] px-3 text-xs'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className={`w-3.5 h-3.5 shrink-0 ${variant === 'dark' ? 'text-sky-400' : 'text-sky-600'}`} />
            ) : (
              <Maximize2 className={`w-3.5 h-3.5 shrink-0 ${variant === 'dark' ? 'text-amber-400' : 'text-amber-600'}`} />
            )}
            {!compact && <span>{isFullscreen ? 'Window' : 'Whole Screen'}</span>}
          </button>
        )}
      </div>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 shadow-2xl text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Play Fullscreen Without Safari URL Bar
            </h3>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              iPhone &amp; iPad hide the browser bar completely when opened from your Home Screen:
            </p>
            <ol className="mt-3 space-y-1.5 text-xs text-slate-700 list-decimal list-inside">
              <li>
                Tap the <strong className="text-amber-700">Share</strong> icon in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-amber-700">Add to Home Screen</strong>.
              </li>
              <li>
                Launch <strong className="text-slate-950">KOOPAL CLASH</strong> from your Home Screen icon.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
