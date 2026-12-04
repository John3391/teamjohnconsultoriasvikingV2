import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Film,
  Loader2,
  Download,
  Check,
  Mic,
  Square,
  Upload,
  Monitor,
  Smartphone,
  Wand2,
  ImagePlus,
  X,
  Link2,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { ExerciseLibraryItem, TeamStore } from '../types';
import { getExerciseStandardDescription } from '../utils/calc';
import { getLatestStore, saveStore } from '../utils/storage';
import { IMAGE_ACCEPT_ATTR, compressImageToDataUrl } from '../utils/imageUpload';
import { pickSupportedAudioMimeType, transcribeAudioBlob } from '../utils/audioTranscribe';
import { appToast } from './AppDialogHost';

interface AIVideoStudioPanelProps {
  store: TeamStore;
  readOnly: boolean;
  onUpdateStore: (newStore: TeamStore) => void;
}

type AspectRatioOption = '16:9' | '9:16';
type ResolutionOption = '720p' | '1080p';

interface GeneratedVideoClip {
  id: string;
  interactionId: string | null;
  videoUrl: string;
  mimeType: string;
  prompt: string;
  aspectRatio: AspectRatioOption;
  duration: string;
  resolution: ResolutionOption;
  exerciseName?: string;
  createdAt: string;
}

const PROMPT_PRESETS = [
  {
    label: 'Agachamento Livre (Lateral)',
    aspectRatio: '16:9' as AspectRatioOption,
    prompt:
      'Vídeo demonstrativo de treinamento de força em academia bem iluminada: atleta executando agachamento livre com barra nas costas em ângulo lateral de 45 graus, coluna neutra, quadril descendo abaixo da paralela e subida controlada em velocidade constante, câmera estável em tripé.',
  },
  {
    label: 'Supino Reto (Pausa)',
    aspectRatio: '16:9' as AspectRatioOption,
    prompt:
      'Demonstração técnica de supino reto com barra em academia de powerlifting: atleta com escápulas retraídas, arco lombar estável, pés firmes no chão, descida controlada até tocar o peito, pausa de 1 segundo e empurrada explosiva vertical, iluminação nítida.',
  },
  {
    label: 'Levantamento Terra (Vertical)',
    aspectRatio: '9:16' as AspectRatioOption,
    prompt:
      'Vídeo vertical demonstrativo para celular: atleta realizando levantamento terra convencional em plataforma de madeira, barra rente às canelas, coluna alinhada, travamento firme do quadril no topo e descida controlada, enquadramento completo de corpo inteiro.',
  },
  {
    label: 'Mobilidade de Quadril (Vertical)',
    aspectRatio: '9:16' as AspectRatioOption,
    prompt:
      'Vídeo vertical nítido de mobilidade articular em estúdio de treino: atleta executando exercício 90/90 de rotação interna e externa de quadril em colchonete, movimentos lentos e fluidos com respiração controlada, câmera estável.',
  },
];

