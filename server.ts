import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';

dotenv.config();
if (process.env.DISABLE_HMR === undefined) {
  process.env.DISABLE_HMR = 'true';
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
  'soundcloud.com',
  'www.soundcloud.com',
  'audiomack.com',
  'www.audiomack.com',
  'tiktok.com',
  'www.tiktok.com',
  'facebook.com',
  'www.facebook.com',
  'instagram.com',
  'www.instagram.com',
]);

function parseAndValidateExternalUrl(rawUrl: unknown): {
  valid: boolean;
  url?: URL;
  platform?: 'YOUTUBE' | 'SOUNDCLOUD' | 'AUDIOMACK' | 'TIKTOK' | 'FACEBOOK' | 'INSTAGRAM';
  youtubeVideoId?: string;
  error?: string;
} {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'URL invalide.' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length < 10 || trimmed.length > 500) {
    return { valid: false, error: 'La longueur de l’URL doit être comprise entre 10 et 500 caractères.' };
  }

  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^http:\/\//i, 'https://')
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { valid: false, error: 'Format d’URL invalide.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Seules les URL HTTPS sécurisées sont autorisées.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Les identifiants dans l’URL ne sont pas autorisés.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_EXTERNAL_HOSTS.has(host)) {
    return {
      valid: false,
      error: 'Domaine non autorisé. Plateformes acceptées : YouTube, SoundCloud, Audiomack, TikTok, Facebook, Instagram.',
    };
  }

  if (host.includes('youtube.com') || host === 'youtu.be') {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\//, '').split('/')[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (match) videoId = match[1];
    }

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return { valid: false, error: 'Impossible d’extraire un identifiant vidéo YouTube valide (11 caractères).' };
    }
    return { valid: true, url: parsed, platform: 'YOUTUBE', youtubeVideoId: videoId };
  }

  if (host.includes('soundcloud.com')) return { valid: true, url: parsed, platform: 'SOUNDCLOUD' };
  if (host.includes('audiomack.com')) return { valid: true, url: parsed, platform: 'AUDIOMACK' };
  if (host.includes('tiktok.com')) return { valid: true, url: parsed, platform: 'TIKTOK' };
  if (host.includes('facebook.com')) return { valid: true, url: parsed, platform: 'FACEBOOK' };
  return { valid: true, url: parsed, platform: 'INSTAGRAM' };
}

function buildSynthesizedWav(preset: string): Buffer {
  const sampleRate = 22050;
  const durationSec = 14;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  const presets: Record<string, { bpm: number; root: number; scale: number[]; bassGain: number }> = {
    'afro-horizon': { bpm: 106, root: 146.83, scale: [1, 1.189, 1.335, 1.498, 1.782], bassGain: 0.34 },
    'abidjan-drill': { bpm: 138, root: 110.0, scale: [1, 1.122, 1.335, 1.498, 1.587], bassGain: 0.42 },
    'velvet-soul': { bpm: 92, root: 164.81, scale: [1, 1.189, 1.498, 1.682, 1.888], bassGain: 0.28 },
    'studio-freestyle': { bpm: 118, root: 130.81, scale: [1, 1.26, 1.498, 1.682, 1.999], bassGain: 0.36 },
  };
  const cfg = presets[preset] || presets['afro-horizon'];
  const beatDur = 60 / cfg.bpm;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatPos = (t % beatDur) / beatDur;
    const stepIndex = Math.floor(t / (beatDur / 2)) % 8;
    const barIndex = Math.floor(t / (beatDur * 4)) % 4;

    // Kick drum envelope on beats
    const kickEnv = Math.exp(-beatPos * 14);
    const kickFreq = 46 + 90 * Math.exp(-beatPos * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * t) * kickEnv * cfg.bassGain;

    // Warm sub-bass progression
    const bassRatio = barIndex === 0 ? 1 : barIndex === 1 ? 0.891 : barIndex === 2 ? 0.749 : 0.841;
    const bass = Math.sin(2 * Math.PI * (cfg.root * 0.5 * bassRatio) * t) * 0.22 * (1 - 0.3 * beatPos);

    // Melodic pluck / synth pad
    const noteRatio = cfg.scale[(stepIndex + barIndex) % cfg.scale.length];
    const stepPos = (t % (beatDur / 2)) / (beatDur / 2);
    const pluckEnv = Math.exp(-stepPos * 5.5);
    const melodyFreq = cfg.root * 2 * noteRatio;
    const melody =
      (Math.sin(2 * Math.PI * melodyFreq * t) * 0.7 +
        Math.sin(2 * Math.PI * melodyFreq * 1.5 * t) * 0.2 +
        Math.sin(2 * Math.PI * melodyFreq * 2 * t) * 0.1) *
      pluckEnv *
      0.24;

    // Soft hi-hat pulse on off-beats
    const hatPos = ((t + beatDur * 0.5) % beatDur) / beatDur;
    const hatEnv = Math.exp(-hatPos * 35);
    const noise = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * hatEnv * 0.07;

    // Fade in/out edges cleanly
    const edgeFade = Math.min(1, t / 0.15, (durationSec - t) / 0.2);
    const sample = Math.max(-0.95, Math.min(0.95, (kick + bass + melody + noise) * edgeFade));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  return buffer;
}

