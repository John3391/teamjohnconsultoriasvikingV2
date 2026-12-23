import express from 'express';
import { createServer as createViteServer } from 'vite';
import { Type } from '@google/genai';
import dotenv from 'dotenv';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  FOOD_DATABASE,
  calculateFoodNutrition,
  findFoodById,
  getLocalDateISO,
  searchFoodsLocal,
  summarizeDayMeals,
} from './src/utils/nutrition';
import { DietaryRestrictionTag, FoodItem, MealEntry, MealPeriod, StudentDietPlan } from './src/types';
import {
  deleteDocWithCache,
  getActivePrimaryBackend,
  getFirebaseRestConfig,
  getServerFirestoreQuotaUsage,
  hasKvConfigured,
  hasPostgresConfigured,
  hasSupabaseApiConfigured,
  hasTursoConfigured,
  listCollectionWithCache,
  readDocWithCache,
  runWithConcurrency,
  writeDocWithCache,
} from './api/_lib/dbSync';
import { processAiMealLog } from './api/_lib/aiMealParser';
import { processAiDecisionTriage } from './api/_lib/aiDecisionTriage';
import { transcribeAudioWithGemini } from './api/_lib/aiTranscribeAudio';
import { generateVideoWithOmni } from './api/_lib/aiVideoGenerator';
import {
  GEMINI_FALLBACK_MODELS,
  formatGeminiApiError,
  runWithGeminiModelFallback,
} from './api/_lib/geminiClient';

const execFileAsync = promisify(execFile);

