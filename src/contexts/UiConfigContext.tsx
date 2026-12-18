/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_DISABLED_FORM_MESSAGE,
  DEFAULT_PLATFORM_UI_CONFIG,
  formatCssSize,
  getFieldsForFormKey,
  isLockedRequiredField,
  isValidHexColor,
  normalizeHexColor,
  sanitizeCssSizeSpec,
  sanitizePlatformUiConfig,
  sanitizeScopeKey,
  type FieldRequirementOverride,
  type LayoutTypographyTokenSet,
  type PartialLayoutTypographyTokenSet,
  type PlatformUiConfig,
} from '../data/uiControlCatalog';
import { useAuth } from './AuthContext';
import { subscribePortalTopic } from '../services/apiClient';
import {
  fetchPlatformUiConfig,
  resetOwnerUiConfig,
  updateOwnerUiConfig,
} from '../services/ownerApi';

interface FormDisabledState {
  disabled: boolean;
  message: string;
}

interface UiConfigContextValue {
  uiConfig: PlatformUiConfig;
  loading: boolean;
  saving: boolean;
  refreshUiConfig: () => Promise<void>;
  saveUiConfig: (
    payload: Partial<
      Pick<
        PlatformUiConfig,
        'colorsConfig' | 'layoutTypographyConfig' | 'formVisibilityConfig' | 'fieldValidationConfig'
      >
    >,
    changeSummary?: string
  ) => Promise<PlatformUiConfig>;
  resetUiConfigScope: (
    scope?: 'all' | 'colors' | 'layout' | 'visibility' | 'validation' | 'form',
    formKey?: string
  ) => Promise<PlatformUiConfig>;
  isFormHiddenForUser: (formKey: string, isOwner: boolean) => boolean;
  getFormDisabledState: (formKey: string, isOwner: boolean) => FormDisabledState;
  getFieldRule: (formKey: string, fieldKey: string) => FieldRequirementOverride | null;
  isFieldRequired: (formKey: string, fieldKey: string, defaultRequired?: boolean) => boolean;
  validateFormFields: (
    formKey: string,
    payload: Record<string, unknown>
  ) => { valid: boolean; missingLabels: string[] };
}

const UiConfigContext = createContext<UiConfigContextValue | null>(null);

const STYLE_ELEMENT_ID = 'owner-dynamic-ui-style';

function escAttr(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function sizeChanged(
  a: { value: number; unit: string },
  b: { value: number; unit: string }
): boolean {
  return a.value !== b.value || a.unit !== b.unit;
}

function buildPartialTokenCssRules(
  selectorPrefix: string,
  tokens: PartialLayoutTypographyTokenSet
): string[] {
  const def = DEFAULT_PLATFORM_UI_CONFIG.layoutTypographyConfig.global;
  const lines: string[] = [];

  if (tokens.fontHeading) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.fontHeading, def.fontHeading), def.fontHeading);
    lines.push(`${selectorPrefix} h1, ${selectorPrefix} h2, ${selectorPrefix} h3 { font-size: ${v} !important; }`);
  }
  if (tokens.fontBody) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.fontBody, def.fontBody), def.fontBody);
    lines.push(`${selectorPrefix} p, ${selectorPrefix} .ui-body-text { font-size: ${v} !important; }`);
  }
  if (tokens.fontLabel) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.fontLabel, def.fontLabel), def.fontLabel);
    lines.push(`${selectorPrefix} label { font-size: ${v} !important; }`);
  }
  if (tokens.fontTableCell) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.fontTableCell, def.fontTableCell), def.fontTableCell);
    lines.push(`${selectorPrefix} th, ${selectorPrefix} td, ${selectorPrefix} table { font-size: ${v} !important; }`);
  }
  if (tokens.paddingCard) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.paddingCard, def.paddingCard), def.paddingCard);
    lines.push(`${selectorPrefix} .bg-white.rounded-xl, ${selectorPrefix} .bg-white.rounded-2xl { padding: ${v} !important; }`);
  }
  if (tokens.paddingInput) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.paddingInput, def.paddingInput), def.paddingInput);
    lines.push(`${selectorPrefix} input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="range"]), ${selectorPrefix} select, ${selectorPrefix} textarea { padding: ${v} !important; }`);
  }
  if (tokens.paddingTableCell) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.paddingTableCell, def.paddingTableCell), def.paddingTableCell);
    lines.push(`${selectorPrefix} th, ${selectorPrefix} td { padding: ${v} !important; }`);
  }
  if (tokens.gapField) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.gapField, def.gapField), def.gapField);
    lines.push(`${selectorPrefix} form .space-y-1, ${selectorPrefix} form .space-y-1\\.5 { gap: ${v} !important; }`);
  }
  if (tokens.gapGridRow) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.gapGridRow, def.gapGridRow), def.gapGridRow);
    lines.push(`${selectorPrefix} .grid { gap: ${v} !important; }`);
  }
  if (tokens.gapSection) {
    const v = formatCssSize(sanitizeCssSizeSpec(tokens.gapSection, def.gapSection), def.gapSection);
    lines.push(`${selectorPrefix} > .space-y-6, ${selectorPrefix} form.space-y-6, ${selectorPrefix} form.space-y-5 { display: flex; flex-direction: column; gap: ${v} !important; }`);
  }
  return lines;
}

