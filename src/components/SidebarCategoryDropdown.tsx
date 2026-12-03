/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  FileText,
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

export interface CategorizableFormItem {
  key: string; // e.g. 'cra', 'directory', or 'temp:<id>'
  label: string;
  badgeText?: string;
  icon: React.ComponentType<{ className?: string }>;
  kind: 'predefined' | 'master' | 'temporary';
  tabId?: string;
  tempFormId?: string;
  isActiveTemp?: boolean;
}

interface SidebarCategoryDropdownProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  activeTab: string;
  activeTempFormId: string | null;
  tempFormInitialMode: 'list' | 'design' | 'fill' | 'import';
  predefinedItems: CategorizableFormItem[];
  tempForms: CustomForm[];
  canDesignTempForms: boolean;
  onSelectTab: (tabId: string) => void;
  onOpenTempForm: (formId: string) => void;
  onDesignNewTempForm: () => void;
}

export default function SidebarCategoryDropdown({
  isOpen,
  onToggleOpen,
  activeTab,
  activeTempFormId,
  tempFormInitialMode,
  predefinedItems,
  tempForms,
  canDesignTempForms,
  onSelectTab,
  onOpenTempForm,
  onDesignNewTempForm,
}: SidebarCategoryDropdownProps) {
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [organizeMode, setOrganizeMode] = useState<boolean>(false);
  const [customAssignments, setCustomAssignments] = useState<Record<string, FormCategoryId>>(() =>
    loadCustomCategoryAssignments()
  );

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
    return activeTab === item.tabId;
  };

  const hasAnyActiveItem = useMemo(
    () => allItems.some((item) => Boolean(getAssignedCategory(item)) && isItemActive(item)),
    [allItems, activeTab, activeTempFormId, tempFormInitialMode, customAssignments]
  );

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
  };

  const handleResetAssignments = () => {
    clearCustomCategoryAssignments();
    setCustomAssignments({});
  };

  const hasCustomOverrides = Object.keys(customAssignments).length > 0;

  return (
    <div className="px-3">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
        {/* Top-level Category Dropdown Trigger */}
        <button
          type="button"
          onClick={onToggleOpen}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors ${
            hasAnyActiveItem
              ? 'bg-teal-600/20 text-teal-300'
              : 'text-slate-200 hover:bg-slate-800/70'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-4 h-4 text-teal-400 shrink-0" />
            <span className="text-xs font-bold truncate">Category</span>
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
              {FORM_CATEGORIES.length}
            </span>
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </span>
        </button>

        {/* Collapsible Body with All 16 Category Groups */}
        {isOpen && (
          <div className="border-t border-slate-800 bg-slate-900/50">
            {/* Compact Toolbar: Expand/Collapse All + Organize Forms */}
            <div className="px-3 py-1.5 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-slate-950/40">
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="text-[10px] font-semibold text-slate-400 hover:text-white transition-colors"
              >
                {allExpanded ? 'Collapse All' : 'Expand All'}
              </button>
              <div className="flex items-center gap-2">
                {hasCustomOverrides && organizeMode && (
                  <button
                    type="button"
                    onClick={handleResetAssignments}
                    className="text-[10px] font-medium text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 transition-colors"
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
                      ? 'bg-teal-600/25 text-teal-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Assign or move forms into any of the 16 categories"
                >
                  <SlidersHorizontal className="w-2.5 h-2.5" />
                  <span>{organizeMode ? 'Done' : 'Organize'}</span>
                </button>
              </div>
            </div>

            {/* 16 Collapsible Thematic Category Groups */}
            <div className="py-1 divide-y divide-slate-800/60">
              {FORM_CATEGORIES.map((category) => {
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
                          ? 'bg-teal-600/15 text-teal-200'
                          : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                      }`}
                      title={category.label}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {isCatOpen ? (
                          <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                        <span className="text-[11px] font-medium truncate">
                          {category.label}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] font-mono tabular-nums shrink-0 ${
                          items.length > 0 ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {items.length}
                      </span>
                    </button>

                    {isCatOpen && (
                      <div className="bg-slate-950/55 border-t border-slate-800/60 py-1 space-y-0.5">
                        {items.length === 0 ? (
                          <div className="px-4 py-1.5 space-y-1.5">
                            <p className="text-[10px] text-slate-500 italic">
                              No forms in this category yet
                            </p>
                            {canDesignTempForms && (
                              <button
                                type="button"
                                onClick={onDesignNewTempForm}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-400 hover:text-teal-300 transition-colors"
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
                                  onClick={() => {
                                    if (item.kind === 'temporary' && item.tempFormId) {
                                      onOpenTempForm(item.tempFormId);
                                    } else if (item.tabId) {
                                      onSelectTab(item.tabId);
                                    }
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 pl-6 pr-3 py-1.5 text-left transition-colors ${
                                    active
                                      ? 'bg-blue-600 text-white'
                                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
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
                                        item.isActiveTemp ? 'bg-emerald-400' : 'bg-slate-500'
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
                                      className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-200 focus:outline-none focus:border-teal-400"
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

                        {/* In Organize Mode, allow placing any unassigned Temporary Form directly into this category */}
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
                              className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10px] text-teal-300 focus:outline-none focus:border-teal-400"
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

            {/* Footer note when Organize mode is active */}
            {organizeMode && (
              <div className="px-3 py-2 border-t border-slate-800 bg-slate-950/60 flex items-start gap-1.5">
                <FolderKanban className="w-3 h-3 text-teal-400 shrink-0 mt-0.5" />
                <p className="text-[10px] text-slate-400 leading-snug">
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
