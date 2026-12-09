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
  | 'dropdown_options'
  | 'custom_forms'
  | 'custom_form_submissions'
  | 'records';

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

export async function authorizedFetch(
  path: string,
  init: RequestInit = {},
  options: { jsonBody?: boolean; accept?: string } = {}
): Promise<Response> {
  const includeJsonContentType = options.jsonBody ?? false;
  const acceptHeader = options.accept ?? 'application/json';
  const url = apiUrl(path);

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

    try {
      return await fetch(url, {
        ...init,
        headers: mergedHeaders,
      });
    } catch {
      throw new Error(
        `Unable to reach the backend API (${API_BASE_URL}). Please verify network/CORS configuration and try again.`
      );
    }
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
