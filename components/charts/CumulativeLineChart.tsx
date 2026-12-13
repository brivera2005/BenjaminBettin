'use client';

import { useId } from 'react';
import { useDisplayMode } from '@/components/DisplayModeContext';
import { splitAtZero } from '@/lib/chartSplit';
import type { CumulativePoint } from '@/lib/betStats';

interface CumulativeLineChartProps {
  points: CumulativePoint[];
}

const GREEN = '#3DFA9A';
const RED = '#FF4D6A';

export function CumulativeLineChart({ points }: CumulativeLineChartProps) {
  const { formatAmount } = useDisplayMode();
  const rawId = useId().replace(/:/g, '');
  const posId = `${rawId}-pos`;
  const negId = `${rawId}-neg`;
  if (points.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-stone-600">Chart builds as you settle bets.</p>
    );
  }

  const width = Math.max(points.length * 12, 280);
  const height = 148;
  const padX = 12;
  const padY = 16;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const values = points.map((p) => p.cumulative);
  const minV = Math.min(0, ...values);
  const maxV = Math.max(0, ...values);
  const range = maxV - minV || 1;

  const toX = (i: number) => padX + (i / Math.max(points.length - 1, 1)) * chartW;
  const toY = (v: number) => padY + chartH - ((v - minV) / range) * chartH;
  const zeroY = toY(0);
  const segments = splitAtZero(points.map((point, index) => ({ x: toX(index), value: point.cumulative })));
  const last = points[points.length - 1];

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mx-auto min-w-full"
        role="img"
        aria-label="Cumulative profit over time"
      >
        <defs>
          <linearGradient id={posId} gradientUnits="userSpaceOnUse" x1="0" y1={padY} x2="0" y2={zeroY}>
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.35" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={negId} gradientUnits="userSpaceOnUse" x1="0" y1={height - padY} x2="0" y2={zeroY}>
            <stop offset="0%" stopColor={RED} stopOpacity="0.4" />
            <stop offset="100%" stopColor={RED} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={zeroY}
          x2={width - padX}
          y2={zeroY}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
          strokeDasharray="4 4"
        />
        {segments.map((segment, index) => {
          if (segment.points.length < 2 || segment.points.every((point) => point.value === 0)) return null;
          const svgPoints = segment.points.map((point) => ({ x: point.x, y: toY(point.value) }));
          const line = svgPoints
            .map((point, pointIndex) => `${pointIndex === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
            .join(' ');
          const first = svgPoints[0];
          const end = svgPoints[svgPoints.length - 1];
          const area = `${line} L ${end.x.toFixed(2)} ${zeroY.toFixed(2)} L ${first.x.toFixed(2)} ${zeroY.toFixed(2)} Z`;
          return (
            <g key={`${segment.positive ? 'up' : 'down'}-${index}`}>
              <path d={area} fill={`url(#${segment.positive ? posId : negId})`} />
              <path
                d={line}
                fill="none"
                stroke={segment.positive ? GREEN : RED}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          );
        })}
        {points.length <= 24 &&
          points.map((p, i) => (
            <circle
              key={`${p.date}-${i}`}
              cx={toX(i)}
              cy={toY(p.cumulative)}
              r="2.5"
              fill={p.cumulative >= 0 ? GREEN : RED}
            >
              <title>
                {p.label}: {formatAmount(p.cumulative)}
              </title>
            </circle>
          ))}
        <text
          x={width - padX}
          y={padY - 2}
          textAnchor="end"
          fill={last.cumulative >= 0 ? GREEN : RED}
          fontSize="10"
          fontWeight="600"
        >
          {formatAmount(last.cumulative)}
        </text>
      </svg>
    </div>
  );
}
