/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { API_ENDPOINTS, apiUrl } from '../config/api';
import { notifyPortalTopic, type PortalTopic } from '../services/apiClient';

export type RemoteChangeKind =
  | 'init'
  | 'schema'
  | 'column'
  | 'dropdown'
  | 'location'
  | 'custom_form'
  | 'deploy';

export interface SystemVersionSnapshot {
  schemaVersion: number;
  appVersion: string;
  buildId: string;
  lastChangeKind: RemoteChangeKind;
  lastChangeSummary: string;
  changedTopics: string[];
  updatedAt: string;
}

export interface LiveUpdateNotice {
  id: number;
  schemaVersion: number;
  kind: RemoteChangeKind;
  summary: string;
  hadActiveDraft: boolean;
}

export interface PendingBundleUpdate {
  reason: 'deploy' | 'sw_waiting';
  buildId: string;
  appVersion: string;
  summary: string;
  dismissed: boolean;
}

interface AppUpdateContextValue {
  hasUnsavedChanges: boolean;
  schemaVersion: number | null;
  liveNotice: LiveUpdateNotice | null;
  pendingBundleUpdate: PendingBundleUpdate | null;
  registerUnsavedLock: (id: string, label?: string) => void;
  unregisterUnsavedLock: (id: string) => void;
  clearFormDirtyLocks: () => void;
  dismissLiveNotice: () => void;
  dismissBundleBanner: () => void;
  applyBundleUpdateNow: () => void;
}

const VALID_TOPICS = new Set<PortalTopic>([
  'users',
  'invitations',
  'audit_logs',
  'organizations',
  'projects',
  'project_locations',
  'project_team',
  'location_directory',
  'org_office_locations',
  'dropdown_options',
  'custom_forms',
  'custom_form_submissions',
  'offices',
  'records',
  'ui_config',
]);

const RELOAD_GUARD_KEY = 'portal_safe_reload_build_id';
const POLL_INTERVAL_MS = 30000;
const AUTO_RELOAD_DELAY_MS = 900;
const LIVE_NOTICE_TTL_MS = 8000;

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);

function getClientBuildId(): string {
  try {
    return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__.trim() : '';
  } catch {
    return '';
  }
}

