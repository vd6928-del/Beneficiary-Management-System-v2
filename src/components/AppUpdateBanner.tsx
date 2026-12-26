/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useAppUpdate } from '../contexts/AppUpdateContext';

export const AppUpdateBanner: React.FC = () => {
  const {
    hasUnsavedChanges,
    liveNotice,
    pendingBundleUpdate,
    dismissLiveNotice,
    dismissBundleBanner,
    applyBundleUpdateNow,
  } = useAppUpdate();

  const showBundleBanner = Boolean(pendingBundleUpdate && !pendingBundleUpdate.dismissed);

  if (!showBundleBanner && !liveNotice) {
    return null;
  }

  return (
    <>
      {showBundleBanner && pendingBundleUpdate && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-1.5rem)] max-w-2xl rounded-xl border border-amber-300 bg-amber-50/95 px-4 py-3 shadow-lg backdrop-blur-sm text-amber-950"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              {hasUnsavedChanges ? (
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <RefreshCw className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 animate-spin" />
              )}
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold leading-snug">
                  {hasUnsavedChanges
                    ? 'New portal update ready — unsaved draft protected'
                    : 'Applying new portal update...'}
                </p>
                <p className="text-[11px] sm:text-xs text-amber-800 leading-snug mt-0.5">
                  {hasUnsavedChanges
                    ? 'You have unsaved form changes. Save your work first, then click Reload Now so nothing is lost.'
                    : pendingBundleUpdate.summary || 'Refreshing safely to load the latest version.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={applyBundleUpdateNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reload Now
              </button>
              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={dismissBundleBanner}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-xs font-medium transition-colors cursor-pointer"
                >
                  Later
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {liveNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 z-[115] max-w-sm rounded-xl border border-emerald-200 bg-emerald-50/95 px-3.5 py-2.5 shadow-md backdrop-blur-sm text-emerald-950"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-snug">
                Live update applied (v{liveNotice.schemaVersion})
              </p>
              <p className="text-[11px] text-emerald-800 leading-snug mt-0.5">
                {liveNotice.summary}
                {liveNotice.hadActiveDraft ? ' Your unsaved draft is safe.' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={dismissLiveNotice}
              aria-label="Dismiss update notification"
              className="p-0.5 rounded text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
