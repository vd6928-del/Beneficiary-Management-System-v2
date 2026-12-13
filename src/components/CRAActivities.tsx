/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Form1CRAActivity, Beneficiary, CustomForm, LandRecord } from '../types';
import {
  CRA_THEME_LABEL,
  CROP_ROTATION_FORM_KEY,
  DYNAMIC_CONSOLE_THEMES,
  MIXED_INTERCROPPING_FORM_KEY,
  MIXED_INTERCROPPING_FORM_LABEL,
  SOIL_HEALTH_CARD_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_LABEL,
} from '../data/dynamicFormConsole';
import CropRotationPracticesForm from './CropRotationPracticesForm';
import SoilHealthCardReportsForm from './SoilHealthCardReportsForm';
import MixedIntercroppingForm from './MixedIntercroppingForm';
import { ClipboardList, Layers } from 'lucide-react';

interface CRAActivitiesProps {
  activities: Form1CRAActivity[];
  beneficiaries: Beneficiary[];
  landRecords?: LandRecord[];
  onAdd: (act: Form1CRAActivity) => void | Promise<void>;
  onUpdate: (act: Form1CRAActivity) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows?: Record<string, any>[], filename?: string) => void;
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

export default function CRAActivities({
  activities,
  beneficiaries,
  landRecords = [],
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable,
  hideEntryForm,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: CRAActivitiesProps) {
  const [selectedTheme, setSelectedTheme] = useState('');
  const [selectedRelatedForm, setSelectedRelatedForm] = useState('');

  const activeThemeDef = useMemo(
    () => DYNAMIC_CONSOLE_THEMES.find((t) => t.label === selectedTheme) || null,
    [selectedTheme]
  );

  // Auto-open CRA -> matching Related Form when editing a record from outside (e.g. All Forms table)
  useEffect(() => {
    if (!externalEditRecord) return;
    const fd = externalEditRecord.formData as { relatedFormKey?: string } | undefined;
    if (
      fd?.relatedFormKey === CROP_ROTATION_FORM_KEY ||
      externalEditRecord.activityName === 'Crop Rotation Practices'
    ) {
      setSelectedTheme(CRA_THEME_LABEL);
      setSelectedRelatedForm(CROP_ROTATION_FORM_KEY);
    } else if (
      fd?.relatedFormKey === SOIL_HEALTH_CARD_FORM_KEY ||
      externalEditRecord.activityName === SOIL_HEALTH_CARD_FORM_LABEL
    ) {
      setSelectedTheme(CRA_THEME_LABEL);
      setSelectedRelatedForm(SOIL_HEALTH_CARD_FORM_KEY);
    } else if (
      fd?.relatedFormKey === MIXED_INTERCROPPING_FORM_KEY ||
      externalEditRecord.activityName === MIXED_INTERCROPPING_FORM_LABEL
    ) {
      setSelectedTheme(CRA_THEME_LABEL);
      setSelectedRelatedForm(MIXED_INTERCROPPING_FORM_KEY);
    }
  }, [externalEditRecord]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center text-teal-700 shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900">Form 1: Dynamic Form Console</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Select a Theme and Related Form to open its structured entry form and register.
              </p>
            </div>
          </div>
        </div>

        {/* Theme & Related Form Selection */}
        <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/40 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-700 shrink-0" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              Theme &amp; Related Form Selection
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Theme
              </label>
              <select
                value={selectedTheme}
                onChange={(e) => {
                  const nextTheme = e.target.value;
                  setSelectedTheme(nextTheme);
                  const found = DYNAMIC_CONSOLE_THEMES.find((t) => t.label === nextTheme);
                  if (found && found.forms.length === 1) {
                    setSelectedRelatedForm(found.forms[0].key);
                  } else {
                    setSelectedRelatedForm('');
                  }
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="">-- Select Theme --</option>
                {DYNAMIC_CONSOLE_THEMES.map((theme) => (
                  <option key={theme.label} value={theme.label}>
                    {theme.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Related Form
              </label>
              <select
                value={selectedRelatedForm}
                onChange={(e) => setSelectedRelatedForm(e.target.value)}
                disabled={!activeThemeDef}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="">
                  {activeThemeDef ? '-- Select Related Form --' : '-- Select Theme first --'}
                </option>
                {(activeThemeDef?.forms || []).map((form) => (
                  <option key={form.key} value={form.key}>
                    {form.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Render Selected Dynamic Form */}
      {selectedTheme === CRA_THEME_LABEL && selectedRelatedForm === CROP_ROTATION_FORM_KEY && (
        <CropRotationPracticesForm
          activities={activities}
          beneficiaries={beneficiaries}
          landRecords={landRecords}
          onAdd={onAdd}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onExportCSV={(rows, filename) => onExportCSV(rows, filename)}
          hideEntryForm={hideEntryForm}
          hideSummaryTable={hideSummaryTable}
          onShowEntryForm={onShowEntryForm}
          externalEditRecord={externalEditRecord}
          onClearExternalEdit={onClearExternalEdit}
        />
      )}

      {selectedTheme === CRA_THEME_LABEL && selectedRelatedForm === SOIL_HEALTH_CARD_FORM_KEY && (
        <SoilHealthCardReportsForm
          activities={activities}
          beneficiaries={beneficiaries}
          landRecords={landRecords}
          onAdd={onAdd}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onExportCSV={(rows, filename) => onExportCSV(rows, filename)}
          hideEntryForm={hideEntryForm}
          hideSummaryTable={hideSummaryTable}
          onShowEntryForm={onShowEntryForm}
          externalEditRecord={externalEditRecord}
          onClearExternalEdit={onClearExternalEdit}
        />
      )}

      {selectedTheme === CRA_THEME_LABEL && selectedRelatedForm === MIXED_INTERCROPPING_FORM_KEY && (
        <MixedIntercroppingForm
          activities={activities}
          beneficiaries={beneficiaries}
          landRecords={landRecords}
          onAdd={onAdd}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onExportCSV={(rows, filename) => onExportCSV(rows, filename)}
          hideEntryForm={hideEntryForm}
          hideSummaryTable={hideSummaryTable}
          onShowEntryForm={onShowEntryForm}
          externalEditRecord={externalEditRecord}
          onClearExternalEdit={onClearExternalEdit}
        />
      )}
    </div>
  );
}
