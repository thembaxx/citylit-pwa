import { ImageSquare } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { LANDMARK_PHOTOS } from '../../data/landmarkPhotos';

const LOADED_URLS = new Set<string>();
const HAS_OBSERVER = typeof IntersectionObserver !== 'undefined';

function useInViewport(enabled: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(!HAS_OBSERVER);

  useEffect(() => {
    if (!enabled || visible || !HAS_OBSERVER) return;
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, visible]);

  return { ref, visible };
}

function usePhotoStatus(src: string) {
  const cached = LOADED_URLS.has(src);
  const { ref, visible } = useInViewport(Boolean(src) && !cached);
  const [loadedSrc, setLoadedSrc] = useState('');
  const [failedSrc, setFailedSrc] = useState('');

  const failed = !src || failedSrc === src;
  const loaded = !failed && (cached || loadedSrc === src);
  const renderImg = !failed && (cached || visible);

  const markLoaded = () => {
    LOADED_URLS.add(src);
    setLoadedSrc(src);
  };
  const markFailed = () => setFailedSrc(src);

  return { ref, failed, loaded, renderImg, markLoaded, markFailed };
}

function ThumbPlaceholder({ failed, iconSize }: { failed: boolean; iconSize: number }) {
  if (failed) {
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center bg-[#181c27] text-[#a9a69e]/45"
      >
        <ImageSquare size={iconSize} weight="duotone" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="absolute inset-0 shimmer-bg flex items-center justify-center"
    >
      <span className="h-5 w-5 rounded-full border border-white/15 border-t-[#e8b04a]/75 animate-spin motion-reduce:hidden" />
    </span>
  );
}

interface LandmarkPhotoThumbProps {
  name: string;
  /** Empty string marks decorative images where adjacent text names the place. */
  alt?: string;
  className?: string;
  imgClassName?: string;
  iconSize?: number;
}

/**
 * Lazy-loaded real photograph thumbnail for landmark search results.
 * Defers image requests until the card approaches the viewport, shows a
 * shimmer placeholder while loading, and caches loaded URLs in memory so
 * reopening search or switching between Grid and Eras renders instantly.
 */
export function LandmarkPhotoThumb({
  name,
  alt = name,
  className = '',
  imgClassName = '',
  iconSize = 22,
}: LandmarkPhotoThumbProps) {
  const photo = LANDMARK_PHOTOS[name];
  const src = photo ? photo.src : '';
  const { ref, failed, loaded, renderImg, markLoaded, markFailed } = usePhotoStatus(src);
  const opacityClass = loaded ? 'opacity-100' : 'opacity-0';

  return (
    <span
      ref={ref}
      aria-busy={loaded || failed ? undefined : 'true'}
      className={`relative block overflow-hidden bg-[#141721] ${className}`}
    >
      {!loaded && <ThumbPlaceholder failed={failed} iconSize={iconSize} />}
      {renderImg && (
        <img
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0 && !loaded) markLoaded();
          }}
          src={src}
          alt={alt}
          width={photo.w}
          height={photo.h}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={markLoaded}
          onError={markFailed}
          className={`block h-full w-full object-cover transition-[opacity,transform] duration-300 ease-out ${opacityClass} ${imgClassName}`}
        />
      )}
    </span>
  );
}
