import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  Radar,
  RefreshCw,
  Settings2,
  WifiOff,
} from 'lucide-react';
import {
  ConnectionState,
  DistanceReading,
  SensorConfig,
  ServerConfigStatus,
  ThingSpeakApiPayload,
  ThingSpeakChannelInfo,
} from './types/sensor';
import {
  PROXIMITY_META,
  REFRESH_INTERVAL_SECONDS,
  STALE_AFTER_MS,
  computeStats,
  formatDistance,
  formatFullDateTime,
  formatRelativeAge,
  parseThingSpeakFeeds,
} from './utils/distance';
import { DistanceChart } from './components/DistanceChart';
import { ProximityGauge } from './components/ProximityGauge';
import { ReadingsTable } from './components/ReadingsTable';
import { ChannelSettingsModal } from './components/ChannelSettingsModal';
import { SetupGuideView } from './components/SetupGuideView';

type ActiveTab = 'dashboard' | 'history' | 'setup';

const STORAGE_KEY = 'ultrasonic_thingspeak_config_v1';

function loadStoredConfig(): SensorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { channelId: '', readApiKey: '' };
    const parsed = JSON.parse(raw) as Partial<SensorConfig>;
    return {
      channelId: typeof parsed.channelId === 'string' ? parsed.channelId.trim() : '',
      readApiKey: typeof parsed.readApiKey === 'string' ? parsed.readApiKey.trim() : '',
    };
  } catch {
    return { channelId: '', readApiKey: '' };
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [config, setConfig] = useState<SensorConfig>(() => loadStoredConfig());
  const [serverStatus, setServerStatus] = useState<ServerConfigStatus>({
    hasEnvChannel: false,
    envChannelId: null,
    hasEnvReadKey: false,
  });
  const [configLoaded, setConfigLoaded] = useState(false);

  const [readings, setReadings] = useState<DistanceReading[]>([]);
  const [channelInfo, setChannelInfo] = useState<ThingSpeakChannelInfo | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(REFRESH_INTERVAL_SECONDS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const abortRef = useRef<AbortController | null>(null);

  const effectiveChannelId = config.channelId || serverStatus.envChannelId || '';
  const isConfigured = Boolean(effectiveChannelId);

  // Check if optional server-side ThingSpeak defaults are present
  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerConfigStatus | null) => {
        if (!active || !data) return;
        setServerStatus({
          hasEnvChannel: Boolean(data.hasEnvChannel),
          envChannelId: data.envChannelId ?? null,
          hasEnvReadKey: Boolean(data.hasEnvReadKey),
        });
      })
      .catch(() => {
        // Ignore if config probe fails; user can configure manually
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Tick every second for countdown + relative timestamp freshness
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const fetchSensorData = useCallback(async () => {
    if (!effectiveChannelId) {
      setReadings([]);
      setChannelInfo(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    try {
      const headers: HeadersInit = { Accept: 'application/json' };
      if (config.readApiKey) {
        headers['x-thingspeak-read-key'] = config.readApiKey;
      }

      const params = new URLSearchParams({ results: '20' });
      if (config.channelId) {
        params.set('channelId', config.channelId);
      }

      const res = await fetch(`/api/thingspeak?${params.toString()}`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          body && typeof body.message === 'string'
            ? body.message
            : `Unable to retrieve data from ThingSpeak (HTTP ${res.status}).`;
        setErrorMessage(msg);
        return;
      }

      const payload = body as ThingSpeakApiPayload;
      const parsedReadings = parseThingSpeakFeeds(payload);
      setChannelInfo(payload.channel);
      setReadings(parsedReadings);
      setLastFetchedAt(payload.fetchedAt);
      setErrorMessage(null);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setErrorMessage('Network error while connecting to ThingSpeak Cloud. Retrying automatically.');
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
        setSecondsLeft(REFRESH_INTERVAL_SECONDS);
      }
    }
  }, [effectiveChannelId, config.channelId, config.readApiKey]);

  // Initial fetch whenever channel configuration changes
  useEffect(() => {
    if (!configLoaded) return;
    fetchSensorData();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [configLoaded, fetchSensorData]);

  // Auto-refresh every 15 seconds when configured and unpaused
  useEffect(() => {
    if (!isConfigured || !autoRefresh || !configLoaded) {
      return;
    }

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void fetchSensorData();
          return REFRESH_INTERVAL_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isConfigured, autoRefresh, configLoaded, fetchSensorData]);

  const handleSaveConfig = (next: SensorConfig) => {
    setConfig(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    setSecondsLeft(REFRESH_INTERVAL_SECONDS);
  };

  const handleClearConfig = () => {
    setConfig({ channelId: '', readApiKey: '' });
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setReadings([]);
    setChannelInfo(null);
    setErrorMessage(null);
    setLastFetchedAt(null);
  };

  const latestReading = readings.length > 0 ? readings[readings.length - 1] : null;
  const stats = useMemo(() => computeStats(readings), [readings]);
  const proximityMeta = latestReading ? PROXIMITY_META[latestReading.status] : null;

  const connectionState: ConnectionState = useMemo(() => {
    if (!isConfigured) return 'unconfigured';
    if (isLoading && !lastFetchedAt) return 'loading';
    if (errorMessage) return 'error';
    if (!latestReading) return 'no_data';
    const ageMs = nowMs - latestReading.timestampMs;
    return ageMs <= STALE_AFTER_MS ? 'connected' : 'stale';
  }, [isConfigured, isLoading, lastFetchedAt, errorMessage, latestReading, nowMs]);

  const connectionSummary = useMemo(() => {
    switch (connectionState) {
      case 'connected':
        return {
          label: 'ESP32 Connected',
          detail: 'Receiving live updates',
          textClass: 'text-blue-700',
          dotClass: 'bg-blue-600',
          icon: <Radar className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />,
        };
      case 'stale':
        return {
          label: 'Connected · Delayed',
          detail: 'Last upload over 2 min ago',
          textClass: 'text-amber-700',
          dotClass: 'bg-amber-500',
          icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />,
        };
      case 'no_data':
        return {
          label: 'Awaiting Data',
          detail: 'No Field 1 readings yet',
          textClass: 'text-slate-600',
          dotClass: 'bg-slate-400',
          icon: <Radar className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />,
        };
      case 'loading':
        return {
          label: 'Connecting…',
          detail: 'Querying ThingSpeak Cloud',
          textClass: 'text-blue-700',
          dotClass: 'bg-blue-500',
          icon: <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" aria-hidden="true" />,
        };
      case 'error':
        return {
          label: 'Connection Error',
          detail: 'Check Channel ID or network',
          textClass: 'text-red-700',
          dotClass: 'bg-red-600',
          icon: <WifiOff className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />,
        };
      default:
        return {
          label: 'Not Connected',
          detail: 'Channel setup required',
          textClass: 'text-slate-600',
          dotClass: 'bg-slate-400',
          icon: <WifiOff className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />,
        };
    }
  }, [connectionState]);

  const proximityIcon = latestReading ? (
    latestReading.status === 'very_close' ? (
      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" aria-hidden="true" />
    ) : latestReading.status === 'nearby' ? (
      <Radar className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
    ) : (
      <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
    )
  ) : (
    <Radar className="w-5 h-5 text-slate-400 shrink-0" aria-hidden="true" />
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones — Wordmark | 3 single-line Nav links | 1 primary CTA */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
          >
            <span className="sm:hidden">Ultrasonic</span>
            <span className="hidden sm:inline">Smart Ultrasonic</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-3 sm:gap-7 text-xs sm:text-sm font-medium"
          >
            {(
              [
                { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Live' },
                { id: 'history', label: 'History', mobileLabel: 'History' },
                { id: 'setup', label: 'Setup Guide', mobileLabel: 'Setup' },
              ] as Array<{ id: ActiveTab; label: string; mobileLabel: string }>
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
                    active
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <span className="sm:hidden">{item.mobileLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Channel Settings</span>
              <span className="sm:hidden">Connect</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Workspace Title & Live Polling Controls */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-6 border-b border-slate-200 mb-6">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
              SMART ULTRASONIC DISTANCE MONITORING SYSTEM
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span>ESP32 · HC-SR04 Sensor</span>
              <span aria-hidden="true">·</span>
              <span>
                {effectiveChannelId ? (
                  <>
                    ThingSpeak Channel{' '}
                    <span className="font-mono text-slate-700">#{effectiveChannelId}</span>
                    {channelInfo?.name && channelInfo.name !== `Channel ${effectiveChannelId}`
                      ? ` (${channelInfo.name})`
                      : ''}
                  </>
                ) : (
                  'ThingSpeak Cloud (Field 1)'
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`inline-flex items-center gap-1.5 font-medium ${connectionSummary.textClass}`}>
                <span
                  className={`inline-block w-2 h-2 rounded-full ${connectionSummary.dotClass}`}
                  aria-hidden="true"
                />
                {connectionSummary.label}
              </span>
            </div>
          </div>

          {/* Polling controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isConfigured && (
              <button
                type="button"
                onClick={() => setAutoRefresh((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {autoRefresh ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span className="font-mono tabular-nums">Auto · {secondsLeft}s</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    <span>Paused</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!isConfigured) {
                  setSettingsOpen(true);
                } else {
                  setSecondsLeft(REFRESH_INTERVAL_SECONDS);
                  void fetchSensorData();
                }
              }}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              {isConfigured ? 'Refresh Now' : 'Connect Channel'}
            </button>
          </div>
        </div>

        {/* Error banner when ThingSpeak request fails */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 bg-red-50 border border-red-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-red-800 leading-relaxed">
                <span className="font-semibold">ThingSpeak Sync Issue:</span> {errorMessage}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="text-xs font-medium text-red-800 underline hover:text-red-950 whitespace-nowrap self-start sm:self-center cursor-pointer"
            >
              Update Settings
            </button>
          </div>
        )}

        {/* Setup prompt bar when no channel is configured */}
        {configLoaded && !isConfigured && activeTab === 'dashboard' && (
          <section className="mb-6 bg-blue-50/70 border border-blue-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="text-sm font-semibold text-slate-900">
                Connect your ThingSpeak Channel to start monitoring
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Enter your numeric Channel ID (and Read API Key if the channel is private) to retrieve live ultrasonic distance readings from Field 1 every 15 seconds. Need ESP32 wiring and firmware? Open the Setup Guide.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('setup')}
                className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                View Setup Guide
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Enter Channel ID
              </button>
            </div>
          </section>
        )}

        {activeTab === 'dashboard' && (
          <div className="space-y-6 view-enter">
            {/* Primary Measurement Hero Split (Current Distance + Connection/Status Panel) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Dominant Anchor: Large Digital Distance Display */}
              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">Current Distance Measurement</span>
                    <span className="font-mono tabular-nums">
                      {latestReading
                        ? `Updated ${formatRelativeAge(latestReading.createdAt, nowMs)}`
                        : 'Field 1 · Ultrasonic'}
                    </span>
                  </div>

                  <div className="mt-5 flex items-baseline gap-2.5">
                    <span
                      className="font-mono font-semibold text-slate-900 tabular-nums tracking-tight leading-none text-5xl sm:text-6xl lg:text-7xl"
                      aria-live="polite"
                    >
                      {formatDistance(latestReading?.distanceCm ?? null, 1)}
                    </span>
                    <span className="font-mono text-xl sm:text-2xl font-medium text-slate-400">
                      cm
                    </span>
                  </div>

                  {latestReading && latestReading.deltaCm !== null ? (
                    <p className="mt-2.5 text-xs text-slate-500 font-mono tabular-nums">
                      {latestReading.deltaCm === 0
                        ? 'No change from previous reading'
                        : `${latestReading.deltaCm > 0 ? '+' : ''}${latestReading.deltaCm.toFixed(1)} cm vs previous entry`}
                    </p>
                  ) : (
                    <p className="mt-2.5 text-xs text-slate-500">
                      {isConfigured
                        ? 'Waiting for distance telemetry from ESP32 via ThingSpeak'
                        : 'Connect a ThingSpeak channel to view live centimetre measurements'}
                    </p>
                  )}
                </div>

                <ProximityGauge distanceCm={latestReading?.distanceCm ?? null} />
              </section>

              {/* Right Column: Distance Status Indicator + Connection & Timestamp */}
              <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
                {/* Distance Status Block */}
                <div
                  className={`rounded-lg border p-4 ${
                    proximityMeta
                      ? `${proximityMeta.surfaceClass} ${proximityMeta.borderClass}`
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">{proximityIcon}</div>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 font-medium">Distance Status</p>
                      <p
                        className={`text-lg font-semibold mt-0.5 ${
                          proximityMeta ? proximityMeta.textColor : 'text-slate-700'
                        }`}
                      >
                        {proximityMeta ? proximityMeta.label : 'No Reading Available'}
                      </p>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {proximityMeta
                          ? `${proximityMeta.rangeLabel} · ${proximityMeta.description}`
                          : 'Thresholds: < 10 cm Very Close · 10–30 cm Nearby · > 30 cm Far Away.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Connection & Timestamp metadata list */}
                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-xs text-slate-500">ESP32 Connection</dt>
                    <dd className={`inline-flex items-center gap-1.5 text-xs font-semibold ${connectionSummary.textClass}`}>
                      {connectionSummary.icon}
                      <span>{connectionSummary.label}</span>
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-xs text-slate-500">Last Updated</dt>
                    <dd className="font-mono text-xs text-slate-800 tabular-nums text-right">
                      {latestReading ? formatFullDateTime(latestReading.createdAt) : '—'}
                    </dd>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-xs text-slate-500">Last Cloud Check</dt>
                    <dd className="font-mono text-xs text-slate-600 tabular-nums text-right">
                      {lastFetchedAt ? formatFullDateTime(lastFetchedAt) : '—'}
                    </dd>
                  </div>
                  <div className="pt-2.5 flex items-center justify-between gap-4">
                    <dt className="text-xs text-slate-500">Refresh Cadence</dt>
                    <dd className="font-mono text-xs text-slate-800 tabular-nums">
                      Every {REFRESH_INTERVAL_SECONDS}s ({autoRefresh ? 'active' : 'paused'})
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            {/* Full-width 4-Column Summary Metric Strip (Derived strictly from live readings) */}
            <section
              aria-label="Reading summary statistics"
              className="bg-slate-200/80 border border-slate-200 rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px"
            >
              <div className="bg-white p-5">
                <p className="text-xs text-slate-500">Minimum Distance</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatDistance(stats.min)}
                  <span className="text-xs font-normal text-slate-400 ml-1">cm</span>
                </p>
              </div>
              <div className="bg-white p-5">
                <p className="text-xs text-slate-500">Average Distance</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatDistance(stats.avg)}
                  <span className="text-xs font-normal text-slate-400 ml-1">cm</span>
                </p>
              </div>
              <div className="bg-white p-5">
                <p className="text-xs text-slate-500">Maximum Distance</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatDistance(stats.max)}
                  <span className="text-xs font-normal text-slate-400 ml-1">cm</span>
                </p>
              </div>
              <div className="bg-white p-5">
                <p className="text-xs text-slate-500">Samples Displayed</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {stats.count > 0 ? stats.count : '—'}
                  <span className="text-xs font-normal text-slate-400 ml-1">/ 20</span>
                </p>
              </div>
            </section>

            {/* Live Distance Line Chart (Chart.js) */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Real-Time Distance Trend
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Latest 20 readings · Time (X-axis) vs. Distance in cm (Y-axis)
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-600" aria-hidden="true" />
                    &lt; 10 cm
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" aria-hidden="true" />
                    10–30 cm
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600" aria-hidden="true" />
                    &gt; 30 cm
                  </span>
                </div>
              </div>
              <DistanceChart
                readings={readings}
                isLoading={isLoading}
                isConfigured={isConfigured}
              />
            </section>

            {/* Historical Readings Preview Table */}
            <ReadingsTable
              readings={readings}
              channelId={effectiveChannelId}
              isLoading={isLoading}
              isConfigured={isConfigured}
              compact
              onViewAll={() => setActiveTab('history')}
            />
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-6 view-enter">
            <ReadingsTable
              readings={readings}
              channelId={effectiveChannelId}
              isLoading={isLoading}
              isConfigured={isConfigured}
            />
          </div>
        )}

        {activeTab === 'setup' && <SetupGuideView />}
      </main>

      <footer className="mt-10 border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <span>Smart Ultrasonic Distance Monitoring System · ESP32 &amp; ThingSpeak Cloud</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="hover:text-slate-800 transition-colors cursor-pointer"
            >
              Setup &amp; ESP32 Code
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="hover:text-slate-800 transition-colors cursor-pointer"
            >
              Channel Settings
            </button>
          </div>
        </div>
      </footer>

      <ChannelSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={config}
        serverStatus={serverStatus}
        onSave={handleSaveConfig}
        onClear={handleClearConfig}
      />
    </div>
  );
}
