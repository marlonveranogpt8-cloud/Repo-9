export type TsbHudControlId =
  | 'joystick'
  | 'hpSkills'
  | 'm1'
  | 'dash'
  | 'block'
  | 'jump'
  | 'utility';

export interface TsbHudControlTransform {
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
}

export interface TsbHudLayout {
  version: 1;
  customized: boolean;
  controls: Partial<Record<TsbHudControlId, TsbHudControlTransform>>;
}

export interface TsbHudControlSpec {
  id: TsbHudControlId;
  label: string;
  shortLabel: string;
  accentHex: string;
}

export const TSB_HUD_CONTROL_IDS: TsbHudControlId[] = [
  'joystick',
  'hpSkills',
  'm1',
  'dash',
  'block',
  'jump',
  'utility',
];

export const TSB_HUD_CONTROL_SPECS: Record<TsbHudControlId, TsbHudControlSpec> = {
  joystick: {
    id: 'joystick',
    label: 'Move Joystick',
    shortLabel: 'MOVE',
    accentHex: '#38bdf8',
  },
  hpSkills: {
    id: 'hpSkills',
    label: 'HP & Skills 1–4',
    shortLabel: 'HP + SKILLS',
    accentHex: '#f43f5e',
  },
  m1: {
    id: 'm1',
    label: 'Attack (M1)',
    shortLabel: 'M1',
    accentHex: '#fbbf24',
  },
  dash: {
    id: 'dash',
    label: 'Dash (Q)',
    shortLabel: 'DASH',
    accentHex: '#f59e0b',
  },
  block: {
    id: 'block',
    label: 'Block (F)',
    shortLabel: 'BLOCK',
    accentHex: '#38bdf8',
  },
  jump: {
    id: 'jump',
    label: 'Jump (Space)',
    shortLabel: 'JUMP',
    accentHex: '#cbd5e1',
  },
  utility: {
    id: 'utility',
    label: 'Debris & Emote',
    shortLabel: 'DEBRIS / EMOTE',
    accentHex: '#94a3b8',
  },
};

export const TSB_HUD_LAYOUT_STORAGE_KEY = 'koopal_tsb_hud_layout_v1';

