import { useCallback, useEffect, useRef, useState } from 'react';

/** Whole-second countdown used for OTP resend cooldowns. */
export function useCountdown(): [number, (seconds: number) => void] {
  const [remaining, setRemaining] = useState(0);
  const endRef = useRef(0);

  const start = useCallback((seconds: number) => {
    endRef.current = Date.now() + seconds * 1000;
    setRemaining(seconds);
  }, []);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endRef.current - Date.now()) / 1000));
      setRemaining(left);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [remaining > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return [remaining, start];
}
