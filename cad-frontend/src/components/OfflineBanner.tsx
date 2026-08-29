/**
 * Global offline indicator — shows a fixed banner while the browser is
 * offline so users know why actions are failing, and confirms briefly
 * when the connection comes back.
 */
import { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

export function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    const handleOffline = () => {
      setOffline(true);
      setJustReconnected(false);
    };
    const handleOnline = () => {
      setOffline(false);
      setJustReconnected(true);
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => setJustReconnected(false), 3000);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      clearTimeout(reconnectTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (!offline && !justReconnected) return null;

  return (
    <div
      className={`fixed top-0 left-0 right-0 z-[200] px-4 py-2 text-center text-xs font-medium flex items-center justify-center gap-2 ${
        offline
          ? 'bg-[var(--error)] text-white'
          : 'bg-[var(--success)] text-[var(--bg-root)]'
      }`}
      role="status"
    >
      {offline ? (
        <>
          <WifiOff className="w-3.5 h-3.5" />
          You&apos;re offline — generation, saving, and account actions won&apos;t work until the connection is back.
        </>
      ) : (
        <>
          <Wifi className="w-3.5 h-3.5" />
          Back online.
        </>
      )}
    </div>
  );
}
