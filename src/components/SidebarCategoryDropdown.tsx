/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderKanban,
  FolderTree,
  Layers,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  FileText,
  X,
} from 'lucide-react';
import type { CustomForm } from '../types';
import {
  clearCustomCategoryAssignments,
  DEFAULT_FORM_CATEGORY_MAP,
  FORM_CATEGORIES,
  loadCustomCategoryAssignments,
  saveCustomCategoryAssignments,
  type FormCategoryId,
} from '../data/formCategories';
import { CRA_THEME_LABEL, CROP_ROTATION_FORM_KEY } from '../data/dynamicFormConsole';

export interface CategorizableFormItem {
  key: string; // e.g. 'cra:crop_rotation_practices', 'directory', or 'temp:<id>'
  label: string;
  badgeText?: string;
  icon: React.ComponentType<{ className?: string }>;
  kind: 'predefined' | 'master' | 'temporary';
  tabId?: string;
  tempFormId?: string;
  isActiveTemp?: boolean;
  craTheme?: string;
  craFormKey?: string;
}

export interface CategoryDropdownProps {
  variant?: 'sidebar' | 'header';
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose?: () => void;
  activeTab: string;
  activeTempFormId: string | null;
  tempFormInitialMode: 'list' | 'archived' | 'design' | 'fill' | 'import';
  predefinedItems: CategorizableFormItem[];
  tempForms: CustomForm[];
  canDesignTempForms: boolean;
  allowedThemes?: string[];
  onSelectTab: (tabId: string) => void;
  onOpenTempForm: (formId: string) => void;
  onDesignNewTempForm: () => void;
  activeCraSelection?: { theme: string; formKey: string } | null;
  onOpenCraRelatedForm?: (themeLabel: string, formKey: string) => void;
}