function applyUiConfigToDocument(config: PlatformUiConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const def = DEFAULT_PLATFORM_UI_CONFIG;
  const c = config.colorsConfig;
  const lt = config.layoutTypographyConfig.global;

  // Apply CSS custom properties to :root immediately
  root.style.setProperty('--ui-sidebar-bg', c.sidebar.bg);
  root.style.setProperty('--ui-sidebar-text', c.sidebar.text);
  root.style.setProperty('--ui-sidebar-active-bg', c.sidebar.activeBg);
  root.style.setProperty('--ui-sidebar-active-text', c.sidebar.activeText);

  root.style.setProperty('--ui-header-bg', c.header.bg);
  root.style.setProperty('--ui-header-text', c.header.text);

  root.style.setProperty('--ui-field-bg', c.field.bg);
  root.style.setProperty('--ui-field-text', c.field.text);
  root.style.setProperty('--ui-field-label', c.field.label);
  root.style.setProperty('--ui-field-border', c.field.border);

  root.style.setProperty('--ui-font-heading', formatCssSize(lt.fontHeading, def.layoutTypographyConfig.global.fontHeading));
  root.style.setProperty('--ui-font-body', formatCssSize(lt.fontBody, def.layoutTypographyConfig.global.fontBody));
  root.style.setProperty('--ui-font-label', formatCssSize(lt.fontLabel, def.layoutTypographyConfig.global.fontLabel));
  root.style.setProperty('--ui-font-cell', formatCssSize(lt.fontTableCell, def.layoutTypographyConfig.global.fontTableCell));

  root.style.setProperty('--ui-pad-card', formatCssSize(lt.paddingCard, def.layoutTypographyConfig.global.paddingCard));
  root.style.setProperty('--ui-pad-input', formatCssSize(lt.paddingInput, def.layoutTypographyConfig.global.paddingInput));
  root.style.setProperty('--ui-pad-cell', formatCssSize(lt.paddingTableCell, def.layoutTypographyConfig.global.paddingTableCell));

  root.style.setProperty('--ui-gap-field', formatCssSize(lt.gapField, def.layoutTypographyConfig.global.gapField));
  root.style.setProperty('--ui-gap-row', formatCssSize(lt.gapGridRow, def.layoutTypographyConfig.global.gapGridRow));
  root.style.setProperty('--ui-gap-section', formatCssSize(lt.gapSection, def.layoutTypographyConfig.global.gapSection));

  // Toggle activation data attributes only when values differ from factory defaults
  const sidebarChanged =
    c.sidebar.bg !== def.colorsConfig.sidebar.bg ||
    c.sidebar.text !== def.colorsConfig.sidebar.text ||
    c.sidebar.activeBg !== def.colorsConfig.sidebar.activeBg ||
    c.sidebar.activeText !== def.colorsConfig.sidebar.activeText;
  const headerChanged =
    c.header.bg !== def.colorsConfig.header.bg ||
    c.header.text !== def.colorsConfig.header.text;
  const fieldChanged =
    c.field.bg !== def.colorsConfig.field.bg ||
    c.field.text !== def.colorsConfig.field.text ||
    c.field.label !== def.colorsConfig.field.label ||
    c.field.border !== def.colorsConfig.field.border;

  const defLt = def.layoutTypographyConfig.global;
  const typoHeadingChanged = sizeChanged(lt.fontHeading, defLt.fontHeading);
  const typoBodyChanged = sizeChanged(lt.fontBody, defLt.fontBody);
  const typoLabelChanged = sizeChanged(lt.fontLabel, defLt.fontLabel);
  const typoCellChanged = sizeChanged(lt.fontTableCell, defLt.fontTableCell);
  const padCardChanged = sizeChanged(lt.paddingCard, defLt.paddingCard);
  const padInputChanged = sizeChanged(lt.paddingInput, defLt.paddingInput);
  const padCellChanged = sizeChanged(lt.paddingTableCell, defLt.paddingTableCell);
  const gapFieldChanged = sizeChanged(lt.gapField, defLt.gapField);
  const gapRowChanged = sizeChanged(lt.gapGridRow, defLt.gapGridRow);
  const gapSectionChanged = sizeChanged(lt.gapSection, defLt.gapSection);

  const toggleAttr = (attr: string, active: boolean) => {
    if (active) root.setAttribute(attr, 'true');
    else root.removeAttribute(attr);
  };

  toggleAttr('data-ui-custom-sidebar', sidebarChanged);
  toggleAttr('data-ui-custom-header', headerChanged);
  toggleAttr('data-ui-custom-field', fieldChanged);
  toggleAttr('data-ui-custom-font-heading', typoHeadingChanged);
  toggleAttr('data-ui-custom-font-body', typoBodyChanged);
  toggleAttr('data-ui-custom-font-label', typoLabelChanged);
  toggleAttr('data-ui-custom-font-cell', typoCellChanged);
  toggleAttr('data-ui-custom-pad-card', padCardChanged);
  toggleAttr('data-ui-custom-pad-input', padInputChanged);
  toggleAttr('data-ui-custom-pad-cell', padCellChanged);
  toggleAttr('data-ui-custom-gap-field', gapFieldChanged);
  toggleAttr('data-ui-custom-gap-row', gapRowChanged);
  toggleAttr('data-ui-custom-gap-section', gapSectionChanged);

  // Generate scoped CSS rules safely using strictly sanitized hex colors & numeric/unit specs
  const cssRules: string[] = [];

  for (const [rawFormKey, hdr] of Object.entries(c.headerByForm || {})) {
    const formKey = sanitizeScopeKey(rawFormKey);
    if (!formKey || !hdr) continue;
    const sel = `[data-ui-form="${escAttr(formKey)}"]`;
    const props: string[] = [];
    if (hdr.bg && isValidHexColor(hdr.bg)) {
      props.push(`background-color: ${normalizeHexColor(hdr.bg, c.header.bg)} !important;`);
    }
    if (hdr.text && isValidHexColor(hdr.text)) {
      props.push(`color: ${normalizeHexColor(hdr.text, c.header.text)} !important;`);
    }
    if (props.length > 0) {
      cssRules.push(`${sel} .bg-\\[\\#DCE5FC\\], ${sel} [data-ui-form-header] { ${props.join(' ')} }`);
      if (hdr.text && isValidHexColor(hdr.text)) {
        const txt = normalizeHexColor(hdr.text, c.header.text);
        cssRules.push(`${sel} .bg-\\[\\#DCE5FC\\] h1, ${sel} .bg-\\[\\#DCE5FC\\] h2, ${sel} .bg-\\[\\#DCE5FC\\] p, ${sel} [data-ui-form-header] * { color: ${txt} !important; }`);
      }
    }
  }

  for (const [rawFormKey, fld] of Object.entries(c.fieldByForm || {})) {
    const formKey = sanitizeScopeKey(rawFormKey);
    if (!formKey || !fld) continue;
    const sel = `[data-ui-form="${escAttr(formKey)}"]`;
    const inputProps: string[] = [];
    if (fld.bg && isValidHexColor(fld.bg)) {
      inputProps.push(`background-color: ${normalizeHexColor(fld.bg, c.field.bg)} !important;`);
    }
    if (fld.text && isValidHexColor(fld.text)) {
      inputProps.push(`color: ${normalizeHexColor(fld.text, c.field.text)} !important;`);
    }
    if (fld.border && isValidHexColor(fld.border)) {
      inputProps.push(`border-color: ${normalizeHexColor(fld.border, c.field.border)} !important;`);
    }
    if (inputProps.length > 0) {
      cssRules.push(
        `${sel} input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="range"]), ${sel} select, ${sel} textarea { ${inputProps.join(' ')} }`
      );
    }
    if (fld.label && isValidHexColor(fld.label)) {
      cssRules.push(`${sel} label { color: ${normalizeHexColor(fld.label, c.field.label)} !important; }`);
    }
  }

  for (const [rawTargetKey, fld] of Object.entries(c.fieldByTarget || {})) {
    const parts = rawTargetKey.split('::');
    const formKey = sanitizeScopeKey(parts[0] || '');
    const fieldKey = sanitizeScopeKey(parts[1] || '');
    if (!formKey || !fieldKey || !fld) continue;
    const baseSel = `[data-ui-form="${escAttr(formKey)}"] [data-ui-field="${escAttr(fieldKey)}"]`;
    const inputProps: string[] = [];
    if (fld.bg && isValidHexColor(fld.bg)) {
      inputProps.push(`background-color: ${normalizeHexColor(fld.bg, c.field.bg)} !important;`);
    }
    if (fld.text && isValidHexColor(fld.text)) {
      inputProps.push(`color: ${normalizeHexColor(fld.text, c.field.text)} !important;`);
    }
    if (fld.border && isValidHexColor(fld.border)) {
      inputProps.push(`border-color: ${normalizeHexColor(fld.border, c.field.border)} !important;`);
    }
    if (inputProps.length > 0) {
      cssRules.push(`input${baseSel.replace(`${baseSel}`, `[data-ui-field="${escAttr(fieldKey)}"]`)}, [data-ui-form="${escAttr(formKey)}"] ${`[data-ui-field="${escAttr(fieldKey)}"]`} { ${inputProps.join(' ')} }`);
      cssRules.push(`[data-ui-form="${escAttr(formKey)}"] [data-ui-field-wrap="${escAttr(fieldKey)}"] input, [data-ui-form="${escAttr(formKey)}"] [data-ui-field-wrap="${escAttr(fieldKey)}"] select, [data-ui-form="${escAttr(formKey)}"] [data-ui-field-wrap="${escAttr(fieldKey)}"] textarea { ${inputProps.join(' ')} }`);
    }
    if (fld.label && isValidHexColor(fld.label)) {
      cssRules.push(`[data-ui-form="${escAttr(formKey)}"] label[data-ui-field-label="${escAttr(fieldKey)}"] { color: ${normalizeHexColor(fld.label, c.field.label)} !important; }`);
    }
  }

  for (const [rawScopeKey, partial] of Object.entries(
    config.layoutTypographyConfig.scopeOverrides || {}
  )) {
    if (!partial || typeof partial !== 'object') continue;
    if (rawScopeKey.includes('::')) {
      const [rawForm, rawSub] = rawScopeKey.split('::');
      const formKey = sanitizeScopeKey(rawForm || '');
      const subKey = sanitizeScopeKey(rawSub || '');
      if (!formKey || !subKey) continue;
      if (subKey.startsWith('col:')) {
        const prefix = `[data-ui-form="${escAttr(formKey)}"] [data-ui-col="${escAttr(subKey)}"]`;
        const props: string[] = [];
        if (partial.paddingTableCell) {
          props.push(`padding: ${formatCssSize(partial.paddingTableCell, defLt.paddingTableCell)} !important;`);
        }
        if (partial.fontTableCell) {
          props.push(`font-size: ${formatCssSize(partial.fontTableCell, defLt.fontTableCell)} !important;`);
        }
        if (props.length > 0) cssRules.push(`${prefix} { ${props.join(' ')} }`);
      } else if (subKey.startsWith('cell:')) {
        const tag = subKey === 'cell:header' ? 'th' : 'td';
        const prefix = `[data-ui-form="${escAttr(formKey)}"] ${tag}`;
        const props: string[] = [];
        if (partial.paddingTableCell) {
          props.push(`padding: ${formatCssSize(partial.paddingTableCell, defLt.paddingTableCell)} !important;`);
        }
        if (partial.fontTableCell) {
          props.push(`font-size: ${formatCssSize(partial.fontTableCell, defLt.fontTableCell)} !important;`);
        }
        if (props.length > 0) cssRules.push(`${prefix} { ${props.join(' ')} }`);
      }
    } else {
      const cleanFormKey = sanitizeScopeKey(rawScopeKey);
      if (!cleanFormKey) continue;
      if (cleanFormKey.startsWith('col:')) {
        const props: string[] = [];
        if (partial.paddingTableCell) {
          props.push(`padding: ${formatCssSize(partial.paddingTableCell, defLt.paddingTableCell)} !important;`);
        }
        if (partial.fontTableCell) {
          props.push(`font-size: ${formatCssSize(partial.fontTableCell, defLt.fontTableCell)} !important;`);
        }
        if (props.length > 0) {
          cssRules.push(`[data-ui-col="${escAttr(cleanFormKey)}"] { ${props.join(' ')} }`);
        }
      } else if (cleanFormKey.startsWith('cell:')) {
        const tag = cleanFormKey === 'cell:header' ? 'th' : 'td';
        const props: string[] = [];
        if (partial.paddingTableCell) {
          props.push(`padding: ${formatCssSize(partial.paddingTableCell, defLt.paddingTableCell)} !important;`);
        }
        if (partial.fontTableCell) {
          props.push(`font-size: ${formatCssSize(partial.fontTableCell, defLt.fontTableCell)} !important;`);
        }
        if (props.length > 0) {
          cssRules.push(`[data-ui-shell] ${tag} { ${props.join(' ')} }`);
        }
      } else {
        cssRules.push(...buildPartialTokenCssRules(`[data-ui-form="${escAttr(cleanFormKey)}"]`, partial));
      }
    }
  }

  let styleEl = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ELEMENT_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = cssRules.join('\n');
}