export function clampTsbHudValue(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function getDefaultTsbHudControls(
  viewportW: number,
  viewportH: number,
  isTouch: boolean
): Record<TsbHudControlId, TsbHudControlTransform> {
  const isPortrait = viewportW < 640 && viewportH > viewportW;

  if (isPortrait) {
    return {
      joystick: { xPct: 20, yPct: 71, scale: 1.0, opacity: 0.94 },
      hpSkills: { xPct: 50, yPct: 90, scale: 0.96, opacity: 0.98 },
      m1: { xPct: 83, yPct: 74, scale: 1.08, opacity: 0.96 },
      dash: { xPct: 65, yPct: 74, scale: 0.98, opacity: 0.94 },
      block: { xPct: 65, yPct: 63, scale: 0.98, opacity: 0.94 },
      jump: { xPct: 83, yPct: 63, scale: 0.98, opacity: 0.94 },
      utility: { xPct: 74, yPct: 53, scale: 0.95, opacity: 0.92 },
    };
  }

  if (isTouch || viewportW <= 960 || viewportH <= 540) {
    // Landscape Phone / Tablet: ample inward clearance from corners so thumb can pull backward/left freely
    return {
      joystick: { xPct: 12.5, yPct: 74, scale: 1.0, opacity: 0.94 },
      hpSkills: { xPct: 50, yPct: 86.5, scale: 0.96, opacity: 0.98 },
      m1: { xPct: 88, yPct: 80, scale: 1.08, opacity: 0.96 },
      dash: { xPct: 78, yPct: 80, scale: 0.98, opacity: 0.94 },
      block: { xPct: 78, yPct: 62, scale: 0.98, opacity: 0.94 },
      jump: { xPct: 88, yPct: 62, scale: 0.98, opacity: 0.94 },
      utility: { xPct: 83, yPct: 45, scale: 0.95, opacity: 0.92 },
    };
  }

  // Desktop default
  return {
    joystick: { xPct: 10, yPct: 80, scale: 1.0, opacity: 0.94 },
    hpSkills: { xPct: 50, yPct: 89, scale: 1.0, opacity: 0.98 },
    m1: { xPct: 90, yPct: 82, scale: 1.05, opacity: 0.96 },
    dash: { xPct: 82, yPct: 82, scale: 1.0, opacity: 0.94 },
    block: { xPct: 82, yPct: 68, scale: 1.0, opacity: 0.94 },
    jump: { xPct: 90, yPct: 68, scale: 1.0, opacity: 0.94 },
    utility: { xPct: 50, yPct: 74, scale: 1.0, opacity: 0.95 },
  };
}

export function createDefaultTsbHudLayout(): TsbHudLayout {
  return {
    version: 1,
    customized: false,
    controls: {},
  };
}

export function sanitizeTsbHudLayout(raw: unknown): TsbHudLayout {
  if (!raw || typeof raw !== 'object') {
    return createDefaultTsbHudLayout();
  }
  const obj = raw as { customized?: unknown; controls?: Record<string, unknown> };
  const controls: Partial<Record<TsbHudControlId, TsbHudControlTransform>> = {};
  if (obj.controls && typeof obj.controls === 'object') {
    for (const id of TSB_HUD_CONTROL_IDS) {
      const entry = obj.controls[id] as Partial<TsbHudControlTransform> | undefined;
      if (!entry || typeof entry !== 'object') continue;
      if (
        typeof entry.xPct === 'number' &&
        typeof entry.yPct === 'number' &&
        typeof entry.scale === 'number'
      ) {
        controls[id] = {
          xPct: Math.round(clampTsbHudValue(entry.xPct, 6, 94) * 10) / 10,
          yPct: Math.round(clampTsbHudValue(entry.yPct, 12, 93) * 10) / 10,
          scale: Math.round(clampTsbHudValue(entry.scale, 0.65, 1.65) * 100) / 100,
          opacity: Math.round(clampTsbHudValue(typeof entry.opacity === 'number' ? entry.opacity : 0.95, 0.35, 1.0) * 100) / 100,
        };
      }
    }
  }
  return {
    version: 1,
    customized: Boolean(obj.customized && Object.keys(controls).length > 0),
    controls,
  };
}

export function resolveTsbHudControl(
  layout: TsbHudLayout,
  id: TsbHudControlId,
  viewportW: number,
  viewportH: number,
  isTouch: boolean
): TsbHudControlTransform {
  const defaults = getDefaultTsbHudControls(viewportW, viewportH, isTouch);
  const base = defaults[id];
  const saved = layout.customized ? layout.controls[id] : undefined;
  if (!saved) return base;
  return {
    xPct: clampTsbHudValue(saved.xPct, 6, 94),
    yPct: clampTsbHudValue(saved.yPct, 12, 93),
    scale: clampTsbHudValue(saved.scale, 0.65, 1.65),
    opacity: clampTsbHudValue(saved.opacity, 0.35, 1.0),
  };
}

export function applyTsbHudPreset(
  preset: 'compact' | 'standard' | 'large',
  viewportW: number,
  viewportH: number,
  isTouch: boolean
): TsbHudLayout {
  const defaults = getDefaultTsbHudControls(viewportW, viewportH, isTouch);
  if (preset === 'standard') {
    return createDefaultTsbHudLayout();
  }
  const scaleMult = preset === 'compact' ? 0.82 : 1.24;
  const controls: Partial<Record<TsbHudControlId, TsbHudControlTransform>> = {};
  for (const id of TSB_HUD_CONTROL_IDS) {
    const base = defaults[id];
    controls[id] = {
      ...base,
      scale: Math.round(clampTsbHudValue(base.scale * scaleMult, 0.65, 1.65) * 100) / 100,
    };
  }
  return {
    version: 1,
    customized: true,
    controls,
  };
}

export function loadSavedTsbHudLayout(): TsbHudLayout {
  if (typeof window === 'undefined') return createDefaultTsbHudLayout();
  try {
    const raw = localStorage.getItem(TSB_HUD_LAYOUT_STORAGE_KEY);
    if (!raw) return createDefaultTsbHudLayout();
    return sanitizeTsbHudLayout(JSON.parse(raw));
  } catch {
    return createDefaultTsbHudLayout();
  }
}

export function saveTsbHudLayout(layout: TsbHudLayout): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(TSB_HUD_LAYOUT_STORAGE_KEY, JSON.stringify(sanitizeTsbHudLayout(layout)));
  } catch {
    // ignore storage errors
  }
}
