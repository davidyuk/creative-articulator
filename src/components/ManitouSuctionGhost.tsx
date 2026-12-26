import { useEffect, useState } from 'react';

export interface SuctionFlight {
  id: number;
  text: string;
  from: DOMRect;
  to: DOMRect;
}

interface ManitouSuctionGhostProps {
  flight: SuctionFlight;
  onComplete: (id: number) => void;
}

/**
 * Animates a refined ghost of the active cube face being "drawn up / absorbed"
 * directly into the 3 numeric Manitou columns in the header.
 */
export function ManitouSuctionGhost({ flight, onComplete }: ManitouSuctionGhostProps) {
  const [flying, setFlying] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onComplete(flight.id);
      return;
    }

    const raf = requestAnimationFrame(() => {
      setFlying(true);
    });
    const timer = window.setTimeout(() => onComplete(flight.id), 620);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [flight.id, onComplete]);

  const fromCx = flight.from.left + flight.from.width / 2;
  const fromCy = flight.from.top + flight.from.height / 2;
  const toCx = flight.to.left + flight.to.width / 2;
  const toCy = flight.to.top + flight.to.height / 2;

  const dx = toCx - fromCx;
  const dy = toCy - fromCy;

  return (
    <div
      aria-hidden="true"
      className="fixed z-50 pointer-events-none rounded-2xl border border-[#e6d3ab]/60 bg-gradient-to-b from-[#252832]/95 to-[#171920]/95 p-6 shadow-[0_0_48px_rgba(214,195,156,0.38)] flex items-center justify-center overflow-hidden"
      style={{
        left: `${flight.from.left}px`,
        top: `${flight.from.top}px`,
        width: `${flight.from.width}px`,
        height: `${flight.from.height}px`,
        transformOrigin: 'center center',
        transform: flying
          ? `translate3d(${dx}px, ${dy}px, 0) perspective(700px) rotateX(24deg) scale(0.12)`
          : 'translate3d(0, 0, 0) perspective(700px) rotateX(0deg) scale(1)',
        opacity: flying ? 0 : 0.96,
        filter: flying ? 'blur(2px) brightness(1.35)' : 'blur(0px) brightness(1)',
        transition:
          'transform 590ms cubic-bezier(0.55, 0.03, 0.22, 1), opacity 590ms ease-in, filter 590ms ease-out',
      }}
    >
      <p className="font-literary text-lg sm:text-[1.25rem] leading-[1.52] text-[#f8efd7] line-clamp-5 text-center">
        {flight.text}
      </p>
    </div>
  );
}
