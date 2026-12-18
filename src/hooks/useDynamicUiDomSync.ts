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

type ValidationBadgeKind = 'locked' | 'email' | 'url' | 'pattern' | 'range' | 'length';

const VAL_SVG_BY_KIND: Record<ValidationBadgeKind, string> = {
  locked:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  email:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
  url:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/></svg>',
  pattern:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
  range:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg>',
  length:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/></svg>',
};

function resolveControlRuleValidation(
  ctrl: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
): { kind: ValidationBadgeKind | null; details: string[] } {
  const details: string[] = [];
  let kind: ValidationBadgeKind | null = null;

  if (ctrl instanceof HTMLInputElement) {
    if (ctrl.type === 'email') {
      details.push('Email format check');
      kind = kind ?? 'email';
    }
    if (ctrl.type === 'url') {
      details.push('URL format check');
      kind = kind ?? 'url';
    }
    if (ctrl.pattern) {
      details.push('Pattern validation');
      kind = kind ?? 'pattern';
    }
    if (ctrl.min !== '') {
      details.push(`Min: ${ctrl.min}`);
      kind = kind ?? 'range';
    }
    if (ctrl.max !== '') {
      details.push(`Max: ${ctrl.max}`);
      kind = kind ?? 'range';
    }
    if (ctrl.minLength > 0) {
      details.push(`Min length: ${ctrl.minLength}`);
      kind = kind ?? 'length';
    }
    if (ctrl.maxLength > 0 && ctrl.maxLength < 524288) {
      details.push(`Max length: ${ctrl.maxLength}`);
      kind = kind ?? 'length';
    }
  } else if (ctrl instanceof HTMLTextAreaElement) {
    if (ctrl.minLength > 0) {
      details.push(`Min length: ${ctrl.minLength}`);
      kind = kind ?? 'length';
    }
    if (ctrl.maxLength > 0 && ctrl.maxLength < 524288) {
      details.push(`Max length: ${ctrl.maxLength}`);
      kind = kind ?? 'length';
    }
  }

  return { kind, details };
}

function resolveBadgeHost(el: HTMLElement): HTMLElement {
  if (el.classList.contains('justify-between') && el.firstElementChild instanceof HTMLElement) {
    return el.firstElementChild;
  }
  return el;
}

function syncValidationIconBadge(
  targetEl: HTMLElement | null,
  kind: ValidationBadgeKind | null,
  tooltip = ''
): void {
  if (!targetEl) return;
  const host = resolveBadgeHost(targetEl);
  const existingElsewhere = targetEl.querySelector('[data-ui-val-badge="true"]');
  if (existingElsewhere && existingElsewhere.parentElement !== host) {
    existingElsewhere.remove();
  }
  const existing = host.querySelector(':scope > [data-ui-val-badge="true"]');

  if (!kind) {
    if (existing) existing.remove();
    return;
  }

  const nextSvg = VAL_SVG_BY_KIND[kind];

  if (existing instanceof HTMLSpanElement) {
    if (existing.getAttribute('data-val-kind') !== kind) {
      existing.setAttribute('data-val-kind', kind);
      existing.className = 'ui-val-badge';
      existing.innerHTML = nextSvg;
    }
    if (existing.getAttribute('title') !== tooltip) {
      existing.setAttribute('title', tooltip);
      existing.setAttribute('aria-label', tooltip);
    }
    return;
  }

  const span = document.createElement('span');
  span.setAttribute('data-ui-val-badge', 'true');
  span.setAttribute('data-val-kind', kind);
  span.className = 'ui-val-badge';
  span.setAttribute('title', tooltip);
  span.setAttribute('aria-label', tooltip);
  span.innerHTML = nextSvg;
  host.appendChild(span);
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
    .filter(
      (n) =>
        !(
          n instanceof Element &&
          (n.getAttribute('data-ui-dyn-badge') === 'true' ||
            n.getAttribute('data-ui-val-badge') === 'true')
        )
    )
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
      const formRoot = document.querySelector('[data-ui-form]');
      const shellRoot = document.querySelector('[data-ui-shell]') || formRoot;
      if (!shellRoot) return;

      const formKey = formRoot?.getAttribute('data-ui-form') || latestRef.current.activeFormKey;
      const isOwnerPanel = formKey === 'ownerPanel';

      isApplying = true;
      try {
        const processedLabels = new Set<HTMLLabelElement>();

        // Scan workspace root + any open modal forms inside shell
        const scanScopes: Element[] = [];
        if (formRoot && !isOwnerPanel) scanScopes.push(formRoot);
        shellRoot.querySelectorAll('form, [role="dialog"], .fixed.inset-0').forEach((node) => {
          if (node.closest('[data-ui-form="ownerPanel"]')) return;
          if (!scanScopes.some((existing) => existing === node || existing.contains(node))) {
            scanScopes.push(node);
          }
        });

        const fields = !isOwnerPanel && formKey ? getFieldsForFormKey(formKey) : [];
        const overrides =
          !isOwnerPanel && formKey
            ? latestRef.current.uiConfig.fieldValidationConfig[formKey] || {}
            : {};

        for (const root of scanScopes) {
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
            if (labelEl) processedLabels.add(labelEl);

            const matched = fields.length > 0 ? matchCatalogField(ctrl, labelEl, fields) : null;
            let locked = false;
            let override: 'required' | 'optional' | undefined;

            if (matched) {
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

              locked = matched.lockedRequired || isLockedRequiredField(formKey, matched.key);
              override = overrides[matched.key];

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
            }

            // Compute effective validation highlight icon (only for locked or rule-validated fields; plain required fields keep *)
            if (labelEl && !labelEl.closest('.sr-only')) {
              const { kind: ruleKind, details: constraints } = resolveControlRuleValidation(ctrl);

              let valKind: ValidationBadgeKind | null = null;
              const reasons: string[] = [];

              if (locked) {
                valKind = 'locked';
                reasons.push('Primary Integrity Locked (Required)');
              } else if (ruleKind) {
                valKind = ruleKind;
              }

              if (constraints.length > 0) {
                reasons.push(...constraints);
              }

              if (valKind) {
                if (ctrl.getAttribute('data-ui-validated') !== valKind) {
                  ctrl.setAttribute('data-ui-validated', valKind);
                }
                syncValidationIconBadge(
                  labelEl,
                  valKind,
                  `Validation Applied: ${reasons.join(' · ')}`
                );
              } else {
                ctrl.removeAttribute('data-ui-validated');
                syncValidationIconBadge(labelEl, null);
              }
            }
          });

          // Highlight locked custom dropdowns / non-input labels (plain required labels keep *)
          const allLabels = root.querySelectorAll<HTMLLabelElement>('label');
          allLabels.forEach((labelEl) => {
            if (processedLabels.has(labelEl) || labelEl.closest('.sr-only')) return;
            const fieldKeyAttr = labelEl.getAttribute('data-ui-field-label') || '';
            const locked = fieldKeyAttr ? isLockedRequiredField(formKey, fieldKeyAttr) : false;

            if (locked) {
              syncValidationIconBadge(
                labelEl,
                'locked',
                'Validation Applied: Primary Integrity Locked (Required)'
              );
            } else {
              syncValidationIconBadge(labelEl, null);
            }
          });

          // Clean up any stale icon badges on section headings (required headings keep *)
          const starHeadings = root.querySelectorAll<HTMLElement>('h4, h5');
          starHeadings.forEach((heading) => {
            syncValidationIconBadge(heading, null);
          });

          // Tag tables (required column headers keep *)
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
              if (th instanceof HTMLElement) {
                syncValidationIconBadge(th, null);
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
        }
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
