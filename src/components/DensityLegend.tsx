import React from 'react';
import { getLegendSteps, ZERO_FILL, type LegendStep } from '../utils/mapColors';

interface DensityLegendProps {
  label: string;
  maxCount: number;
  hasZero: boolean;
}

function formatRange(s: LegendStep): string {
  return s.min === s.max
    ? `${s.min.toLocaleString()} 間`
    : `${s.min.toLocaleString()}-${s.max.toLocaleString()} 間`;
}

/**
 * Stepped colour bar with count ticks at each step boundary, matching getRegionFill.
 */
export const DensityLegend: React.FC<DensityLegendProps> = ({ label, maxCount, hasZero }) => {
  const steps = getLegendSteps(maxCount);
  const last = steps[steps.length - 1];
  // A tick where each step starts, plus the overall maximum when the last step spans a range
  const ticks = steps.map((s) => s.min);
  if (last.max > last.min) ticks.push(last.max);

  return (
    <div className="mt-3 flex flex-wrap items-start justify-center gap-x-4 gap-y-2 text-xs text-[#6e5746]">
      <span className="font-medium leading-3">{label}</span>
      {hasZero && (
        <div className="flex flex-col items-center gap-1">
          <span
            className="block h-3 w-6 rounded-sm ring-1 ring-[#d9cdbb]"
            style={{ backgroundColor: ZERO_FILL }}
            title="0 間"
          />
          <span className="tabular-nums leading-none">0</span>
        </div>
      )}
      <div className="w-56 sm:w-64">
        <div
          className="flex h-3 overflow-hidden rounded-sm ring-1 ring-[#e0d0b8]"
          role="img"
          aria-label={`${label}色階：${steps.map(formatRange).join('、')}`}
        >
          {steps.map((s) => (
            <span
              key={s.color}
              className="flex-1"
              style={{ backgroundColor: s.color }}
              title={formatRange(s)}
            />
          ))}
        </div>
        <div className="relative mt-1 h-3" aria-hidden="true">
          {ticks.map((t, i) => (
            <span
              key={`${i}-${t}`}
              className="absolute top-0 -translate-x-1/2 tabular-nums leading-none"
              style={{ left: `${(i / steps.length) * 100}%` }}
            >
              {t.toLocaleString()}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
