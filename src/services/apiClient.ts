/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_BASE_URL, apiUrl } from '../config/api';
import { auth, formatApiUserMessage } from '../lib/firebase';

export type Unsubscribe = () => void;

export type PortalTopic =
  | 'users'
  | 'invitations'
  | 'audit_logs'
  | 'organizations'
  | 'projects'
  | 'project_locations'
  | 'project_team'
  | 'location_directory'
  | 'org_office_locations'
  | 'dropdown_options'
  | 'custom_forms'
  | 'custom_form_submissions'
  | 'offices'
  | 'records'
  | 'ui_config';

const topicListeners = new Map<PortalTopic, Set<() => void>>();

export function subscribePortalTopic(topic: PortalTopic, listener: () => void): Unsubscribe {
  let set = topicListeners.get(topic);
  if (!set) {
    set = new Set<() => void>();
    topicListeners.set(topic, set);
  }
  set.add(listener);
  return () => {
    const current = topicListeners.get(topic);
    if (current) {
      current.delete(listener);
      if (current.size === 0) {
        topicListeners.delete(topic);
      }
    }
  };
}

export function notifyPortalTopic(topic: PortalTopic): void {
  const set = topicListeners.get(topic);
  if (!set) return;
  for (const listener of Array.from(set)) {
    try {
      listener();
    } catch {
      // Ignore subscriber error
    }
  }
}

export async function resolveAuthenticatedUser() {
  if (!auth.currentUser && typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required. Please sign in again.');
  }
  return currentUser;
}

export async function buildBearerHeaders(
  includeJsonContentType: boolean,
  forceTokenRefresh = false,
  acceptHeader = 'application/json'
): Promise<Record<string, string>> {
  const currentUser = await resolveAuthenticatedUser();
  const token = await currentUser.getIdToken(forceTokenRefresh);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: acceptHeader,
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function authorizedFetch(
  path: string,
  init: RequestInit = {},
  options: { jsonBody?: boolean; accept?: string } = {}
): Promise<Response> {
  const includeJsonContentType = options.jsonBody ?? false;
  const acceptHeader = options.accept ?? 'application/json';
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const isSameOrigin =
    typeof window !== 'undefined' &&
    Boolean(window.location?.origin) &&
    API_BASE_URL === window.location.origin.replace(/\/+$/, '');
  const url = isSameOrigin ? normalizedPath : apiUrl(normalizedPath);
  const method = (init.method || 'GET').toUpperCase();
  const isIdempotentRead = method === 'GET' || method === 'HEAD';

  const performRequest = async (forceRefresh: boolean): Promise<Response> => {
    const authHeaders = await buildBearerHeaders(
      includeJsonContentType,
      forceRefresh,
      acceptHeader
    );
    const mergedHeaders = new Headers(init.headers);
    for (const [key, value] of Object.entries(authHeaders)) {
      mergedHeaders.set(key, value);
    }

    const maxAttempts = isIdempotentRead ? 3 : 1;
    let lastNetworkErr: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetch(url, {
          ...init,
          credentials: isSameOrigin ? 'include' : init.credentials ?? 'omit',
          headers: mergedHeaders,
        });
        if (
          isIdempotentRead &&
          attempt < maxAttempts &&
          (response.status === 502 || response.status === 503 || response.status === 504)
        ) {
          const baseDelay = attempt === 1 ? 800 : 1800;
          await sleepMs(baseDelay + Math.floor(Math.random() * 500));
          continue;
        }
        return response;
      } catch (err) {
        lastNetworkErr = err;
        if (attempt < maxAttempts) {
          const baseDelay = attempt === 1 ? 800 : 1800;
          await sleepMs(baseDelay + Math.floor(Math.random() * 500));
          continue;
        }
      }
    }

    const detail =
      lastNetworkErr instanceof Error && lastNetworkErr.message
        ? `: ${lastNetworkErr.message}`
        : '';
    throw new Error(
      `Unable to reach the backend API (${API_BASE_URL})${detail}. Please verify network/CORS configuration and try again.`
    );
  };

  let res = await performRequest(false);
  if (res.status === 401) {
    res = await performRequest(true);
  }
  return res;
}

export async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    if (body?.error && typeof body.error === 'string') {
      return body.error;
    }
    if (body?.message && typeof body.message === 'string') {
      return body.message;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

export async function apiRequestJson<T>(
  path: string,
  init: RequestInit = {},
  options: { jsonBody?: boolean; errorFallback?: string } = {}
): Promise<T> {
  const res = await authorizedFetch(path, init, {
    jsonBody: options.jsonBody ?? (init.body !== undefined),
  });
  if (!res.ok) {
    const msg = await parseErrorMessage(
      res,
      options.errorFallback || `Request failed (${res.status}).`
    );
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export { formatApiUserMessage };
