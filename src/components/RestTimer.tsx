import React, { useEffect, useRef, useState } from 'react';
import { Timer, X, Volume2, VolumeX } from 'lucide-react';
import { formatRestDuration } from '../utils/calc';

let sharedAudioCtx: AudioContext | null = null;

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

// Unlock iOS Safari / Android Chrome AudioContext synchronously on user tap
export const primeRestTimerAudio = () => {
  const ctx = getOrCreateAudioCtx();
  if (!ctx) return;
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
};

const playRestTimerChime = () => {
  const ctx = getOrCreateAudioCtx();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const notes = [659.25, 880, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {}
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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const soundEnabledRef = useRef<boolean>(true);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    if (!targetEndTime) {
      setSecondsLeft(0);
      return;
    }

    let alerted = false;
    const updateRemaining = () => {
      const diff = Math.ceil((targetEndTime - Date.now()) / 1000);
      if (diff <= 0) {
        setSecondsLeft(0);
        if (!alerted) {
          alerted = true;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            try {
              navigator.vibrate([200, 100, 200, 100, 300]);
            } catch {}
          }
          if (soundEnabledRef.current) {
            playRestTimerChime();
          }
        }
        return false;
      }
      setSecondsLeft(diff);
      return true;
    };

    if (!updateRemaining()) return;

    const interval = setInterval(() => {
      if (!updateRemaining()) {
        clearInterval(interval);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [targetEndTime]);

  if (!targetEndTime || secondsLeft <= 0) return null;

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-8 z-50 flex items-center gap-1 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 max-w-[calc(100vw-1rem)] rounded-full bg-[#1a0b0a]/95 backdrop-blur-md text-white border border-[#d9ac3c] shadow-2xl font-bold whitespace-nowrap"
      role="status"
      aria-live="polite"
    >
      <Timer className="w-4 h-4 text-[#d9ac3c] flex-none" />
      <span className="text-xs sm:text-sm tabular-nums text-[#f2e8d2] px-1">
        Descanso · <strong className="text-[#d9ac3c]">{formatRestDuration(secondsLeft)}</strong>
      </span>
      {onAdjustSeconds && (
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
        }}
        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full bg-[#2a1311] border border-[#3b1b18] hover:border-[#d9ac3c] text-[#d9ac3c] cursor-pointer"
        title={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro'}
        aria-label={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro'}
      >
        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-[#ab9a86]" />}
      </button>
      <button
        type="button"
        onClick={onClear}
        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full bg-[#c0261c] hover:bg-[#a01f17] text-white cursor-pointer"
        title="Fechar cronômetro de descanso"
        aria-label="Fechar cronômetro de descanso"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
