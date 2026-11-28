import React, {useState} from 'react';
import {Download, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#2451B7] text-white text-[12px] font-medium hover:bg-[#1E449C] active:scale-[0.98] transition-all whitespace-nowrap shrink-0'
            : 'w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#2451B7] text-white text-[13px] font-medium hover:bg-[#1E449C] active:scale-[0.98] transition-all whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install Noty on Device'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[12px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0'
              : 'w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[13px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap'
          }
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{compact ? 'Install' : 'Add to Home Screen'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#171C26] p-5 shadow-xl border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                  Add Noty to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="h-8 w-8 -mr-1.5 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>Tap the Share button in your browser toolbar.</li>
                <li>Scroll down and tap Add to Home Screen.</li>
                <li>Open Noty anytime offline from your home screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[40px] rounded-xl bg-[#2451B7] text-white text-[13px] font-medium hover:bg-[#1E449C] transition-colors"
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