const wavCache = new Map<string, Buffer>();

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'DTI MUSIC', timestamp: new Date().toISOString() });
  });

  app.get('/api/audio/synth/:slug', (req, res) => {
    const slug = String(req.params.slug || 'afro-horizon').replace(/[^a-zA-Z0-9_-]/g, '');
    let wav = wavCache.get(slug);
    if (!wav) {
      wav = buildSynthesizedWav(slug);
      wavCache.set(slug, wav);
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(wav.length));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(wav);
  });

  app.post('/api/youtube/import', async (req, res) => {
    const parsedResult = parseAndValidateExternalUrl(req.body?.url);
    if (!parsedResult.valid || !parsedResult.url || !parsedResult.platform) {
      res.status(400).json({ error: parsedResult.error || 'URL non valide.' });
      return;
    }

    const { url, platform, youtubeVideoId } = parsedResult;

    try {
      if (platform === 'YOUTUBE' && youtubeVideoId) {
        const canonicalWatchUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;
        const ytApiKey = process.env.YOUTUBE_API_KEY?.trim();

        if (ytApiKey) {
          const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(youtubeVideoId)}&key=${encodeURIComponent(ytApiKey)}`;
          const apiResp = await fetch(apiUrl, { signal: AbortSignal.timeout(7000) });
          if (apiResp.ok) {
            const apiJson = (await apiResp.json()) as {
              items?: Array<{
                snippet?: {
                  title?: string;
                  channelTitle?: string;
                  description?: string;
                  publishedAt?: string;
                  thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
                };
                statistics?: { viewCount?: string };
              }>;
            };
            const item = apiJson.items?.[0];
            if (item?.snippet) {
              res.json({
                platform: 'YOUTUBE',
                externalId: youtubeVideoId,
                originalUrl: canonicalWatchUrl,
                title: item.snippet.title || 'Vidéo YouTube',
                channelName: item.snippet.channelTitle || 'Chaîne YouTube',
                thumbnailUrl:
                  item.snippet.thumbnails?.high?.url ||
                  item.snippet.thumbnails?.medium?.url ||
                  `https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`,
                description: (item.snippet.description || '').slice(0, 800),
                publishedAt: item.snippet.publishedAt || '',
                publicViewCount: item.statistics?.viewCount ? Number(item.statistics.viewCount) : undefined,
                contentType: url.pathname.includes('/shorts/') ? 'Short' : 'Clip',
                apiSource: 'youtube_data_api_v3',
              });
              return;
            }
          }
        }

        // Official YouTube oEmbed with clean fallback so newly uploaded/unlisted videos can still be added
        const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalWatchUrl)}&format=json`;
        const oembedResp = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) }).catch(() => null);
        if (!oembedResp || !oembedResp.ok) {
          res.json({
            platform: 'YOUTUBE',
            externalId: youtubeVideoId,
            originalUrl: canonicalWatchUrl,
            title: 'Clip YouTube',
            channelName: 'YouTube',
            thumbnailUrl: `https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`,
            description: '',
            publishedAt: '',
            contentType: url.pathname.includes('/shorts/') ? 'Short' : 'Clip',
            apiSource: 'youtube_fallback',
          });
          return;
        }
        const oembedData = (await oembedResp.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        res.json({
          platform: 'YOUTUBE',
          externalId: youtubeVideoId,
          originalUrl: canonicalWatchUrl,
          title: oembedData.title || 'Clip YouTube',
          channelName: oembedData.author_name || 'Chaîne YouTube',
          thumbnailUrl: oembedData.thumbnail_url || `https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`,
          description: '',
          publishedAt: '',
          contentType: url.pathname.includes('/shorts/') ? 'Short' : 'Clip',
          apiSource: 'youtube_oembed',
        });
        return;
      }

      if (platform === 'SOUNDCLOUD') {
        const scOembed = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url.toString())}`;
        const scResp = await fetch(scOembed, { signal: AbortSignal.timeout(6000) });
        if (scResp.ok) {
          const scData = (await scResp.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
            description?: string;
          };
          res.json({
            platform: 'SOUNDCLOUD',
            externalId: url.pathname,
            originalUrl: url.toString(),
            title: scData.title || 'Titre SoundCloud',
            channelName: scData.author_name || 'Artiste SoundCloud',
            thumbnailUrl: scData.thumbnail_url || '',
            description: (scData.description || '').slice(0, 600),
            contentType: 'Audio',
            apiSource: 'soundcloud_oembed',
          });
          return;
        }
      }

      // Validated external social / streaming link metadata
      const slugTitle = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || platform)
        .replace(/[-_]+/g, ' ')
        .slice(0, 120);

      res.json({
        platform,
        externalId: url.pathname.slice(0, 100),
        originalUrl: url.toString(),
        title: slugTitle || `Contenu externe ${platform}`,
        channelName: url.hostname,
        thumbnailUrl: '',
        description: '',
        contentType: platform === 'AUDIOMACK' ? 'Audio' : 'Clip',
        apiSource: 'validated_external_link',
      });
    } catch (error) {
      console.error('External import error:', error);
      res.status(502).json({ error: 'Impossible de récupérer les métadonnées depuis la plateforme externe.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build introuvable.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DTI MUSIC server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
