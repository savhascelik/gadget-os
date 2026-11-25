import { useEffect, useState } from 'react';

let lastNetworkEventState: boolean | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    lastNetworkEventState = true;
  });
  window.addEventListener('offline', () => {
    lastNetworkEventState = false;
  });
}

export function readNavigatorOnline(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (lastNetworkEventState !== null) {
    return lastNetworkEventState;
  }
  return typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
}

export function useNetworkOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(readNavigatorOnline);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    setIsOnline(readNavigatorOnline());
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
