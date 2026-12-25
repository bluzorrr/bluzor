import React from 'react';
import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '@/src/hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600/95 backdrop-blur-sm border border-amber-400/40 px-3 py-1.5 text-xs font-mono font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached portfolio data shown.</span>
    </div>
  );
};
