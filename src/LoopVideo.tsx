import { useEffect, useRef } from 'react';

const STILL = matchMedia('(prefers-reduced-motion: reduce)');

// Filmed by render/film.py. Nothing but the poster loads until the tile comes near the screen, and only tiles on screen play.
export function LoopVideo({ name, eager }: { name: string; eager?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current!;
    if (STILL.matches) return;
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => {}); // autoplay can be refused, for example in battery saver: the poster stays
      else v.pause();
    }, { rootMargin: '80px' });
    near.observe(v);
    return () => near.disconnect();
  }, [name]);

  return (
    <video ref={ref} className="loop" muted loop playsInline preload={eager ? 'auto' : 'none'} poster={`/loops/${name}.webp`} aria-hidden="true" key={name}>
      <source src={`/loops/${name}.webm`} type="video/webm" />
      <source src={`/loops/${name}.mp4`} type="video/mp4" />
    </video>
  );
}
