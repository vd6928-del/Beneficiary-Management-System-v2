/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  Layers,
  MapPin,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  ASSIGNABLE_FORMS,
  compileWorkAssignmentPayload,
  createEmptyWorkAssignmentRow,
  getFormsForThemes,
  type TeamWorkAssignmentRow,
  type TeamWorkCapabilities,
} from '../lib/roles';
import { FORM_CATEGORIES } from '../data/formCategories';

interface DropdownOption {
  value: string;
  label: string;
  subLabel?: string;
  group?: string;
}

interface MultiSelectDropdownProps {
  options: DropdownOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  emptyMessage?: string;
  accentColor?: 'purple' | 'blue';
  disabled?: boolean;
  allLabel?: string;
}

function MultiSelectDropdown({
  options,
  selected,
  onChange,
  placeholder,
  emptyMessage = 'No options available',
  accentColor = 'blue',
  disabled = false,
  allLabel = 'All',
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  }>({ top: 0, left: 0, width: 260, openUp: false });

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 260 && rect.top > 260;
    const width = Math.max(rect.width, 260);
    const maxLeft = Math.max(8, window.innerWidth - width - 12);
    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: Math.min(rect.left, maxLeft),
      width,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleReposition = () => updatePosition();
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subLabel || '').toLowerCase().includes(q) ||
        (o.group || '').toLowerCase().includes(q)
    );
  }, [options, search]);

  const groupedOptions = useMemo(() => {
    const map = new Map<string, DropdownOption[]>();
    for (const opt of filteredOptions) {
      const g = opt.group || '';
      const arr = map.get(g) || [];
      arr.push(opt);
      map.set(g, arr);
    }
    return Array.from(map.entries());
  }, [filteredOptions]);

  const selectedLabels = useMemo(() => {
    const labelMap = new Map(options.map((o) => [o.value, o.label]));
    return selected.map((v) => labelMap.get(v) || v);
  }, [options, selected]);

  const toggleValue = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const accentClasses =
    accentColor === 'purple'
      ? {
          ring: 'focus:ring-purple-500 border-purple-200',
          chip: 'bg-purple-50 text-purple-800 border-purple-200',
          checkbox: 'text-purple-600 focus:ring-purple-500',
          link: 'text-purple-600',
        }
      : {
          ring: 'focus:ring-blue-500 border-blue-200',
          chip: 'bg-blue-50 text-blue-800 border-blue-200',
          checkbox: 'text-blue-600 focus:ring-blue-500',
          link: 'text-blue-600',
        };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
          setSearch('');
        }}
        className={`w-full min-w-[175px] px-2.5 py-1.5 bg-white border rounded-lg text-left text-[11px] flex items-center justify-between gap-2 transition hover:border-slate-300 focus:outline-none focus:ring-2 disabled:opacity-60 ${
          selected.length > 0 ? accentClasses.ring : 'border-slate-200 focus:ring-blue-500'
        }`}
        title={selectedLabels.length > 0 ? selectedLabels.join(', ') : placeholder}
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
          {selected.length === 0 ? (
            <span className="text-slate-400 truncate">{placeholder}</span>
          ) : selected.length === 1 ? (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold truncate max-w-[150px] ${accentClasses.chip}`}
            >
              {selectedLabels[0]}
            </span>
          ) : (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${accentClasses.chip}`}
            >
              {selected.length} selected
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: 'fixed',
              top: coords.openUp ? undefined : coords.top,
              bottom: coords.openUp ? window.innerHeight - coords.top : undefined,
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden text-xs"
          >
            <div className="p-2 border-b border-slate-100 bg-slate-50 space-y-1.5">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-full pl-3 pr-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] px-0.5">
                <button
                  type="button"
                  onClick={() => onChange(options.map((o) => o.value))}
                  className={`${accentClasses.link} font-semibold hover:underline`}
                >
                  Select All ({options.length})
                </button>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="text-slate-500 font-semibold hover:underline"
                >
                  {allLabel} (Clear)
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto p-1.5 space-y-1">
              {filteredOptions.length === 0 ? (
                <div className="py-4 px-2 text-center text-[11px] text-slate-400">
                  {emptyMessage}
                </div>
              ) : (
                groupedOptions.map(([groupName, groupOpts]) => (
                  <div key={groupName || '_default'} className="space-y-0.5">
                    {groupName && (
                      <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/80 rounded">
                        {groupName}
                      </div>
                    )}
                    {groupOpts.map((opt) => {
                      const isChecked = selected.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className={`flex items-start gap-2 px-2 py-1.5 rounded-md cursor-pointer transition ${
                            isChecked ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleValue(opt.value)}
                            className={`mt-0.5 w-3.5 h-3.5 rounded border-slate-300 ${accentClasses.checkbox}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-medium text-slate-800 leading-tight">
                              {opt.label}
                            </div>
                            {opt.subLabel && (
                              <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                                {opt.subLabel}
                              </div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

interface TeamWorkAssignmentTableProps {
  rows: TeamWorkAssignmentRow[];
  onChangeRows: (rows: TeamWorkAssignmentRow[]) => void;
  capabilities: TeamWorkCapabilities;
  onChangeCapabilities: (caps: TeamWorkCapabilities) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function TeamWorkAssignmentTable({
  rows,
  onChangeRows,
  capabilities,
  onChangeCapabilities,
  disabled = false,
  compact = false,
}: TeamWorkAssignmentTableProps) {
  const safeRows = rows.length > 0 ? rows : [createEmptyWorkAssignmentRow(0)];
  const [customThemes, setCustomThemes] = useState<Array<{ id: string; label: string }>>([]);

  // Include built-in FORM_CATEGORIES + any custom themes already saved on rows + newly added custom theme rows
  const allCustomThemeNames = useMemo(() => {
    const knownIds = new Set(FORM_CATEGORIES.map((c) => c.id.toLowerCase()));
    const knownLabels = new Set(FORM_CATEGORIES.map((c) => c.label.toLowerCase()));
    const seen = new Set<string>();
    const out: string[] = [];

    for (const r of safeRows) {
      for (const t of r.assignedThemes) {
        const clean = t.trim();
        if (
          !clean ||
          knownIds.has(clean.toLowerCase()) ||
          knownLabels.has(clean.toLowerCase()) ||
          seen.has(clean.toLowerCase())
        ) {
          continue;
        }
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
    }
    for (const ct of customThemes) {
      const clean = ct.label.trim();
      if (
        !clean ||
        knownIds.has(clean.toLowerCase()) ||
        knownLabels.has(clean.toLowerCase()) ||
        seen.has(clean.toLowerCase())
      ) {
        continue;
      }
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
    return out;
  }, [safeRows, customThemes]);

  const themeOptions = useMemo<DropdownOption[]>(() => {
    const builtIn = FORM_CATEGORIES.map((cat) => {
      const formCount = ASSIGNABLE_FORMS.filter((f) => f.categoryId === cat.id).length;
      return {
        value: cat.id,
        label: cat.label,
        subLabel:
          formCount > 0 ? `${formCount} form${formCount > 1 ? 's' : ''}` : 'No linked forms yet',
        group: 'Standard Themes',
      };
    });
    const customOpts = allCustomThemeNames.map((name) => ({
      value: name,
      label: name,
      subLabel: 'Custom Theme',
      group: 'Custom Themes',
    }));
    return [...builtIn, ...customOpts];
  }, [allCustomThemeNames]);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of FORM_CATEGORIES) {
      map.set(c.id, c.label);
    }
    for (const name of allCustomThemeNames) {
      map.set(name, name);
    }
    return map;
  }, [allCustomThemeNames]);

  const getFormOptionsForRow = (selectedThemes: string[]): DropdownOption[] => {
    const matching = getFormsForThemes(selectedThemes);
    return matching.map((f) => ({
      value: f.key,
      label: f.shortLabel,
      subLabel: f.label !== f.shortLabel ? f.label : undefined,
      group: f.categoryId ? categoryLabelMap.get(f.categoryId) || 'Other' : 'Create Own Forms',
    }));
  };

  const updateRow = (index: number, patch: Partial<TeamWorkAssignmentRow>) => {
    const next = safeRows.map((r, i) => {
      if (i !== index) return r;
      const updated = { ...r, ...patch };
      // When themes change, automatically keep only forms that belong to the selected themes
      if (patch.assignedThemes !== undefined) {
        const allowedKeys = new Set(
          getFormsForThemes(patch.assignedThemes).map((f) => f.key)
        );
        updated.assignedForms = updated.assignedForms.filter((fk) => allowedKeys.has(fk));
      }
      return updated;
    });
    onChangeRows(next);
  };

  const toggleRowCheckbox = (
    index: number,
    field: 'formView' | 'formEditOrFill' | 'formHide',
    checked: boolean
  ) => {
    const current = safeRows[index];
    if (!current) return;
    if (field === 'formHide') {
      updateRow(index, {
        formHide: checked,
        formView: checked ? false : current.formView,
        formEditOrFill: checked ? false : current.formEditOrFill,
      });
    } else if (field === 'formEditOrFill') {
      updateRow(index, {
        formEditOrFill: checked,
        formView: checked ? true : current.formView,
        formHide: checked ? false : current.formHide,
      });
    } else {
      updateRow(index, {
        formView: checked,
        formEditOrFill: checked ? current.formEditOrFill : false,
        formHide: checked ? false : current.formHide,
      });
    }
  };

  const addRow = () => {
    if (disabled || safeRows.length >= 20) return;
    onChangeRows([...safeRows, createEmptyWorkAssignmentRow(safeRows.length)]);
  };

  const removeRow = (index: number) => {
    if (disabled || safeRows.length <= 1) return;
    onChangeRows(safeRows.filter((_, i) => i !== index));
  };

  const addCustomThemeRow = () => {
    if (disabled) return;
    setCustomThemes((prev) => [
      ...prev,
      {
        id: `wa_theme_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: '',
      },
    ]);
  };

  const updateCustomThemeLabel = (id: string, nextLabel: string) => {
    const existing = customThemes.find((t) => t.id === id);
    const oldClean = existing?.label.trim() || '';
    const newClean = nextLabel.trim();
    setCustomThemes((prev) =>
      prev.map((t) => (t.id === id ? { ...t, label: nextLabel } : t))
    );
    // Keep row selections in sync if this custom theme is currently checked on row 0 (or any row)
    if (oldClean || newClean) {
      const nextRows = safeRows.map((row, idx) => {
        const hadOld = oldClean
          ? row.assignedThemes.some((x) => x.toLowerCase() === oldClean.toLowerCase())
          : false;
        let nextThemes = oldClean
          ? row.assignedThemes.filter((x) => x.toLowerCase() !== oldClean.toLowerCase())
          : [...row.assignedThemes];
        if ((hadOld || (!oldClean && idx === 0)) && newClean) {
          if (!nextThemes.some((x) => x.toLowerCase() === newClean.toLowerCase())) {
            nextThemes = [...nextThemes, newClean];
          }
        }
        return { ...row, assignedThemes: nextThemes };
      });
      onChangeRows(nextRows);
    }
  };

  const toggleCustomThemeInFirstRow = (label: string, checked: boolean) => {
    const clean = label.trim();
    if (!clean) return;
    const row0 = safeRows[0];
    if (!row0) return;
    const nextThemes = checked
      ? Array.from(new Set([...row0.assignedThemes, clean]))
      : row0.assignedThemes.filter((t) => t.toLowerCase() !== clean.toLowerCase());
    updateRow(0, { assignedThemes: nextThemes });
  };

  const removeCustomThemeRow = (id: string) => {
    const existing = customThemes.find((t) => t.id === id);
    setCustomThemes((prev) => prev.filter((t) => t.id !== id));
    if (existing?.label.trim()) {
      const key = existing.label.trim().toLowerCase();
      onChangeRows(
        safeRows.map((row) => ({
          ...row,
          assignedThemes: row.assignedThemes.filter((t) => t.toLowerCase() !== key),
        }))
      );
    }
  };

  const compiled = useMemo(
    () => compileWorkAssignmentPayload(safeRows, capabilities),
    [safeRows, capabilities]
  );

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">
              Level 2.1 Theme &amp; Form Work Assignment Table
            </h4>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              · {safeRows.length} row(s)
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Select Themes and Theme-filtered Forms using checkboxes, add custom Themes, or add new assignment rows.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={addCustomThemeRow}
            className="px-2.5 py-1.5 rounded-md bg-white hover:bg-purple-50 text-purple-700 border border-purple-200 disabled:opacity-50 text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Theme
          </button>
          <button
            type="button"
            disabled={disabled || safeRows.length >= 20}
            onClick={addRow}
            className="px-2.5 py-1.5 rounded-md bg-cyan-700 hover:bg-cyan-800 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Row
          </button>
        </div>
      </div>

      {/* Inline Custom Themes Table (when "+ Add New Theme" is clicked) */}
      {customThemes.length > 0 && (
        <div className="border-b border-slate-200 bg-purple-50/30">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-purple-50/70 border-b border-purple-100 text-[11px] text-purple-900">
                <th className="py-1.5 px-3 text-center w-12">Select</th>
                <th className="py-1.5 px-2.5 text-center w-10">#</th>
                <th className="py-1.5 px-3 font-semibold">New Custom Theme Name</th>
                <th className="py-1.5 px-3 font-semibold text-right w-20">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-purple-100">
              {customThemes.map((ct, idx) => {
                const clean = ct.label.trim();
                const isSelectedInRow0 = Boolean(
                  clean &&
                    safeRows[0]?.assignedThemes.some(
                      (t) => t.toLowerCase() === clean.toLowerCase()
                    )
                );
                return (
                  <tr key={ct.id} className="bg-white/80">
                    <td className="py-1.5 px-3 text-center">
                      <input
                        type="checkbox"
                        disabled={disabled || !clean}
                        checked={isSelectedInRow0}
                        onChange={(e) =>
                          toggleCustomThemeInFirstRow(ct.label, e.target.checked)
                        }
                        aria-label={`Assign custom theme ${ct.label || idx + 1}`}
                        className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer disabled:opacity-40"
                      />
                    </td>
                    <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        disabled={disabled}
                        value={ct.label}
                        onChange={(e) =>
                          updateCustomThemeLabel(ct.id, e.target.value)
                        }
                        placeholder="Enter new theme name (available in dropdown below)..."
                        className="w-full px-2.5 py-1 border border-purple-200 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </td>
                    <td className="py-1.5 px-3 text-right">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeCustomThemeRow(ct.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                        title="Remove custom theme"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 8-Column Assignment Table */}
      <div className="overflow-x-auto bg-white">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <th className="py-2.5 px-2.5 font-bold text-[10px] uppercase tracking-wider w-8 text-center">
                #
              </th>
              <th className="py-2.5 px-2.5 font-bold text-[10px] uppercase tracking-wider min-w-[190px]">
                <span className="inline-flex items-center gap-1">
                  <Layers className="w-3 h-3 text-purple-600" />
                  Assigned Theme
                </span>
              </th>
              <th className="py-2.5 px-2.5 font-bold text-[10px] uppercase tracking-wider min-w-[195px]">
                <span className="inline-flex items-center gap-1">
                  <ClipboardList className="w-3 h-3 text-blue-600" />
                  Assigned Form
                </span>
              </th>
              <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center whitespace-nowrap">
                <span className="inline-flex flex-col items-center gap-0.5">
                  <Eye className="w-3.5 h-3.5 text-sky-600" />
                  <span>Form View</span>
                </span>
              </th>
              <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center whitespace-nowrap">
                <span className="inline-flex flex-col items-center gap-0.5">
                  <Edit3 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Form Edit / Fill</span>
                </span>
              </th>
              <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center whitespace-nowrap">
                <span className="inline-flex flex-col items-center gap-0.5">
                  <EyeOff className="w-3.5 h-3.5 text-rose-600" />
                  <span>Form Hide</span>
                </span>
              </th>
              <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center whitespace-nowrap border-l border-slate-200 bg-cyan-50/40">
                <span className="inline-flex flex-col items-center gap-0.5">
                  <FilePlus2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Create Temp Form</span>
                </span>
              </th>
              <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center whitespace-nowrap bg-cyan-50/40">
                <span className="inline-flex flex-col items-center gap-0.5">
                  <UserPlus className="w-3.5 h-3.5 text-teal-600" />
                  <span>Create Field Worker</span>
                </span>
              </th>
              <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center whitespace-nowrap bg-cyan-50/40">
                <span className="inline-flex flex-col items-center gap-0.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-600" />
                  <span>Assign Village to FW</span>
                </span>
              </th>
              {safeRows.length > 1 && (
                <th className="py-2.5 px-2 font-bold text-[10px] uppercase tracking-wider text-center w-9">
                  Del
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {safeRows.map((row, idx) => {
              const rowFormOptions = getFormOptionsForRow(row.assignedThemes);
              return (
                <tr
                  key={row.id}
                  className={`transition ${
                    row.formHide ? 'bg-rose-50/30' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <td className="py-2.5 px-2.5 text-center text-[11px] font-bold text-slate-400">
                    {idx + 1}
                  </td>

                  {/* 1. Assigned Theme (Multi-Select Dropdown) */}
                  <td className="py-2.5 px-2.5 align-top">
                    <MultiSelectDropdown
                      options={themeOptions}
                      selected={row.assignedThemes}
                      onChange={(nextThemes) =>
                        updateRow(idx, { assignedThemes: nextThemes })
                      }
                      placeholder="Select Theme(s)..."
                      accentColor="purple"
                      disabled={disabled}
                      allLabel="All Themes"
                    />
                    {row.assignedThemes.length > 0 && !compact && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {row.assignedThemes.slice(0, 2).map((tId) => (
                          <span
                            key={tId}
                            className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-semibold truncate max-w-[140px]"
                          >
                            {categoryLabelMap.get(tId) || tId}
                          </span>
                        ))}
                        {row.assignedThemes.length > 2 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-semibold">
                            +{row.assignedThemes.length - 2} more
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  {/* 2. Assigned Form (Multi-Select Dropdown filtered by Theme) */}
                  <td className="py-2.5 px-2.5 align-top">
                    <MultiSelectDropdown
                      options={rowFormOptions}
                      selected={row.assignedForms}
                      onChange={(nextForms) =>
                        updateRow(idx, { assignedForms: nextForms })
                      }
                      placeholder={
                        row.assignedThemes.length > 0
                          ? `All ${rowFormOptions.length} form(s) in theme`
                          : 'Select Form(s)...'
                      }
                      emptyMessage="No forms linked to selected theme(s)"
                      accentColor="blue"
                      disabled={disabled}
                      allLabel="All Matching"
                    />
                    {row.assignedForms.length > 0 && !compact && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {row.assignedForms.slice(0, 2).map((fKey) => {
                          const def = ASSIGNABLE_FORMS.find((f) => f.key === fKey);
                          return (
                            <span
                              key={fKey}
                              className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-semibold truncate max-w-[140px]"
                            >
                              {def?.shortLabel || fKey}
                            </span>
                          );
                        })}
                        {row.assignedForms.length > 2 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-semibold">
                            +{row.assignedForms.length - 2} more
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  {/* 3. Form View Checkbox */}
                  <td className="py-2.5 px-2 text-center align-middle">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={row.formView}
                      onChange={(e) =>
                        toggleRowCheckbox(idx, 'formView', e.target.checked)
                      }
                      aria-label={`Row ${idx + 1} Form View`}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer disabled:opacity-50"
                    />
                  </td>

                  {/* 4. Form Edit or Fill Checkbox */}
                  <td className="py-2.5 px-2 text-center align-middle">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={row.formEditOrFill}
                      onChange={(e) =>
                        toggleRowCheckbox(idx, 'formEditOrFill', e.target.checked)
                      }
                      aria-label={`Row ${idx + 1} Form Edit or Fill`}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:opacity-50"
                    />
                  </td>

                  {/* 5. Form Hide Checkbox */}
                  <td className="py-2.5 px-2 text-center align-middle">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={row.formHide}
                      onChange={(e) =>
                        toggleRowCheckbox(idx, 'formHide', e.target.checked)
                      }
                      aria-label={`Row ${idx + 1} Form Hide`}
                      className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer disabled:opacity-50"
                    />
                  </td>

                  {/* 6, 7, 8: Member-level Delegated Capabilities (rowSpan across all rows) */}
                  {idx === 0 && (
                    <>
                      <td
                        rowSpan={safeRows.length}
                        className="py-2.5 px-2 text-center align-middle border-l border-slate-200 bg-cyan-50/20"
                      >
                        <label className="inline-flex flex-col items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={capabilities.canCreateTempForms}
                            onChange={(e) =>
                              onChangeCapabilities({
                                ...capabilities,
                                canCreateTempForms: e.target.checked,
                              })
                            }
                            aria-label="Create Temporary Form"
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-50"
                          />
                          <span className="text-[9px] font-semibold text-slate-500">
                            {capabilities.canCreateTempForms ? 'Allowed' : 'Off'}
                          </span>
                        </label>
                      </td>
                      <td
                        rowSpan={safeRows.length}
                        className="py-2.5 px-2 text-center align-middle bg-cyan-50/20"
                      >
                        <label className="inline-flex flex-col items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={capabilities.canCreateFieldWorkers}
                            onChange={(e) =>
                              onChangeCapabilities({
                                ...capabilities,
                                canCreateFieldWorkers: e.target.checked,
                              })
                            }
                            aria-label="Create Field Worker"
                            className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer disabled:opacity-50"
                          />
                          <span className="text-[9px] font-semibold text-slate-500">
                            {capabilities.canCreateFieldWorkers ? 'Allowed' : 'Off'}
                          </span>
                        </label>
                      </td>
                      <td
                        rowSpan={safeRows.length}
                        className="py-2.5 px-2 text-center align-middle bg-cyan-50/20"
                      >
                        <label className="inline-flex flex-col items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={capabilities.canAssignVillagesToFieldWorkers}
                            onChange={(e) =>
                              onChangeCapabilities({
                                ...capabilities,
                                canAssignVillagesToFieldWorkers: e.target.checked,
                              })
                            }
                            aria-label="Assign Village to Field Worker"
                            className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer disabled:opacity-50"
                          />
                          <span className="text-[9px] font-semibold text-slate-500">
                            {capabilities.canAssignVillagesToFieldWorkers
                              ? 'Allowed'
                              : 'Off'}
                          </span>
                        </label>
                      </td>
                    </>
                  )}

                  {safeRows.length > 1 && (
                    <td className="py-2.5 px-2 text-center align-middle">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeRow(idx)}
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition disabled:opacity-40"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Live Compiled Permission Summary */}
      <div className="px-3.5 py-2 bg-slate-50 border-t border-cyan-200 flex flex-wrap items-center gap-2 text-[10px]">
        <span className="font-bold text-slate-600 uppercase tracking-wider">
          Effective Summary:
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
          <Eye className="w-2.5 h-2.5" />
          View: {compiled.viewForms.length} Form(s)
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
          <Edit3 className="w-2.5 h-2.5" />
          Edit / Fill: {compiled.editForms.length} Form(s)
        </span>
        {compiled.hiddenForms.length > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
            <EyeOff className="w-2.5 h-2.5" />
            Hidden: {compiled.hiddenForms.length} Form(s)
          </span>
        )}
        {compiled.canCreateTempForms && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
            <Check className="w-2.5 h-2.5" />
            Temp Form
          </span>
        )}
        {compiled.canCreateFieldWorkers && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 font-semibold">
            <Check className="w-2.5 h-2.5" />
            Create Field Worker
          </span>
        )}
        {compiled.canAssignVillagesToFieldWorkers && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
            <Check className="w-2.5 h-2.5" />
            Assign Village to FW
          </span>
        )}
      </div>
    </div>
  );
}
