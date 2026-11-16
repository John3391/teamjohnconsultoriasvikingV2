import React, { useState, useEffect } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-xl bg-[#2a1210]/95 border border-[#c0261c] text-[#f2e8d2] text-xs font-semibold flex items-center gap-2 shadow-xl backdrop-blur-md max-w-[calc(100vw-2rem)]"
    >
      <WifiOff className="w-4 h-4 text-[#f87171] shrink-0" />
      <span className="truncate">
        Modo offline — exibindo treinos salvos no aparelho
      </span>
    </div>
  );
};
