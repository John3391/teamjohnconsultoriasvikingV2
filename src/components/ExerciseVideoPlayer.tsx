import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Maximize2,
  Loader2,
  AlertCircle,
  HardDriveDownload,
  RefreshCw,
  ExternalLink,
  Search,
  Video,
} from 'lucide-react';
import { ExerciseLibraryItem } from '../types';
import {
  cacheDirectVideoUrl,
  getAppMediaCompatUrl,
  normalizePlayableMediaUrl,
  resolveExerciseVideoForPlayback,
} from '../utils/storage';

interface ExerciseVideoPlayerProps {
  exercise: ExerciseLibraryItem;
  instructionText?: string;
  autoPlay?: boolean;
  compact?: boolean;
  onVideoRefChange?: (el: HTMLVideoElement | null) => void;
  onRequestVideoFromCoach?: () => void;
  onAddOrEditVideo?: () => void;
}

export const ExerciseVideoPlayer: React.FC<ExerciseVideoPlayerProps> = ({
  exercise,
  instructionText,
  autoPlay = false,
  compact = false,
  onVideoRefChange,
  onRequestVideoFromCoach,
  onAddOrEditVideo,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const compatTriedForRef = useRef<string | null>(null);
  const cachedSuccessRef = useRef<string | null>(null);
  const [resolved, setResolved] = useState<{
    kind: 'direct' | 'youtube' | 'vimeo' | 'embed';
    url: string;
    mimeType: string;
    fromCache: boolean;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [cachedOffline, setCachedOffline] = useState<boolean>(false);
  const [reloadToken, setReloadToken] = useState<number>(0);

  useEffect(() => {
    let active = true;
    compatTriedForRef.current = null;
    cachedSuccessRef.current = null;
    setResolved(null);
    setLoading(true);
    setErrorMsg(null);
    setIsPlaying(false);
    setCachedOffline(false);

    resolveExerciseVideoForPlayback(exercise.v, exercise.vf)
      .then((res) => {
        if (!active) return;
        setResolved(res);
        setCachedOffline(Boolean(res?.fromCache));
        setLoading(false);
      })
      .catch((err: any) => {
        if (!active) return;
        setErrorMsg(err?.message || 'Não foi possível carregar o vídeo de execução.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [exercise.v, exercise.vf, reloadToken]);

  useEffect(() => {
    onVideoRefChange?.(videoRef.current);
    return () => onVideoRefChange?.(null);
  }, [resolved, onVideoRefChange]);

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (el.paused) {
        await el.play();
      } else {
        el.pause();
      }
    } catch {
      setErrorMsg('Toque no botão play do player para iniciar o vídeo.');
    }
  };

  const handleReplay = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.currentTime = 0;
      await el.play();
    } catch {}
  };

  const handleFullscreen = () => {
    const el = videoRef.current as any;
    if (!el) return;
    try {
      if (el.requestFullscreen) {
        void el.requestFullscreen();
      } else if (el.webkitEnterFullscreen) {
        el.webkitEnterFullscreen();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } catch {}
  };

  const handleDirectVideoReady = () => {
    setErrorMsg(null);
    if (
      resolved?.kind === 'direct' &&
      !resolved.fromCache &&
      resolved.url &&
      !resolved.url.startsWith('blob:') &&
      !resolved.url.startsWith('data:') &&
      cachedSuccessRef.current !== resolved.url
    ) {
      cachedSuccessRef.current = resolved.url;
      void cacheDirectVideoUrl(resolved.url).then((ok) => {
        if (ok) setCachedOffline(true);
      });
    }
  };

  const handleVideoElementError = () => {
    if (resolved?.kind === 'direct') {
      const compatUrl =
        getAppMediaCompatUrl(resolved.url) || getAppMediaCompatUrl(exercise.v);
      if (compatUrl && compatUrl !== resolved.url && compatTriedForRef.current !== compatUrl) {
        compatTriedForRef.current = compatUrl;
        setResolved({
          ...resolved,
          url: compatUrl,
          mimeType: 'video/mp4',
          fromCache: false,
        });
        return;
      }
    }
    setErrorMsg(
      'Não foi possível reproduzir este vídeo diretamente neste aparelho. Verifique sua conexão ou tente novamente.'
    );
  };

  const effectiveInstruction =
    instructionText?.trim() ||
    exercise.desc?.trim() ||
    exercise.rpgProtocolNote?.trim() ||
    'Mantenha a postura estável, controle a fase excêntrica e respeite a amplitude orientada pelo treinador.';

  const safeNormalizedExternalUrl = normalizePlayableMediaUrl(exercise.v);
  const isSearchUrl = Boolean(
    safeNormalizedExternalUrl && /youtube\.com\/results/i.test(safeNormalizedExternalUrl)
  );
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${exercise.n} execução correta`
  )}`;

  return (
    <div className="space-y-3">
      {loading ? (
        <div className="w-full aspect-video min-h-[190px] rounded-xl bg-[#0e0707] border border-[#3b1b18] flex flex-col items-center justify-center gap-2 text-[#d9ac3c]">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-sm font-semibold text-[#f2e8d2]">
            Carregando vídeo de execução...
          </span>
        </div>
      ) : errorMsg ? (
        <div className="p-5 rounded-xl bg-[#210b0a] border border-[#c0261c] text-center space-y-3">
          <AlertCircle className="w-6 h-6 text-[#f87171] mx-auto" />
          <p className="text-sm sm:text-base text-[#f2e8d2] font-medium">{errorMsg}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setReloadToken((t) => t + 1)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d9ac3c] text-black font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tentar carregar novamente</span>
            </button>
            {safeNormalizedExternalUrl && !safeNormalizedExternalUrl.startsWith('firestore-media://') && (
              <a
                href={safeNormalizedExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] font-bold text-sm inline-flex items-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Abrir vídeo direto</span>
              </a>
            )}
          </div>
        </div>
      ) : resolved ? (
        resolved.kind === 'direct' ? (
          <div className="space-y-2.5">
            <div className="relative rounded-xl overflow-hidden bg-black border border-[#3b1b18]">
              <video
                ref={videoRef}
                key={resolved.url}
                src={resolved.url}
                controls
                autoPlay={autoPlay}
                playsInline
                preload="metadata"
                onLoadedData={handleDirectVideoReady}
                onCanPlay={handleDirectVideoReady}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onError={handleVideoElementError}
                className={`w-full bg-black aspect-video min-h-[190px] ${compact ? 'max-h-[260px]' : ''}`}
              />
            </div>

            {/* Dedicated Touch-Friendly Player Controls (48px min touch target) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] font-bold text-sm inline-flex items-center gap-2 hover:brightness-110 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? 'Pausar' : 'Reproduzir'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReplay}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-[#d9ac3c]" />
                  <span>Replay</span>
                </button>
                <button
                  type="button"
                  onClick={handleFullscreen}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4 text-[#d9ac3c]" />
                  <span>Tela cheia</span>
                </button>
              </div>

              {cachedOffline && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#11241a] border border-[#34d399]/40 text-xs font-semibold text-[#34d399]">
                  <HardDriveDownload className="w-3.5 h-3.5" />
                  <span>Salvo offline</span>
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <iframe
              key={resolved.url}
              src={resolved.url}
              title={`Execução · ${exercise.n}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="w-full aspect-video min-h-[200px] rounded-xl border border-[#3b1b18] bg-black"
            />
            {safeNormalizedExternalUrl && (
              <div className="flex justify-end">
                <a
                  href={safeNormalizedExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#d9ac3c] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir no app / navegador</span>
                </a>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="p-4 sm:p-5 text-center space-y-3 bg-[#1a100e] rounded-xl border border-[#3b1b18]">
          {exercise.im && (
            <img
              src={exercise.im}
              alt={exercise.n}
              className="w-full max-h-48 object-contain rounded-lg border border-[#3b1b18] bg-black/50 mx-auto"
            />
          )}
          <div className="flex items-center justify-center gap-2 text-[#d9ac3c]">
            <Video className="w-5 h-5" />
            <p className="text-sm sm:text-base text-[#f2e8d2] font-semibold">
              {safeNormalizedExternalUrl && !isSearchUrl
                ? 'Este link de execução abre externamente no aplicativo.'
                : 'Nenhum vídeo vinculado diretamente a este exercício.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {safeNormalizedExternalUrl && !isSearchUrl && (
              <a
                href={safeNormalizedExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] font-bold text-sm inline-flex items-center gap-2 hover:brightness-110"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Abrir vídeo no navegador</span>
              </a>
            )}
            <a
              href={youtubeSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] font-bold text-sm inline-flex items-center gap-2 hover:bg-[#d9ac3c]/10"
            >
              <Search className="w-4 h-4" />
              <span>Pesquisar execução no YouTube</span>
            </a>
            {onAddOrEditVideo && (
              <button
                type="button"
                onClick={onAddOrEditVideo}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] font-bold text-sm inline-flex items-center gap-2 hover:brightness-110 cursor-pointer"
              >
                <Video className="w-4 h-4" />
                <span>Adicionar / Enviar vídeo</span>
              </button>
            )}
            {onRequestVideoFromCoach && (
              <button
                type="button"
                onClick={onRequestVideoFromCoach}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#d9ac3c] text-[#17130a] font-bold text-sm hover:brightness-110 cursor-pointer"
              >
                Pedir vídeo ao treinador no chat
              </button>
            )}
          </div>
        </div>
      )}

      {/* Short Execution Instruction Caption */}
      {effectiveInstruction && (
        <div className="p-3.5 rounded-xl bg-[#1a100e] border border-[#3b1b18] space-y-1">
          <span className="text-xs font-bold uppercase tracking-wider text-[#d9ac3c] block">
            Instrução de Execução
          </span>
          <p className="text-base text-[#f2e8d2] leading-relaxed">{effectiveInstruction}</p>
        </div>
      )}
    </div>
  );
};
