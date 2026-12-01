import React from 'react';
import { X } from 'lucide-react';
import { EMOTE_BY_ID, EmoteId } from '../shared/emotes.ts';

export const EMOTE_WHEEL_DEADZONE_PX = 32;

export function resolveEmoteWheelSlice(
  dx: number,
  dy: number,
  sliceCount = 6
): number | null {
  if (sliceCount <= 0 || !Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const dist = Math.hypot(dx, dy);
  if (dist < EMOTE_WHEEL_DEADZONE_PX) return null;
  const sliceAngle = (Math.PI * 2) / sliceCount;
  // Slice 0 centered at 12 o'clock (-PI/2), proceeding clockwise
  const raw = Math.atan2(dy, dx) + Math.PI / 2 + sliceAngle / 2;
  const norm = ((raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(norm / sliceAngle) % sliceCount;
}

interface EmoteWheelOverlayProps {
  open: boolean;
  equippedEmotes: EmoteId[];
  hoveredSlice: number | null;
  onHoverSlice: (idx: number | null) => void;
  onSelectSlice: (idx: number) => void;
  onCancel: () => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

function buildWedgePath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
): string {
  const p1 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p3 = polarToCartesian(cx, cy, rInner, endAngle);
  const p4 = polarToCartesian(cx, cy, rInner, startAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const EmoteWheelOverlay: React.FC<EmoteWheelOverlayProps> = ({
  open,
  equippedEmotes,
  hoveredSlice,
  onHoverSlice,
  onSelectSlice,
  onCancel,
}) => {
  if (!open) return null;

  const size = 276;
  const cx = size / 2;
  const cy = size / 2;
  const rInner = 40;
  const rOuter = 130;
  const sliceCount = 6;
  const sliceAngle = (Math.PI * 2) / sliceCount;

  return (
    <div
      data-testid="emote-wheel"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-[45] flex items-center justify-center pointer-events-auto select-none"
    >
      <div className="relative flex flex-col items-center">
        <div
          className="relative rounded-full shadow-[0_14px_40px_rgba(15,23,42,0.55)]"
          style={{ width: size, height: size }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="block overflow-visible"
          >
            {Array.from({ length: sliceCount }).map((_, idx) => {
              const emoteId = equippedEmotes[idx] ?? 'take_the_l';
              const def = EMOTE_BY_ID[emoteId];
              const midAngle = -Math.PI / 2 + idx * sliceAngle;
              const startAngle = midAngle - sliceAngle / 2 + 0.03;
              const endAngle = midAngle + sliceAngle / 2 - 0.03;
              const active = hoveredSlice === idx;
              return (
                <path
                  key={idx}
                  data-testid={`emote-slice-${idx}`}
                  d={buildWedgePath(cx, cy, rInner, active ? rOuter + 5 : rOuter, startAngle, endAngle)}
                  fill={active ? def.accentHex : 'rgba(15, 23, 42, 0.88)'}
                  fillOpacity={active ? 0.94 : 0.92}
                  stroke={active ? '#ffffff' : def.accentHex}
                  strokeWidth={active ? 2.5 : 1.5}
                  className="cursor-pointer transition-all duration-75"
                  onPointerEnter={() => onHoverSlice(idx)}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectSlice(idx);
                  }}
                />
              );
            })}
          </svg>

          {/* Slice Labels & Key Badges */}
          {Array.from({ length: sliceCount }).map((_, idx) => {
            const emoteId = equippedEmotes[idx] ?? 'take_the_l';
            const def = EMOTE_BY_ID[emoteId];
            const midAngle = -Math.PI / 2 + idx * sliceAngle;
            const labelPos = polarToCartesian(cx, cy, (rInner + rOuter) / 2 + 2, midAngle);
            const active = hoveredSlice === idx;
            return (
              <button
                key={idx}
                type="button"
                data-testid={`emote-wheel-item-${idx}`}
                onPointerEnter={() => onHoverSlice(idx)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectSlice(idx);
                }}
                style={{
                  left: labelPos.x,
                  top: labelPos.y,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto flex flex-col items-center justify-center w-[74px] text-center cursor-pointer"
              >
                <span
                  className={`px-1.5 py-0.2 rounded font-mono-num text-[9px] font-bold leading-tight border ${
                    active
                      ? 'bg-slate-950 text-white border-white/80'
                      : 'bg-slate-800/95 text-slate-300 border-slate-600'
                  }`}
                >
                  {idx + 1}
                </span>
                <span
                  className={`font-display font-bold text-[10px] leading-tight mt-0.5 truncate max-w-[70px] ${
                    active ? 'text-slate-950' : 'text-white'
                  }`}
                >
                  {def.shortLabel}
                </span>
              </button>
            );
          })}

          {/* Center Deadzone / Cancel Hub */}
          <button
            type="button"
            data-testid="emote-wheel-cancel"
            onPointerEnter={() => onHoverSlice(null)}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
            }}
            style={{
              width: EMOTE_WHEEL_DEADZONE_PX * 2,
              height: EMOTE_WHEEL_DEADZONE_PX * 2,
              left: cx,
              top: cy,
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 flex flex-col items-center justify-center cursor-pointer transition ${
              hoveredSlice === null
                ? 'bg-rose-600/95 border-white text-white shadow-lg'
                : 'bg-slate-950/95 border-slate-400 text-slate-200 hover:border-white'
            }`}
          >
            <X className="w-4 h-4" />
            <span className="text-[8px] font-display font-bold uppercase tracking-wider leading-none mt-0.5">
              {hoveredSlice === null ? 'CANCEL' : 'T'}
            </span>
          </button>
        </div>

        <div className="mt-2 px-3 py-1 rounded-full bg-slate-950/90 border border-slate-700 text-[10px] font-display font-semibold text-slate-200 whitespace-nowrap shadow-md">
          {hoveredSlice !== null
            ? `${EMOTE_BY_ID[equippedEmotes[hoveredSlice] ?? 'take_the_l'].name} — Release or Tap`
            : 'Release in center or Move to cancel · Keys 1–6'}
        </div>
      </div>
    </div>
  );
};
