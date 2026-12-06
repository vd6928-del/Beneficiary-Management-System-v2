/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Check, ClipboardList, Edit3, Eye, Layers } from 'lucide-react';
import { ASSIGNABLE_FORMS, type AccessMode } from '../lib/roles';
import { FORM_CATEGORIES } from '../data/formCategories';

interface TeamPermissionsFieldsProps {
  accessMode: AccessMode;
  onChangeAccessMode: (mode: AccessMode) => void;
  assignedForms: string[];
  onChangeAssignedForms: (forms: string[]) => void;
  assignedThemes: string[];
  onChangeAssignedThemes: (themes: string[]) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function TeamPermissionsFields({
  accessMode,
  onChangeAccessMode,
  assignedForms,
  onChangeAssignedForms,
  assignedThemes,
  onChangeAssignedThemes,
  compact = false,
  disabled = false,
}: TeamPermissionsFieldsProps) {
  const toggleForm = (key: string) => {
    if (disabled) return;
    if (assignedForms.includes(key)) {
      onChangeAssignedForms(assignedForms.filter((f) => f !== key));
    } else {
      onChangeAssignedForms([...assignedForms, key]);
    }
  };

  const toggleTheme = (categoryId: string) => {
    if (disabled) return;
    if (assignedThemes.includes(categoryId)) {
      onChangeAssignedThemes(assignedThemes.filter((t) => t !== categoryId));
    } else {
      onChangeAssignedThemes([...assignedThemes, categoryId]);
    }
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* 1. Data Edit vs View Only */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-700">
            Access Permission (Data Edit / View Only)
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
              accessMode === 'view_only'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {accessMode === 'view_only' ? 'View Only' : 'Data Edit Enabled'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeAccessMode('edit')}
            className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition ${
              accessMode === 'edit'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            } disabled:opacity-60`}
          >
            <Edit3
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                accessMode === 'edit' ? 'text-white' : 'text-emerald-600'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold leading-tight">Data Edit</div>
              <div
                className={`text-[10px] mt-0.5 leading-snug ${
                  accessMode === 'edit' ? 'text-emerald-50' : 'text-slate-500'
                }`}
              >
                Can fill forms, add new records, and edit assigned data
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeAccessMode('view_only')}
            className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition ${
              accessMode === 'view_only'
                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            } disabled:opacity-60`}
          >
            <Eye
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                accessMode === 'view_only' ? 'text-white' : 'text-amber-600'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold leading-tight">View Only</div>
              <div
                className={`text-[10px] mt-0.5 leading-snug ${
                  accessMode === 'view_only' ? 'text-amber-50' : 'text-slate-500'
                }`}
              >
                Strictly read-only access — cannot add, edit, or delete data
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* 2. Assign Forms */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
            <ClipboardList className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>
              Assign Forms (
              {assignedForms.length === 0
                ? 'All Forms'
                : `${assignedForms.length} selected`}
              )
            </span>
          </span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChangeAssignedForms(ASSIGNABLE_FORMS.map((f) => f.key))
              }
              className="text-blue-600 hover:underline font-semibold disabled:opacity-50"
            >
              Select All
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeAssignedForms([])}
              className="text-slate-500 hover:underline font-semibold disabled:opacity-50"
            >
              All Forms (Clear)
            </button>
          </div>
        </div>
        <p className="text-[10px] text-slate-500">
          Leave empty to grant access to all forms, or pick specific forms this member can open and submit.
        </p>
        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-0.5">
          {ASSIGNABLE_FORMS.map((form) => {
            const selected = assignedForms.includes(form.key);
            return (
              <button
                key={form.key}
                type="button"
                disabled={disabled}
                onClick={() => toggleForm(form.key)}
                className={`px-2 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                  selected
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                } disabled:opacity-60`}
                title={form.label}
              >
                {selected && <Check className="w-3 h-3 shrink-0" />}
                <span>{form.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Assign Themes / Categories */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-purple-600 shrink-0" />
            <span>
              Assign Themes (
              {assignedThemes.length === 0
                ? 'All Themes'
                : `${assignedThemes.length} selected`}
              )
            </span>
          </span>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChangeAssignedThemes(FORM_CATEGORIES.map((c) => c.id))
              }
              className="text-purple-600 hover:underline font-semibold disabled:opacity-50"
            >
              Select All
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeAssignedThemes([])}
              className="text-slate-500 hover:underline font-semibold disabled:opacity-50"
            >
              All Themes (Clear)
            </button>
          </div>
        </div>
        <p className="text-[10px] text-slate-500">
          Leave empty for all themes, or assign specific thematic categories for this team member.
        </p>
        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-0.5">
          {FORM_CATEGORIES.map((cat) => {
            const selected = assignedThemes.includes(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                disabled={disabled}
                onClick={() => toggleTheme(cat.id)}
                className={`px-2 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                  selected
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                } disabled:opacity-60`}
                title={cat.label}
              >
                {selected && <Check className="w-3 h-3 shrink-0" />}
                <span>{cat.label}</span>
              </button>
            );
          })}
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
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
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
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold bg-sky-50 text-sky-800 border-sky-200"
          title={
            viewList.length > 0
              ? `View Forms: ${viewList.map((k) => ASSIGNABLE_FORMS.find((f) => f.key === k)?.shortLabel || k).join(', ')}`
              : 'All Visible Forms'
          }
        >
          <Eye className="w-2.5 h-2.5" />
          View: {viewList.length > 0 ? `${viewList.length}` : 'All'}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${
            editList.length > 0 || !isViewOnly
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
          title={
            editList.length > 0
              ? `Edit/Fill Forms: ${editList.map((k) => ASSIGNABLE_FORMS.find((f) => f.key === k)?.shortLabel || k).join(', ')}`
              : isViewOnly
                ? 'View Only'
                : 'Edit Enabled'
          }
        >
          <Edit3 className="w-2.5 h-2.5" />
          Edit/Fill: {editList.length > 0 ? `${editList.length}` : isViewOnly ? '0' : 'All'}
        </span>
        {hideList.length > 0 && (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold bg-rose-50 text-rose-700 border-rose-200"
            title={`Hidden Forms: ${hideList.map((k) => ASSIGNABLE_FORMS.find((f) => f.key === k)?.shortLabel || k).join(', ')}`}
          >
            Hidden: {hideList.length}
          </span>
        )}
        <span
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
            themeIds.length > 0
              ? 'bg-purple-50 text-purple-700 border-purple-200'
              : 'bg-slate-50 text-slate-600 border-slate-200'
          }`}
          title={themeNames.length > 0 ? `Assigned Themes: ${themeNames.join(', ')}` : 'All Themes'}
        >
          <Layers className="w-2.5 h-2.5 shrink-0" />
          {themeIds.length === 0
            ? 'All Themes'
            : themeIds.length === 1
              ? themeNames[0]
              : `${themeIds.length} Themes`}
        </span>
        {canCreateTempForms && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold bg-indigo-50 text-indigo-700 border-indigo-200">
            + Temp Form
          </span>
        )}
        {canCreateFieldWorkers && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold bg-teal-50 text-teal-700 border-teal-200">
            + Create FW
          </span>
        )}
        {canAssignVillagesToFieldWorkers && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold bg-amber-50 text-amber-800 border-amber-200">
            + Assign Village FW
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${
          isViewOnly
            ? 'bg-amber-50 text-amber-800 border-amber-200'
            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
        }`}
      >
        {isViewOnly ? <Eye className="w-2.5 h-2.5" /> : <Edit3 className="w-2.5 h-2.5" />}
        {isViewOnly ? 'View Only' : 'Data Edit'}
      </span>

      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
          formKeys.length > 0
            ? 'bg-blue-50 text-blue-700 border-blue-200'
            : 'bg-slate-50 text-slate-600 border-slate-200'
        }`}
        title={formNames.length > 0 ? `Assigned Forms: ${formNames.join(', ')}` : 'All Forms'}
      >
        <ClipboardList className="w-2.5 h-2.5 shrink-0" />
        {formKeys.length === 0
          ? 'All Forms'
          : formKeys.length <= 2
            ? formNames.join(', ')
            : `${formKeys.length} Forms`}
      </span>

      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
          themeIds.length > 0
            ? 'bg-purple-50 text-purple-700 border-purple-200'
            : 'bg-slate-50 text-slate-600 border-slate-200'
        }`}
        title={themeNames.length > 0 ? `Assigned Themes: ${themeNames.join(', ')}` : 'All Themes'}
      >
        <Layers className="w-2.5 h-2.5 shrink-0" />
        {themeIds.length === 0
          ? 'All Themes'
          : themeIds.length === 1
            ? themeNames[0]
            : `${themeIds.length} Themes`}
      </span>
    </div>
  );
}
