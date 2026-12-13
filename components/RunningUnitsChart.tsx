'use client';

import { useId, useState, type PointerEvent } from 'react';
import { splitAtZero } from '@/lib/chartSplit';
import { formatBoardDate, formatNet, toneClass } from '@/lib/scoreboardFormat';
import type { DisplayScale, PublicPoint } from '@/lib/scoreboardTypes';

interface RunningUnitsChartProps {
  points: PublicPoint[];
  scale: DisplayScale;
  asOf: string;
}

const W = 720;
const H = 228;
const PAD_L = 12;
const PAD_R = 16;
const PAD_T = 18;
const PAD_B = 16;
const GREEN = '#3DFA9A';
const RED = '#FF4D6A';

export function RunningUnitsChart({ points, scale, asOf }: RunningUnitsChartProps) {
  const rawId = useId().replace(/:/g, '');
  const posId = `${rawId}-pos`;
  const negId = `${rawId}-neg`;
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
  const samples = points.map((point, index) => ({ x: toX(index), value: point.cumulativeUnits }));
  const segments = splitAtZero(samples);
  const last = points[points.length - 1];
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

  const colorFor = (value: number) => (value >= 0 ? GREEN : RED);

  return (
    <div className="relative">
      <div className="mb-1 flex justify-end gap-3 text-[10px] font-semibold uppercase tracking-[0.14em]">
        <span className="inline-flex items-center gap-1.5 text-[#8dffc0]">
          <span className="h-0.5 w-3.5 rounded-full bg-[#3DFA9A]" />
          Above 0
        </span>
        <span className="inline-flex items-center gap-1.5 text-[#ff9aab]">
          <span className="h-0.5 w-3.5 rounded-full bg-[#FF4D6A]" />
          Below 0
        </span>
      </div>
      {selected && (
        <div
          className="pointer-events-none absolute top-6 z-10 -translate-x-1/2 rounded-lg border border-white/10 bg-[#06070b]/95 px-2.5 py-1.5 shadow-lg"
          style={{ left: `${tipLeft}%` }}
        >
          <p className="text-[10px] uppercase tracking-wider text-stone-500">
            {formatBoardDate(selected.date, asOf)}
          </p>
          <p className={`text-sm font-semibold tabular-nums ${toneClass(selected.cumulativeUnits)}`}>
            {formatNet(selected.cumulativeUnits, scale)}
          </p>
          {selected.dayUnits !== 0 && selected.dayUnits !== selected.cumulativeUnits && (
            <p className="text-[11px] tabular-nums text-stone-400">
              Day {formatNet(selected.dayUnits, scale)}
            </p>
          )}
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
          <linearGradient id={posId} gradientUnits="userSpaceOnUse" x1="0" y1={PAD_T} x2="0" y2={zeroY}>
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.42" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0.03" />
          </linearGradient>
          <linearGradient id={negId} gradientUnits="userSpaceOnUse" x1="0" y1={H - PAD_B} x2="0" y2={zeroY}>
            <stop offset="0%" stopColor={RED} stopOpacity="0.45" />
            <stop offset="100%" stopColor={RED} stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <line
          x1={PAD_L}
          y1={zeroY}
          x2={W - PAD_R}
          y2={zeroY}
          stroke="rgba(255,255,255,0.28)"
          strokeDasharray="3 4"
        />
        <text x={W - PAD_R} y={zeroY - 5} textAnchor="end" fill="rgba(255,255,255,0.38)" fontSize="10">
          0
        </text>
        {segments.map((segment, index) => {
          if (segment.points.length < 2 || segment.points.every((point) => point.value === 0)) return null;
          const svgPoints = segment.points.map((point) => ({ x: point.x, y: toY(point.value) }));
          const line = svgPoints
            .map((point, pointIndex) => `${pointIndex === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
            .join(' ');
          const first = svgPoints[0];
          const end = svgPoints[svgPoints.length - 1];
          const area = `${line} L ${end.x.toFixed(2)} ${zeroY.toFixed(2)} L ${first.x.toFixed(2)} ${zeroY.toFixed(2)} Z`;
          const positive = segment.positive;
          return (
            <g key={`${positive ? 'up' : 'down'}-${index}`}>
              <path d={area} fill={`url(#${positive ? posId : negId})`} />
              <path
                d={line}
                fill="none"
                stroke={positive ? GREEN : RED}
                strokeWidth="2.4"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          );
        })}
        {selected && selectedIndex != null && (
          <g>
            <line
              x1={toX(selectedIndex)}
              y1={PAD_T}
              x2={toX(selectedIndex)}
              y2={H - PAD_B}
              stroke="rgba(255,255,255,0.22)"
            />
            <circle
              cx={toX(selectedIndex)}
              cy={toY(selected.cumulativeUnits)}
              r="4.5"
              fill={colorFor(selected.cumulativeUnits)}
            />
          </g>
        )}
        <circle cx={toX(points.length - 1)} cy={toY(last.cumulativeUnits)} r="3.6" fill={colorFor(last.cumulativeUnits)} />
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
