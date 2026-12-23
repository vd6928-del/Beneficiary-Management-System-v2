/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Paintbrush,
  Power,
  PowerOff,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Type,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUiConfig } from '../contexts/UiConfigContext';
import {
  COLUMN_CELL_TARGET_OPTIONS,
  DEFAULT_DISABLED_FORM_MESSAGE,
  DEFAULT_PLATFORM_UI_CONFIG,
  FORM_TARGET_CATALOG,
  UI_CATEGORY_FILTER_OPTIONS,
  getFieldsForFormKey,
  getFormTargetByKey,
  isValidHexColor,
  normalizeHexColor,
  type CssSizeSpec,
  type CssUnit,
  type FieldColorsConfig,
  type FieldRequirementOverride,
  type FormVisibilityRule,
  type HeaderColorsConfig,
  type LayoutTypographyTokenSet,
  type PartialLayoutTypographyTokenSet,
  type PlatformUiConfig,
  type SidebarColorsConfig,
} from '../data/uiControlCatalog';
import OwnerUiCaptchaModal from './OwnerUiCaptchaModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';

type ControlSection = 'colors' | 'visibility' | 'validation' | 'layout';
type ColorScope = 'global' | 'form' | 'field';
type LayoutScopeMode = 'global' | 'form' | 'column_cell' | 'form_column_cell';

interface PendingCaptchaAction {
  title: string;
  summary: string;
  run: () => Promise<void>;
}

const TYPOGRAPHY_CONTROLS: ReadonlyArray<{
  key: keyof LayoutTypographyTokenSet;
  label: string;
  minPx: number;
  maxPx: number;
  minRem: number;
  maxRem: number;
}> = [
  { key: 'fontHeading', label: 'Headings Size', minPx: 14, maxPx: 36, minRem: 0.85, maxRem: 2.25 },
  { key: 'fontBody', label: 'Body Text Size', minPx: 11, maxPx: 22, minRem: 0.7, maxRem: 1.4 },
  { key: 'fontLabel', label: 'Form Labels Size', minPx: 10, maxPx: 18, minRem: 0.65, maxRem: 1.15 },
  { key: 'fontTableCell', label: 'Table Cells Size', minPx: 10, maxPx: 18, minRem: 0.65, maxRem: 1.15 },
];

const PADDING_CONTROLS: ReadonlyArray<{
  key: keyof LayoutTypographyTokenSet;
  label: string;
  minPx: number;
  maxPx: number;
  minRem: number;
  maxRem: number;
}> = [
  { key: 'paddingCard', label: 'Cards & Panels Padding', minPx: 8, maxPx: 40, minRem: 0.5, maxRem: 2.5 },
  { key: 'paddingInput', label: 'Form Inputs Padding', minPx: 4, maxPx: 20, minRem: 0.25, maxRem: 1.25 },
  { key: 'paddingTableCell', label: 'Table Cells Padding', minPx: 4, maxPx: 22, minRem: 0.25, maxRem: 1.4 },
];

const SPACING_CONTROLS: ReadonlyArray<{
  key: keyof LayoutTypographyTokenSet;
  label: string;
  minPx: number;
  maxPx: number;
  minRem: number;
  maxRem: number;
}> = [
  { key: 'gapField', label: 'Gap Between Form Fields', minPx: 4, maxPx: 28, minRem: 0.25, maxRem: 1.75 },
  { key: 'gapGridRow', label: 'Gap Between Grid Rows', minPx: 6, maxPx: 36, minRem: 0.35, maxRem: 2.25 },
  { key: 'gapSection', label: 'Gap Between Form Sections', minPx: 8, maxPx: 48, minRem: 0.5, maxRem: 3.0 },
];

