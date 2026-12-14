import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Loader2,
  Mic,
  Minus,
  Plus,
  Send,
  Sparkles,
  Square,
  Target,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { MealFoodItem, MealPeriod, Student } from '../types';
import { MEAL_PERIOD_META } from '../utils/nutrition';
import { uid } from '../utils/calc';
import { analyzeMealViaFirebaseAI } from '../utils/firebaseAI';
import { appToast } from './AppDialogHost';

interface MacroTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

interface AiParsedItemDraft {
  id: string;
  foodName: string;
  quantity: number;
  unitLabel: string;
  gramsEquivalent: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  confidenceNote?: string;
}

interface AiSuggestionItem {
  foodName: string;
  quantity: number;
  unitLabel: string;
  gramsEquivalent: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  reason: string;
}

interface AiMealAnalysisState {
  transcript: string;
  detectedPeriod: MealPeriod;
  mealTitle: string;
  items: AiParsedItemDraft[];
  goalAnalysis: {
    status: 'abaixo' | 'no_alvo' | 'acima' | 'sem_meta';
    summary: string;
    suggestions: AiSuggestionItem[];
  };
}

interface AIMealLoggerCardProps {
  studentName: string;
  studentWeightKg?: number;
  currentTotals: MacroTotals;
  macroGoal?: Student['macroGoal'] | null;
  fiberGoal?: number | null;
  defaultPeriod: MealPeriod;
  selectedDateLabel: string;
  focusNonce?: number;
  onCommitMeal: (period: MealPeriod, title: string, items: MealFoodItem[]) => void;
}

const PERIOD_CHOICES: Array<{ key: 'auto' | MealPeriod; label: string }> = [
  { key: 'auto', label: 'Automático' },
  { key: 'cafe', label: 'Café' },
  { key: 'almoco', label: 'Almoço' },
  { key: 'lanches', label: 'Lanches' },
  { key: 'jantar', label: 'Jantar' },
  { key: 'extra', label: 'Extra' },
];

const round1 = (n: number) => Math.round(n * 10) / 10;

function pickSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o áudio gravado.'));
    reader.readAsDataURL(blob);
  });
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AIMealLoggerCard: React.FC<AIMealLoggerCardProps> = ({
  studentName,
  studentWeightKg,
  currentTotals,
  macroGoal,
  fiberGoal,
  defaultPeriod,
  selectedDateLabel,
  focusNonce = 0,
  onCommitMeal,
}) => {
  const [inputText, setInputText] = useState('');
  const [periodChoice, setPeriodChoice] = useState<'auto' | MealPeriod>('auto');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzingLabel, setAnalyzingLabel] = useState('Calculando macros...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AiMealAnalysisState | null>(null);
  const [targetPeriodOverride, setTargetPeriodOverride] = useState<MealPeriod>(defaultPeriod);

  const cardRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingFlagRef = useRef<boolean>(false);
  const recordingStartedAtRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const peakMicLevelRef = useRef<number>(0);
  const meterActiveRef = useRef<boolean>(false);

  useEffect(() => {
    if (focusNonce > 0) {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 280);
    }
  }, [focusNonce]);

  const stopMediaTracks = () => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (levelRafRef.current !== null) {
      window.cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      cancelRecordingFlagRef.current = true;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      stopMediaTracks();
    };
  }, []);

  const callAiMealApi = async (payload: {
    mode: 'parse' | 'suggest_goal';
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => {
    setErrorMsg(null);
    setIsAnalyzing(true);
    setAnalyzingLabel(
      payload.audioBase64
        ? 'Ouvindo seu áudio e calculando macros...'
        : payload.mode === 'suggest_goal'
        ? 'Calculando o que comer para bater sua meta...'
        : 'Calculando calorias, macros e meta...'
    );

    try {
      const effectiveDefaultPeriod: MealPeriod =
        periodChoice === 'auto' ? defaultPeriod : periodChoice;

      const requestBody = {
        mode: payload.mode,
        text: payload.text,
        audioBase64: payload.audioBase64,
        audioMimeType: payload.audioMimeType,
        defaultPeriod: effectiveDefaultPeriod,
        currentTotals,
        macroGoal: macroGoal
          ? {
              calories: macroGoal.calories,
              proteinG: macroGoal.proteinG,
              carbsG: macroGoal.carbsG,
              fatG: macroGoal.fatG,
              fiberG: fiberGoal ?? macroGoal.fiberG ?? 28,
              objective: macroGoal.objective,
            }
          : null,
        studentName,
        studentWeightKg,
      };

      let data: any = null;
      let serverError: string | null = null;
      let shouldFallbackToFirebase = false;

      try {
        const res = await fetch('/api/ai-meal-log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });

        const parsed = await res.json().catch(() => ({}));
        if (!res.ok || !parsed?.ok) {
          serverError = parsed?.error || 'Não foi possível analisar a refeição agora.';
          const isServerKeyOrConfigIssue =
            res.status >= 500 ||
            res.status === 404 ||
            res.status === 401 ||
            res.status === 403 ||
            parsed?.code === 'API_KEY_INVALID' ||
            parsed?.code === 'MISSING_API_KEY' ||
            parsed?.code === 'PERMISSION_DENIED';
          shouldFallbackToFirebase = isServerKeyOrConfigIssue;
        } else {
          data = parsed;
        }
      } catch (fetchErr: any) {
        serverError = fetchErr?.message || 'Falha de conexão ao analisar refeição.';
        shouldFallbackToFirebase = true;
      }

      if (!data && shouldFallbackToFirebase) {
        try {
          data = await analyzeMealViaFirebaseAI(requestBody);
        } catch {
          throw new Error(serverError || 'Não foi possível analisar a refeição agora.');
        }
      }

      if (!data?.ok) {
        throw new Error(serverError || 'Não foi possível analisar a refeição agora.');
      }

      const detectedPeriod: MealPeriod =
        periodChoice !== 'auto'
          ? periodChoice
          : (data.detectedPeriod as MealPeriod) || defaultPeriod;

      const parsedItems: AiParsedItemDraft[] = Array.isArray(data.items)
        ? data.items.map((it: any) => ({
            id: `ai_food_${uid()}`,
            foodName: String(it.foodName || 'Alimento'),
            quantity: Number(it.quantity) || 1,
            unitLabel: String(it.unitLabel || 'g'),
            gramsEquivalent: Number(it.gramsEquivalent) || 100,
            kcal: Math.round(Number(it.kcal) || 0),
            protein: round1(Number(it.protein) || 0),
            carbs: round1(Number(it.carbs) || 0),
            fat: round1(Number(it.fat) || 0),
            fiber: round1(Number(it.fiber) || 0),
            confidenceNote: it.confidenceNote ? String(it.confidenceNote) : undefined,
          }))
        : [];

      const nextState: AiMealAnalysisState = {
        transcript: String(data.transcript || payload.text || '').trim(),
        detectedPeriod,
        mealTitle: String(data.mealTitle || MEAL_PERIOD_META[detectedPeriod].label),
        items: parsedItems,
        goalAnalysis: {
          status: data.goalAnalysis?.status || 'sem_meta',
          summary: String(data.goalAnalysis?.summary || ''),
          suggestions: Array.isArray(data.goalAnalysis?.suggestions)
            ? data.goalAnalysis.suggestions
            : [],
        },
      };

      setAnalysis(nextState);
      setTargetPeriodOverride(detectedPeriod);
      if (payload.audioBase64 && nextState.transcript) {
        setInputText(nextState.transcript);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao consultar a IA nutricional.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg(
        'Seu navegador não suporta gravação de voz direta aqui. Digite abaixo o que você comeu que a IA calcula na hora.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelRecordingFlagRef.current = false;
      peakMicLevelRef.current = 0;
      meterActiveRef.current = false;
      recordingStartedAtRef.current = Date.now();

      // Attach non-blocking AudioContext meter so user sees live mic input & we detect muted mics
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.fftSize);

          const sampleLevel = () => {
            if (!audioContextRef.current) return;
            if (audioContextRef.current.state === 'running') {
              meterActiveRef.current = true;
              analyser.getByteTimeDomainData(dataArray);
              let sumSquares = 0;
              for (let i = 0; i < dataArray.length; i++) {
                const norm = (dataArray[i] - 128) / 128;
                sumSquares += norm * norm;
              }
              const rms = Math.sqrt(sumSquares / dataArray.length);
              if (rms > peakMicLevelRef.current) {
                peakMicLevelRef.current = rms;
              }
              setMicLevel(Math.min(1, rms * 5.5));
            }
            levelRafRef.current = window.requestAnimationFrame(sampleLevel);
          };
          levelRafRef.current = window.requestAnimationFrame(sampleLevel);
        }
      } catch {
        meterActiveRef.current = false;
      }

      const mimeType = pickSupportedRecorderMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: 96_000,
        });
      } catch {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
      }

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          audioChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelRecordingFlagRef.current;
        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const chunks = audioChunksRef.current;
        const elapsedMs = Date.now() - recordingStartedAtRef.current;
        const peakLevel = peakMicLevelRef.current;
        const hadMeter = meterActiveRef.current;
        stopMediaTracks();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (wasCancelled) return;

        if (chunks.length === 0) {
          setErrorMsg('Nenhum áudio foi gravado. Tente novamente falando por 2 a 3 segundos.');
          return;
        }

        const blob = new Blob(chunks, { type: resolvedMime });
        if (elapsedMs < 600 || blob.size < 800) {
          setErrorMsg('Áudio muito curto. Clique em falar, diga o que comeu por pelo menos 1 segundo e depois toque em Parar.');
          return;
        }

        if (hadMeter && peakLevel < 0.002 && !inputText.trim()) {
          setErrorMsg(
            'Nenhum som foi captado pelo microfone. Verifique se o microfone não está mudo nas configurações do aparelho ou digite o que comeu.'
          );
          return;
        }

        void blobToBase64(blob)
          .then((audioBase64) =>
            callAiMealApi({
              mode: 'parse',
              text: inputText.trim() || undefined,
              audioBase64,
              audioMimeType: resolvedMime,
            })
          )
          .catch((e) => {
            setErrorMsg(e?.message || 'Não foi possível processar o áudio gravado.');
          });
      };

      // Use 250ms timeslice so chunks flush continuously and never arrive empty on stop
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 59) {
            try {
              if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
                mediaRecorderRef.current.requestData();
                mediaRecorderRef.current.stop();
              }
            } catch {}
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      stopMediaTracks();
      setIsRecording(false);
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(
          'Permissão do microfone bloqueada. Libere o microfone no navegador ou escreva abaixo o que comeu.'
        );
      } else {
        setErrorMsg(
          'Não foi possível acessar o microfone neste aparelho. Você pode escrever normalmente o que comeu.'
        );
      }
    }
  };

  const handleStopAndAnalyzeRecording = () => {
    cancelRecordingFlagRef.current = false;
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.requestData();
        } catch {}
        mediaRecorderRef.current.stop();
      }
    } catch {
      stopMediaTracks();
      setIsRecording(false);
    }
  };

  const handleCancelRecording = () => {
    cancelRecordingFlagRef.current = true;
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
    } catch {}
    stopMediaTracks();
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleScaleDraftItem = (itemId: string, factor: number) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((it) => {
          if (it.id !== itemId) return it;
          const nextQty = Math.max(0.25, round1(it.quantity * factor));
          const ratio = it.quantity > 0 ? nextQty / it.quantity : factor;
          return {
            ...it,
            quantity: nextQty,
            gramsEquivalent: Math.max(1, Math.round(it.gramsEquivalent * ratio)),
            kcal: Math.max(0, Math.round(it.kcal * ratio)),
            protein: round1(it.protein * ratio),
            carbs: round1(it.carbs * ratio),
            fat: round1(it.fat * ratio),
            fiber: round1(it.fiber * ratio),
          };
        }),
      };
    });
  };

  const handleRemoveDraftItem = (itemId: string) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.filter((it) => it.id !== itemId),
      };
    });
  };

  const handleAddSuggestionToDraft = (sugg: AiSuggestionItem) => {
    const newDraft: AiParsedItemDraft = {
      id: `ai_sugg_${uid()}`,
      foodName: sugg.foodName,
      quantity: sugg.quantity,
      unitLabel: sugg.unitLabel,
      gramsEquivalent: sugg.gramsEquivalent,
      kcal: Math.round(sugg.kcal),
      protein: round1(sugg.protein),
      carbs: round1(sugg.carbs),
      fat: round1(sugg.fat),
      fiber: round1(sugg.fiber),
      confidenceNote: 'Sugestão IA para bater a meta',
    };
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: [...prev.items, newDraft],
      };
    });
    appToast(`${sugg.foodName} adicionado à prévia da refeição!`, 'success');
  };

  const draftTotals = useMemo<MacroTotals>(() => {
    if (!analysis) return { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    return analysis.items.reduce(
      (acc, it) => ({
        kcal: acc.kcal + it.kcal,
        protein: round1(acc.protein + it.protein),
        carbs: round1(acc.carbs + it.carbs),
        fat: round1(acc.fat + it.fat),
        fiber: round1(acc.fiber + it.fiber),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
    );
  }, [analysis]);

  const projectedTotals = useMemo<MacroTotals>(
    () => ({
      kcal: currentTotals.kcal + draftTotals.kcal,
      protein: round1(currentTotals.protein + draftTotals.protein),
      carbs: round1(currentTotals.carbs + draftTotals.carbs),
      fat: round1(currentTotals.fat + draftTotals.fat),
      fiber: round1(currentTotals.fiber + draftTotals.fiber),
    }),
    [currentTotals, draftTotals]
  );

  const handleCommitDraft = () => {
    if (!analysis || analysis.items.length === 0) {
      appToast('Adicione pelo menos um alimento antes de registrar.', 'info');
      return;
    }

    const mealFoodItems: MealFoodItem[] = analysis.items.map((it) => ({
      id: `item_${uid()}`,
      foodId: `ai_${uid()}`,
      foodName: it.foodName,
      quantity: it.quantity,
      unitLabel: it.unitLabel,
      unitGrams: it.quantity > 0 ? round1(it.gramsEquivalent / it.quantity) : it.gramsEquivalent,
      gramsEquivalent: it.gramsEquivalent,
      kcal: it.kcal,
      protein: it.protein,
      carbs: it.carbs,
      fat: it.fat,
      fiber: it.fiber,
    }));

    const finalTitle =
      targetPeriodOverride === 'extra'
        ? analysis.mealTitle || 'Refeição Extra'
        : MEAL_PERIOD_META[targetPeriodOverride].label;

    onCommitMeal(targetPeriodOverride, finalTitle, mealFoodItems);
    setAnalysis(null);
    setInputText('');
    setErrorMsg(null);
  };

  const goalKcal = macroGoal && macroGoal.calories > 0 ? macroGoal.calories : null;
  const projectedKcalPct = goalKcal
    ? Math.min(100, Math.round((projectedTotals.kcal / goalKcal) * 100))
    : 0;

  return (
    <div
      ref={cardRef}
      className="card-viking p-4 sm:p-5 border-[#34d399]/60 bg-gradient-to-br from-[#122019] via-[#15110f] to-[#150c0c] space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0 shadow-sm">
              <Mic className="w-4 h-4 text-[#34d399]" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-cinzel text-sm sm:text-base font-bold text-[#34d399] leading-tight">
                  Falar o que Comi · Consumo Diário
                </h4>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 uppercase tracking-wider">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Gemini IA</span>
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#ab9a86]">
                Fale ou digite o que comeu em {selectedDateLabel} — a IA calcula calorias e macros e soma direto no seu consumo do dia.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Period Quick Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-[#ab9a86] mr-1">Refeição:</span>
        {PERIOD_CHOICES.map((p) => (
          <button
            key={p.key}
            type="button"
            disabled={isRecording || isAnalyzing}
            onClick={() => setPeriodChoice(p.key)}
            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              periodChoice === p.key
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-[#1a1110] border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] hover:border-[#d9ac3c]/50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Voice Recording Active Banner OR Composer */}
      {isRecording ? (
        <div className="p-3.5 rounded-xl bg-[#2a1111] border border-red-500/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="w-10 h-10 rounded-full bg-red-500/20 border border-red-400 flex items-center justify-center shrink-0 animate-pulse">
              <Volume2 className="w-5 h-5 text-red-400" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-bold text-red-200 flex items-center gap-2">
                <span>Ouvindo sua refeição...</span>
                <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded bg-red-500/25 text-red-100">
                  {formatSeconds(recordingSeconds)}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <div className="w-28 h-1.5 rounded-full bg-[#1a0b0b] border border-red-500/30 overflow-hidden shrink-0">
                  <div
                    className={`h-full rounded-full transition-all duration-75 ${
                      micLevel > 0.08 ? 'bg-emerald-400' : 'bg-red-400/50'
                    }`}
                    style={{ width: `${Math.max(6, Math.round(micLevel * 100))}%` }}
                  />
                </div>
                <span className="text-[11px] text-red-200/80 truncate">
                  {micLevel > 0.08
                    ? 'Voz detectada — continue falando...'
                    : 'Fale perto do microfone (ex: "150g de frango e arroz")'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCancelRecording}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleStopAndAnalyzeRecording}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:brightness-110 shadow-md"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Parar e Calcular</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <textarea
            ref={textareaRef}
            rows={2}
            aria-label="Descreva os alimentos e quantidades consumidos"
            disabled={isAnalyzing}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && inputText.trim()) {
                e.preventDefault();
                void callAiMealApi({ mode: 'parse', text: inputText.trim() });
              }
            }}
            placeholder='Escreva o que comeu e as quantidades: "3 ovos mexidos, 2 fatias de pão e 1 banana"...'
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#120b0b] border border-[#3b1b18] focus:border-[#34d399] text-sm text-[#f2e8d2] placeholder:text-[#ab9a86]/65 focus:outline-none resize-none"
          />

          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void handleStartRecording()}
              className="min-h-[46px] w-full sm:w-auto flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition-all disabled:opacity-50 whitespace-nowrap shadow-md"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>Falar o que comi</span>
            </button>

            <button
              type="button"
              disabled={isAnalyzing || !inputText.trim()}
              onClick={() => void callAiMealApi({ mode: 'parse', text: inputText.trim() })}
              className="min-h-[46px] w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#182c21] border border-[#34d399]/70 hover:bg-[#1f3b2c] hover:border-[#34d399] text-[#34d399] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isAnalyzing ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Send className="w-4 h-4 shrink-0" />
              )}
              <span>{isAnalyzing ? 'Calculando...' : 'Calcular texto'}</span>
            </button>

            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() =>
                void callAiMealApi({
                  mode: 'suggest_goal',
                  text: inputText.trim() || undefined,
                })
              }
              className="min-h-[44px] w-full sm:w-auto max-w-full px-3.5 py-2 rounded-xl bg-[#211510] border border-[#d9ac3c]/60 hover:border-[#d9ac3c] hover:bg-[#2c1c13] text-[#d9ac3c] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 text-center leading-tight sm:ml-auto"
              title="A IA calcula exatamente o que comer agora para fechar suas calorias e macros restantes do dia"
            >
              <Target className="w-4 h-4 shrink-0" />
              <span>Sugerir p/ bater a meta</span>
            </button>
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isAnalyzing && (
        <div className="p-3 rounded-xl bg-[#16221b] border border-[#34d399]/40 flex items-center gap-2.5 text-xs text-emerald-200">
          <Loader2 className="w-4 h-4 animate-spin text-[#34d399] shrink-0" />
          <span>{analyzingLabel}</span>
        </div>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/45 flex items-start justify-between gap-2 text-xs text-red-200">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-300 hover:text-white shrink-0"
            aria-label="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* AI Analysis Result & Goal Calculator Preview */}
      {analysis && (
        <div className="pt-3 border-t border-[#3b1b18] space-y-3.5 animate-fade-in">
          {/* Transcript & Target Period */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              {analysis.transcript && (
                <p className="text-xs text-[#c7b7a3] italic">
                  Entendido: &ldquo;{analysis.transcript}&rdquo;
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] text-[#ab9a86]" htmlFor="ai-target-period">
                Salvar em:
              </label>
              <select
                id="ai-target-period"
                value={targetPeriodOverride}
                onChange={(e) => setTargetPeriodOverride(e.target.value as MealPeriod)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1c1010] border border-[#3b1b18] focus:border-[#d9ac3c] text-xs font-semibold text-[#f2e8d2] focus:outline-none"
              >
                <option value="cafe">Café da Manhã</option>
                <option value="almoco">Almoço</option>
                <option value="lanches">Lanches</option>
                <option value="jantar">Jantar</option>
                <option value="extra">Refeição Extra</option>
              </select>
              <button
                type="button"
                onClick={() => setAnalysis(null)}
                className="p-1.5 rounded-lg text-[#ab9a86] hover:text-[#f2e8d2] hover:bg-[#2a1615] cursor-pointer"
                title="Descartar análise"
                aria-label="Descartar análise"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Recognized Foods List (Editable before saving) */}
          {analysis.items.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <strong className="text-[#f2e8d2]">
                  Alimentos identificados ({analysis.items.length})
                </strong>
                <span className="font-mono tabular-nums font-bold text-[#34d399]">
                  +{draftTotals.kcal} kcal · {draftTotals.protein}g P · {draftTotals.carbs}g C ·{' '}
                  {draftTotals.fat}g G
                </span>
              </div>

              <div className="space-y-2">
                {analysis.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[#160d0d] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <strong className="text-sm font-bold text-[#f2e8d2] block truncate">
                        {item.foodName}
                      </strong>
                      <span className="text-xs text-[#ab9a86] block tabular-nums">
                        {item.quantity} {item.unitLabel}
                        {item.unitLabel !== 'g' && item.unitLabel !== 'ml'
                          ? ` (${item.gramsEquivalent}g)`
                          : ''}{' '}
                        · <strong className="text-[#d9ac3c]">{item.kcal} kcal</strong>
                      </span>
                      <span className="text-[11px] text-[#ab9a86] block tabular-nums">
                        P: {item.protein}g · C: {item.carbs}g · G: {item.fat}g · Fib: {item.fiber}g
                      </span>
                      {item.confidenceNote && (
                        <span className="text-[10px] text-emerald-300/80 block">
                          {item.confidenceNote}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleScaleDraftItem(item.id, 0.75)}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer"
                        title="Diminuir porção (-25%)"
                        aria-label={`Diminuir porção de ${item.foodName}`}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScaleDraftItem(item.id, 1.25)}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#f2e8d2] flex items-center justify-center cursor-pointer"
                        title="Aumentar porção (+25%)"
                        aria-label={`Aumentar porção de ${item.foodName}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftItem(item.id)}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#211312] border border-[#3b1b18] hover:border-red-500/70 text-[#f87171] flex items-center justify-center cursor-pointer"
                        title="Remover alimento"
                        aria-label={`Remover ${item.foodName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Daily Consumption Impact (Before -> After) */}
          {analysis.items.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#101914] border border-[#34d399]/35 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <strong className="text-[#34d399] flex items-center gap-1.5">
                  <Target className="w-4 h-4 shrink-0" />
                  <span>
                    {goalKcal ? 'Impacto no Consumo Diário & Meta' : 'Novo Total do Consumo Diário'}
                  </span>
                </strong>
                <span className="font-mono tabular-nums font-bold text-[#f2e8d2]">
                  {currentTotals.kcal} → {projectedTotals.kcal} kcal
                  {goalKcal ? ` / ${goalKcal} (${projectedKcalPct}%)` : ''}
                </span>
              </div>

              {goalKcal && (
                <div className="w-full h-2 rounded-full bg-[#1a1110] border border-[#3b1b18] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      projectedTotals.kcal > goalKcal * 1.1
                        ? 'bg-red-400'
                        : projectedKcalPct >= 90
                        ? 'bg-emerald-400'
                        : 'bg-[#d9ac3c]'
                    }`}
                    style={{ width: `${Math.min(100, projectedKcalPct)}%` }}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                {[
                  {
                    label: 'Calorias',
                    before: currentTotals.kcal,
                    after: projectedTotals.kcal,
                    diff: goalKcal ? goalKcal - projectedTotals.kcal : null,
                    unit: 'kcal',
                    color: 'text-[#f2e8d2]',
                  },
                  {
                    label: 'Proteína',
                    before: currentTotals.protein,
                    after: projectedTotals.protein,
                    diff: macroGoal ? round1(macroGoal.proteinG - projectedTotals.protein) : null,
                    unit: 'g',
                    color: 'text-[#d9ac3c]',
                  },
                  {
                    label: 'Carboidrato',
                    before: currentTotals.carbs,
                    after: projectedTotals.carbs,
                    diff: macroGoal ? round1(macroGoal.carbsG - projectedTotals.carbs) : null,
                    unit: 'g',
                    color: 'text-[#6fa8bf]',
                  },
                  {
                    label: 'Gordura',
                    before: currentTotals.fat,
                    after: projectedTotals.fat,
                    diff: macroGoal ? round1(macroGoal.fatG - projectedTotals.fat) : null,
                    unit: 'g',
                    color: 'text-[#e67e22]',
                  },
                ].map((m) => {
                  const isDone = m.diff !== null && Math.abs(m.diff) <= (m.unit === 'kcal' ? 60 : 5);
                  const isOver = m.diff !== null && !isDone && m.diff < 0;
                  return (
                    <div
                      key={m.label}
                      className="px-2.5 py-2 rounded-lg bg-[#160d0d] border border-[#3b1b18]"
                    >
                      <span className={`font-bold block ${m.color}`}>{m.label}</span>
                      <span className="font-mono text-[10px] text-[#ab9a86] block">
                        {m.before} → <strong className="text-[#f2e8d2]">{m.after}{m.unit}</strong>
                      </span>
                      {m.diff !== null && (
                        <span
                          className={`font-mono font-semibold block mt-0.5 ${
                            isDone
                              ? 'text-emerald-300'
                              : isOver
                              ? 'text-red-300'
                              : 'text-[#e7dcc7]'
                          }`}
                        >
                          {isDone
                            ? 'Meta batida!'
                            : isOver
                            ? `+${Math.abs(m.diff)}${m.unit} acima`
                            : `Faltam ${m.diff}${m.unit}`}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Smart AI Coach Summary + Suggestions to Hit the Goal */}
          {(analysis.goalAnalysis.summary || analysis.goalAnalysis.suggestions.length > 0) && (
            <div className="p-3.5 rounded-xl bg-[#1a130e] border border-[#d9ac3c]/40 space-y-2.5">
              {analysis.goalAnalysis.summary && (
                <p className="text-xs text-[#f2e8d2] leading-relaxed flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#d9ac3c] shrink-0 mt-0.5" />
                  <span>{analysis.goalAnalysis.summary}</span>
                </p>
              )}

              {analysis.goalAnalysis.suggestions.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#d9ac3c] block">
                    Sugestões para fechar sua meta:
                  </span>
                  <div className="space-y-1.5">
                    {analysis.goalAnalysis.suggestions.map((sugg, idx) => (
                      <div
                        key={`${sugg.foodName}_${idx}`}
                        className="p-2.5 rounded-xl bg-[#140c0c] border border-[#3b1b18] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#f2e8d2]">
                            {sugg.foodName}{' '}
                            <span className="text-[#d9ac3c] font-mono tabular-nums">
                              ({sugg.quantity} {sugg.unitLabel})
                            </span>
                          </p>
                          <p className="text-[11px] text-[#ab9a86] font-mono tabular-nums">
                            +{sugg.kcal} kcal · {sugg.protein}g P · {sugg.carbs}g C · {sugg.fat}g G
                          </p>
                          <p className="text-[11px] text-emerald-300/85 mt-0.5">{sugg.reason}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddSuggestionToDraft(sugg)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/50 hover:bg-emerald-500/25 text-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Incluir</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Commit Button */}
          {analysis.items.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAnalysis(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={handleCommitDraft}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#34d399] to-[#059669] text-[#071810] font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer hover:brightness-110 shadow-lg"
              >
                <Check className="w-4 h-4" />
                <span>
                  Somar ao Consumo Diário · {MEAL_PERIOD_META[targetPeriodOverride].label} (+{draftTotals.kcal} kcal)
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