for (const envFile of ['.env.local', '.env']) {
  const envPath = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

const CHAT_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads', 'chat');
const AI_VIDEOS_DIR = path.resolve(process.cwd(), 'uploads', 'ai-videos');
const NUTRITION_STORE_FILE = path.resolve(process.cwd(), 'uploads', 'nutrition_meals.json');
const CUSTOM_FOODS_FILE = path.resolve(process.cwd(), 'uploads', 'custom_foods.json');
const DIET_PLANS_FILE = path.resolve(process.cwd(), 'uploads', 'diet_plans.json');
const STUDENTS_STORE_FILE = path.resolve(process.cwd(), 'uploads', 'students_cache.json');
const DELETED_STUDENTS_FILE = path.resolve(process.cwd(), 'uploads', 'deleted_students_cache.json');
const PENDING_STUDENTS_STORE_FILE = path.resolve(process.cwd(), 'uploads', 'pending_students_cache.json');
const MAIN_STORE_FILE = path.resolve(process.cwd(), 'uploads', 'main_store_cache.json');
const CHAT_MESSAGES_FILE = path.resolve(process.cwd(), 'uploads', 'chat_messages.json');
const UPLOADS_BACKUPS_DIR = path.resolve(process.cwd(), 'uploads', 'backups');
fs.mkdirSync(CHAT_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(AI_VIDEOS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_BACKUPS_DIR, { recursive: true });

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const isProduction =
    process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

  app.disable('x-powered-by');

  // Shared CORS / preflight and no-store cache headers for API endpoints
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Range, X-File-Name, X-Media-Kind, X-Actor-Role, X-Student-Id'
    );
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    if (!req.path.startsWith('/chat/media') && !req.path.startsWith('/ai-videos')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    next();
  });

  // mtime+size-aware JSON file cache to prevent repeated synchronous 5MB+ disk reads on Windows/OneDrive
  const jsonFileCache = new Map<string, { mtimeMs: number; size: number; data: any }>();

  const readJsonFileCached = <T>(filePath: string, fallback: T): T => {
    try {
      const stat = fs.statSync(filePath);
      const cached = jsonFileCache.get(filePath);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        return cached.data as T;
      }
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      jsonFileCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, data: parsed });
      return parsed as T;
    } catch {
      return fallback;
    }
  };

  const writeJsonFileAtomic = (filePath: string, data: any): void => {
    const serialized = JSON.stringify(data);
    const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmpPath, serialized, 'utf-8');
      try {
        fs.renameSync(tmpPath, filePath);
      } catch {
        // Fallback for Windows/OneDrive file locking during rename
        fs.writeFileSync(filePath, serialized, 'utf-8');
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {}
      }
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
      fs.writeFileSync(filePath, serialized, 'utf-8');
    }
    try {
      const stat = fs.statSync(filePath);
      jsonFileCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, data });
    } catch {
      jsonFileCache.delete(filePath);
    }
  };

  const raceWithSoftTimeout = async <T>(
    promise: Promise<T>,
    timeoutMs: number
  ): Promise<{ timedOut: boolean; value: T | null }> => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        promise.then((value) => ({ timedOut: false, value })),
        new Promise<{ timedOut: boolean; value: T | null }>((resolve) => {
          timer = setTimeout(() => resolve({ timedOut: true, value: null }), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const backupMetaCache = new Map<
    string,
    { mtimeMs: number; size: number; studentCount: number; totalWeeks: number }
  >();
  let latestAutoBackupCache: {
    filename: string;
    mtimeMs: number;
    size: number;
    data: Record<string, any>;
  } | null = null;

  const inspectBackupFileMeta = (filePath: string, filename: string) => {
    const stat = fs.statSync(filePath);
    const cached = backupMetaCache.get(filename);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return {
        filename,
        sizeBytes: stat.size,
        mtime: stat.mtime.toISOString(),
        studentCount: cached.studentCount,
        totalWeeks: cached.totalWeeks,
      };
    }
    let studentCount = 0;
    let totalWeeks = 0;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      const students = Array.isArray(parsed?.students) ? parsed.students : [];
      studentCount = students.length;
      totalWeeks = students.reduce(
        (total: number, student: any) =>
          total + (Array.isArray(student?.weeks) ? student.weeks.length : 0),
        0
      );
    } catch {}
    backupMetaCache.set(filename, {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      studentCount,
      totalWeeks,
    });
    return {
      filename,
      sizeBytes: stat.size,
      mtime: stat.mtime.toISOString(),
      studentCount,
      totalWeeks,
    };
  };

  const getBackupHistoryList = (limit: number) => {
    if (!fs.existsSync(UPLOADS_BACKUPS_DIR)) return [];
    const files = fs.readdirSync(UPLOADS_BACKUPS_DIR).filter((file) => file.endsWith('.json'));
    const existingSet = new Set(files);
    for (const key of backupMetaCache.keys()) {
      if (!existingSet.has(key)) backupMetaCache.delete(key);
    }
    return files
      .map((filename) => {
        try {
          return inspectBackupFileMeta(path.resolve(UPLOADS_BACKUPS_DIR, filename), filename);
        } catch {
          return null;
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .sort((a, b) => b.mtime.localeCompare(a.mtime))
      .slice(0, limit);
  };

  const videoCompatInFlight = new Map<string, Promise<string>>();
  const pendingBackupUploads = new Map<
    string,
    {
      filename: string;
      backupDate: string;
      chunkCount: number;
      chunks: Map<number, string>;
    }
  >();

  const probeVideoStreams = async (filePath: string) => {
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt', '-of', 'json', filePath],
        { timeout: 15000 }
      );
      const parsed = JSON.parse(stdout || '{}');
      const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
      const videoStream = streams.find((s: any) => s.codec_type === 'video');
      const audioStream = streams.find((s: any) => s.codec_type === 'audio');
      return {
        hasVideo: Boolean(videoStream),
        videoCodec: String(videoStream?.codec_name || '').toLowerCase(),
        pixFmt: String(videoStream?.pix_fmt || '').toLowerCase(),
        hasAudio: Boolean(audioStream),
        audioCodec: String(audioStream?.codec_name || '').toLowerCase(),
      };
    } catch {
      return null;
    }
  };

  const detectRealMediaSignature = (
    filePath: string
  ): { mediaType: 'video' | 'image' | 'audio'; ext: string } | null => {
    let fd: number | null = null;
    try {
      const stat = fs.statSync(filePath);
      if (stat.size < 4) return null;
      const len = Math.min(128, stat.size);
      const buf = Buffer.alloc(len);
      fd = fs.openSync(filePath, 'r');
      fs.readSync(fd, buf, 0, len, 0);

      // Images
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return { mediaType: 'image', ext: '.jpg' };
      }
      if (
        len >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      ) {
        return { mediaType: 'image', ext: '.png' };
      }
      if (len >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
        return { mediaType: 'image', ext: '.webp' };
      }
      if (len >= 6 && (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a')) {
        return { mediaType: 'image', ext: '.gif' };
      }

      // ISO Base Media File Format (MP4 / MOV / M4V / 3GP / M4A / HEIC / HEIF)
      if (len >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
        const major = buf.toString('ascii', 8, 12).toLowerCase();
        const brands = buf.toString('ascii', 8, Math.min(len, 64)).toLowerCase();
        if (/^(heic|heix|hevc|hevx|mif1|msf1)/.test(major) || /(heic|heix|hevc|hevx|mif1|msf1)/.test(brands)) {
          return { mediaType: 'image', ext: major.startsWith('m') ? '.heif' : '.heic' };
        }
        if (major === 'm4a ' || major === 'm4b ') {
          return { mediaType: 'audio', ext: '.m4a' };
        }
        if (major === 'qt  ') {
          return { mediaType: 'video', ext: '.mov' };
        }
        if (major.startsWith('3gp') || major.startsWith('3g2')) {
          return { mediaType: 'video', ext: '.3gp' };
        }
        return { mediaType: 'video', ext: '.mp4' };
      }

      // WebM / Matroska (EBML)
      if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
        const headerStr = buf.toString('ascii', 0, len).toLowerCase();
        if (headerStr.includes('webm')) return { mediaType: 'video', ext: '.webm' };
        return { mediaType: 'video', ext: '.mkv' };
      }

      // AVI / WAV
      if (len >= 12 && buf.toString('ascii', 0, 4) === 'RIFF') {
        const riffType = buf.toString('ascii', 8, 12);
        if (riffType === 'AVI ') return { mediaType: 'video', ext: '.avi' };
        if (riffType === 'WAVE') return { mediaType: 'audio', ext: '.wav' };
      }

      // OGG
      if (len >= 4 && buf.toString('ascii', 0, 4) === 'OggS') {
        return { mediaType: 'audio', ext: '.ogg' };
      }

      // FLAC
      if (len >= 4 && buf.toString('ascii', 0, 4) === 'fLaC') {
        return { mediaType: 'audio', ext: '.flac' };
      }

      // MP3 (ID3 or MPEG frame sync)
      if (
        (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      ) {
        return { mediaType: 'audio', ext: '.mp3' };
      }

      return null;
    } catch {
      return null;
    } finally {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch {}
      }
    }
  };

  const isMp4MoovBeforeMdat = (filePath: string): boolean => {
    let fd: number | null = null;
    try {
      const size = fs.statSync(filePath).size;
      fd = fs.openSync(filePath, 'r');
      const header = Buffer.alloc(16);
      let offset = 0;
      for (let i = 0; i < 64 && offset + 8 <= size; i++) {
        const bytesRead = fs.readSync(fd, header, 0, 16, offset);
        if (bytesRead < 8) break;
        const boxSize32 = header.readUInt32BE(0);
        const boxType = header.toString('ascii', 4, 8);
        if (boxType === 'moov') return true;
        if (boxType === 'mdat') return false;
        let step = boxSize32;
        if (boxSize32 === 1 && bytesRead >= 16) {
          step = Number(header.readBigUInt64BE(8));
        } else if (boxSize32 === 0) {
          break;
        }
        if (!Number.isFinite(step) || step < 8) break;
        offset += step;
      }
      return true;
    } catch {
      return true;
    } finally {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch {}
      }
    }
  };

  const transcodeToCompatMp4 = async (
    inputPath: string,
    outputPath: string,
    mode: 'copy' | 'transcode'
  ): Promise<string> => {
    const tmpOut = `${outputPath}.tmp_${crypto.randomBytes(4).toString('hex')}.mp4`;
    const args =
      mode === 'copy'
        ? [
            '-y',
            '-i',
            inputPath,
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            tmpOut,
          ]
        : [
            '-y',
            '-i',
            inputPath,
            '-c:v',
            'libx264',
            '-pix_fmt',
            'yuv420p',
            '-profile:v',
            'main',
            '-level',
            '4.0',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            '-maxrate',
            '4M',
            '-bufsize',
            '8M',
            '-vf',
            "scale='min(1280,iw)':-2",
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            tmpOut,
          ];
    try {
      await execFileAsync('ffmpeg', args, { timeout: 180000 });
      fs.renameSync(tmpOut, outputPath);
      return outputPath;
    } catch (err) {
      try {
        if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      } catch {}
      throw err;
    }
  };

  const ensureNormalizedUploadedVideo = async (filePath: string): Promise<string> => {
    const ext = path.extname(filePath).toLowerCase();
    const probe = await probeVideoStreams(filePath);
    if (!probe || !probe.hasVideo) return filePath;

    const videoIsUniversal = probe.videoCodec === 'h264' && probe.pixFmt === 'yuv420p';
    const audioIsUniversal =
      !probe.hasAudio || probe.audioCodec === 'aac' || probe.audioCodec === 'mp3';
    const fastStartOk = ext === '.mp4' ? isMp4MoovBeforeMdat(filePath) : false;

    if (ext === '.mp4' && videoIsUniversal && audioIsUniversal && fastStartOk) {
      return filePath;
    }

    const baseName = path.basename(filePath, ext);
    const compatOutPath = path.join(path.dirname(filePath), `${baseName}.mp4`);
    try {
      await transcodeToCompatMp4(
        filePath,
        compatOutPath,
        videoIsUniversal ? 'copy' : 'transcode'
      );
      if (compatOutPath !== filePath && fs.existsSync(compatOutPath) && fs.statSync(compatOutPath).size > 0) {
        try {
          fs.unlinkSync(filePath);
        } catch {}
        return compatOutPath;
      }
    } catch (err) {
      console.warn('Video normalization failed, keeping original file:', err);
    }
    return filePath;
  };

  const getOrCreateCompatMediaFile = async (sourceName: string): Promise<string | null> => {
    const safeName = path.basename(sourceName);
    const sourcePath = path.join(CHAT_UPLOADS_DIR, safeName);
    if (!fs.existsSync(sourcePath)) return null;

    const compatName = safeName.endsWith('.compat.mp4') ? safeName : `${safeName}.compat.mp4`;
    const compatPath = path.join(CHAT_UPLOADS_DIR, compatName);
    if (fs.existsSync(compatPath) && fs.statSync(compatPath).size > 0) {
      return compatName;
    }

    const existingJob = videoCompatInFlight.get(compatName);
    if (existingJob) return existingJob;

    const job = (async () => {
      try {
        const probe = await probeVideoStreams(sourcePath);
        const videoIsUniversal = probe?.videoCodec === 'h264' && probe?.pixFmt === 'yuv420p';
        await transcodeToCompatMp4(
          sourcePath,
          compatPath,
          videoIsUniversal ? 'copy' : 'transcode'
        );
        return compatName;
      } finally {
        videoCompatInFlight.delete(compatName);
      }
    })();

    videoCompatInFlight.set(compatName, job);
    return job;
  };

  app.use('/api/chat/media', async (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Range, Content-Length, Accept-Ranges'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    if (req.query.compat === '1' && (req.method === 'GET' || req.method === 'HEAD')) {
      try {
        const requestedName = path.basename(decodeURIComponent(req.path || ''));
        if (requestedName) {
          const compatName = await getOrCreateCompatMediaFile(requestedName);
          if (compatName) {
            req.url = `/${encodeURIComponent(compatName)}`;
          }
        }
      } catch (err) {
        console.warn('Compat media conversion fallback failed:', err);
      }
    }
    next();
  });

  app.use(
    '/api/chat/media',
    express.static(CHAT_UPLOADS_DIR, {
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        const ext = path.extname(filePath).toLowerCase();
        const customMime: Record<string, string> = {
          '.mp4': 'video/mp4',
          '.m4v': 'video/mp4',
          '.mov': 'video/quicktime',
          '.webm': 'video/webm',
          '.mkv': 'video/x-matroska',
          '.avi': 'video/x-msvideo',
          '.3gp': 'video/3gpp',
          '.3g2': 'video/3gpp2',
          '.ogv': 'video/ogg',
          '.mpeg': 'video/mpeg',
          '.mpg': 'video/mpeg',
          '.ts': 'video/mp2t',
          '.mts': 'video/mp2t',
          '.m2ts': 'video/mp2t',
          '.flv': 'video/x-flv',
          '.wmv': 'video/x-ms-wmv',
          '.mp3': 'audio/mpeg',
          '.m4a': 'audio/mp4',
          '.ogg': 'audio/ogg',
          '.oga': 'audio/ogg',
          '.opus': 'audio/opus',
          '.wav': 'audio/wav',
          '.aac': 'audio/aac',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.png': 'image/png',
          '.webp': 'image/webp',
          '.gif': 'image/gif',
          '.heic': 'image/heic',
          '.heif': 'image/heif',
        };
        if (customMime[ext]) {
          res.setHeader('Content-Type', customMime[ext]);
        }
        res.setHeader('Content-Disposition', 'inline');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader(
          'Access-Control-Expose-Headers',
          'Content-Range, Content-Length, Accept-Ranges'
        );
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cache-Control', 'public, max-age=604800');
      },
    })
  );

  app.use('/api/chat/media', (_req, res) => {
    res.status(404).json({ error: 'Arquivo de mídia não encontrado no servidor.' });
  });

  const MAX_CHAT_MEDIA_BYTES = 500 * 1024 * 1024; // 500 MB
  const VIDEO_EXTS = new Set([
    '.mp4', '.mov', '.webm', '.m4v', '.mkv', '.avi', '.3gp', '.3g2',
    '.mts', '.m2ts', '.ts', '.flv', '.wmv', '.mpeg', '.mpg', '.ogv',
    '.vob', '.f4v', '.divx', '.asf', '.hevc', '.h264', '.mxf',
  ]);
  const IMAGE_EXTS = new Set([
    '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.avif', '.bmp', '.svg',
  ]);
  const AUDIO_EXTS = new Set([
    '.mp3', '.wav', '.ogg', '.oga', '.opus', '.m4a', '.aac', '.flac', '.amr', '.caf', '.wma',
  ]);

  const resolveChatMediaInfo = (
    contentTypeRaw: string,
    rawName: string,
    mediaHintRaw?: string
  ): { mediaType: 'video' | 'image' | 'audio'; ext: string } => {
    const contentType = (contentTypeRaw || 'application/octet-stream').toLowerCase();
    const mediaHint = (mediaHintRaw || '').toLowerCase();
    const extFromName = path.extname(rawName || '').toLowerCase().replace(/[^.a-z0-9]/g, '');

    let mediaType: 'video' | 'image' | 'audio' = 'video';
    let defaultExt = '.mp4';

    if (mediaHint === 'image' || contentType.startsWith('image/') || IMAGE_EXTS.has(extFromName)) {
      mediaType = 'image';
      defaultExt = contentType.includes('png')
        ? '.png'
        : contentType.includes('webp')
        ? '.webp'
        : contentType.includes('gif')
        ? '.gif'
        : '.jpg';
    } else if (
      mediaHint === 'audio' ||
      contentType.startsWith('audio/') ||
      AUDIO_EXTS.has(extFromName)
    ) {
      mediaType = 'audio';
      defaultExt = contentType.includes('ogg')
        ? '.ogg'
        : contentType.includes('mp4') || contentType.includes('m4a')
        ? '.m4a'
        : contentType.includes('mpeg')
        ? '.mp3'
        : '.webm';
    } else {
      mediaType = 'video';
      defaultExt = contentType.includes('quicktime')
        ? '.mov'
        : contentType.includes('webm')
        ? '.webm'
        : contentType.includes('matroska')
        ? '.mkv'
        : contentType.includes('x-msvideo') || contentType.includes('avi')
        ? '.avi'
        : contentType.includes('3gpp')
        ? '.3gp'
        : '.mp4';
    }

    const safeExt =
      extFromName &&
      extFromName.length >= 2 &&
      extFromName.length <= 8 &&
      (VIDEO_EXTS.has(extFromName) || IMAGE_EXTS.has(extFromName) || AUDIO_EXTS.has(extFromName))
        ? extFromName
        : defaultExt;

    return { mediaType, ext: safeExt };
  };

  interface UploadSession {
    tempPath: string;
    metaPath: string;
    rawName: string;
    contentType: string;
    mediaHint: string;
    totalSize: number;
    receivedBytes: number;
    createdAt: number;
  }

  const activeUploads = new Map<string, UploadSession>();

  const loadUploadSession = (uploadId: string): UploadSession | null => {
    const cached = activeUploads.get(uploadId);
    if (cached && fs.existsSync(cached.tempPath)) return cached;
    const metaPath = path.join(CHAT_UPLOADS_DIR, `.meta_${uploadId}.json`);
    const tempPath = path.join(CHAT_UPLOADS_DIR, `.tmp_${uploadId}`);
    if (fs.existsSync(metaPath) && fs.existsSync(tempPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as UploadSession;
        parsed.tempPath = tempPath;
        parsed.metaPath = metaPath;
        activeUploads.set(uploadId, parsed);
        return parsed;
      } catch {
        return null;
      }
    }
    return null;
  };

  const saveUploadSession = (uploadId: string, session: UploadSession) => {
    activeUploads.set(uploadId, session);
    try {
      fs.writeFileSync(session.metaPath, JSON.stringify(session));
    } catch {}
  };

  try {
    for (const entry of fs.readdirSync(CHAT_UPLOADS_DIR)) {
      if (entry.startsWith('.tmp_') || entry.startsWith('.meta_')) {
        const p = path.join(CHAT_UPLOADS_DIR, entry);
        const st = fs.statSync(p);
        if (Date.now() - st.mtimeMs > 4 * 60 * 60 * 1000) {
          fs.unlinkSync(p);
        }
      }
    }
  } catch {}

  app.post(
    '/api/chat/upload',
    express.raw({
      type: '*/*',
      limit: '250mb',
    }),
    async (req, res) => {
      try {
        const buffer = req.body as Buffer;
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          return res.status(400).json({ error: 'Arquivo vazio ou formato inválido.' });
        }

        const contentType = String(req.headers['content-type'] || 'application/octet-stream');
        let rawName = String(req.query.name || req.headers['x-file-name'] || 'midia');
        try {
          rawName = decodeURIComponent(rawName);
        } catch {}
        const mediaHint = String(req.query.kind || req.headers['x-media-kind'] || '');

        const { mediaType, ext } = resolveChatMediaInfo(contentType, rawName, mediaHint);
        let finalMediaType = mediaType;
        const fileName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
        let destPath = path.join(CHAT_UPLOADS_DIR, fileName);
        fs.writeFileSync(destPath, buffer);

        const sig = detectRealMediaSignature(destPath);
        const probe = !sig ? await probeVideoStreams(destPath) : null;
        if (!sig && !probe?.hasVideo && !probe?.hasAudio) {
          try { fs.unlinkSync(destPath); } catch {}
          return res.status(400).json({
            error: 'Arquivo inválido ou formato não suportado. Envie fotos, vídeos ou áudios reais.',
          });
        }
        if (sig) {
          finalMediaType = sig.mediaType;
          if (sig.ext !== ext) {
            const correctedPath = path.join(
              CHAT_UPLOADS_DIR,
              `${path.basename(fileName, ext)}${sig.ext}`
            );
            fs.renameSync(destPath, correctedPath);
            destPath = correctedPath;
          }
        }

        let finalServedPath = destPath;
        if (finalMediaType === 'video') {
          finalServedPath = await ensureNormalizedUploadedVideo(destPath);
        }
        const servedName = path.basename(finalServedPath);
        const servedSize = fs.statSync(finalServedPath).size;

        res.json({
          url: `/api/chat/media/${servedName}`,
          mediaType: finalMediaType,
          name: path.basename(rawName).slice(0, 200),
          size: servedSize,
        });
      } catch (err: any) {
        console.error('Error in /api/chat/upload:', err);
        res.status(500).json({ error: err?.message || 'Falha ao salvar mídia no servidor.' });
      }
    }
  );

  app.use(express.json({ limit: '50mb' }));

  // Chunked upload endpoints (supports videos > 60 MB up to 500 MB across mobile/Cloud Run proxies)
  app.post('/api/chat/upload/init', (req, res) => {
    try {
      const {
        fileName = 'video.mp4',
        contentType = 'application/octet-stream',
        totalSize = 0,
        mediaHint = 'video',
      } = req.body || {};

      const numericSize = Number(totalSize) || 0;
      if (numericSize <= 0) {
        return res.status(400).json({ error: 'Arquivo vazio ou tamanho inválido.' });
      }
      if (numericSize > MAX_CHAT_MEDIA_BYTES) {
        return res.status(413).json({ error: 'O arquivo excede o limite máximo de 500 MB.' });
      }

      const uploadId = crypto.randomBytes(12).toString('hex');
      const tempPath = path.join(CHAT_UPLOADS_DIR, `.tmp_${uploadId}`);
      const metaPath = path.join(CHAT_UPLOADS_DIR, `.meta_${uploadId}.json`);
      fs.writeFileSync(tempPath, Buffer.alloc(0));

      const session: UploadSession = {
        tempPath,
        metaPath,
        rawName: String(fileName || 'midia'),
        contentType: String(contentType || 'application/octet-stream'),
        mediaHint: String(mediaHint || 'video'),
        totalSize: numericSize,
        receivedBytes: 0,
        createdAt: Date.now(),
      };
      saveUploadSession(uploadId, session);

      res.json({ uploadId, maxBytes: MAX_CHAT_MEDIA_BYTES });
    } catch (err: any) {
      console.error('Error in /api/chat/upload/init:', err);
      res.status(500).json({ error: err?.message || 'Falha ao iniciar envio do arquivo.' });
    }
  });

  app.post(
    '/api/chat/upload/chunk',
    express.raw({ type: '*/*', limit: '16mb' }),
    (req, res) => {
      try {
        const uploadId = String(req.query.uploadId || '');
        if (!/^[a-f0-9]{24}$/.test(uploadId)) {
          return res.status(400).json({ error: 'Sessão de upload inválida.' });
        }

        const session = loadUploadSession(uploadId);
        if (!session) {
          return res.status(404).json({ error: 'Sessão de upload expirada. Tente enviar novamente.' });
        }

        const chunk = req.body as Buffer;
        if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
          return res.status(400).json({ error: 'Parte do arquivo vazia.' });
        }

        const rawOffset = req.query.offset;
        const parsedOffset =
          rawOffset !== undefined && rawOffset !== '' ? Number(rawOffset) : session.receivedBytes;
        if (!Number.isFinite(parsedOffset) || parsedOffset < 0) {
          return res.status(400).json({ error: 'Offset de envio inválido.' });
        }
        const offset = Math.floor(parsedOffset);

        if (offset + chunk.length > MAX_CHAT_MEDIA_BYTES) {
          activeUploads.delete(uploadId);
          try { fs.unlinkSync(session.tempPath); } catch {}
          try { fs.unlinkSync(session.metaPath); } catch {}
          return res.status(413).json({ error: 'O arquivo excede o limite de 500 MB.' });
        }

        const fd = fs.openSync(session.tempPath, 'a+');
        try {
          fs.closeSync(fd);
        } catch {}

        const writeFd = fs.openSync(session.tempPath, 'r+');
        try {
          fs.writeSync(writeFd, chunk, 0, chunk.length, offset);
        } finally {
          fs.closeSync(writeFd);
        }

        session.receivedBytes = Math.max(session.receivedBytes, offset + chunk.length);
        saveUploadSession(uploadId, session);

        res.json({ receivedBytes: session.receivedBytes });
      } catch (err: any) {
        console.error('Error in /api/chat/upload/chunk:', err);
        res.status(500).json({ error: err?.message || 'Falha ao gravar parte do vídeo.' });
      }
    }
  );

  app.post('/api/chat/upload/complete', async (req, res) => {
    try {
      const { uploadId } = req.body || {};
      if (typeof uploadId !== 'string' || !/^[a-f0-9]{24}$/.test(uploadId)) {
        return res.status(400).json({ error: 'Sessão de upload inválida.' });
      }
      const session = loadUploadSession(uploadId);
      if (!session || !fs.existsSync(session.tempPath)) {
        return res.status(404).json({ error: 'Sessão de upload não encontrada.' });
      }

      const tempStat = fs.statSync(session.tempPath);
      if (tempStat.size <= 0 || (session.totalSize > 0 && tempStat.size < session.totalSize)) {
        return res.status(400).json({
          error: `Envio do vídeo incompleto (${tempStat.size} de ${session.totalSize} bytes). Tente enviar novamente.`,
        });
      }

      const { mediaType, ext } = resolveChatMediaInfo(
        session.contentType,
        session.rawName,
        session.mediaHint
      );
      let finalMediaType = mediaType;
      const finalName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
      let finalPath = path.join(CHAT_UPLOADS_DIR, finalName);

      fs.renameSync(session.tempPath, finalPath);
      try { fs.unlinkSync(session.metaPath); } catch {}
      activeUploads.delete(uploadId);

      const sig = detectRealMediaSignature(finalPath);
      const probe = !sig ? await probeVideoStreams(finalPath) : null;
      if (!sig && !probe?.hasVideo && !probe?.hasAudio) {
        try { fs.unlinkSync(finalPath); } catch {}
        return res.status(400).json({
          error: 'Arquivo inválido ou corrompido. Envie apenas fotos, vídeos ou áudios válidos.',
        });
      }
      if (sig) {
        finalMediaType = sig.mediaType;
        if (sig.ext !== ext) {
          const correctedPath = path.join(
            CHAT_UPLOADS_DIR,
            `${path.basename(finalName, ext)}${sig.ext}`
          );
          fs.renameSync(finalPath, correctedPath);
          finalPath = correctedPath;
        }
      }

      let finalServedPath = finalPath;
      if (finalMediaType === 'video') {
        finalServedPath = await ensureNormalizedUploadedVideo(finalPath);
      }
      const servedName = path.basename(finalServedPath);
      const finalSize = fs.statSync(finalServedPath).size;

      res.json({
        url: `/api/chat/media/${servedName}`,
        mediaType: finalMediaType,
        name: path.basename(session.rawName).slice(0, 200),
        size: finalSize,
      });
    } catch (err: any) {
      console.error('Error in /api/chat/upload/complete:', err);
      res.status(500).json({ error: err?.message || 'Falha ao finalizar vídeo.' });
    }
  });

  // AI Voice & Natural Language Meal Logger + Daily Goal Calculator
  app.post('/api/ai-meal-log', async (req, res) => {
    try {
      const result = await processAiMealLog(req.body || {});
      res.json({ ok: true, ...result });
    } catch (err: any) {
      const { status, message, code } = formatGeminiApiError(
        err,
        'Erro ao analisar refeição com a IA.'
      );
      if (status >= 500) {
        console.error('Error in /api/ai-meal-log:', err);
      } else {
        console.warn(`[ai-meal-log] (${status}${code ? ` ${code}` : ''}): ${message}`);
      }
      res.status(status).json({ ok: false, error: message, ...(code ? { code } : {}) });
    }
  });

  // Calibrated Decisions API (gemini-decision-1) for Athlete Triage, Rubric Scoring & Chat Routing
  app.post('/api/ai-decision-triage', async (req, res) => {
    try {
      const result = await processAiDecisionTriage(req.body || {});
      res.json({ ok: true, ...result });
    } catch (err: any) {
      const { status, message } = formatGeminiApiError(
        err,
        'Erro ao executar triagem calibrada.'
      );
      if (status >= 500) {
        console.error('Error in /api/ai-decision-triage:', err);
      } else {
        console.warn(`[ai-decision-triage] Client validation (${status}): ${message}`);
      }
      res.status(status).json({ ok: false, error: message });
    }
  });

  // Audio Transcription Endpoint (gemini-3.5-transcribe on v1beta)
  app.post('/api/ai-transcribe', async (req, res) => {
    try {
      const result = await transcribeAudioWithGemini(req.body || {});
      res.json({ ok: true, ...result });
    } catch (err: any) {
      const { status, message, code } = formatGeminiApiError(
        err,
        'Erro ao transcrever o áudio com a IA.'
      );
      if (status >= 500) {
        console.error('Error in /api/ai-transcribe:', err);
      } else {
        console.warn(`[ai-transcribe] (${status}${code ? ` ${code}` : ''}): ${message}`);
      }
      res.status(status).json({ ok: false, error: message, ...(code ? { code } : {}) });
    }
  });

  // Text-to-Video Generation Endpoint (gemini-omni-1.2-flash via Interactions API)
  app.post('/api/ai-generate-video', async (req, res) => {
    try {
      const result = await generateVideoWithOmni(req.body || {});
      let videoUrl: string | null = result.videoUri;
      let filename: string | null = null;
      let sizeBytes: number | null = null;

      if (result.videoBase64) {
        const videoBuffer = Buffer.from(result.videoBase64, 'base64');
        sizeBytes = videoBuffer.length;
        const ext = result.mimeType.includes('webm') ? '.webm' : '.mp4';
        filename = `ai_video_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
        const targetPath = path.join(AI_VIDEOS_DIR, filename);
        fs.writeFileSync(targetPath, videoBuffer);
        videoUrl = `/api/ai-videos/${filename}`;
      }

      res.json({
        ok: true,
        interactionId: result.interactionId,
        videoUrl,
        filename,
        sizeBytes,
        mimeType: result.mimeType,
        aspectRatio: result.aspectRatio,
        duration: result.duration,
        resolution: result.resolution,
        model: result.model,
      });
    } catch (err: any) {
      const { status, message } = formatGeminiApiError(
        err,
        'Erro ao gerar vídeo com a IA.'
      );
      if (status >= 500) {
        console.error('Error in /api/ai-generate-video:', err);
      } else {
        console.warn(`[ai-generate-video] Validation (${status}): ${message}`);
      }
      res.status(status).json({ ok: false, error: message });
    }
  });

  // Serve Generated AI Videos with HTTP Range Streaming
  app.get('/api/ai-videos/:filename', (req, res) => {
    try {
      const safeName = path.basename(String(req.params.filename || ''));
      if (!/^ai_video_[a-zA-Z0-9_-]+\.(mp4|webm)$/i.test(safeName)) {
        return res.status(400).json({ error: 'Nome de vídeo inválido.' });
      }
      const filePath = path.join(AI_VIDEOS_DIR, safeName);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Vídeo não encontrado.' });
      }

      const stat = fs.statSync(filePath);
      const total = stat.size;
      const mimeType = safeName.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4';
      const rangeHeader = req.headers.range;

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=604800');

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (!match) {
          return res.status(416).end();
        }
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= total || end < start) {
          return res.status(416).end();
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.setHeader('Content-Length', String(total));
        fs.createReadStream(filePath).pipe(res);
      }
    } catch (err: any) {
      console.error('Error serving /api/ai-videos/:filename:', err);
      res.status(500).json({ error: 'Erro ao reproduzir vídeo gerado.' });
    }
  });

  // AI Video Technique Feedback Endpoint grounded in Library Standard Descriptions
  app.post('/api/ai-video-feedback', async (req, res) => {
    try {
      const {
        exerciseName,
        muscleGroup,
        libraryDescription,
        method,
        methodDetail,
        studentDivision,
        studentNote,
        athleteMessage,
        frameBase64,
        frameMimeType,
      } = req.body || {};

      if (!exerciseName || typeof exerciseName !== 'string' || !exerciseName.trim()) {
        return res.status(400).json({
          error: 'Selecione ou informe o exercício do vídeo para gerar sugestões técnicas.',
        });
      }

      const cleanFrameBase64 =
        typeof frameBase64 === 'string' && frameBase64.trim().length > 50
          ? frameBase64.replace(/^data:[^;]+;base64,/, '').trim()
          : null;

      const systemInstruction = `Você é o treinador técnico de biomecânica e força da Team John Consultorias.
Sua missão é sugerir correções técnicas básicas e práticas (Postura, Profundidade e Trajetória) para a visualização do vídeo de um aluno, tomando como BASE OBRIGATÓRIA a descrição técnica padrão da nossa biblioteca para o exercício selecionado.

Regras:
1. Baseie suas recomendações diretamente nos critérios da biblioteca fornecidos e no contexto do atleta (divisão: Raw Joelheira, Raw de Faixa ou Equipado; metodologia e anotações do treinador).
2. Se um frame (imagem capturada do vídeo) for enviado junto com o pedido, observe apenas o que está visível no frame (alinhamento de tronco/coluna, posição do quadril/joelhos, posição da barra/cotovelos) sem inventar detalhes que o ângulo não mostra. Caso não haja frame ou o ângulo limite alguma leitura, seja honesto e indique o que checar no vídeo.
3. Mantenha cada tópico objetivo, didático e acionável (2 a 3 frases curtas em Português do Brasil) para que treinador e aluno identifiquem erros comuns rapidamente.
4. Gere também um checklist com 3 pontos rápidos de verificação e uma mensagem curta e encorajadora ("resumoChat") pronta para enviar ao aluno no chat.`;

      const textPrompt = `Analise tecnicamente o vídeo do exercício abaixo com base no padrão da nossa biblioteca:

- Exercício: ${exerciseName.trim()}
- Grupo Muscular: ${muscleGroup || 'Não especificado'}
- Descrição Padrão da Biblioteca (Postura / Profundidade / Trajetória): ${
        libraryDescription || 'Execução controlada com alinhamento neutro e amplitude completa.'
      }
${method ? `- Metodologia Prescrita: ${method}${methodDetail ? ` (${methodDetail})` : ''}` : ''}
${studentDivision ? `- Divisão / Equipamento do Atleta: ${studentDivision}` : ''}
${studentNote ? `- Observação Técnica Fixa do Treinador para este Atleta: ${studentNote}` : ''}
${athleteMessage ? `- Comentário do Aluno ao Enviar o Vídeo: "${athleteMessage}"` : ''}
${
  cleanFrameBase64
    ? '- Frame capturado do vídeo anexado nesta requisição: considere o posicionamento visível no frame comparado ao padrão da biblioteca.'
    : '- Nenhum frame visual anexado (vídeo externo ou sem pausa): forneça os ajustes prioritários de postura, profundidade e trajetória conforme o padrão da biblioteca e o contexto acima.'
}`;

      const contents: any = cleanFrameBase64
        ? [
            {
              inlineData: {
                mimeType:
                  typeof frameMimeType === 'string' && frameMimeType.startsWith('image/')
                    ? frameMimeType
                    : 'image/jpeg',
                data: cleanFrameBase64,
              },
            },
            textPrompt,
          ]
        : textPrompt;

      const maxAttempts = 3;
      let response: any = null;
      let lastErr: any = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const { result } = await runWithGeminiModelFallback(
            GEMINI_FALLBACK_MODELS,
            undefined,
            (ai, model) =>
              ai.models.generateContent({
                model,
                contents,
                config: {
                  systemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      postura: {
                        type: Type.STRING,
                        description: 'Correções básicas de postura, setup, bracing e alinhamento.',
                      },
                      profundidade: {
                        type: Type.STRING,
                        description: 'Correções básicas de profundidade, amplitude e controle no ponto inferior.',
                      },
                      trajetoria: {
                        type: Type.STRING,
                        description: 'Correções básicas de trajetória da barra/carga e simetria de movimento.',
                      },
                      checklist: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                        description: 'Lista com 3 pontos rápidos de atenção durante a revisão do vídeo.',
                      },
                      resumoChat: {
                        type: Type.STRING,
                        description: 'Mensagem curta e clara em Português pronta para responder ao aluno no chat.',
                      },
                    },
                    required: ['postura', 'profundidade', 'trajetoria', 'checklist', 'resumoChat'],
                  },
                },
              })
          );
          response = result;
          break;
        } catch (err: any) {
          lastErr = err;
          const status = err?.status;
          const msg = String(err?.message || '');
          const isTransient =
            status === 503 ||
            status === 429 ||
            msg.includes('503') ||
            msg.includes('UNAVAILABLE') ||
            msg.includes('high demand');
          if (!isTransient || attempt === maxAttempts) {
            throw err;
          }
          await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
        }
      }

      if (!response) {
        throw lastErr || new Error('Falha ao obter análise técnica da IA.');
      }

      const rawText = response.text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'A IA retornou uma resposta vazia. Tente novamente.',
        });
      }

      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({
          error: 'Não foi possível estruturar a resposta técnica da IA.',
        });
      }

      res.json({
        postura: String(parsed.postura || ''),
        profundidade: String(parsed.profundidade || ''),
        trajetoria: String(parsed.trajetoria || ''),
        checklist: Array.isArray(parsed.checklist)
          ? parsed.checklist.map((item: any) => String(item)).slice(0, 5)
          : [],
        resumoChat: String(parsed.resumoChat || ''),
        usedFrame: Boolean(cleanFrameBase64),
      });
    } catch (err: any) {
      console.error('Error in /api/ai-video-feedback:', err);
      const { status, message } = formatGeminiApiError(err, 'Erro ao analisar vídeo com IA.');
      res.status(status).json({ error: message });
    }
  });

  // Nutrition & Meal Tracking REST API
  const readMealsStore = (): Record<string, MealEntry[]> => {
    const raw = readJsonFileCached<Record<string, MealEntry[]> | null>(NUTRITION_STORE_FILE, null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const copy: Record<string, MealEntry[]> = {};
    for (const [k, v] of Object.entries(raw)) {
      copy[k] = Array.isArray(v) ? [...v] : [];
    }
    return copy;
  };

  const writeMealsStore = (data: Record<string, MealEntry[]>) => {
    try {
      writeJsonFileAtomic(NUTRITION_STORE_FILE, data);
    } catch (e) {
      console.error('Failed persisting nutrition_meals.json:', e);
    }
  };

  const readCustomFoods = (): FoodItem[] => {
    const parsed = readJsonFileCached<FoodItem[] | null>(CUSTOM_FOODS_FILE, null);
    return Array.isArray(parsed) ? [...parsed] : [];
  };

  const writeCustomFoods = (items: FoodItem[]) => {
    try {
      writeJsonFileAtomic(CUSTOM_FOODS_FILE, items);
    } catch (e) {
      console.error('Failed persisting custom_foods.json:', e);
    }
  };

  const readDietPlansStore = (): Record<
    string,
    { studentId: string; dietPlan: StudentDietPlan; updatedAt: string }
  > => {
    const parsed = readJsonFileCached<Record<
      string,
      { studentId: string; dietPlan: StudentDietPlan; updatedAt: string }
    > | null>(DIET_PLANS_FILE, null);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  };

  const writeDietPlansStore = (
    data: Record<string, { studentId: string; dietPlan: StudentDietPlan; updatedAt: string }>
  ) => {
    try {
      writeJsonFileAtomic(DIET_PLANS_FILE, data);
    } catch (e) {
      console.error('Failed persisting diet_plans.json:', e);
    }
  };

  const VALID_RESTRICTIONS: DietaryRestrictionTag[] = ['sem_lactose', 'sem_gluten', 'vegetariano'];

  const handleGetAlimentos = (req: express.Request, res: express.Response) => {
    const busca = String(req.query.busca || '');
    const grupo = String(req.query.grupo || req.query.categoria || 'all');
    const restricaoRaw = String(req.query.restricao || '').trim();
    const restrictions = restricaoRaw
      ? restricaoRaw
          .split(',')
          .map((s) => s.trim() as DietaryRestrictionTag)
          .filter((s) => VALID_RESTRICTIONS.includes(s))
      : undefined;
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '40'), 10) || 40));

    const customFoods = readCustomFoods();
    const mergedCatalog = [...customFoods, ...FOOD_DATABASE];
    const result = searchFoodsLocal(busca, grupo, page, limit, restrictions, mergedCatalog);
    res.json({
      ...result,
      catalogSize: mergedCatalog.length,
    });
  };

  const handleCreateCustomFood = (req: express.Request, res: express.Response) => {
    const body = req.body || {};
    const name = String(body.name || '').trim().slice(0, 120);
    if (!name) {
      return res.status(400).json({ error: 'Nome do alimento é obrigatório.' });
    }
    const validCategories: FoodItem['category'][] = [
      'Proteínas',
      'Carboidratos',
      'Frutas',
      'Vegetais',
      'Gorduras',
      'Laticínios',
      'Suplementos',
      'Bebidas',
    ];
    const category: FoodItem['category'] = validCategories.includes(body.category)
      ? body.category
      : 'Carboidratos';

    const protein = Math.max(0, Number(body.protein) || 0);
    const carbs = Math.max(0, Number(body.carbs) || 0);
    const fat = Math.max(0, Number(body.fat) || 0);
    const fiber = Math.max(0, Number(body.fiber) || 0);
    const kcal =
      Number.isFinite(Number(body.kcal)) && Number(body.kcal) >= 0
        ? Math.round(Number(body.kcal))
        : Math.round(protein * 4 + carbs * 4 + fat * 9);

    const units =
      Array.isArray(body.units) && body.units.length > 0
        ? body.units
            .map((u: any) => ({
              label: String(u?.label || 'g').slice(0, 40),
              grams: Math.max(0.1, Number(u?.grams) || 1),
            }))
            .slice(0, 5)
        : [
            { label: 'g', grams: 1 },
            { label: 'porção (100g)', grams: 100 },
          ];

    const newFood: FoodItem = {
      id:
        typeof body.id === 'string' && body.id.startsWith('custom_')
          ? body.id
          : `custom_${crypto.randomUUID().slice(0, 8)}`,
      name,
      category,
      source: 'Personalizado',
      kcal,
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      fiber: Math.round(fiber * 10) / 10,
      units,
      restrictionTags: Array.isArray(body.restrictionTags)
        ? body.restrictionTags.filter((t: any) => VALID_RESTRICTIONS.includes(t))
        : undefined,
      micronutrients:
        body.micronutrients && typeof body.micronutrients === 'object'
          ? {
              calciumMg: Number(body.micronutrients.calciumMg) || 0,
              ironMg: Number(body.micronutrients.ironMg) || 0,
              sodiumMg: Number(body.micronutrients.sodiumMg) || 0,
              potassiumMg: Number(body.micronutrients.potassiumMg) || 0,
              vitaminCMg: Number(body.micronutrients.vitaminCMg) || 0,
              magnesiumMg: Number(body.micronutrients.magnesiumMg) || 0,
            }
          : undefined,
      prepTip: body.prepTip ? String(body.prepTip).slice(0, 180) : undefined,
    };

    const existing = readCustomFoods();
    const filtered = existing.filter((f) => f.id !== newFood.id);
    filtered.unshift(newFood);
    writeCustomFoods(filtered);
    res.status(201).json(newFood);
  };

  app.get('/api/alimentos', handleGetAlimentos);
  app.get('/alimentos', handleGetAlimentos);
  app.post('/api/alimentos', handleCreateCustomFood);
  app.post('/alimentos', handleCreateCustomFood);

  app.all('/api/backups', (req, res) => {
    const action = String(req.query.action || '');

    if (action === 'history') {
      if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Método não permitido.' });
      }
      try {
        const backups = getBackupHistoryList(30);
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.json({ ok: true, backups });
      } catch (err: any) {
        return res.status(500).json({
          ok: false,
          error: err?.message || 'Erro ao listar histórico de backups.',
        });
      }
    }

    if (action === 'begin' || action === 'chunk' || action === 'finalize' || action === 'abort') {
      if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método não permitido.' });
      }
      const payload = req.body || {};
      if (action === 'begin') {
        const backupDate = String(payload.backupDate || getLocalDateISO());
        const chunkCount = Number(payload.chunkCount);
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(backupDate) ||
          !Number.isInteger(chunkCount) ||
          chunkCount < 1 ||
          chunkCount > 1000
        ) {
          return res.status(400).json({ error: 'Metadados de backup inválidos.' });
        }
        const id = crypto.randomBytes(12).toString('hex');
        const now = new Date();
        const time = `${String(now.getHours()).padStart(2, '0')}-${String(
          now.getMinutes()
        ).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
        const backupType = payload.backupType === 'auto-daily' ? 'auto-daily' : 'manual';
        const filename =
          backupType === 'auto-daily'
            ? `backup_auto_${backupDate}.json`
            : `backup_snapshot_${backupDate}_${time}_${id.slice(0, 8)}.json`;
        pendingBackupUploads.set(id, {
          filename,
          backupDate,
          chunkCount,
          chunks: new Map(),
        });
        return res.json({ ok: true, id, filename });
      }

      const id = String(payload.id || '');
      const upload = pendingBackupUploads.get(id);
      if (action === 'abort') {
        pendingBackupUploads.delete(id);
        return res.json({ ok: true });
      }
      if (!upload) return res.status(404).json({ error: 'Upload de backup não encontrado.' });

      if (action === 'chunk') {
        const index = Number(payload.index);
        if (
          !Number.isInteger(index) ||
          index < 0 ||
          index >= upload.chunkCount ||
          typeof payload.data !== 'string' ||
          payload.data.length > 250_000
        ) {
          return res.status(400).json({ error: 'Bloco de backup inválido.' });
        }
        upload.chunks.set(index, payload.data);
        return res.json({ ok: true });
      }

      if (upload.chunks.size !== upload.chunkCount) {
        return res.status(400).json({ error: 'O backup está incompleto; envie novamente os blocos ausentes.' });
      }
      try {
        const serializedStore = Array.from({ length: upload.chunkCount }, (_, index) => {
          const chunk = upload.chunks.get(index);
          if (typeof chunk !== 'string') throw new Error('Bloco de backup ausente.');
          return chunk;
        }).join('');
        const storeData = JSON.parse(serializedStore);
        if (!storeData || !Array.isArray(storeData.students)) {
          return res.status(400).json({ error: 'Dados de backup inválidos.' });
        }
        const dailyPath = path.resolve(UPLOADS_BACKUPS_DIR, `backup_auto_${upload.backupDate}.json`);
        const outputPath =
          upload.filename.includes('_snapshot_')
            ? path.resolve(UPLOADS_BACKUPS_DIR, upload.filename)
            : dailyPath;
        writeJsonFileAtomic(outputPath, storeData);
        if (outputPath !== dailyPath) {
          writeJsonFileAtomic(dailyPath, storeData);
        }
        latestAutoBackupCache = null;
        pendingBackupUploads.delete(id);
        return res.json({
          ok: true,
          date: upload.backupDate,
          filename: upload.filename,
          studentsCount: storeData.students.length,
        });
      } catch (err: any) {
        return res.status(400).json({
          error: err?.message || 'Não foi possível concluir o arquivo de backup.',
        });
      }
    }

    if (action === 'auto') {
      if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Método não permitido.' });
      }
      const storeData = req.body?.store || req.body;
      if (!storeData || !Array.isArray(storeData.students)) {
        return res.status(400).json({ error: 'Dados de backup inválidos.' });
      }
      try {
        const backupDate = getLocalDateISO();
        const snapshot = Boolean(req.body?.snapshot || req.query.snapshot === '1');
        const now = new Date();
        const time = `${String(now.getHours()).padStart(2, '0')}-${String(
          now.getMinutes()
        ).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
        const filename = snapshot
          ? `backup_snapshot_${backupDate}_${time}_${crypto.randomBytes(4).toString('hex')}.json`
          : `backup_auto_${backupDate}.json`;
        writeJsonFileAtomic(path.resolve(UPLOADS_BACKUPS_DIR, filename), storeData);
        latestAutoBackupCache = null;
        return res.json({
          ok: true,
          date: backupDate,
          filename,
          kvSaved: false,
        });
      } catch (err: any) {
        return res.status(500).json({
          ok: false,
          error: err?.message || 'Erro ao registrar backup no servidor local.',
        });
      }
    }

    if (action === 'download') {
      if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Método não permitido.' });
      }
      const filename = path.basename(String(req.query.filename || ''));
      if (!filename.endsWith('.json') || filename.includes('..')) {
        return res.status(400).json({ error: 'Nome de arquivo inválido.' });
      }
      const filePath = path.resolve(UPLOADS_BACKUPS_DIR, filename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Arquivo de backup não encontrado.' });
      }
      const content = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(content);
      return res.json({
        ok: true,
        content,
        manifest: {
          filename,
          chunkCount: 0,
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          studentCount: Array.isArray(parsed?.students) ? parsed.students.length : 0,
        },
      });
    }

    if (action === 'delete') {
      if (req.method !== 'DELETE') {
        return res.status(405).json({ error: 'Método não permitido.' });
      }
      const filename = path.basename(String(req.query.filename || ''));
      if (!filename.endsWith('.json') || filename.includes('..')) {
        return res.status(400).json({ error: 'Nome de arquivo inválido.' });
      }
      const filePath = path.resolve(UPLOADS_BACKUPS_DIR, filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      backupMetaCache.delete(filename);
      if (latestAutoBackupCache?.filename === filename) latestAutoBackupCache = null;
      return res.json({ ok: true, filename });
    }

    return res.status(400).json({ error: 'Ação de backup inválida.' });
  });

  app.post('/api/backups/auto', (req, res) => {
    try {
      const storeData = req.body?.store || req.body;
      const force = Boolean(req.body?.force || req.query.force === '1');
      const snapshot = Boolean(req.body?.snapshot || req.query.snapshot === '1');
      if (!storeData || typeof storeData !== 'object' || !Array.isArray(storeData.students)) {
        return res.status(400).json({ error: 'Dados de loja inválidos.' });
      }
      const todayStr = getLocalDateISO();
      const filePath = path.resolve(UPLOADS_BACKUPS_DIR, `backup_auto_${todayStr}.json`);
      if (!force && !snapshot && fs.existsSync(filePath)) {
        try {
          const st = fs.statSync(filePath);
          if (Date.now() - st.mtimeMs < 6 * 3600 * 1000) {
            const existingRaw = fs.readFileSync(filePath, 'utf-8');
            const existingParsed = JSON.parse(existingRaw);
            const existingCount = Array.isArray(existingParsed?.students) ? existingParsed.students.length : -1;
            const sameLib =
              JSON.stringify(existingParsed?.lib || []) === JSON.stringify(storeData.lib || []);
            if (existingCount === storeData.students.length && sameLib) {
              return res.json({ ok: true, date: todayStr, skipped: true });
            }
          }
        } catch {}
      }
      writeJsonFileAtomic(filePath, storeData);
      latestAutoBackupCache = null;

      let targetFilename = `backup_auto_${todayStr}.json`;
      if (snapshot) {
        const now = new Date();
        const hhmmss = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
        targetFilename = `backup_snapshot_${todayStr}_${hhmmss}.json`;
        writeJsonFileAtomic(path.resolve(UPLOADS_BACKUPS_DIR, targetFilename), storeData);
      }

      try {
        const files = fs.readdirSync(UPLOADS_BACKUPS_DIR).filter((f) => f.endsWith('.json'));
        if (files.length > 30) {
          const sortedByMtime = files
            .map((f) => ({
              name: f,
              mtime: fs.statSync(path.resolve(UPLOADS_BACKUPS_DIR, f)).mtimeMs,
            }))
            .sort((a, b) => a.mtime - b.mtime);
          sortedByMtime.slice(0, sortedByMtime.length - 30).forEach((oldFile) => {
            try {
              fs.unlinkSync(path.resolve(UPLOADS_BACKUPS_DIR, oldFile.name));
            } catch {}
          });
        }
      } catch {}

      res.json({ ok: true, date: todayStr, filename: targetFilename });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao salvar backup automático.' });
    }
  });

  app.get('/api/backups/history', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      res.json({ ok: true, backups: getBackupHistoryList(20) });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao listar histórico de backups.' });
    }
  });

  app.get('/api/backups/download/:filename', (req, res) => {
    try {
      const filename = path.basename(req.params.filename || '');
      if (!filename || !filename.endsWith('.json') || filename.includes('..')) {
        return res.status(400).json({ error: 'Nome de arquivo inválido.' });
      }
      const filePath = path.resolve(UPLOADS_BACKUPS_DIR, filename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Arquivo de backup não encontrado.' });
      }
      res.download(filePath, filename);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao baixar arquivo de backup.' });
    }
  });

  app.delete('/api/backups/:filename', (req, res) => {
    try {
      const filename = path.basename(req.params.filename || '');
      if (!filename || !filename.endsWith('.json') || filename.includes('..')) {
        return res.status(400).json({ error: 'Nome de arquivo inválido.' });
      }
      const filePath = path.resolve(UPLOADS_BACKUPS_DIR, filename);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      backupMetaCache.delete(filename);
      if (latestAutoBackupCache?.filename === filename) latestAutoBackupCache = null;
      res.json({ ok: true, filename });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao excluir arquivo de backup.' });
    }
  });

  const readStudentsStore = (): Record<string, { student: any; updatedAt: string }> => {
    const parsed = readJsonFileCached<Record<string, { student: any; updatedAt: string }> | null>(
      STUDENTS_STORE_FILE,
      null
    );
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  };

  const writeStudentsStore = (data: Record<string, { student: any; updatedAt: string }>) => {
    try {
      writeJsonFileAtomic(STUDENTS_STORE_FILE, data);
    } catch (e) {
      console.error('Failed persisting students_cache.json:', e);
    }
  };

  const readPendingStudentsStore = (): Record<string, any> => {
    const parsed = readJsonFileCached<Record<string, any> | null>(
      PENDING_STUDENTS_STORE_FILE,
      null
    );
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  };

  const writePendingStudentsStore = (data: Record<string, any>) => {
    try {
      writeJsonFileAtomic(PENDING_STUDENTS_STORE_FILE, data);
    } catch (e) {
      console.error('Failed persisting pending_students_cache.json:', e);
    }
  };

  const readMainStoreCache = (): Record<string, any> | null => {
    const parsed = readJsonFileCached<Record<string, any> | null>(MAIN_STORE_FILE, null);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : null;
  };

  const writeMainStoreCache = (data: Record<string, any>) => {
    try {
      writeJsonFileAtomic(MAIN_STORE_FILE, data);
    } catch (e) {
      console.error('Failed persisting main_store_cache.json:', e);
    }
  };

  const readChatMessagesStore = (): any[] => {
    const parsed = readJsonFileCached<any[] | null>(CHAT_MESSAGES_FILE, null);
    return Array.isArray(parsed) ? [...parsed] : [];
  };

  const writeChatMessagesStore = (msgs: any[]) => {
    try {
      writeJsonFileAtomic(CHAT_MESSAGES_FILE, msgs.slice(-2000));
    } catch (e) {
      console.error('Failed persisting chat_messages.json:', e);
    }
  };

  const readDeletedStudentIds = (): Set<string> => {
    const parsed = readJsonFileCached<string[] | null>(DELETED_STUDENTS_FILE, null);
    if (Array.isArray(parsed)) {
      return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
    }
    return new Set();
  };

  const writeDeletedStudentIds = (ids: Set<string>) => {
    try {
      writeJsonFileAtomic(DELETED_STUDENTS_FILE, Array.from(ids).sort());
    } catch (e) {
      console.error('Failed persisting deleted_students_cache.json:', e);
    }
  };

  const extractBackupSortScore = (filename: string, fullPath: string): string => {
    const m = filename.match(/(\d{4}-\d{2}-\d{2})(?:[_T](\d{2}-\d{2}-\d{2}))?/);
    if (m) {
      return `${m[1]}_${m[2] || '00-00-00'}`;
    }
    try {
      const mtime = fs.statSync(fullPath).mtimeMs;
      return `0000-00-00_${String(Math.floor(mtime)).padStart(15, '0')}`;
    } catch {
      return '0000-00-00_00-00-00';
    }
  };

  const readLatestAutoBackup = (): Record<string, any> | null => {
    try {
      if (!fs.existsSync(UPLOADS_BACKUPS_DIR)) return null;
      const files = fs
        .readdirSync(UPLOADS_BACKUPS_DIR)
        .filter((f) => f.endsWith('.json'))
        .sort((a, b) => {
          const sa = extractBackupSortScore(a, path.resolve(UPLOADS_BACKUPS_DIR, a));
          const sb = extractBackupSortScore(b, path.resolve(UPLOADS_BACKUPS_DIR, b));
          return sb.localeCompare(sa);
        });
      for (const file of files) {
        try {
          const filePath = path.resolve(UPLOADS_BACKUPS_DIR, file);
          const stat = fs.statSync(filePath);
          if (
            latestAutoBackupCache &&
            latestAutoBackupCache.filename === file &&
            latestAutoBackupCache.mtimeMs === stat.mtimeMs &&
            latestAutoBackupCache.size === stat.size
          ) {
            return latestAutoBackupCache.data;
          }
          const raw = fs.readFileSync(filePath, 'utf-8');
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.students)) {
            latestAutoBackupCache = {
              filename: file,
              mtimeMs: stat.mtimeMs,
              size: stat.size,
              data: parsed,
            };
            const totalWeeks = parsed.students.reduce(
              (total: number, student: any) =>
                total + (Array.isArray(student?.weeks) ? student.weeks.length : 0),
              0
            );
            backupMetaCache.set(file, {
              mtimeMs: stat.mtimeMs,
              size: stat.size,
              studentCount: parsed.students.length,
              totalWeeks,
            });
            return parsed;
          }
        } catch {}
      }
    } catch {}
    return null;
  };

  const normalizeUserKey = (raw: unknown): string =>
    String(raw ?? '')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase();

  const normalizeNameKey = (raw: unknown): string =>
    String(raw ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .toLowerCase();

  const scoreStudentRichnessServer = (st: Record<string, any> | null | undefined): number => {
    if (!st || typeof st !== 'object') return -1;
    let score = st.rosterSummaryOnly ? 0 : 1_000_000;
    const logsCount = Array.isArray(st.logs) ? Math.min(st.logs.length, 5000) : 0;
    const weeksCount = Array.isArray(st.weeks) ? Math.min(st.weeks.length, 200) : 0;
    const pubWeeksCount = Array.isArray(st.weeks) ? st.weeks.filter((w: any) => w?.pub).length : 0;
    const payHistCount = Array.isArray(st.pay?.hist) ? Math.min(st.pay.hist.length, 500) : 0;
    const notesCount = Array.isArray(st.athleteNotes) ? Math.min(st.athleteNotes.length, 100) : 0;
    score += logsCount * 100;
    score += pubWeeksCount * 20;
    score += weeksCount * 10;
    score += payHistCount * 8;
    score += notesCount * 4;
    if (st.anamnesis?.status) score += 6;
    if (st.dietPlan) score += 6;
    if (Array.isArray(st.tags) && st.tags.length > 0) score += 3;
    if (st.photo) score += 2;
    return score;
  };

  const pickCanonicalStudentServer = (
    a: Record<string, any>,
    b: Record<string, any>
  ): Record<string, any> => {
    const scoreA = scoreStudentRichnessServer(a);
    const scoreB = scoreStudentRichnessServer(b);
    let winner = a;
    let loser = b;
    if (scoreB > scoreA) {
      winner = b;
      loser = a;
    } else if (scoreB === scoreA && String(b.updatedAt || '') > String(a.updatedAt || '')) {
      winner = b;
      loser = a;
    }
    const cleanUser = normalizeUserKey(winner.user) || normalizeUserKey(loser.user);
    if (cleanUser !== winner.user || (!winner.photo && loser.photo)) {
      return {
        ...winner,
        user: cleanUser || winner.user,
        ...(!winner.photo && loser.photo ? { photo: loser.photo } : {}),
      };
    }
    return winner;
  };

  const dedupeStudentsServer = (
    students: Record<string, any>[],
    deletedSet?: Set<string>
  ): { students: Record<string, any>[]; droppedIds: string[] } => {
    const byId = new Map<string, Record<string, any>>();
    const idByUser = new Map<string, string>();
    const idByName = new Map<string, string>();
    const droppedIds: string[] = [];

    const registerServerKeys = (st: Record<string, any>) => {
      const sid = String(st.id);
      const u = normalizeUserKey(st.user);
      const n = normalizeNameKey(st.name);
      if (u) idByUser.set(u, sid);
      if (n.length >= 3 && !st.allowDuplicateName) idByName.set(n, sid);
    };

    const unregisterServerKeys = (st: Record<string, any>) => {
      const sid = String(st.id);
      const u = normalizeUserKey(st.user);
      const n = normalizeNameKey(st.name);
      if (u && idByUser.get(u) === sid) idByUser.delete(u);
      if (n && idByName.get(n) === sid) idByName.delete(n);
    };

    for (const rawSt of students) {
      if (!rawSt || !rawSt.id) continue;
      const sid = String(rawSt.id).trim();
      if (!sid || deletedSet?.has(sid)) continue;
      const u = normalizeUserKey(rawSt.user);
      const n = normalizeNameKey(rawSt.name);
      const st: Record<string, any> =
        u && rawSt.user !== u ? { ...rawSt, id: sid, user: u } : { ...rawSt, id: sid };

      const existingSameId = byId.get(sid);
      if (existingSameId) {
        const winner = pickCanonicalStudentServer(existingSameId, st);
        unregisterServerKeys(existingSameId);
        byId.set(sid, winner);
        registerServerKeys(winner);
        continue;
      }

      const conflictByUserId = u ? idByUser.get(u) : undefined;
      const conflictByNameId =
        !conflictByUserId && n.length >= 3 && !st.allowDuplicateName
          ? idByName.get(n)
          : undefined;
      const conflictId = conflictByUserId || conflictByNameId;

      if (conflictId && conflictId !== sid) {
        const conflictSt = byId.get(conflictId);
        if (conflictSt && (conflictByUserId || !conflictSt.allowDuplicateName)) {
          const winner = pickCanonicalStudentServer(conflictSt, st);
          const loserId = String(winner.id) === String(conflictSt.id) ? sid : conflictId;
          droppedIds.push(loserId);
          unregisterServerKeys(conflictSt);
          byId.delete(conflictId);
          byId.set(String(winner.id), winner);
          registerServerKeys(winner);
          continue;
        }
      }

      byId.set(sid, st);
      registerServerKeys(st);
    }

    return { students: Array.from(byId.values()), droppedIds };
  };

  const dedupePendingServer = (
    pendingList: Record<string, any>[],
    activeStudents: Record<string, any>[] = [],
    deletedSet?: Set<string>
  ): { pending: Record<string, any>[]; droppedIds: string[] } => {
    const activeIds = new Set(activeStudents.map((s) => String(s?.id || '')).filter(Boolean));
    const activeUsers = new Set(activeStudents.map((s) => normalizeUserKey(s?.user)).filter(Boolean));
    const activeNames = new Set(
      activeStudents
        .filter((s) => !s?.allowDuplicateName)
        .map((s) => normalizeNameKey(s?.name))
        .filter((n) => n.length >= 3)
    );
    const byKey = new Map<string, Record<string, any>>();
    const droppedIds: string[] = [];

    for (const rawP of pendingList) {
      if (!rawP || !rawP.id) continue;
      const pid = String(rawP.id).trim();
      if (!pid || deletedSet?.has(pid)) continue;
      const u = normalizeUserKey(rawP.user);
      const nKey = normalizeNameKey(rawP.name);
      if (
        activeIds.has(pid) ||
        (u && activeUsers.has(u)) ||
        (nKey.length >= 3 && activeNames.has(nKey))
      ) {
        droppedIds.push(pid);
        continue;
      }
      const cleanP: Record<string, any> =
        u && rawP.user !== u ? { ...rawP, id: pid, user: u } : { ...rawP, id: pid };
      const dedupeKey = u ? `u:${u}` : nKey ? `n:${nKey}` : `id:${pid}`;
      const existing =
        byKey.get(dedupeKey) ||
        (nKey ? Array.from(byKey.values()).find((x) => normalizeNameKey(x.name) === nKey) : undefined);

      if (existing) {
        const incomingNewer = String(cleanP.createdAt || '') >= String(existing.createdAt || '');
        if (incomingNewer) {
          if (existing.id !== pid) droppedIds.push(String(existing.id));
          Array.from(byKey.entries()).forEach(([k, v]) => {
            if (v.id === existing.id) byKey.delete(k);
          });
          byKey.set(dedupeKey, cleanP);
        } else {
          droppedIds.push(pid);
        }
        continue;
      }
      byKey.set(dedupeKey, cleanP);
    }

    return { pending: Array.from(byKey.values()), droppedIds };
  };

  let pendingRegistrationQueue: Promise<unknown> = Promise.resolve();
  const serializePendingRegistration = <T>(task: () => Promise<T>): Promise<T> => {
    const run = pendingRegistrationQueue.then(task, task);
    pendingRegistrationQueue = run.catch(() => undefined);
    return run;
  };

  const DEMO_SEED_CLEANUP_MARKER = path.resolve(process.cwd(), 'uploads', '.demo_seed_cleaned_v1');
  const LEGACY_APP_DEMO_STUDENT_IDS = ['uc5lziz', 'fhjhth0', '8a3e4hf'];

  const isLegacyAppDemoStudent = (st: Record<string, any> | null | undefined): boolean => {
    if (!st || typeof st !== 'object') return false;
    const sid = String(st.id || '').trim();
    if (LEGACY_APP_DEMO_STUDENT_IDS.includes(sid)) return true;
    const u = normalizeUserKey(st.user);
    const n = normalizeNameKey(st.name);
    return (u === 'ragnar' && n === 'ragnar lima') || (u === 'freya' && n === 'freya santos');
  };

  const bootstrapLocalCachesFromBackup = () => {
    const deletedSet = readDeletedStudentIds();
    const diskMain = readMainStoreCache();
    const localStore = readStudentsStore();
    const latestBackup = readLatestAutoBackup();

    let deletedChanged = false;
    if (!fs.existsSync(DEMO_SEED_CLEANUP_MARKER)) {
      const demoSeedsToRemove = new Set<string>(LEGACY_APP_DEMO_STUDENT_IDS);
      [
        ...(Array.isArray(latestBackup?.students) ? latestBackup!.students : []),
        ...(Array.isArray(diskMain?.students) ? diskMain!.students : []),
        ...Object.values(localStore).map((rec) => rec?.student).filter(Boolean),
      ].forEach((st: any) => {
        if (st?.id && isLegacyAppDemoStudent(st)) {
          demoSeedsToRemove.add(String(st.id).trim());
        }
      });
      demoSeedsToRemove.forEach((did) => {
        if (did && !deletedSet.has(did)) {
          deletedSet.add(did);
          deletedChanged = true;
        }
      });
      try {
        fs.mkdirSync(path.dirname(DEMO_SEED_CLEANUP_MARKER), { recursive: true });
        fs.writeFileSync(DEMO_SEED_CLEANUP_MARKER, new Date().toISOString(), 'utf-8');
      } catch {}
    }

    const rawDiskMainStudents: any[] = Array.isArray(diskMain?.students) ? diskMain!.students : [];
    const backupStudents: any[] = Array.isArray(latestBackup?.students)
      ? latestBackup!.students.filter((s: any) => s?.id && !deletedSet.has(String(s.id)))
      : [];
    const diskMainStudents: any[] = rawDiskMainStudents.filter(
      (s: any) => s?.id && !deletedSet.has(String(s.id))
    );

    const combinedCandidates: any[] = [
      ...backupStudents,
      ...diskMainStudents,
      ...Object.values(localStore).map((rec) => rec?.student).filter(Boolean),
    ];

    if (combinedCandidates.length === 0 && !latestBackup) {
      if (deletedChanged) {
        writeDeletedStudentIds(deletedSet);
      }
      return;
    }

    const { students: dedupedStudents, droppedIds } = dedupeStudentsServer(combinedCandidates, deletedSet);
    const mergedMap = new Map(dedupedStudents.map((s) => [String(s.id), s]));

    droppedIds.forEach((dropId) => {
      if (!deletedSet.has(dropId)) {
        deletedSet.add(dropId);
        deletedChanged = true;
      }
    });
    if (deletedChanged) {
      writeDeletedStudentIds(deletedSet);
    }

    let studentsCacheChanged = false;
    mergedMap.forEach((st, id) => {
      const existingRec = localStore[id]?.student;
      if (
        !existingRec ||
        scoreStudentRichnessServer(st) > scoreStudentRichnessServer(existingRec) ||
        String(st.updatedAt || '') > String(existingRec.updatedAt || '') ||
        st.user !== existingRec.user
      ) {
        localStore[id] = {
          student: st,
          updatedAt: st.updatedAt || new Date().toISOString(),
        };
        studentsCacheChanged = true;
      }
    });
    deletedSet.forEach((delId) => {
      if (localStore[delId]) {
        delete localStore[delId];
        studentsCacheChanged = true;
      }
    });
    if (studentsCacheChanged) {
      writeStudentsStore(localStore);
    }

    const diskIds = new Set(diskMainStudents.map((s) => s.id));
    const missingInMain = Array.from(mergedMap.keys()).some((id) => !diskIds.has(id));
    const hadDuplicateOrRemovedInMain =
      rawDiskMainStudents.length !== dedupedStudents.length ||
      diskMainStudents.length !== dedupedStudents.length ||
      droppedIds.length > 0;
    if ((!diskMain && (latestBackup || mergedMap.size > 0)) || missingInMain || hadDuplicateOrRemovedInMain) {
      const baseMain = diskMain || latestBackup || {};
      const nextPending = Array.isArray(baseMain.pending)
        ? dedupePendingServer(baseMain.pending, dedupedStudents, deletedSet).pending
        : [];
      const hydratedMain = {
        ...baseMain,
        studentIds: dedupedStudents.map((s) => String(s.id)),
        students: dedupedStudents,
        pending: nextPending,
      };
      writeMainStoreCache(hydratedMain);
    }

    const localPendingMap = readPendingStudentsStore();
    const { pending: cleanedLocalPending, droppedIds: droppedPendingIds } = dedupePendingServer(
      Object.values(localPendingMap),
      dedupedStudents,
      deletedSet
    );
    if (droppedPendingIds.length > 0 || cleanedLocalPending.length !== Object.keys(localPendingMap).length) {
      const nextPendingMap: Record<string, any> = {};
      cleanedLocalPending.forEach((p) => {
        nextPendingMap[String(p.id)] = p;
      });
      writePendingStudentsStore(nextPendingMap);
    }
  };

  bootstrapLocalCachesFromBackup();

  const isSafeEntityId = (val: string) =>
    Boolean(val) && val.length <= 128 && !val.includes('..') && !val.includes('/') && !val.includes('\\');

  let lastFullSyncFirestoreSucceeded = false;

  // Migrate all Firebase Firestore + local data into Turso
  app.all('/api/migrate-to-turso', async (req, res) => {
    const { default: migrateHandler } = await import('./api/migrate-to-turso.ts');
    return migrateHandler(req as any, res as any);
  });

  app.get('/api/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const action = String(_req.query.action || '').trim();
    try {
      const primaryBackend = getActivePrimaryBackend();
      const resolvedBackend = primaryBackend ?? (hasKvConfigured() ? 'vercel-kv' : 'firestore');
      if (action === 'storage') {
        return res.json({
          ok: true,
          backend: resolvedBackend,
          runtime: 'express-server',
          localCache: Boolean(readMainStoreCache()),
        });
      }

      if (action === 'quota') {
        return res.json({
          ok: true,
          quotaUsage: getServerFirestoreQuotaUsage(),
        });
      }

      const cfg = getFirebaseRestConfig();
      const mainCached = readMainStoreCache();
      return res.json({
        ok: true,
        status: 'ok',
        uptime: process.uptime(),
        service: 'Team John Consultorias Server',
        runtime: 'express-server',
        primaryBackend: resolvedBackend,
        tursoConfigured: hasTursoConfigured(),
        supabaseConfigured: hasSupabaseApiConfigured(),
        postgresConfigured: hasPostgresConfigured(),
        firestoreConfigured: Boolean(cfg.projectId && cfg.apiKey),
        databaseId: cfg.firestoreDatabaseId,
        kvConfigured: hasKvConfigured(),
        firestoreReachable: lastFullSyncFirestoreSucceeded,
        cacheSource: mainCached ? 'express-cache' : 'none',
        quotaExceeded: false,
        quotaUsage: getServerFirestoreQuotaUsage(),
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || 'Erro ao consultar o status do servidor.',
      });
    }
  });

  app.get('/api/health', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const cfg = getFirebaseRestConfig();
      const mainCached = readMainStoreCache();
      const primaryBackend = getActivePrimaryBackend();
      res.json({
        ok: true,
        status: 'ok',
        uptime: process.uptime(),
        service: 'Team John Consultorias Server',
        runtime: 'express-server',
        primaryBackend: primaryBackend ?? (hasKvConfigured() ? 'vercel-kv' : 'firestore'),
        supabaseConfigured: hasSupabaseApiConfigured(),
        postgresConfigured: hasPostgresConfigured(),
        firestoreConfigured: Boolean(cfg.projectId && cfg.apiKey),
        databaseId: cfg.firestoreDatabaseId,
        kvConfigured: hasKvConfigured(),
        firestoreReachable: lastFullSyncFirestoreSucceeded,
        cacheSource: mainCached ? 'express-cache' : 'none',
        quotaExceeded: false,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        status: 'error',
        error: err?.message || 'Erro ao verificar saúde do servidor.',
        timestamp: new Date().toISOString(),
      });
    }
  });

  const getUtf8Bytes = (text: string): number => Buffer.byteLength(text, 'utf8');

  const buildSlimStudentSummary = (st: Record<string, any>): Record<string, any> => ({
    id: st.id,
    name: st.name || 'Aluno',
    user: st.user || '',
    ph: st.ph || '',
    mod: st.mod || 'Powerlifting',
    ...(st.division ? { division: st.division } : {}),
    ...(Array.isArray(st.tags) && st.tags.length > 0 ? { tags: st.tags.slice(0, 10) } : {}),
    bw: typeof st.bw === 'number' ? st.bw : 80,
    rm: st.rm && typeof st.rm === 'object' ? st.rm : { Agachamento: 0, Supino: 0, Terra: 0 },
    ...(st.rmTargets ? { rmTargets: st.rmTargets } : {}),
    ...(st.pay
      ? {
          pay: {
            ...st.pay,
            hist: Array.isArray(st.pay.hist) ? st.pay.hist.slice(-6) : [],
          },
        }
      : {}),
    ...(st.seen ? { seen: st.seen } : {}),
    ...(st.ps ? { ps: st.ps } : {}),
    ...(st.lastWorkoutDate ? { lastWorkoutDate: st.lastWorkoutDate } : {}),
    ...(st.lastWorkoutTime ? { lastWorkoutTime: st.lastWorkoutTime } : {}),
    ...(typeof st.mustChangePassword === 'boolean' ? { mustChangePassword: st.mustChangePassword } : {}),
    ...(st.tempPasswordPreview ? { tempPasswordPreview: st.tempPasswordPreview } : {}),
    ...(st.tempPasswordUpdatedAt ? { tempPasswordUpdatedAt: st.tempPasswordUpdatedAt } : {}),
    ...(st.passwordUpdatedAt ? { passwordUpdatedAt: st.passwordUpdatedAt } : {}),
    ...(st.passwordNote ? { passwordNote: st.passwordNote } : {}),
    ...(st.phone ? { phone: st.phone } : {}),
    ...(st.email ? { email: st.email } : {}),
    ...(st.accessToken ? { accessToken: st.accessToken } : {}),
    ...(typeof st.blocked === 'boolean' ? { blocked: st.blocked } : {}),
    ...(st.overdueMessage ? { overdueMessage: st.overdueMessage } : {}),
    ...(st.updatedAt ? { updatedAt: st.updatedAt } : {}),
    photo:
      typeof st.photo === 'string' && st.photo.trim()
        ? !st.photo.startsWith('data:')
          ? st.photo.length <= 2000
            ? st.photo
            : null
          : st.photo.length <= 60_000
          ? st.photo
          : null
        : null,
    weeks: [],
    logs: [],
    rosterSummaryOnly: true,
  });

  const buildCompactMainForFirestore = (mainStore: Record<string, any>): Record<string, any> => {
    const rawStudents = Array.isArray(mainStore?.students) ? mainStore.students : [];
    const studentIds = Array.from(
      new Set([
        ...(Array.isArray(mainStore?.studentIds) ? mainStore.studentIds : []),
        ...rawStudents.map((s: any) => s?.id).filter(Boolean),
      ])
    ).map((id) => String(id));

    const slimStudents = rawStudents
      .filter((s: any) => s && s.id)
      .map((s: any) => buildSlimStudentSummary(s));

    const slimTemplates = Array.isArray(mainStore?.templates)
      ? mainStore.templates.map((tpl: any) =>
          tpl && tpl.id
            ? {
                id: tpl.id,
                name: tpl.name,
                modality: tpl.modality,
                phase: tpl.phase,
                weeksCount: Array.isArray(tpl.weeks) ? tpl.weeks.length : tpl.weeksCount || 0,
                tags: tpl.tags,
                updatedAt: tpl.updatedAt,
                weeks: [],
                templateSummaryOnly: true,
              }
            : tpl
        )
      : undefined;

    const payload: Record<string, any> = {
      ...mainStore,
      studentIds,
      students: slimStudents,
      ...(slimTemplates ? { templates: slimTemplates } : {}),
    };

    // Guard strictly under Firestore 1 MiB UTF-8 byte ceiling
    if (getUtf8Bytes(JSON.stringify(payload)) > 550_000) {
      payload.students = slimStudents.map((s: any) => ({
        id: s.id,
        name: s.name,
        user: s.user,
        ph: s.ph,
        mod: s.mod,
        bw: s.bw,
        rm: s.rm,
        ...(s.accessToken ? { accessToken: s.accessToken } : {}),
        ...(typeof s.blocked === 'boolean' ? { blocked: s.blocked } : {}),
        ...(typeof s.mustChangePassword === 'boolean' ? { mustChangePassword: s.mustChangePassword } : {}),
        updatedAt: s.updatedAt,
        photo: typeof s.photo === 'string' && !s.photo.startsWith('data:') ? s.photo : null,
        weeks: [],
        logs: [],
        rosterSummaryOnly: true,
      }));
    }
    if (getUtf8Bytes(JSON.stringify(payload)) > 650_000 && Array.isArray(payload.lib)) {
      payload.lib = payload.lib.map((ex: any) => {
        if (ex && typeof ex.im === 'string' && ex.im.startsWith('data:image/')) {
          const { im: _droppedIm, ...rest } = ex;
          return rest;
        }
        return ex;
      });
    }
    if (getUtf8Bytes(JSON.stringify(payload)) > 780_000) {
      payload.students = slimStudents.map((s: any) => ({
        id: s.id,
        name: s.name,
        user: s.user,
        ph: s.ph,
        mod: s.mod,
        rm: { Agachamento: 0, Supino: 0, Terra: 0 },
        updatedAt: s.updatedAt,
        photo: typeof s.photo === 'string' && !s.photo.startsWith('data:') ? s.photo : null,
        weeks: [],
        logs: [],
        rosterSummaryOnly: true,
      }));
    }
    return payload;
  };

  const getExerciseDocId = (name: string): string => {
    const clean = String(name || '').trim();
    let hash = 2166136261;
    for (let i = 0; i < clean.length; i++) {
      hash ^= clean.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const slug = clean
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    return `ex_${slug || 'item'}_${(hash >>> 0).toString(36)}`;
  };

  const sanitizeExerciseDoc = (ex: Record<string, any>): Record<string, any> | null => {
    const n = String(ex?.n || '').trim().slice(0, 100);
    const g = String(ex?.g || 'Pernas').trim().slice(0, 50);
    if (!n || !g) return null;
    const id = String(ex?.id || '').trim() || getExerciseDocId(n);
    const out: Record<string, any> = { ...ex, id, n, g };
    for (const key of Object.keys(out)) {
      if (out[key] === undefined) delete out[key];
    }
    return out;
  };

  const sanitizeTemplateDoc = (tpl: Record<string, any>): Record<string, any> | null => {
    const id = String(tpl?.id || '').trim().slice(0, 128);
    const name = String(tpl?.name || '').trim().slice(0, 120);
    if (!id || !name) return null;
    const clean = JSON.parse(JSON.stringify(tpl)) as Record<string, any>;
    delete clean.templateSummaryOnly;
    const weeks = Array.isArray(clean.weeks) ? clean.weeks.slice(0, 52) : [];
    return {
      ...clean,
      id,
      name,
      weeksCount: typeof clean.weeksCount === 'number' ? clean.weeksCount : weeks.length,
      weeks,
      updatedAt: String(clean.updatedAt || new Date().toISOString()).slice(0, 64),
    };
  };

  const sanitizeStudentDoc = (
    st: Record<string, any>,
    studentIdOverride?: string
  ): Record<string, any> | null => {
    if (!st || typeof st !== 'object' || st.rosterSummaryOnly) return null;
    const id = String(studentIdOverride || st.id || '').trim().slice(0, 128);
    if (!id) return null;
    const clean = JSON.parse(JSON.stringify(st)) as Record<string, any>;
    delete clean.rosterSummaryOnly;
    const cleanRm: Record<string, number> = {};
    if (clean.rm && typeof clean.rm === 'object') {
      for (const [k, v] of Object.entries(clean.rm)) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0) {
          cleanRm[String(k).slice(0, 60)] = num;
        }
      }
    }
    if (Object.keys(cleanRm).length === 0) {
      cleanRm.Agachamento = 100;
      cleanRm.Supino = 70;
      cleanRm.Terra = 120;
    }
    const name = String(clean.name || '').trim().slice(0, 100) || 'Aluno';
    const user =
      normalizeUserKey(clean.user).slice(0, 50) ||
      normalizeNameKey(name).split(' ')[0].slice(0, 50) ||
      id.slice(0, 50);
    const mod = String(clean.mod || 'Powerlifting').trim().slice(0, 50) || 'Powerlifting';
    const out: Record<string, any> = {
      ...clean,
      id,
      name,
      user,
      mod,
      rm: cleanRm,
      updatedAt: clean.updatedAt || new Date().toISOString(),
    };
    if (out.ph !== undefined && out.ph !== null) out.ph = String(out.ph).slice(0, 128);
    if (out.division !== undefined && out.division !== null) out.division = String(out.division).slice(0, 30);
    if (out.email !== undefined && out.email !== null) out.email = String(out.email).slice(0, 160);
    if (out.phone !== undefined && out.phone !== null) out.phone = String(out.phone).slice(0, 40);
    if (typeof out.photo === 'string') {
      if (out.photo.length > 480_000) out.photo = null;
    } else if (out.photo !== null && out.photo !== undefined) {
      out.photo = null;
    }
    if (Array.isArray(out.tags)) out.tags = out.tags.slice(0, 50).map((t: any) => String(t ?? '').slice(0, 60));
    if (Array.isArray(out.weeks)) out.weeks = out.weeks.slice(-200);
    if (Array.isArray(out.logs)) out.logs = out.logs.slice(-5000);

    try {
      const SAFE_UTF8_TARGET = 840_000;
      const measureBytes = () => getUtf8Bytes(JSON.stringify(out));
      if (measureBytes() > SAFE_UTF8_TARGET) {
        if (out.dietPlan && typeof out.dietPlan === 'object') {
          if (Array.isArray(out.dietPlan.versions)) out.dietPlan.versions = out.dietPlan.versions.slice(0, 2);
          if (Array.isArray(out.dietPlan.auditLog)) out.dietPlan.auditLog = out.dietPlan.auditLog.slice(0, 5);
        }
        if (Array.isArray(out.workoutDeliveryNotifications)) {
          out.workoutDeliveryNotifications = out.workoutDeliveryNotifications.slice(0, 5);
        }
        if (Array.isArray(out.weeks)) {
          out.weeks = out.weeks.map((w: any) =>
            w && Array.isArray(w.activityLog) && w.activityLog.length > 5
              ? { ...w, activityLog: w.activityLog.slice(0, 5) }
              : w
          );
        }
        if (Array.isArray(out.habitLogs) && out.habitLogs.length > 60) out.habitLogs = out.habitLogs.slice(-60);
        if (Array.isArray(out.mealLogs) && out.mealLogs.length > 60) out.mealLogs = out.mealLogs.slice(-60);
        if (Array.isArray(out.bwLogs) && out.bwLogs.length > 120) out.bwLogs = out.bwLogs.slice(-120);
        if (out.pay && Array.isArray(out.pay.hist) && out.pay.hist.length > 24) out.pay.hist = out.pay.hist.slice(-24);
        if (Array.isArray(out.athleteNotes) && out.athleteNotes.length > 15) out.athleteNotes = out.athleteNotes.slice(0, 15);
        if (Array.isArray(out.loadChangeLogs) && out.loadChangeLogs.length > 25) out.loadChangeLogs = out.loadChangeLogs.slice(0, 25);
      }
      for (const maxLogs of [500, 250, 100, 50]) {
        if (measureBytes() <= SAFE_UTF8_TARGET) break;
        if (Array.isArray(out.logs) && out.logs.length > maxLogs) {
          out.logs = out.logs.slice(-maxLogs);
        }
      }
      if (measureBytes() > SAFE_UTF8_TARGET && out.dietPlan && typeof out.dietPlan === 'object') {
        out.dietPlan = { ...out.dietPlan, versions: [], auditLog: [] };
      }
      if (measureBytes() > SAFE_UTF8_TARGET && Array.isArray(out.weeks)) {
        out.weeks = out.weeks.map((w: any) =>
          w && Array.isArray(w.activityLog) && w.activityLog.length > 0 ? { ...w, activityLog: [] } : w
        );
      }
      for (const maxWeeks of [24, 12, 6]) {
        if (measureBytes() <= SAFE_UTF8_TARGET) break;
        if (Array.isArray(out.weeks) && out.weeks.length > maxWeeks) {
          out.weeks = out.weeks.slice(-maxWeeks);
        }
      }
      if (
        typeof out.photo === 'string' &&
        out.photo.startsWith('data:image/') &&
        out.photo.length > 80_000 &&
        measureBytes() > 940_000
      ) {
        out.photo = null;
      }
    } catch {}
    return out;
  };

  const mergeLibArrays = (
    lists: Array<any[] | undefined | null>,
    removedNames?: string[] | null
  ): any[] => {
    const removedSet = new Set(
      Array.isArray(removedNames) ? removedNames.map((n) => String(n || '').trim()).filter(Boolean) : []
    );
    const map = new Map<string, any>();
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const name = String(item?.n || '').trim();
        if (!name || removedSet.has(name)) continue;
        const prev = map.get(name);
        if (!prev) {
          map.set(name, item);
        } else {
          const merged = { ...prev, ...item };
          if (!item.im && prev.im) merged.im = prev.im;
          map.set(name, merged);
        }
      }
    }
    return Array.from(map.values());
  };

  const mergeTemplateArrays = (
    lists: Array<any[] | undefined | null>,
    removedIds?: string[] | null
  ): any[] => {
    const removedSet = new Set(
      Array.isArray(removedIds) ? removedIds.map((id) => String(id || '').trim()).filter(Boolean) : []
    );
    const map = new Map<string, any>();
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const id = String(item?.id || '').trim();
        const name = String(item?.name || '').trim();
        if (!id || !name || removedSet.has(id)) continue;
        const prev = map.get(id);
        const incomingIsSummary = Boolean(item.templateSummaryOnly);
        const prevIsFull = Boolean(prev && !prev.templateSummaryOnly && Array.isArray(prev.weeks) && prev.weeks.length > 0);
        if (prevIsFull && incomingIsSummary) continue;
        if (!prev || (!prevIsFull && !incomingIsSummary) || String(item.updatedAt || '') >= String(prev.updatedAt || '')) {
          map.set(id, item);
        }
      }
    }
    return Array.from(map.values());
  };

  let lastFullSyncFirestoreReadAt = 0;
  const WARM_CACHE_REMOTE_SOFT_TIMEOUT_MS = 900;
  const REMOTE_OFFLINE_BACKOFF_MS = 60_000;
  let inFlightFullSyncRemote: Promise<
    [
      Awaited<ReturnType<typeof listCollectionWithCache<Record<string, any>>>>,
      Awaited<ReturnType<typeof listCollectionWithCache<Record<string, any>>>>,
      Awaited<ReturnType<typeof listCollectionWithCache<Record<string, any>>>>,
      Awaited<ReturnType<typeof listCollectionWithCache<Record<string, any>>>>,
    ]
  > | null = null;

  app.get('/api/sync', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const studentId = String(req.query.studentId || '').trim();
      if (studentId && !isSafeEntityId(studentId)) {
        return res.status(400).json({ error: 'studentId inválido.' });
      }
      const fresh = String(req.query.fresh || '') === '1';

      if (!readMainStoreCache()) {
        bootstrapLocalCachesFromBackup();
      }

      const deletedSet = readDeletedStudentIds();
      const localStore = readStudentsStore();
      const diskMainStore = readMainStoreCache();
      const remoteMainRes =
        fresh || !diskMainStore
          ? await readDocWithCache<Record<string, any>>('team_config', 'main_store', {
              bypassMemory: fresh,
            })
          : { ok: true, data: null, source: 'express-cache' as const, quotaExceeded: false };

      const remoteMainData = remoteMainRes.data || null;
      const mainRes = diskMainStore
        ? { ok: true, data: diskMainStore, source: 'express-cache' as const, quotaExceeded: Boolean(remoteMainRes.quotaExceeded) }
        : remoteMainRes;

      // Merge studentIds from both Express disk cache and Firestore main_store
      const combinedStudentIds = Array.from(
        new Set([
          ...(Array.isArray(diskMainStore?.studentIds) ? diskMainStore!.studentIds : []),
          ...(Array.isArray(diskMainStore?.students) ? diskMainStore!.students.map((s: any) => s?.id).filter(Boolean) : []),
          ...(Array.isArray(remoteMainData?.studentIds) ? remoteMainData!.studentIds : []),
          ...(Array.isArray(remoteMainData?.students) ? remoteMainData!.students.map((s: any) => s?.id).filter(Boolean) : []),
        ])
      ).map((id) => String(id));

      const resolvedMainRaw = diskMainStore
        ? {
            ...diskMainStore,
            ...(remoteMainData && !diskMainStore?.pubm ? { pubm: remoteMainData.pubm } : {}),
            pending: Array.isArray(diskMainStore.pending) && diskMainStore.pending.length > 0
              ? diskMainStore.pending
              : Array.isArray(remoteMainData?.pending)
              ? remoteMainData.pending
              : [],
            studentIds: combinedStudentIds,
          }
        : remoteMainData;

      if (studentId) {
        if (deletedSet.has(studentId)) {
          return res.json({
            ok: true,
            mainStore: resolvedMainRaw,
            students: [],
            deletedStudentIds: Array.from(deletedSet),
            scopedStudentId: studentId,
            source: 'express-cache',
            quotaExceeded: false,
            syncedAt: new Date().toISOString(),
          });
        }
        const localRecord = localStore[studentId]?.student || null;
        const mainStudentRecord =
          Array.isArray(resolvedMainRaw?.students)
            ? resolvedMainRaw!.students.find((s: any) => s?.id === studentId && !s?.rosterSummaryOnly) || null
            : null;
        const basePicked =
          localRecord && mainStudentRecord
            ? String(localRecord.updatedAt || '') >= String(mainStudentRecord.updatedAt || '')
              ? localRecord
              : mainStudentRecord
            : localRecord || mainStudentRecord;
        const stRes =
          !fresh && basePicked
            ? { ok: true, data: null, source: 'express-cache' as const, quotaExceeded: false }
            : await readDocWithCache<Record<string, any>>('students', studentId, {
                bypassMemory: fresh,
              });
        const picked =
          stRes.data && !stRes.data.rosterSummaryOnly && basePicked
            ? String(stRes.data.updatedAt || '') >= String(basePicked.updatedAt || '')
              ? stRes.data
              : basePicked
            : basePicked || stRes.data;
        const scopedRemovedLib = Array.from(
          new Set([
            ...(Array.isArray(diskMainStore?.removedLibNames) ? diskMainStore!.removedLibNames : []),
            ...(Array.isArray(remoteMainData?.removedLibNames) ? remoteMainData!.removedLibNames : []),
          ])
        );
        const scopedExerciseLib = mergeLibArrays(
          [remoteMainData?.lib, diskMainStore?.lib],
          scopedRemovedLib
        );
        return res.json({
          ok: Boolean(mainRes.ok || stRes.ok || picked || resolvedMainRaw),
          mainStore: resolvedMainRaw,
          students: picked ? [picked] : [],
          exerciseLibrary: scopedExerciseLib,
          deletedStudentIds: Array.from(deletedSet),
          scopedStudentId: studentId,
          source: picked ? 'express-cache' : mainRes.source,
          quotaExceeded: Boolean(mainRes.quotaExceeded || stRes.quotaExceeded),
          quotaUsage: getServerFirestoreQuotaUsage(),
          syncedAt: new Date().toISOString(),
        });
      }

      const FULL_SYNC_FIRESTORE_TTL_MS = 1_800_000;
      const hasWarmLocalCache = Boolean(diskMainStore && Object.keys(localStore).length > 0);
      const shouldQueryFirestoreCollections =
        fresh ||
        !hasWarmLocalCache ||
        Date.now() - lastFullSyncFirestoreReadAt > FULL_SYNC_FIRESTORE_TTL_MS;

      const prevFullSyncReadAt = lastFullSyncFirestoreReadAt;
      if (shouldQueryFirestoreCollections) {
        // Set BEFORE launching concurrent reads to prevent multi-tab/multi-device stampedes
        lastFullSyncFirestoreReadAt = Date.now();
      }

      const emptyCacheColRes = {
        ok: true,
        data: [] as Record<string, any>[],
        source: 'memory-cache' as const,
        quotaExceeded: false,
      };

      const startFullSyncFetch = () => {
        if (!inFlightFullSyncRemote || fresh) {
          const fetchPromise = Promise.all([
            listCollectionWithCache<Record<string, any>>('students', {
              bypassMemory: fresh,
            }),
            listCollectionWithCache<Record<string, any>>('pending_students', {
              bypassMemory: fresh,
            }),
            listCollectionWithCache<Record<string, any>>('exercise_library', {
              bypassMemory: fresh,
            }),
            listCollectionWithCache<Record<string, any>>('workout_templates', {
              bypassMemory: fresh,
            }),
          ]);
          inFlightFullSyncRemote = fetchPromise;
          fetchPromise
            .then(([stR, pR, libR, tplR]) => {
              const anyQuota = Boolean(
                stR.quotaExceeded || pR.quotaExceeded || libR.quotaExceeded || tplR.quotaExceeded
              );
              const anyFirestoreOk =
                (stR.ok && stR.source === 'firestore') ||
                (pR.ok && pR.source === 'firestore') ||
                (libR.ok && libR.source === 'firestore') ||
                (tplR.ok && tplR.source === 'firestore');
              if (anyFirestoreOk) {
                lastFullSyncFirestoreSucceeded = true;
              }
              if (anyQuota) {
                lastFullSyncFirestoreReadAt = prevFullSyncReadAt;
              } else if (!stR.ok && !pR.ok && !libR.ok && !tplR.ok) {
                // Network/offline error: back off 60s before retrying automatically
                lastFullSyncFirestoreReadAt =
                  Date.now() - Math.max(0, FULL_SYNC_FIRESTORE_TTL_MS - REMOTE_OFFLINE_BACKOFF_MS);
              }
              // Hydrate newer remote student docs into Express local cache in background
              if (Array.isArray(stR.data) && stR.data.length > 0) {
                const delIds = readDeletedStudentIds();
                const currentLocal = readStudentsStore();
                let changed = false;
                for (const remoteSt of stR.data) {
                  if (!remoteSt?.id || remoteSt.rosterSummaryOnly) continue;
                  const sid = String(remoteSt.id).trim();
                  if (!sid || delIds.has(sid)) continue;
                  const prevSt = currentLocal[sid]?.student;
                  if (
                    !prevSt ||
                    String(remoteSt.updatedAt || '') > String(prevSt.updatedAt || '') ||
                    scoreStudentRichnessServer(remoteSt) > scoreStudentRichnessServer(prevSt)
                  ) {
                    currentLocal[sid] = {
                      student: remoteSt,
                      updatedAt: remoteSt.updatedAt || new Date().toISOString(),
                    };
                    changed = true;
                  }
                }
                if (changed) {
                  writeStudentsStore(currentLocal);
                }
              }
            })
            .catch(() => {
              lastFullSyncFirestoreReadAt =
                Date.now() - Math.max(0, FULL_SYNC_FIRESTORE_TTL_MS - REMOTE_OFFLINE_BACKOFF_MS);
            })
            .finally(() => {
              if (inFlightFullSyncRemote === fetchPromise) {
                inFlightFullSyncRemote = null;
              }
            });
        }
        return inFlightFullSyncRemote;
      };

      let usedRemoteCollections = false;
      let [studentsRes, pendingRes, exerciseLibRes, templatesRes]: [any, any, any, any] = [
        emptyCacheColRes,
        emptyCacheColRes,
        emptyCacheColRes,
        emptyCacheColRes,
      ];

      if (shouldQueryFirestoreCollections) {
        const remotePromise = startFullSyncFetch();
        if (!fresh && hasWarmLocalCache) {
          // Never stall app boot for 8-16s when Express disk cache is warm; wait briefly for fast cloud updates
          const raced = await raceWithSoftTimeout(remotePromise, WARM_CACHE_REMOTE_SOFT_TIMEOUT_MS);
          if (!raced.timedOut && raced.value) {
            [studentsRes, pendingRes, exerciseLibRes, templatesRes] = raced.value;
            usedRemoteCollections = true;
          }
        } else {
          [studentsRes, pendingRes, exerciseLibRes, templatesRes] = await remotePromise;
          usedRemoteCollections = true;
        }
      }

      const latestBackup = readLatestAutoBackup();
      const candidateStudents: any[] = [
        ...(Array.isArray(latestBackup?.students) ? latestBackup.students : []),
        ...(Array.isArray(remoteMainData?.students) ? remoteMainData.students : []),
        ...(Array.isArray(resolvedMainRaw?.students) ? resolvedMainRaw.students : []),
        ...(studentsRes.data || []),
        ...Object.values(localStore).map((rec) => rec?.student).filter(Boolean),
      ];

      let { students: consolidatedStudents, droppedIds: syncDroppedIds } = dedupeStudentsServer(
        candidateStudents,
        deletedSet
      );
      const mergedMap = new Map<string, any>(
        consolidatedStudents.map((s) => [String(s.id), s])
      );

      // Hydrate any missing or rosterSummaryOnly student IDs directly via single-doc Firestore GET /students/{id}
      const idsToHydrate = Array.from(
        new Set([...combinedStudentIds, ...Array.from(mergedMap.keys())])
      ).filter((id) => {
        if (!id || deletedSet.has(id) || syncDroppedIds.includes(id)) return false;
        const cur = mergedMap.get(id);
        return !cur || Boolean(cur.rosterSummaryOnly);
      });

      if (usedRemoteCollections && idsToHydrate.length > 0 && !remoteMainRes.quotaExceeded) {
        const fetchedDocs = await runWithConcurrency(idsToHydrate, 8, async (id) => ({
          id,
          res: await readDocWithCache<Record<string, any>>('students', id, { bypassMemory: fresh }),
        }));
        const hydratedDocs: any[] = [];
        for (const item of fetchedDocs) {
          if (item.res.ok && item.res.data && !item.res.data.rosterSummaryOnly) {
            hydratedDocs.push(item.res.data);
          }
        }
        if (hydratedDocs.length > 0) {
          const remerged = dedupeStudentsServer(
            [...Array.from(mergedMap.values()), ...hydratedDocs],
            deletedSet
          );
          consolidatedStudents = remerged.students;
          syncDroppedIds = Array.from(new Set([...syncDroppedIds, ...remerged.droppedIds]));
          mergedMap.clear();
          consolidatedStudents.forEach((s) => mergedMap.set(String(s.id), s));
        }
      }

      if (syncDroppedIds.length > 0) {
        syncDroppedIds.forEach((did) => deletedSet.add(did));
        writeDeletedStudentIds(deletedSet);
      }

      const finalStudentsList = consolidatedStudents;
      const finalStudentIds = finalStudentsList.map((s) => String(s.id));

      const combinedRemovedLib = Array.from(
        new Set([
          ...(Array.isArray(diskMainStore?.removedLibNames) ? diskMainStore!.removedLibNames : []),
          ...(Array.isArray(remoteMainData?.removedLibNames) ? remoteMainData!.removedLibNames : []),
        ])
      );
      const finalExerciseLib = mergeLibArrays(
        [latestBackup?.lib, remoteMainData?.lib, diskMainStore?.lib, exerciseLibRes.data],
        combinedRemovedLib
      );

      const combinedRemovedTemplates = Array.from(
        new Set([
          ...(Array.isArray(diskMainStore?.removedTemplateIds) ? diskMainStore!.removedTemplateIds : []),
          ...(Array.isArray(remoteMainData?.removedTemplateIds) ? remoteMainData!.removedTemplateIds : []),
        ])
      );
      const finalTemplates = mergeTemplateArrays(
        [latestBackup?.templates, remoteMainData?.templates, diskMainStore?.templates, templatesRes.data],
        combinedRemovedTemplates
      );

      const localPendingMap = readPendingStudentsStore();
      const pendingCandidates: any[] = [
        ...(Array.isArray(remoteMainData?.pending) ? remoteMainData.pending : []),
        ...(Array.isArray(diskMainStore?.pending) ? diskMainStore.pending : []),
        ...(pendingRes.data || []),
        ...Object.values(localPendingMap),
      ];
      const { pending: finalPendingList } = dedupePendingServer(
        pendingCandidates,
        finalStudentsList,
        deletedSet
      );

      const mergedMainStore = resolvedMainRaw
        ? {
            ...resolvedMainRaw,
            studentIds: finalStudentIds,
            students: finalStudentsList,
            pending: finalPendingList,
            lib: finalExerciseLib,
            removedLibNames: combinedRemovedLib,
            ...(finalTemplates.length > 0 ? { templates: finalTemplates } : {}),
            removedTemplateIds: combinedRemovedTemplates,
          }
        : null;

      return res.json({
        ok: Boolean(
          mergedMainStore ||
            studentsRes.ok ||
            pendingRes.ok ||
            exerciseLibRes.ok ||
            templatesRes.ok ||
            mergedMap.size > 0 ||
            finalPendingList.length > 0 ||
            finalExerciseLib.length > 0 ||
            finalTemplates.length > 0
        ),
        mainStore: mergedMainStore,
        students: finalStudentsList,
        pendingStudents: finalPendingList,
        exerciseLibrary: finalExerciseLib,
        workoutTemplates: finalTemplates,
        deletedStudentIds: Array.from(deletedSet),
        source:
          mergedMap.size > 0 || mergedMainStore
            ? 'express-cache'
            : studentsRes.source !== 'none'
            ? studentsRes.source
            : mainRes.source,
        quotaExceeded: Boolean(
          mainRes.quotaExceeded || studentsRes.quotaExceeded || pendingRes.quotaExceeded || exerciseLibRes.quotaExceeded || templatesRes.quotaExceeded
        ),
        quotaUsage: getServerFirestoreQuotaUsage(),
        syncedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao sincronizar dados.' });
    }
  });

  app.get('/api/firebase-quota', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      ok: true,
      quotaUsage: getServerFirestoreQuotaUsage(),
    });
  });

  let lastPendingFirestoreReadAt = 0;
  const PENDING_FIRESTORE_TTL_MS = 900_000;

  app.get('/api/pending-students', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const fresh = String(req.query.fresh || '') === '1';
      const deletedSet = readDeletedStudentIds();
      const diskMainStore = readMainStoreCache();
      const localStudents = readStudentsStore();
      const shouldQueryPendingRemote =
        fresh || !diskMainStore || Date.now() - lastPendingFirestoreReadAt > PENDING_FIRESTORE_TTL_MS;
      if (shouldQueryPendingRemote) {
        lastPendingFirestoreReadAt = Date.now();
      }
      const emptyPendingRes: {
        ok: boolean;
        data: Record<string, any>[] | null;
        quotaExceeded?: boolean;
      } = { ok: true, data: [], quotaExceeded: false };
      let pendingRes = emptyPendingRes;
      let mainRes: { ok: boolean; data: Record<string, any> | null; quotaExceeded?: boolean } = diskMainStore
        ? { ok: true, data: diskMainStore, quotaExceeded: false }
        : await readDocWithCache<Record<string, any>>('team_config', 'main_store', { bypassMemory: fresh });

      if (shouldQueryPendingRemote) {
        const remotePendingPromise = listCollectionWithCache<Record<string, any>>('pending_students', {
          bypassMemory: fresh,
        });
        remotePendingPromise
          .then((resData) => {
            if (!resData.ok && !resData.quotaExceeded) {
              lastPendingFirestoreReadAt =
                Date.now() - Math.max(0, PENDING_FIRESTORE_TTL_MS - REMOTE_OFFLINE_BACKOFF_MS);
            }
          })
          .catch(() => {
            lastPendingFirestoreReadAt =
              Date.now() - Math.max(0, PENDING_FIRESTORE_TTL_MS - REMOTE_OFFLINE_BACKOFF_MS);
          });
        if (!fresh && diskMainStore) {
          const raced = await raceWithSoftTimeout(remotePendingPromise, WARM_CACHE_REMOTE_SOFT_TIMEOUT_MS);
          if (!raced.timedOut && raced.value) {
            pendingRes = raced.value;
          }
        } else {
          pendingRes = await remotePendingPromise;
        }
      }
      const resolvedMain = mainRes.data || diskMainStore || null;
      const localPendingMap = readPendingStudentsStore();

      const activeStudentsList: any[] = [
        ...(Array.isArray(resolvedMain?.students) ? resolvedMain.students : []),
        ...Object.values(localStudents).map((rec: any) => rec?.student).filter(Boolean),
      ];
      const pendingCandidates: any[] = [
        ...(Array.isArray(resolvedMain?.pending) ? resolvedMain.pending : []),
        ...(pendingRes.data || []),
        ...Object.values(localPendingMap),
      ];
      const { pending: dedupedPending } = dedupePendingServer(
        pendingCandidates,
        activeStudentsList,
        deletedSet
      );

      res.json({
        ok: Boolean(pendingRes.ok || mainRes.ok || dedupedPending.length > 0 || resolvedMain),
        pendingStudents: dedupedPending,
        allowSelfRegistration: resolvedMain?.allowSelfRegistration !== false,
        quotaExceeded: Boolean(pendingRes.quotaExceeded || mainRes.quotaExceeded),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao listar cadastros pendentes.' });
    }
  });

  app.post('/api/pending-students', async (req, res) => {
    try {
      const pending = req.body?.pending || (req.body?.id && req.body?.user ? req.body : null);
      if (
        !pending ||
        typeof pending !== 'object' ||
        !isSafeEntityId(String(pending.id || '').trim()) ||
        !pending.user ||
        !pending.ph
      ) {
        return res.status(400).json({ error: 'Dados de cadastro inválidos.' });
      }
      const skipFirestore = Boolean(req.body?.skipFirestore);
      const outcome = await serializePendingRegistration(async () => {
        const diskMainStore = readMainStoreCache();
        const localStudents = readStudentsStore();
        const localPendingMap = readPendingStudentsStore();
        const deletedSet = readDeletedStudentIds();

        const [mainRes, studentsRes, pendingRes] = skipFirestore
          ? [
              { data: diskMainStore },
              { data: [] as Record<string, any>[] },
              { data: [] as Record<string, any>[] },
            ]
          : await Promise.all([
              readDocWithCache<Record<string, any>>('team_config', 'main_store', { bypassMemory: false }),
              listCollectionWithCache<Record<string, any>>('students', { bypassMemory: false }),
              listCollectionWithCache<Record<string, any>>('pending_students', { bypassMemory: false }),
            ]);

        const resolvedMain = mainRes.data || diskMainStore;
        if (resolvedMain?.allowSelfRegistration === false) {
          return {
            status: 403,
            body: {
              ok: false,
              blocked: true,
              error: 'O treinador desativou novos cadastros no momento. Entre em contato diretamente com ele.',
            },
          };
        }

        const pendingId = String(pending.id).trim().slice(0, 128);
        const usernameLower = normalizeUserKey(pending.user).slice(0, 50);
        const cleanName = String(pending.name || '').trim().slice(0, 100);
        const nameKey = normalizeNameKey(cleanName);

        if (!usernameLower) {
          return {
            status: 400,
            body: { ok: false, error: 'Nome de usuário inválido.' },
          };
        }

        if (usernameLower === 'treinador') {
          return {
            status: 409,
            body: {
              ok: false,
              duplicate: true,
              error: 'Este nome de usuário é reservado ao treinador.',
            },
          };
        }

        const allKnownStudents: any[] = [
          ...Object.values(localStudents).map((rec) => rec?.student).filter(Boolean),
          ...(studentsRes.data || []),
          ...(Array.isArray(resolvedMain?.students) ? resolvedMain.students : []),
        ].filter((s) => s?.id && !deletedSet.has(String(s.id)));

        const studentMatchByUser = allKnownStudents.find(
          (s) => normalizeUserKey(s?.user) === usernameLower
        );
        if (studentMatchByUser) {
          return {
            status: 409,
            body: {
              ok: false,
              duplicate: true,
              error: `O usuário @${usernameLower} já está cadastrado. Acesse pela aba "Aluno" sem duplicar o cadastro.`,
            },
          };
        }

        const studentMatchByName = nameKey
          ? allKnownStudents.find((s) => normalizeNameKey(s?.name) === nameKey)
          : null;
        if (studentMatchByName) {
          const existingUser = normalizeUserKey(studentMatchByName.user);
          return {
            status: 409,
            body: {
              ok: false,
              duplicate: true,
              error: existingUser
                ? `O aluno "${studentMatchByName.name}" já está cadastrado (usuário: @${existingUser}). Entre pela aba "Aluno" sem duplicar.`
                : `O aluno "${studentMatchByName.name}" já está cadastrado.`,
            },
          };
        }

        const existingSamePending =
          localPendingMap[pendingId] ||
          (pendingRes.data || []).find((p) => p?.id === pendingId) ||
          (Array.isArray(resolvedMain?.pending)
            ? resolvedMain.pending.find((p: any) => p?.id === pendingId)
            : null);
        if (existingSamePending) {
          return {
            status: 200,
            body: {
              ok: true,
              pending: existingSamePending,
              firestoreSynced: false,
              kvSynced: true,
              idempotent: true,
            },
          };
        }

        const allKnownPending: any[] = [
          ...Object.values(localPendingMap),
          ...(pendingRes.data || []),
          ...(Array.isArray(resolvedMain?.pending) ? resolvedMain.pending : []),
        ].filter((p) => p?.id && !deletedSet.has(String(p.id)));

        const pendingMatch = allKnownPending.find(
          (p) =>
            p?.id !== pendingId &&
            (normalizeUserKey(p?.user) === usernameLower ||
              Boolean(nameKey && normalizeNameKey(p?.name) === nameKey))
        );
        if (pendingMatch) {
          return {
            status: 409,
            body: {
              ok: false,
              duplicate: true,
              error: `Já existe uma solicitação de cadastro pendente para "${pendingMatch.name || pendingMatch.user}" (@${normalizeUserKey(pendingMatch.user)}). Aguarde a aprovação do treinador.`,
            },
          };
        }

        const cleanRm: Record<string, number> = {};
        if (pending.rm && typeof pending.rm === 'object') {
          Object.entries(pending.rm).forEach(([k, v]) => {
            const num = Number(v);
            if (Number.isFinite(num) && num >= 0) {
              cleanRm[String(k).slice(0, 40)] = num;
            }
          });
        }

        const payload: Record<string, any> = {
          id: pendingId,
          name: cleanName || usernameLower,
          user: usernameLower,
          ph: String(pending.ph || '').slice(0, 128),
          mod: String(pending.mod || 'Powerlifting').slice(0, 50),
          rm: cleanRm,
          photo: typeof pending.photo === 'string' && pending.photo.length <= 340000 ? pending.photo : null,
          createdAt: String(pending.createdAt || new Date().toISOString()).slice(0, 64),
        };
        if (pending.division) {
          payload.division = String(pending.division).slice(0, 30);
        }
        if (Array.isArray(pending.tags) && pending.tags.length > 0) {
          payload.tags = pending.tags.slice(0, 30).map((t: any) => String(t).slice(0, 32));
        }

        localPendingMap[payload.id] = payload;
        writePendingStudentsStore(localPendingMap);
        const writeRes = await writeDocWithCache('pending_students', payload.id, payload, { skipFirestore });
        return {
          status: 200,
          body: {
            ok: true,
            pending: payload,
            firestoreSynced: writeRes.firestoreSynced,
            kvSynced: true,
            quotaExceeded: Boolean(writeRes.quotaExceeded),
            error: writeRes.error,
          },
        };
      });

      res.status(outcome.status).json(outcome.body);
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao salvar cadastro pendente.' });
    }
  });

  app.delete('/api/pending-students', async (req, res) => {
    try {
      const id = String(req.query.id || '').trim();
      if (!isSafeEntityId(id)) {
        return res.status(400).json({ error: 'id inválido ou obrigatório.' });
      }
      const localPendingMap = readPendingStudentsStore();
      if (localPendingMap[id]) {
        delete localPendingMap[id];
        writePendingStudentsStore(localPendingMap);
      }
      const skipFirestore = String(req.query.skipFirestore || '') === '1';
      const delRes = await deleteDocWithCache('pending_students', id, { skipFirestore });
      res.json({
        ok: true,
        id,
        firestoreSynced: delRes.firestoreSynced,
        kvSynced: true,
        quotaExceeded: Boolean(delRes.quotaExceeded),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao excluir cadastro pendente.' });
    }
  });

  app.post('/api/sync', async (req, res) => {
    try {
      const students: Record<string, any>[] = Array.isArray(req.body?.students) ? req.body.students : [];
      const mainStore: Record<string, any> | null =
        req.body?.mainStore && typeof req.body.mainStore === 'object' ? req.body.mainStore : null;
      const incomingDeletedIds: string[] = Array.isArray(req.body?.deletedStudentIds)
        ? req.body.deletedStudentIds.map((id: any) => String(id || '').trim()).filter((id: string) => isSafeEntityId(id))
        : [];

      const rawExercises: Record<string, any>[] = Array.isArray(req.body?.exerciseLibrary)
        ? req.body.exerciseLibrary
        : [];
      const validExercises = rawExercises
        .map((ex) => sanitizeExerciseDoc(ex))
        .filter((ex): ex is Record<string, any> => Boolean(ex && isSafeEntityId(String(ex.id))));
      const deletedExerciseIds: string[] = Array.isArray(req.body?.deletedExerciseIds)
        ? req.body.deletedExerciseIds
            .map((id: any) => String(id || '').trim())
            .filter((id: string) => isSafeEntityId(id))
        : [];

      const rawTemplates: Record<string, any>[] = Array.isArray(req.body?.workoutTemplates)
        ? req.body.workoutTemplates
        : [];
      const validTemplates = rawTemplates
        .map((tpl) => sanitizeTemplateDoc(tpl))
        .filter((tpl): tpl is Record<string, any> => Boolean(tpl && isSafeEntityId(String(tpl.id))));
      const deletedTemplateIds: string[] = Array.isArray(req.body?.deletedTemplateIds)
        ? req.body.deletedTemplateIds
            .map((id: any) => String(id || '').trim())
            .filter((id: string) => isSafeEntityId(id))
        : [];

      const deletedSet = readDeletedStudentIds();
      let deletedChanged = false;
      const localStore = readStudentsStore();
      let localStoreChanged = false;
      const pendingMap = readPendingStudentsStore();
      let pendingMapChanged = false;
      const syncedStudentIds: string[] = [];
      const syncedExerciseIds: string[] = [];
      const syncedTemplateIds: string[] = [];
      let firestoreSynced = false;
      let kvSynced = false;
      let quotaExceeded = false;

      for (const delId of incomingDeletedIds) {
        if (!deletedSet.has(delId)) {
          deletedSet.add(delId);
          deletedChanged = true;
        }
        if (localStore[delId]) {
          delete localStore[delId];
          localStoreChanged = true;
        }
        if (pendingMap[delId]) {
          delete pendingMap[delId];
          pendingMapChanged = true;
        }
      }
      if (pendingMapChanged) {
        writePendingStudentsStore(pendingMap);
      }

      const skipFirestore = Boolean(req.body?.skipFirestore);
      const studentContentSig = (obj: Record<string, any> | null | undefined): string => {
        if (!obj || typeof obj !== 'object') return '';
        try {
          return JSON.stringify(obj, (key, value) => (key === 'updatedAt' ? undefined : value));
        } catch {
          return '';
        }
      };
      const validStudentEntries: { sid: string; st: Record<string, any> }[] = [];
      for (const rawSt of students) {
        const cleanSt = sanitizeStudentDoc(rawSt);
        if (!cleanSt) continue;
        const sid = String(cleanSt.id);
        if (!isSafeEntityId(sid)) continue;
        if (deletedSet.delete(sid)) {
          deletedChanged = true;
        }
        const existingRec = localStore[sid]?.student;
        if (!cleanSt.photo && existingRec?.photo && typeof existingRec.photo === 'string') {
          cleanSt.photo = existingRec.photo;
        }
        const existingTs = String(existingRec?.updatedAt || '');
        const incomingTs = String(cleanSt.updatedAt || '');
        const isUnchangedFullDoc =
          Boolean(existingRec && !existingRec.rosterSummaryOnly) &&
          cleanSt.lastWorkoutDelivery?.status !== 'pending_cloud' &&
          studentContentSig(existingRec) === studentContentSig(cleanSt);
        if (!isUnchangedFullDoc && (!existingRec || existingRec.rosterSummaryOnly || incomingTs >= existingTs)) {
          localStore[sid] = {
            student: cleanSt,
            updatedAt: cleanSt.updatedAt,
          };
          localStoreChanged = true;
          validStudentEntries.push({ sid, st: cleanSt });
        }
        syncedStudentIds.push(sid);
      }

      let mainSynced = false;
      let resolvedMainToSave = mainStore;
      let firestoreMainPayload: Record<string, any> | null = null;
      const existingMain = readMainStoreCache();

      if (mainStore) {
        const candidateMainStudents: Record<string, any>[] = [
          ...(Array.isArray(existingMain?.students) ? existingMain!.students : []),
          ...Object.values(localStore).map((rec) => rec?.student).filter(Boolean),
          ...(Array.isArray(mainStore.students)
            ? mainStore.students
                .filter((st: any) => st?.id && !deletedSet.has(String(st.id)) && !st.rosterSummaryOnly)
                .map((st: any) => sanitizeStudentDoc(st, String(st.id)))
                .filter((st): st is Record<string, any> => Boolean(st))
            : []),
        ];
        const { students: consolidatedStudents, droppedIds: dedupDroppedIds } = dedupeStudentsServer(
          candidateMainStudents,
          deletedSet
        );
        consolidatedStudents.forEach((cleanSt) => {
          const sid = String(cleanSt.id);
          const cachedRec = localStore[sid]?.student;
          if (
            !cachedRec ||
            scoreStudentRichnessServer(cleanSt) > scoreStudentRichnessServer(cachedRec) ||
            String(cleanSt.updatedAt || '') >= String(cachedRec.updatedAt || '') ||
            cachedRec.user !== cleanSt.user
          ) {
            localStore[sid] = {
              student: cleanSt,
              updatedAt: cleanSt.updatedAt,
            };
            localStoreChanged = true;
          }
        });
        dedupDroppedIds.forEach((dropId) => {
          if (!deletedSet.has(dropId)) {
            deletedSet.add(dropId);
            deletedChanged = true;
          }
          if (localStore[dropId]) {
            delete localStore[dropId];
            localStoreChanged = true;
          }
          if (pendingMap[dropId]) {
            delete pendingMap[dropId];
            pendingMapChanged = true;
          }
        });

        const { pending: consolidatedPending, droppedIds: droppedPendingIds } = dedupePendingServer(
          Array.isArray(mainStore.pending) ? mainStore.pending : Object.values(pendingMap),
          consolidatedStudents,
          deletedSet
        );
        if (droppedPendingIds.length > 0) {
          droppedPendingIds.forEach((pid) => {
            if (pendingMap[pid]) {
              delete pendingMap[pid];
              pendingMapChanged = true;
            }
          });
        }
        if (pendingMapChanged) {
          writePendingStudentsStore(pendingMap);
        }

        const removedLibArr = Array.isArray(mainStore.removedLibNames)
          ? mainStore.removedLibNames
          : Array.isArray(existingMain?.removedLibNames)
          ? existingMain!.removedLibNames
          : [];
        const deletedExIdSet = new Set(deletedExerciseIds);
        const existingLibFiltered = Array.isArray(existingMain?.lib)
          ? existingMain!.lib.filter((ex: any) => ex?.n && !deletedExIdSet.has(getExerciseDocId(ex.n)))
          : [];
        const mergedLib = mergeLibArrays(
          [existingLibFiltered, mainStore.lib, validExercises],
          removedLibArr
        );

        const deletedTplIdSet = new Set(deletedTemplateIds);
        const removedTplArr = Array.from(
          new Set([
            ...(Array.isArray(mainStore.removedTemplateIds)
              ? mainStore.removedTemplateIds
              : Array.isArray(existingMain?.removedTemplateIds)
              ? existingMain!.removedTemplateIds
              : []),
            ...deletedTemplateIds,
          ])
        );
        const validTplIdsSet = new Set(validTemplates.map((t) => String(t.id)));
        const cleanedRemovedTplArr = removedTplArr.filter((id) => !validTplIdsSet.has(String(id)));
        const existingTplFiltered = Array.isArray(existingMain?.templates)
          ? existingMain!.templates.filter((t: any) => t?.id && !deletedTplIdSet.has(String(t.id)))
          : [];
        const mergedTemplates = mergeTemplateArrays(
          [existingTplFiltered, mainStore.templates, validTemplates],
          cleanedRemovedTplArr
        );

        resolvedMainToSave = {
          ...mainStore,
          studentIds: consolidatedStudents.map((st: any) => String(st.id)),
          students: consolidatedStudents,
          pending: consolidatedPending,
          lib: mergedLib,
          removedLibNames: removedLibArr,
          ...(mergedTemplates.length > 0 ? { templates: mergedTemplates } : {}),
          removedTemplateIds: cleanedRemovedTplArr,
        };

        writeMainStoreCache(resolvedMainToSave);
        kvSynced = true;
        firestoreMainPayload = buildCompactMainForFirestore(resolvedMainToSave);
      } else if (
        existingMain &&
        (validExercises.length > 0 ||
          deletedExerciseIds.length > 0 ||
          validTemplates.length > 0 ||
          deletedTemplateIds.length > 0)
      ) {
        // Update disk cache lib/templates incrementally when arriving standalone
        const deletedExIdSet = new Set(deletedExerciseIds);
        const existingLibFiltered = Array.isArray(existingMain.lib)
          ? existingMain.lib.filter((ex: any) => ex?.n && !deletedExIdSet.has(getExerciseDocId(ex.n)))
          : [];
        const validExNames = new Set(validExercises.map((ex) => String(ex.n).trim()));
        const nextRemovedLib = Array.isArray(existingMain.removedLibNames)
          ? existingMain.removedLibNames.filter((n: any) => !validExNames.has(String(n || '').trim()))
          : [];
        const mergedLib = mergeLibArrays([existingLibFiltered, validExercises], nextRemovedLib);

        const deletedTplIdSet = new Set(deletedTemplateIds);
        const validTplIds = new Set(validTemplates.map((t) => String(t.id)));
        const nextRemovedTpl = Array.from(
          new Set([
            ...(Array.isArray(existingMain.removedTemplateIds)
              ? existingMain.removedTemplateIds.filter((id: any) => !validTplIds.has(String(id || '').trim()))
              : []),
            ...deletedTemplateIds,
          ])
        );
        const existingTplFiltered = Array.isArray(existingMain.templates)
          ? existingMain.templates.filter((t: any) => t?.id && !deletedTplIdSet.has(String(t.id)))
          : [];
        const mergedTemplates = mergeTemplateArrays([existingTplFiltered, validTemplates], nextRemovedTpl);

        writeMainStoreCache({
          ...existingMain,
          lib: mergedLib,
          removedLibNames: nextRemovedLib,
          ...(mergedTemplates.length > 0 ? { templates: mergedTemplates } : {}),
          removedTemplateIds: nextRemovedTpl,
        });
        kvSynced = true;
      }

      const [
        studentWriteResults,
        wMain,
        exWriteResults,
        exDeleteResults,
        tplWriteResults,
        tplDeleteResults,
      ] = await Promise.all([
        runWithConcurrency(validStudentEntries, 4, async ({ sid, st }) =>
          writeDocWithCache('students', sid, st, { skipFirestore })
        ),
        firestoreMainPayload
          ? writeDocWithCache('team_config', 'main_store', firestoreMainPayload, {
              skipFirestore,
            })
          : Promise.resolve(null),
        runWithConcurrency(validExercises, 4, async (ex) => ({
          id: String(ex.id),
          res: await writeDocWithCache('exercise_library', String(ex.id), ex, { skipFirestore }),
        })),
        runWithConcurrency(deletedExerciseIds, 4, async (delId) =>
          deleteDocWithCache('exercise_library', delId, { skipFirestore })
        ),
        runWithConcurrency(validTemplates, 4, async (tpl) => ({
          id: String(tpl.id),
          res: await writeDocWithCache('workout_templates', String(tpl.id), tpl, { skipFirestore }),
        })),
        runWithConcurrency(deletedTemplateIds, 4, async (delId) =>
          deleteDocWithCache('workout_templates', delId, { skipFirestore })
        ),
      ]);

      let writeError: string | undefined;
      for (const w of studentWriteResults) {
        if (w.firestoreSynced) firestoreSynced = true;
        if (w.kvSynced) kvSynced = true;
        if (w.quotaExceeded) quotaExceeded = true;
        if (!w.ok && !writeError && w.error) writeError = w.error;
      }
      for (const item of exWriteResults) {
        if (item.res.ok) syncedExerciseIds.push(item.id);
        if (item.res.firestoreSynced) firestoreSynced = true;
        if (item.res.kvSynced) kvSynced = true;
        if (item.res.quotaExceeded) quotaExceeded = true;
        if (!item.res.ok && !writeError && item.res.error) writeError = item.res.error;
      }
      for (const item of exDeleteResults) {
        if (item.firestoreSynced) firestoreSynced = true;
        if (item.kvSynced) kvSynced = true;
        if (item.quotaExceeded) quotaExceeded = true;
        if (!item.ok && !writeError && item.error) writeError = item.error;
      }
      for (const item of tplWriteResults) {
        if (item.res.ok) syncedTemplateIds.push(item.id);
        if (item.res.firestoreSynced) firestoreSynced = true;
        if (item.res.kvSynced) kvSynced = true;
        if (item.res.quotaExceeded) quotaExceeded = true;
        if (!item.res.ok && !writeError && item.res.error) writeError = item.res.error;
      }
      for (const item of tplDeleteResults) {
        if (item.firestoreSynced) firestoreSynced = true;
        if (item.kvSynced) kvSynced = true;
        if (item.quotaExceeded) quotaExceeded = true;
        if (!item.ok && !writeError && item.error) writeError = item.error;
      }
      if (wMain) {
        mainSynced = Boolean(wMain.ok);
        if (wMain.firestoreSynced) firestoreSynced = true;
        if (wMain.kvSynced) kvSynced = true;
        if (wMain.quotaExceeded) quotaExceeded = true;
        if (!wMain.ok && !writeError && wMain.error) writeError = wMain.error;
      }

      if (deletedChanged) {
        writeDeletedStudentIds(deletedSet);
      }
      if (localStoreChanged) {
        writeStudentsStore(localStore);
      }

      const cloudSynced = Boolean(firestoreSynced || kvSynced);
      res.json({
        ok: true,
        cloudSynced,
        syncedStudentIds,
        syncedExerciseIds,
        syncedTemplateIds,
        mainSynced,
        firestoreSynced,
        kvSynced:
          kvSynced ||
          syncedStudentIds.length > 0 ||
          syncedExerciseIds.length > 0 ||
          syncedTemplateIds.length > 0 ||
          mainSynced,
        quotaExceeded,
        ...(writeError ? { error: writeError } : {}),
        quotaUsage: getServerFirestoreQuotaUsage(),
        syncedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao gravar sincronização.' });
    }
  });

  app.get('/api/chat/messages', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const studentId = String(req.query.studentId || '').trim();
      if (studentId && !isSafeEntityId(studentId)) {
        return res.status(400).json({ error: 'studentId inválido.' });
      }
      const allMsgs = readChatMessagesStore();
      const filtered = studentId ? allMsgs.filter((m) => m?.studentId === studentId) : allMsgs;
      filtered.sort((a, b) => String(a?.createdAt || '').localeCompare(String(b?.createdAt || '')));
      res.json({ ok: true, messages: filtered });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao carregar mensagens.' });
    }
  });

  app.post('/api/chat/messages', (req, res) => {
    try {
      const raw = req.body?.message || req.body;
      if (!raw || typeof raw !== 'object') {
        return res.status(400).json({ error: 'Mensagem inválida.' });
      }
      const id = String(raw.id || '').trim();
      const studentId = String(raw.studentId || '').trim();
      if (!isSafeEntityId(id) || !isSafeEntityId(studentId)) {
        return res.status(400).json({ error: 'id ou studentId inválido.' });
      }
      const cleanMsg: Record<string, any> = {
        id: id.slice(0, 128),
        studentId: studentId.slice(0, 128),
        senderRole: raw.senderRole === 'c' ? 'c' : 'a',
        senderName: String(raw.senderName || 'Atleta').trim().slice(0, 120) || 'Atleta',
        text: String(raw.text || '').slice(0, 4000),
        createdAt: String(raw.createdAt || new Date().toISOString()).slice(0, 64),
        readByCoach: Boolean(raw.readByCoach),
        readByStudent: Boolean(raw.readByStudent),
      };
      if (raw.mediaType) cleanMsg.mediaType = String(raw.mediaType).slice(0, 20);
      if (raw.mediaUrl) cleanMsg.mediaUrl = String(raw.mediaUrl).slice(0, 1000);
      if (raw.mediaName) cleanMsg.mediaName = String(raw.mediaName).slice(0, 240);
      if (raw.exerciseRef) cleanMsg.exerciseRef = String(raw.exerciseRef).slice(0, 200);

      const allMsgs = readChatMessagesStore();
      const idx = allMsgs.findIndex((m) => m?.id === cleanMsg.id);
      if (idx >= 0) {
        allMsgs[idx] = { ...allMsgs[idx], ...cleanMsg };
      } else {
        allMsgs.push(cleanMsg);
      }
      allMsgs.sort((a, b) => String(a?.createdAt || '').localeCompare(String(b?.createdAt || '')));
      writeChatMessagesStore(allMsgs);
      res.status(201).json({ ok: true, message: cleanMsg });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao enviar mensagem.' });
    }
  });

  app.post('/api/chat/messages/read', (req, res) => {
    try {
      const studentId = String(req.body?.studentId || '').trim();
      const readerRole = req.body?.readerRole === 'c' ? 'c' : req.body?.readerRole === 'a' ? 'a' : null;
      const messageIds: string[] | null = Array.isArray(req.body?.messageIds)
        ? req.body.messageIds.map((x: any) => String(x))
        : null;
      if (!isSafeEntityId(studentId) || !readerRole) {
        return res.status(400).json({ error: 'studentId e readerRole são obrigatórios.' });
      }
      const idSet = messageIds ? new Set(messageIds) : null;
      const allMsgs = readChatMessagesStore();
      let updated = 0;
      const nextMsgs = allMsgs.map((m) => {
        if (!m || m.studentId !== studentId) return m;
        if (idSet && !idSet.has(m.id)) return m;
        if (readerRole === 'c' && m.senderRole === 'a' && !m.readByCoach) {
          updated++;
          return { ...m, readByCoach: true };
        }
        if (readerRole === 'a' && m.senderRole === 'c' && !m.readByStudent) {
          updated++;
          return { ...m, readByStudent: true };
        }
        return m;
      });
      if (updated > 0) {
        writeChatMessagesStore(nextMsgs);
      }
      res.json({ ok: true, updated });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao marcar mensagens como lidas.' });
    }
  });

  app.delete('/api/chat/messages/:messageId', (req, res) => {
    try {
      const messageId = String(req.params.messageId || '').trim();
      if (!isSafeEntityId(messageId)) {
        return res.status(400).json({ error: 'messageId inválido.' });
      }
      const allMsgs = readChatMessagesStore();
      const nextMsgs = allMsgs.filter((m) => m?.id !== messageId);
      if (nextMsgs.length !== allMsgs.length) {
        writeChatMessagesStore(nextMsgs);
      }
      res.json({ ok: true, id: messageId });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao excluir mensagem.' });
    }
  });

  const studentLastRemoteReadAt = new Map<string, number>();
  const STUDENT_REMOTE_READ_TTL_MS = 1_800_000;

  app.get('/api/students/:studentId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      let studentId = String(req.params.studentId || '').trim();
      if (!isSafeEntityId(studentId)) return res.status(400).json({ error: 'studentId inválido.' });
      const fresh = String(req.query.fresh || '') === '1';
      const cacheOnly = String(req.query.cacheOnly || '') === '1';
      const store = readStudentsStore();
      let localRecord = store[studentId] || null;

      // If not found by direct ID, search local store or main cache by username
      if (!localRecord) {
        const normKey = studentId.replace(/^@+/, '').toLowerCase();
        const foundLocal = Object.values(store).find(
          (r) =>
            r?.student &&
            (String(r.student.user || '').toLowerCase() === normKey ||
              String(r.student.id || '').toLowerCase() === normKey)
        );
        if (foundLocal) {
          localRecord = foundLocal;
          studentId = foundLocal.student.id;
        } else {
          const mainCache = readMainStoreCache();
          const foundMain = (mainCache?.students || []).find(
            (s: any) =>
              s &&
              (String(s.user || '').toLowerCase() === normKey ||
                String(s.id || '').toLowerCase() === normKey)
          );
          if (foundMain) {
            localRecord = { student: foundMain, updatedAt: foundMain.updatedAt || new Date().toISOString() };
            studentId = foundMain.id;
          }
        }
      }

      const lastReadAt = studentLastRemoteReadAt.get(studentId) || 0;
      const hasFullLocal = Boolean(localRecord?.student && !localRecord.student.rosterSummaryOnly);
      const shouldQueryFirestore =
        !cacheOnly && (fresh || !hasFullLocal || Date.now() - lastReadAt > STUDENT_REMOTE_READ_TTL_MS);

      let remoteRes: {
        ok: boolean;
        data: Record<string, any> | null;
        source: string;
        quotaExceeded?: boolean;
      } = { ok: true, data: null, source: 'express-cache', quotaExceeded: false };

      if (shouldQueryFirestore) {
        studentLastRemoteReadAt.set(studentId, Date.now());
        const remoteStudentPromise = readDocWithCache<Record<string, any>>('students', studentId, {
          bypassMemory: fresh,
        });
        remoteStudentPromise
          .then((r) => {
            if (r.ok && r.data && !r.data.rosterSummaryOnly) {
              const latestStore = readStudentsStore();
              const prevLocal = latestStore[studentId]?.student;
              if (!prevLocal || String(r.data.updatedAt || '') > String(prevLocal.updatedAt || '')) {
                latestStore[studentId] = {
                  student: r.data,
                  updatedAt: r.data.updatedAt || new Date().toISOString(),
                };
                writeStudentsStore(latestStore);
              }
            } else if (!r.ok && !r.quotaExceeded) {
              studentLastRemoteReadAt.set(
                studentId,
                Date.now() - Math.max(0, STUDENT_REMOTE_READ_TTL_MS - REMOTE_OFFLINE_BACKOFF_MS)
              );
            }
          })
          .catch(() => {
            studentLastRemoteReadAt.set(
              studentId,
              Date.now() - Math.max(0, STUDENT_REMOTE_READ_TTL_MS - REMOTE_OFFLINE_BACKOFF_MS)
            );
          });

        if (!fresh && hasFullLocal) {
          const raced = await raceWithSoftTimeout(
            remoteStudentPromise,
            WARM_CACHE_REMOTE_SOFT_TIMEOUT_MS
          );
          if (!raced.timedOut && raced.value) {
            remoteRes = raced.value;
          }
        } else {
          remoteRes = await remoteStudentPromise;
        }
      }

      const chosen =
        remoteRes.data && localRecord?.student
          ? (remoteRes.data.updatedAt || '') >= (localRecord.student.updatedAt || '')
            ? remoteRes.data
            : localRecord.student
          : remoteRes.data || localRecord?.student || null;
      res.json({
        ok: Boolean(chosen || remoteRes.ok),
        studentId,
        student: chosen,
        updatedAt: chosen?.updatedAt || localRecord?.updatedAt || null,
        source: remoteRes.data ? remoteRes.source : localRecord ? 'express-cache' : 'none',
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao buscar dados do aluno.' });
    }
  });

  app.put('/api/students/:studentId', async (req, res) => {
    try {
      const studentId = String(req.params.studentId || '').trim();
      if (!isSafeEntityId(studentId)) return res.status(400).json({ error: 'studentId inválido.' });
      const incomingStudent = req.body?.student || (req.body?.id === studentId ? req.body : null);
      if (!incomingStudent || typeof incomingStudent !== 'object') {
        return res.status(400).json({ error: 'Dados do aluno inválidos.' });
      }
      if (incomingStudent.rosterSummaryOnly) {
        return res.status(400).json({ error: 'Resumo leve não pode sobrescrever os treinos completos do aluno.' });
      }
      const payload = sanitizeStudentDoc(incomingStudent, studentId);
      if (!payload) {
        return res.status(400).json({ error: 'Dados do aluno inválidos.' });
      }
      const deletedSet = readDeletedStudentIds();
      if (deletedSet.delete(studentId)) {
        writeDeletedStudentIds(deletedSet);
      }
      const store = readStudentsStore();
      const diskMain = readMainStoreCache();
      const targetUserKey = normalizeUserKey(payload.user);
      const duplicateInStore = Object.values(store).some(
        (rec) =>
          rec?.student?.id &&
          rec.student.id !== studentId &&
          !deletedSet.has(String(rec.student.id)) &&
          normalizeUserKey(rec.student.user) === targetUserKey
      );
      const duplicateInMain = Array.isArray(diskMain?.students)
        ? diskMain!.students.some(
            (s: any) =>
              s?.id &&
              s.id !== studentId &&
              !deletedSet.has(String(s.id)) &&
              normalizeUserKey(s.user) === targetUserKey
          )
        : false;
      if (targetUserKey && (duplicateInStore || duplicateInMain)) {
        return res.status(409).json({
          ok: false,
          duplicate: true,
          error: 'Este nome de usuário já está em uso por outro aluno.',
        });
      }

      const existingCached = store[studentId]?.student;
      if (!payload.photo && existingCached?.photo && typeof existingCached.photo === 'string') {
        payload.photo = existingCached.photo;
      }
      const incomingTs = String(payload.updatedAt || '');
      const existingTs = String(existingCached?.updatedAt || '');
      if (existingCached && !existingCached.rosterSummaryOnly && existingTs > incomingTs && incomingStudent.updatedAt) {
        return res.json({
          ok: true,
          studentId,
          updatedAt: existingTs,
          firestoreSynced: false,
          kvSynced: true,
          quotaExceeded: false,
          preservedNewer: true,
        });
      }
      store[studentId] = {
        student: payload,
        updatedAt: payload.updatedAt,
      };
      writeStudentsStore(store);

      if (diskMain) {
        const prevStudents = Array.isArray(diskMain.students) ? diskMain.students : [];
        const idx = prevStudents.findIndex((s: any) => s?.id === studentId);
        const nextStudents =
          idx >= 0
            ? prevStudents.map((s: any, i: number) => (i === idx ? payload : s))
            : [...prevStudents, payload];
        writeMainStoreCache({ ...diskMain, students: dedupeStudentsServer(nextStudents, deletedSet).students });
      }

      const skipFirestore = Boolean(req.body?.skipFirestore);
      const writeRes = await writeDocWithCache('students', studentId, payload, { skipFirestore });
      res.json({
        ok: true,
        studentId,
        updatedAt: payload.updatedAt,
        firestoreSynced: writeRes.firestoreSynced,
        kvSynced: true, // Persisted to Express disk store (students_cache.json + main_store_cache.json)
        quotaExceeded: Boolean(writeRes.quotaExceeded),
        quotaUsage: getServerFirestoreQuotaUsage(),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao salvar dados do aluno.' });
    }
  });

  app.delete('/api/students/:studentId', async (req, res) => {
    try {
      const studentId = String(req.params.studentId || '').trim();
      if (!isSafeEntityId(studentId)) return res.status(400).json({ error: 'studentId inválido.' });

      const deletedSet = readDeletedStudentIds();
      if (!deletedSet.has(studentId)) {
        deletedSet.add(studentId);
        writeDeletedStudentIds(deletedSet);
      }

      const store = readStudentsStore();
      if (store[studentId]) {
        delete store[studentId];
        writeStudentsStore(store);
      }

      const pendingMap = readPendingStudentsStore();
      if (pendingMap[studentId]) {
        delete pendingMap[studentId];
        writePendingStudentsStore(pendingMap);
      }

      const diskMain = readMainStoreCache();
      if (diskMain) {
        const prevStudents = Array.isArray(diskMain.students) ? diskMain.students : [];
        const prevPending = Array.isArray(diskMain.pending) ? diskMain.pending : [];
        const nextStudents = prevStudents.filter((s: any) => s?.id !== studentId);
        const nextPending = prevPending.filter((p: any) => p?.id !== studentId);
        if (nextStudents.length !== prevStudents.length || nextPending.length !== prevPending.length) {
          writeMainStoreCache({ ...diskMain, students: nextStudents, pending: nextPending });
        }
      }

      const skipFirestore = String(req.query.skipFirestore || '') === '1';
      const delRes = await deleteDocWithCache('students', studentId, { skipFirestore });
      res.json({
        ok: true,
        studentId,
        firestoreSynced: delRes.firestoreSynced,
        kvSynced: true, // Persisted deletion to Express disk caches
        quotaExceeded: Boolean(delRes.quotaExceeded),
        quotaUsage: getServerFirestoreQuotaUsage(),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Erro ao excluir dados do aluno.' });
    }
  });

  app.get('/api/dietas/:studentId', (req, res) => {
    const studentId = String(req.params.studentId || '').trim();
    const actorRole = String(req.headers['x-actor-role'] || req.query.role || '').trim();
    const actorStudentId = String(req.headers['x-student-id'] || req.query.actorStudentId || '').trim();

    if (!studentId) {
      return res.status(400).json({ error: 'studentId é obrigatório.' });
    }
    // Data isolation: student can only access their own diet plan
    if (actorRole === 'a' && actorStudentId && actorStudentId !== studentId) {
      return res.status(403).json({ error: 'Acesso negado ao plano nutricional de outro aluno.' });
    }

    const plansMap = readDietPlansStore();
    const record = plansMap[studentId] || null;
    let resolvedPlan = record?.dietPlan || null;
    let resolvedUpdatedAt = record?.updatedAt || null;

    if (!resolvedPlan) {
      const studentsMap = readStudentsStore();
      const studentRec = studentsMap[studentId]?.student;
      if (studentRec?.dietPlan) {
        resolvedPlan = studentRec.dietPlan;
        resolvedUpdatedAt = studentRec.dietPlan.updatedAt || studentRec.updatedAt || null;
      } else {
        const diskMain = readMainStoreCache();
        const foundMain = Array.isArray(diskMain?.students)
          ? diskMain!.students.find((s: any) => s?.id === studentId)
          : null;
        if (foundMain?.dietPlan) {
          resolvedPlan = foundMain.dietPlan;
          resolvedUpdatedAt = foundMain.dietPlan.updatedAt || foundMain.updatedAt || null;
        }
      }
    }

    res.json({
      ok: true,
      studentId,
      dietPlan: resolvedPlan,
      updatedAt: resolvedUpdatedAt,
    });
  });

  app.put('/api/dietas/:studentId', (req, res) => {
    const studentId = String(req.params.studentId || '').trim();
    const actorRole = String(req.headers['x-actor-role'] || req.body?.actorRole || '').trim();
    if (!studentId) {
      return res.status(400).json({ error: 'studentId é obrigatório.' });
    }
    // Security rule: student cannot edit or overwrite prescribed diet plan
    if (actorRole === 'a') {
      return res.status(403).json({
        error: 'Apenas o treinador pode editar ou publicar a dieta prescrita.',
      });
    }

    const incomingPlan = req.body?.dietPlan as StudentDietPlan | undefined;
    if (!incomingPlan || typeof incomingPlan !== 'object' || !Array.isArray(incomingPlan.meals)) {
      return res.status(400).json({ error: 'Estrutura de dietPlan inválida.' });
    }

    const plansMap = readDietPlansStore();
    const prev = plansMap[studentId]?.dietPlan;
    const nextVersion = Math.max(
      Number(incomingPlan.currentVersion) || 1,
      Number(prev?.currentVersion) || 1
    );
    const nowIso = new Date().toISOString();

    const sanitizedPlan: StudentDietPlan = {
      ...incomingPlan,
      currentVersion: nextVersion,
      updatedAt: nowIso,
      auditLog:
        Array.isArray(incomingPlan.auditLog) && incomingPlan.auditLog.length > 0
          ? incomingPlan.auditLog.slice(0, 40)
          : prev?.auditLog || [],
      versions:
        Array.isArray(incomingPlan.versions) && incomingPlan.versions.length > 0
          ? incomingPlan.versions.slice(0, 20)
          : prev?.versions || [],
    };

    plansMap[studentId] = {
      studentId,
      dietPlan: sanitizedPlan,
      updatedAt: nowIso,
    };
    writeDietPlansStore(plansMap);

    // Keep students_cache.json and main_store_cache.json synchronized with the saved diet plan
    let updatedStudentForCloud: Record<string, any> | null = null;
    try {
      const studentsMap = readStudentsStore();
      if (studentsMap[studentId]?.student) {
        const updatedSt = {
          ...studentsMap[studentId].student,
          dietPlan: sanitizedPlan,
          ...(req.body?.macroGoal && typeof req.body.macroGoal === 'object'
            ? { macroGoal: req.body.macroGoal }
            : {}),
          updatedAt: nowIso,
        };
        studentsMap[studentId] = { student: updatedSt, updatedAt: nowIso };
        writeStudentsStore(studentsMap);
        updatedStudentForCloud = updatedSt;
      }
      const diskMain = readMainStoreCache();
      if (diskMain && Array.isArray(diskMain.students)) {
        let changed = false;
        const nextStudents = diskMain.students.map((st: any) => {
          if (st?.id !== studentId) return st;
          changed = true;
          return {
            ...st,
            dietPlan: sanitizedPlan,
            ...(req.body?.macroGoal && typeof req.body.macroGoal === 'object'
              ? { macroGoal: req.body.macroGoal }
              : {}),
            updatedAt: nowIso,
          };
        });
        if (changed) {
          writeMainStoreCache({ ...diskMain, students: nextStudents });
        }
      }
    } catch {}

    if (updatedStudentForCloud) {
      const sanitizedCloud = sanitizeStudentDoc(updatedStudentForCloud, studentId);
      if (sanitizedCloud) {
        void writeDocWithCache('students', studentId, sanitizedCloud).catch(() => {});
      }
    }

    res.json({ ok: true, studentId, dietPlan: sanitizedPlan, updatedAt: nowIso });
  });

  app.get('/api/refeicoes/dia', (req, res) => {
    const studentId = String(req.query.studentId || '').trim();
    const dateISO = String(req.query.data || getLocalDateISO()).slice(0, 10);
    if (!studentId) {
      return res.status(400).json({ error: 'studentId é obrigatório.' });
    }
    const storeMap = readMealsStore();
    const studentMeals = Array.isArray(storeMap[studentId]) ? storeMap[studentId] : [];
    const summary = summarizeDayMeals(studentMeals, dateISO);
    res.json(summary);
  });

  app.post('/api/refeicoes', (req, res) => {
    const { studentId, date, period, title, time, items } = req.body || {};
    if (!studentId || typeof studentId !== 'string') {
      return res.status(400).json({ error: 'studentId inválido.' });
    }
    const cleanDate = String(date || getLocalDateISO()).slice(0, 10);
    const validPeriod: MealPeriod = ['cafe', 'almoco', 'jantar', 'lanches', 'extra'].includes(period)
      ? period
      : 'extra';
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Adicione pelo menos um alimento com quantidade positiva.' });
    }

    const customFoods = readCustomFoods();
    const calculatedItems = [];
    for (const rawItem of items) {
      const foodId = String(rawItem?.foodId || '');
      const food = findFoodById(foodId, customFoods);
      const qty = Number(rawItem?.quantity);
      const unitGrams = Number(rawItem?.unitGrams || 1);
      const unitLabel = String(rawItem?.unitLabel || 'g');
      if (!Number.isFinite(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Quantidade deve ser maior que zero.' });
      }
      if (!food) {
        // Allow pre-computed custom foods created offline by student/coach
        if (foodId.startsWith('custom_') && rawItem?.foodName) {
          calculatedItems.push({
            id: rawItem?.id || crypto.randomUUID(),
            foodId,
            foodName: String(rawItem.foodName).slice(0, 120),
            quantity: Math.round(qty * 10) / 10,
            unitLabel,
            unitGrams,
            gramsEquivalent: Math.round(qty * unitGrams * 10) / 10,
            kcal: Math.max(0, Math.round(Number(rawItem.kcal) || 0)),
            protein: Math.max(0, Math.round((Number(rawItem.protein) || 0) * 10) / 10),
            carbs: Math.max(0, Math.round((Number(rawItem.carbs) || 0) * 10) / 10),
            fat: Math.max(0, Math.round((Number(rawItem.fat) || 0) * 10) / 10),
            fiber: Math.max(0, Math.round((Number(rawItem.fiber) || 0) * 10) / 10),
          });
          continue;
        }
        return res.status(400).json({ error: 'Alimento não encontrado na base TACO/USDA.' });
      }
      const calc = calculateFoodNutrition(food, qty, unitGrams, unitLabel, rawItem?.id);
      if (!calc) {
        return res.status(400).json({ error: 'Falha ao calcular valores nutricionais do item.' });
      }
      calculatedItems.push(calc);
    }

    const nowIso = new Date().toISOString();
    const newMeal: MealEntry = {
      id: typeof req.body?.id === 'string' && req.body.id ? req.body.id : crypto.randomUUID(),
      date: cleanDate,
      period: validPeriod,
      title: String(title || 'Refeição').slice(0, 80),
      time: time ? String(time).slice(0, 10) : undefined,
      items: calculatedItems,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const storeMap = readMealsStore();
    const list = Array.isArray(storeMap[studentId]) ? storeMap[studentId] : [];
    const existingIdx = list.findIndex((m) => m.id === newMeal.id);
    if (existingIdx >= 0) {
      list[existingIdx] = newMeal;
    } else {
      list.push(newMeal);
    }
    storeMap[studentId] = list;
    writeMealsStore(storeMap);

    res.status(201).json(newMeal);
  });

  app.put('/api/refeicoes/:id', (req, res) => {
    const mealId = String(req.params.id || '').trim();
    const { studentId, title, time, items, period, date } = req.body || {};
    if (!studentId || !mealId) {
      return res.status(400).json({ error: 'studentId e id da refeição são obrigatórios.' });
    }
    const storeMap = readMealsStore();
    const list = Array.isArray(storeMap[studentId]) ? storeMap[studentId] : [];
    const idx = list.findIndex((m) => m.id === mealId);
    if (idx === -1 && (!Array.isArray(items) || items.length === 0)) {
      return res.status(404).json({ error: 'Refeição não encontrada.' });
    }

    const nowIso = new Date().toISOString();
    const existing: MealEntry =
      idx >= 0
        ? list[idx]
        : {
            id: mealId,
            date: String(date || getLocalDateISO()).slice(0, 10),
            period: ['cafe', 'almoco', 'jantar', 'lanches', 'extra'].includes(period) ? period : 'extra',
            title: String(title || 'Refeição').slice(0, 80),
            time: time ? String(time).slice(0, 10) : undefined,
            items: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
    let nextItems = existing.items;
    if (Array.isArray(items)) {
      const customFoods = readCustomFoods();
      const recalculated = [];
      for (const rawItem of items) {
        const foodId = String(rawItem?.foodId || '');
        const food = findFoodById(foodId, customFoods);
        const qty = Number(rawItem?.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          return res.status(400).json({ error: 'Item inválido ou quantidade menor ou igual a zero.' });
        }
        if (!food) {
          if (foodId.startsWith('custom_') && rawItem?.foodName) {
            const unitGrams = Number(rawItem?.unitGrams || 1);
            recalculated.push({
              id: rawItem?.id || crypto.randomUUID(),
              foodId,
              foodName: String(rawItem.foodName).slice(0, 120),
              quantity: Math.round(qty * 10) / 10,
              unitLabel: String(rawItem?.unitLabel || 'g'),
              unitGrams,
              gramsEquivalent: Math.round(qty * unitGrams * 10) / 10,
              kcal: Math.max(0, Math.round(Number(rawItem.kcal) || 0)),
              protein: Math.max(0, Math.round((Number(rawItem.protein) || 0) * 10) / 10),
              carbs: Math.max(0, Math.round((Number(rawItem.carbs) || 0) * 10) / 10),
              fat: Math.max(0, Math.round((Number(rawItem.fat) || 0) * 10) / 10),
              fiber: Math.max(0, Math.round((Number(rawItem.fiber) || 0) * 10) / 10),
            });
            continue;
          }
          return res.status(400).json({ error: 'Item inválido ou alimento não encontrado.' });
        }
        const calc = calculateFoodNutrition(
          food,
          qty,
          Number(rawItem?.unitGrams || 1),
          String(rawItem?.unitLabel || 'g'),
          rawItem?.id
        );
        if (calc) recalculated.push(calc);
      }
      nextItems = recalculated;
    }

    const updated: MealEntry = {
      ...existing,
      date: date ? String(date).slice(0, 10) : existing.date,
      period: ['cafe', 'almoco', 'jantar', 'lanches', 'extra'].includes(period) ? period : existing.period,
      title: title ? String(title).slice(0, 80) : existing.title,
      time: time !== undefined ? String(time).slice(0, 10) : existing.time,
      items: nextItems,
      updatedAt: nowIso,
    };

    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.push(updated);
    }
    storeMap[studentId] = list;
    writeMealsStore(storeMap);
    res.json(updated);
  });

  app.delete('/api/refeicoes/:id', (req, res) => {
    const mealId = String(req.params.id || '').trim();
    const studentId = String(req.query.studentId || req.body?.studentId || '').trim();
    if (!studentId || !mealId) {
      return res.status(400).json({ error: 'studentId e id da refeição são obrigatórios.' });
    }
    const storeMap = readMealsStore();
    const list = Array.isArray(storeMap[studentId]) ? storeMap[studentId] : [];
    storeMap[studentId] = list.filter((m) => m.id !== mealId);
    writeMealsStore(storeMap);
    res.json({ ok: true, id: mealId });
  });

  // Never let unknown /api/* routes fall through to Vite (which would serve api/*.ts source) or index.html
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      ok: false,
      error: `Endpoint de API não encontrado: ${req.method} ${req.originalUrl}`,
    });
  });

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  // Serve Vite in development mode or built dist/ in production mode
  if (!isProduction) {
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    viteServer = await createViteServer({
      plugins: isHmrDisabled
        ? [
            {
              name: 'disable-vite-client-ws',
              transform(code, id) {
                if (id.replace(/\\/g, '/').endsWith('vite/dist/client/client.mjs')) {
                  return code.replace(
                    'const createWebSocketModuleRunnerTransport = (',
                    'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, async disconnect() {}, async send() {} }); const __unusedCreateWebSocketModuleRunnerTransport = ('
                  );
                }
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        host,
        port,
        fs: {
          deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/uploads/**', '**/api/**'],
        },
        ...(isHmrDisabled
          ? { hmr: false, ws: false, watch: null }
          : {
              ws: { server: httpServer },
              watch: {
                ignored: ['**/uploads/**', '**/dist/**', '**/api/**', '**/.git/**'],
              },
            }),
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndex = path.join(distDir, 'index.html');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/sw.js') ||
            /\/workbox-[^/]+\.js$/.test(normalized)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (normalized.endsWith('/manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      if (!fs.existsSync(distIndex)) {
        return res.status(503).send(
          '<h1>Build de produção não encontrado</h1><p>Execute <code>npm run build</code> antes de iniciar em modo produção.</p>'
        );
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(distIndex);
    });
  }

  // Global error handler middleware (preserves HTTP 4xx errors such as invalid JSON or payload too large)
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    if (status >= 500) {
      console.error('Unhandled server error:', err);
    } else {
      console.warn(`[server] HTTP ${status}:`, err?.message || err);
    }
    if (!res.headersSent) {
      res.status(status).json({
        ok: false,
        error:
          status === 413
            ? 'Payload muito grande para envio.'
            : status === 400 && err?.type === 'entity.parse.failed'
            ? 'Corpo JSON inválido na requisição.'
            : err?.message || 'Erro interno no servidor.',
      });
    }
  });

  httpServer.requestTimeout = 10 * 60 * 1000;
  httpServer.headersTimeout = 120 * 1000;

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[server] Porta ${port} já está em uso. Feche o processo anterior ou defina outra porta (ex.: PORT=${port + 1}).`
      );
      process.exit(1);
    }
    console.error('[server] Falha ao iniciar servidor HTTP:', err);
    process.exit(1);
  });

  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] Encerrando servidor (${signal})...`);
    try {
      if (viteServer) {
        await viteServer.close();
      }
    } catch {}
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.once('SIGINT', () => void gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => void gracefulShutdown('SIGTERM'));

  httpServer.listen(port, host, () => {
    console.log(
      `Server running (${isProduction ? 'production' : 'development'}) on http://localhost:${port} (bind ${host}:${port})`
    );
  });
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
