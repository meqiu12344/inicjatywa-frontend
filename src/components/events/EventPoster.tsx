'use client';

import Image, { type ImageLoaderProps } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';

interface EventPosterProps {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
}

// Tylko zwykłe, publiczne adresy plakatów. Nie zmieniaj podpisanych ani już przekształconych URL.
export function posterLoader(src: string) {
  if (!/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/v\d+\/[^?#]+$/.test(src)) return undefined;
  return ({ src, width }: ImageLoaderProps) =>
    src.replace('/image/upload/', '/image/upload/w_' + width + ',c_limit,q_auto:good,f_auto/');
}

/**
 * Plakat w całości. Tło i przód korzystają z tego samego wariantu, żeby nie pobierać go dwa razy.
 * Wymiary rezerwuje rodzic z relative i overflow-hidden, także przed pobraniem grafiki.
 */
export function EventPoster({ src, alt, sizes, className }: EventPosterProps) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState<string>();
  const loader = failed === src ? undefined : posterLoader(src);

  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setNear(true);
    }, { rootMargin: '160px' });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const image = { src, sizes, loader, fill: true, loading: 'lazy' as const };
  return (
    <span ref={box} className="absolute inset-0" data-event-poster>
      {near ? (
        <>
          <Image {...image} alt="" aria-hidden className="object-cover scale-125 blur-xl brightness-90" />
          <Image {...image} alt={alt} className={clsx('object-contain', className)}
            onError={loader ? () => setFailed(src) : undefined} />
        </>
      ) : (
        <noscript>
          <Image {...image} alt={alt} className={clsx('object-contain', className)} />
        </noscript>
      )}
    </span>
  );
}
