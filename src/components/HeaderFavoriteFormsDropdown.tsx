/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  FileText,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { CustomForm } from '../types';
import {
  DEFAULT_FORM_CATEGORY_MAP,
  FORM_CATEGORIES,
} from '../data/formCategories';
import { CRA_THEME_LABEL, CROP_ROTATION_FORM_KEY } from '../data/dynamicFormConsole';
import type { CategorizableFormItem } from './SidebarCategoryDropdown';
import {
  fetchFavoriteFormsConfig,
  loadFavoriteFormsFromCache,
  persistFavoriteFormsConfig,
  sanitizeFavoriteFormKeys,
  saveFavoriteFormsToCache,
} from '../services/favoriteFormsService';

export interface HeaderFavoriteFormsDropdownProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  userUid: string;
  workspaceOwnerUid: string;
  activeTab: string;
  activeTempFormId: string | null;
  tempFormInitialMode: 'list' | 'archived' | 'design' | 'fill' | 'import';
  candidateItems: CategorizableFormItem[];
  tempForms: CustomForm[];
  onSelectTab: (tabId: string) => void;
  onOpenTempForm: (formId: string) => void;
  activeCraSelection?: { theme: string; formKey: string } | null;
  onOpenCraRelatedForm?: (themeLabel: string, formKey: string) => void;
}

interface ResolvedFavoriteFormEntry {
  item: CategorizableFormItem;
  categoryId: string;
  categoryLabel: string;
}

const CATEGORY_LABEL_MAP = new Map<string, string>(
  FORM_CATEGORIES.map((cat) => [cat.id, cat.label])
);

const CATEGORY_ORDER_MAP = new Map<string, number>(
  FORM_CATEGORIES.map((cat, idx) => [cat.id, idx])
);

function resolveCategoryMeta(item: CategorizableFormItem): {
  categoryId: string;
  categoryLabel: string;
} {
  if (item.kind === 'temporary') {
    return {
      categoryId: 'custom_forms',
      categoryLabel: 'Custom Forms',
    };
  }
  const catId = DEFAULT_FORM_CATEGORY_MAP[item.key] || 'other_forms';
  return {
    categoryId: catId,
    categoryLabel: CATEGORY_LABEL_MAP.get(catId) || 'General Forms',
  };
}

