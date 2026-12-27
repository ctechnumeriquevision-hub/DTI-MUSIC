import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { isSafeImageUrl } from '../lib/imageUpload';
import { HeroSlide, HeroSlideTarget } from '../types/dti';

interface HeroCarouselProps {
  slides: HeroSlide[];
  brandName?: string;
  onAction: (target: HeroSlideTarget) => void;
}

const DEFAULT_EDITORIAL_BACKDROPS = [
  'bg-gradient-to-br from-[#16161c] via-[#1b1418] to-[#0f1014]',
  'bg-gradient-to-br from-[#12161c] via-[#1a1820] to-[#111014]',
  'bg-gradient-to-br from-[#191416] via-[#18161b] to-[#101216]',
];

export function HeroCarousel({
  slides,
  brandName = 'DTI MUSIC',
  onAction,
}: HeroCarouselProps) {
  const displaySlides = useMemo<HeroSlide[]>(() => {
    const active = slides
      .filter((s) => s.active !== false && s.title?.trim())
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    if (active.length > 0) return active;

    return [
      {
        id: 'default-slide-1',
        title: `${brandName} — La plateforme des talents indépendants`,
        subtitle:
          'Publiez vos morceaux, partagez vos clips YouTube et faites découvrir votre univers à la communauté Les Dominants.',
        ctaLabel: 'Voir les clips',
        ctaTarget: 'clips',
        order: 0,
        active: true,
      },
      {
        id: 'default-slide-2',
        title: 'Gagnez des points de visionnage réels',
        subtitle:
          'Regardez un clip pendant 40 secondes pour obtenir 1 point et propulser vos propres vidéos YouTube.',
        ctaLabel: 'Explorer les campagnes',
        ctaTarget: 'clips',
        order: 1,
        active: true,
      },
      {
        id: 'default-slide-3',
        title: 'Collaborez et suivez vos artistes préférés',
        subtitle:
          'Rejoignez des projets musicaux, échangez avec la communauté et développez votre réseau artistique.',
        ctaLabel: 'Découvrir les projets',
        ctaTarget: 'projects',
        order: 2,
        active: true,
      },
    ];
  }, [slides, brandName]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeIndex = displaySlides.length > 0 ? index % displaySlides.length : 0;

  useEffect(() => {
    if (paused || displaySlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % displaySlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, displaySlides.length]);

  const goPrev = () => {
    setIndex((prev) => (prev - 1 + displaySlides.length) % displaySlides.length);
  };

  const goNext = () => {
    setIndex((prev) => (prev + 1) % displaySlides.length);
  };

  if (displaySlides.length === 0) return null;

  return (
    <section
      aria-label="Annonces et affiches DTI MUSIC"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      className="relative rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[#121218] select-none"
    >
      <div className="relative aspect-[16/9] sm:aspect-[21/7] max-h-[340px] w-full overflow-hidden">
        {displaySlides.map((slide, idx) => {
          const isActive = idx === safeIndex;
          const validImg =
            slide.imageUrl && isSafeImageUrl(slide.imageUrl, 180000) ? slide.imageUrl : '';
          const backdropClass =
            DEFAULT_EDITORIAL_BACKDROPS[idx % DEFAULT_EDITORIAL_BACKDROPS.length];

          return (
            <div
              key={slide.id}
              aria-hidden={!isActive}
              className={`absolute inset-0 transition-opacity duration-500 ease-out ${
                isActive ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none z-0'
              } ${backdropClass}`}
            >
              {validImg ? (
                <>
                  <img
                    src={validImg}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15 sm:bg-gradient-to-r sm:from-black/85 sm:via-black/50 sm:to-black/15" />
                </>
              ) : (
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(220,38,38,0.16),transparent_48%)]" />
              )}

              <div className="relative z-10 h-full flex flex-col justify-end sm:justify-center p-5 sm:p-8 lg:px-12 pb-10 sm:pb-8 max-w-2xl">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-white/70 mb-1.5 sm:mb-2">
                  {brandName} · Annonce {String(idx + 1).padStart(2, '0')}
                </p>
                <h1 className="text-lg sm:text-2xl lg:text-3xl font-display font-bold tracking-tight text-white leading-tight line-clamp-2">
                  {slide.title}
                </h1>
                {slide.subtitle && (
                  <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-white/80 leading-relaxed line-clamp-2 max-w-xl">
                    {slide.subtitle}
                  </p>
                )}
                {slide.ctaLabel && slide.ctaTarget && (
                  <div className="mt-3 sm:mt-4">
                    <button
                      type="button"
                      onClick={() => onAction(slide.ctaTarget || 'discovery')}
                      className="inline-flex items-center px-4 py-2 rounded-xl bg-white text-[#111115] hover:bg-white/90 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      {slide.ctaLabel}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {displaySlides.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Affiche précédente"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 border border-white/15 text-white items-center justify-center transition-colors backdrop-blur-sm"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Affiche suivante"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/70 border border-white/15 text-white items-center justify-center transition-colors backdrop-blur-sm"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
              {displaySlides.map((s, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Aller à l’affiche ${idx + 1}`}
                    onClick={() => setIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      active ? 'w-6 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/75'
                    }`}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
