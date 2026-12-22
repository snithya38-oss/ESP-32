export type ProximityZone = 'very_close' | 'nearby' | 'far_away';

export type ConnectionState =
  | 'unconfigured'
  | 'loading'
  | 'connected'
  | 'stale'
  | 'no_data'
  | 'error';

export interface DistanceReading {
  entryId: number | null;
  createdAt: string;
  timestampMs: number;
  distanceCm: number;
  deltaCm: number | null;
  status: ProximityZone;
}

export interface ThingSpeakChannelInfo {
  id: number;
  name: string;
  description: string;
  field1Label: string;
  updatedAt: string | null;
  lastEntryId: number | null;
}

export interface ThingSpeakApiPayload {
  channel: ThingSpeakChannelInfo;
  feeds: Array<{
    entryId: number | null;
    createdAt: string | null;
    field1: string | null;
  }>;
  fetchedAt: string;
  source: 'thingspeak';
}

export interface SensorConfig {
  channelId: string;
  readApiKey: string;
}

export interface ServerConfigStatus {
  hasEnvChannel: boolean;
  envChannelId: string | null;
  hasEnvReadKey: boolean;
}

export interface DistanceStats {
  min: number | null;
  max: number | null;
  avg: number | null;
  count: number;
  veryCloseCount: number;
  nearbyCount: number;
  farAwayCount: number;
}
