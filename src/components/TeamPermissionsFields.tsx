/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  Edit3,
  Eye,
  Layers,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ASSIGNABLE_FORMS, getFormsForThemes, type AccessMode } from '../lib/roles';
import { FORM_CATEGORIES } from '../data/formCategories';

interface CustomThemeDraftRow {
  id: string;
  label: string;
  selected: boolean;
}

interface TeamPermissionsFieldsProps {
  accessMode: AccessMode;
  onChangeAccessMode: (mode: AccessMode) => void;
  assignedForms: string[];
  onChangeAssignedForms: (forms: string[]) => void;
  assignedThemes: string[];
  onChangeAssignedThemes: (themes: string[]) => void;
  viewForms?: string[];
  onChangeViewForms?: (forms: string[]) => void;
  editForms?: string[];
  onChangeEditForms?: (forms: string[]) => void;
  compact?: boolean;
  disabled?: boolean;
}

const KNOWN_CATEGORY_MAP = new Map<string, string>(
  FORM_CATEGORIES.map((c) => [c.id, c.label])
);

function dedupeStringsCI(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function TeamPermissionsFields({
  accessMode,
  onChangeAccessMode,
  assignedForms,
  onChangeAssignedForms,
  assignedThemes,
  onChangeAssignedThemes,
  viewForms = [],
  onChangeViewForms,
  editForms = [],
  onChangeEditForms,
  compact = false,
  disabled = false,
}: TeamPermissionsFieldsProps) {
  const [themeSearch, setThemeSearch] = useState('');
  const [formSearch, setFormSearch] = useState('');
  const [filterFormsByTheme, setFilterFormsByTheme] = useState(true);
  const [customThemeRows, setCustomThemeRows] = useState<CustomThemeDraftRow[]>([]);

  const selectedThemeKeySet = useMemo(
    () => new Set(assignedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean)),
    [assignedThemes]
  );

  // Built-in themes + any already-assigned custom themes not currently in draft rows
  const baseThemeRows = useMemo(() => {
    const builtIn = FORM_CATEGORIES.map((cat) => ({
      id: cat.id,
      label: cat.label,
      formCount: ASSIGNABLE_FORMS.filter((f) => f.categoryId === cat.id).length,
      source: 'Standard' as const,
    }));
    const knownIds = new Set(FORM_CATEGORIES.map((c) => c.id.toLowerCase()));
    const knownLabels = new Set(FORM_CATEGORIES.map((c) => c.label.toLowerCase()));
    const draftKeys = new Set(
      customThemeRows.map((r) => r.label.trim().toLowerCase()).filter(Boolean)
    );
    const savedCustom = assignedThemes
      .map((t) => t.trim())
      .filter(
        (t) =>
          t &&
          !knownIds.has(t.toLowerCase()) &&
          !knownLabels.has(t.toLowerCase()) &&
          !draftKeys.has(t.toLowerCase())
      )
      .map((t) => ({
        id: t,
        label: t,
        formCount: 0,
        source: 'Custom' as const,
      }));
    return [...builtIn, ...savedCustom];
  }, [assignedThemes, customThemeRows]);

  const filteredThemes = useMemo(() => {
    const q = themeSearch.trim().toLowerCase();
    if (!q) return baseThemeRows;
    return baseThemeRows.filter((t) => t.label.toLowerCase().includes(q));
  }, [baseThemeRows, themeSearch]);

  const allVisibleThemesChecked =
    filteredThemes.length > 0 &&
    filteredThemes.every((t) => selectedThemeKeySet.has(t.id.toLowerCase()));

  const toggleTheme = (themeId: string) => {
    if (disabled) return;
    const key = themeId.trim().toLowerCase();
    if (selectedThemeKeySet.has(key)) {
      onChangeAssignedThemes(
        assignedThemes.filter((t) => t.trim().toLowerCase() !== key)
      );
    } else {
      onChangeAssignedThemes(dedupeStringsCI([...assignedThemes, themeId]));
    }
  };

  const toggleAllVisibleThemes = () => {
    if (disabled || filteredThemes.length === 0) return;
    if (allVisibleThemesChecked) {
      const visibleKeys = new Set(filteredThemes.map((t) => t.id.toLowerCase()));
      onChangeAssignedThemes(
        assignedThemes.filter((t) => !visibleKeys.has(t.trim().toLowerCase()))
      );
    } else {
      onChangeAssignedThemes(
        dedupeStringsCI([...assignedThemes, ...filteredThemes.map((t) => t.id)])
      );
    }
  };

  const handleAddThemeRow = () => {
    if (disabled) return;
    setCustomThemeRows((prev) => [
      ...prev,
      {
        id: `custom_theme_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: '',
        selected: true,
      },
    ]);
  };

  const handleUpdateCustomThemeRow = (
    id: string,
    patch: Partial<CustomThemeDraftRow>
  ) => {
    const existing = customThemeRows.find((r) => r.id === id);
    if (!existing) return;
    const oldClean = existing.label.trim();
    const updated = { ...existing, ...patch };
    const newClean = updated.label.trim();

    setCustomThemeRows((prev) => prev.map((r) => (r.id === id ? updated : r)));

    let nextThemes = [...assignedThemes];
    if (oldClean) {
      nextThemes = nextThemes.filter(
        (t) => t.trim().toLowerCase() !== oldClean.toLowerCase()
      );
    }
    if (updated.selected && newClean) {
      nextThemes = dedupeStringsCI([...nextThemes, newClean]);
    }
    onChangeAssignedThemes(nextThemes);
  };

  const handleRemoveCustomThemeRow = (id: string) => {
    const existing = customThemeRows.find((r) => r.id === id);
    setCustomThemeRows((prev) => prev.filter((r) => r.id !== id));
    if (existing?.label.trim()) {
      const key = existing.label.trim().toLowerCase();
      onChangeAssignedThemes(
        assignedThemes.filter((t) => t.trim().toLowerCase() !== key)
      );
    }
  };

  // Forms list (filtered by selected themes when toggle is active)
  const scopedForms = useMemo(() => {
    const base =
      filterFormsByTheme && assignedThemes.length > 0
        ? getFormsForThemes(assignedThemes)
        : [...ASSIGNABLE_FORMS];
    const q = formSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.shortLabel.toLowerCase().includes(q) ||
        (f.categoryId &&
          (KNOWN_CATEGORY_MAP.get(f.categoryId) || '')
            .toLowerCase()
            .includes(q))
    );
  }, [assignedThemes, filterFormsByTheme, formSearch]);

  const supportsPerFormMode = Boolean(onChangeViewForms && onChangeEditForms);

  // Effective per-form edit & view sets
  const effectiveEditSet = useMemo(() => {
    if (supportsPerFormMode) {
      return new Set(editForms);
    }
    return new Set(accessMode === 'edit' ? assignedForms : []);
  }, [supportsPerFormMode, editForms, accessMode, assignedForms]);

  const effectiveViewSet = useMemo(() => {
    if (supportsPerFormMode) {
      return new Set(viewForms.filter((k) => !effectiveEditSet.has(k)));
    }
    return new Set(accessMode === 'view_only' ? assignedForms : []);
  }, [supportsPerFormMode, viewForms, effectiveEditSet, accessMode, assignedForms]);

  const commitPerFormSelection = (
    nextAssigned: string[],
    nextEdit: string[],
    nextView: string[],
    fallbackMode?: AccessMode
  ) => {
    const cleanEdit = Array.from(new Set(nextEdit));
    const cleanEditSet = new Set(cleanEdit);
    const cleanView = Array.from(new Set(nextView.filter((k) => !cleanEditSet.has(k))));
    const cleanAssigned = Array.from(
      new Set([...nextAssigned, ...cleanEdit, ...cleanView])
    );

    onChangeAssignedForms(cleanAssigned);
    onChangeEditForms?.(cleanEdit);
    onChangeViewForms?.(cleanView);

    if (cleanEdit.length > 0) {
      onChangeAccessMode('edit');
    } else if (cleanView.length > 0) {
      onChangeAccessMode('view_only');
    } else if (fallbackMode) {
      onChangeAccessMode(fallbackMode);
    }
  };

  const allVisibleFormsChecked =
    scopedForms.length > 0 &&
    scopedForms.every((f) => assignedForms.includes(f.key));

  const allVisibleDataEditChecked =
    scopedForms.length > 0 &&
    scopedForms.every((f) => effectiveEditSet.has(f.key));

  const allVisibleViewOnlyChecked =
    scopedForms.length > 0 &&
    scopedForms.every((f) => effectiveViewSet.has(f.key));

  const toggleForm = (key: string) => {
    if (disabled) return;
    const isCurrentlySelected = assignedForms.includes(key);
    if (isCurrentlySelected) {
      const nextAssigned = assignedForms.filter((f) => f !== key);
      if (supportsPerFormMode) {
        commitPerFormSelection(
          nextAssigned,
          editForms.filter((f) => f !== key),
          viewForms.filter((f) => f !== key)
        );
      } else {
        onChangeAssignedForms(nextAssigned);
      }
    } else {
      const nextAssigned = [...assignedForms, key];
      if (supportsPerFormMode) {
        const defaultToView =
          accessMode === 'view_only' && editForms.length === 0;
        commitPerFormSelection(
          nextAssigned,
          defaultToView ? editForms : [...editForms, key],
          defaultToView ? [...viewForms, key] : viewForms.filter((f) => f !== key)
        );
      } else {
        onChangeAssignedForms(nextAssigned);
      }
    }
  };

  const toggleAllVisibleForms = () => {
    if (disabled || scopedForms.length === 0) return;
    const visibleKeys = scopedForms.map((f) => f.key);
    const visibleSet = new Set(visibleKeys);

    if (allVisibleFormsChecked) {
      const nextAssigned = assignedForms.filter((k) => !visibleSet.has(k));
      if (supportsPerFormMode) {
        commitPerFormSelection(
          nextAssigned,
          editForms.filter((k) => !visibleSet.has(k)),
          viewForms.filter((k) => !visibleSet.has(k))
        );
      } else {
        onChangeAssignedForms(nextAssigned);
      }
    } else {
      const nextAssigned = Array.from(new Set([...assignedForms, ...visibleKeys]));
      if (supportsPerFormMode) {
        const nextEdit = [...editForms];
        const nextView = [...viewForms];
        const defaultToView =
          accessMode === 'view_only' && editForms.length === 0;
        for (const key of visibleKeys) {
          if (!effectiveEditSet.has(key) && !effectiveViewSet.has(key)) {
            if (defaultToView) nextView.push(key);
            else nextEdit.push(key);
          }
        }
        commitPerFormSelection(nextAssigned, nextEdit, nextView);
      } else {
        onChangeAssignedForms(nextAssigned);
      }
    }
  };

  const toggleRowDataEdit = (formKey: string) => {
    if (disabled) return;
    if (!supportsPerFormMode) {
      if (!assignedForms.includes(formKey)) {
        onChangeAssignedForms([...assignedForms, formKey]);
        onChangeAccessMode('edit');
      } else {
        onChangeAccessMode(accessMode === 'edit' ? 'view_only' : 'edit');
      }
      return;
    }

    if (effectiveEditSet.has(formKey)) {
      // Uncheck Data Edit for ONLY this form
      const nextEdit = editForms.filter((k) => k !== formKey);
      const nextView = viewForms.filter((k) => k !== formKey);
      const nextAssigned = assignedForms.filter((k) => k !== formKey);
      commitPerFormSelection(nextAssigned, nextEdit, nextView);
    } else {
      // Check Data Edit for ONLY this form (and uncheck View Only for this form)
      const nextEdit = [...editForms, formKey];
      const nextView = viewForms.filter((k) => k !== formKey);
      const nextAssigned = Array.from(new Set([...assignedForms, formKey]));
      commitPerFormSelection(nextAssigned, nextEdit, nextView, 'edit');
    }
  };

  const toggleRowViewOnly = (formKey: string) => {
    if (disabled) return;
    if (!supportsPerFormMode) {
      if (!assignedForms.includes(formKey)) {
        onChangeAssignedForms([...assignedForms, formKey]);
        onChangeAccessMode('view_only');
      } else {
        onChangeAccessMode(accessMode === 'view_only' ? 'edit' : 'view_only');
      }
      return;
    }

    if (effectiveViewSet.has(formKey)) {
      // Uncheck View Only for ONLY this form
      const nextView = viewForms.filter((k) => k !== formKey);
      const nextEdit = editForms.filter((k) => k !== formKey);
      const nextAssigned = assignedForms.filter((k) => k !== formKey);
      commitPerFormSelection(nextAssigned, nextEdit, nextView);
    } else {
      // Check View Only for ONLY this form (and uncheck Data Edit for this form)
      const nextView = [...viewForms, formKey];
      const nextEdit = editForms.filter((k) => k !== formKey);
      const nextAssigned = Array.from(new Set([...assignedForms, formKey]));
      commitPerFormSelection(nextAssigned, nextEdit, nextView, 'view_only');
    }
  };

  const toggleAllVisibleDataEdit = () => {
    if (disabled || scopedForms.length === 0) return;
    if (!supportsPerFormMode) {
      onChangeAccessMode(accessMode === 'edit' ? 'view_only' : 'edit');
      return;
    }
    const visibleKeys = scopedForms.map((f) => f.key);
    const visibleSet = new Set(visibleKeys);

    if (allVisibleDataEditChecked) {
      const nextEdit = editForms.filter((k) => !visibleSet.has(k));
      const nextView = viewForms.filter((k) => !visibleSet.has(k));
      const nextAssigned = assignedForms.filter((k) => !visibleSet.has(k));
      commitPerFormSelection(nextAssigned, nextEdit, nextView);
    } else {
      const nextEdit = Array.from(new Set([...editForms, ...visibleKeys]));
      const nextView = viewForms.filter((k) => !visibleSet.has(k));
      const nextAssigned = Array.from(new Set([...assignedForms, ...visibleKeys]));
      commitPerFormSelection(nextAssigned, nextEdit, nextView, 'edit');
    }
  };

  const toggleAllVisibleViewOnly = () => {
    if (disabled || scopedForms.length === 0) return;
    if (!supportsPerFormMode) {
      onChangeAccessMode(accessMode === 'view_only' ? 'edit' : 'view_only');
      return;
    }
    const visibleKeys = scopedForms.map((f) => f.key);
    const visibleSet = new Set(visibleKeys);

    if (allVisibleViewOnlyChecked) {
      const nextView = viewForms.filter((k) => !visibleSet.has(k));
      const nextEdit = editForms.filter((k) => !visibleSet.has(k));
      const nextAssigned = assignedForms.filter((k) => !visibleSet.has(k));
      commitPerFormSelection(nextAssigned, nextEdit, nextView);
    } else {
      const nextView = Array.from(new Set([...viewForms, ...visibleKeys]));
      const nextEdit = editForms.filter((k) => !visibleSet.has(k));
      const nextAssigned = Array.from(new Set([...assignedForms, ...visibleKeys]));
      commitPerFormSelection(nextAssigned, nextEdit, nextView, 'view_only');
    }
  };

  const handleClearAllForms = () => {
    if (disabled) return;
    if (supportsPerFormMode) {
      commitPerFormSelection([], [], [], 'edit');
    } else {
      onChangeAssignedForms([]);
    }
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* 1. Theme Assignment Table (with Checkboxes & "+ Add Row") */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 text-purple-600 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">Theme Assignment Table</h4>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              ·{' '}
              {assignedThemes.length === 0
                ? 'All Themes'
                : `${assignedThemes.length} selected`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {assignedThemes.length > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setCustomThemeRows((prev) =>
                    prev.map((r) => ({ ...r, selected: false }))
                  );
                  onChangeAssignedThemes([]);
                }}
                className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded transition whitespace-nowrap"
              >
                Clear (All)
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={handleAddThemeRow}
              className="px-2.5 py-1.5 rounded-md bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Row
            </button>
          </div>
        </div>

        <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={themeSearch}
              onChange={(e) => setThemeSearch(e.target.value)}
              placeholder="Search themes..."
              className="w-full pl-8 pr-2.5 py-1 border border-slate-200 rounded-md text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            {filteredThemes.length + customThemeRows.length} theme(s)
          </span>
        </div>

        <div className={`overflow-x-auto ${compact ? 'max-h-48' : 'max-h-60'} overflow-y-auto`}>
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
              <tr>
                <th className="py-2 px-3 text-center w-12">
                  <input
                    type="checkbox"
                    disabled={disabled || filteredThemes.length === 0}
                    checked={allVisibleThemesChecked}
                    onChange={toggleAllVisibleThemes}
                    aria-label="Select all visible themes"
                    className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                  />
                </th>
                <th className="py-2 px-2.5 font-semibold text-center w-10">#</th>
                <th className="py-2 px-3 font-semibold min-w-[200px]">Theme / Category</th>
                <th className="py-2 px-3 font-semibold text-right w-28">Linked Forms</th>
                <th className="py-2 px-3 font-semibold text-right w-24">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredThemes.map((theme, idx) => {
                const checked = selectedThemeKeySet.has(theme.id.toLowerCase());
                return (
                  <tr
                    key={theme.id}
                    onClick={() => toggleTheme(theme.id)}
                    className={`cursor-pointer transition-colors ${
                      checked ? 'bg-purple-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td
                      className="py-2 px-3 text-center align-middle"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => toggleTheme(theme.id)}
                        aria-label={`Select theme ${theme.label}`}
                        className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900">
                      {theme.label}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[11px] text-slate-600">
                      {theme.formCount > 0 ? `${theme.formCount} form(s)` : 'Custom'}
                    </td>
                    <td className="py-2 px-3 text-right text-[11px] text-slate-400">
                      {checked ? (
                        <span className="font-semibold text-purple-700">Assigned</span>
                      ) : (
                        <span>{theme.source}</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {customThemeRows.map((cRow, cIdx) => (
                <tr
                  key={cRow.id}
                  className={cRow.selected ? 'bg-purple-50/60' : 'hover:bg-slate-50'}
                >
                  <td className="py-2 px-3 text-center align-middle">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={cRow.selected}
                      onChange={(e) =>
                        handleUpdateCustomThemeRow(cRow.id, {
                          selected: e.target.checked,
                        })
                      }
                      aria-label={`Select custom theme row ${cIdx + 1}`}
                      className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                    />
                  </td>
                  <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                    {filteredThemes.length + cIdx + 1}
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      disabled={disabled}
                      value={cRow.label}
                      onChange={(e) =>
                        handleUpdateCustomThemeRow(cRow.id, { label: e.target.value })
                      }
                      placeholder="Enter new theme name..."
                      className="w-full px-2.5 py-1 border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </td>
                  <td className="py-2 px-3 text-right text-[11px] text-purple-700 font-medium">
                    New Theme
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleRemoveCustomThemeRow(cRow.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                      title="Remove custom theme row"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Form Assignment Table (One-by-One Checkbox Selection + Per-Form Data Edit / View Only) */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ClipboardList className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">Form Assignment Table</h4>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              ·{' '}
              {assignedForms.length === 0
                ? 'All Forms'
                : `${assignedForms.length} selected`}
            </span>
            {supportsPerFormMode && (effectiveEditSet.size > 0 || effectiveViewSet.size > 0) ? (
              <>
                <span className="text-[11px] text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-semibold font-mono tabular-nums text-emerald-700">
                  {effectiveEditSet.size} Data Edit
                </span>
                <span className="text-[11px] text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-semibold font-mono tabular-nums text-amber-700">
                  {effectiveViewSet.size} View Only
                </span>
              </>
            ) : (
              <>
                <span className="text-[11px] text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-semibold text-slate-600">
                  Default:{' '}
                  <span
                    className={
                      accessMode === 'view_only' ? 'text-amber-700' : 'text-emerald-700'
                    }
                  >
                    {accessMode === 'view_only' ? 'View Only' : 'Data Edit'}
                  </span>
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 text-[11px] shrink-0">
            {assignedThemes.length > 0 && (
              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={filterFormsByTheme}
                  onChange={(e) => setFilterFormsByTheme(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Match selected themes</span>
              </label>
            )}
            {(assignedForms.length > 0 || effectiveEditSet.size > 0 || effectiveViewSet.size > 0) && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleClearAllForms}
                className="font-semibold text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
              >
                Clear (All)
              </button>
            )}
          </div>
        </div>

        <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={formSearch}
              onChange={(e) => setFormSearch(e.target.value)}
              placeholder="Search forms..."
              className="w-full pl-8 pr-2.5 py-1 border border-slate-200 rounded-md text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            Showing {scopedForms.length} form(s)
          </span>
        </div>

        <div className={`overflow-x-auto ${compact ? 'max-h-52' : 'max-h-64'} overflow-y-auto`}>
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
              <tr>
                <th className="py-2 px-3 text-center w-12">
                  <input
                    type="checkbox"
                    disabled={disabled || scopedForms.length === 0}
                    checked={allVisibleFormsChecked}
                    onChange={toggleAllVisibleForms}
                    aria-label="Select all visible forms"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
                <th className="py-2 px-2.5 font-semibold text-center w-10">#</th>
                <th className="py-2 px-3 font-semibold min-w-[200px]">Form Name</th>
                <th className="py-2 px-3 font-semibold min-w-[150px]">Theme / Category</th>
                <th className="py-2 px-3 font-semibold text-center w-32 whitespace-nowrap">
                  <label className="inline-flex items-center justify-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={disabled || scopedForms.length === 0}
                      checked={allVisibleDataEditChecked}
                      onChange={toggleAllVisibleDataEdit}
                      aria-label="Select Data Edit for all visible forms"
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span
                      className={
                        effectiveEditSet.size > 0
                          ? 'text-emerald-700 font-bold'
                          : 'text-slate-600'
                      }
                    >
                      Data Edit
                    </span>
                  </label>
                </th>
                <th className="py-2 px-3 font-semibold text-center w-32 whitespace-nowrap">
                  <label className="inline-flex items-center justify-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={disabled || scopedForms.length === 0}
                      checked={allVisibleViewOnlyChecked}
                      onChange={toggleAllVisibleViewOnly}
                      aria-label="Select View Only for all visible forms"
                      className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <span
                      className={
                        effectiveViewSet.size > 0
                          ? 'text-amber-700 font-bold'
                          : 'text-slate-600'
                      }
                    >
                      View Only
                    </span>
                  </label>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scopedForms.map((form, idx) => {
                const checked = assignedForms.includes(form.key);
                const dataEditChecked = effectiveEditSet.has(form.key);
                const viewOnlyChecked = effectiveViewSet.has(form.key);
                const themeLabel = form.categoryId
                  ? KNOWN_CATEGORY_MAP.get(form.categoryId) || form.categoryId
                  : 'Temporary Forms';
                return (
                  <tr
                    key={form.key}
                    onClick={() => toggleForm(form.key)}
                    className={`cursor-pointer transition-colors ${
                      dataEditChecked
                        ? 'bg-emerald-50/40'
                        : viewOnlyChecked
                          ? 'bg-amber-50/40'
                          : checked
                            ? 'bg-blue-50/50'
                            : 'hover:bg-slate-50'
                    }`}
                  >
                    <td
                      className="py-2 px-3 text-center align-middle"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => toggleForm(form.key)}
                        aria-label={`Select form ${form.label}`}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900">
                      {form.label}
                    </td>
                    <td className="py-2 px-3 text-[11px] text-slate-600">
                      {themeLabel}
                    </td>
                    <td
                      className="py-2 px-3 text-center align-middle"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={dataEditChecked}
                        onChange={() => toggleRowDataEdit(form.key)}
                        aria-label={`Data Edit permission for ${form.label}`}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                    </td>
                    <td
                      className="py-2 px-3 text-center align-middle"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={viewOnlyChecked}
                        onChange={() => toggleRowViewOnly(form.key)}
                        aria-label={`View Only permission for ${form.label}`}
                        className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                    </td>
                  </tr>
                );
              })}
              {scopedForms.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-5 px-4 text-center text-[11px] text-slate-500">
                    No forms match the current search/theme filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function TeamPermissionBadges({
  role,
  accessMode,
  assignedForms,
  assignedThemes,
  viewForms,
  editForms,
  hiddenForms,
  canCreateTempForms,
  canCreateFieldWorkers,
  canAssignVillagesToFieldWorkers,
}: {
  role: string;
  accessMode?: AccessMode | null;
  assignedForms?: string[] | null;
  assignedThemes?: string[] | null;
  viewForms?: string[] | null;
  editForms?: string[] | null;
  hiddenForms?: string[] | null;
  canCreateTempForms?: boolean | null;
  canCreateFieldWorkers?: boolean | null;
  canAssignVillagesToFieldWorkers?: boolean | null;
}) {
  if (role === 'admin') {
    return (
      <span className="text-[11px] font-semibold text-rose-700">
        Full Access · All Forms &amp; Themes
      </span>
    );
  }

  const isViewOnly = accessMode === 'view_only';
  const formKeys = Array.isArray(assignedForms) ? assignedForms.filter(Boolean) : [];
  const themeIds = Array.isArray(assignedThemes) ? assignedThemes.filter(Boolean) : [];
  const viewList = Array.isArray(viewForms) ? viewForms.filter(Boolean) : [];
  const editList = Array.isArray(editForms) ? editForms.filter(Boolean) : [];
  const hideList = Array.isArray(hiddenForms) ? hiddenForms.filter(Boolean) : [];

  const formNames = formKeys.map(
    (k) => ASSIGNABLE_FORMS.find((f) => f.key === k)?.shortLabel || k
  );
  const themeNames = themeIds.map(
    (id) =>
      FORM_CATEGORIES.find(
        (c) => c.id === id || c.label.toLowerCase() === id.toLowerCase()
      )?.label || id
  );

  if (role === 'team_member') {
    const parts: string[] = [
      `View: ${viewList.length > 0 ? viewList.length : 'All'}`,
      `Edit/Fill: ${editList.length > 0 ? editList.length : isViewOnly ? '0' : 'All'}`,
    ];
    if (hideList.length > 0) parts.push(`Hidden: ${hideList.length}`);
    parts.push(
      themeIds.length === 0
        ? 'All Themes'
        : themeIds.length === 1
          ? `Theme: ${themeNames[0]}`
          : `${themeIds.length} Themes`
    );
    if (canCreateTempForms) parts.push('Temp Forms');
    if (canCreateFieldWorkers) parts.push('Create FW');
    if (canAssignVillagesToFieldWorkers) parts.push('Assign Villages FW');

    return (
      <div
        className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600"
        title={themeNames.length > 0 ? `Themes: ${themeNames.join(', ')}` : undefined}
      >
        <span className="font-semibold text-cyan-800 inline-flex items-center gap-1">
          <Eye className="w-3 h-3 shrink-0" />
          {parts[0]}
        </span>
        {parts.slice(1).map((p) => (
          <React.Fragment key={p}>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-medium">{p}</span>
          </React.Fragment>
        ))}
      </div>
    );
  }

  const hasPerFormSplit = editList.length > 0 && viewList.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
      {hasPerFormSplit ? (
        <>
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
            <Edit3 className="w-3 h-3" />
            {editList.length} Edit
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
            <Eye className="w-3 h-3" />
            {viewList.length} View Only
          </span>
        </>
      ) : (
        <span
          className={`inline-flex items-center gap-1 font-semibold ${
            isViewOnly ? 'text-amber-700' : 'text-emerald-700'
          }`}
        >
          {isViewOnly ? <Eye className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
          {isViewOnly ? 'View Only' : 'Data Edit'}
        </span>
      )}
      <span aria-hidden="true" className="text-slate-300">·</span>
      <span
        title={formNames.length > 0 ? `Assigned Forms: ${formNames.join(', ')}` : 'All Forms'}
      >
        {formKeys.length === 0
          ? 'All Forms'
          : formKeys.length <= 2
            ? formNames.join(', ')
            : `${formKeys.length} Forms`}
      </span>
      <span aria-hidden="true" className="text-slate-300">·</span>
      <span
        title={themeNames.length > 0 ? `Assigned Themes: ${themeNames.join(', ')}` : 'All Themes'}
      >
        {themeIds.length === 0
          ? 'All Themes'
          : themeIds.length === 1
            ? themeNames[0]
            : `${themeIds.length} Themes`}
      </span>
    </div>
  );
}
