import React, { useEffect, useState } from 'react';
import { Timer, X } from 'lucide-react';

interface RestTimerProps {
  targetEndTime: number | null;
  onClear: () => void;
}

export const RestTimer: React.FC<RestTimerProps> = ({ targetEndTime, onClear }) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!targetEndTime) {
      setSecondsLeft(0);
      return;
    }

    const interval = setInterval(() => {
      const now = Date.now();
      const diff = Math.ceil((targetEndTime - now) / 1000);
      if (diff <= 0) {
        setSecondsLeft(0);
        clearInterval(interval);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([200, 100, 200, 100, 300]);
        }
      } else {
        setSecondsLeft(diff);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [targetEndTime]);

  if (!targetEndTime || secondsLeft <= 0) return null;

  return (
    <div
      onClick={onClear}
      className="fixed left-1/2 -translate-x-1/2 bottom-[88px] md:bottom-8 z-50 flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-[#c0261c] text-white border border-[#d9ac3c] shadow-2xl font-bold cursor-pointer hover:bg-[#a01f17] transition-all animate-bounce"
      title="Clique para fechar o cronômetro de descanso"
    >
      <Timer className="w-5 h-5 text-[#d9ac3c]" />
      <span className="text-sm md:text-base">
        ⏱ {secondsLeft}s de descanso
      </span>
      <X className="w-4 h-4 ml-1 opacity-70" />
    </div>
  );
};