function getClientAppVersion(): string {
  try {
    return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__.trim() : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function resolveTopicsForEvent(snapshot: SystemVersionSnapshot): PortalTopic[] {
  const mapped = new Set<PortalTopic>();
  for (const t of snapshot.changedTopics || []) {
    if (VALID_TOPICS.has(t as PortalTopic)) {
      mapped.add(t as PortalTopic);
    }
  }
  if (mapped.size === 0) {
    if (snapshot.lastChangeKind === 'dropdown') {
      mapped.add('dropdown_options');
    } else if (snapshot.lastChangeKind === 'location') {
      mapped.add('location_directory');
    } else if (snapshot.lastChangeKind === 'custom_form') {
      mapped.add('custom_forms');
    } else if (snapshot.lastChangeKind === 'schema' || snapshot.lastChangeKind === 'column') {
      mapped.add('dropdown_options');
      mapped.add('ui_config');
      mapped.add('custom_forms');
      mapped.add('location_directory');
    }
  }
  return Array.from(mapped);
}

function hasReloadedForBuild(targetBuildId: string): boolean {
  if (!targetBuildId) return false;
  try {
    return window.sessionStorage.getItem(RELOAD_GUARD_KEY) === targetBuildId;
  } catch {
    return false;
  }
}

function markReloadedForBuild(targetBuildId: string): void {
  if (!targetBuildId) return;
  try {
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, targetBuildId);
  } catch {
    // Ignore storage errors
  }
}

function isEditableFormControl(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[data-ignore-dirty="true"]')) return false;
  if (target.getAttribute('data-ignore-dirty') === 'true') return false;

  if (target instanceof HTMLInputElement) {
    if (target.disabled || target.readOnly) return false;
    const type = (target.type || 'text').toLowerCase();
    if (type === 'search' || type === 'button' || type === 'submit' || type === 'reset') {
      return false;
    }
    return true;
  }
  if (target instanceof HTMLTextAreaElement) {
    return !target.disabled && !target.readOnly;
  }
  if (target instanceof HTMLSelectElement) {
    return !target.disabled;
  }
  return false;
}

export const AppUpdateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [schemaVersion, setSchemaVersion] = useState<number | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [liveNotice, setLiveNotice] = useState<LiveUpdateNotice | null>(null);
  const [pendingBundleUpdate, setPendingBundleUpdate] = useState<PendingBundleUpdate | null>(null);

  const knownSchemaVersionRef = useRef<number | null>(null);
  const hasUnsavedChangesRef = useRef(false);
  const explicitLocksRef = useRef<Map<string, string>>(new Map());
  const dirtyFormsRef = useRef<Set<HTMLFormElement>>(new Set());
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const reloadingRef = useRef(false);
  const autoReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveNoticeIdRef = useRef(0);

  const syncDirtyState = useCallback(() => {
    dirtyFormsRef.current.forEach((form) => {
      if (!form.isConnected) {
        dirtyFormsRef.current.delete(form);
      }
    });
    const nextDirty = explicitLocksRef.current.size > 0 || dirtyFormsRef.current.size > 0;
    hasUnsavedChangesRef.current = nextDirty;
    setHasUnsavedChanges(nextDirty);
  }, []);

  const registerUnsavedLock = useCallback(
    (id: string, label = 'Unsaved form draft') => {
      explicitLocksRef.current.set(id, label);
      syncDirtyState();
    },
    [syncDirtyState]
  );

  const unregisterUnsavedLock = useCallback(
    (id: string) => {
      explicitLocksRef.current.delete(id);
      syncDirtyState();
    },
    [syncDirtyState]
  );

  const clearFormDirtyLocks = useCallback(() => {
    dirtyFormsRef.current.clear();
    syncDirtyState();
  }, [syncDirtyState]);

  const dismissLiveNotice = useCallback(() => {
    if (liveNoticeTimerRef.current) {
      clearTimeout(liveNoticeTimerRef.current);
      liveNoticeTimerRef.current = null;
    }
    setLiveNotice(null);
  }, []);

  const dismissBundleBanner = useCallback(() => {
    setPendingBundleUpdate((prev) => (prev ? { ...prev, dismissed: true } : null));
  }, []);

  const showLiveUpdateNotice = useCallback((snapshot: SystemVersionSnapshot) => {
    if (liveNoticeTimerRef.current) {
      clearTimeout(liveNoticeTimerRef.current);
    }
    liveNoticeIdRef.current += 1;
    const noticeId = liveNoticeIdRef.current;
    setLiveNotice({
      id: noticeId,
      schemaVersion: snapshot.schemaVersion,
      kind: snapshot.lastChangeKind,
      summary: snapshot.lastChangeSummary || 'Schema and options updated live.',
      hadActiveDraft: hasUnsavedChangesRef.current,
    });
    liveNoticeTimerRef.current = setTimeout(() => {
      setLiveNotice((curr) => (curr && curr.id === noticeId ? null : curr));
    }, LIVE_NOTICE_TTL_MS);
  }, []);

  const performControlledReload = useCallback((targetBuildId: string) => {
    if (reloadingRef.current) return;
    if (targetBuildId && hasReloadedForBuild(targetBuildId)) {
      return;
    }
    reloadingRef.current = true;
    markReloadedForBuild(targetBuildId);

    const waiting = waitingWorkerRef.current;
    if (waiting) {
      let didReload = false;
      const onControllerChange = () => {
        if (didReload) return;
        didReload = true;
        window.location.reload();
      };
      try {
        navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange, {
          once: true,
        });
        waiting.postMessage({ type: 'SKIP_WAITING' });
        setTimeout(onControllerChange, 1500);
        return;
      } catch {
        // Fallback directly to reload below
      }
    }

    window.location.reload();
  }, []);

  const applyBundleUpdateNow = useCallback(() => {
    const targetId = pendingBundleUpdate?.buildId || '';
    // Allow explicit manual retry even if previously guarded
    if (targetId) {
      try {
        window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
      } catch {
        // Ignore storage errors
      }
    }
    performControlledReload(targetId);
  }, [pendingBundleUpdate?.buildId, performControlledReload]);

  const handleBundleUpdateDetected = useCallback(
    (params: { reason: 'deploy' | 'sw_waiting'; buildId: string; appVersion: string; summary: string }) => {
      const clientBuildId = getClientBuildId();
      if (params.buildId && (params.buildId === 'dev-local' || clientBuildId === 'dev-local')) {
        return;
      }
      if (params.buildId && clientBuildId && params.buildId === clientBuildId) {
        return;
      }
      if (params.buildId && hasReloadedForBuild(params.buildId)) {
        return;
      }

      // Check live dirty state from DOM before deciding whether to auto-reload
      syncDirtyState();

      if (!hasUnsavedChangesRef.current) {
        setPendingBundleUpdate({
          ...params,
          dismissed: false,
        });
        if (autoReloadTimerRef.current) {
          clearTimeout(autoReloadTimerRef.current);
        }
        autoReloadTimerRef.current = setTimeout(() => {
          syncDirtyState();
          if (!hasUnsavedChangesRef.current) {
            performControlledReload(params.buildId);
          }
        }, AUTO_RELOAD_DELAY_MS);
        return;
      }

      // User is actively editing a form — NEVER force-reload or wipe unsaved draft!
      setPendingBundleUpdate((prev) => {
        if (prev && prev.buildId === params.buildId && prev.reason === params.reason) {
          return prev;
        }
        return {
          ...params,
          dismissed: false,
        };
      });
    },
    [performControlledReload, syncDirtyState]
  );

  const handleVersionSnapshot = useCallback(
    (snapshot: SystemVersionSnapshot) => {
      if (!snapshot || typeof snapshot.schemaVersion !== 'number') return;

      const prevVersion = knownSchemaVersionRef.current;
      knownSchemaVersionRef.current = snapshot.schemaVersion;
      setSchemaVersion(snapshot.schemaVersion);

      const clientBuildId = getClientBuildId();
      const remoteBuildId = (snapshot.buildId || '').trim();
      if (
        remoteBuildId &&
        clientBuildId &&
        remoteBuildId !== 'dev-local' &&
        clientBuildId !== 'dev-local' &&
        remoteBuildId !== clientBuildId
      ) {
        handleBundleUpdateDetected({
          reason: 'deploy',
          buildId: remoteBuildId,
          appVersion: snapshot.appVersion || getClientAppVersion(),
          summary: snapshot.lastChangeSummary || 'A new version of the portal has been deployed.',
        });
      }

      // Initial snapshot only sets baseline version — do not pop a live notice on initial page load
      if (prevVersion === null) return;
      if (snapshot.schemaVersion <= prevVersion) return;

      // Live state update for schema, columns, dropdowns, location directory, or custom forms (NO RELOAD!)
      if (snapshot.lastChangeKind !== 'deploy') {
        const topics = resolveTopicsForEvent(snapshot);
        for (const topic of topics) {
          notifyPortalTopic(topic);
        }
        showLiveUpdateNotice(snapshot);
      }
    },
    [handleBundleUpdateDetected, showLiveUpdateNotice]
  );

  // Automatic global dirty-draft lock for any edited <form> across the app
  useEffect(() => {
    const onInputOrChange = (event: Event) => {
      const target = event.target;
      if (!isEditableFormControl(target)) return;
      const form = target.closest('form');
      if (!form || form.getAttribute('data-ignore-dirty') === 'true') return;
      if (!dirtyFormsRef.current.has(form)) {
        dirtyFormsRef.current.add(form);
        syncDirtyState();
      }
    };

    const onSubmitOrReset = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLFormElement && dirtyFormsRef.current.has(target)) {
        dirtyFormsRef.current.delete(target);
        syncDirtyState();
      }
    };

    const onCustomDirtyLock = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; dirty?: boolean; label?: string }>).detail;
      if (!detail || !detail.id) return;
      if (detail.dirty) {
        explicitLocksRef.current.set(detail.id, detail.label || 'Unsaved form draft');
      } else {
        explicitLocksRef.current.delete(detail.id);
      }
      syncDirtyState();
    };

    document.addEventListener('input', onInputOrChange, true);
    document.addEventListener('change', onInputOrChange, true);
    document.addEventListener('submit', onSubmitOrReset, true);
    document.addEventListener('reset', onSubmitOrReset, true);
    window.addEventListener('portal:dirty-lock', onCustomDirtyLock as EventListener);

    return () => {
      document.removeEventListener('input', onInputOrChange, true);
      document.removeEventListener('change', onInputOrChange, true);
      document.removeEventListener('submit', onSubmitOrReset, true);
      document.removeEventListener('reset', onSubmitOrReset, true);
      window.removeEventListener('portal:dirty-lock', onCustomDirtyLock as EventListener);
    };
  }, [syncDirtyState]);

  // Real-time SSE + fallback polling for /api/system/version and same-origin /version.json
  useEffect(() => {
    let active = true;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;

    const checkBackendVersion = async () => {
      if (!active) return;
      try {
        const res = await fetch(apiUrl(API_ENDPOINTS.systemVersion), {
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as SystemVersionSnapshot;
        if (active) handleVersionSnapshot(data);
      } catch {
        // Non-fatal offline/network blip
      }
    };

    const checkHostingVersionManifest = async () => {
      if (!active) return;
      const clientBuildId = getClientBuildId();
      if (!clientBuildId || clientBuildId === 'dev-local') return;
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          buildId?: string;
          appVersion?: string;
          builtAt?: string;
        };
        const remoteBuildId = typeof data.buildId === 'string' ? data.buildId.trim() : '';
        if (remoteBuildId && remoteBuildId !== 'dev-local' && remoteBuildId !== clientBuildId) {
          handleBundleUpdateDetected({
            reason: 'deploy',
            buildId: remoteBuildId,
            appVersion:
              typeof data.appVersion === 'string' && data.appVersion.trim()
                ? data.appVersion.trim()
                : getClientAppVersion(),
            summary: 'A new version of the portal was deployed to hosting.',
          });
        }
      } catch {
        // Ignore if version.json is not reachable
      }
    };

    const checkAll = () => {
      void checkBackendVersion();
      void checkHostingVersionManifest();
    };

    const connectSse = () => {
      if (!active || typeof EventSource === 'undefined') return;
      try {
        eventSource = new EventSource(apiUrl(API_ENDPOINTS.systemEvents));
        eventSource.addEventListener('version', (event) => {
          reconnectAttempt = 0;
          try {
            const parsed = JSON.parse((event as MessageEvent).data) as SystemVersionSnapshot;
            if (active) handleVersionSnapshot(parsed);
          } catch {
            // Ignore malformed SSE frame
          }
        });
        eventSource.onerror = () => {
          eventSource?.close();
          eventSource = null;
          if (!active) return;
          const delay = Math.min(30000, 2000 * Math.pow(1.6, reconnectAttempt));
          reconnectAttempt += 1;
          reconnectTimer = setTimeout(connectSse, delay);
        };
      } catch {
        // Fallback polling continues
      }
    };

    checkAll();
    connectSse();

    const pollTimer = setInterval(checkAll, POLL_INTERVAL_MS);
    const onFocus = () => checkAll();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAll();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      clearInterval(pollTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (autoReloadTimerRef.current) clearTimeout(autoReloadTimerRef.current);
      if (liveNoticeTimerRef.current) clearTimeout(liveNoticeTimerRef.current);
      eventSource?.close();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handleBundleUpdateDetected, handleVersionSnapshot]);

  // Register safe Service Worker (skipWaiting only triggered when no unsaved form lock exists)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const clientBuildId = getClientBuildId();
    // Skip SW registration during local Vite dev server so HMR/dev assets are never intercepted
    if (!import.meta.env.PROD || clientBuildId === 'dev-local') return;

    let registration: ServiceWorkerRegistration | null = null;
    let updateCheckTimer: ReturnType<typeof setInterval> | null = null;

    const onWaitingWorker = (worker: ServiceWorker) => {
      waitingWorkerRef.current = worker;
      handleBundleUpdateDetected({
        reason: 'sw_waiting',
        buildId: '',
        appVersion: getClientAppVersion(),
        summary: 'A new app update is ready to install.',
      });
    };

    const registerSw = async () => {
      try {
        registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        if (registration.waiting) {
          onWaitingWorker(registration.waiting);
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration?.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              onWaitingWorker(installing);
            }
          });
        });

        updateCheckTimer = setInterval(() => {
          void registration?.update().catch(() => {});
        }, POLL_INTERVAL_MS * 2);
      } catch {
        // Non-fatal in unsupported/private browser contexts
      }
    };

    void registerSw();

    return () => {
      if (updateCheckTimer) clearInterval(updateCheckTimer);
    };
  }, [handleBundleUpdateDetected]);

  const value = useMemo<AppUpdateContextValue>(
    () => ({
      hasUnsavedChanges,
      schemaVersion,
      liveNotice,
      pendingBundleUpdate,
      registerUnsavedLock,
      unregisterUnsavedLock,
      clearFormDirtyLocks,
      dismissLiveNotice,
      dismissBundleBanner,
      applyBundleUpdateNow,
    }),
    [
      applyBundleUpdateNow,
      clearFormDirtyLocks,
      dismissBundleBanner,
      dismissLiveNotice,
      hasUnsavedChanges,
      liveNotice,
      pendingBundleUpdate,
      registerUnsavedLock,
      schemaVersion,
      unregisterUnsavedLock,
    ]
  );

  return <AppUpdateContext.Provider value={value}>{children}</AppUpdateContext.Provider>;
};

export function useAppUpdate(): AppUpdateContextValue {
  const ctx = useContext(AppUpdateContext);
  if (!ctx) {
    throw new Error('useAppUpdate must be used inside AppUpdateProvider.');
  }
  return ctx;
}