export default function HeaderFavoriteFormsDropdown({
  isOpen,
  onToggleOpen,
  onClose,
  userUid,
  workspaceOwnerUid,
  activeTab,
  activeTempFormId,
  tempFormInitialMode,
  candidateItems,
  tempForms,
  onSelectTab,
  onOpenTempForm,
  activeCraSelection,
  onOpenCraRelatedForm,
}: HeaderFavoriteFormsDropdownProps) {
  const [mode, setMode] = useState<'list' | 'manage'>('list');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [favoriteKeys, setFavoriteKeys] = useState<string[]>(() =>
    loadFavoriteFormsFromCache(userUid, workspaceOwnerUid)
  );
  const [loadingRemote, setLoadingRemote] = useState<boolean>(false);

  const configIdRef = useRef<string | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const localMutationVersionRef = useRef<number>(0);

  // Reset sub-view when dropdown closes
  useEffect(() => {
    if (!isOpen) {
      setMode('list');
      setSearchQuery('');
    }
  }, [isOpen]);

  // Load persisted favorites for the signed-in user + workspace (survives refresh & re-login)
  useEffect(() => {
    configIdRef.current = null;
    localMutationVersionRef.current = 0;

    if (!userUid) {
      setFavoriteKeys([]);
      return;
    }

    const cachedKeys = loadFavoriteFormsFromCache(userUid, workspaceOwnerUid);
    setFavoriteKeys(cachedKeys);

    let cancelled = false;
    const loadVersionAtStart = localMutationVersionRef.current;
    setLoadingRemote(true);

    fetchFavoriteFormsConfig(userUid, workspaceOwnerUid)
      .then(({ configId, favoriteKeys: remoteKeys }) => {
        if (cancelled) return;
        configIdRef.current = configId;
        // Avoid overwriting optimistic clicks made while initial GET was in-flight
        if (localMutationVersionRef.current !== loadVersionAtStart) {
          return;
        }
        if (configId !== null) {
          setFavoriteKeys(remoteKeys);
          saveFavoriteFormsToCache(userUid, workspaceOwnerUid, remoteKeys);
        }
      })
      .catch(() => {
        // Offline/transient fallback: keep cached keys cleanly
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingRemote(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userUid, workspaceOwnerUid]);

  // Merge RBAC-permitted predefined/master/CRA/finance/inventory forms + active permitted Custom Forms
  const permittedEntries = useMemo<ResolvedFavoriteFormEntry[]>(() => {
    const tempItems: CategorizableFormItem[] = tempForms.map((tf) => ({
      key: `temp:${tf.id}`,
      label: tf.title,
      badgeText: 'Custom',
      icon: FileText,
      kind: 'temporary',
      tempFormId: tf.id,
      isActiveTemp: tf.isActive,
    }));

    const seenKeys = new Set<string>();
    const combined: ResolvedFavoriteFormEntry[] = [];
    for (const item of [...candidateItems, ...tempItems]) {
      if (!item.key || seenKeys.has(item.key)) continue;
      seenKeys.add(item.key);
      const { categoryId, categoryLabel } = resolveCategoryMeta(item);
      combined.push({ item, categoryId, categoryLabel });
    }
    return combined;
  }, [candidateItems, tempForms]);

  const permittedEntryByKey = useMemo(() => {
    const map = new Map<string, ResolvedFavoriteFormEntry>();
    for (const entry of permittedEntries) {
      map.set(entry.item.key, entry);
    }
    return map;
  }, [permittedEntries]);

  // Strict RBAC enforcement: only display favorites that exist in the user's currently permitted forms
  const favoriteEntries = useMemo<ResolvedFavoriteFormEntry[]>(() => {
    const out: ResolvedFavoriteFormEntry[] = [];
    for (const key of favoriteKeys) {
      const entry = permittedEntryByKey.get(key);
      if (entry) out.push(entry);
    }
    return out;
  }, [favoriteKeys, permittedEntryByKey]);

  const favoriteKeySet = useMemo(
    () => new Set(favoriteEntries.map((entry) => entry.item.key)),
    [favoriteEntries]
  );

  const isItemActive = (item: CategorizableFormItem): boolean => {
    if (item.kind === 'temporary') {
      return (
        activeTab === 'tempForms' &&
        tempFormInitialMode === 'fill' &&
        activeTempFormId === item.tempFormId
      );
    }
    if (item.craFormKey) {
      return (
        activeTab === 'cra' &&
        (activeCraSelection?.theme || CRA_THEME_LABEL) === (item.craTheme || CRA_THEME_LABEL) &&
        (activeCraSelection?.formKey || CROP_ROTATION_FORM_KEY) === item.craFormKey
      );
    }
    return activeTab === item.tabId;
  };

  const hasActiveFavoriteItem = useMemo(
    () => favoriteEntries.some(({ item }) => isItemActive(item)),
    [favoriteEntries, activeTab, activeTempFormId, tempFormInitialMode, activeCraSelection]
  );

  const persistNextFavoriteKeys = (nextKeys: string[]) => {
    const cleanKeys = sanitizeFavoriteFormKeys(nextKeys);
    localMutationVersionRef.current += 1;
    setFavoriteKeys(cleanKeys);
    saveFavoriteFormsToCache(userUid, workspaceOwnerUid, cleanKeys);

    if (!userUid) return;
    saveQueueRef.current = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          const savedConfigId = await persistFavoriteFormsConfig({
            configId: configIdRef.current,
            favoriteKeys: cleanKeys,
          });
          if (savedConfigId) {
            configIdRef.current = savedConfigId;
          }
        } catch {
          // Keep optimistic localStorage persistence if server save is transiently unavailable
        }
      });
  };

  const handleToggleFavorite = (formKey: string) => {
    const exists = favoriteKeys.includes(formKey);
    const next = exists
      ? favoriteKeys.filter((k) => k !== formKey)
      : [...favoriteKeys, formKey];
    persistNextFavoriteKeys(next);
  };

  const handleActivateItem = (item: CategorizableFormItem) => {
    if (item.kind === 'temporary' && item.tempFormId) {
      onOpenTempForm(item.tempFormId);
    } else if (item.craTheme && item.craFormKey && onOpenCraRelatedForm) {
      onOpenCraRelatedForm(item.craTheme, item.craFormKey);
    } else if (item.tabId) {
      onSelectTab(item.tabId);
    }
    setSearchQuery('');
    setMode('list');
    onClose();
  };

  // Group permitted forms by category for the "+ Add / Manage Favorite Forms" view
  const groupedManageSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const groups = new Map<
      string,
      { categoryId: string; categoryLabel: string; entries: ResolvedFavoriteFormEntry[] }
    >();

    for (const entry of permittedEntries) {
      if (q) {
        const matchesLabel = entry.item.label.toLowerCase().includes(q);
        const matchesCat = entry.categoryLabel.toLowerCase().includes(q);
        if (!matchesLabel && !matchesCat) continue;
      }
      if (!groups.has(entry.categoryId)) {
        groups.set(entry.categoryId, {
          categoryId: entry.categoryId,
          categoryLabel: entry.categoryLabel,
          entries: [],
        });
      }
      groups.get(entry.categoryId)!.entries.push(entry);
    }

    return Array.from(groups.values()).sort((a, b) => {
      const orderA =
        a.categoryId === 'custom_forms'
          ? 999
          : CATEGORY_ORDER_MAP.get(a.categoryId) ?? 500;
      const orderB =
        b.categoryId === 'custom_forms'
          ? 999
          : CATEGORY_ORDER_MAP.get(b.categoryId) ?? 500;
      return orderA - orderB;
    });
  }, [permittedEntries, searchQuery]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggleOpen}
        className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
          isOpen || hasActiveFavoriteItem
            ? 'bg-blue-900/15 text-slate-950'
            : 'hover:bg-blue-900/10 text-slate-900'
        }`}
        title={
          favoriteEntries.length > 0
            ? `My Favorite (${favoriteEntries.length} saved form${favoriteEntries.length === 1 ? '' : 's'})`
            : 'My Favorite — Quick open your favorite forms'
        }
      >
        <Star
          className={`w-4 h-4 shrink-0 transition-colors ${
            favoriteEntries.length > 0
              ? 'text-amber-600 fill-amber-400'
              : 'text-blue-800'
          }`}
        />
        <div className="min-w-0">
          <div className="text-[10px] font-medium text-slate-700 leading-none">
            Quick Access
          </div>
          <div className="text-xs font-semibold text-slate-900 truncate max-w-[145px] xl:max-w-[180px] mt-0.5 flex items-center gap-1">
            <span className="truncate">
              My Favorite{favoriteEntries.length > 0 ? ` (${favoriteEntries.length})` : ''}
            </span>
            <ChevronDown
              className={`w-3 h-3 text-slate-700 shrink-0 transition-transform duration-150 ${
                isOpen ? 'rotate-180 text-slate-950' : ''
              }`}
            />
          </div>
        </div>
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 z-50 w-80 sm:w-[360px] max-w-[calc(100vw-1.5rem)] bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[calc(100vh-5.5rem)]">
          {mode === 'list' ? (
            <>
              {/* Quick Open Header */}
              <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-800 truncate">
                    My Favorite
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 font-semibold shrink-0">
                  {favoriteEntries.length}
                </span>
              </div>

              {/* Quick Open List */}
              <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 bg-white">
                {favoriteEntries.length === 0 ? (
                  <div className="px-4 py-5 text-center space-y-1.5">
                    <div className="w-8 h-8 rounded-full bg-amber-50 border border-amber-200/70 flex items-center justify-center mx-auto">
                      <Star className="w-4 h-4 text-amber-500" />
                    </div>
                    <p className="text-xs font-semibold text-slate-700">
                      {loadingRemote ? 'Loading favorite forms...' : 'No favorite forms yet'}
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Use the option below to add frequently used forms.
                    </p>
                  </div>
                ) : (
                  favoriteEntries.map(({ item }) => {
                    const Icon = item.icon;
                    const active = isItemActive(item);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleActivateItem(item)}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-left transition-colors ${
                          active
                            ? 'bg-blue-600 border-blue-700 text-white shadow-xs'
                            : 'bg-white border-transparent hover:border-slate-200 hover:bg-slate-50 text-slate-800'
                        }`}
                        title={`Open ${item.label}`}
                      >
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-white' : 'text-blue-700'
                          }`}
                        />
                        <span className="text-xs font-medium truncate">
                          {item.label}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Bottom Footer Action */}
              <div className="px-3 py-2 border-t border-slate-200/80 bg-slate-50/70 shrink-0">
                <button
                  type="button"
                  onClick={() => setMode('manage')}
                  className="w-full py-1.5 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-blue-700 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add / Manage Favorite Forms</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Add / Manage Mode Header */}
              <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMode('list')}
                    className="p-1 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0"
                    title="Back to My Favorite list"
                    aria-label="Back to My Favorite list"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-bold text-slate-800 truncate">
                    Manage Favorite Forms
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors shrink-0"
                >
                  Done ({favoriteEntries.length})
                </button>
              </div>

              {/* Search Input */}
              <div className="px-3 py-2 border-b border-slate-100 bg-white shrink-0">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search permitted forms or categories..."
                      autoFocus
                      className="w-full pl-3 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        aria-label="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Checkbox List of Permitted Forms Grouped by Category */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 bg-white">
                {groupedManageSections.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    {permittedEntries.length === 0
                      ? 'No permitted forms available for your role.'
                      : 'No matching forms found.'}
                  </div>
                ) : (
                  groupedManageSections.map((section) => (
                    <div key={section.categoryId} className="py-1.5">
                      <div className="px-3.5 py-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-500 truncate">
                          {section.categoryLabel}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                          {section.entries.length}
                        </span>
                      </div>
                      <div className="px-2 space-y-0.5">
                        {section.entries.map(({ item }) => {
                          const Icon = item.icon;
                          const checked = favoriteKeySet.has(item.key);
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => handleToggleFavorite(item.key)}
                              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                                checked
                                  ? 'bg-amber-50/90 text-slate-900 hover:bg-amber-100/70'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'bg-blue-600 border-blue-600 text-white'
                                      : 'bg-white border-slate-300'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                </span>
                                <Icon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span className="text-xs font-medium truncate">
                                  {item.label}
                                </span>
                              </span>
                              <Star
                                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                                  checked
                                    ? 'text-amber-500 fill-amber-400'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Manage Footer */}
              <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-600 shrink-0">
                <span>
                  {favoriteEntries.length} of {permittedEntries.length} forms favorited
                </span>
                <button
                  type="button"
                  onClick={() => setMode('list')}
                  className="font-semibold text-blue-700 hover:text-blue-800"
                >
                  View Quick List
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