export function UiConfigProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile } = useAuth();
  const [uiConfig, setUiConfig] = useState<PlatformUiConfig>(() =>
    sanitizePlatformUiConfig(DEFAULT_PLATFORM_UI_CONFIG)
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const refreshUiConfig = useCallback(async () => {
    if (!firebaseUser || !profile) {
      return;
    }
    try {
      setLoading(true);
      const next = await fetchPlatformUiConfig();
      const clean = sanitizePlatformUiConfig(next);
      setUiConfig(clean);
      applyUiConfigToDocument(clean);
    } catch (err) {
      console.warn('Unable to load dynamic UI configuration:', err);
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, profile]);

  useEffect(() => {
    applyUiConfigToDocument(uiConfig);
  }, [uiConfig]);

  useEffect(() => {
    if (!firebaseUser || !profile) {
      const def = sanitizePlatformUiConfig(DEFAULT_PLATFORM_UI_CONFIG);
      setUiConfig(def);
      applyUiConfigToDocument(def);
      return;
    }
    void refreshUiConfig();
    const unsub = subscribePortalTopic('ui_config', () => {
      void refreshUiConfig();
    });
    const timer = window.setInterval(() => {
      void refreshUiConfig();
    }, 30000);
    const onFocus = () => {
      void refreshUiConfig();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [firebaseUser, profile, refreshUiConfig]);

  const saveUiConfig = useCallback(
    async (
      payload: Partial<
        Pick<
          PlatformUiConfig,
          'colorsConfig' | 'layoutTypographyConfig' | 'formVisibilityConfig' | 'fieldValidationConfig'
        >
      >,
      changeSummary?: string
    ): Promise<PlatformUiConfig> => {
      setSaving(true);
      try {
        const updated = await updateOwnerUiConfig({ ...payload, changeSummary });
        const clean = sanitizePlatformUiConfig(updated);
        setUiConfig(clean);
        applyUiConfigToDocument(clean);
        return clean;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const resetUiConfigScope = useCallback(
    async (
      scope: 'all' | 'colors' | 'layout' | 'visibility' | 'validation' | 'form' = 'all',
      formKey?: string
    ): Promise<PlatformUiConfig> => {
      setSaving(true);
      try {
        const updated = await resetOwnerUiConfig(scope, formKey);
        const clean = sanitizePlatformUiConfig(updated);
        setUiConfig(clean);
        applyUiConfigToDocument(clean);
        return clean;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  const isFormHiddenForUser = useCallback(
    (formKey: string, isOwner: boolean): boolean => {
      if (isOwner) return false;
      const clean = sanitizeScopeKey(formKey);
      if (!clean) return false;
      const keys = clean.startsWith('cra:') ? [clean, 'cra'] : [clean];
      for (const k of keys) {
        if (uiConfig.formVisibilityConfig[k]?.hidden) {
          return true;
        }
      }
      return false;
    },
    [uiConfig.formVisibilityConfig]
  );

  const getFormDisabledState = useCallback(
    (formKey: string, isOwner: boolean): FormDisabledState => {
      if (isOwner) return { disabled: false, message: '' };
      const clean = sanitizeScopeKey(formKey);
      if (!clean) return { disabled: false, message: '' };
      const keys = clean.startsWith('cra:') ? [clean, 'cra'] : [clean];
      for (const k of keys) {
        const rule = uiConfig.formVisibilityConfig[k];
        if (rule?.disabled) {
          return {
            disabled: true,
            message: rule.disabledMessage || DEFAULT_DISABLED_FORM_MESSAGE,
          };
        }
      }
      return { disabled: false, message: '' };
    },
    [uiConfig.formVisibilityConfig]
  );

  const getFieldRule = useCallback(
    (formKey: string, fieldKey: string): FieldRequirementOverride | null => {
      const cleanForm = sanitizeScopeKey(formKey);
      const cleanField = sanitizeScopeKey(fieldKey);
      if (!cleanForm || !cleanField) return null;
      const rule = uiConfig.fieldValidationConfig[cleanForm]?.[cleanField];
      if (rule === 'required') return 'required';
      if (rule === 'optional' && !isLockedRequiredField(cleanForm, cleanField)) {
        return 'optional';
      }
      return null;
    },
    [uiConfig.fieldValidationConfig]
  );

  const isFieldRequired = useCallback(
    (formKey: string, fieldKey: string, defaultRequired = false): boolean => {
      if (isLockedRequiredField(formKey, fieldKey)) return true;
      const override = getFieldRule(formKey, fieldKey);
      if (override === 'required') return true;
      if (override === 'optional') return false;
      return defaultRequired;
    },
    [getFieldRule]
  );

  const validateFormFields = useCallback(
    (formKey: string, payload: Record<string, unknown>) => {
      const fields = getFieldsForFormKey(formKey);
      const overrides = uiConfig.fieldValidationConfig[sanitizeScopeKey(formKey)] || {};
      const missingLabels: string[] = [];

      for (const field of fields) {
        const override = overrides[field.key];
        const mustRequire = field.lockedRequired || override === 'required';
        if (!mustRequire) continue;

        const candidates = [field.key, ...(field.aliases || [])];
        let val: unknown = undefined;
        for (const cKey of candidates) {
          if (payload[cKey] !== undefined) {
            val = payload[cKey];
            break;
          }
        }
        const empty =
          val === undefined ||
          val === null ||
          (typeof val === 'string' && val.trim() === '') ||
          (Array.isArray(val) && val.length === 0) ||
          (typeof val === 'number' && !Number.isFinite(val));
        if (empty) {
          missingLabels.push(field.label);
        }
      }

      return {
        valid: missingLabels.length === 0,
        missingLabels,
      };
    },
    [uiConfig.fieldValidationConfig]
  );

  const value = useMemo<UiConfigContextValue>(
    () => ({
      uiConfig,
      loading,
      saving,
      refreshUiConfig,
      saveUiConfig,
      resetUiConfigScope,
      isFormHiddenForUser,
      getFormDisabledState,
      getFieldRule,
      isFieldRequired,
      validateFormFields,
    }),
    [
      uiConfig,
      loading,
      saving,
      refreshUiConfig,
      saveUiConfig,
      resetUiConfigScope,
      isFormHiddenForUser,
      getFormDisabledState,
      getFieldRule,
      isFieldRequired,
      validateFormFields,
    ]
  );

  return <UiConfigContext.Provider value={value}>{children}</UiConfigContext.Provider>;
}

export function useUiConfig(): UiConfigContextValue {
  const ctx = useContext(UiConfigContext);
  if (!ctx) {
    throw new Error('useUiConfig must be used inside UiConfigProvider.');
  }
  return ctx;
}
