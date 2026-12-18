/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Beneficiary,
  CostCategoryRecord,
  CostCentreRecord,
  CustomForm,
  Form1CRAActivity,
  LandRecord,
} from '../types';
import {
  CRA_THEME_LABEL,
  CROP_ROTATION_FORM_KEY,
  MIXED_INTERCROPPING_FORM_KEY,
  MIXED_INTERCROPPING_FORM_LABEL,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY,
  ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL,
  SOIL_HEALTH_CARD_FORM_KEY,
  SOIL_HEALTH_CARD_FORM_LABEL,
} from '../data/dynamicFormConsole';
import CropRotationPracticesForm from './CropRotationPracticesForm';
import SoilHealthCardReportsForm from './SoilHealthCardReportsForm';
import MixedIntercroppingForm from './MixedIntercroppingForm';
import OrganicFertilizersFormulationsForm from './OrganicFertilizersFormulationsForm';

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
  requestedThemeSelection?: { theme: string; formKey: string; token: number } | null;
  onActiveSelectionChange?: (selection: { theme: string; formKey: string } | null) => void;
  allowedFormKeys?: string[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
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
  requestedThemeSelection,
  onActiveSelectionChange,
  allowedFormKeys,
  costCategories = [],
  costCentres = [],
}: CRAActivitiesProps) {
  const defaultFormKey =
    (allowedFormKeys && allowedFormKeys.length > 0 ? allowedFormKeys[0] : undefined) ||
    CROP_ROTATION_FORM_KEY;
  const [selectedTheme, setSelectedTheme] = useState(
    () => requestedThemeSelection?.theme || CRA_THEME_LABEL
  );
  const [selectedRelatedForm, setSelectedRelatedForm] = useState(
    () => requestedThemeSelection?.formKey || defaultFormKey
  );

  useEffect(() => {
    if (!allowedFormKeys || allowedFormKeys.length === 0) return;
    if (!allowedFormKeys.includes(selectedRelatedForm)) {
      setSelectedRelatedForm(allowedFormKeys[0]);
    }
  }, [allowedFormKeys, selectedRelatedForm]);

  useEffect(() => {
    if (!requestedThemeSelection) return;
    setSelectedTheme(requestedThemeSelection.theme || CRA_THEME_LABEL);
    setSelectedRelatedForm(requestedThemeSelection.formKey || defaultFormKey);
  }, [requestedThemeSelection, defaultFormKey]);

  useEffect(() => {
    if (!onActiveSelectionChange) return;
    if (selectedTheme && selectedRelatedForm) {
      onActiveSelectionChange({ theme: selectedTheme, formKey: selectedRelatedForm });
    } else {
      onActiveSelectionChange({
        theme: CRA_THEME_LABEL,
        formKey: CROP_ROTATION_FORM_KEY,
      });
    }
  }, [selectedTheme, selectedRelatedForm, onActiveSelectionChange]);

  // Auto-open matching Related Form when editing a record from outside (e.g. All Forms table)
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
    } else if (
      fd?.relatedFormKey === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY ||
      externalEditRecord.activityName === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_LABEL
    ) {
      setSelectedTheme(CRA_THEME_LABEL);
      setSelectedRelatedForm(ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY);
    }
  }, [externalEditRecord]);

  return (
    <div className="space-y-6">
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
          costCategories={costCategories}
          costCentres={costCentres}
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
          costCategories={costCategories}
          costCentres={costCentres}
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
          costCategories={costCategories}
          costCentres={costCentres}
        />
      )}

      {selectedTheme === CRA_THEME_LABEL &&
        selectedRelatedForm === ORGANIC_FERTILIZERS_FORMULATIONS_FORM_KEY && (
          <OrganicFertilizersFormulationsForm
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
