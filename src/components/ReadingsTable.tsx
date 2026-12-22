import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { DistanceReading, ProximityZone } from '../types/sensor';
import { PROXIMITY_META, downloadCsv, formatFullDateTime } from '../utils/distance';

interface ReadingsTableProps {
  readings: DistanceReading[];
  channelId: string;
  isLoading: boolean;
  isConfigured: boolean;
  compact?: boolean;
  onViewAll?: () => void;
}

type StatusFilter = 'all' | ProximityZone;

export const ReadingsTable: React.FC<ReadingsTableProps> = ({
  readings,
  channelId,
  isLoading,
  isConfigured,
  compact = false,
  onViewAll,
}) => {
  const [filter, setFilter] = useState<StatusFilter>('all');

  const orderedReadings = useMemo(() => {
    const newestFirst = [...readings].reverse();
    const filtered = filter === 'all' ? newestFirst : newestFirst.filter((r) => r.status === filter);
    return compact ? filtered.slice(0, 8) : filtered;
  }, [readings, filter, compact]);

  const counts = useMemo(() => {
    let very_close = 0;
    let nearby = 0;
    let far_away = 0;
    for (const r of readings) {
      if (r.status === 'very_close') very_close++;
      else if (r.status === 'nearby') nearby++;
      else far_away++;
    }
    return { all: readings.length, very_close, nearby, far_away };
  }, [readings]);

  const filterOptions: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'very_close', label: 'Very Close', count: counts.very_close },
    { id: 'nearby', label: 'Nearby', count: counts.nearby },
    { id: 'far_away', label: 'Far Away', count: counts.far_away },
  ];

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Historical Readings
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Latest {readings.length > 0 ? readings.length : '0'} entries from ThingSpeak Field 1
            {compact && readings.length > 8 ? ` · Showing 8 most recent` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Interactive segmented filter control */}
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
            role="tablist"
            aria-label="Filter readings by distance status"
          >
            {filterOptions.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(opt.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                  {readings.length > 0 && (
                    <span className="ml-1 font-mono text-[11px] text-slate-400 tabular-nums">
                      {opt.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => downloadCsv(readings, channelId || 'sensor')}
            disabled={readings.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-medium text-slate-500">
              <th scope="col" className="py-2.5 px-5 whitespace-nowrap">Entry</th>
              <th scope="col" className="py-2.5 px-4 whitespace-nowrap">Date &amp; Time</th>
              <th scope="col" className="py-2.5 px-4 text-right whitespace-nowrap">Distance (cm)</th>
              <th scope="col" className="py-2.5 px-4 text-right whitespace-nowrap hidden sm:table-cell">Change</th>
              <th scope="col" className="py-2.5 px-5 whitespace-nowrap">Proximity Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {isLoading && readings.length === 0 ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx}>
                  <td className="py-3 px-5"><div className="h-4 w-12 bg-slate-100 rounded animate-pulse" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-36 bg-slate-100 rounded animate-pulse" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-16 ml-auto bg-slate-100 rounded animate-pulse" /></td>
                  <td className="py-3 px-4 hidden sm:table-cell"><div className="h-4 w-14 ml-auto bg-slate-100 rounded animate-pulse" /></td>
                  <td className="py-3 px-5"><div className="h-4 w-28 bg-slate-100 rounded animate-pulse" /></td>
                </tr>
              ))
            ) : orderedReadings.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 px-5 text-center text-sm text-slate-500">
                  {!isConfigured
                    ? 'Connect your ThingSpeak Channel ID to populate historical distance readings.'
                    : readings.length === 0
                      ? 'No Field 1 readings returned from ThingSpeak yet.'
                      : 'No readings match the selected status filter.'}
                </td>
              </tr>
            ) : (
              orderedReadings.map((reading, index) => {
                const meta = PROXIMITY_META[reading.status];
                const deltaDisplay =
                  reading.deltaCm === null
                    ? '—'
                    : `${reading.deltaCm > 0 ? '+' : ''}${reading.deltaCm.toFixed(1)}`;
                return (
                  <tr
                    key={`${reading.entryId ?? index}-${reading.createdAt}`}
                    className="hover:bg-blue-50/35 transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {reading.entryId !== null ? `#${reading.entryId}` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {formatFullDateTime(reading.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {reading.distanceCm.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap hidden sm:table-cell">
                      {deltaDisplay}
                    </td>
                    <td className={`py-3 px-5 text-xs font-medium whitespace-nowrap ${meta.textColor}`}>
                      {meta.label}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {compact && readings.length > 8 && onViewAll && (
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex justify-end">
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline transition-colors cursor-pointer"
          >
            View all {readings.length} readings →
          </button>
        </div>
      )}
    </section>
  );
};
