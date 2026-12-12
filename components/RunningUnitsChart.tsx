'use client';

import { useId, useState, type PointerEvent } from 'react';
import { formatBoardDate, formatNet, toneClass } from '@/lib/scoreboardFormat';
import type { DisplayScale, PublicPoint } from '@/lib/scoreboardTypes';

interface RunningUnitsChartProps {
  points: PublicPoint[];
  scale: DisplayScale;
  asOf: string;
}

const W = 720;
const H = 220;
const PAD_L = 12;
const PAD_R = 12;
const PAD_T = 18;
const PAD_B = 16;

export function RunningUnitsChart({ points, scale, asOf }: RunningUnitsChartProps) {
  const gradientId = useId().replace(/:/g, '');
  const [active, setActive] = useState<number | null>(null);
  const selectedIndex = active != null && active < points.length ? active : null;

  if (points.length === 0) {
    return (
      <p className="py-16 text-center text-sm text-stone-500">No settled bets in this range.</p>
    );
  }

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const values = points.map((point) => point.cumulativeUnits);
  const minV = Math.min(0, ...values);
  const maxV = Math.max(0, ...values);
  const range = maxV - minV || 1;
  const toX = (index: number) =>
    points.length === 1 ? PAD_L + plotW / 2 : PAD_L + (index / (points.length - 1)) * plotW;
  const toY = (value: number) => PAD_T + plotH - ((value - minV) / range) * plotH;
  const zeroY = toY(0);
  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${toX(index).toFixed(2)} ${toY(point.cumulativeUnits).toFixed(2)}`)
    .join(' ');
  const area = `${line} L ${toX(points.length - 1).toFixed(2)} ${zeroY.toFixed(2)} L ${toX(0).toFixed(2)} ${zeroY.toFixed(2)} Z`;
  const last = points[points.length - 1];
  const positive = last.cumulativeUnits >= 0;
  const stroke = positive ? '#6ee7b7' : '#fda4af';
  const selected = selectedIndex == null ? null : points[selectedIndex];
  const tipLeft =
    selectedIndex == null ? 50 : Math.min(84, Math.max(16, (toX(selectedIndex) / W) * 100));

  const locate = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const plotLeft = (PAD_L / W) * rect.width;
    const plotRight = rect.width - (PAD_R / W) * rect.width;
    const t = (x - plotLeft) / Math.max(plotRight - plotLeft, 1);
    const index = Math.round(Math.min(1, Math.max(0, t)) * (points.length - 1));
    setActive(index);
  };

  return (
    <div className="relative">
      {selected && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-white/10 bg-[#0c1016]/95 px-2.5 py-1.5 shadow-lg"
          style={{ left: `${tipLeft}%` }}
        >
          <p className="text-[10px] uppercase tracking-wider text-stone-500">
            {formatBoardDate(selected.date, asOf)}
          </p>
          <p className={`text-sm font-semibold tabular-nums ${toneClass(selected.cumulativeUnits)}`}>
            {formatNet(selected.cumulativeUnits, scale)}
          </p>
          <p className="text-[11px] tabular-nums text-stone-400">
            Day {formatNet(selected.dayUnits, scale)}
          </p>
        </div>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y"
        role="img"
        aria-label={`Running result. Latest ${formatNet(last.cumulativeUnits, scale)}.`}
        tabIndex={0}
        onPointerMove={locate}
        onPointerDown={locate}
        onPointerLeave={() => setActive(null)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          setActive((current) => {
            const start = current ?? (event.key === 'ArrowLeft' ? points.length - 1 : 0);
            if (event.key === 'ArrowRight') return Math.min(points.length - 1, start + 1);
            return Math.max(0, start - 1);
          });
        }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={PAD_L}
          y1={zeroY}
          x2={W - PAD_R}
          y2={zeroY}
          stroke="rgba(255,255,255,0.12)"
          strokeDasharray="3 4"
        />
        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" stroke={stroke} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        {selected && selectedIndex != null && (
          <g>
            <line
              x1={toX(selectedIndex)}
              y1={PAD_T}
              x2={toX(selectedIndex)}
              y2={H - PAD_B}
              stroke="rgba(255,255,255,0.2)"
            />
            <circle cx={toX(selectedIndex)} cy={toY(selected.cumulativeUnits)} r="4.5" fill={stroke} />
          </g>
        )}
        <circle cx={toX(points.length - 1)} cy={toY(last.cumulativeUnits)} r="3.5" fill={stroke} />
      </svg>
      {points.length === 1 ? (
        <p className="mt-1 text-center text-[11px] text-stone-500">{formatBoardDate(points[0].date, asOf)}</p>
      ) : (
        <div className="mt-1 flex justify-between text-[11px] text-stone-500">
          <span>{formatBoardDate(points[0].date, asOf)}</span>
          <span>{formatBoardDate(last.date, asOf)}</span>
        </div>
      )}
    </div>
  );
}
