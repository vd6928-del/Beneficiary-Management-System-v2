/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import {
  getFieldsForFormKey,
  isLockedRequiredField,
  type FormFieldCatalogItem,
  type PlatformUiConfig,
} from '../data/uiControlCatalog';

interface UseDynamicUiDomSyncOptions {
  activeFormKey: string;
  uiConfig: PlatformUiConfig;
  isOwnerDisabled: boolean;
  disabledMessage: string;
  onValidationError?: (msg: string) => void;
}

function normalizeLabelText(raw: string): string {
  return String(raw || '')
    .replace(/\(optional\)/gi, ' ')
    .replace(/[*:#()[\]/\\_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function classifyColumnHeader(rawHeader: string): string | null {
  const txt = normalizeLabelText(rawHeader);
  if (!txt) return null;
  if (/(action|control|manage|edit|delete)/.test(txt)) return 'col:actions';
  if (/(status|stage|approval|state_status)/.test(txt)) return 'col:status';
  if (/(date|year|fy|month|season)/.test(txt)) return 'col:date';
  if (/(amount|area|ha|acre|qty|quantity|rate|total|balance|gst|tds|cost|value|rs|inr|budget|expense)/.test(txt)) {
    return 'col:amount';
  }
  if (/(village|block|district|state|cluster|panchayat|tehsil|location|godown|office|address)/.test(txt)) {
    return 'col:geo';
  }
  if (/(id|code|no|number|khasra|voucher|challan|pan|gstin|aadhaar|mobile|phone|samagra)/.test(txt)) {
    return 'col:id';
  }
  if (/(name|title|farmer|beneficiary|vendor|contractor|donor|item|work|activity|head|crop)/.test(txt)) {
    return 'col:name';
  }
  return null;
}

function findLabelForControl(
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  root: Element
): HTMLLabelElement | null {
  if (el.id) {
    try {
      const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(el.id) : el.id;
      const byFor = root.querySelector(`label[for="${escaped}"]`);
      if (byFor instanceof HTMLLabelElement) return byFor;
    } catch {
      // ignore selector escape fallback
    }
  }
  const wrappingLabel = el.closest('label');
  if (wrappingLabel instanceof HTMLLabelElement) return wrappingLabel;

  let cursor: HTMLElement | null = el.parentElement;
  for (let depth = 0; depth < 3 && cursor && cursor !== root; depth++) {
    const directLabel = Array.from(cursor.children).find(
      (child): child is HTMLLabelElement => child instanceof HTMLLabelElement
    );
    if (directLabel) return directLabel;
    const nestedLabel = cursor.querySelector('label');
    if (nestedLabel instanceof HTMLLabelElement) {
      const containedInputs = cursor.querySelectorAll('input, select, textarea').length;
      if (containedInputs <= 2) return nestedLabel;
    }
    cursor = cursor.parentElement;
  }
  return null;
}

function matchCatalogField(
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  labelEl: HTMLLabelElement | null,
  fields: FormFieldCatalogItem[]
): FormFieldCatalogItem | null {
  const candidates = [
    el.getAttribute('name') || '',
    el.getAttribute('id') || '',
    el.getAttribute('data-field-key') || '',
  ]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const field of fields) {
    const keyLow = field.key.toLowerCase();
    if (candidates.some((c) => c === keyLow || c.endsWith(`_${keyLow}`) || c.endsWith(`-${keyLow}`))) {
      return field;
    }
    if (
      field.aliases?.some((alias) => {
        const aLow = alias.toLowerCase();
        return candidates.some((c) => c === aLow);
      })
    ) {
      return field;
    }
  }

  const labelNorm = normalizeLabelText(labelEl?.textContent || el.getAttribute('aria-label') || '');
  if (!labelNorm) return null;

  let bestMatch: FormFieldCatalogItem | null = null;
  let bestScore = 0;

  for (const field of fields) {
    const targets = [field.label, field.key, ...(field.aliases || [])]
      .map((t) => normalizeLabelText(t))
      .filter((t) => t.length >= 2);

    for (const t of targets) {
      if (labelNorm === t) {
        return field;
      }
      if (labelNorm.includes(t) && t.length > bestScore) {
        bestScore = t.length;
        bestMatch = field;
      } else if (t.includes(labelNorm) && labelNorm.length >= 4 && labelNorm.length > bestScore) {
        bestScore = labelNorm.length;
        bestMatch = field;
      }
    }
  }

  return bestMatch;
}

function syncDynamicReqBadge(
  labelEl: HTMLLabelElement | null,
  mode: 'required' | 'optional' | null
): void {
  if (!labelEl) return;
  const existing = labelEl.querySelector('[data-ui-dyn-badge="true"]');

  if (!mode) {
    if (existing) existing.remove();
    return;
  }

  const badgeText = mode === 'required' ? '*' : '(Optional)';
  const badgeClass =
    mode === 'required'
      ? 'ui-dynamic-req-badge ui-dynamic-req-badge--required'
      : 'ui-dynamic-req-badge ui-dynamic-req-badge--optional';

  // Avoid duplicate '*' if label already ends with '*'
  const rawWithoutBadge = Array.from(labelEl.childNodes)
    .filter((n) => !(n instanceof Element && n.getAttribute('data-ui-dyn-badge') === 'true'))
    .map((n) => n.textContent || '')
    .join('')
    .trim();

  if (mode === 'required' && rawWithoutBadge.endsWith('*')) {
    if (existing) existing.remove();
    return;
  }

  if (existing instanceof HTMLSpanElement) {
    if (existing.textContent !== badgeText) existing.textContent = badgeText;
    if (existing.className !== badgeClass) existing.className = badgeClass;
    return;
  }

  const span = document.createElement('span');
  span.setAttribute('data-ui-dyn-badge', 'true');
  span.className = badgeClass;
  span.textContent = badgeText;
  labelEl.appendChild(span);
}

export function useDynamicUiDomSync({
  activeFormKey,
  uiConfig,
  isOwnerDisabled,
  disabledMessage,
  onValidationError,
}: UseDynamicUiDomSyncOptions): void {
  const latestRef = useRef({
    activeFormKey,
    uiConfig,
    isOwnerDisabled,
    disabledMessage,
    onValidationError,
  });

  latestRef.current = {
    activeFormKey,
    uiConfig,
    isOwnerDisabled,
    disabledMessage,
    onValidationError,
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let rafId: number | null = null;
    let isApplying = false;

    const applyDomTags = () => {
      rafId = null;
      const root = document.querySelector('[data-ui-form]');
      if (!root) return;
      const formKey = root.getAttribute('data-ui-form') || latestRef.current.activeFormKey;
      if (!formKey || formKey === 'ownerPanel') return;

      isApplying = true;
      try {
        const fields = getFieldsForFormKey(formKey);
        const overrides = latestRef.current.uiConfig.fieldValidationConfig[formKey] || {};

        const controls = root.querySelectorAll<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >(
          'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="color"]):not([type="range"]), select, textarea'
        );

        controls.forEach((ctrl) => {
          if (ctrl.dataset.uiOrigRequired === undefined) {
            ctrl.dataset.uiOrigRequired = ctrl.required ? 'true' : 'false';
          }

          const labelEl = findLabelForControl(ctrl, root);
          const matched = matchCatalogField(ctrl, labelEl, fields);
          if (!matched) return;

          if (ctrl.getAttribute('data-ui-field') !== matched.key) {
            ctrl.setAttribute('data-ui-field', matched.key);
          }

          const wrap = ctrl.closest('div');
          if (wrap && wrap !== root && wrap.getAttribute('data-ui-field-wrap') !== matched.key) {
            wrap.setAttribute('data-ui-field-wrap', matched.key);
          }

          if (labelEl && labelEl.getAttribute('data-ui-field-label') !== matched.key) {
            labelEl.setAttribute('data-ui-field-label', matched.key);
          }

          const locked = matched.lockedRequired || isLockedRequiredField(formKey, matched.key);
          const override = overrides[matched.key];

          if (locked) {
            if (!ctrl.required) ctrl.required = true;
            ctrl.removeAttribute('data-ui-required-override');
            syncDynamicReqBadge(labelEl, null);
          } else if (override === 'required') {
            if (!ctrl.required) ctrl.required = true;
            ctrl.setAttribute('data-ui-required-override', 'required');
            syncDynamicReqBadge(labelEl, 'required');
          } else if (override === 'optional') {
            if (ctrl.required) ctrl.required = false;
            ctrl.setAttribute('data-ui-required-override', 'optional');
            syncDynamicReqBadge(labelEl, 'optional');
          } else {
            const orig = ctrl.dataset.uiOrigRequired === 'true';
            if (ctrl.hasAttribute('data-ui-required-override')) {
              ctrl.required = orig;
              ctrl.removeAttribute('data-ui-required-override');
            }
            syncDynamicReqBadge(labelEl, null);
          }
        });

        const tables = root.querySelectorAll('table');
        tables.forEach((table) => {
          const headerCells = Array.from(table.querySelectorAll('thead th'));
          const colClasses: Array<string | null> = headerCells.map((th) => {
            const colKey = classifyColumnHeader(th.textContent || '');
            if (th.getAttribute('data-ui-cell') !== 'cell:header') {
              th.setAttribute('data-ui-cell', 'cell:header');
            }
            if (colKey && th.getAttribute('data-ui-col') !== colKey) {
              th.setAttribute('data-ui-col', colKey);
            }
            return colKey;
          });

          const bodyRows = table.querySelectorAll('tbody tr');
          bodyRows.forEach((row) => {
            const cells = Array.from(row.children).filter(
              (c): c is HTMLTableCellElement => c.tagName === 'TD'
            );
            cells.forEach((td, idx) => {
              if (td.getAttribute('data-ui-cell') !== 'cell:body') {
                td.setAttribute('data-ui-cell', 'cell:body');
              }
              const colKey = colClasses[idx];
              if (colKey && td.getAttribute('data-ui-col') !== colKey) {
                td.setAttribute('data-ui-col', colKey);
              }
            });
          });
        });
      } finally {
        isApplying = false;
      }
    };

    const scheduleSync = () => {
      if (isApplying || rafId !== null) return;
      rafId = window.requestAnimationFrame(applyDomTags);
    };

    applyDomTags();

    const shell = document.querySelector('[data-ui-shell]') || document.body;
    const observer = new MutationObserver(() => {
      if (!isApplying) scheduleSync();
    });
    observer.observe(shell, { childList: true, subtree: true });

    const handleFormSubmitCapture = (ev: Event) => {
      const form = ev.target;
      if (!(form instanceof HTMLFormElement)) return;
      const formHost = form.closest('[data-ui-form]');
      if (!formHost) return;
      const formKey = formHost.getAttribute('data-ui-form') || latestRef.current.activeFormKey;
      if (!formKey || formKey === 'ownerPanel') return;

      if (latestRef.current.isOwnerDisabled) {
        ev.preventDefault();
        ev.stopPropagation();
        latestRef.current.onValidationError?.(
          latestRef.current.disabledMessage || 'This form is temporarily disabled by Administrator.'
        );
        return;
      }

      const overrides = latestRef.current.uiConfig.fieldValidationConfig[formKey] || {};
      const fields = getFieldsForFormKey(formKey);
      const taggedControls = form.querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >('[data-ui-field]');

      for (const ctrl of Array.from(taggedControls)) {
        if (ctrl.disabled || ctrl.offsetParent === null) continue;
        const fieldKey = ctrl.getAttribute('data-ui-field') || '';
        if (!fieldKey) continue;
        const isReq =
          overrides[fieldKey] === 'required' || isLockedRequiredField(formKey, fieldKey);
        if (!isReq) continue;
        if (String(ctrl.value ?? '').trim() === '') {
          ev.preventDefault();
          ev.stopPropagation();
          ctrl.focus();
          const fieldMeta = fields.find((f) => f.key === fieldKey);
          latestRef.current.onValidationError?.(
            `${fieldMeta?.label || fieldKey} is required before saving.`
          );
          return;
        }
      }
    };

    document.addEventListener('submit', handleFormSubmitCapture, true);

    return () => {
      observer.disconnect();
      document.removeEventListener('submit', handleFormSubmitCapture, true);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [activeFormKey, uiConfig, isOwnerDisabled]);
}
