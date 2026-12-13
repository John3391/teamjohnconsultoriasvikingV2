import React, { useEffect, useRef, useState } from 'react';
import { Timer, X, Volume2, VolumeX } from 'lucide-react';
import { formatRestDuration } from '../utils/calc';

const REST_TIMER_SOUND_STORAGE_KEY = 'jc_rest_timer_sound_enabled';

let sharedAudioCtx: AudioContext | null = null;
let sharedFallbackAudio: HTMLAudioElement | null = null;
let cachedAlertWavUrl: string | null = null;

const getOrCreateAudioCtx = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
};

const buildAlertWavDataUrl = (): string => {
  if (cachedAlertWavUrl) return cachedAlertWavUrl;

  const sampleRate = 22050;
  const beeps = [
    { freq: 880, startSec: 0.0, durSec: 0.16 },
    { freq: 880, startSec: 0.24, durSec: 0.16 },
    { freq: 1174.66, startSec: 0.48, durSec: 0.22 },
    { freq: 1318.51, startSec: 0.76, durSec: 0.34 },
  ];
  const totalSec = 1.15;
  const numSamples = Math.floor(sampleRate * totalSec);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    let sample = 0;
    for (const beep of beeps) {
      if (t >= beep.startSec && t <= beep.startSec + beep.durSec) {
        const localT = t - beep.startSec;
        const fadeIn = Math.min(1, localT / 0.01);
        const fadeOut = Math.min(1, (beep.durSec - localT) / 0.025);
        const env = Math.max(0, Math.min(fadeIn, fadeOut));
        const fundamental = Math.sin(2 * Math.PI * beep.freq * localT);
        const harmonic = 0.35 * Math.sin(2 * Math.PI * beep.freq * 2 * localT);
        sample += (fundamental + harmonic) * 0.55 * env;
      }
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  cachedAlertWavUrl = `data:audio/wav;base64,${btoa(binary)}`;
  return cachedAlertWavUrl;
};

const getOrCreateFallbackAudio = (): HTMLAudioElement | null => {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedFallbackAudio) {
    try {
      const el = new Audio(buildAlertWavDataUrl());
      el.preload = 'auto';
      sharedFallbackAudio = el;
    } catch {
      return null;
    }
  }
  return sharedFallbackAudio;
};

// Unlock iOS Safari / Android Chrome AudioContext & HTMLAudio synchronously on user tap
export const primeRestTimerAudio = () => {
  const ctx = getOrCreateAudioCtx();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.01);
    } catch {}
  }

  const fallback = getOrCreateFallbackAudio();
  if (fallback) {
    try {
      fallback.muted = true;
      fallback.currentTime = 0;
      const playPromise = fallback.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            fallback.pause();
            fallback.currentTime = 0;
            fallback.muted = false;
          })
          .catch(() => {
            fallback.muted = false;
          });
      } else {
        fallback.pause();
        fallback.currentTime = 0;
        fallback.muted = false;
      }
    } catch {
      fallback.muted = false;
    }
  }
};

const playFallbackWavAlert = () => {
  const fallback = getOrCreateFallbackAudio();
  if (!fallback) return;
  try {
    fallback.muted = false;
    fallback.volume = 1;
    fallback.currentTime = 0;
    void fallback.play().catch(() => {});
  } catch {}
};

const playRestTimerChime = async () => {
  const ctx = getOrCreateAudioCtx();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        const beeps = [
          { freq: 880, offset: 0.0, duration: 0.16 },
          { freq: 880, offset: 0.24, duration: 0.16 },
          { freq: 1174.66, offset: 0.48, duration: 0.22 },
          { freq: 1318.51, offset: 0.76, duration: 0.34 },
        ];
        const now = ctx.currentTime + 0.02;
        beeps.forEach(({ freq, offset, duration }) => {
          const oscMain = ctx.createOscillator();
          const oscHarmonic = ctx.createOscillator();
          const gain = ctx.createGain();

          oscMain.type = 'triangle';
          oscMain.frequency.setValueAtTime(freq, now + offset);

          oscHarmonic.type = 'sine';
          oscHarmonic.frequency.setValueAtTime(freq * 2, now + offset);

          gain.gain.setValueAtTime(0.001, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.42, now + offset + 0.015);
          gain.gain.setValueAtTime(0.38, now + offset + Math.max(0.02, duration - 0.04));
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);

          oscMain.connect(gain);
          oscHarmonic.connect(gain);
          gain.connect(ctx.destination);

          oscMain.start(now + offset);
          oscHarmonic.start(now + offset);
          oscMain.stop(now + offset + duration + 0.02);
          oscHarmonic.stop(now + offset + duration + 0.02);
        });
        return;
      }
    } catch {
      // Fallback to WAV audio element below
    }
  }

  playFallbackWavAlert();
};