export const AIVideoStudioPanel: React.FC<AIVideoStudioPanelProps> = ({
  store,
  readOnly,
  onUpdateStore,
}) => {
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>('');
  const [exerciseSearch, setExerciseSearch] = useState<string>('');
  const [prompt, setPrompt] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('16:9');
  const [duration, setDuration] = useState<'5s' | '8s' | '10s'>('8s');
  const [resolution, setResolution] = useState<ResolutionOption>('720p');

  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [clips, setClips] = useState<GeneratedVideoClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [followUpPrompt, setFollowUpPrompt] = useState<string>('');
  const [attachedExerciseByClip, setAttachedExerciseByClip] = useState<Record<string, string>>({});

  // Audio transcription state (dictate prompt or upload audio file)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const genTimerRef = useRef<number | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const refImageInputRef = useRef<HTMLInputElement | null>(null);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) || clips[0] || null,
    [clips, activeClipId]
  );

  const filteredExercises = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    const list = store.lib || [];
    if (!q) return list.slice(0, 60);
    return list
      .filter((ex) => ex.n.toLowerCase().includes(q) || ex.g.toLowerCase().includes(q))
      .slice(0, 60);
  }, [store.lib, exerciseSearch]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (genTimerRef.current) window.clearInterval(genTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
          mediaRecorderRef.current.stop();
        } catch {}
      }
    };
  }, []);

  const handleSelectExercise = (exName: string) => {
    setSelectedExerciseName(exName);
    if (!exName) return;
    const ex = store.lib.find((item) => item.n === exName);
    if (!ex) return;
    const std = getExerciseStandardDescription(ex.n, ex);
    const detail = ex.desc?.trim()
      ? ex.desc.trim()
      : `Postura: ${std.postura} Profundidade: ${std.profundidade} Trajetória: ${std.trajetoria}`;
    const orientationText =
      aspectRatio === '9:16'
        ? 'enquadramento vertical 9:16 de corpo inteiro para celular'
        : 'enquadramento horizontal 16:9 em ângulo lateral claro';
    setPrompt(
      `Vídeo demonstrativo realista de academia mostrando um atleta executando ${ex.n} (${ex.g}) com técnica impecável, ${orientationText}, câmera estável e iluminação nítida. Pontos técnicos: ${detail}`
    );
  };

  const handlePickReferenceImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDimension: 1280,
        quality: 0.88,
        preferredFormat: 'jpeg',
      });
      setReferenceImage(dataUrl);
    } catch (err: any) {
      appToast(err?.message || 'Não foi possível carregar a imagem de referência.', 'error');
    }
  };

  const transcribeIntoPrompt = async (blob: Blob) => {
    setIsTranscribing(true);
    setErrorMsg(null);
    try {
      const text = await transcribeAudioBlob(blob, {
        context: 'Descrição de vídeo demonstrativo de exercício físico em academia',
      });
      setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      appToast('Áudio transcrito para a descrição do vídeo.', 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível transcrever o áudio.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleToggleDictation = async () => {
    if (isGenerating || isTranscribing) return;
    if (isRecording && mediaRecorderRef.current) {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setIsRecording(false);
      try {
        mediaRecorderRef.current.stop();
      } catch {}
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Microfone indisponível neste navegador. Use "Transcrever áudio" para enviar um arquivo.');
      return;
    }

    try {
      setErrorMsg(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        audioChunksRef.current = [];
        void transcribeIntoPrompt(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Permissão de microfone negada ou indisponível.');
    }
  };

  const runVideoGeneration = async (options?: {
    customPrompt?: string;
    previousInteractionId?: string | null;
    overrideAspectRatio?: AspectRatioOption;
  }) => {
    const activePrompt = (options?.customPrompt ?? prompt).trim();
    if (!activePrompt || isGenerating) return;

    const targetAspect = options?.overrideAspectRatio || aspectRatio;
    setIsGenerating(true);
    setErrorMsg(null);
    setElapsedSec(0);
    if (genTimerRef.current) window.clearInterval(genTimerRef.current);
    genTimerRef.current = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    try {
      const res = await fetch('/api/ai-generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: activePrompt,
          aspectRatio: targetAspect,
          duration,
          resolution,
          ...(options?.previousInteractionId
            ? { previousInteractionId: options.previousInteractionId }
            : {}),
          ...(!options?.previousInteractionId && referenceImage
            ? {
                referenceImageBase64: referenceImage,
                referenceImageMimeType: referenceImage.startsWith('data:image/png')
                  ? 'image/png'
                  : 'image/jpeg',
              }
            : {}),
        }),
      });

      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {}

      if (!res.ok || !data.ok || !data.videoUrl) {
        throw new Error(data.error || `Falha ao gerar vídeo (${res.status}).`);
      }

      const clip: GeneratedVideoClip = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        interactionId: data.interactionId || null,
        videoUrl: data.videoUrl,
        mimeType: data.mimeType || 'video/mp4',
        prompt: activePrompt,
        aspectRatio: data.aspectRatio === '9:16' ? '9:16' : '16:9',
        duration: data.duration || duration,
        resolution: data.resolution === '1080p' ? '1080p' : '720p',
        exerciseName: selectedExerciseName || undefined,
        createdAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      };

      setClips((prev) => [clip, ...prev]);
      setActiveClipId(clip.id);
      if (options?.previousInteractionId) {
        setFollowUpPrompt('');
      }
      appToast('Vídeo demonstrativo gerado com sucesso!', 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao gerar vídeo.');
    } finally {
      setIsGenerating(false);
      if (genTimerRef.current) {
        window.clearInterval(genTimerRef.current);
        genTimerRef.current = null;
      }
    }
  };

  const handleAttachClipToExercise = (clip: GeneratedVideoClip, targetExerciseName: string) => {
    if (readOnly || !targetExerciseName) return;
    if (clip.videoUrl.startsWith('data:')) {
      appToast(
        'Baixe o MP4 e hospede ou vincule no servidor Express para salvar diretamente na biblioteca.',
        'info'
      );
      return;
    }
    const latest = getLatestStore();
    const exists = latest.lib.some((ex: ExerciseLibraryItem) => ex.n === targetExerciseName);
    if (!exists) {
      appToast('Exercício não encontrado na biblioteca.', 'error');
      return;
    }
    const updatedLib = latest.lib.map((ex: ExerciseLibraryItem) =>
      ex.n === targetExerciseName ? { ...ex, v: clip.videoUrl } : ex
    );
    const updatedStore: TeamStore = { ...latest, lib: updatedLib };
    saveStore(updatedStore, { immediate: true });
    onUpdateStore(updatedStore);
    setAttachedExerciseByClip((prev) => ({ ...prev, [clip.id]: targetExerciseName }));
    appToast(`Vídeo vinculado ao exercício "${targetExerciseName}" na biblioteca!`, 'success');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Controls & Prompt Studio */}
      <section className="lg:col-span-5 bg-[#150c0c] border border-[#3b1b18] rounded-xl p-5 space-y-5">
        <div className="space-y-1">
          <h3 className="font-cinzel text-lg font-bold text-[#f2e8d2] text-balance">
            Estúdio de Vídeo Demonstrativo
          </h3>
          <p className="text-xs text-[#ab9a86] leading-relaxed">
            Gere vídeos demonstrativos de exercícios em paisagem (16:9) ou retrato (9:16) a partir de texto, voz ou imagem de referência.
          </p>
        </div>

        {/* Optional Exercise Grounding */}
        <div className="space-y-2 pt-3 border-t border-[#3b1b18]/80">
          <label className="text-xs font-semibold text-[#f2e8d2] block">
            Vincular a um exercício da biblioteca (opcional)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              placeholder="Filtrar exercício..."
              className="bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
            />
            <select
              value={selectedExerciseName}
              onChange={(e) => handleSelectExercise(e.target.value)}
              className="bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
            >
              <option value="">Cena livre (sem vínculo)</option>
              {filteredExercises.map((ex) => (
                <option key={ex.n} value={ex.n}>
                  {ex.n} — {ex.g}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Aspect Ratio Selector: 16:9 vs 9:16 */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-[#f2e8d2] block">
            Proporção do vídeo
          </span>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#100808] border border-[#3b1b18]">
            <button
              type="button"
              onClick={() => setAspectRatio('16:9')}
              disabled={isGenerating}
              className={`min-h-[42px] px-3 py-2 rounded-md text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                aspectRatio === '16:9'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>16:9 · Paisagem</span>
            </button>
            <button
              type="button"
              onClick={() => setAspectRatio('9:16')}
              disabled={isGenerating}
              className={`min-h-[42px] px-3 py-2 rounded-md text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                aspectRatio === '9:16'
                  ? 'bg-[#d9ac3c] text-[#17130a]'
                  : 'text-[#ab9a86] hover:text-[#f2e8d2]'
              }`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>9:16 · Retrato</span>
            </button>
          </div>
        </div>

        {/* Duration & Resolution */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#f2e8d2] block">Duração</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#100808] border border-[#3b1b18]">
              {(['5s', '8s', '10s'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setDuration(d)}
                  className={`min-h-[36px] rounded-md text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                    duration === d
                      ? 'bg-[#2a1d12] text-[#d9ac3c] border border-[#d9ac3c]/60'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#f2e8d2] block">Resolução</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#100808] border border-[#3b1b18]">
              {(['720p', '1080p'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setResolution(r)}
                  className={`min-h-[36px] rounded-md text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                    resolution === r
                      ? 'bg-[#2a1d12] text-[#d9ac3c] border border-[#d9ac3c]/60'
                      : 'text-[#ab9a86] hover:text-[#f2e8d2]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Prompt Input + Voice/Audio Transcription Toolbar */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="ai-video-prompt" className="text-xs font-semibold text-[#f2e8d2]">
              Descrição da cena e execução
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isGenerating || isTranscribing}
                onClick={() => void handleToggleDictation()}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50 ${
                  isRecording
                    ? 'bg-[#c0261c] border-[#c0261c] text-white'
                    : 'bg-[#211312] border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c]'
                }`}
              >
                {isTranscribing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isRecording ? (
                  <Square className="w-3 h-3" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
                <span className="tabular-nums">
                  {isTranscribing
                    ? 'Transcrevendo...'
                    : isRecording
                    ? `Parar (${recordSeconds}s)`
                    : 'Ditar por voz'}
                </span>
              </button>

              <button
                type="button"
                disabled={isGenerating || isTranscribing || isRecording}
                onClick={() => audioFileInputRef.current?.click()}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-semibold text-[#ab9a86] hover:text-[#f2e8d2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50"
                title="Enviar arquivo de áudio para transcrever na descrição"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Áudio</span>
              </button>
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac,.flac"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void transcribeIntoPrompt(file);
                }}
                className="hidden"
              />
            </div>
          </div>

          <textarea
            id="ai-video-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={isGenerating}
            placeholder="Descreva o exercício, ângulo de câmera, velocidade de execução e ambiente da academia..."
            className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3.5 py-2.5 text-sm text-[#f2e8d2] focus:outline-none leading-relaxed resize-y"
          />

          {/* Quick Scene Presets */}
          <div className="flex flex-wrap gap-1.5">
            {PROMPT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={isGenerating}
                onClick={() => {
                  setPrompt(preset.prompt);
                  setAspectRatio(preset.aspectRatio);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] text-[#ab9a86] hover:text-[#f2e8d2] transition-colors cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Starting Frame Reference Image */}
        <div className="space-y-2 pt-2 border-t border-[#3b1b18]/80">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#ab9a86]">
              Imagem inicial de referência (opcional)
            </span>
            {referenceImage && (
              <button
                type="button"
                onClick={() => setReferenceImage(null)}
                className="text-xs text-[#c0261c] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Remover</span>
              </button>
            )}
          </div>

          {referenceImage ? (
            <div className="flex items-center gap-3 p-2 rounded-lg bg-[#211312] border border-[#3b1b18]">
              <img
                src={referenceImage}
                alt="Frame inicial selecionado"
                className="w-20 h-14 rounded-md object-cover bg-black shrink-0"
              />
              <span className="text-xs text-[#f2e8d2]">
                A animação começará a partir desta imagem de referência.
              </span>
            </div>
          ) : (
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => refImageInputRef.current?.click()}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#ab9a86] hover:text-[#f2e8d2] flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-[#d9ac3c]" />
              <span>Anexar foto do exercício ou ambiente</span>
            </button>
          )}
          <input
            ref={refImageInputRef}
            type="file"
            accept={IMAGE_ACCEPT_ATTR}
            onChange={(e) => void handlePickReferenceImage(e)}
            className="hidden"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-[#c0261c]/15 border border-[#c0261c]/60 text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          disabled={isGenerating || isTranscribing || !prompt.trim()}
          onClick={() => void runVideoGeneration()}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-sm hover:brightness-110 disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="tabular-nums">Gerando vídeo... ({elapsedSec}s)</span>
            </>
          ) : (
            <>
              <Film className="w-4 h-4" />
              <span>Gerar Vídeo</span>
            </>
          )}
        </button>
      </section>

      {/* Right Column: Video Viewport, Follow-up Edit & Session History */}
      <section className="lg:col-span-7 bg-[#150c0c] border border-[#3b1b18] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#3b1b18]/80">
          <div>
            <h3 className="font-cinzel text-base font-bold text-[#f2e8d2]">
              Prévia e Exportação
            </h3>
            <p className="text-xs text-[#ab9a86] tabular-nums">
              {activeClip
                ? `${activeClip.aspectRatio} · ${activeClip.duration} · ${activeClip.resolution} · Gerado às ${activeClip.createdAt}`
                : `Formato selecionado: ${aspectRatio} · ${duration} · ${resolution}`}
            </p>
          </div>
          {activeClip && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={activeClip.videoUrl}
                download={`${(activeClip.exerciseName || 'video-treino')
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/gi, '-')}.mp4`}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#d9ac3c]" />
                <span>Baixar MP4</span>
              </a>

              {!readOnly && (activeClip.exerciseName || selectedExerciseName) && (
                <button
                  type="button"
                  onClick={() =>
                    handleAttachClipToExercise(
                      activeClip,
                      activeClip.exerciseName || selectedExerciseName
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#d9ac3c] text-[#17130a] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-110 cursor-pointer whitespace-nowrap transition-all"
                >
                  {attachedExerciseByClip[activeClip.id] ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Vinculado à Biblioteca</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Vincular ao Exercício</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Video Stage */}
        {isGenerating ? (
          <div
            className={`w-full mx-auto rounded-xl bg-[#0d0707] border border-[#3b1b18] flex flex-col items-center justify-center text-center p-8 space-y-3 ${
              aspectRatio === '9:16' ? 'max-w-[320px] aspect-[9/16]' : 'aspect-video'
            }`}
          >
            <Loader2 className="w-8 h-8 animate-spin text-[#d9ac3c]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#f2e8d2]">
                Renderizando vídeo demonstrativo...
              </p>
              <p className="text-xs text-[#ab9a86] tabular-nums">
                Tempo decorrido: {elapsedSec}s · Proporção {aspectRatio} ({resolution})
              </p>
            </div>
          </div>
        ) : activeClip ? (
          <div className="space-y-4">
            <div className="flex justify-center bg-[#0a0505] rounded-xl border border-[#3b1b18] p-2">
              <video
                key={activeClip.id}
                src={activeClip.videoUrl}
                controls
                playsInline
                loop
                className={`rounded-lg bg-black ${
                  activeClip.aspectRatio === '9:16'
                    ? 'max-h-[520px] aspect-[9/16] w-auto'
                    : 'w-full aspect-video'
                }`}
              />
            </div>

            <p className="text-xs text-[#ab9a86] leading-relaxed">
              <span className="text-[#f2e8d2] font-semibold">Prompt:</span> {activeClip.prompt}
            </p>

            {/* Multi-turn Video Refinement / Extension */}
            {activeClip.interactionId && (
              <div className="pt-4 border-t border-[#3b1b18]/80 space-y-2.5">
                <label className="text-xs font-semibold text-[#f2e8d2] block">
                  Refinar ou estender este vídeo
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={followUpPrompt}
                    onChange={(e) => setFollowUpPrompt(e.target.value)}
                    disabled={isGenerating}
                    placeholder="Ex: Deixe o movimento em câmera lenta ou estenda a cena mostrando o travamento..."
                    className="flex-1 bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-lg px-3 py-2 text-xs text-[#f2e8d2] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isGenerating || !followUpPrompt.trim()}
                    onClick={() =>
                      void runVideoGeneration({
                        customPrompt: followUpPrompt,
                        previousInteractionId: activeClip.interactionId,
                        overrideAspectRatio: activeClip.aspectRatio,
                      })
                    }
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#211312] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] text-xs font-bold text-[#d9ac3c] inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Aplicar Ajuste</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            className={`w-full mx-auto rounded-xl bg-[#0d0707] border border-[#3b1b18] flex flex-col items-center justify-center text-center p-8 space-y-3 ${
              aspectRatio === '9:16' ? 'max-w-[320px] aspect-[9/16]' : 'aspect-video'
            }`}
          >
            <Film className="w-9 h-9 text-[#d9ac3c]/70" />
            <div className="space-y-1 max-w-sm">
              <p className="text-sm font-semibold text-[#f2e8d2]">
                Nenhum vídeo gerado nesta sessão
              </p>
              <p className="text-xs text-[#ab9a86] leading-relaxed">
                Escolha um exercício da biblioteca, use um modelo pronto ou descreva a execução desejada por texto ou voz e clique em Gerar Vídeo.
              </p>
            </div>
          </div>
        )}

        {/* Session Clips History */}
        {clips.length > 1 && (
          <div className="pt-4 border-t border-[#3b1b18]/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#f2e8d2] tabular-nums">
                Vídeos gerados nesta sessão ({clips.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setClips([]);
                  setActiveClipId(null);
                }}
                className="text-xs text-[#ab9a86] hover:text-[#f2e8d2] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpar sessão</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {clips.map((clip) => {
                const isActive = clip.id === activeClip?.id;
                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => setActiveClipId(clip.id)}
                    className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                      isActive
                        ? 'bg-[#211312] border-[#d9ac3c]'
                        : 'bg-[#110909] border-[#3b1b18] hover:border-[#d9ac3c]/50'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#f2e8d2] truncate">
                      {clip.exerciseName || clip.prompt}
                    </div>
                    <div className="text-[11px] text-[#ab9a86] tabular-nums">
                      {clip.aspectRatio} · {clip.duration} · {clip.resolution} · {clip.createdAt}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
