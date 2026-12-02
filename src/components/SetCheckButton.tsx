import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';

interface SetCheckButtonProps {
  isDone: boolean;
  onToggle: () => void;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  celebrationLabel?: string;
}

export const SetCheckButton: React.FC<SetCheckButtonProps> = ({
  isDone,
  onToggle,
  ariaLabel = 'Marcar série como concluída',
  size = 'md',
  celebrationLabel = 'Feita!',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const prevDoneRef = useRef<boolean>(isDone);
  const [pulseId, setPulseId] = useState<number>(0);
  const [showSuccessBurst, setShowSuccessBurst] = useState<boolean>(false);

  useEffect(() => {
    const wasDone = prevDoneRef.current;
    prevDoneRef.current = isDone;

    if (!wasDone && isDone) {
      setPulseId((n) => n + 1);
      setShowSuccessBurst(true);
      const timer = window.setTimeout(() => {
        setShowSuccessBurst(false);
      }, 650);
      return () => window.clearTimeout(timer);
    }

    if (!isDone) {
      setShowSuccessBurst(false);
    }
  }, [isDone]);

  const sizeClasses =
    size === 'xl'
      ? 'w-14 h-14 text-xl'
      : size === 'lg'
      ? 'w-12 h-12 text-lg'
      : size === 'md'
      ? 'w-11 h-11 sm:w-10 sm:h-10 text-base'
      : 'w-9 h-9 text-sm';

  const iconSizeClasses =
    size === 'xl'
      ? 'w-7 h-7 stroke-[3.5]'
      : size === 'lg'
      ? 'w-6 h-6 stroke-[3]'
      : size === 'md'
      ? 'w-5 h-5 stroke-[2.5]'
      : 'w-4 h-4 stroke-[2.5]';

  return (
    <div className="relative inline-flex items-center justify-center flex-none">
      {/* Expanding golden/emerald ripple ring when newly marked */}
      <AnimatePresence>
        {showSuccessBurst && !prefersReducedMotion && (
          <>
            <motion.span
              key={`ring-${pulseId}`}
              initial={{ scale: 0.75, opacity: 0.85 }}
              animate={{ scale: 1.9, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#d9ac3c] bg-[#d9ac3c]/25"
            />
            <motion.span
              key={`badge-${pulseId}`}
              initial={{ opacity: 0, y: 4, scale: 0.75 }}
              animate={{ opacity: [0, 1, 1, 0], y: [-2, -16, -22, -26], scale: [0.8, 1.05, 1, 0.95] }}
              transition={{ duration: 0.62, ease: 'easeOut' }}
              aria-hidden="true"
              className="pointer-events-none absolute -top-2 z-20 px-1.5 py-0.5 rounded-md bg-emerald-500 text-[#071810] text-[10px] font-extrabold tracking-wide shadow-md whitespace-nowrap"
            >
              {celebrationLabel}
            </motion.span>
          </>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={onToggle}
        aria-label={ariaLabel}
        aria-pressed={isDone}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.86 }}
        animate={
          showSuccessBurst && !prefersReducedMotion
            ? {
                scale: [1, 1.24, 0.94, 1],
                boxShadow: [
                  '0 0 0px rgba(217, 172, 60, 0)',
                  '0 0 18px rgba(217, 172, 60, 0.85)',
                  '0 0 8px rgba(16, 185, 129, 0.45)',
                  '0 0 0px rgba(217, 172, 60, 0)',
                ],
              }
            : { scale: 1 }
        }
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className={`${sizeClasses} relative z-10 rounded-full flex items-center justify-center border font-bold cursor-pointer transition-colors duration-200 ${
          isDone
            ? 'bg-[#d9ac3c] text-black border-[#d9ac3c] shadow-[0_0_10px_rgba(217,172,60,0.35)]'
            : 'bg-transparent border-[#d9ac3c] text-[#d9ac3c] hover:bg-[#d9ac3c]/15'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {isDone ? (
            <motion.span
              key="done"
              initial={prefersReducedMotion ? false : { scale: 0, rotate: -35 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={prefersReducedMotion ? undefined : { scale: 0.5, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              className="flex items-center justify-center"
            >
              <Check className={`${iconSizeClasses} stroke-[3]`} />
            </motion.span>
          ) : (
            <motion.span
              key="pending"
              initial={prefersReducedMotion ? false : { scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { scale: 0.6, opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="flex items-center justify-center leading-none"
            >
              <span
                className={`rounded-full border-2 border-[#d9ac3c] ${
                  size === 'xl'
                    ? 'w-5 h-5'
                    : size === 'lg'
                    ? 'w-4 h-4'
                    : size === 'md'
                    ? 'w-3.5 h-3.5'
                    : 'w-3 h-3'
                }`}
              />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
};
