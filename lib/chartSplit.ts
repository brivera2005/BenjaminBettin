export interface ChartSample {
  x: number;
  value: number;
}

export interface ZeroSplitSegment {
  positive: boolean;
  points: ChartSample[];
}

/**
 * Split a polyline so each segment stays on one side of zero.
 * Crossings insert a shared point exactly on zero.
 */
export function splitAtZero(samples: ChartSample[]): ZeroSplitSegment[] {
  if (samples.length === 0) return [];

  const segments: ZeroSplitSegment[] = [];
  let points: ChartSample[] = [samples[0]];
  let positive = samples[0].value >= 0;

  const close = () => {
    segments.push({ positive, points });
  };

  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const point = samples[i];
    const crosses = (prev.value < 0 && point.value > 0) || (prev.value > 0 && point.value < 0);
    if (crosses) {
      const denom = prev.value - point.value;
      const t = denom === 0 ? 0 : prev.value / denom;
      const cross: ChartSample = {
        x: prev.x + (point.x - prev.x) * t,
        value: 0,
      };
      points.push(cross);
      close();
      positive = point.value > 0;
      points = [cross, point];
      continue;
    }
    if (
      prev.value === 0 &&
      point.value !== 0 &&
      (point.value > 0) !== positive &&
      points.some((sample) => sample.value !== 0)
    ) {
      close();
      positive = point.value > 0;
      points = [prev, point];
      continue;
    }
    if (prev.value === 0 && point.value !== 0 && points.every((sample) => sample.value === 0)) {
      positive = point.value > 0;
    }
    points.push(point);
  }

  close();
  return segments;
}
