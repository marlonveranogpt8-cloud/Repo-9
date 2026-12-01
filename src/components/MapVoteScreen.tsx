import React from 'react';
import { CheckCircle2, Flame, MapPin, Timer } from 'lucide-react';
import {
  FIGHTER_BY_ID,
  MAPS,
  MAP_BY_ID,
  MapId,
  RoomState,
} from '../shared/gameData.ts';
import { MAP_VISUAL_PROFILES } from '../game/mapThemes.ts';
import { soundEngine } from '../game/soundEngine.ts';
import { FullscreenControls } from './FullscreenControls.tsx';
import { MusicToggleButton } from './MusicToggleButton.tsx';

interface MapVoteScreenProps {
  room: RoomState;
  playerId: string;
  onVoteMap: (mapId: MapId) => void;
}

const MapArtMotif: React.FC<{ mapId: MapId }> = ({ mapId }) => {
  switch (mapId) {
    case 'shibuya':
      return (
        <svg viewBox="0 0 240 120" className="w-full h-full opacity-25" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect x="14" y="34" width="28" height="86" fill="#fff" />
          <rect x="50" y="18" width="34" height="102" fill="#fff" />
          <rect x="92" y="42" width="26" height="78" fill="#fff" />
          <rect x="128" y="12" width="38" height="108" fill="#fff" />
          <rect x="174" y="28" width="46" height="92" fill="#fff" />
          <line x1="0" y1="104" x2="240" y2="104" stroke="#fde047" strokeWidth="4" strokeDasharray="14 8" />
        </svg>
      );
    case 'meadow':
      return (
        <svg viewBox="0 0 240 120" className="w-full h-full opacity-25" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M16 112 L16 54 A104 42 0 0 1 224 54 L224 112 Z" fill="none" stroke="#fff" strokeWidth="6" />
          <rect x="44" y="64" width="16" height="48" rx="8" fill="#fff" />
          <rect x="86" y="56" width="16" height="56" rx="8" fill="#fff" />
          <rect x="138" y="56" width="16" height="56" rx="8" fill="#fff" />
          <rect x="180" y="64" width="16" height="48" rx="8" fill="#fff" />
        </svg>
      );
    case 'temple':
      return (
        <svg viewBox="0 0 240 120" className="w-full h-full opacity-25" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <circle cx="190" cy="30" r="18" fill="#fef08a" />
          <path d="M48 34 Q120 22 192 34 L182 44 L58 44 Z" fill="#fff" />
          <rect x="66" y="46" width="108" height="8" fill="#fff" />
          <rect x="80" y="54" width="12" height="58" fill="#fff" />
          <rect x="148" y="54" width="12" height="58" fill="#fff" />
        </svg>
      );
    case 'obsidian':
      return (
        <svg viewBox="0 0 240 120" className="w-full h-full opacity-28" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <polygon points="10,120 74,34 114,44 152,24 230,120" fill="#fff" />
          <path d="M88 42 L106 76 L96 106 M146 32 L134 72 L152 108" stroke="#fb923c" strokeWidth="5" fill="none" />
        </svg>
      );
    case 'grassfield':
      return (
        <svg viewBox="0 0 240 120" className="w-full h-full opacity-25" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <circle cx="52" cy="30" r="16" fill="#fef08a" />
          <path d="M0 95 Q60 66 130 92 T240 82 L240 120 L0 120 Z" fill="#fff" />
        </svg>
      );
    case 'maze':
      return (
        <svg viewBox="0 0 240 120" className="w-full h-full opacity-25" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect x="28" y="20" width="184" height="82" fill="none" stroke="#fff" strokeWidth="5" />
          <rect x="60" y="38" width="120" height="46" fill="none" stroke="#38bdf8" strokeWidth="4" />
          <line x1="120" y1="20" x2="120" y2="52" stroke="#fff" strokeWidth="5" />
          <line x1="28" y1="62" x2="88" y2="62" stroke="#fff" strokeWidth="5" />
        </svg>
      );
  }
};

