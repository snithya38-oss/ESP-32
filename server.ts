import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const THINGSPEAK_BASE_URL = 'https://api.thingspeak.com';

interface ThingSpeakFeedRaw {
  entry_id?: number;
  created_at?: string;
  field1?: string | null;
}

interface ThingSpeakChannelRaw {
  id?: number;
  name?: string;
  description?: string;
  field1?: string;
  created_at?: string;
  updated_at?: string;
  last_entry_id?: number;
}

interface ThingSpeakResponseRaw {
  channel?: ThingSpeakChannelRaw;
  feeds?: ThingSpeakFeedRaw[];
}

function getEnvChannelId(): string | null {
  const raw = process.env.THINGSPEAK_CHANNEL_ID?.trim() || '';
  return /^\d+$/.test(raw) ? raw : null;
}

function getEnvReadApiKey(): string {
  return process.env.THINGSPEAK_READ_API_KEY?.trim() || '';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  // Non-sensitive endpoint reporting whether server-side defaults are configured
  app.get('/api/config', (_req: Request, res: Response) => {
    const envChannelId = getEnvChannelId();
    res.json({
      hasEnvChannel: Boolean(envChannelId),
      envChannelId,
      hasEnvReadKey: Boolean(getEnvReadApiKey()),
    });
  });

  // Read-only proxy for ThingSpeak Channel Feeds (Field 1)
  app.get('/api/thingspeak', async (req: Request, res: Response) => {
    const requestedChannelId = typeof req.query.channelId === 'string'
      ? req.query.channelId.trim()
      : '';
    const envChannelId = getEnvChannelId();
    const channelId = requestedChannelId || envChannelId || '';

    if (!channelId) {
      res.status(400).json({
        error: 'MISSING_CHANNEL_ID',
        message: 'No ThingSpeak Channel ID configured. Enter your numeric Channel ID in Channel Settings.',
      });
      return;
    }

    if (!/^\d{1,12}$/.test(channelId)) {
      res.status(400).json({
        error: 'INVALID_CHANNEL_ID',
        message: 'Channel ID must contain digits only (for example, 1234567).',
      });
      return;
    }

    const rawResults = typeof req.query.results === 'string' ? Number(req.query.results) : 20;
    const results = Number.isFinite(rawResults)
      ? Math.min(100, Math.max(1, Math.round(rawResults)))
      : 20;

    // Prefer Read API key passed via header (avoids query-string logging).
    // Fall back to server env key only when querying the env-configured channel.
    const headerKey = req.header('x-thingspeak-read-key')?.trim() || '';
    const readApiKey = headerKey || (channelId === envChannelId ? getEnvReadApiKey() : '');

    if (readApiKey && !/^[A-Za-z0-9]{8,32}$/.test(readApiKey)) {
      res.status(400).json({
        error: 'INVALID_API_KEY',
        message: 'Read API Key format is invalid. Use your alphanumeric ThingSpeak Read API Key.',
      });
      return;
    }

    const upstreamUrl = new URL(`${THINGSPEAK_BASE_URL}/channels/${channelId}/feeds.json`);
    upstreamUrl.searchParams.set('results', String(results));
    if (readApiKey) {
      upstreamUrl.searchParams.set('api_key', readApiKey);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const upstream = await fetch(upstreamUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SmartUltrasonicDashboard/1.0',
        },
        signal: controller.signal,
      });

      if (upstream.status === 404) {
        res.status(404).json({
          error: 'CHANNEL_NOT_FOUND',
          message: `ThingSpeak channel #${channelId} was not found. Check your Channel ID.`,
        });
        return;
      }

      if (upstream.status === 401 || upstream.status === 403 || upstream.status === 400) {
        res.status(upstream.status === 400 ? 401 : upstream.status).json({
          error: 'UNAUTHORIZED',
          message: `Access denied for channel #${channelId}. If it is private, provide a valid Read API Key.`,
        });
        return;
      }

      if (upstream.status === 429) {
        res.status(429).json({
          error: 'RATE_LIMITED',
          message: 'ThingSpeak rate limit reached. Waiting before the next refresh.',
        });
        return;
      }

      if (!upstream.ok) {
        res.status(502).json({
          error: 'UPSTREAM_ERROR',
          message: `ThingSpeak returned status ${upstream.status}. Please try again shortly.`,
        });
        return;
      }

      const rawText = await upstream.text();
      if (rawText.trim() === '-1') {
        res.status(401).json({
          error: 'UNAUTHORIZED',
          message: `ThingSpeak rejected the request for channel #${channelId}. Check your Read API Key.`,
        });
        return;
      }

      let data: ThingSpeakResponseRaw;
      try {
        data = JSON.parse(rawText) as ThingSpeakResponseRaw;
      } catch {
        res.status(502).json({
          error: 'INVALID_RESPONSE',
          message: 'Received an unexpected non-JSON response from ThingSpeak.',
        });
        return;
      }

      const channel = data.channel
        ? {
            id: data.channel.id ?? Number(channelId),
            name: data.channel.name || `Channel ${channelId}`,
            description: data.channel.description || '',
            field1Label: data.channel.field1 || 'Distance (cm)',
            updatedAt: data.channel.updated_at || null,
            lastEntryId: data.channel.last_entry_id ?? null,
          }
        : {
            id: Number(channelId),
            name: `Channel ${channelId}`,
            description: '',
            field1Label: 'Distance (cm)',
            updatedAt: null,
            lastEntryId: null,
          };

      const feeds = Array.isArray(data.feeds)
        ? data.feeds.map((feed) => ({
            entryId: typeof feed.entry_id === 'number' ? feed.entry_id : null,
            createdAt: typeof feed.created_at === 'string' ? feed.created_at : null,
            field1: feed.field1 !== undefined && feed.field1 !== null ? String(feed.field1).trim() : null,
          }))
        : [];

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        channel,
        feeds,
        fetchedAt: new Date().toISOString(),
        source: 'thingspeak',
      });
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        error: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Connection to ThingSpeak timed out. Check your internet connection.'
          : 'Unable to reach ThingSpeak Cloud. Verify network connectivity and try again.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (isProduction && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Ultrasonic Monitor running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
