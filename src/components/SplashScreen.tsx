import { useEffect, useRef } from 'react';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const duration = prefersReduced ? 450 : 980;
    const timer = window.setTimeout(finish, duration);

    const onKeyDown = () => finish();
    window.addEventListener('keydown', onKeyDown, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="presentation"
      onClick={finish}
      className="fixed inset-0 z-50 flex cursor-pointer select-none items-center justify-center bg-[#0c0d10] studio-backdrop"
      aria-label="MACOSOFT"
    >
      <div className="macosoft-splash-word text-center font-light uppercase text-[#efede7]/85 text-2xl sm:text-4xl tracking-[0.34em]">
        MACOSOFT
      </div>
    </div>
  );
}
