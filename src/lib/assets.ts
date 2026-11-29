import coverAfro from '../assets/images/dti_cover_afro_1795960016340.jpg';
import coverDrill from '../assets/images/dti_cover_drill_1795960016726.jpg';
import coverRnb from '../assets/images/dti_cover_rnb_1795960016908.jpg';
import eventShowcase from '../assets/images/dti_event_showcase_1795960017501.jpg';
import heroStudio from '../assets/images/dti_hero_studio_1795960016578.jpg';
import mediaEditorial from '../assets/images/dti_media_editorial_1795960018132.jpg';

export const STUDIO_ASSETS = {
  coverAfro,
  coverDrill,
  coverRnb,
  eventShowcase,
  heroStudio,
  mediaEditorial,
} as const;

const LEGACY_PATH_MAP: Record<string, string> = {
  '/src/assets/images/dti_cover_afro_1795960016340.jpg': coverAfro,
  '/src/assets/images/dti_cover_drill_1795960016726.jpg': coverDrill,
  '/src/assets/images/dti_cover_rnb_1795960016908.jpg': coverRnb,
  '/src/assets/images/dti_event_showcase_1795960017501.jpg': eventShowcase,
  '/src/assets/images/dti_hero_studio_1795960016578.jpg': heroStudio,
  '/src/assets/images/dti_media_editorial_1795960018132.jpg': mediaEditorial,
};

export function resolveAssetUrl(url?: string, fallback: string = coverAfro): string {
  if (!url || !url.trim()) return fallback;
  const trimmed = url.trim();
  if (LEGACY_PATH_MAP[trimmed]) return LEGACY_PATH_MAP[trimmed];
  if (trimmed.startsWith('/src/assets/')) {
    return `${import.meta.env.BASE_URL}${trimmed.replace(/^\//, '')}`;
  }
  return trimmed;
}
