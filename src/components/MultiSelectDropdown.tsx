/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { Check, ChevronDown, Plus, Search, Trash2, X } from 'lucide-react';

export interface MultiSelectDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  fieldKey?: string;
  badgeText?: string;
  required?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  exclusiveOption?: string;
  disableOthersWhenExclusive?: boolean;
  disabledOptions?: string[];
  searchable?: boolean;
}

export default function MultiSelectDropdown({
  label,
  options,
  selected,
  onChange,
  fieldKey,
  badgeText,
  required = false,
  placeholder = '-- Select options --',
  searchPlaceholder,
  exclusiveOption,
  disableOthersWhenExclusive = false,
  disabledOptions,
  searchable = true,
}: MultiSelectDropdownProps) {
  const {
    getOptions,
    getCustomOptionsForField,
    canManageDropdowns,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [newOptionText, setNewOptionText] = useState('');
  const [savingOpt, setSavingOpt] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const mergedOptions = useMemo(() => {
    const base = fieldKey ? getOptions(fieldKey, options) : options;
    const extraSelected = selected.filter(
      (s) => !base.some((b) => b.toLowerCase() === s.toLowerCase())
    );
    return [...extraSelected, ...base];
  }, [fieldKey, getOptions, options, selected]);

  const customFieldOptions = useMemo(
    () => (fieldKey ? getCustomOptionsForField(fieldKey) : []),
    [fieldKey, getCustomOptionsForField]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mergedOptions;
    return mergedOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [mergedOptions, search]);

  const isExclusiveActive = Boolean(
    exclusiveOption && selected.includes(exclusiveOption)
  );

  const disabledSet = useMemo(
    () => new Set((disabledOptions || []).map((d) => d.trim().toLowerCase())),
    [disabledOptions]
  );

  const toggleOption = (opt: string) => {
    const exists = selected.includes(opt);
    if (exists) {
      onChange(selected.filter((x) => x !== opt));
      return;
    }
    if (disabledSet.has(opt.trim().toLowerCase())) {
      return;
    }
    if (exclusiveOption) {
      if (opt === exclusiveOption) {
        onChange([exclusiveOption]);
        return;
      }
      if (disableOthersWhenExclusive && isExclusiveActive) {
        return;
      }
      onChange([...selected.filter((x) => x !== exclusiveOption), opt]);
      return;
    }
    onChange([...selected, opt]);
  };

  const handleSaveNewOption = async () => {
    if (!fieldKey || savingOpt) return;
    const clean = newOptionText.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    setSavingOpt(true);
    try {
      const ok = await addDropdownOption(fieldKey, clean);
      if (ok) {
        const matchedExisting = mergedOptions.find(
          (o) => o.toLowerCase() === clean.toLowerCase()
        );
        const valueToSelect = matchedExisting || clean;
        if (!selected.some((s) => s.toLowerCase() === valueToSelect.toLowerCase())) {
          if (exclusiveOption) {
            if (valueToSelect === exclusiveOption) {
              onChange([exclusiveOption]);
            } else if (!(disableOthersWhenExclusive && isExclusiveActive)) {
              onChange([...selected.filter((x) => x !== exclusiveOption), valueToSelect]);
            }
          } else {
            onChange([...selected, valueToSelect]);
          }
        }
        setNewOptionText('');
        setAdding(false);
      }
    } finally {
      setSavingOpt(false);
    }
  };

  const handleRemoveCustomOption = async (id: string, optValue: string) => {
    await removeDropdownOption(id);
    if (selected.some((s) => s.trim().toLowerCase() === optValue.trim().toLowerCase())) {
      onChange(selected.filter((s) => s.trim().toLowerCase() !== optValue.trim().toLowerCase()));
    }
  };

  const showSearch = searchable || mergedOptions.length > 6;

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-semibold text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        <div className="flex items-center gap-2 shrink-0">
          {badgeText && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
              {badgeText}
            </span>
          )}
          {fieldKey && canManageDropdowns && (
            <button
              type="button"
              onClick={() => setAdding((prev) => !prev)}
              className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-0.5 shrink-0"
              title={`Add or remove options for ${label} (Admin / PM / State Incharge)`}
            >
              <Plus className="w-3 h-3" />
              <span>{adding ? 'Close' : 'Add Option'}</span>
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs text-left bg-white hover:bg-slate-50 flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {selected.length === 0 ? (
            <span className="text-slate-400">{placeholder}</span>
          ) : (
            selected.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200"
              >
                <span>{item}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    toggleOption(item);
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      ev.stopPropagation();
                      toggleOption(item);
                    }
                  }}
                  className="hover:text-rose-600 cursor-pointer"
                  aria-label={`Remove ${item}`}
                >
                  <X className="w-3 h-3" />
                </span>
              </span>
            ))
          )}
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${
            open ? 'rotate-180 text-teal-600' : ''
          }`}
        />
      </button>

      {adding && fieldKey && canManageDropdowns && (
        <div className="mt-1.5 space-y-2 p-2.5 bg-blue-50/80 border border-blue-200 rounded-lg">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newOptionText}
              onChange={(e) => setNewOptionText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveNewOption();
                }
              }}
              placeholder={`New ${label} value...`}
              className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-blue-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              autoFocus
            />
            <button
              type="button"
              disabled={savingOpt || !newOptionText.trim()}
              onClick={() => void handleSaveNewOption()}
              className="px-2 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Check className="w-3 h-3" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setNewOptionText('');
              }}
              className="p-1 text-slate-500 hover:text-slate-800 rounded"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {customFieldOptions.length > 0 && (
            <div className="pt-1 border-t border-blue-200/70 max-h-28 overflow-y-auto space-y-1">
              {customFieldOptions.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-2 py-1 bg-white/90 rounded border border-blue-100 text-[11px]"
                >
                  <span className="truncate text-slate-700 font-medium">{item.value}</span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveCustomOption(item.id, item.value)}
                    className="p-0.5 text-slate-400 hover:text-rose-600 rounded shrink-0"
                    title={`Remove "${item.value}"`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 space-y-1.5">
            {showSearch && (
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={searchPlaceholder || `Search ${label.toLowerCase()}...`}
                    className="w-full pl-3 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
                    autoFocus
                  />
                </div>
              </div>
            )}
            <div className="flex items-center justify-between text-[11px] px-1">
              <span className="font-semibold text-slate-500">
                {selected.length} selected
                {disableOthersWhenExclusive && isExclusiveActive && exclusiveOption
                  ? ` (${exclusiveOption} active — others locked)`
                  : ''}
              </span>
              <div className="flex items-center gap-2.5">
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="text-rose-600 hover:underline font-semibold"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No matching options found.
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selected.includes(opt);
                const lockedOut =
                  Boolean(disableOthersWhenExclusive && isExclusiveActive && opt !== exclusiveOption) ||
                  (!checked && disabledSet.has(opt.trim().toLowerCase()));
                return (
                  <label
                    key={opt}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition ${
                      lockedOut
                        ? 'opacity-45 bg-slate-50 text-slate-400 cursor-not-allowed'
                        : checked
                          ? 'bg-teal-50 text-teal-900 font-semibold cursor-pointer'
                          : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedOut}
                        onChange={() => toggleOption(opt)}
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 disabled:cursor-not-allowed"
                      />
                      <span>{opt}</span>
                    </span>
                    {checked && <Check className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
