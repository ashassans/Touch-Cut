import {Download, X} from 'lucide-react';
import React, {useState} from 'react';
import {usePWAInstall} from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install TOUCH CUT as a desktop/offline app"
        className="flex items-center gap-1.5 rounded-lg border border-[#2E3145] bg-[#181922] px-3 py-1.5 text-xs font-medium text-[#F3F4F8] hover:border-[#6D5DFB] hover:bg-[#1F212D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[#7E6FFF]" />
        {compact ? 'Install' : 'Install App'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-lg border border-[#2E3145] bg-[#181922] px-3 py-1.5 text-xs font-medium text-[#F3F4F8] hover:border-[#6D5DFB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#7E6FFF]" />
          Install App
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#262836] bg-[#12131A] p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#F3F4F8]">Install TOUCH CUT</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-md p-1 text-[#989CB0] hover:bg-[#1F212D] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[#989CB0] leading-relaxed">
                1. Tap the <strong className="text-[#F3F4F8]">Share</strong> button in Safari.
                <br />
                2. Scroll down and choose <strong className="text-[#F3F4F8]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#6D5DFB] py-2 text-sm font-medium text-white hover:bg-[#7E6FFF] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
