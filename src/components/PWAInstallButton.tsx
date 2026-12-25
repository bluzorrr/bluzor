import React, {useState} from 'react';
import {Download, MonitorSmartphone, PlusSquare, Share, X} from 'lucide-react';
import {usePWAInstall} from '@/src/hooks/usePWAInstall';

type PWAInstallButtonProps = {
  variant?: 'header' | 'menu' | 'hero' | 'footer';
};

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({variant = 'header'}) => {
  const {isInstallable, isInstalled, isIOS, isAndroid, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'menu'
      ? 'w-full flex items-center justify-between py-3 text-left text-crimson-400 hover:text-crimson-300 transition-colors cursor-pointer'
      : variant === 'hero'
        ? 'w-full sm:w-auto justify-center inline-flex items-center gap-2 px-5 py-3.5 rounded-lg bg-surface hover:bg-elevated border border-white/10 hover:border-crimson-500/40 text-zinc-200 font-semibold text-sm transition-all duration-300 hover:-translate-y-0.5 active:scale-95 cursor-pointer'
        : variant === 'footer'
          ? 'inline-flex items-center gap-1.5 text-crimson-400 hover:text-crimson-300 transition-colors cursor-pointer'
          : 'inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-surface/80 hover:bg-elevated border border-crimson-500/35 hover:border-crimson-500/70 text-xs font-mono text-zinc-100 transition-all active:scale-95 shrink-0 cursor-pointer';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={buttonClasses}
        title="Download & install Bluzor app on phone or PC"
        aria-label="Download Bluzor app"
      >
        {variant === 'menu' ? (
          <>
            <span className="inline-flex items-center gap-2 font-medium">
              <Download className="w-4 h-4" />
              <span>Download App (Phone / PC)</span>
            </span>
            <MonitorSmartphone className="w-4 h-4 opacity-80" />
          </>
        ) : variant === 'hero' ? (
          <>
            <Download className="w-4 h-4 text-crimson-400" />
            <span>Download App</span>
          </>
        ) : variant === 'footer' ? (
          <>
            <Download className="w-3.5 h-3.5" />
            <span>DOWNLOAD APP</span>
          </>
        ) : (
          <>
            <Download className="w-3.5 h-3.5 text-crimson-400" />
            <span className="hidden lg:inline">Install</span>
          </>
        )}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-white/15 p-6 shadow-2xl text-zinc-200"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Bluzor app icon"
                  className="w-11 h-11 object-contain drop-shadow-md"
                />
                <div>
                  <h3 id="pwa-install-title" className="font-display font-bold text-lg text-white leading-tight">
                    Install Bluzor App
                  </h3>
                  <p className="font-mono text-[11px] text-crimson-400">
                    Phone &amp; Desktop Ready
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-5 space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400 text-xs font-mono uppercase tracking-wider">
                  iPhone / iPad (Safari)
                </p>
                <div className="flex items-start gap-3 p-3 rounded-xl bg-base/80 border border-white/10">
                  <Share className="w-4 h-4 text-crimson-400 shrink-0 mt-0.5" />
                  <span>
                    1. Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-xl bg-base/80 border border-white/10">
                  <PlusSquare className="w-4 h-4 text-crimson-400 shrink-0 mt-0.5" />
                  <span>
                    2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>, then tap <strong className="text-white">Add</strong>.
                  </span>
                </div>
              </div>
            ) : isAndroid ? (
              <div className="mt-5 space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400 text-xs font-mono uppercase tracking-wider">
                  Android (Chrome / Edge)
                </p>
                <div className="p-3 rounded-xl bg-base/80 border border-white/10">
                  1. Open this app directly in its own browser tab if you are viewing a preview.
                </div>
                <div className="p-3 rounded-xl bg-base/80 border border-white/10">
                  2. Tap the browser menu (<strong className="text-white">⋮</strong>) and choose <strong className="text-white">Install app</strong> or <strong className="text-white">Add to Home screen</strong>.
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400 text-xs font-mono uppercase tracking-wider">
                  Desktop (Chrome / Edge / Safari)
                </p>
                <div className="p-3 rounded-xl bg-base/80 border border-white/10">
                  <strong className="text-white">Chrome / Edge:</strong> Open this URL directly in a browser tab and click the <strong className="text-white">Install</strong> icon in the address bar (or menu → <em>Cast, save, and share</em> → <em>Install page as app</em>).
                </div>
                <div className="p-3 rounded-xl bg-base/80 border border-white/10">
                  <strong className="text-white">Mac Safari:</strong> Click <strong className="text-white">File → Add to Dock</strong>.
                </div>
                <div className="p-3 rounded-xl bg-base/80 border border-white/10">
                  <strong className="text-white">Phone:</strong> On iPhone use Safari Share → <em>Add to Home Screen</em>. On Android use Chrome menu → <em>Install app</em>.
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl bg-crimson-600 hover:bg-crimson-500 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