interface RestTimerProps {
  targetEndTime: number | null;
  onClear: () => void;
  onAdjustSeconds?: (deltaSeconds: number) => void;
}

export const RestTimer: React.FC<RestTimerProps> = ({
  targetEndTime,
  onClear,
  onAdjustSeconds,
}) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [isFinishedAlert, setIsFinishedAlert] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(REST_TIMER_SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const onClearRef = useRef(onClear);
  onClearRef.current = onClear;

  useEffect(() => {
    if (!targetEndTime) {
      setSecondsLeft(0);
      setIsFinishedAlert(false);
      return;
    }

    setIsFinishedAlert(false);
    let alerted = false;
    let dismissTimer: number | null = null;

    const triggerFinishAlert = () => {
      if (alerted) return;
      alerted = true;
      setSecondsLeft(0);
      setIsFinishedAlert(true);

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate([250, 100, 250, 100, 400]);
        } catch {}
      }
      if (soundEnabledRef.current) {
        void playRestTimerChime();
      }

      dismissTimer = window.setTimeout(() => {
        setIsFinishedAlert(false);
        onClearRef.current();
      }, 4200);
    };

    const updateRemaining = () => {
      const diff = Math.ceil((targetEndTime - Date.now()) / 1000);
      if (diff <= 0) {
        triggerFinishAlert();
        return false;
      }
      setSecondsLeft(diff);
      return true;
    };

    if (!updateRemaining()) {
      return () => {
        if (dismissTimer !== null) window.clearTimeout(dismissTimer);
      };
    }

    const interval = window.setInterval(() => {
      if (!updateRemaining()) {
        window.clearInterval(interval);
      }
    }, 250);

    const handleWakeCheck = () => {
      if (!updateRemaining()) {
        window.clearInterval(interval);
      }
    };

    window.addEventListener('focus', handleWakeCheck);
    document.addEventListener('visibilitychange', handleWakeCheck);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleWakeCheck);
      document.removeEventListener('visibilitychange', handleWakeCheck);
      if (dismissTimer !== null) {
        window.clearTimeout(dismissTimer);
      }
    };
  }, [targetEndTime]);

  if (!targetEndTime || (secondsLeft <= 0 && !isFinishedAlert)) return null;

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-8 z-[60] flex items-center gap-1 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 max-w-[calc(100vw-1rem)] rounded-full backdrop-blur-md text-white shadow-2xl font-bold whitespace-nowrap transition-colors ${
        isFinishedAlert
          ? 'bg-[#2a1408]/95 border-2 border-[#34d399] animate-pulse'
          : 'bg-[#1a0b0a]/95 border border-[#d9ac3c]'
      }`}
      role="status"
      aria-live="polite"
    >
      <Timer
        className={`w-4 h-4 flex-none ${isFinishedAlert ? 'text-[#34d399]' : 'text-[#d9ac3c]'}`}
      />
      <span className="text-xs sm:text-sm tabular-nums text-[#f2e8d2] px-1">
        {isFinishedAlert ? (
          <strong className="text-[#34d399]">Descanso finalizado!</strong>
        ) : (
          <>
            Descanso · <strong className="text-[#d9ac3c]">{formatRestDuration(secondsLeft)}</strong>
          </>
        )}
      </span>
      {onAdjustSeconds && !isFinishedAlert && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              primeRestTimerAudio();
              onAdjustSeconds(-15);
            }}
            className="min-h-[34px] px-2 rounded-full bg-[#2a1311] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-bold text-[#f2e8d2] tabular-nums cursor-pointer"
            title="Diminuir 15 segundos"
          >
            −15s
          </button>
          <button
            type="button"
            onClick={() => {
              primeRestTimerAudio();
              onAdjustSeconds(15);
            }}
            className="min-h-[34px] px-2 rounded-full bg-[#2a1311] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-bold text-[#d9ac3c] tabular-nums cursor-pointer"
            title="Adicionar 15 segundos"
          >
            +15s
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          const next = !soundEnabled;
          if (next) primeRestTimerAudio();
          setSoundEnabled(next);
          try {
            window.localStorage.setItem(REST_TIMER_SOUND_STORAGE_KEY, String(next));
          } catch {}
        }}
        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full bg-[#2a1311] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] cursor-pointer"
        title={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro'}
        aria-label={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro'}
      >
        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[#ab9a86]" />}
      </button>
      <button
        type="button"
        onClick={() => {
          setIsFinishedAlert(false);
          onClear();
        }}
        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full bg-[#c0261c] hover:bg-[#a01f17] text-white cursor-pointer"
        title="Fechar cronômetro de descanso"
        aria-label="Fechar cronômetro de descanso"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
