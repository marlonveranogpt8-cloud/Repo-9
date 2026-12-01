import React, { useState } from 'react';
import { Coins, ShieldCheck, Sparkles, Swords, UserRound } from 'lucide-react';
import { soundEngine } from '../game/soundEngine.ts';
import { FullscreenControls } from './FullscreenControls.tsx';
import { MusicToggleButton } from './MusicToggleButton.tsx';
import { TekkenStagePreview } from './TekkenStagePreview.tsx';

interface LoginScreenProps {
  authLoading: boolean;
  authError: string | null;
  connectionStatus: 'connecting' | 'connected' | 'disconnected';
  appVersion?: number;
  onGoogleSignIn: () => void;
  onPlayAsGuest: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  authLoading,
  authError,
  connectionStatus,
  appVersion = 27,
  onGoogleSignIn,
  onPlayAsGuest,
}) => {
  const [pulseSeq, setPulseSeq] = useState(0);

  const handleStageTap = () => {
    soundEngine.unlock();
    soundEngine.play('uiSelect');
    setPulseSeq((s) => s + 1);
  };

  return (
    <div
      data-testid="login-screen"
      className="fixed inset-0 w-full h-full bg-[#cfd9e6] text-slate-900 flex flex-col justify-between overflow-hidden animate-screen-enter select-none"
    >
      {/* Full-Bleed Mist-Slate Studio Spotlight Backdrop */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 60% at 50% 42%, rgba(251, 191, 36, 0.34), rgba(219, 228, 240, 0.72) 54%, rgba(169, 184, 206, 0.96) 100%)',
        }}
      />

      {/* Full-Screen Interactive 3D Hero Stage */}
      <div className="fixed inset-0 z-0 pointer-events-auto">
        <TekkenStagePreview
          fighterId="jm"
          skinId="ascended"
          pulseSeq={pulseSeq}
          variant="semi-light"
          interactive
          onTapFighter={handleStageTap}
        />
      </div>

      {/* Top Status, Music & Whole-Screen Bar */}
      <header className="relative z-20 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2 sm:pt-4 safe-area-top safe-area-x flex items-center justify-between gap-2 shrink-0 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 text-[11px] font-display font-bold uppercase tracking-widest text-slate-900">
          <Swords className="w-4 h-4 text-amber-600 shrink-0" />
          <span>KOOPAL CLASH</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <div className="px-2 py-1 rounded-lg bg-white/92 border border-slate-300/90 text-[10px] sm:text-[11px] font-semibold text-slate-700 whitespace-nowrap shadow-xs">
            {connectionStatus === 'connected'
              ? 'Online'
              : connectionStatus === 'connecting'
              ? 'Connecting...'
              : 'Offline'}
          </div>
          <MusicToggleButton compact variant="semi-light" />
          <FullscreenControls compact variant="light" />
        </div>
      </header>

      {/* Compact Action Lockup anchored cleanly in lower third so 3D Hero shines above */}
      <div className="relative z-10 w-full max-w-md mx-auto mt-auto mb-2 sm:mb-6 px-2.5 sm:px-3 safe-area-x pointer-events-none">
        <div className="pointer-events-auto rounded-2xl bg-white/92 border border-slate-300/90 p-3 sm:p-5 [@media(max-height:440px)]:p-2.5 shadow-[0_16px_42px_rgba(15,23,42,0.16)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <svg className="w-7 h-7 shrink-0" viewBox="0 0 32 32" aria-hidden="true">
                <polygon points="16,2 29,9 29,23 16,30 3,23 3,9" fill="#0f172a" stroke="#f59e0b" strokeWidth="2.2" />
                <path d="M10 21L16 9l6 12-6-3.5z" fill="#fbbf24" />
              </svg>
              <div>
                <div className="text-[9px] font-display font-bold uppercase tracking-widest text-amber-700 leading-none">
                  3D Arena Brawler
                </div>
                <h1 className="font-display text-[clamp(1.25rem,3.6vw,2.15rem)] font-bold tracking-tight text-slate-950 leading-none mt-0.5">
                  KOOPAL CLASH
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStageTap}
              title="Tap Hero Aura"
              className="ui-interactive w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-400/20 hover:bg-amber-400/35 border border-amber-500/40 text-amber-700 flex items-center justify-center cursor-pointer shrink-0"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 sm:mt-5 [@media(max-height:440px)]:mt-2 space-y-1.5 sm:space-y-2">
            <button
              type="button"
              data-testid="login-google-btn"
              disabled={authLoading}
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('uiSelect');
                onGoogleSignIn();
              }}
              className="ui-interactive btn-shimmer w-full min-h-[42px] sm:min-h-[50px] px-3 sm:px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-55 border border-amber-500/80 text-slate-950 shadow-[0_6px_20px_rgba(245,158,11,0.3)] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2 font-display font-bold text-xs sm:text-sm whitespace-nowrap min-w-0">
                <svg className="w-4 h-4 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
                <span className="truncate">{authLoading ? 'Signing in...' : 'Sign in with Google'}</span>
              </span>

              <span
                data-testid="google-bonus-badge"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-amber-300 font-mono-num text-[10px] font-black shrink-0 whitespace-nowrap"
              >
                <Coins className="w-3 h-3 shrink-0" />
                <span>+1,000</span>
              </span>
            </button>

            <button
              type="button"
              data-testid="login-guest-btn"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('transitionWhoosh');
                onPlayAsGuest();
              }}
              className="ui-interactive w-full min-h-[40px] sm:min-h-[46px] px-3 sm:px-3.5 rounded-xl bg-slate-100 hover:bg-white border border-slate-300 text-slate-800 font-display font-bold text-xs sm:text-sm flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2 whitespace-nowrap">
                <UserRound className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Play as Guest</span>
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Quick Entry</span>
              </span>
            </button>
          </div>

          {authError && (
            <div className="mt-2.5 rounded-xl bg-rose-50 border border-rose-300 px-3 py-1.5 text-[11px] text-rose-700 font-medium line-clamp-2">
              {authError}
            </div>
          )}
        </div>
      </div>

      {/* Minimal Footer */}
      <footer className="relative z-20 w-full max-w-6xl mx-auto px-3 sm:px-6 pb-2 sm:pb-3 safe-area-bottom safe-area-x flex items-center justify-between text-[10px] font-mono-num text-slate-600 shrink-0 pointer-events-none">
        <span>Drag hero to spin · Tap to flare</span>
        <span data-testid="app-version">v{appVersion}</span>
      </footer>
    </div>
  );
};