function ColorHexInput({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string;
  fallback: string;
  onChange: (nextHex: string) => void;
}) {
  const valid = isValidHexColor(value);
  const pickerHex = valid ? normalizeHexColor(value, fallback) : fallback;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-semibold text-slate-700">{label}</label>
        {!valid && (
          <span className="text-[10px] font-semibold text-rose-600">Invalid Hex</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={pickerHex}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="w-9 h-8 rounded border border-slate-300 bg-white p-0.5 cursor-pointer shrink-0"
          aria-label={`${label} color picker`}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          placeholder={fallback}
          maxLength={7}
          className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono uppercase bg-white text-slate-900 focus:outline-none focus:ring-2 ${
            valid
              ? 'border-slate-300 focus:ring-blue-500/30'
              : 'border-rose-400 focus:ring-rose-500/30'
          }`}
        />
      </div>
    </div>
  );
}

export default function OwnerDynamicUiControlPanel({
  currentUserEmail,
}: {
  currentUserEmail: string;
}) {
  const { isAppOwner } = useAuth();
  const { uiConfig, saving, saveUiConfig, resetUiConfigScope } = useUiConfig();

  const [section, setSection] = useState<ControlSection>('colors');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedFormKey, setSelectedFormKey] = useState<string>('directory');
  const [selectedFieldKey, setSelectedFieldKey] = useState<string>('name');

  const [colorScope, setColorScope] = useState<ColorScope>('global');
  const [layoutScopeMode, setLayoutScopeMode] = useState<LayoutScopeMode>('global');
  const [selectedColCellKey, setSelectedColCellKey] = useState<string>('cell:body');

  const [sidebarDraft, setSidebarDraft] = useState<SidebarColorsConfig>(
    uiConfig.colorsConfig.sidebar
  );
  const [headerDraft, setHeaderDraft] = useState<HeaderColorsConfig>(
    uiConfig.colorsConfig.header
  );
  const [fieldDraft, setFieldDraft] = useState<FieldColorsConfig>(
    uiConfig.colorsConfig.field
  );
  const [tokenDraft, setTokenDraft] = useState<LayoutTypographyTokenSet>(
    uiConfig.layoutTypographyConfig.global
  );

  const [disabledMessageDraft, setDisabledMessageDraft] = useState<string>(
    DEFAULT_DISABLED_FORM_MESSAGE
  );
  const [visibilitySearch, setVisibilitySearch] = useState('');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [pendingCaptcha, setPendingCaptcha] = useState<PendingCaptchaAction | null>(
    null
  );

  const filteredForms = useMemo(() => {
    if (selectedCategory === 'ALL') return [...FORM_TARGET_CATALOG];
    return FORM_TARGET_CATALOG.filter((f) => f.categoryId === selectedCategory);
  }, [selectedCategory]);

  useEffect(() => {
    if (
      filteredForms.length > 0 &&
      !filteredForms.some((f) => f.key === selectedFormKey)
    ) {
      setSelectedFormKey(filteredForms[0].key);
    }
  }, [filteredForms, selectedFormKey]);

  const selectedFormMeta = useMemo(
    () => getFormTargetByKey(selectedFormKey) || FORM_TARGET_CATALOG[0],
    [selectedFormKey]
  );

  const selectedFormFields = useMemo(
    () => getFieldsForFormKey(selectedFormKey),
    [selectedFormKey]
  );

  useEffect(() => {
    if (
      selectedFormFields.length > 0 &&
      !selectedFormFields.some((f) => f.key === selectedFieldKey)
    ) {
      setSelectedFieldKey(selectedFormFields[0].key);
    }
  }, [selectedFormFields, selectedFieldKey]);

  const activeLayoutScopeKey = useMemo(() => {
    if (layoutScopeMode === 'global') return 'GLOBAL';
    if (layoutScopeMode === 'form') return selectedFormKey;
    if (layoutScopeMode === 'column_cell') return selectedColCellKey;
    return `${selectedFormKey}::${selectedColCellKey}`;
  }, [layoutScopeMode, selectedFormKey, selectedColCellKey]);

  // Sync Color Drafts with active scope and persisted uiConfig
  useEffect(() => {
    setSidebarDraft({ ...uiConfig.colorsConfig.sidebar });

    const baseHeader = uiConfig.colorsConfig.header;
    const formHeaderOverride = uiConfig.colorsConfig.headerByForm[selectedFormKey];
    if (colorScope === 'form' && formHeaderOverride) {
      setHeaderDraft({
        bg: formHeaderOverride.bg || baseHeader.bg,
        text: formHeaderOverride.text || baseHeader.text,
      });
    } else {
      setHeaderDraft({ ...baseHeader });
    }

    const baseField = uiConfig.colorsConfig.field;
    const formFieldOverride = uiConfig.colorsConfig.fieldByForm[selectedFormKey];
    const targetKey = `${selectedFormKey}::${selectedFieldKey}`;
    const specificFieldOverride = uiConfig.colorsConfig.fieldByTarget[targetKey];

    if (colorScope === 'field' && specificFieldOverride) {
      setFieldDraft({
        bg: specificFieldOverride.bg || formFieldOverride?.bg || baseField.bg,
        text: specificFieldOverride.text || formFieldOverride?.text || baseField.text,
        label: specificFieldOverride.label || formFieldOverride?.label || baseField.label,
        border: specificFieldOverride.border || formFieldOverride?.border || baseField.border,
      });
    } else if ((colorScope === 'form' || colorScope === 'field') && formFieldOverride) {
      setFieldDraft({
        bg: formFieldOverride.bg || baseField.bg,
        text: formFieldOverride.text || baseField.text,
        label: formFieldOverride.label || baseField.label,
        border: formFieldOverride.border || baseField.border,
      });
    } else {
      setFieldDraft({ ...baseField });
    }
  }, [uiConfig, colorScope, selectedFormKey, selectedFieldKey]);

  // Sync Layout & Typography Drafts
  useEffect(() => {
    const globalTokens = uiConfig.layoutTypographyConfig.global;
    if (activeLayoutScopeKey === 'GLOBAL') {
      setTokenDraft({ ...globalTokens });
    } else {
      const override =
        uiConfig.layoutTypographyConfig.scopeOverrides[activeLayoutScopeKey] || {};
      setTokenDraft({
        fontHeading: override.fontHeading || globalTokens.fontHeading,
        fontBody: override.fontBody || globalTokens.fontBody,
        fontLabel: override.fontLabel || globalTokens.fontLabel,
        fontTableCell: override.fontTableCell || globalTokens.fontTableCell,
        paddingCard: override.paddingCard || globalTokens.paddingCard,
        paddingInput: override.paddingInput || globalTokens.paddingInput,
        paddingTableCell: override.paddingTableCell || globalTokens.paddingTableCell,
        gapField: override.gapField || globalTokens.gapField,
        gapGridRow: override.gapGridRow || globalTokens.gapGridRow,
        gapSection: override.gapSection || globalTokens.gapSection,
      });
    }
  }, [uiConfig, activeLayoutScopeKey]);

  // Sync Disabled Message Draft
  useEffect(() => {
    const rule = uiConfig.formVisibilityConfig[selectedFormKey];
    setDisabledMessageDraft(
      rule?.disabledMessage || DEFAULT_DISABLED_FORM_MESSAGE
    );
  }, [uiConfig.formVisibilityConfig, selectedFormKey]);

  if (!isAppOwner) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-xs text-rose-900 flex items-center gap-3">
        <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
        <div>
          <div className="font-bold text-sm">Owner Access Restricted</div>
          <p className="mt-0.5">
            Dynamic UI &amp; Form Control settings can only be modified by the Platform Owner.
          </p>
        </div>
      </div>
    );
  }

  const runWithFeedback = async (fn: () => Promise<void>, okText: string) => {
    setFeedback(null);
    try {
      await fn();
      setPendingCaptcha(null);
      setFeedback({ type: 'success', text: okText });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to save Dynamic UI settings.',
      });
    }
  };

  const handleRequestSaveColors = () => {
    const hexEntries = [
      sidebarDraft.bg,
      sidebarDraft.text,
      sidebarDraft.activeBg,
      sidebarDraft.activeText,
      headerDraft.bg,
      headerDraft.text,
      fieldDraft.bg,
      fieldDraft.text,
      fieldDraft.label,
      fieldDraft.border,
    ];
    if (hexEntries.some((h) => !isValidHexColor(h))) {
      setFeedback({
        type: 'error',
        text: 'Please enter valid 6-digit hex color codes (e.g. #2563EB) for all fields.',
      });
      return;
    }

    const nextColors = structuredClone(uiConfig.colorsConfig);
    nextColors.sidebar = {
      bg: normalizeHexColor(sidebarDraft.bg, nextColors.sidebar.bg),
      text: normalizeHexColor(sidebarDraft.text, nextColors.sidebar.text),
      activeBg: normalizeHexColor(sidebarDraft.activeBg, nextColors.sidebar.activeBg),
      activeText: normalizeHexColor(sidebarDraft.activeText, nextColors.sidebar.activeText),
    };

    const cleanHeader: HeaderColorsConfig = {
      bg: normalizeHexColor(headerDraft.bg, nextColors.header.bg),
      text: normalizeHexColor(headerDraft.text, nextColors.header.text),
    };
    const cleanField: FieldColorsConfig = {
      bg: normalizeHexColor(fieldDraft.bg, nextColors.field.bg),
      text: normalizeHexColor(fieldDraft.text, nextColors.field.text),
      label: normalizeHexColor(fieldDraft.label, nextColors.field.label),
      border: normalizeHexColor(fieldDraft.border, nextColors.field.border),
    };

    let scopeDesc = 'Global Website colors';
    if (colorScope === 'global') {
      nextColors.header = cleanHeader;
      nextColors.field = cleanField;
    } else if (colorScope === 'form') {
      nextColors.headerByForm[selectedFormKey] = cleanHeader;
      nextColors.fieldByForm[selectedFormKey] = cleanField;
      scopeDesc = `Header, Sidebar & Form Field colors for "${selectedFormMeta.shortLabel}"`;
    } else {
      nextColors.fieldByTarget[`${selectedFormKey}::${selectedFieldKey}`] = cleanField;
      const fldLabel =
        selectedFormFields.find((f) => f.key === selectedFieldKey)?.label || selectedFieldKey;
      scopeDesc = `Specific Field colors for "${fldLabel}" on "${selectedFormMeta.shortLabel}"`;
    }

    setPendingCaptcha({
      title: 'Confirm Color Theme Update',
      summary: `Apply ${scopeDesc} across live workspace & database.`,
      run: () =>
        runWithFeedback(
          () =>
            saveUiConfig(
              { colorsConfig: nextColors },
              `Updated ${scopeDesc}`
            ).then(() => undefined),
          `${scopeDesc} saved and applied live.`
        ),
    });
  };

  const handleRequestClearColorScope = () => {
    const nextColors = structuredClone(uiConfig.colorsConfig);
    if (colorScope === 'form') {
      delete nextColors.headerByForm[selectedFormKey];
      delete nextColors.fieldByForm[selectedFormKey];
    } else if (colorScope === 'field') {
      delete nextColors.fieldByTarget[`${selectedFormKey}::${selectedFieldKey}`];
    }

    setPendingCaptcha({
      title: 'Clear Color Override',
      summary:
        colorScope === 'field'
          ? `Remove field-specific color override for "${selectedFieldKey}" on "${selectedFormMeta.shortLabel}".`
          : `Remove form-specific color overrides for "${selectedFormMeta.shortLabel}".`,
      run: () =>
        runWithFeedback(
          () =>
            saveUiConfig(
              { colorsConfig: nextColors },
              `Cleared color override on ${selectedFormKey}`
            ).then(() => undefined),
          'Color override cleared and reverted to inherited theme.'
        ),
    });
  };

  const handleRequestToggleFormVisibility = (
    targetKey: string,
    patch: Partial<FormVisibilityRule>
  ) => {
    const targetMeta = getFormTargetByKey(targetKey);
    const current = uiConfig.formVisibilityConfig[targetKey] || {
      hidden: false,
      disabled: false,
      disabledMessage: DEFAULT_DISABLED_FORM_MESSAGE,
    };
    const nextRule: FormVisibilityRule = {
      hidden: patch.hidden !== undefined ? patch.hidden : current.hidden,
      disabled: patch.disabled !== undefined ? patch.disabled : current.disabled,
      disabledMessage:
        (patch.disabledMessage !== undefined
          ? patch.disabledMessage
          : current.disabledMessage
        ).trim() || DEFAULT_DISABLED_FORM_MESSAGE,
    };

    const nextVisibility = { ...uiConfig.formVisibilityConfig };
    if (
      !nextRule.hidden &&
      !nextRule.disabled &&
      nextRule.disabledMessage === DEFAULT_DISABLED_FORM_MESSAGE
    ) {
      delete nextVisibility[targetKey];
    } else {
      nextVisibility[targetKey] = nextRule;
    }

    const actionLabels: string[] = [];
    if (patch.hidden !== undefined) {
      actionLabels.push(patch.hidden ? 'Hide from users' : 'Show to users');
    }
    if (patch.disabled !== undefined) {
      actionLabels.push(patch.disabled ? 'Lock / Disable edits' : 'Enable form');
    }
    if (patch.disabledMessage !== undefined && patch.hidden === undefined && patch.disabled === undefined) {
      actionLabels.push('Update disabled banner message');
    }

    setPendingCaptcha({
      title: `Confirm Access Change: ${targetMeta?.shortLabel || targetKey}`,
      summary: `${actionLabels.join(' & ')} for "${targetMeta?.label || targetKey}"`,
      run: () =>
        runWithFeedback(
          () =>
            saveUiConfig(
              { formVisibilityConfig: nextVisibility },
              `Visibility update (${targetKey}): ${actionLabels.join(', ')}`
            ).then(() => undefined),
          `Access control updated for "${targetMeta?.shortLabel || targetKey}".`
        ),
    });
  };

  const handleRequestFieldRuleChange = (
    fieldKey: string,
    fieldLabel: string,
    nextMode: FieldRequirementOverride | 'default'
  ) => {
    const nextValidation: PlatformUiConfig['fieldValidationConfig'] = structuredClone(
      uiConfig.fieldValidationConfig
    );
    const currentFormMap = { ...(nextValidation[selectedFormKey] || {}) };
    if (nextMode === 'default') {
      delete currentFormMap[fieldKey];
    } else {
      currentFormMap[fieldKey] = nextMode;
    }
    if (Object.keys(currentFormMap).length === 0) {
      delete nextValidation[selectedFormKey];
    } else {
      nextValidation[selectedFormKey] = currentFormMap;
    }

    const ruleText =
      nextMode === 'default'
        ? 'Revert to System Default'
        : nextMode === 'required'
          ? 'Mark as REQUIRED'
          : 'Mark as OPTIONAL';

    setPendingCaptcha({
      title: 'Confirm Field Validation Rule',
      summary: `${ruleText} for field "${fieldLabel}" (${fieldKey}) in "${selectedFormMeta.shortLabel}".`,
      run: () =>
        runWithFeedback(
          () =>
            saveUiConfig(
              { fieldValidationConfig: nextValidation },
              `${selectedFormKey}.${fieldKey} -> ${nextMode}`
            ).then(() => undefined),
          `Validation rule for "${fieldLabel}" updated (${ruleText}).`
        ),
    });
  };

  const updateTokenField = (
    key: keyof LayoutTypographyTokenSet,
    patch: Partial<CssSizeSpec>
  ) => {
    setTokenDraft((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        ...patch,
      },
    }));
  };

  const handleRequestSaveLayout = () => {
    const nextLayout = structuredClone(uiConfig.layoutTypographyConfig);
    let summary = 'Apply Global Website Typography, Padding & Spacing settings.';
    if (activeLayoutScopeKey === 'GLOBAL') {
      nextLayout.global = { ...tokenDraft };
    } else {
      const partial: PartialLayoutTypographyTokenSet = {};
      if (
        layoutScopeMode === 'column_cell' ||
        layoutScopeMode === 'form_column_cell'
      ) {
        partial.fontTableCell = tokenDraft.fontTableCell;
        partial.paddingTableCell = tokenDraft.paddingTableCell;
      } else {
        Object.assign(partial, tokenDraft);
      }
      nextLayout.scopeOverrides[activeLayoutScopeKey] = partial;
      summary = `Apply Typography, Padding & Spacing overrides to scope "${activeLayoutScopeKey}".`;
    }

    setPendingCaptcha({
      title: 'Confirm Layout, Padding & Font Size Update',
      summary,
      run: () =>
        runWithFeedback(
          () =>
            saveUiConfig(
              { layoutTypographyConfig: nextLayout },
              `Updated layout/typography (${activeLayoutScopeKey})`
            ).then(() => undefined),
          `Typography, padding & spacing saved (${activeLayoutScopeKey}).`
        ),
    });
  };

  const handleRequestClearLayoutScope = () => {
    if (activeLayoutScopeKey === 'GLOBAL') return;
    const nextLayout = structuredClone(uiConfig.layoutTypographyConfig);
    delete nextLayout.scopeOverrides[activeLayoutScopeKey];
    setPendingCaptcha({
      title: 'Clear Scope Layout Override',
      summary: `Remove custom padding & font overrides for "${activeLayoutScopeKey}".`,
      run: () =>
        runWithFeedback(
          () =>
            saveUiConfig(
              { layoutTypographyConfig: nextLayout },
              `Cleared layout scope (${activeLayoutScopeKey})`
            ).then(() => undefined),
          `Layout override cleared for "${activeLayoutScopeKey}".`
        ),
    });
  };

  const handleRequestResetScope = (
    scope: 'all' | 'colors' | 'layout' | 'visibility' | 'validation'
  ) => {
    const labels: Record<typeof scope, string> = {
      all: 'ALL UI colors, typography, spacing, form visibility & field validation overrides',
      colors: 'ALL Color customizations',
      layout: 'ALL Font Size, Padding & Spacing customizations',
      visibility: 'ALL Form Show/Hide & Enable/Disable rules',
      validation: 'ALL Required/Optional field rules',
    };
    setPendingCaptcha({
      title: 'Confirm Factory Reset',
      summary: `Reset ${labels[scope]} back to system defaults.`,
      run: () =>
        runWithFeedback(
          () => resetUiConfigScope(scope).then(() => undefined),
          `Reset completed for ${labels[scope]}.`
        ),
    });
  };

  const visibleCatalogRows = useMemo(() => {
    const q = visibilitySearch.trim().toLowerCase();
    return filteredForms.filter((f) => {
      if (!q) return true;
      return (
        f.label.toLowerCase().includes(q) ||
        f.key.toLowerCase().includes(q) ||
        f.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [filteredForms, visibilitySearch]);

  const currentFormVisRule = uiConfig.formVisibilityConfig[selectedFormKey] || {
    hidden: false,
    disabled: false,
    disabledMessage: DEFAULT_DISABLED_FORM_MESSAGE,
  };

  const formOverridesMap = uiConfig.fieldValidationConfig[selectedFormKey] || {};
  const isColumnCellScope =
    layoutScopeMode === 'column_cell' || layoutScopeMode === 'form_column_cell';

  return (
    <div className="space-y-5">
      {/* Top RBAC Guard & Target Selector Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <SlidersHorizontal className="w-4 h-4 text-blue-700 shrink-0" />
              <span>Dynamic UI, Theme &amp; Form Validation Control Center</span>
            </div>
            <p className="text-xs text-slate-700 mt-0.5">
              Customize colors, Required/Optional field rules, Show/Hide &amp; Enable/Disable access, padding, spacing, and typography live without redeploying. Every save requires Arithmetic CAPTCHA verification.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            <span>Owner Guard: {currentUserEmail}</span>
            <span>·</span>
            <span className="font-mono tabular-nums">v{uiConfig.version}</span>
          </div>
        </div>

        {/* All-Category Form & Target Selector Bar */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-50/70 border-b border-slate-200">
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
              1. Category Filter
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              {UI_CATEGORY_FILTER_OPTIONS.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 space-y-1">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
              2. Target Form / Module ({filteredForms.length})
            </label>
            <select
              value={selectedFormKey}
              onChange={(e) => setSelectedFormKey(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              {filteredForms.map((item) => {
                const vis = uiConfig.formVisibilityConfig[item.key];
                const flags = [
                  vis?.hidden ? 'Hidden' : '',
                  vis?.disabled ? 'Disabled' : '',
                ]
                  .filter(Boolean)
                  .join('/');
                return (
                  <option key={item.key} value={item.key}>
                    [{item.categoryLabel}] {item.label}
                    {flags ? ` (${flags})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
              3. Specific Field ({selectedFormFields.length})
            </label>
            <select
              value={selectedFieldKey}
              onChange={(e) => setSelectedFieldKey(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              {selectedFormFields.map((fld) => (
                <option key={fld.key} value={fld.key}>
                  {fld.label} ({fld.key})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Section Switcher */}
        <div className="px-4 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setSection('colors')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                section === 'colors'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Paintbrush className="w-3.5 h-3.5" />
              <span>Color Customization</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('visibility')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                section === 'visibility'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Form Visibility &amp; Access</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('validation')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                section === 'validation'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Field Validation (Required / Optional)</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('layout')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                section === 'layout'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Padding, Spacing &amp; Font Size</span>
            </button>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleRequestResetScope('all')}
            className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset All Defaults</span>
            <CaptchaLockIndicator />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 1: COLOR CUSTOMIZATION                                      */}
      {/* =================================================================== */}
      {section === 'colors' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Color Customization (Color Pickers + Hex Inputs)
              </h3>
              <p className="text-xs text-slate-600">
                Configure Global Sidebar, Page/Form Header, and Field colors — or override Header &amp; Field colors for a specific form or field.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setColorScope('global')}
                className={`px-3 py-1.5 rounded font-semibold whitespace-nowrap ${
                  colorScope === 'global'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Global Theme
              </button>
              <button
                type="button"
                onClick={() => setColorScope('form')}
                className={`px-3 py-1.5 rounded font-semibold whitespace-nowrap ${
                  colorScope === 'form'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Form: {selectedFormMeta.shortLabel}
              </button>
              <button
                type="button"
                onClick={() => setColorScope('field')}
                className={`px-3 py-1.5 rounded font-semibold whitespace-nowrap ${
                  colorScope === 'field'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Field: {selectedFieldKey}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Sidebar Colors */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Sidebar Navigation (Global)
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {sidebarDraft.bg}
                </span>
              </div>
              <ColorHexInput
                label="Sidebar Background"
                value={sidebarDraft.bg}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.sidebar.bg}
                onChange={(v) => setSidebarDraft((p) => ({ ...p, bg: v }))}
              />
              <ColorHexInput
                label="Sidebar Text Color"
                value={sidebarDraft.text}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.sidebar.text}
                onChange={(v) => setSidebarDraft((p) => ({ ...p, text: v }))}
              />
              <ColorHexInput
                label="Active Item Highlight Bg"
                value={sidebarDraft.activeBg}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.sidebar.activeBg}
                onChange={(v) => setSidebarDraft((p) => ({ ...p, activeBg: v }))}
              />
              <ColorHexInput
                label="Active Item Text"
                value={sidebarDraft.activeText}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.sidebar.activeText}
                onChange={(v) => setSidebarDraft((p) => ({ ...p, activeText: v }))}
              />
            </div>

            {/* Header Colors */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  {colorScope === 'form'
                    ? `Form Header (${selectedFormMeta.shortLabel})`
                    : 'Form / Page Header (Global)'}
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {headerDraft.bg}
                </span>
              </div>
              <ColorHexInput
                label="Header Background Color"
                value={headerDraft.bg}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.header.bg}
                onChange={(v) => setHeaderDraft((p) => ({ ...p, bg: v }))}
              />
              <ColorHexInput
                label="Header Text Color"
                value={headerDraft.text}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.header.text}
                onChange={(v) => setHeaderDraft((p) => ({ ...p, text: v }))}
              />

              {/* Live Color Preview Card */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Live Header &amp; Sidebar Preview
                </div>
                <div className="rounded-lg border border-slate-300 overflow-hidden flex text-[11px]">
                  <div
                    className="w-24 p-2 space-y-1 shrink-0"
                    style={{
                      backgroundColor: isValidHexColor(sidebarDraft.bg)
                        ? sidebarDraft.bg
                        : '#99B1FF',
                      color: isValidHexColor(sidebarDraft.text)
                        ? sidebarDraft.text
                        : '#0F172A',
                    }}
                  >
                    <div className="font-bold truncate">Menu</div>
                    <div
                      className="px-1.5 py-0.5 rounded font-semibold truncate"
                      style={{
                        backgroundColor: isValidHexColor(sidebarDraft.activeBg)
                          ? sidebarDraft.activeBg
                          : '#2563EB',
                        color: isValidHexColor(sidebarDraft.activeText)
                          ? sidebarDraft.activeText
                          : '#FFFFFF',
                      }}
                    >
                      Active Tab
                    </div>
                  </div>
                  <div className="flex-1 bg-white">
                    <div
                      className="px-2.5 py-1.5 font-bold truncate"
                      style={{
                        backgroundColor: isValidHexColor(headerDraft.bg)
                          ? headerDraft.bg
                          : '#99B1FF',
                        color: isValidHexColor(headerDraft.text)
                          ? headerDraft.text
                          : '#0F172A',
                      }}
                    >
                      {selectedFormMeta.shortLabel}
                    </div>
                    <div className="p-2.5">
                      <label
                        className="block text-[10px] font-semibold mb-1"
                        style={{
                          color: isValidHexColor(fieldDraft.label)
                            ? fieldDraft.label
                            : '#334155',
                        }}
                      >
                        Sample Label *
                      </label>
                      <div
                        className="px-2 py-1 rounded border text-[11px]"
                        style={{
                          backgroundColor: isValidHexColor(fieldDraft.bg)
                            ? fieldDraft.bg
                            : '#FFFFFF',
                          color: isValidHexColor(fieldDraft.text)
                            ? fieldDraft.text
                            : '#0F172A',
                          borderColor: isValidHexColor(fieldDraft.border)
                            ? fieldDraft.border
                            : '#CBD5E1',
                        }}
                      >
                        Field Preview Value
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Individual / Form Field Colors */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  {colorScope === 'field'
                    ? `Field: ${selectedFieldKey}`
                    : colorScope === 'form'
                      ? `All Fields (${selectedFormMeta.shortLabel})`
                      : 'Form Fields (Global Default)'}
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {fieldDraft.border}
                </span>
              </div>
              <ColorHexInput
                label="Field Input Background"
                value={fieldDraft.bg}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.field.bg}
                onChange={(v) => setFieldDraft((p) => ({ ...p, bg: v }))}
              />
              <ColorHexInput
                label="Field Text Color"
                value={fieldDraft.text}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.field.text}
                onChange={(v) => setFieldDraft((p) => ({ ...p, text: v }))}
              />
              <ColorHexInput
                label="Field Label Color"
                value={fieldDraft.label}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.field.label}
                onChange={(v) => setFieldDraft((p) => ({ ...p, label: v }))}
              />
              <ColorHexInput
                label="Field Border Color"
                value={fieldDraft.border}
                fallback={DEFAULT_PLATFORM_UI_CONFIG.colorsConfig.field.border}
                onChange={(v) => setFieldDraft((p) => ({ ...p, border: v }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              {colorScope !== 'global' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRequestClearColorScope}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <span>Clear Current Override</span>
                  <CaptchaLockIndicator />
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRequestResetScope('colors')}
                className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                <span>Reset All Colors</span>
                <CaptchaLockIndicator />
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleRequestSaveColors}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save &amp; Apply Colors</span>
              <CaptchaLockIndicator />
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 2: FORM VISIBILITY & ACCESS CONTROL                         */}
      {/* =================================================================== */}
      {section === 'visibility' && (
        <div className="space-y-5">
          {/* Selected Form Detailed Banner & Access Editor */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Selected Target Access Control: {selectedFormMeta.label}
                </h3>
                <p className="text-xs text-slate-600">
                  Platform Owner always retains access. Regular users are hidden or locked when toggled below.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleRequestToggleFormVisibility(selectedFormKey, {
                      hidden: !currentFormVisRule.hidden,
                    })
                  }
                  className={`px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                    currentFormVisRule.hidden
                      ? 'bg-amber-600 border-amber-700 text-white hover:bg-amber-700'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {currentFormVisRule.hidden ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hidden from Users (Click to Show)</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Visible to Users (Click to Hide)</span>
                    </>
                  )}
                  <CaptchaLockIndicator />
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleRequestToggleFormVisibility(selectedFormKey, {
                      disabled: !currentFormVisRule.disabled,
                      disabledMessage: disabledMessageDraft,
                    })
                  }
                  className={`px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                    currentFormVisRule.disabled
                      ? 'bg-rose-600 border-rose-700 text-white hover:bg-rose-700'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {currentFormVisRule.disabled ? (
                    <>
                      <PowerOff className="w-3.5 h-3.5" />
                      <span>Disabled / Read-Only (Click to Enable)</span>
                    </>
                  ) : (
                    <>
                      <Power className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Enabled for Edits (Click to Disable)</span>
                    </>
                  )}
                  <CaptchaLockIndicator />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-200">
              <div className="lg:col-span-9 space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Custom Disabled Banner Message (shown when form is locked / read-only)
                </label>
                <input
                  type="text"
                  value={disabledMessageDraft}
                  onChange={(e) => setDisabledMessageDraft(e.target.value)}
                  maxLength={240}
                  placeholder="Temporarily disabled by Administrator"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
              <div className="lg:col-span-3 flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    handleRequestToggleFormVisibility(selectedFormKey, {
                      disabledMessage: disabledMessageDraft,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Banner Message</span>
                  <CaptchaLockIndicator />
                </button>
              </div>
            </div>
          </div>

          {/* All Forms Visibility Register */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-xs font-bold text-slate-900">
                All Modules &amp; Forms Access Matrix ({visibleCatalogRows.length})
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      value={visibilitySearch}
                      onChange={(e) => setVisibilitySearch(e.target.value)}
                      placeholder="Filter forms or categories..."
                      className="pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 w-56"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleRequestResetScope('visibility')}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>Reset Visibility Rules</span>
                  <CaptchaLockIndicator />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 z-10">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Form / Module</th>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold">Sidebar / Dashboard</th>
                    <th className="py-2.5 px-3 font-semibold">Edit Lock Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Quick Toggles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleCatalogRows.map((item) => {
                    const vis = uiConfig.formVisibilityConfig[item.key];
                    const isHidden = Boolean(vis?.hidden);
                    const isDisabled = Boolean(vis?.disabled);
                    return (
                      <tr
                        key={item.key}
                        className={`hover:bg-slate-50/80 transition ${
                          item.key === selectedFormKey ? 'bg-blue-50/50' : ''
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{item.label}</div>
                          <div className="text-[10px] font-mono text-slate-500">{item.key}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{item.categoryLabel}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-xs font-semibold ${
                              isHidden ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {isHidden ? 'Hidden' : 'Visible'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-xs font-semibold ${
                              isDisabled ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {isDisabled ? 'Locked / Read-Only' : 'Enabled'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                handleRequestToggleFormVisibility(item.key, {
                                  hidden: !isHidden,
                                })
                              }
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                isHidden
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                  : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                              }`}
                            >
                              <span>{isHidden ? 'Show' : 'Hide'}</span>
                              <CaptchaLockIndicator size="xs" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                handleRequestToggleFormVisibility(item.key, {
                                  disabled: !isDisabled,
                                })
                              }
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                isDisabled
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                  : 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                              }`}
                            >
                              <span>{isDisabled ? 'Enable' : 'Disable'}</span>
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 3: FIELD VALIDATION CONTROL (REQUIRED <-> OPTIONAL)         */}
      {/* =================================================================== */}
      {section === 'validation' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-3 h-3 opacity-85 shrink-0" />
                <span>Field Validation Control: {selectedFormMeta.label}</span>
              </h3>
              <p className="text-xs text-slate-600">
                Toggle any unlocked field between Required and Optional. Enforced simultaneously on browser submit and server PostgreSQL write checks. Primary/relational keys stay locked as Required.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleRequestResetScope('validation')}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Reset All Validation Rules</span>
              <CaptchaLockIndicator />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Field Label</th>
                  <th className="py-2.5 px-3 font-semibold">Field Key</th>
                  <th className="py-2.5 px-3 font-semibold">System Default</th>
                  <th className="py-2.5 px-3 font-semibold">Effective Rule</th>
                  <th className="py-2.5 px-4 font-semibold text-right">
                    Validation Mode (CAPTCHA Required)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedFormFields.map((fld) => {
                  const override = formOverridesMap[fld.key];
                  const effectiveRequired = fld.lockedRequired
                    ? true
                    : override === 'required'
                      ? true
                      : override === 'optional'
                        ? false
                        : fld.defaultRequired;

                  return (
                    <tr key={fld.key} className="hover:bg-slate-50/70 transition">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {fld.label}
                        {fld.lockedRequired && fld.lockReason && (
                          <div className="text-[10px] font-normal text-slate-500">
                            {fld.lockReason}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        {fld.key}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {fld.defaultRequired ? 'Required' : 'Optional'}
                      </td>
                      <td className="py-2.5 px-3">
                        {fld.lockedRequired ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                            <Lock className="w-2.5 h-2.5 opacity-85 shrink-0" />
                            <span>Locked *</span>
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-bold ${
                              effectiveRequired ? 'text-slate-900' : 'text-slate-600'
                            }`}
                          >
                            <span>
                              {effectiveRequired ? '* Required' : 'Optional'}
                              {override ? ' (Owner Override)' : ''}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {fld.lockedRequired ? (
                          <span className="text-[11px] font-semibold text-slate-400">
                            Primary Integrity Locked
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving || override === 'required'}
                              onClick={() =>
                                handleRequestFieldRuleChange(
                                  fld.key,
                                  fld.label,
                                  'required'
                                )
                              }
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap ${
                                override === 'required'
                                  ? 'bg-rose-600 border-rose-700 text-white'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-rose-50'
                              }`}
                            >
                              <span>Required</span>
                              {override !== 'required' && <CaptchaLockIndicator size="xs" />}
                            </button>
                            <button
                              type="button"
                              disabled={saving || override === 'optional'}
                              onClick={() =>
                                handleRequestFieldRuleChange(
                                  fld.key,
                                  fld.label,
                                  'optional'
                                )
                              }
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap ${
                                override === 'optional'
                                  ? 'bg-slate-900 border-slate-950 text-white'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <span>Optional</span>
                              {override !== 'optional' && <CaptchaLockIndicator size="xs" />}
                            </button>
                            {override && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleRequestFieldRuleChange(
                                    fld.key,
                                    fld.label,
                                    'default'
                                  )
                                }
                                className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-600 inline-flex items-center gap-1"
                              >
                                <span>Default</span>
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 4: PADDING, SPACING & FONT SIZE                             */}
      {/* =================================================================== */}
      {section === 'layout' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {/* Scope Selector */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Website Padding, Spacing &amp; Font Size Controls
              </h3>
              <p className="text-xs text-slate-600">
                Adjust numeric values with px / rem units globally or scoped to a specific form, table column, or table cell.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={layoutScopeMode}
                onChange={(e) =>
                  setLayoutScopeMode(e.target.value as LayoutScopeMode)
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              >
                <option value="global">Scope: Global Website</option>
                <option value="form">
                  Scope: Selected Form ({selectedFormMeta.shortLabel})
                </option>
                <option value="column_cell">
                  Scope: Global Column / Table Cell
                </option>
                <option value="form_column_cell">
                  Scope: {selectedFormMeta.shortLabel} + Column / Cell
                </option>
              </select>

              {isColumnCellScope && (
                <select
                  value={selectedColCellKey}
                  onChange={(e) => setSelectedColCellKey(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  {COLUMN_CELL_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Group 1: Font Sizes */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3.5 bg-slate-50/50">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-blue-600" />
                <span>Typography Font Sizes</span>
              </div>
              {TYPOGRAPHY_CONTROLS.filter(
                (ctrl) => !isColumnCellScope || ctrl.key === 'fontTableCell'
              ).map((ctrl) => {
                const spec = tokenDraft[ctrl.key];
                const min = spec.unit === 'rem' ? ctrl.minRem : ctrl.minPx;
                const max = spec.unit === 'rem' ? ctrl.maxRem : ctrl.maxPx;
                const step = spec.unit === 'rem' ? 0.05 : 1;
                return (
                  <div key={ctrl.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">{ctrl.label}</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {spec.value}
                        {spec.unit}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={spec.value}
                        onChange={(e) =>
                          updateTokenField(ctrl.key, {
                            value: Number(e.target.value),
                          })
                        }
                        className="flex-1 accent-blue-600"
                      />
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={step}
                        value={spec.value}
                        onChange={(e) =>
                          updateTokenField(ctrl.key, {
                            value: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 rounded border border-slate-300 bg-white text-xs font-mono tabular-nums text-slate-900"
                      />
                      <select
                        value={spec.unit}
                        onChange={(e) => {
                          const nextUnit = e.target.value as CssUnit;
                          const converted =
                            nextUnit === 'rem'
                              ? Math.round((spec.value / 16) * 100) / 100
                              : Math.round(spec.value * 16);
                          updateTokenField(ctrl.key, {
                            unit: nextUnit,
                            value: converted,
                          });
                        }}
                        className="px-1.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-mono"
                      >
                        <option value="px">px</option>
                        <option value="rem">rem</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Group 2: Paddings */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3.5 bg-slate-50/50">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Table2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Component Paddings</span>
              </div>
              {PADDING_CONTROLS.filter(
                (ctrl) => !isColumnCellScope || ctrl.key === 'paddingTableCell'
              ).map((ctrl) => {
                const spec = tokenDraft[ctrl.key];
                const min = spec.unit === 'rem' ? ctrl.minRem : ctrl.minPx;
                const max = spec.unit === 'rem' ? ctrl.maxRem : ctrl.maxPx;
                const step = spec.unit === 'rem' ? 0.05 : 1;
                return (
                  <div key={ctrl.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">{ctrl.label}</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {spec.value}
                        {spec.unit}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={spec.value}
                        onChange={(e) =>
                          updateTokenField(ctrl.key, {
                            value: Number(e.target.value),
                          })
                        }
                        className="flex-1 accent-indigo-600"
                      />
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={step}
                        value={spec.value}
                        onChange={(e) =>
                          updateTokenField(ctrl.key, {
                            value: Number(e.target.value),
                          })
                        }
                        className="w-16 px-2 py-1 rounded border border-slate-300 bg-white text-xs font-mono tabular-nums text-slate-900"
                      />
                      <select
                        value={spec.unit}
                        onChange={(e) => {
                          const nextUnit = e.target.value as CssUnit;
                          const converted =
                            nextUnit === 'rem'
                              ? Math.round((spec.value / 16) * 100) / 100
                              : Math.round(spec.value * 16);
                          updateTokenField(ctrl.key, {
                            unit: nextUnit,
                            value: converted,
                          });
                        }}
                        className="px-1.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-mono"
                      >
                        <option value="px">px</option>
                        <option value="rem">rem</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Group 3: Spacing & Live Box Preview */}
            <div className="border border-slate-200 rounded-xl p-4 space-y-3.5 bg-slate-50/50">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" />
                <span>Spacing &amp; Live Density Preview</span>
              </div>
              {!isColumnCellScope ? (
                SPACING_CONTROLS.map((ctrl) => {
                  const spec = tokenDraft[ctrl.key];
                  const min = spec.unit === 'rem' ? ctrl.minRem : ctrl.minPx;
                  const max = spec.unit === 'rem' ? ctrl.maxRem : ctrl.maxPx;
                  const step = spec.unit === 'rem' ? 0.05 : 1;
                  return (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700">{ctrl.label}</span>
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {spec.value}
                          {spec.unit}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          value={spec.value}
                          onChange={(e) =>
                            updateTokenField(ctrl.key, {
                              value: Number(e.target.value),
                            })
                          }
                          className="flex-1 accent-emerald-600"
                        />
                        <input
                          type="number"
                          min={min}
                          max={max}
                          step={step}
                          value={spec.value}
                          onChange={(e) =>
                            updateTokenField(ctrl.key, {
                              value: Number(e.target.value),
                            })
                          }
                          className="w-16 px-2 py-1 rounded border border-slate-300 bg-white text-xs font-mono tabular-nums text-slate-900"
                        />
                        <select
                          value={spec.unit}
                          onChange={(e) => {
                            const nextUnit = e.target.value as CssUnit;
                            const converted =
                              nextUnit === 'rem'
                                ? Math.round((spec.value / 16) * 100) / 100
                                : Math.round(spec.value * 16);
                            updateTokenField(ctrl.key, {
                              unit: nextUnit,
                              value: converted,
                            });
                          }}
                          className="px-1.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-mono"
                        >
                          <option value="px">px</option>
                          <option value="rem">rem</option>
                        </select>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
                  Column and cell overrides adjust table cell typography and cell padding directly without shifting outer form section gaps.
                </div>
              )}

              {/* Live Box Preview */}
              <div
                className="bg-white border border-slate-300 rounded-lg"
                style={{
                  padding: `${tokenDraft.paddingCard.value}${tokenDraft.paddingCard.unit}`,
                }}
              >
                <div
                  className="font-bold text-slate-900"
                  style={{
                    fontSize: `${tokenDraft.fontHeading.value}${tokenDraft.fontHeading.unit}`,
                  }}
                >
                  Preview Heading
                </div>
                <div
                  className="text-slate-600 mt-1"
                  style={{
                    fontSize: `${tokenDraft.fontBody.value}${tokenDraft.fontBody.unit}`,
                  }}
                >
                  Sample body copy with live input &amp; table cell sizing.
                </div>
                <div
                  className="mt-2 grid grid-cols-2"
                  style={{
                    gap: `${tokenDraft.gapGridRow.value}${tokenDraft.gapGridRow.unit}`,
                  }}
                >
                  <div>
                    <div
                      className="font-semibold text-slate-700 mb-0.5"
                      style={{
                        fontSize: `${tokenDraft.fontLabel.value}${tokenDraft.fontLabel.unit}`,
                      }}
                    >
                      Input Label
                    </div>
                    <div
                      className="border border-slate-300 rounded text-slate-800 bg-slate-50"
                      style={{
                        padding: `${tokenDraft.paddingInput.value}${tokenDraft.paddingInput.unit}`,
                        fontSize: `${tokenDraft.fontBody.value}${tokenDraft.fontBody.unit}`,
                      }}
                    >
                      Field Box
                    </div>
                  </div>
                  <div>
                    <div
                      className="font-semibold text-slate-700 mb-0.5"
                      style={{
                        fontSize: `${tokenDraft.fontLabel.value}${tokenDraft.fontLabel.unit}`,
                      }}
                    >
                      Table Cell
                    </div>
                    <div
                      className="border border-slate-300 rounded text-slate-800 bg-white"
                      style={{
                        padding: `${tokenDraft.paddingTableCell.value}${tokenDraft.paddingTableCell.unit}`,
                        fontSize: `${tokenDraft.fontTableCell.value}${tokenDraft.fontTableCell.unit}`,
                      }}
                    >
                      Row Data
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              {activeLayoutScopeKey !== 'GLOBAL' &&
                uiConfig.layoutTypographyConfig.scopeOverrides[activeLayoutScopeKey] && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleRequestClearLayoutScope}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <span>Clear Scope Override</span>
                    <CaptchaLockIndicator />
                  </button>
                )}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRequestResetScope('layout')}
                className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                <span>Reset Layout &amp; Typography</span>
                <CaptchaLockIndicator />
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleRequestSaveLayout}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save &amp; Apply Layout Settings</span>
              <CaptchaLockIndicator />
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Arithmetic CAPTCHA Confirmation Modal */}
      <OwnerUiCaptchaModal
        open={Boolean(pendingCaptcha)}
        title={pendingCaptcha?.title || 'Confirm Owner Action'}
        summary={pendingCaptcha?.summary || ''}
        busy={saving}
        onCancel={() => {
          if (!saving) setPendingCaptcha(null);
        }}
        onConfirmed={async () => {
          if (pendingCaptcha) {
            await pendingCaptcha.run();
          }
        }}
      />
    </div>
  );
}
