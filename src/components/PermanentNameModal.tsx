import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, LogOut, ShieldAlert } from 'lucide-react';
import {
  MAX_PERMANENT_NAME_LENGTH,
  validatePermanentName,
  type CloudUserProfile,
} from '../game/userLogic.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface PermanentNameModalProps {
  open: boolean;
  profile: CloudUserProfile | null;
  onSubmitName: (desiredName: string) => Promise<void>;
  onSignOut: () => Promise<void> | void;
}

export const PermanentNameModal: React.FC<PermanentNameModalProps> = ({
  open,
  profile,
  onSubmitName,
  onSignOut,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const validation = useMemo(() => validatePermanentName(nameInput), [nameInput]);

  if (!open || !profile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid || submitting) {
      soundEngine.play('lockedError');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    soundEngine.unlock();
    try {
      await onSubmitName(validation.cleaned);
      setNameInput('');
    } catch (err) {
      soundEngine.play('lockedError');
      const msg = err instanceof Error ? err.message : 'Unable to lock in that name. Try another.';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="permanent-name-modal"
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 animate-fade-in"
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl bg-[#f1f5f9] border-2 border-amber-400 shadow-2xl text-slate-900 animate-modal-pop">
        <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.email || 'Account'}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-xl border border-amber-400 object-cover shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-amber-400 border border-amber-500 flex items-center justify-center font-display font-bold text-xs text-slate-950 shrink-0">
                <Lock className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-display font-bold text-sm sm:text-base text-slate-950 leading-tight truncate">
                  CHOOSE PERMANENT NAME
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 truncate">{profile.email || 'Google Account'}</p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[10px] font-display font-bold text-amber-900 shrink-0">
            1-TIME LOCK
          </span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-3.5 sm:p-4 space-y-3">
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 flex items-start gap-2 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="leading-snug">
              <span className="font-bold">Permanent &amp; Locked Forever:</span> You can only set this name once on your Gmail account (max {MAX_PERMANENT_NAME_LENGTH} characters). Friends will type this exact name to add you.
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-display font-bold text-slate-700">
              <label htmlFor="permanent-fighter-name-input">YOUR FIGHTER NAME</label>
              <span
                className={`font-mono-num ${
                  nameInput.length >= MAX_PERMANENT_NAME_LENGTH ? 'text-amber-700' : 'text-slate-500'
                }`}
              >
                {nameInput.length}/{MAX_PERMANENT_NAME_LENGTH}
              </span>
            </div>

            <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-white border-2 border-slate-300 focus-within:border-amber-500 shadow-xs">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              <input
                id="permanent-fighter-name-input"
                data-testid="permanent-name-input"
                type="text"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                maxLength={MAX_PERMANENT_NAME_LENGTH}
                disabled={submitting}
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value.slice(0, MAX_PERMANENT_NAME_LENGTH));
                  if (submitError) setSubmitError(null);
                }}
                placeholder="Enter unique name (2-20 chars)..."
                className="flex-1 min-w-0 bg-transparent text-sm font-bold text-slate-950 placeholder-slate-400 focus:outline-none disabled:opacity-60"
              />
            </div>

            {nameInput.trim().length > 0 && !validation.valid && validation.error && (
              <div className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{validation.error}</span>
              </div>
            )}

            {validation.valid && (
              <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Locking in <strong className="text-slate-950">{validation.cleaned}</strong> permanently
                </span>
              </div>
            )}
          </div>

          {submitError && (
            <div
              data-testid="permanent-name-error"
              className="rounded-xl bg-rose-50 border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {submitError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <button
              type="submit"
              data-testid="lock-permanent-name-btn"
              disabled={!validation.valid || submitting}
              className="flex-1 min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 border border-amber-500 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>{submitting ? 'Locking Name...' : 'Lock In Permanent Name'}</span>
            </button>

            <button
              type="button"
              data-testid="permanent-name-signout-btn"
              disabled={submitting}
              onClick={() => void onSignOut()}
              className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Switch Account</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
