import React from 'react';
import type { FighterRadarStats } from '../shared/gameData.ts';

interface FighterSpiderRadarProps {
  stats: FighterRadarStats;
  accentColor: string;
  compact?: boolean;
}

const AXES: Array<{
  key: keyof FighterRadarStats;
  label: string;
  angleDeg: number;
}> = [
  { key: 'power', label: 'PWR', angleDeg: -90 },
  { key: 'speed', label: 'SPD', angleDeg: -30 },
  { key: 'range', label: 'RNG', angleDeg: 30 },
  { key: 'control', label: 'CTL', angleDeg: 90 },
  { key: 'mobility', label: 'MOB', angleDeg: 150 },
  { key: 'defense', label: 'DEF', angleDeg: 210 },
];

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius];
}

export const FighterSpiderRadar: React.FC<FighterSpiderRadarProps> = ({
  stats,
  accentColor,
  compact = false,
}) => {
  const cx = 110;
  const cy = 92;
  const maxR = 54;
  const rings = [0.34, 0.67, 1.0];

  const dataPoints = AXES.map((ax) => {
    const val = Math.max(1, Math.min(10, stats[ax.key] ?? 5));
    return polarPoint(cx, cy, (val / 10) * maxR, ax.angleDeg);
  });
  const polygonStr = dataPoints.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  return (
    <div
      data-testid="fighter-spider-radar"
      className="relative flex items-center justify-center select-none"
    >
      <svg
        viewBox="0 0 220 184"
        className={compact ? 'w-[144px] h-[120px]' : 'w-[172px] h-[144px] lg:w-[196px] lg:h-[164px]'}
        role="img"
        aria-label="Fighter 6-axis stat radar"
      >
        {/* Concentric Web Rings */}
        {rings.map((ratio, idx) => {
          const pts = AXES.map((ax) => polarPoint(cx, cy, maxR * ratio, ax.angleDeg))
            .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
            .join(' ');
          return (
            <polygon
              key={idx}
              points={pts}
              fill={idx === 2 ? 'rgba(248, 250, 252, 0.55)' : 'none'}
              stroke={idx === 2 ? 'rgba(100, 116, 139, 0.45)' : 'rgba(148, 163, 184, 0.4)'}
              strokeWidth={idx === 2 ? 1.2 : 0.9}
            />
          );
        })}

        {/* Radial Axes */}
        {AXES.map((ax) => {
          const [ex, ey] = polarPoint(cx, cy, maxR, ax.angleDeg);
          return (
            <line
              key={ax.key}
              x1={cx}
              y1={cy}
              x2={ex}
              y2={ey}
              stroke="rgba(148, 163, 184, 0.48)"
              strokeWidth={0.9}
            />
          );
        })}

        {/* Animated Stat Polygon */}
        <polygon
          points={polygonStr}
          fill={`${accentColor}44`}
          stroke={accentColor}
          strokeWidth={2.4}
          strokeLinejoin="round"
          className="transition-all duration-300 ease-out"
        />

        {/* Vertex Nodes */}
        {dataPoints.map(([px, py], i) => (
          <circle
            key={AXES[i].key}
            cx={px}
            cy={py}
            r={3.2}
            fill={accentColor}
            stroke="#0f172a"
            strokeWidth={1.1}
            className="transition-all duration-300 ease-out"
          />
        ))}

        {/* Axis Labels & Tabular Scores */}
        {AXES.map((ax) => {
          const val = stats[ax.key] ?? 5;
          const [lx, ly] = polarPoint(cx, cy, maxR + 21, ax.angleDeg);
          const textAnchor =
            Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end';
          const dyBase = ly < cy - 30 ? -2 : ly > cy + 30 ? 4 : 1;
          return (
            <g key={ax.key}>
              <text
                x={lx}
                y={ly + dyBase - 3}
                textAnchor={textAnchor}
                className="font-display font-bold fill-slate-700"
                style={{ fontSize: '9.5px', letterSpacing: '0.04em' }}
              >
                {ax.label}
              </text>
              <text
                x={lx}
                y={ly + dyBase + 8}
                textAnchor={textAnchor}
                className="font-mono-num font-bold fill-slate-950"
                style={{ fontSize: '9.5px' }}
              >
                {val}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
