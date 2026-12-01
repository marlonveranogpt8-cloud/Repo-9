import React, { useState } from 'react';
import { Check, DoorOpen, Swords, X } from 'lucide-react';
import type { RoomInviteRecord } from '../game/firebaseSocial.ts';
import { GAME_MODE_BY_ID } from '../shared/gameData.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface InviteToastBannerProps {
  invites: RoomInviteRecord[];
  onAcceptInvite: (invite: RoomInviteRecord) => Promise<void>;
  onDeclineInvite: (invite: RoomInviteRecord) => Promise<void>;
}

export const InviteToastBanner: React.FC<InviteToastBannerProps> = ({
  invites,
  onAcceptInvite,
  onDeclineInvite,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (invites.length === 0) return null;

  const visible = invites.slice(0, 2);

  return (
    <div
      data-testid="invite-toast-stack"
      className="fixed top-2 right-2 sm:top-3 sm:right-3 z-[75] w-[270px] sm:w-[320px] max-w-[92vw] flex flex-col gap-1.5 pointer-events-none"
    >
      {visible.map((inv) => {
        const isJoinReq = inv.kind === 'join_request';
        const modeSpec = GAME_MODE_BY_ID[inv.gameMode];
        const busy = busyId === inv.inviteId;
        return (
          <div
            key={inv.inviteId}
            data-testid={`room-invite-toast-${inv.inviteId}`}
            className="pointer-events-auto rounded-xl bg-slate-950/95 border-2 border-amber-400 px-3 py-2 text-white shadow-2xl animate-modal-pop flex flex-col gap-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                  {isJoinReq ? <DoorOpen className="w-3.5 h-3.5" /> : <Swords className="w-3.5 h-3.5" />}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="font-display font-bold text-xs text-amber-300 truncate">
                    {isJoinReq ? `${inv.fromName} asks to join!` : `${inv.fromName} invited you!`}
                  </div>
                  <div className="text-[10px] text-slate-300 truncate">
                    {isJoinReq
                      ? 'Approve to let them enter your room'
                      : `${modeSpec?.shortLabel ?? 'ARENA'} · Room #${inv.roomCode}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusyId(inv.inviteId);
                  soundEngine.play('uiClick');
                  void onDeclineInvite(inv).finally(() => setBusyId(null));
                }}
                className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                title="Decline"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusyId(inv.inviteId);
                  soundEngine.unlock();
                  soundEngine.play('uiSelect');
                  void onAcceptInvite(inv).finally(() => setBusyId(null));
                }}
                className="flex-1 min-h-[30px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isJoinReq ? 'Let Join' : 'Accept & Join'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusyId(inv.inviteId);
                  soundEngine.play('uiClick');
                  void onDeclineInvite(inv).finally(() => setBusyId(null));
                }}
                className="min-h-[30px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-display font-bold text-[11px] cursor-pointer"
              >
                Decline
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
