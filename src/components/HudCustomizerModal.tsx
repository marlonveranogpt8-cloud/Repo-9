import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Smile,
  X,
} from 'lucide-react';
import {
  CustomHudLayout,
  DEFAULT_HUD_CONTROLS,
  HUD_CONTROL_IDS,
  HUD_CONTROL_SPECS,
  HudControlId,
  HudViewportMetrics,
  applyHudPreset,
  clampHudValue,
  createDefaultHudLayout,
  getHudControlDimensions,
  getHudViewportMetrics,
  resolveHudControlTransform,
  sanitizeHudLayout,
} from '../shared/hudLayout.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface HudCustomizerModalProps {
  open: boolean;
  initialLayout: CustomHudLayout | null | undefined;
  isCloudSynced: boolean;
  onSave: (layout: CustomHudLayout) => void;
  onClose: () => void;
}

function readViewportMetrics(): HudViewportMetrics {
  if (typeof window === 'undefined') {
    return getHudViewportMetrics(1280, 720, false);
  }
  const vw = window.visualViewport?.width ?? window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return getHudViewportMetrics(vw, vh, isCoarse);
}

export const HudCustomizerModal: React.FC<HudCustomizerModalProps> = ({
  open,
  initialLayout,
  isCloudSynced,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<CustomHudLayout>(() => sanitizeHudLayout(initialLayout));
  const [selectedId, setSelectedId] = useState<HudControlId>('m1');
  const [panelsHidden, setPanelsHidden] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [metrics, setMetrics] = useState<HudViewportMetrics>(() => readViewportMetrics());
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    id: HudControlId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(sanitizeHudLayout(initialLayout));
    setSelectedId('m1');
    setPanelsHidden(false);
    setIsDragging(false);
    setMetrics(readViewportMetrics());
    dragStateRef.current = null;
  }, [open, initialLayout]);

  useEffect(() => {
    if (!open) return;
    const sync = () => setMetrics(readViewportMetrics());
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    window.visualViewport?.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
    };
  }, [open]);

  if (!open) return null;

  const selectedSpec = HUD_CONTROL_SPECS[selectedId];
  const selectedTransform = resolveHudControlTransform(draft, selectedId);

  const updateControl = (
    id: HudControlId,
    patch: Partial<{ xPct: number; yPct: number; scale: number; opacity: number }>
  ) => {
    setDraft((prev) => {
      const cur = resolveHudControlTransform(prev, id);
      const nextTransform = {
        xPct: Math.round(clampHudValue(patch.xPct ?? cur.xPct, 4, 96) * 10) / 10,
        yPct: Math.round(clampHudValue(patch.yPct ?? cur.yPct, 6, 94) * 10) / 10,
        scale: Math.round(clampHudValue(patch.scale ?? cur.scale, 0.7, 1.5) * 100) / 100,
        opacity: Math.round(clampHudValue(patch.opacity ?? cur.opacity, 0.25, 1.0) * 100) / 100,
      };
      return {
        version: 1,
        customized: true,
        controls: {
          ...prev.controls,
          [id]: nextTransform,
        },
      };
    });
  };

  const handleControlPointerDown = (
    id: HudControlId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    setSelectedId(id);
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const cur = resolveHudControlTransform(draft, id);
    const centerPxX = stageRect.left + (cur.xPct / 100) * stageRect.width;
    const centerPxY = stageRect.top + (cur.yPct / 100) * stageRect.height;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }
    setIsDragging(true);
    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - centerPxX,
      offsetY: e.clientY - centerPxY,
    };
  };

  const handleControlPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return;
    const nextX = ((e.clientX - drag.offsetX - rect.left) / rect.width) * 100;
    const nextY = ((e.clientY - drag.offsetY - rect.top) / rect.height) * 100;
    updateControl(drag.id, { xPct: nextX, yPct: nextY });
  };

  const handleControlPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      setIsDragging(false);
    }
  };

  const minimapTransform = resolveHudControlTransform(draft, 'minimap');

  return (
    <div
      data-testid="hud-customizer-modal"
      className="fixed inset-0 z-[80] bg-slate-950 text-white overflow-hidden select-none animate-fade-in"
    >
      {/* Full-Screen 1:1 WYSIWYG Arena Stage (identical 100vw x 100dvh coordinate space to live MobileCombatHUD) */}
      <div
        ref={stageRef}
        data-testid="hud-customizer-stage"
        className="fixed inset-0 overflow-hidden bg-slate-900"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.14), rgba(15,23,42,0.96) 72%), linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.08) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 40px 40px, 40px 40px',
        }}
      >
        {/* Reference Safe Guides matching live Top-Left Vitals & Top-Right Menu/Exit */}
        <div
          className="pointer-events-none fixed top-1.5 left-2 z-5 origin-top-left opacity-45"
          style={{ transform: `scale(${Math.min(1, metrics.hudScale).toFixed(3)})` }}
        >
          <div
            className={`rounded-xl border border-dashed border-slate-400 bg-slate-950/35 flex items-center justify-center text-[9px] font-mono-num text-slate-300 ${
              metrics.isNarrowPortrait
                ? 'w-[114px] h-[44px]'
                : metrics.isCompactScreen
                ? 'w-[148px] h-[48px]'
                : 'w-[224px] h-[66px]'
            }`}
            style={{
              marginLeft: draft.customized ? 0 : minimapTransform.xPct < 15 ? (metrics.isCompactScreen ? 84 : 112) : 0,
            }}
          >
            HP / CHI BAR
          </div>
        </div>

        <div className="pointer-events-none fixed top-1.5 right-2 z-5 flex items-center gap-1 opacity-45">
          <div className="px-2.5 h-8 rounded-lg border border-dashed border-slate-400 bg-slate-950/35 flex items-center justify-center text-[9px] font-mono-num text-slate-300">
            KO · CHAT · MENU · EXIT
          </div>
        </div>

        {/* All 16 Live-Matched Draggable HUD Nodes */}
        {HUD_CONTROL_IDS.map((id) => {
          const spec = HUD_CONTROL_SPECS[id];
          const t = resolveHudControlTransform(draft, id);
          const dims = getHudControlDimensions(id, metrics);
          const isSelected = selectedId === id;
          const totalScale = t.scale * metrics.hudScale;
          const isMinimap = id === 'minimap';
          const isEmote = id === 'emote';
          const isPill = dims.shape === 'pill';
          const radiusClass = isMinimap
            ? 'rounded-2xl'
            : isPill
            ? 'rounded-full'
            : 'rounded-full';

          return (
            <button
              key={id}
              type="button"
              data-testid={`hud-node-${id}`}
              onPointerDown={(e) => handleControlPointerDown(id, e)}
              onPointerMove={handleControlPointerMove}
              onPointerUp={handleControlPointerUp}
              onPointerCancel={handleControlPointerUp}
              style={{
                position: 'fixed',
                left: `${t.xPct}%`,
                top: `${t.yPct}%`,
                width: dims.widthPx,
                height: dims.heightPx,
                opacity: t.opacity,
                transform: `translate(-50%, -50%) scale(${totalScale.toFixed(3)})`,
                borderColor: isSelected ? '#ffffff' : isMinimap ? '#cbd5e1' : spec.accentHex,
                backgroundColor: isMinimap
                  ? 'rgba(255,255,255,0.95)'
                  : id === 'joystick'
                  ? 'rgba(255,255,255,0.18)'
                  : 'rgba(15,23,42,0.88)',
              }}
              className={`touch-none-select flex flex-col items-center justify-center border-2 shadow-lg cursor-grab active:cursor-grabbing ${radiusClass} ${
                isSelected ? 'ring-2 ring-amber-400 z-30' : 'z-15'
              }`}
            >
              {isMinimap ? (
                <>
                  <div
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-400/70 bg-slate-100/80 pointer-events-none"
                    style={{ width: '88%', height: '88%' }}
                  />
                  <div
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-slate-300 pointer-events-none"
                    style={{ width: '48%', height: '48%' }}
                  />
                  <div className="relative w-2.5 h-2.5 rounded-full bg-amber-400 border border-slate-900 pointer-events-none" />
                  <span className="absolute bottom-0.5 right-1 text-[7px] font-mono-num font-bold text-slate-600 uppercase pointer-events-none">
                    MAP
                  </span>
                </>
              ) : id === 'joystick' ? (
                <>
                  <div
                    className="rounded-full border border-slate-300/60 flex items-center justify-center pointer-events-none"
                    style={{
                      width: Math.round(dims.widthPx * 0.38),
                      height: Math.round(dims.heightPx * 0.38),
                    }}
                  >
                    <div
                      className="rounded-full border-2 border-slate-900 pointer-events-none"
                      style={{
                        width: Math.round(dims.widthPx * 0.36),
                        height: Math.round(dims.heightPx * 0.36),
                        backgroundColor: '#fbbf24',
                      }}
                    />
                  </div>
                  <span className="font-display font-bold text-[9px] text-sky-300 leading-none mt-0.5 pointer-events-none">
                    MOVE
                  </span>
                </>
              ) : isPill ? (
                <div className="flex items-center gap-1 px-2 pointer-events-none">
                  <span
                    className="font-display font-bold text-[10px] leading-none uppercase tracking-wider"
                    style={{ color: spec.accentHex }}
                  >
                    DOMAIN READY
                  </span>
                </div>
              ) : isEmote ? (
                <>
                  <Smile className="w-3.5 h-3.5 pointer-events-none" style={{ color: spec.accentHex }} />
                  <span
                    className="font-display font-bold text-[8px] leading-none mt-0.5 pointer-events-none"
                    style={{ color: spec.accentHex }}
                  >
                    {spec.shortLabel}
                  </span>
                </>
              ) : (
                <>
                  <span
                    className="font-display font-bold text-[10px] leading-none pointer-events-none"
                    style={{ color: spec.accentHex }}
                  >
                    {spec.shortLabel}
                  </span>
                  <span className="font-mono-num text-[8px] text-slate-300 leading-none mt-0.5 pointer-events-none">
                    {spec.keyHint}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Compact Centered Dock in Upper Arena Safe Area (leaves top-left MAP, bottom buttons, and right skills 100% uncovered) */}
      {panelsHidden ? (
        <div
          className={`fixed top-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 transition-opacity ${
            isDragging ? 'opacity-15 pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          <button
            type="button"
            data-testid="hud-toggle-panels-btn"
            onClick={() => setPanelsHidden(false)}
            className="px-3 py-1.5 rounded-full bg-slate-900/95 hover:bg-slate-800 border border-slate-500 text-[11px] font-display font-bold text-amber-300 flex items-center gap-1.5 shadow-lg cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Show Panel</span>
          </button>
          <button
            type="button"
            data-testid="hud-save-btn"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.play('uiSelect');
              onSave(sanitizeHudLayout(draft));
              onClose();
            }}
            className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-[11px] flex items-center gap-1 shadow-lg cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </div>
      ) : (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-40 transition-opacity ${
            metrics.isNarrowPortrait ? 'top-[14%] w-[94vw] max-w-[366px]' : 'top-1.5 w-[min(450px,calc(100vw-240px))]'
          } ${isDragging ? 'opacity-15 pointer-events-none' : 'pointer-events-none'}`}
        >
          <div className="pointer-events-auto rounded-xl px-2.5 py-1.5 bg-slate-900/92 border border-slate-700/90 shadow-xl flex flex-col gap-1.5">
            {/* Row 1: Header + Presets + Save/Close */}
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-5 h-5 rounded-md bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-3 h-3" />
                </div>
                <span className="font-display font-bold text-[10px] uppercase tracking-wider text-white truncate">
                  1:1 HUD
                </span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[8px] font-bold uppercase shrink-0 ${
                    isCloudSynced
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                      : 'bg-sky-500/20 text-sky-200 border border-sky-400/50'
                  }`}
                >
                  {isCloudSynced ? 'Google' : 'Local'}
                </span>
              </div>

              <div className="flex items-center gap-1 flex-wrap justify-end">
                {(['default', 'compact', 'spread'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`hud-preset-${preset}`}
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.play('uiClick');
                      setDraft(applyHudPreset(preset));
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-display font-bold uppercase text-slate-200 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}

                <button
                  type="button"
                  data-testid="hud-reset-selected-btn"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiClick');
                    const def = DEFAULT_HUD_CONTROLS[selectedId];
                    updateControl(selectedId, def);
                  }}
                  title="Reset selected control"
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-semibold text-amber-300 flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Item</span>
                </button>

                <button
                  type="button"
                  data-testid="hud-reset-all-btn"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiClick');
                    setDraft(createDefaultHudLayout());
                  }}
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-950/70 border border-slate-600 hover:border-rose-400 text-[9px] font-semibold text-rose-300 cursor-pointer"
                >
                  Reset
                </button>

                <button
                  type="button"
                  data-testid="hud-toggle-panels-btn"
                  onClick={() => setPanelsHidden(true)}
                  title="Hide editor panel"
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-semibold text-slate-200 flex items-center gap-0.5 cursor-pointer"
                >
                  <EyeOff className="w-2.5 h-2.5" />
                  <span>Hide</span>
                </button>

                <button
                  type="button"
                  data-testid="hud-save-btn"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiSelect');
                    onSave(sanitizeHudLayout(draft));
                    onClose();
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-[10px] flex items-center gap-0.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-3 h-3" />
                  <span>Save</span>
                </button>

                <button
                  type="button"
                  data-testid="hud-cancel-btn"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('uiClick');
                    onClose();
                  }}
                  aria-label="Close HUD Customizer"
                  className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Row 2: Quick Control Pills */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {HUD_CONTROL_IDS.map((id) => {
                const spec = HUD_CONTROL_SPECS[id];
                const active = selectedId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.play('uiClick');
                      setSelectedId(id);
                    }}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-display font-bold uppercase whitespace-nowrap cursor-pointer shrink-0 ${
                      active
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {spec.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Row 3: Selected Control Name + Size/Opacity Sliders */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1.5 min-w-0 text-[10px]">
                <div className="flex items-center gap-1 min-w-0">
                  <Move className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="font-display font-bold text-white truncate">
                    {selectedSpec.label}
                  </span>
                  <span className="font-mono-num text-slate-400 shrink-0">
                    ({Math.round(selectedTransform.xPct)}%, {Math.round(selectedTransform.yPct)}%)
                  </span>
                </div>
                {selectedSpec.contextualNote && (
                  <span className="text-[8.5px] text-amber-300 truncate shrink-0">
                    {selectedSpec.contextualNote}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 items-center gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <label
                    htmlFor="hud-scale-slider"
                    className="text-[9px] font-display font-bold uppercase text-slate-300 shrink-0"
                  >
                    Size
                  </label>
                  <input
                    id="hud-scale-slider"
                    data-testid="hud-scale-slider"
                    type="range"
                    min={0.7}
                    max={1.5}
                    step={0.05}
                    value={selectedTransform.scale}
                    onChange={(e) =>
                      updateControl(selectedId, { scale: Number(e.target.value) })
                    }
                    className="flex-1 min-w-0 accent-amber-400 cursor-pointer"
                  />
                  <span
                    data-testid="hud-scale-value"
                    className="w-8 text-right font-mono-num text-[10px] font-bold text-amber-300 shrink-0"
                  >
                    {Math.round(selectedTransform.scale * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <label
                    htmlFor="hud-opacity-slider"
                    className="text-[9px] font-display font-bold uppercase text-slate-300 shrink-0"
                  >
                    Opac
                  </label>
                  <input
                    id="hud-opacity-slider"
                    data-testid="hud-opacity-slider"
                    type="range"
                    min={0.25}
                    max={1.0}
                    step={0.05}
                    value={selectedTransform.opacity}
                    onChange={(e) =>
                      updateControl(selectedId, { opacity: Number(e.target.value) })
                    }
                    className="flex-1 min-w-0 accent-sky-400 cursor-pointer"
                  />
                  <span
                    data-testid="hud-opacity-value"
                    className="w-8 text-right font-mono-num text-[10px] font-bold text-sky-300 shrink-0"
                  >
                    {Math.round(selectedTransform.opacity * 100)}%
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
