import React from 'react';
import { PROXIMITY_META, getProximityZone } from '../utils/distance';

interface ProximityGaugeProps {
  distanceCm: number | null;
}

export const ProximityGauge: React.FC<ProximityGaugeProps> = ({ distanceCm }) => {
  // Visual scale caps cleanly at 60 cm so the 10 cm and 30 cm thresholds are spacious and readable
  const scaleMax = distanceCm !== null && distanceCm > 60 ? Math.min(400, Math.ceil(distanceCm / 20) * 20) : 60;
  const pct = (value: number) => Math.max(0, Math.min(100, (value / scaleMax) * 100));

  const veryCloseEnd = pct(10);
  const nearbyEnd = pct(30);
  const markerPos = distanceCm !== null ? pct(distanceCm) : null;
  const zone = distanceCm !== null ? getProximityZone(distanceCm) : null;
  const meta = zone ? PROXIMITY_META[zone] : null;

  return (
    <div className="w-full pt-4">
      <div className="flex items-center justify-between text-xs text-slate-500 mb-2 font-mono tabular-nums">
        <span>0 cm (HC-SR04)</span>
        <span>Range scale: 0 – {scaleMax} cm</span>
      </div>

      {/* Horizontal proximity track */}
      <div className="relative h-9 rounded-md overflow-hidden bg-slate-100 border border-slate-200">
        {/* Very close zone: < 10 cm */}
        <div
          className="absolute inset-y-0 left-0 bg-red-500/15 border-r border-red-400/60"
          style={{ width: `${veryCloseEnd}%` }}
          title="Below 10 cm: Object Very Close"
        />
        {/* Nearby zone: 10–30 cm */}
        <div
          className="absolute inset-y-0 bg-amber-400/15 border-r border-amber-500/60"
          style={{ left: `${veryCloseEnd}%`, width: `${Math.max(0, nearbyEnd - veryCloseEnd)}%` }}
          title="10–30 cm: Object Nearby"
        />
        {/* Far away zone: > 30 cm */}
        <div
          className="absolute inset-y-0 right-0 bg-blue-600/10"
          style={{ left: `${nearbyEnd}%` }}
          title="Above 30 cm: Object Far Away"
        />

        {/* Active measurement fill + object marker */}
        {markerPos !== null && meta && (
          <>
            <div
              className="absolute inset-y-2.5 left-0 rounded-r-sm transition-all duration-300 ease-out opacity-85"
              style={{ width: `${Math.max(1.5, markerPos)}%`, backgroundColor: meta.accentColor }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 transition-all duration-300 ease-out"
              style={{ left: `calc(${markerPos}% - 1px)`, backgroundColor: '#0F172A' }}
              aria-hidden="true"
            />
          </>
        )}
      </div>

      {/* Scale tick labels */}
      <div className="relative h-5 mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
        <span className="absolute left-0">0</span>
        <span
          className="absolute -translate-x-1/2 text-red-700 font-medium"
          style={{ left: `${veryCloseEnd}%` }}
        >
          10
        </span>
        <span
          className="absolute -translate-x-1/2 text-amber-700 font-medium"
          style={{ left: `${nearbyEnd}%` }}
        >
          30
        </span>
        <span className="absolute right-0">{scaleMax}</span>
      </div>

      {/* Threshold legend (unboxed, clean typography with explicit text labels) */}
      <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className={`flex items-center gap-2 ${zone === 'very_close' ? 'font-semibold text-red-700' : 'text-slate-600'}`}>
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-red-600 shrink-0" aria-hidden="true" />
          <span>Very Close (&lt; 10 cm)</span>
        </div>
        <div className={`flex items-center gap-2 ${zone === 'nearby' ? 'font-semibold text-amber-700' : 'text-slate-600'}`}>
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-amber-500 shrink-0" aria-hidden="true" />
          <span>Nearby (10 – 30 cm)</span>
        </div>
        <div className={`flex items-center gap-2 ${zone === 'far_away' ? 'font-semibold text-blue-700' : 'text-slate-600'}`}>
          <span className="inline-block w-2.5 h-2.5 rounded-xs bg-blue-600 shrink-0" aria-hidden="true" />
          <span>Far Away (&gt; 30 cm)</span>
        </div>
      </div>
    </div>
  );
};
