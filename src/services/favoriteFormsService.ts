/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { listMyDashboardConfigs, saveMyDashboardConfig } from './myDashboardApi';
import type { DashboardSavedConfig } from '../types/myDashboard';

const CACHE_PREFIX = 'ims_favorite_forms_v1';

function buildCacheKey(userUid: string, workspaceOwnerUid: string): string {
  const uid = String(userUid || '').trim() || 'anonymous';
  const owner = String(workspaceOwnerUid || '').trim() || uid;
  return `${CACHE_PREFIX}:${uid}:${owner}`;
}

export function sanitizeFavoriteFormKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 160);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 200) break;
  }
  return out;
}

export function loadFavoriteFormsFromCache(
  userUid: string,
  workspaceOwnerUid: string
): string[] {
  if (!userUid) return [];
  try {
    const raw = localStorage.getItem(buildCacheKey(userUid, workspaceOwnerUid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return sanitizeFavoriteFormKeys(parsed);
    }
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { favoriteKeys?: unknown }).favoriteKeys)) {
      return sanitizeFavoriteFormKeys((parsed as { favoriteKeys: unknown }).favoriteKeys);
    }
    return [];
  } catch {
    return [];
  }
}

export function saveFavoriteFormsToCache(
  userUid: string,
  workspaceOwnerUid: string,
  favoriteKeys: string[]
): void {
  if (!userUid) return;
  try {
    const clean = sanitizeFavoriteFormKeys(favoriteKeys);
    localStorage.setItem(
      buildCacheKey(userUid, workspaceOwnerUid),
      JSON.stringify({ favoriteKeys: clean, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function extractFavoriteFormsFromConfig(
  configs: DashboardSavedConfig[],
  userUid: string,
  workspaceOwnerUid: string
): { configId: string | null; favoriteKeys: string[] } {
  const cleanUid = String(userUid || '').trim();
  const cleanOwner = String(workspaceOwnerUid || '').trim();
  const match =
    configs.find(
      (c) =>
        c.scopeType === 'favorite_forms' &&
        c.visibility === 'private' &&
        c.createdByUid === cleanUid &&
        (!cleanOwner || c.ownerAdminUid === cleanOwner)
    ) ||
    configs.find(
      (c) =>
        c.scopeType === 'favorite_forms' &&
        c.visibility === 'private' &&
        c.createdByUid === cleanUid
    );

  if (!match) {
    return { configId: null, favoriteKeys: [] };
  }

  const rawPayload = match.payload as { favoriteKeys?: unknown } | undefined;
  return {
    configId: match.id,
    favoriteKeys: sanitizeFavoriteFormKeys(rawPayload?.favoriteKeys),
  };
}

export async function fetchFavoriteFormsConfig(
  userUid: string,
  workspaceOwnerUid: string
): Promise<{ configId: string | null; favoriteKeys: string[] }> {
  const configs = await listMyDashboardConfigs();
  return extractFavoriteFormsFromConfig(configs, userUid, workspaceOwnerUid);
}

export async function persistFavoriteFormsConfig(params: {
  configId: string | null;
  favoriteKeys: string[];
}): Promise<string> {
  const cleanKeys = sanitizeFavoriteFormKeys(params.favoriteKeys);
  const saved = await saveMyDashboardConfig({
    id: params.configId || undefined,
    scopeType: 'favorite_forms',
    visibility: 'private',
    name: 'My Favorite Forms',
    description: 'User-scoped favorite forms quick-open selection',
    payload: {
      favoriteKeys: cleanKeys,
      updatedAt: new Date().toISOString(),
    },
  });
  return saved.id;
}
