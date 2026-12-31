import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  brandName?: string;
  androidApkUrl?: string;
  compact?: boolean;
}

export function PWAInstallButton({ brandName = 'DTI MUSIC', androidApkUrl = '', compact = false }: PWAInstallButtonProps) {
  const { canNativeInstall, isInstalled, isIOS, isAndroid, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  const safeApkUrl = /^https:\/\/.+/.test((androidApkUrl || '').trim()) ? androidApkUrl.trim() : '';

  if (isInstalled && !(isAndroid && safeApkUrl)) return null;

  const handleClick = async () => {
    if (isAndroid && safeApkUrl) {
      setGuideOpen(true);
      return;
    }
    if (!isIOS && canNativeInstall) {
      const outcome = await promptInstall();
      if (outcome !== 'unavailable') return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={isAndroid && safeApkUrl ? `Télécharger l’app Android ${brandName}` : `Installer ${brandName}`}
        aria-label={`Télécharger ou installer l’application ${brandName}`}
        className={
          compact
            ? 'min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors shrink-0'
            : 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
        {!compact && <span className="hidden md:inline">Installer</span>}
      </button>

      {guideOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Smartphone className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
                <h2 className="text-base font-bold text-[var(--text-primary)] truncate">
                  {isIOS ? `${brandName} sur iPhone` : `Application ${brandName}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Fermer"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                <p>
                  Sur iPhone / iPad, la plateforme s’utilise directement sur cette <strong>version Web</strong> (aucun fichier APK requis).
                </p>
                <p className="text-[var(--text-muted)]">Optionnel — pour ajouter le raccourci sur l’écran d’accueil :</p>
                <ol className="list-decimal list-inside space-y-1.5 text-[var(--text-muted)]">
                  <li>
                    Appuyez sur <Share className="inline w-3.5 h-3.5 text-[var(--accent-text)] mx-0.5" /> <strong>Partager</strong> dans Safari.
                  </li>
                  <li>
                    Choisissez <strong>Sur l’écran d’accueil</strong>.
                  </li>
                  <li>
                    Appuyez sur <strong>Ajouter</strong>.
                  </li>
                </ol>
              </div>
            ) : isAndroid && safeApkUrl ? (
              <div className="space-y-3 text-xs text-[var(--text-secondary)] leading-relaxed">
                <p>
                  Téléchargez l’application Android officielle <strong>{brandName}</strong> connectée à la même base de données que le site Web :
                </p>
                <a
                  href={safeApkUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setGuideOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  Télécharger l’APK Android
                </a>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Une fois le téléchargement terminé, ouvrez le fichier pour installer l’application.
                </p>
                {canNativeInstall && (
                  <button
                    type="button"
                    onClick={async () => {
                      await promptInstall();
                      setGuideOpen(false);
                    }}
                    className="w-full py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-medium transition-colors"
                  >
                    Ou installer l’accès rapide Web
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                <p>Pour ajouter {brandName} avec son logo sur votre écran d’accueil :</p>
                <ol className="list-decimal list-inside space-y-1.5 text-[var(--text-muted)]">
                  <li>Ouvrez le menu <strong>⋮</strong> de votre navigateur (Chrome, Edge ou Android).</li>
                  <li>Appuyez sur <strong>Installer l’application</strong> ou <strong>Ajouter à l’écran d’accueil</strong>.</li>
                </ol>
                {safeApkUrl && (
                  <a
                    href={safeApkUrl}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    Télécharger l’APK Android
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--text-primary)] text-xs font-semibold transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
}
