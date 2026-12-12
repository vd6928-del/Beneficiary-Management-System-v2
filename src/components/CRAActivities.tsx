/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Form1CRAActivity, Beneficiary, CustomForm } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { ASSIGNABLE_FORMS, canAccessForm } from '../lib/roles';
import {
  DEFAULT_FORM_CATEGORY_MAP,
  FORM_CATEGORIES,
  loadCustomCategoryAssignments,
  type FormCategoryId,
} from '../data/formCategories';
import { ArrowRight, ClipboardList, Layers } from 'lucide-react';

interface CRAActivitiesProps {
  activities: Form1CRAActivity[];
  beneficiaries: Beneficiary[];
  onAdd: (act: Form1CRAActivity) => void;
  onUpdate: (act: Form1CRAActivity) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form1CRAActivity | null;
  onClearExternalEdit?: () => void;
  customForms?: CustomForm[];
  allowedThemes?: string[];
  onNavigateToForm?: (tabId: string) => void;
  onOpenTempForm?: (formId: string) => void;
}

type ConsoleThemeId = FormCategoryId | 'create_own_forms';

interface ConsoleRelatedFormItem {
  key: string;
  label: string;
  themeId: ConsoleThemeId;
  kind: 'predefined' | 'master' | 'finance' | 'custom';
  tabId?: string;
  tempFormId?: string;
  projectId?: string | null;
}

export default function CRAActivities({
  customForms = [],
  allowedThemes,
  onNavigateToForm,
  onOpenTempForm,
}: CRAActivitiesProps) {
  const { profile } = useAuth();

  // Dynamic Form Console: Theme & Related Form Selection
  const [selectedConsoleTheme, setSelectedConsoleTheme] = useState<ConsoleThemeId | ''>('');
  const [selectedRelatedFormKey, setSelectedRelatedFormKey] = useState<string>('');

  const customCategoryAssignments = useMemo(() => loadCustomCategoryAssignments(), []);

  const allConsoleForms = useMemo<ConsoleRelatedFormItem[]>(() => {
    const items: ConsoleRelatedFormItem[] = [];

    for (const f of ASSIGNABLE_FORMS) {
      if (f.key === 'tempForms' || f.key === 'cra') continue;
      if (profile && !canAccessForm(profile, f.key)) continue;
      const mappedTheme =
        customCategoryAssignments[f.key] ||
        DEFAULT_FORM_CATEGORY_MAP[f.key] ||
        f.categoryId;
      if (!mappedTheme) continue;
      const kind: ConsoleRelatedFormItem['kind'] =
        f.key === 'directory' || f.key === 'landRecords' || f.key === 'locationDirectory'
          ? 'master'
          : f.key.startsWith('finance')
            ? 'finance'
            : 'predefined';
      items.push({
        key: f.key,
        label: f.label,
        themeId: mappedTheme,
        kind,
        tabId: f.key,
      });
    }

    const activeCustom = customForms.filter((cf) => !cf.isArchived);

    for (const cf of activeCustom) {
      const assignedTheme = customCategoryAssignments[`temp:${cf.id}`];
      items.push({
        key: `temp:${cf.id}`,
        label: cf.title,
        themeId: assignedTheme || 'create_own_forms',
        kind: 'custom',
        tempFormId: cf.id,
        projectId: cf.projectId,
      });
    }

    return items;
  }, [profile, customForms, customCategoryAssignments]);

  const availableConsoleThemes = useMemo(() => {
    const allowedSet =
      Array.isArray(allowedThemes) && allowedThemes.length > 0
        ? new Set(allowedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean))
        : null;

    const list: Array<{ id: ConsoleThemeId; label: string; count: number }> = [];

    for (const cat of FORM_CATEGORIES) {
      if (
        allowedSet &&
        !allowedSet.has(cat.id.toLowerCase()) &&
        !allowedSet.has(cat.label.toLowerCase())
      ) {
        continue;
      }
      const count = allConsoleForms.filter((f) => f.themeId === cat.id).length;
      list.push({ id: cat.id, label: cat.label, count });
    }

    const ownFormsCount = allConsoleForms.filter((f) => f.themeId === 'create_own_forms').length;
    if (ownFormsCount > 0 || customForms.length > 0) {
      list.push({
        id: 'create_own_forms',
        label: 'Create Own Forms',
        count: ownFormsCount,
      });
    }

    return list;
  }, [allConsoleForms, allowedThemes, customForms.length]);

  const relatedFormsForTheme = useMemo(() => {
    if (!selectedConsoleTheme) return [];
    return allConsoleForms.filter((f) => f.themeId === selectedConsoleTheme);
  }, [allConsoleForms, selectedConsoleTheme]);

  const selectedRelatedForm = useMemo(
    () => relatedFormsForTheme.find((f) => f.key === selectedRelatedFormKey) || null,
    [relatedFormsForTheme, selectedRelatedFormKey]
  );

  const handleConsoleThemeChange = (nextThemeId: ConsoleThemeId | '') => {
    setSelectedConsoleTheme(nextThemeId);
    setSelectedRelatedFormKey('');
  };

  const handleOpenSelectedRelatedForm = () => {
    if (!selectedRelatedForm) return;
    if (selectedRelatedForm.kind === 'custom' && selectedRelatedForm.tempFormId) {
      onOpenTempForm?.(selectedRelatedForm.tempFormId);
    } else if (selectedRelatedForm.tabId) {
      onNavigateToForm?.(selectedRelatedForm.tabId);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center text-teal-700 shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Form 1: Dynamic Form Console</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Select a theme and related form to open directly.
            </p>
          </div>
        </div>
      </div>

      {/* Theme & Related Form Selection */}
      <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/40 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-700 shrink-0" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              Theme &amp; Related Form Selection
            </h3>
          </div>
          {selectedConsoleTheme && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-teal-100 text-teal-800">
              {relatedFormsForTheme.length}{' '}
              {relatedFormsForTheme.length === 1 ? 'Form' : 'Forms'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Theme
            </label>
            <select
              value={selectedConsoleTheme}
              onChange={(e) =>
                handleConsoleThemeChange(e.target.value as ConsoleThemeId | '')
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="">-- Select Theme --</option>
              {availableConsoleThemes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({t.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Related Form
            </label>
            <select
              value={selectedRelatedFormKey}
              onChange={(e) => setSelectedRelatedFormKey(e.target.value)}
              disabled={!selectedConsoleTheme || relatedFormsForTheme.length === 0}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="">
                {!selectedConsoleTheme
                  ? '-- Select Theme First --'
                  : relatedFormsForTheme.length === 0
                    ? '-- No forms mapped to this theme --'
                    : '-- Select Related Form --'}
              </option>
              {relatedFormsForTheme.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                  {item.kind === 'custom' ? ' (Create Own Form)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedRelatedForm && (
          <div className="pt-2 border-t border-teal-200/70 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {selectedRelatedForm.label}
              </div>
              <div className="text-[11px] text-slate-600">
                {selectedRelatedForm.kind === 'custom'
                  ? 'Create Own Form · Ready to open for data entry.'
                  : 'Related Portal Form · Click Open Form to switch directly.'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleOpenSelectedRelatedForm}
              className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition shadow-2xs"
            >
              <span>Open Form</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
