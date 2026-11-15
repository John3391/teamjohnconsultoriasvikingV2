import React, { useEffect, useState } from 'react';
import { Timer, X } from 'lucide-react';
import { formatRestDuration } from '../utils/calc';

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

  useEffect(() => {
    if (!targetEndTime) {
      setSecondsLeft(0);
      return;
    }

    const updateRemaining = () => {
      const diff = Math.ceil((targetEndTime - Date.now()) / 1000);
      if (diff <= 0) {
        setSecondsLeft(0);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([200, 100, 200, 100, 300]);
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
      className="fixed left-1/2 -translate-x-1/2 bottom-[88px] md:bottom-8 z-50 flex items-center gap-1.5 sm:gap-2 px-3 py-2 rounded-full bg-[#1a0b0a] text-white border border-[#d9ac3c] shadow-2xl font-bold whitespace-nowrap"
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
            onClick={() => onAdjustSeconds(-15)}
            className="min-h-[32px] px-2 rounded-full bg-[#2a1311] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-bold text-[#f2e8d2] tabular-nums cursor-pointer"
            title="Diminuir 15 segundos"
          >
            −15s
          </button>
          <button
            type="button"
            onClick={() => onAdjustSeconds(15)}
            className="min-h-[32px] px-2 rounded-full bg-[#2a1311] border border-[#3b1b18] hover:border-[#d9ac3c] text-[11px] font-bold text-[#d9ac3c] tabular-nums cursor-pointer"
            title="Adicionar 15 segundos"
          >
            +15s
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={onClear}
        className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-full bg-[#c0261c] hover:bg-[#a01f17] text-white cursor-pointer"
        title="Fechar cronômetro de descanso"
        aria-label="Fechar cronômetro de descanso"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