export default function SidebarCategoryDropdown({
  variant = 'sidebar',
  isOpen,
  onToggleOpen,
  onClose,
  activeTab,
  activeTempFormId,
  tempFormInitialMode,
  predefinedItems,
  tempForms,
  canDesignTempForms,
  allowedThemes,
  onSelectTab,
  onOpenTempForm,
  onDesignNewTempForm,
  activeCraSelection,
  onOpenCraRelatedForm,
}: CategoryDropdownProps) {
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [selectedCategoryId, setSelectedCategoryId] = useState<FormCategoryId | null>(null);
  const [organizeMode, setOrganizeMode] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customAssignments, setCustomAssignments] = useState<Record<string, FormCategoryId>>(() =>
    loadCustomCategoryAssignments()
  );
  const headerMenuWrapperRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const [flyoutTop, setFlyoutTop] = useState<number>(0);

  useEffect(() => {
    if (!isOpen && variant === 'header') {
      setSelectedCategoryId(null);
      setFlyoutTop(0);
    }
  }, [isOpen, variant]);

  // Combine pre-defined / master forms + temporary forms into unified items
  const allItems = useMemo<CategorizableFormItem[]>(() => {
    const tempItems: CategorizableFormItem[] = tempForms.map((tf) => ({
      key: `temp:${tf.id}`,
      label: tf.title,
      badgeText: 'Temp',
      icon: FileText,
      kind: 'temporary',
      tempFormId: tf.id,
      isActiveTemp: tf.isActive,
    }));
    return [...predefinedItems, ...tempItems];
  }, [predefinedItems, tempForms]);

  const getAssignedCategory = (item: CategorizableFormItem): FormCategoryId | '' => {
    if (customAssignments[item.key]) return customAssignments[item.key];
    if (DEFAULT_FORM_CATEGORY_MAP[item.key]) return DEFAULT_FORM_CATEGORY_MAP[item.key];
    return '';
  };

  // Group items into the 16 ordered categories
  const groupedByCategory = useMemo(() => {
    const map = new Map<FormCategoryId, CategorizableFormItem[]>();
    for (const cat of FORM_CATEGORIES) {
      map.set(cat.id, []);
    }
    for (const item of allItems) {
      const catId = getAssignedCategory(item);
      if (catId && map.has(catId)) {
        map.get(catId)!.push(item);
      }
    }
    return map;
  }, [allItems, customAssignments]);

  // Temporary forms not yet assigned to a category (available to place in Organize mode)
  const unassignedTempItems = useMemo(
    () => allItems.filter((item) => !getAssignedCategory(item)),
    [allItems, customAssignments]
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

  const activeCategoryId = useMemo<FormCategoryId | null>(() => {
    const activeItem = allItems.find((item) => Boolean(getAssignedCategory(item)) && isItemActive(item));
    if (!activeItem) return null;
    const catId = getAssignedCategory(activeItem);
    return catId || null;
  }, [allItems, activeTab, activeTempFormId, tempFormInitialMode, customAssignments, activeCraSelection]);

  const activeCategoryLabel = useMemo(() => {
    if (!activeCategoryId) return null;
    return FORM_CATEGORIES.find((c) => c.id === activeCategoryId)?.label || null;
  }, [activeCategoryId]);

  const hasAnyActiveItem = Boolean(activeCategoryLabel);

  const toggleCategory = (catId: FormCategoryId) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const allExpanded = useMemo(
    () => FORM_CATEGORIES.every((c) => Boolean(expandedCategories[c.id])),
    [expandedCategories]
  );

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      setExpandedCategories({});
    } else {
      const next: Record<string, boolean> = {};
      for (const c of FORM_CATEGORIES) {
        next[c.id] = true;
      }
      setExpandedCategories(next);
    }
  };

  const handleMoveFormToCategory = (formKey: string, nextCategoryId: FormCategoryId) => {
    setCustomAssignments((prev) => {
      const next = { ...prev, [formKey]: nextCategoryId };
      saveCustomCategoryAssignments(next);
      return next;
    });
    setExpandedCategories((prev) => ({ ...prev, [nextCategoryId]: true }));
    setSelectedCategoryId(nextCategoryId);
  };

  const handleResetAssignments = () => {
    clearCustomCategoryAssignments();
    setCustomAssignments({});
  };

  const hasCustomOverrides = Object.keys(customAssignments).length > 0;

  const allowedCategories = useMemo(() => {
    const cleanAllowed = Array.isArray(allowedThemes)
      ? allowedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : [];
    if (cleanAllowed.length === 0) return FORM_CATEGORIES;
    return FORM_CATEGORIES.filter((cat) => {
      const matchesTheme =
        cleanAllowed.includes(cat.id.toLowerCase()) ||
        cleanAllowed.includes(cat.label.toLowerCase());
      const hasAssignedItem = (groupedByCategory.get(cat.id)?.length || 0) > 0;
      return matchesTheme || hasAssignedItem;
    });
  }, [allowedThemes, groupedByCategory]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const totalHeaderCategoryCount = allowedCategories.length;

  const visibleCategories = useMemo(() => {
    if (!normalizedQuery) {
      return allowedCategories.map((category) => ({
        category,
        items: groupedByCategory.get(category.id) || [],
        autoExpand: false,
      }));
    }
    return allowedCategories
      .map((category) => {
        const items = groupedByCategory.get(category.id) || [];
        const catMatches = category.label.toLowerCase().includes(normalizedQuery);
        const matchingItems = catMatches
          ? items
          : items.filter((it) => it.label.toLowerCase().includes(normalizedQuery));
        if (!catMatches && matchingItems.length === 0) return null;
        return {
          category,
          items: matchingItems,
          autoExpand: true,
        };
      })
      .filter(
        (
          entry
        ): entry is {
          category: (typeof FORM_CATEGORIES)[number];
          items: CategorizableFormItem[];
          autoExpand: boolean;
        } => entry !== null
      );
  }, [allowedCategories, groupedByCategory, normalizedQuery]);

  // Resolve which category flyout panel is currently shown side-by-side in header mode
  const effectiveCategoryId = useMemo<FormCategoryId | null>(() => {
    if (
      selectedCategoryId &&
      visibleCategories.some((entry) => entry.category.id === selectedCategoryId)
    ) {
      return selectedCategoryId;
    }
    if (normalizedQuery && visibleCategories.length > 0) {
      return visibleCategories[0].category.id;
    }
    if (activeCategoryId && visibleCategories.some((entry) => entry.category.id === activeCategoryId)) {
      return activeCategoryId;
    }
    return null;
  }, [selectedCategoryId, visibleCategories, normalizedQuery, activeCategoryId]);

  const selectedCategoryEntry = useMemo(
    () =>
      effectiveCategoryId
        ? visibleCategories.find((entry) => entry.category.id === effectiveCategoryId) || null
        : null,
    [effectiveCategoryId, visibleCategories]
  );

  const updateFlyoutPosition = useCallback(() => {
    if (!isOpen || variant !== 'header' || !effectiveCategoryId) return;
    const wrapperEl = headerMenuWrapperRef.current;
    const rowEl = rowRefs.current[effectiveCategoryId];
    if (!wrapperEl || !rowEl) return;
    const wrapperRect = wrapperEl.getBoundingClientRect();
    const rowRect = rowEl.getBoundingClientRect();
    const desiredTop = Math.max(0, rowRect.top - wrapperRect.top);
    const flyoutHeight = flyoutRef.current?.offsetHeight || 200;
    const maxTopInViewport = Math.max(
      0,
      window.innerHeight - 12 - wrapperRect.top - flyoutHeight
    );
    setFlyoutTop(Math.round(Math.min(desiredTop, maxTopInViewport)));
  }, [isOpen, variant, effectiveCategoryId]);

  useLayoutEffect(() => {
    updateFlyoutPosition();
  }, [
    updateFlyoutPosition,
    selectedCategoryEntry?.items.length,
    organizeMode,
    visibleCategories.length,
  ]);

  const handleActivateItem = (item: CategorizableFormItem) => {
    if (item.kind === 'temporary' && item.tempFormId) {
      onOpenTempForm(item.tempFormId);
    } else if (item.craTheme && item.craFormKey && onOpenCraRelatedForm) {
      onOpenCraRelatedForm(item.craTheme, item.craFormKey);
    } else if (item.tabId) {
      onSelectTab(item.tabId);
    }
    if (variant === 'header') {
      setSearchQuery('');
      onClose?.();
    }
  };

  if (variant === 'header') {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={onToggleOpen}
          className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
            isOpen || hasAnyActiveItem
              ? 'bg-blue-900/15 text-slate-950'
              : 'hover:bg-blue-900/10 text-slate-900'
          }`}
          title={
            activeCategoryLabel
              ? `Active Category: ${activeCategoryLabel} — Click to browse all ${totalHeaderCategoryCount} form categories`
              : `Browse all ${totalHeaderCategoryCount} Form Categories`
          }
        >
          <FolderTree className="w-4 h-4 text-blue-800 shrink-0" />
          <div className="min-w-0">
            <div className="text-[10px] font-medium text-slate-700 leading-none">
              Category
            </div>
            <div className="text-xs font-semibold text-slate-900 truncate max-w-[155px] xl:max-w-[195px] mt-0.5 flex items-center gap-1">
              <span className="truncate">
                {activeCategoryLabel || `All Categories (${totalHeaderCategoryCount})`}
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
          <div
            ref={headerMenuWrapperRef}
            className="absolute left-0 top-full mt-1.5 z-50 flex flex-col sm:block"
          >
            {/* Primary Vertical Panel: All Categories open straight down below header button */}
            <div className="w-72 sm:w-[275px] max-w-[calc(100vw-1.5rem)] bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[calc(100vh-5.5rem)]">
              {/* Popover Header */}
              <div className="px-3.5 py-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/80 shrink-0">
                <span className="text-xs font-semibold text-slate-700">
                  Form Categories ({totalHeaderCategoryCount})
                </span>
                <div className="flex items-center gap-2">
                  {hasCustomOverrides && organizeMode && (
                    <button
                      type="button"
                      onClick={handleResetAssignments}
                      className="text-[11px] font-medium text-amber-700 hover:text-amber-900 inline-flex items-center gap-1 transition-colors"
                      title="Reset all forms to their default categories"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOrganizeMode((prev) => !prev)}
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 px-2 py-0.5 rounded transition-colors ${
                      organizeMode
                        ? 'bg-blue-600 text-white'
                        : 'text-blue-600 hover:text-blue-700 hover:bg-blue-50'
                    }`}
                    title="Assign or move forms into any of the categories"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>{organizeMode ? 'Done' : 'Organize'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Search Input */}
              <div className="px-3 py-1.5 border-b border-slate-100 bg-white shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search categories or forms..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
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

              {/* All Categories stacked downwards */}
              <div
                onScroll={updateFlyoutPosition}
                className="overflow-y-auto divide-y divide-slate-100 bg-white flex-1"
              >
                {visibleCategories.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    No matching categories or forms found.
                  </div>
                ) : (
                  visibleCategories.map(({ category, items }) => {
                    const isSelected = effectiveCategoryId === category.id;
                    const hasActiveChild = items.some(isItemActive);

                    return (
                      <button
                        key={category.id}
                        ref={(el) => {
                          rowRefs.current[category.id] = el;
                        }}
                        type="button"
                        onMouseEnter={() => setSelectedCategoryId(category.id)}
                        onFocus={() => setSelectedCategoryId(category.id)}
                        onClick={() => setSelectedCategoryId(category.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3.5 py-1.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#C9DEED] text-slate-900 font-semibold'
                            : hasActiveChild
                              ? 'bg-blue-50/70 text-blue-700 hover:bg-[#C9DEED]/50'
                              : 'text-slate-800 hover:bg-slate-50'
                        }`}
                        title={category.label}
                      >
                        <span className="text-xs font-medium truncate">{category.label}</span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              isSelected
                                ? 'text-slate-900 font-bold'
                                : items.length > 0
                                  ? 'text-slate-600 font-semibold'
                                  : 'text-slate-400'
                            }`}
                          >
                            {items.length}
                          </span>
                          <ChevronRight
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {organizeMode && (
                <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50 flex items-start gap-1.5 shrink-0">
                  <FolderKanban className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Hover or select a category below, then reassign any form on the right.
                  </p>
                </div>
              )}
            </div>

            {/* Secondary Right-Side Flyout Panel: Opens directly opposite selected Category */}
            {selectedCategoryEntry && (
              <div
                ref={flyoutRef}
                style={{ top: `${flyoutTop}px` }}
                className="mt-1.5 sm:mt-0 sm:absolute sm:left-full sm:pl-1.5 z-50"
              >
                <div className="w-72 sm:w-[310px] max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden max-h-[min(480px,74vh)]">
                  <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {selectedCategoryEntry.category.label}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {selectedCategoryEntry.items.length}{' '}
                        {selectedCategoryEntry.items.length === 1 ? 'form' : 'forms'} available
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2 space-y-1 bg-white">
                    {selectedCategoryEntry.items.length === 0 ? (
                      <div className="px-3 py-6 text-center space-y-2">
                        <p className="text-xs text-slate-500">
                          No forms in this category yet.
                        </p>
                        {canDesignTempForms && (
                          <button
                            type="button"
                            onClick={() => {
                              onDesignNewTempForm();
                              onClose?.();
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-900 border border-slate-200 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Design Temp Form</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      selectedCategoryEntry.items.map((item) => {
                        const Icon = item.icon;
                        const active = isItemActive(item);
                        return (
                          <div key={item.key} className="space-y-1">
                            <button
                              type="button"
                              onClick={() => handleActivateItem(item)}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                                active
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'text-slate-800 hover:bg-slate-100'
                              }`}
                              title={item.label}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <Icon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    active ? 'text-white' : 'text-slate-600'
                                  }`}
                                />
                                <span className="text-xs font-medium truncate">
                                  {item.label}
                                </span>
                              </span>
                              {item.kind === 'temporary' && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    item.isActiveTemp ? 'bg-emerald-600' : 'bg-slate-400'
                                  }`}
                                />
                              )}
                            </button>

                            {organizeMode && (
                              <div className="px-2 pb-1">
                                <select
                                  aria-label={`Category for ${item.label}`}
                                  value={selectedCategoryEntry.category.id}
                                  onChange={(e) =>
                                    handleMoveFormToCategory(
                                      item.key,
                                      e.target.value as FormCategoryId
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] text-slate-800 focus:outline-none focus:border-blue-600"
                                >
                                  {FORM_CATEGORIES.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      Move to: {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}

                    {organizeMode && unassignedTempItems.length > 0 && (
                      <div className="pt-2 mt-2 border-t border-slate-200 px-1">
                        <select
                          aria-label={`Add temporary form to ${selectedCategoryEntry.category.label}`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleMoveFormToCategory(
                                e.target.value,
                                selectedCategoryEntry.category.id
                              );
                            }
                          }}
                          className="w-full px-2 py-1.5 rounded-md bg-white border border-slate-200 text-[11px] text-slate-800 focus:outline-none focus:border-blue-600"
                        >
                          <option value="">+ Add Temp Form to this category...</option>
                          {unassignedTempItems.map((u) => (
                            <option key={u.key} value={u.key}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="px-3">
      <div className="rounded-xl border border-slate-800 bg-slate-800/50 overflow-hidden">
        {/* Top-level Category Dropdown Trigger */}
        <button
          type="button"
          onClick={onToggleOpen}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors ${
            hasAnyActiveItem
              ? 'bg-slate-800 text-white'
              : 'text-slate-100 hover:bg-slate-800/80'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-4 h-4 text-slate-200 shrink-0" />
            <span className="text-xs font-bold truncate">Category</span>
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-900/80 text-slate-200">
              {allowedCategories.length}
            </span>
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            )}
          </span>
        </button>

        {/* Collapsible Body with Thematic Category Groups */}
        {isOpen && (
          <div className="border-t border-slate-800 bg-[#0f172a]/70">
            {/* Compact Toolbar: Expand/Collapse All + Organize Forms */}
            <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900/80">
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="text-[10px] font-semibold text-slate-300 hover:text-white transition-colors"
              >
                {allExpanded ? 'Collapse All' : 'Expand All'}
              </button>
              <div className="flex items-center gap-2">
                {hasCustomOverrides && organizeMode && (
                  <button
                    type="button"
                    onClick={handleResetAssignments}
                    className="text-[10px] font-medium text-amber-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                    title="Reset all forms to their default categories"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOrganizeMode((prev) => !prev)}
                  className={`text-[10px] font-semibold inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                    organizeMode
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                  title="Assign or move forms into any of the categories"
                >
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  <span>{organizeMode ? 'Done' : 'Organize'}</span>
                </button>
              </div>
            </div>

            {/* Collapsible Thematic Category Groups */}
            <div className="py-1 divide-y divide-slate-800">
              {allowedCategories.map((category) => {
                const items = groupedByCategory.get(category.id) || [];
                const isCatOpen = Boolean(expandedCategories[category.id]);
                const hasActiveChild = items.some(isItemActive);

                return (
                  <div key={category.id}>
                    <button
                      type="button"
                      onClick={() => toggleCategory(category.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                        hasActiveChild
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                      }`}
                      title={category.label}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {isCatOpen ? (
                          <ChevronDown className="w-3 h-3 text-slate-300 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        <span className="text-[11px] font-medium truncate">
                          {category.label}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] font-mono tabular-nums shrink-0 ${
                          items.length > 0 ? 'text-slate-200' : 'text-slate-500'
                        }`}
                      >
                        {items.length}
                      </span>
                    </button>

                    {isCatOpen && (
                      <div className="bg-slate-900/90 border-t border-slate-800 py-1 space-y-0.5">
                        {items.length === 0 ? (
                          <div className="px-4 py-1.5 space-y-1.5">
                            <p className="text-[10px] text-white/75 italic">
                              No forms in this category yet
                            </p>
                            {canDesignTempForms && (
                              <button
                                type="button"
                                onClick={onDesignNewTempForm}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-white hover:underline transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Design Temp Form</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          items.map((item) => {
                            const Icon = item.icon;
                            const active = isItemActive(item);
                            return (
                              <div key={item.key} className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() => handleActivateItem(item)}
                                  className={`w-full flex items-center justify-between gap-2 pl-6 pr-3 py-1.5 text-left transition-colors ${
                                    active
                                      ? 'bg-blue-700 text-white'
                                      : 'text-white/95 hover:bg-black/20 hover:text-white'
                                  }`}
                                  title={item.label}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <Icon className="w-3 h-3 shrink-0" />
                                    <span className="text-[11px] font-medium truncate">
                                      {item.label}
                                    </span>
                                  </span>
                                  {item.kind === 'temporary' && (
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                        item.isActiveTemp ? 'bg-emerald-300' : 'bg-white/40'
                                      }`}
                                    />
                                  )}
                                </button>

                                {organizeMode && (
                                  <div className="pl-6 pr-3 pb-1">
                                    <select
                                      aria-label={`Category for ${item.label}`}
                                      value={category.id}
                                      onChange={(e) =>
                                        handleMoveFormToCategory(
                                          item.key,
                                          e.target.value as FormCategoryId
                                        )
                                      }
                                      className="w-full px-2 py-1 rounded bg-[#4f4f4f] border border-white/20 text-[10px] text-white focus:outline-none focus:border-white"
                                    >
                                      {FORM_CATEGORIES.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          Move to: {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}

                        {organizeMode && unassignedTempItems.length > 0 && (
                          <div className="px-4 pt-1 pb-1.5">
                            <select
                              aria-label={`Add temporary form to ${category.label}`}
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  handleMoveFormToCategory(e.target.value, category.id);
                                }
                              }}
                              className="w-full px-2 py-1 rounded bg-[#4f4f4f] border border-white/20 text-[10px] text-white focus:outline-none focus:border-white"
                            >
                              <option value="">+ Add Temp Form here...</option>
                              {unassignedTempItems.map((u) => (
                                <option key={u.key} value={u.key}>
                                  {u.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {organizeMode && (
              <div className="px-3 py-2 border-t border-white/15 bg-black/15 flex items-start gap-1.5">
                <FolderKanban className="w-3 h-3 text-white shrink-0 mt-0.5" />
                <p className="text-[10px] text-white/85 leading-snug">
                  Select a category on any form to organize it. Routes, permissions, and saved data stay unchanged.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
