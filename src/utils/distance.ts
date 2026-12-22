import {
  DistanceReading,
  DistanceStats,
  ProximityZone,
  ThingSpeakApiPayload,
} from '../types/sensor';

export const VERY_CLOSE_THRESHOLD_CM = 10;
export const NEARBY_THRESHOLD_CM = 30;
export const REFRESH_INTERVAL_SECONDS = 15;
export const MAX_READINGS = 20;
// Readings older than 2 minutes indicate the ESP32 stopped uploading recently
export const STALE_AFTER_MS = 120_000;

export function getProximityZone(distanceCm: number): ProximityZone {
  if (distanceCm < VERY_CLOSE_THRESHOLD_CM) {
    return 'very_close';
  }
  if (distanceCm <= NEARBY_THRESHOLD_CM) {
    return 'nearby';
  }
  return 'far_away';
}

export interface ProximityMeta {
  zone: ProximityZone;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  description: string;
  textColor: string;
  accentColor: string;
  surfaceClass: string;
  borderClass: string;
  barColor: string;
}

export const PROXIMITY_META: Record<ProximityZone, ProximityMeta> = {
  very_close: {
    zone: 'very_close',
    label: 'Object Very Close',
    shortLabel: 'Very Close',
    rangeLabel: 'Below 10 cm',
    description: 'Immediate proximity detected within the 10 cm alert zone.',
    textColor: 'text-red-700',
    accentColor: '#DC2626',
    surfaceClass: 'bg-red-50',
    borderClass: 'border-red-200',
    barColor: 'bg-red-600',
  },
  nearby: {
    zone: 'nearby',
    label: 'Object Nearby',
    shortLabel: 'Nearby',
    rangeLabel: '10 – 30 cm',
    description: 'Object is positioned within the intermediate 10 to 30 cm range.',
    textColor: 'text-amber-700',
    accentColor: '#D97706',
    surfaceClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
    barColor: 'bg-amber-500',
  },
  far_away: {
    zone: 'far_away',
    label: 'Object Far Away',
    shortLabel: 'Far Away',
    rangeLabel: 'Above 30 cm',
    description: 'Clear clearance beyond 30 cm from the ultrasonic transducer.',
    textColor: 'text-blue-700',
    accentColor: '#2563EB',
    surfaceClass: 'bg-blue-50',
    borderClass: 'border-blue-200',
    barColor: 'bg-blue-600',
  },
};

export function parseThingSpeakFeeds(payload: ThingSpeakApiPayload): DistanceReading[] {
  const valid: Array<{ entryId: number | null; createdAt: string; timestampMs: number; distanceCm: number }> = [];

  for (const item of payload.feeds) {
    if (!item.createdAt || item.field1 === null || item.field1 === '') {
      continue;
    }
    const parsedValue = Number.parseFloat(item.field1);
    const parsedTime = Date.parse(item.createdAt);
    if (!Number.isFinite(parsedValue) || !Number.isFinite(parsedTime)) {
      continue;
    }
    // HC-SR04 measures roughly 2–400 cm; allow 0+ valid positive/non-negative readings
    if (parsedValue < 0) {
      continue;
    }
    valid.push({
      entryId: item.entryId,
      createdAt: item.createdAt,
      timestampMs: parsedTime,
      distanceCm: Number(parsedValue.toFixed(2)),
    });
  }

  // Chronological order (oldest -> newest) for chart and delta calculation
  valid.sort((a, b) => a.timestampMs - b.timestampMs);
  const sliced = valid.slice(-MAX_READINGS);

  return sliced.map((item, idx) => {
    const prev = idx > 0 ? sliced[idx - 1] : null;
    const deltaCm = prev !== null ? Number((item.distanceCm - prev.distanceCm).toFixed(2)) : null;
    return {
      entryId: item.entryId,
      createdAt: item.createdAt,
      timestampMs: item.timestampMs,
      distanceCm: item.distanceCm,
      deltaCm,
      status: getProximityZone(item.distanceCm),
    };
  });
}

export function computeStats(readings: DistanceReading[]): DistanceStats {
  if (readings.length === 0) {
    return {
      min: null,
      max: null,
      avg: null,
      count: 0,
      veryCloseCount: 0,
      nearbyCount: 0,
      farAwayCount: 0,
    };
  }

  let min = readings[0].distanceCm;
  let max = readings[0].distanceCm;
  let sum = 0;
  let veryCloseCount = 0;
  let nearbyCount = 0;
  let farAwayCount = 0;

  for (const r of readings) {
    if (r.distanceCm < min) min = r.distanceCm;
    if (r.distanceCm > max) max = r.distanceCm;
    sum += r.distanceCm;
    if (r.status === 'very_close') veryCloseCount++;
    else if (r.status === 'nearby') nearbyCount++;
    else farAwayCount++;
  }

  return {
    min: Number(min.toFixed(1)),
    max: Number(max.toFixed(1)),
    avg: Number((sum / readings.length).toFixed(1)),
    count: readings.length,
    veryCloseCount,
    nearbyCount,
    farAwayCount,
  };
}

export function formatDistance(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(decimals);
}

export function formatFullDateTime(isoString: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function formatAxisTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatRelativeAge(isoString: string | null, nowMs: number): string {
  if (!isoString) return 'No timestamp';
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function buildCsvContent(readings: DistanceReading[], channelId: string): string {
  const header = ['Entry ID', 'Timestamp (ISO)', 'Local Date & Time', 'Distance (cm)', 'Delta (cm)', 'Status', 'Channel ID'];
  const rows = [...readings].reverse().map((r) => [
    r.entryId ?? '',
    r.createdAt,
    `"${formatFullDateTime(r.createdAt).replace(/"/g, '""')}"`,
    r.distanceCm.toFixed(2),
    r.deltaCm !== null ? r.deltaCm.toFixed(2) : '',
    `"${PROXIMITY_META[r.status].label}"`,
    channelId,
  ]);
  return [header.join(','), ...rows.map((row) => row.join(','))].join('\n');
}

export function downloadCsv(readings: DistanceReading[], channelId: string): void {
  const csv = buildCsvContent(readings, channelId);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  link.href = url;
  link.setAttribute('download', `ultrasonic-channel-${channelId}-${stamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