export const MapVoteScreen: React.FC<MapVoteScreenProps> = ({
  room,
  playerId,
  onVoteMap,
}) => {
  const poolIds: MapId[] =
    room.mapVotePool && room.mapVotePool.length > 0
      ? room.mapVotePool.slice(0, 4)
      : MAPS.slice(0, 4).map((m) => m.id);

  const remaining = Math.max(0, room.mapVoteRemaining ?? 5.0);
  const progressPct = Math.max(0, Math.min(100, (remaining / 5.0) * 100));
  const votesMap = room.mapVotes ?? {};
  const myVote = votesMap[playerId];

  const votersByMap: Record<string, typeof room.players> = {};
  let totalVotes = 0;
  for (const p of room.players) {
    const v = votesMap[p.playerId];
    if (v && poolIds.includes(v)) {
      if (!votersByMap[v]) votersByMap[v] = [];
      votersByMap[v].push(p);
      totalVotes += 1;
    }
  }

  const leadingMap = MAP_BY_ID[room.mapId] ?? MAP_BY_ID[poolIds[0]];

  return (
    <div
      data-testid="map-vote-screen"
      className="fixed inset-0 w-full h-full bg-[#cdd8e6] text-slate-900 flex flex-col justify-between p-2 sm:p-4 overflow-hidden safe-area-pad animate-screen-enter select-none"
    >
      {/* Atmosphere Backdrop */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 60% at 50% 42%, rgba(56, 189, 248, 0.24), rgba(219, 228, 240, 0.78) 58%, rgba(169, 184, 206, 0.96) 100%)',
        }}
      />

      {/* Top Countdown & Header */}
      <header className="relative z-10 w-full max-w-5xl mx-auto shrink-0 rounded-2xl bg-white/92 border border-slate-300/90 px-3 py-2 sm:px-4 sm:py-2.5 shadow-sm flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400 border border-amber-500/80 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4 text-slate-950" />
            </div>
            <div className="min-w-0">
              <div className="text-[9px] sm:text-[10px] font-display font-bold uppercase tracking-widest text-amber-700 leading-none truncate">
                {room.mapVoteContext === 'nextRound'
                  ? `Round ${room.roundNumber} · Pick Next Stage · Fighters Locked (FT${room.winsToWin})`
                  : '4 Random Stages · Match Starts Next'}
              </div>
              <h1 className="font-display font-bold text-base sm:text-xl text-slate-950 tracking-tight leading-tight truncate">
                {room.mapVoteContext === 'nextRound'
                  ? `PICK ROUND ${room.roundNumber} MAP`
                  : 'ARENA MAP VOTE'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              data-testid="map-vote-timer"
              className={`min-h-[34px] px-2.5 sm:px-3.5 rounded-xl border font-mono-num text-sm sm:text-base font-black flex items-center gap-1.5 whitespace-nowrap ${
                remaining <= 2.0
                  ? 'bg-rose-500 border-rose-700 text-white'
                  : 'bg-slate-900 border-slate-950 text-amber-300'
              }`}
            >
              <Timer className="w-4 h-4 shrink-0" />
              <span>{remaining.toFixed(1)}s</span>
            </div>
            <MusicToggleButton compact variant="semi-light" />
            <FullscreenControls compact lockLandscape variant="light" />
          </div>
        </div>

        {/* Live Series Standings Strip when voting between rounds */}
        {room.mapVoteContext === 'nextRound' && (
          <div
            data-testid="map-vote-standings"
            className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-num"
          >
            <span className="font-display font-bold uppercase text-slate-500 mr-0.5">
              Series:
            </span>
            {[...room.players]
              .sort((a, b) => b.wins - a.wins)
              .map((p) => {
                const sp = FIGHTER_BY_ID[p.fighterId];
                return (
                  <span
                    key={p.playerId}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-slate-900 font-bold"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: sp?.color ?? '#fbbf24' }}
                    />
                    <span className="truncate max-w-[90px]">{p.name}</span>
                    <span className="text-amber-700">
                      {p.wins}/{room.winsToWin}W
                    </span>
                  </span>
                );
              })}
          </div>
        )}

        {/* Live 5-Second Progress Bar */}
        <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
              remaining <= 2.0 ? 'bg-rose-500' : 'bg-amber-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Center 2x2 Grid of 4 Random Maps */}
      <div
        data-testid="map-voting-panel"
        className="relative z-10 w-full max-w-5xl mx-auto my-2 sm:my-3 flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-2 sm:gap-3.5"
      >
        {poolIds.map((mapId) => {
          const spec = MAP_BY_ID[mapId];
          const profile = MAP_VISUAL_PROFILES[mapId];
          const voters = votersByMap[mapId] ?? [];
          const count = voters.length;
          const isMyVote = myVote === mapId;
          const isLeading = room.mapId === mapId;

          return (
            <button
              key={mapId}
              type="button"
              data-map-id={mapId}
              data-voted={isMyVote ? 'true' : 'false'}
              onClick={() => {
                soundEngine.unlock();
                soundEngine.play('uiSelect');
                onVoteMap(mapId);
              }}
              className={`ui-interactive group relative rounded-2xl overflow-hidden text-left p-2.5 sm:p-4 flex flex-col justify-between border-2 transition cursor-pointer min-h-0 shadow-md ${
                isMyVote
                  ? 'border-amber-400 ring-2 ring-amber-400/70 scale-[1.01]'
                  : isLeading
                  ? 'border-sky-400 ring-1 ring-sky-400/60'
                  : 'border-slate-900/20 hover:border-white/80'
              }`}
              style={{ background: profile.cardGradientCss }}
            >
              {/* Subtle Biome Vector Silhouette */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <MapArtMotif mapId={mapId} />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-slate-950/20" />
              </div>

              {/* Top Row: Biome Tag & Live Vote Count */}
              <div className="relative z-10 flex items-start justify-between gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-slate-950/65 border border-white/20 text-[9px] sm:text-[11px] font-display font-bold uppercase tracking-wider text-amber-200 truncate">
                  {profile.biomeTag}
                </span>

                <div className="flex items-center gap-1 shrink-0">
                  {isLeading && (
                    <span className="hidden xs:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[8.5px] sm:text-[10px] font-display font-black uppercase">
                      <Flame className="w-2.5 h-2.5" />
                      <span>LEAD</span>
                    </span>
                  )}
                  <span
                    data-testid={`map-votes-${mapId}`}
                    className={`min-w-[26px] px-1.5 py-0.5 rounded-md font-mono-num text-[10px] sm:text-xs font-black text-center border ${
                      count > 0
                        ? 'bg-amber-400 border-slate-950 text-slate-950'
                        : 'bg-slate-950/65 border-white/25 text-white/90'
                    }`}
                  >
                    {count} {count === 1 ? 'VOTE' : 'VOTES'}
                  </span>
                </div>
              </div>

              {/* Bottom Row: Stage Title, Description, Voter Chips */}
              <div className="relative z-10 flex flex-col gap-1 min-w-0">
                <div className="flex items-center justify-between gap-1.5">
                  <h2 className="font-display font-bold text-sm sm:text-xl md:text-2xl text-white leading-tight drop-shadow truncate">
                    {spec.name}
                  </h2>
                  {isMyVote && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500 text-white text-[8.5px] sm:text-[10px] font-display font-bold uppercase shrink-0 shadow">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>VOTED</span>
                    </span>
                  )}
                </div>

                <p className="hidden sm:block [@media(max-height:430px)]:hidden text-[11px] text-slate-200/95 line-clamp-2 leading-snug">
                  {spec.description}
                </p>

                {voters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {voters.map((vp) => {
                      const f = FIGHTER_BY_ID[vp.fighterId];
                      return (
                        <span
                          key={vp.playerId}
                          className="px-1.5 py-0.5 rounded bg-slate-950/80 border border-white/25 text-[8.5px] sm:text-[10px] font-mono-num font-bold text-white flex items-center gap-1"
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: f?.color ?? '#fbbf24' }}
                          />
                          <span>P{vp.slotIndex + 1}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Live Tally Footer */}
      <footer className="relative z-10 w-full max-w-5xl mx-auto shrink-0 rounded-xl bg-white/92 border border-slate-300/90 px-3 py-1.5 sm:px-4 sm:py-2 flex items-center justify-between gap-2 shadow-xs">
        <span className="text-[10px] sm:text-xs font-semibold text-slate-700 truncate">
          Tap a stage to vote · Random pick on tie
        </span>
        <span
          data-testid="map-vote-summary"
          className="font-mono-num text-[10px] sm:text-xs font-bold text-slate-950 shrink-0"
        >
          {totalVotes} vote{totalVotes === 1 ? '' : 's'} · Leading: {leadingMap?.name ?? 'Shibuya'}
        </span>
      </footer>
    </div>
  );
};
