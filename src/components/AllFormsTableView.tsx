/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CustomFormSubmission,
  type UserProfile,
} from '../types';
import { listCustomFormSubmissions } from '../db/customForms';
import { canEditRecordForProfile } from '../lib/roles';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  matchCraSubForm,
  resolveCraSubFormKey,
  type FilteredAnalyticsResult,
  type FormSelectionKey,
  type GeoProjectFilters,
} from '../utils/analytics';
import {
  normalizeLinkedCategory,
  normalizeLinkedGender,
} from '../lib/landRecordsRules';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import { formatMonthYearFY, formatYearFY } from './FormFieldControls';
import {
  getDisplayMeetingId,
  getMeetingParticipantSummary,
} from '../lib/trainingMeetingUtils';
import {
  formatAttachmentDisplayName,
  parseTempFormAttachment,
} from '../utils/tempFormAttachments';
import RecordDetailModal from './RecordDetailModal';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  Lock,
  RotateCcw,
  Search,
  Table2,
} from 'lucide-react';

interface AllFormsTableViewProps {
  selectedForm: FormSelectionKey;
  onChangeSelectedForm: (key: FormSelectionKey) => void;
  analytics: FilteredAnalyticsResult;
  filters: GeoProjectFilters;
  onResetFilters: () => void;
  onOpenFormTab: (tabId: string) => void;
  onEditRecord?: (tabId: string, record: any) => void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  profile: UserProfile;
  hideScopeResetBanner?: boolean;
}

interface TableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  numeric?: boolean;
  sumSuffix?: string;
  sumPrefix?: string;
}

const toNum = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').trim());
  return Number.isFinite(n) ? n : 0;
};

const cleanText = (v: unknown): string => {
  if (v === undefined || v === null) return '—';
  const s = String(v).trim();
  return s === '' ? '—' : s;
};

const formatDateShort = (val?: string | null): string => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 12);
  return d.toISOString().slice(0, 10);
};

export default function AllFormsTableView({
  selectedForm,
  onChangeSelectedForm,
  analytics,
  filters,
  onResetFilters,
  onOpenFormTab,
  onEditRecord,
  onExportCSV,
  profile,
  hideScopeResetBanner = false,
}: AllFormsTableViewProps) {
  const {
    activeOrganization,
    isOrganizationLocked,
    isProjectLocked,
    scopedProjects,
    projectLocations,
  } = usePortalConfig();
  const { filtered } = analytics;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [familyFilter, setFamilyFilter] = useState<string>('ALL');
  const [sortCol, setSortCol] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewingItem, setViewingItem] = useState<{
    title: string;
    subtitle?: string;
    tabId: string;
    record: any;
  } | null>(null);

  // Dynamic loading for Temporary Form submissions when a custom form is chosen in dropdown
  const [customSubs, setCustomSubs] = useState<CustomFormSubmission[]>([]);
  const [loadingCustomSubs, setLoadingCustomSubs] = useState<boolean>(false);

  const selectedCustomFormId = selectedForm.startsWith('custom:')
    ? selectedForm.slice('custom:'.length)
    : null;

  const selectedCustomForm = useMemo(
    () =>
      selectedCustomFormId
        ? filtered.customForms.find((f) => f.id === selectedCustomFormId) || null
        : null,
    [selectedCustomFormId, filtered.customForms]
  );

  useEffect(() => {
    if (!selectedCustomFormId) {
      setCustomSubs([]);
      return;
    }
    let cancelled = false;
    setLoadingCustomSubs(true);
    const onlyUid =
      profile.role === 'field_worker' &&
      !profile.organizationId &&
      (!profile.assignedProjectIds || profile.assignedProjectIds.length === 0)
        ? profile.uid
        : undefined;
    listCustomFormSubmissions(selectedCustomFormId, onlyUid)
      .then((rows) => {
        if (!cancelled) setCustomSubs(rows);
      })
      .catch(() => {
        if (!cancelled) setCustomSubs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCustomSubs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCustomFormId, profile.role, profile.uid, profile.organizationId, profile.assignedProjectIds]);

  // Reset sort column & family filter when switching forms
  useEffect(() => {
    setSortCol('');
    setSortDir('desc');
    setFamilyFilter('ALL');
  }, [selectedForm]);

  const hasActiveFilters =
    (!isOrganizationLocked && filters.organization !== 'ALL') ||
    (!isProjectLocked && filters.project !== 'ALL') ||
    filters.state !== 'ALL' ||
    filters.district !== 'ALL' ||
    filters.block !== 'ALL' ||
    filters.cluster !== 'ALL' ||
    filters.gramPanchayat !== 'ALL' ||
    filters.village !== 'ALL';

  const beneficiaryFamilyByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of filtered.beneficiaries || []) {
      const uidKey = String(b.uniqueId ?? '').trim().toLowerCase();
      if (!uidKey) continue;
      const fam = resolveBeneficiaryFamilyUniqueId(b);
      if (fam) map.set(uidKey, fam);
    }
    return map;
  }, [filtered.beneficiaries]);

  const supportsFamilyFilter =
    selectedForm === 'beneficiaries' ||
    selectedForm === 'landRecords' ||
    selectedForm === 'kharifCropSurveys' ||
    selectedForm === 'rabiCropSurveys' ||
    selectedForm === 'zaidCropSurveys';

  const { columns, rows, exportFileName, openTabId, formTitle } = useMemo((): {
    columns: TableColumn[];
    rows: Record<string, any>[];
    exportFileName: string;
    openTabId: string;
    formTitle: string;
  } => {
    switch (selectedForm) {
      case 'beneficiaries':
        return {
          formTitle: 'Master Beneficiary Catalog',
          openTabId: 'directory',
          exportFileName: 'Table_Master_Beneficiary_Catalog',
          columns: [
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'uniqueId', label: 'Member / Beneficiary Unique ID' },
            { key: 'name', label: 'Beneficiary Name' },
            { key: 'relationWithHead', label: 'Relation with Head' },
            { key: 'isHeadOfFamily', label: 'Is Head of Family' },
            { key: 'isPrimaryBeneficiary', label: 'Primary Farmer' },
            { key: 'fatherHusbandName', label: 'Father / Husband' },
            { key: 'gender', label: 'Gender' },
            { key: 'age', label: 'Age' },
            { key: 'dob', label: 'DOB' },
            { key: 'education', label: 'Education' },
            { key: 'occupation', label: 'Occupation' },
            { key: 'category', label: 'Category' },
            { key: 'village', label: 'Village' },
            { key: 'cluster', label: 'Cluster' },
            { key: 'gramPanchayat', label: 'Gram Panchayat' },
            { key: 'samagraId', label: 'Samagra ID' },
            { key: 'aadhaarNo', label: 'Aadhaar Number' },
            { key: 'mobileNo', label: 'Mobile No' },
            { key: 'pinCode', label: 'PIN Code' },
            { key: 'districtName', label: 'District' },
            { key: 'stateName', label: 'State' },
          ],
          rows: filtered.beneficiaries.map((b) => {
            const famId = resolveBeneficiaryFamilyUniqueId(b);
            const isHead = Boolean(b.isHeadOfFamily || b.headOfHH === 'Yes' || b.relationWithHead === 'Self / Head');
            return {
              _rawRecord: b,
              _tabId: 'directory',
              _title: `Beneficiary #${b.uniqueId} — ${b.name}`,
              _subtitle: `${famId ? `Family ${famId} · ` : ''}${cleanText(b.village)} · ${cleanText(b.cluster)}`,
              familyUniqueId: cleanText(famId),
              uniqueId: cleanText(b.uniqueId),
              name: cleanText(b.name),
              relationWithHead: cleanText(b.relationWithHead || (isHead ? 'Self / Head' : '')),
              isHeadOfFamily: isHead ? 'Yes' : 'No',
              isPrimaryBeneficiary: b.isPrimaryBeneficiary !== false ? 'Yes' : 'No',
              fatherHusbandName: cleanText(b.fatherHusbandName),
              gender: cleanText(b.gender),
              age: cleanText(b.age),
              dob: cleanText(b.dob),
              education: cleanText(b.education),
              occupation: cleanText(b.occupation),
              category: cleanText(b.category),
              village: cleanText(b.village),
              cluster: cleanText(b.cluster || b.clusterName),
              gramPanchayat: cleanText(b.gramPanchayat),
              samagraId: cleanText(b.samagraId),
              aadhaarNo: cleanText(b.aadhaarNo),
              mobileNo: cleanText(b.mobileNo),
              pinCode: cleanText(b.pinCode),
              districtName: cleanText(b.districtName),
              stateName: cleanText(b.stateName),
            };
          }),
        };

      case 'activities':
        return {
          formTitle: 'Climate-Resilient Agriculture (CRA)',
          openTabId: 'cra',
          exportFileName: 'Table_Climate_Resilient_Agriculture_CRA',
          columns: [
            { key: 'village', label: 'Village' },
            { key: 'cluster', label: 'Cluster' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'gender', label: 'Gender' },
            { key: 'beneficiaryType', label: 'Type' },
            { key: 'year', label: 'Year' },
            { key: 'season', label: 'Season' },
            { key: 'theme', label: 'Theme' },
            { key: 'activityName', label: 'Activity' },
            { key: 'unit1Name', label: 'Unit 1' },
            { key: 'unit1Value', label: 'Unit 1 Val', align: 'right', numeric: true },
            { key: 'unit2Value', label: 'Unit 2 Val', align: 'right', numeric: true },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'remark', label: 'Remark' },
          ],
          rows: filtered.activities.map((a) => {
            const formattedYear = formatYearFY(a.year, a.entryDate) || '—';
            return {
              _rawRecord: a,
              _tabId: 'cra',
              _title: `${a.activityName || 'Climate-Resilient Agriculture (CRA)'} — ${a.nameOfFarmer}`,
              _subtitle: `${a.village} · ${a.activityName} (${formattedYear})`,
              village: a.village,
              cluster: a.cluster,
              uniqueId: a.uniqueId,
              nameOfFarmer: a.nameOfFarmer,
              gender: a.gender,
              beneficiaryType: a.beneficiaryType,
              year: formattedYear,
              season: a.season,
              theme: a.theme,
              activityName: a.activityName,
              unit1Name: a.unit1Name,
              unit1Value: toNum(a.unit1Value),
              unit2Value: toNum(a.unit2Value),
              costCategoryName: a.costCategoryName || '—',
              costCentreName: a.costCentreName || '—',
              remark: a.remark || '—',
            };
          }),
        };

      case 'cra:crop_rotation_practices': {
        const rotationActs = filtered.activities.filter((a) =>
          matchCraSubForm(a, 'crop_rotation_practices')
        );
        return {
          formTitle: 'CRA: Crop Rotation Practices',
          openTabId: 'cra:crop_rotation_practices',
          exportFileName: 'Table_CRA_Crop_Rotation_Practices',
          columns: [
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'fatherHusbandName', label: 'Father / Husband' },
            { key: 'gender', label: 'Gender' },
            { key: 'khasraNumber', label: 'Khasra No' },
            { key: 'landType', label: 'Land Type' },
            { key: 'soilTypes', label: 'Soil Types' },
            { key: 'year', label: 'Year' },
            { key: 'season', label: 'Season' },
            { key: 'sowingDate', label: 'Sowing Date' },
            { key: 'previousCrops', label: 'Previous Crops' },
            { key: 'currentRotationCrops', label: 'Current Rotation Crops' },
            { key: 'nextPlannedCrop', label: 'Next Planned Crop' },
            { key: 'areaUnderCropRotationHa', label: 'Rotation Area (ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'irrigationSource', label: 'Irrigation Source' },
            { key: 'irrigationAvailability', label: 'Irrigation Availability' },
            { key: 'primaryObjective', label: 'Primary Objective' },
            { key: 'village', label: 'Village' },
            { key: 'blockName', label: 'Block' },
            { key: 'projectName', label: 'Project' },
            { key: 'remark', label: 'Remark' },
          ],
          rows: rotationActs.map((a) => {
            const fd = (a.formData || {}) as Record<string, any>;
            const formattedYear = formatYearFY(a.year, a.entryDate) || '—';
            return {
              _rawRecord: a,
              _tabId: 'cra:crop_rotation_practices',
              _title: `Crop Rotation Practices — ${cleanText(a.nameOfFarmer)}`,
              _subtitle: `${cleanText(a.village)} · ${cleanText(a.season)} (${formattedYear})`,
              uniqueId: cleanText(a.uniqueId),
              nameOfFarmer: cleanText(a.nameOfFarmer),
              fatherHusbandName: cleanText(a.fatherHusbandName),
              gender: cleanText(a.gender),
              khasraNumber: cleanText(fd.khasraNumber),
              landType: cleanText(fd.landType),
              soilTypes: Array.isArray(fd.soilTypes) && fd.soilTypes.length ? fd.soilTypes.join(', ') : '—',
              year: formattedYear,
              season: cleanText(a.season),
              sowingDate: cleanText(fd.sowingDate),
              previousCrops: Array.isArray(fd.previousCrops) && fd.previousCrops.length ? fd.previousCrops.join(', ') : '—',
              currentRotationCrops: Array.isArray(fd.currentRotationCrops) && fd.currentRotationCrops.length ? fd.currentRotationCrops.join(', ') : '—',
              nextPlannedCrop: cleanText(fd.nextPlannedCrop),
              areaUnderCropRotationHa: toNum(fd.areaUnderCropRotationHa) || toNum(a.unit1Value),
              irrigationSource: cleanText(fd.irrigationSource),
              irrigationAvailability: cleanText(fd.irrigationAvailability),
              primaryObjective: cleanText(fd.primaryObjective),
              village: cleanText(a.village),
              blockName: cleanText(a.blockName),
              projectName: cleanText(a.projectName),
              remark: cleanText(fd.remarks || a.remark),
            };
          }),
        };
      }

      case 'cra:soil_health_card_reports': {
        const shcActs = filtered.activities.filter((a) =>
          matchCraSubForm(a, 'soil_health_card_reports')
        );
        return {
          formTitle: 'CRA: Soil Health Card Reports',
          openTabId: 'cra:soil_health_card_reports',
          exportFileName: 'Table_CRA_Soil_Health_Card_Reports',
          columns: [
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'fatherHusbandName', label: 'Father / Husband' },
            { key: 'gender', label: 'Gender' },
            { key: 'aadhaarNo', label: 'Aadhaar No' },
            { key: 'mobileNo', label: 'Mobile No' },
            { key: 'khasraNumber', label: 'Khasra No' },
            { key: 'totalRakbaHa', label: 'Total Rakba (ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'sampleIdShcNo', label: 'Sample / SHC No' },
            { key: 'sampleCollectionDate', label: 'Sample Date' },
            { key: 'testingLabSource', label: 'Testing Lab' },
            { key: 'testingStatus', label: 'Testing Status' },
            { key: 'reportShcDate', label: 'Report Date' },
            { key: 'soilPh', label: 'Soil pH' },
            { key: 'electricalConductivity', label: 'EC' },
            { key: 'organicCarbon', label: 'OC' },
            { key: 'availableNitrogen', label: 'Nitrogen (N)' },
            { key: 'availablePhosphorus', label: 'Phosphorus (P)' },
            { key: 'availablePotassium', label: 'Potassium (K)' },
            { key: 'recommendedAmendments', label: 'Recommended Amendments' },
            { key: 'village', label: 'Village' },
            { key: 'blockName', label: 'Block' },
            { key: 'projectName', label: 'Project' },
            { key: 'remark', label: 'Remark' },
          ],
          rows: shcActs.map((a) => {
            const fd = (a.formData || {}) as Record<string, any>;
            return {
              _rawRecord: a,
              _tabId: 'cra:soil_health_card_reports',
              _title: `Soil Health Card — ${cleanText(a.nameOfFarmer)}`,
              _subtitle: `${cleanText(a.village)} · Sample ${cleanText(fd.sampleIdShcNo)} · ${cleanText(fd.testingStatus)}`,
              uniqueId: cleanText(a.uniqueId),
              nameOfFarmer: cleanText(a.nameOfFarmer),
              fatherHusbandName: cleanText(a.fatherHusbandName),
              gender: cleanText(a.gender),
              aadhaarNo: cleanText(fd.aadhaarNo),
              mobileNo: cleanText(fd.mobileNo),
              khasraNumber: cleanText(fd.khasraNumber),
              totalRakbaHa: toNum(fd.totalRakbaHa) || toNum(a.unit1Value),
              sampleIdShcNo: cleanText(fd.sampleIdShcNo),
              sampleCollectionDate: cleanText(fd.sampleCollectionDate),
              testingLabSource: cleanText(fd.testingLabSource),
              testingStatus: cleanText(fd.testingStatus),
              reportShcDate: cleanText(fd.reportShcDate),
              soilPh: cleanText(fd.soilPh),
              electricalConductivity: cleanText(fd.electricalConductivity),
              organicCarbon: cleanText(fd.organicCarbon),
              availableNitrogen: cleanText(fd.availableNitrogen),
              availablePhosphorus: cleanText(fd.availablePhosphorus),
              availablePotassium: cleanText(fd.availablePotassium),
              recommendedAmendments: Array.isArray(fd.recommendedAmendments) && fd.recommendedAmendments.length ? fd.recommendedAmendments.join(', ') : '—',
              village: cleanText(a.village),
              blockName: cleanText(a.blockName),
              projectName: cleanText(a.projectName),
              remark: cleanText(fd.remarks || a.remark),
            };
          }),
        };
      }

      case 'cra:mixed_intercropping': {
        const mixedActs = filtered.activities.filter((a) =>
          matchCraSubForm(a, 'mixed_intercropping')
        );
        return {
          formTitle: 'CRA: Mixed & Intercropping',
          openTabId: 'cra:mixed_intercropping',
          exportFileName: 'Table_CRA_Mixed_Intercropping',
          columns: [
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'fatherHusbandName', label: 'Father / Husband' },
            { key: 'gender', label: 'Gender' },
            { key: 'aadhaarNo', label: 'Aadhaar No' },
            { key: 'mobileNo', label: 'Mobile No' },
            { key: 'khasraNumber', label: 'Khasra No' },
            { key: 'totalRakbaHa', label: 'Total Rakba (ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'year', label: 'Year' },
            { key: 'season', label: 'Season' },
            { key: 'sowingDate', label: 'Sowing Date' },
            { key: 'primaryCrop', label: 'Primary Crop' },
            { key: 'companionCrops', label: 'Companion Crops' },
            { key: 'croppingPattern', label: 'Cropping Pattern' },
            { key: 'areaUnderMixedCroppingHa', label: 'Mixed/Intercrop Area (ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'irrigationSources', label: 'Irrigation Sources' },
            { key: 'adoptionSource', label: 'Adoption Source' },
            { key: 'village', label: 'Village' },
            { key: 'blockName', label: 'Block' },
            { key: 'projectName', label: 'Project' },
            { key: 'remark', label: 'Remark' },
          ],
          rows: mixedActs.map((a) => {
            const fd = (a.formData || {}) as Record<string, any>;
            const formattedYear = formatYearFY(a.year, a.entryDate) || '—';
            return {
              _rawRecord: a,
              _tabId: 'cra:mixed_intercropping',
              _title: `Mixed & Intercropping — ${cleanText(a.nameOfFarmer)}`,
              _subtitle: `${cleanText(a.village)} · ${cleanText(fd.primaryCrop)} (${formattedYear})`,
              uniqueId: cleanText(a.uniqueId),
              nameOfFarmer: cleanText(a.nameOfFarmer),
              fatherHusbandName: cleanText(a.fatherHusbandName),
              gender: cleanText(a.gender),
              aadhaarNo: cleanText(fd.aadhaarNo),
              mobileNo: cleanText(fd.mobileNo),
              khasraNumber: cleanText(fd.khasraNumber),
              totalRakbaHa: toNum(fd.totalRakbaHa),
              year: formattedYear,
              season: cleanText(a.season),
              sowingDate: cleanText(fd.sowingDate),
              primaryCrop: cleanText(fd.primaryCrop),
              companionCrops: Array.isArray(fd.companionCrops) && fd.companionCrops.length ? fd.companionCrops.join(', ') : '—',
              croppingPattern: cleanText(fd.croppingPattern),
              areaUnderMixedCroppingHa: toNum(fd.areaUnderMixedCroppingHa) || toNum(a.unit1Value),
              irrigationSources: Array.isArray(fd.irrigationSources) && fd.irrigationSources.length ? fd.irrigationSources.join(', ') : '—',
              adoptionSource: cleanText(fd.adoptionSource),
              village: cleanText(a.village),
              blockName: cleanText(a.blockName),
              projectName: cleanText(a.projectName),
              remark: cleanText(fd.remarks || a.remark),
            };
          }),
        };
      }

      case 'cra:organic_fertilizers_formulations': {
        const organicActs = filtered.activities.filter((a) =>
          matchCraSubForm(a, 'organic_fertilizers_formulations')
        );
        return {
          formTitle: 'CRA: Use of Organic Fertilizers & Organic Formulations',
          openTabId: 'cra:organic_fertilizers_formulations',
          exportFileName: 'Table_CRA_Organic_Fertilizers_Formulations',
          columns: [
            { key: 'familyUniqueId', label: 'Family ID' },
            { key: 'memberUniqueId', label: 'Member ID' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'fatherHusbandName', label: 'Father / Husband' },
            { key: 'gender', label: 'Gender' },
            { key: 'aadhaarNo', label: 'Aadhaar No' },
            { key: 'mobileNo', label: 'Mobile No' },
            { key: 'khasraNumber', label: 'Khasra No' },
            { key: 'totalRakbaHa', label: 'Total Rakba (ha)', align: 'right', numeric: true },
            { key: 'year', label: 'Year' },
            { key: 'reportingPeriod', label: 'Reporting Period' },
            { key: 'reportingPeriodDetail', label: 'Month / Quarter / Season' },
            { key: 'cropSeasonFilter', label: 'Crop Season' },
            { key: 'cropsSelected', label: 'Selected Crops' },
            { key: 'organicFertilizers', label: 'Organic Fertilizers (Tab 1)' },
            { key: 'fertilizerCropUsages', label: 'Fertilizer Qty (Crop & Name)' },
            { key: 'fertilizerTotalQuintal', label: 'Fert. Qty (Qtl)', align: 'right', numeric: true },
            { key: 'fertilizerTotalLiter', label: 'Fert. Qty (L)', align: 'right', numeric: true },
            { key: 'fertilizerTotalCoveredAreaHa', label: 'Fert. Area (ha)', align: 'right', numeric: true },
            { key: 'organicFormulations', label: 'Organic Formulations (Tab 2)' },
            { key: 'formulationCropUsages', label: 'Formulation Qty (Crop & Name)' },
            { key: 'formulationTotalQuintal', label: 'Form. Qty (Qtl)', align: 'right', numeric: true },
            { key: 'formulationTotalLiter', label: 'Form. Qty (L)', align: 'right', numeric: true },
            { key: 'formulationTotalCoveredAreaHa', label: 'Form. Area (ha)', align: 'right', numeric: true },
            { key: 'village', label: 'Village' },
            { key: 'blockName', label: 'Block' },
            { key: 'projectName', label: 'Project' },
            { key: 'remark', label: 'Remark' },
          ],
          rows: organicActs.map((a) => {
            const fd = (a.formData || {}) as Record<string, any>;
            const formattedYear = formatYearFY(a.year, a.entryDate) || '—';
            const formatUsageList = (raw: unknown): string => {
              if (!Array.isArray(raw) || raw.length === 0) return '—';
              return raw
                .map((u: any) => {
                  const inputPart = u?.inputName ? ` — ${u.inputName}` : '';
                  return `${cleanText(u?.cropName)}${inputPart}: ${toNum(u?.quantityUsed)} ${u?.unit || 'Quintal'} (${toNum(u?.coveredAreaHa)} ha)`;
                })
                .join('; ');
            };
            return {
              _rawRecord: a,
              _tabId: 'cra:organic_fertilizers_formulations',
              _title: `Use of Organic Fertilizers & Formulations — ${cleanText(a.nameOfFarmer)}`,
              _subtitle: `${cleanText(a.village)} · ${cleanText(fd.reportingPeriod)} (${cleanText(
                fd.reportingPeriodDetail
              )})`,
              familyUniqueId: cleanText(fd.familyUniqueId),
              memberUniqueId: cleanText(fd.memberUniqueId || a.uniqueId),
              nameOfFarmer: cleanText(a.nameOfFarmer),
              fatherHusbandName: cleanText(a.fatherHusbandName),
              gender: cleanText(a.gender),
              aadhaarNo: cleanText(fd.aadhaarNo),
              mobileNo: cleanText(fd.mobileNo),
              khasraNumber: cleanText(fd.khasraNumber),
              totalRakbaHa: toNum(fd.totalRakbaHa),
              year: formattedYear,
              reportingPeriod: cleanText(fd.reportingPeriod),
              reportingPeriodDetail: cleanText(fd.reportingPeriodDetail),
              cropSeasonFilter: cleanText(fd.cropSeasonFilter || 'All Seasons'),
              cropsSelected: Array.isArray(fd.cropsSelected)
                ? fd.cropsSelected.join(', ')
                : '—',
              organicFertilizers: Array.isArray(fd.organicFertilizers) && fd.organicFertilizers.length > 0
                ? fd.organicFertilizers.join(', ')
                : '—',
              fertilizerCropUsages: formatUsageList(fd.fertilizerCropUsages),
              fertilizerTotalQuintal: toNum(fd.fertilizerTotalQuintal),
              fertilizerTotalLiter: toNum(fd.fertilizerTotalLiter),
              fertilizerTotalCoveredAreaHa: toNum(fd.fertilizerTotalCoveredAreaHa),
              organicFormulations:
                Array.isArray(fd.organicFormulations) && fd.organicFormulations.length > 0
                  ? fd.organicFormulations.join(', ')
                  : '—',
              formulationCropUsages: formatUsageList(fd.formulationCropUsages),
              formulationTotalQuintal: toNum(fd.formulationTotalQuintal),
              formulationTotalLiter: toNum(fd.formulationTotalLiter),
              formulationTotalCoveredAreaHa: toNum(fd.formulationTotalCoveredAreaHa),
              village: cleanText(a.village),
              blockName: cleanText(a.blockName),
              projectName: cleanText(a.projectName),
              remark: cleanText(fd.remarks || a.remark),
            };
          }),
        };
      }

      case 'financeGrants':
        return {
          formTitle: 'Finance: Grants & Fund Receipts',
          openTabId: 'financeGrants',
          exportFileName: 'Table_Finance_Grants_Receipts',
          columns: [
            { key: 'grantCode', label: 'Grant Code' },
            { key: 'financialYear', label: 'FY' },
            { key: 'receiptDate', label: 'Receipt Date' },
            { key: 'donorName', label: 'Donor Name' },
            { key: 'grantTitle', label: 'Grant Title' },
            { key: 'trancheNo', label: 'Tranche' },
            { key: 'sanctionedAmount', label: 'Sanctioned', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'receivedAmount', label: 'Received', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'paymentMode', label: 'Mode' },
            { key: 'referenceNo', label: 'Ref No' },
            { key: 'bankAccount', label: 'Bank Account' },
            { key: 'status', label: 'Status' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'projectName', label: 'Project' },
          ],
          rows: (filtered.financeGrants || []).map((g) => ({
            _rawRecord: g,
            _tabId: 'financeGrants',
            _title: `Grant ${cleanText(g.grantCode)} — ${cleanText(g.grantTitle)}`,
            _subtitle: `${cleanText(g.donorName)} · ${cleanText(g.status)}`,
            grantCode: cleanText(g.grantCode),
            financialYear: cleanText(g.financialYear),
            receiptDate: formatDateShort(g.receiptDate),
            donorName: cleanText(g.donorName),
            grantTitle: cleanText(g.grantTitle),
            trancheNo: cleanText(g.trancheNo),
            sanctionedAmount: toNum(g.sanctionedAmount),
            receivedAmount: toNum(g.receivedAmount),
            paymentMode: cleanText(g.paymentMode),
            referenceNo: cleanText(g.referenceNo),
            bankAccount: cleanText(g.bankAccount),
            status: cleanText(g.status),
            costCategoryName: cleanText(g.costCategoryName),
            costCentreName: cleanText(g.costCentreName),
            projectName: cleanText(g.projectName),
          })),
        };

      case 'financeMasters':
        return {
          formTitle: 'Finance: Budget Head, Sub-Head & Activity Master',
          openTabId: 'financeMasters',
          exportFileName: 'Table_Finance_Head_Activity_Master',
          columns: [
            { key: 'code', label: 'Code' },
            { key: 'itemType', label: 'Item Type' },
            { key: 'name', label: 'Name' },
            { key: 'categoryType', label: 'Category Type' },
            { key: 'parentHeadName', label: 'Parent Head' },
            { key: 'parentSubHeadName', label: 'Parent Sub-Head' },
            { key: 'unitOfMeasure', label: 'Unit' },
            { key: 'status', label: 'Status' },
            { key: 'projectName', label: 'Project' },
            { key: 'remarks', label: 'Remarks' },
          ],
          rows: (filtered.financeMasters || []).map((m) => ({
            _rawRecord: m,
            _tabId: 'financeMasters',
            _title: `${cleanText(m.code)} — ${cleanText(m.name)}`,
            _subtitle: `${cleanText(m.itemType)} · ${cleanText(m.status)}`,
            code: cleanText(m.code),
            itemType: cleanText(m.itemType),
            name: cleanText(m.name),
            categoryType: cleanText(m.categoryType),
            parentHeadName: cleanText(m.parentHeadName),
            parentSubHeadName: cleanText(m.parentSubHeadName),
            unitOfMeasure: cleanText(m.unitOfMeasure),
            status: cleanText(m.status),
            projectName: cleanText(m.projectName),
            remarks: cleanText(m.remarks),
          })),
        };

      case 'financeBudgets':
        return {
          formTitle: 'Finance: Budget Master',
          openTabId: 'financeBudgets',
          exportFileName: 'Table_Finance_Budget_Master',
          columns: [
            { key: 'budgetCode', label: 'Budget Code' },
            { key: 'financialYear', label: 'FY' },
            { key: 'budgetHead', label: 'Budget Head' },
            { key: 'subHead', label: 'Sub-Head' },
            { key: 'linkedGrantTitle', label: 'Linked Grant' },
            { key: 'allocatedAmount', label: 'Allocated', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'revisedAmount', label: 'Revised', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'q1Allocation', label: 'Q1', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'q2Allocation', label: 'Q2', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'q3Allocation', label: 'Q3', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'q4Allocation', label: 'Q4', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'status', label: 'Status' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'projectName', label: 'Project' },
          ],
          rows: (filtered.financeBudgets || []).map((b) => ({
            _rawRecord: b,
            _tabId: 'financeBudgets',
            _title: `Budget ${cleanText(b.budgetCode)} — ${cleanText(b.budgetHead)}`,
            _subtitle: `${cleanText(b.subHead)} · ${cleanText(b.status)}`,
            budgetCode: cleanText(b.budgetCode),
            financialYear: cleanText(b.financialYear),
            budgetHead: cleanText(b.budgetHead),
            subHead: cleanText(b.subHead),
            linkedGrantTitle: cleanText(b.linkedGrantTitle),
            allocatedAmount: toNum(b.allocatedAmount),
            revisedAmount: toNum(b.revisedAmount),
            q1Allocation: toNum(b.q1Allocation),
            q2Allocation: toNum(b.q2Allocation),
            q3Allocation: toNum(b.q3Allocation),
            q4Allocation: toNum(b.q4Allocation),
            status: cleanText(b.status),
            costCategoryName: cleanText(b.costCategoryName),
            costCentreName: cleanText(b.costCentreName),
            projectName: cleanText(b.projectName),
          })),
        };

      case 'financeExpenses':
        return {
          formTitle: 'Finance: Expense Entry',
          openTabId: 'financeExpenses',
          exportFileName: 'Table_Finance_Expense_Entry',
          columns: [
            { key: 'voucherNo', label: 'Voucher No' },
            { key: 'expenseDate', label: 'Expense Date' },
            { key: 'financialYear', label: 'FY' },
            { key: 'budgetHead', label: 'Budget Head' },
            { key: 'subHead', label: 'Sub-Head' },
            { key: 'vendorPayeeName', label: 'Payee / Vendor' },
            { key: 'payeeType', label: 'Payee Type' },
            { key: 'billInvoiceNo', label: 'Bill / Invoice' },
            { key: 'grossAmount', label: 'Gross', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'tdsDeduction', label: 'TDS', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'netAmount', label: 'Net Paid', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'paymentMode', label: 'Mode' },
            { key: 'approvalStatus', label: 'Status' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'village', label: 'Village' },
          ],
          rows: (filtered.financeExpenses || []).map((e) => ({
            _rawRecord: e,
            _tabId: 'financeExpenses',
            _title: `Voucher ${cleanText(e.voucherNo)} — ${cleanText(e.vendorPayeeName)}`,
            _subtitle: `${cleanText(e.budgetHead)} · ${cleanText(e.approvalStatus)}`,
            voucherNo: cleanText(e.voucherNo),
            expenseDate: formatDateShort(e.expenseDate),
            financialYear: cleanText(e.financialYear),
            budgetHead: cleanText(e.budgetHead),
            subHead: cleanText(e.subHead),
            vendorPayeeName: cleanText(e.vendorPayeeName),
            payeeType: cleanText(e.payeeType),
            billInvoiceNo: cleanText(e.billInvoiceNo),
            grossAmount: toNum(e.grossAmount),
            tdsDeduction: toNum(e.tdsDeduction),
            netAmount: toNum(e.netAmount),
            paymentMode: cleanText(e.paymentMode),
            approvalStatus: cleanText(e.approvalStatus),
            costCategoryName: cleanText(e.costCategoryName),
            costCentreName: cleanText(e.costCentreName),
            village: cleanText(e.village),
          })),
        };

      case 'financeBeneficiaryAccounts':
        return {
          formTitle: 'Finance: Beneficiary Accounts',
          openTabId: 'financeBeneficiaryAccounts',
          exportFileName: 'Table_Finance_Beneficiary_Accounts',
          columns: [
            { key: 'beneficiaryUniqueId', label: 'Beneficiary Unique ID' },
            { key: 'beneficiaryName', label: 'Beneficiary Name' },
            { key: 'fatherHusbandName', label: 'Father / Husband' },
            { key: 'aadhaarNo', label: 'Aadhaar No' },
            { key: 'mobileNo', label: 'Mobile No' },
            { key: 'panNumber', label: 'PAN Number' },
            { key: 'panVerificationStatus', label: 'PAN Status' },
            { key: 'bankName', label: 'Bank Name' },
            { key: 'branchName', label: 'Branch' },
            { key: 'accountNumber', label: 'Account No' },
            { key: 'ifscCode', label: 'IFSC Code' },
            { key: 'village', label: 'Village' },
            { key: 'projectName', label: 'Project' },
          ],
          rows: (filtered.financeBeneficiaryAccounts || []).map((a) => ({
            _rawRecord: a,
            _tabId: 'financeBeneficiaryAccounts',
            _title: `Beneficiary A/C — ${cleanText(a.beneficiaryName)}`,
            _subtitle: `${cleanText(a.bankName)} · ${cleanText(a.village)}`,
            beneficiaryUniqueId: cleanText(a.beneficiaryUniqueId),
            beneficiaryName: cleanText(a.beneficiaryName),
            fatherHusbandName: cleanText(a.fatherHusbandName),
            aadhaarNo: cleanText(a.aadhaarNo),
            mobileNo: cleanText(a.mobileNo),
            panNumber: cleanText(a.panNumber),
            panVerificationStatus: Array.isArray(a.panVerificationStatus) && a.panVerificationStatus.length ? a.panVerificationStatus.join(', ') : '—',
            bankName: cleanText(a.bankName),
            branchName: cleanText(a.branchName),
            accountNumber: cleanText(a.accountNumber),
            ifscCode: cleanText(a.ifscCode),
            village: cleanText(a.village),
            projectName: cleanText(a.projectName),
          })),
        };

      case 'financeVendorAccounts':
        return {
          formTitle: 'Finance: Vendor Accounts',
          openTabId: 'financeVendorAccounts',
          exportFileName: 'Table_Finance_Vendor_Accounts',
          columns: [
            { key: 'uniqueId', label: 'Vendor ID' },
            { key: 'legalName', label: 'Legal Name' },
            { key: 'tradeName', label: 'Trade Name' },
            { key: 'vendorType', label: 'Vendor Type' },
            { key: 'contactPersonName', label: 'Contact Person' },
            { key: 'mobileNo', label: 'Mobile No' },
            { key: 'emailId', label: 'Email' },
            { key: 'gstinUin', label: 'GSTIN' },
            { key: 'panNumber', label: 'PAN Number' },
            { key: 'tdsApplicable', label: 'TDS Applicable' },
            { key: 'bankName', label: 'Bank Name' },
            { key: 'bankAccountNumber', label: 'Account No' },
            { key: 'ifscCode', label: 'IFSC' },
            { key: 'city', label: 'City' },
            { key: 'vendorDistrict', label: 'District' },
            { key: 'status', label: 'Status' },
          ],
          rows: (filtered.financeVendorAccounts || []).map((v) => ({
            _rawRecord: v,
            _tabId: 'financeVendorAccounts',
            _title: `Vendor — ${cleanText(v.legalName || v.tradeName)}`,
            _subtitle: `${cleanText(v.vendorType)} · ${cleanText(v.status)}`,
            uniqueId: cleanText(v.uniqueId),
            legalName: cleanText(v.legalName),
            tradeName: cleanText(v.tradeName),
            vendorType: cleanText(v.vendorType),
            contactPersonName: cleanText(v.contactPersonName),
            mobileNo: cleanText(v.mobileNo),
            emailId: cleanText(v.emailId),
            gstinUin: cleanText(v.gstinUin),
            panNumber: cleanText(v.panNumber),
            tdsApplicable: cleanText(v.tdsApplicable),
            bankName: cleanText(v.bankName),
            bankAccountNumber: cleanText(v.bankAccountNumber),
            ifscCode: cleanText(v.ifscCode),
            city: cleanText(v.city),
            vendorDistrict: cleanText(v.vendorDistrict),
            status: cleanText(v.status),
          })),
        };

      case 'costCategories':
        return {
          formTitle: 'Finance: Cost Categories',
          openTabId: 'financeCostCentres',
          exportFileName: 'Table_Finance_Cost_Categories',
          columns: [
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Category Name' },
            { key: 'allocationScope', label: 'Allocation Scope' },
            { key: 'allowRevenueItems', label: 'Revenue Items' },
            { key: 'allowNonRevenueItems', label: 'Non-Revenue Items' },
            { key: 'status', label: 'Status' },
            { key: 'description', label: 'Description' },
            { key: 'organizationName', label: 'Organization' },
          ],
          rows: (filtered.costCategories || []).map((c) => ({
            _rawRecord: c,
            _tabId: 'financeCostCentres',
            _title: `Cost Category — ${cleanText(c.name)}`,
            _subtitle: `${cleanText(c.code)} · ${cleanText(c.status)}`,
            code: cleanText(c.code),
            name: cleanText(c.name),
            allocationScope: cleanText(c.allocationScope),
            allowRevenueItems: c.allowRevenueItems ? 'Yes' : 'No',
            allowNonRevenueItems: c.allowNonRevenueItems ? 'Yes' : 'No',
            status: cleanText(c.status),
            description: cleanText(c.description),
            organizationName: cleanText(c.organizationName),
          })),
        };

      case 'costCentres':
        return {
          formTitle: 'Finance: Cost Centres',
          openTabId: 'financeCostCentres',
          exportFileName: 'Table_Finance_Cost_Centres',
          columns: [
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Cost Centre Name' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'centreType', label: 'Centre Type' },
            { key: 'linkedProjectName', label: 'Linked Project' },
            { key: 'status', label: 'Status' },
            { key: 'description', label: 'Description' },
            { key: 'organizationName', label: 'Organization' },
          ],
          rows: (filtered.costCentres || []).map((c) => ({
            _rawRecord: c,
            _tabId: 'financeCostCentres',
            _title: `Cost Centre — ${cleanText(c.name)}`,
            _subtitle: `${cleanText(c.costCategoryName)} · ${cleanText(c.status)}`,
            code: cleanText(c.code),
            name: cleanText(c.name),
            costCategoryName: cleanText(c.costCategoryName),
            centreType: cleanText(c.centreType),
            linkedProjectName: cleanText(c.linkedProjectName),
            status: cleanText(c.status),
            description: cleanText(c.description),
            organizationName: cleanText(c.organizationName),
          })),
        };

      case 'financeWorkOrders':
        return {
          formTitle: 'Finance: Work Order Book',
          openTabId: 'financeWorkOrders',
          exportFileName: 'Table_Finance_Work_Order_Book',
          columns: [
            { key: 'workOrderNo', label: 'WO No' },
            { key: 'workOrderDate', label: 'WO Date' },
            { key: 'financialYear', label: 'FY' },
            { key: 'workTitle', label: 'Work Title' },
            { key: 'vendorName', label: 'Vendor' },
            { key: 'orderStatus', label: 'Status' },
            { key: 'subTotalBaseAmount', label: 'Base Amt', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'totalGstAmount', label: 'GST', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'grossWorkOrderValue', label: 'Gross Value', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'billedPaidAmount', label: 'Billed / Paid', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'remainingBalance', label: 'Remaining', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'village', label: 'Village' },
          ],
          rows: (filtered.financeWorkOrders || []).map((w) => ({
            _rawRecord: w,
            _tabId: 'financeWorkOrders',
            _title: `WO ${cleanText(w.workOrderNo)} — ${cleanText(w.workTitle)}`,
            _subtitle: `${cleanText(w.vendorName)} · ${cleanText(w.orderStatus)}`,
            workOrderNo: cleanText(w.workOrderNo),
            workOrderDate: formatDateShort(w.workOrderDate),
            financialYear: cleanText(w.financialYear),
            workTitle: cleanText(w.workTitle),
            vendorName: cleanText(w.vendorName),
            orderStatus: cleanText(w.orderStatus),
            subTotalBaseAmount: toNum(w.subTotalBaseAmount),
            totalGstAmount: toNum(w.totalGstAmount),
            grossWorkOrderValue: toNum(w.grossWorkOrderValue),
            billedPaidAmount: toNum(w.billedPaidAmount),
            remainingBalance: toNum(w.remainingBalance),
            costCategoryName: cleanText(w.costCategoryName),
            costCentreName: cleanText(w.costCentreName),
            village: cleanText(w.village),
          })),
        };

      case 'financePurchaseOrders':
        return {
          formTitle: 'Finance: Purchase Order Book',
          openTabId: 'financePurchaseOrders',
          exportFileName: 'Table_Finance_Purchase_Order_Book',
          columns: [
            { key: 'poNumber', label: 'PO No' },
            { key: 'poDate', label: 'PO Date' },
            { key: 'financialYear', label: 'FY' },
            { key: 'vendorName', label: 'Vendor' },
            { key: 'deliveryGodownName', label: 'Delivery Godown' },
            { key: 'poStatus', label: 'Status' },
            { key: 'totalTaxableAmount', label: 'Taxable Amt', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'totalGstAmount', label: 'GST', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'grandTotalPoValue', label: 'Grand Total', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'invoicedPaidAmount', label: 'Paid', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'pendingPayableBalance', label: 'Pending', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'village', label: 'Village' },
          ],
          rows: (filtered.financePurchaseOrders || []).map((p) => ({
            _rawRecord: p,
            _tabId: 'financePurchaseOrders',
            _title: `PO ${cleanText(p.poNumber)} — ${cleanText(p.vendorName)}`,
            _subtitle: `${cleanText(p.deliveryGodownName)} · ${cleanText(p.poStatus)}`,
            poNumber: cleanText(p.poNumber),
            poDate: formatDateShort(p.poDate),
            financialYear: cleanText(p.financialYear),
            vendorName: cleanText(p.vendorName),
            deliveryGodownName: cleanText(p.deliveryGodownName),
            poStatus: cleanText(p.poStatus),
            totalTaxableAmount: toNum(p.totalTaxableAmount),
            totalGstAmount: toNum(p.totalGstAmount),
            grandTotalPoValue: toNum(p.grandTotalPoValue),
            invoicedPaidAmount: toNum(p.invoicedPaidAmount),
            pendingPayableBalance: toNum(p.pendingPayableBalance),
            costCategoryName: cleanText(p.costCategoryName),
            costCentreName: cleanText(p.costCentreName),
            village: cleanText(p.village),
          })),
        };

      case 'inventoryGodowns':
        return {
          formTitle: 'Inventory: Godown & Store Master',
          openTabId: 'inventoryGodowns',
          exportFileName: 'Table_Inventory_Godown_Store_Master',
          columns: [
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Godown / Store Name' },
            { key: 'godownType', label: 'Type' },
            { key: 'storeInchargeName', label: 'Incharge Name' },
            { key: 'storeInchargePhone', label: 'Incharge Phone' },
            { key: 'locationAddress', label: 'Address' },
            { key: 'capacityNote', label: 'Capacity' },
            { key: 'status', label: 'Status' },
            { key: 'village', label: 'Village' },
            { key: 'projectName', label: 'Project' },
          ],
          rows: (filtered.inventoryGodowns || []).map((g) => ({
            _rawRecord: g,
            _tabId: 'inventoryGodowns',
            _title: `Godown — ${cleanText(g.name)}`,
            _subtitle: `${cleanText(g.godownType)} · ${cleanText(g.status)}`,
            code: cleanText(g.code),
            name: cleanText(g.name),
            godownType: cleanText(g.godownType),
            storeInchargeName: cleanText(g.storeInchargeName),
            storeInchargePhone: cleanText(g.storeInchargePhone),
            locationAddress: cleanText(g.locationAddress),
            capacityNote: cleanText(g.capacityNote),
            status: cleanText(g.status),
            village: cleanText(g.village),
            projectName: cleanText(g.projectName),
          })),
        };

      case 'inventoryItems':
        return {
          formTitle: 'Inventory: Item & Asset Catalog',
          openTabId: 'inventoryCatalog',
          exportFileName: 'Table_Inventory_Item_Asset_Catalog',
          columns: [
            { key: 'itemCode', label: 'Item Code' },
            { key: 'itemName', label: 'Item / Asset Name' },
            { key: 'itemCategory', label: 'Category' },
            { key: 'subCategory', label: 'Sub-Category' },
            { key: 'unit', label: 'Unit' },
            { key: 'assetTagSerialNo', label: 'Tag / Serial No' },
            { key: 'purchaseValue', label: 'Purchase Value', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'purchaseDate', label: 'Purchase Date' },
            { key: 'assetCondition', label: 'Condition' },
            { key: 'assignedCustodian', label: 'Custodian' },
            { key: 'currentGodownName', label: 'Current Godown' },
            { key: 'status', label: 'Status' },
          ],
          rows: (filtered.inventoryItems || []).map((it) => ({
            _rawRecord: it,
            _tabId: 'inventoryCatalog',
            _title: `${cleanText(it.itemCode)} — ${cleanText(it.itemName)}`,
            _subtitle: `${cleanText(it.itemCategory)} · ${cleanText(it.currentGodownName)}`,
            itemCode: cleanText(it.itemCode),
            itemName: cleanText(it.itemName),
            itemCategory: cleanText(it.itemCategory),
            subCategory: cleanText(it.subCategory),
            unit: cleanText(it.unit),
            assetTagSerialNo: cleanText(it.assetTagSerialNo),
            purchaseValue: toNum(it.purchaseValue),
            purchaseDate: formatDateShort(it.purchaseDate),
            assetCondition: cleanText(it.assetCondition),
            assignedCustodian: cleanText(it.assignedCustodian),
            currentGodownName: cleanText(it.currentGodownName),
            status: cleanText(it.status),
          })),
        };

      case 'inventoryStockEntries':
        return {
          formTitle: 'Inventory: Opening & Stock Inward',
          openTabId: 'inventoryCatalog',
          exportFileName: 'Table_Inventory_Stock_Inward',
          columns: [
            { key: 'entryDate', label: 'Entry Date' },
            { key: 'entryType', label: 'Entry Type' },
            { key: 'voucherInvoiceNo', label: 'Voucher / Invoice' },
            { key: 'godownName', label: 'Godown' },
            { key: 'itemCode', label: 'Item Code' },
            { key: 'itemName', label: 'Item Name' },
            { key: 'itemCategory', label: 'Category' },
            { key: 'unit', label: 'Unit' },
            { key: 'quantity', label: 'Qty', align: 'right', numeric: true },
            { key: 'unitRate', label: 'Unit Rate', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'totalValue', label: 'Total Value', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'vendorName', label: 'Vendor' },
            { key: 'sourceOrderNo', label: 'Source PO/WO' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
          ],
          rows: (filtered.inventoryStockEntries || []).map((s) => ({
            _rawRecord: s,
            _tabId: 'inventoryCatalog',
            _title: `Stock Inward — ${cleanText(s.itemName)}`,
            _subtitle: `${cleanText(s.entryType)} · ${cleanText(s.godownName)}`,
            entryDate: formatDateShort(s.entryDate),
            entryType: cleanText(s.entryType),
            voucherInvoiceNo: cleanText(s.voucherInvoiceNo),
            godownName: cleanText(s.godownName),
            itemCode: cleanText(s.itemCode),
            itemName: cleanText(s.itemName),
            itemCategory: cleanText(s.itemCategory),
            unit: cleanText(s.unit),
            quantity: toNum(s.quantity),
            unitRate: toNum(s.unitRate),
            totalValue: toNum(s.totalValue),
            vendorName: cleanText(s.vendorName),
            sourceOrderNo: cleanText(s.sourceOrderNo),
            costCategoryName: cleanText(s.costCategoryName),
            costCentreName: cleanText(s.costCentreName),
          })),
        };

      case 'inventoryTransfers':
        return {
          formTitle: 'Inventory: Stock & Asset Transfers',
          openTabId: 'inventoryTransfers',
          exportFileName: 'Table_Inventory_Stock_Transfers',
          columns: [
            { key: 'transferDate', label: 'Transfer Date' },
            { key: 'challanRefNo', label: 'Challan / Ref No' },
            { key: 'transferType', label: 'Transfer Type' },
            { key: 'fromGodownName', label: 'From Godown' },
            { key: 'toGodownName', label: 'To Godown' },
            { key: 'toVillage', label: 'To Village' },
            { key: 'itemCode', label: 'Item Code' },
            { key: 'itemName', label: 'Item Name' },
            { key: 'unit', label: 'Unit' },
            { key: 'quantity', label: 'Qty', align: 'right', numeric: true },
            { key: 'newCustodian', label: 'New Custodian' },
            { key: 'assetCondition', label: 'Condition' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
          ],
          rows: (filtered.inventoryTransfers || []).map((t) => ({
            _rawRecord: t,
            _tabId: 'inventoryTransfers',
            _title: `Transfer ${cleanText(t.challanRefNo)} — ${cleanText(t.itemName)}`,
            _subtitle: `${cleanText(t.fromGodownName)} → ${cleanText(t.toGodownName)}`,
            transferDate: formatDateShort(t.transferDate),
            challanRefNo: cleanText(t.challanRefNo),
            transferType: cleanText(t.transferType),
            fromGodownName: cleanText(t.fromGodownName),
            toGodownName: cleanText(t.toGodownName),
            toVillage: cleanText(t.toVillage),
            itemCode: cleanText(t.itemCode),
            itemName: cleanText(t.itemName),
            unit: cleanText(t.unit),
            quantity: toNum(t.quantity),
            newCustodian: cleanText(t.newCustodian),
            assetCondition: cleanText(t.assetCondition),
            costCategoryName: cleanText(t.costCategoryName),
            costCentreName: cleanText(t.costCentreName),
          })),
        };

      case 'inventoryAllocations':
        return {
          formTitle: 'Inventory: Village & Beneficiary Allocations',
          openTabId: 'inventoryAllocations',
          exportFileName: 'Table_Inventory_Allocations',
          columns: [
            { key: 'handoverDate', label: 'Handover Date' },
            { key: 'allocationRefNo', label: 'Allocation Ref' },
            { key: 'godownName', label: 'From Godown' },
            { key: 'itemCode', label: 'Item Code' },
            { key: 'itemName', label: 'Item Name' },
            { key: 'unit', label: 'Unit' },
            { key: 'quantity', label: 'Qty', align: 'right', numeric: true },
            { key: 'recipientType', label: 'Recipient Type' },
            { key: 'recipientName', label: 'Recipient Name' },
            { key: 'beneficiaryUniqueId', label: 'Beneficiary ID' },
            { key: 'vdcShgName', label: 'VDC / SHG' },
            { key: 'village', label: 'Village' },
            { key: 'handoverBy', label: 'Handed Over By' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
          ],
          rows: (filtered.inventoryAllocations || []).map((a) => ({
            _rawRecord: a,
            _tabId: 'inventoryAllocations',
            _title: `Allocation ${cleanText(a.allocationRefNo)} — ${cleanText(a.itemName)}`,
            _subtitle: `${cleanText(a.recipientName)} (${cleanText(a.recipientType)})`,
            handoverDate: formatDateShort(a.handoverDate),
            allocationRefNo: cleanText(a.allocationRefNo),
            godownName: cleanText(a.godownName),
            itemCode: cleanText(a.itemCode),
            itemName: cleanText(a.itemName),
            unit: cleanText(a.unit),
            quantity: toNum(a.quantity),
            recipientType: cleanText(a.recipientType),
            recipientName: cleanText(a.recipientName),
            beneficiaryUniqueId: cleanText(a.beneficiaryUniqueId),
            vdcShgName: cleanText(a.vdcShgName),
            village: cleanText(a.village),
            handoverBy: cleanText(a.handoverBy),
            costCategoryName: cleanText(a.costCategoryName),
            costCentreName: cleanText(a.costCentreName),
          })),
        };

      case 'trainings':
        return {
          formTitle: 'Form 2: Trainings & Meetings',
          openTabId: 'trainings',
          exportFileName: 'Table_Form2_Trainings_Meetings',
          columns: [
            { key: 'meetingId', label: 'Meeting ID' },
            { key: 'dateOfTrainingMeeting', label: 'Date' },
            { key: 'year', label: 'Year' },
            { key: 'village', label: 'Village' },
            { key: 'gramPanchayat', label: 'GP' },
            { key: 'participantCount', label: 'Beneficiaries', align: 'right', numeric: true },
            { key: 'nameOfParticipant', label: 'Participants' },
            { key: 'beneficiaryType', label: 'Type' },
            { key: 'theme', label: 'Theme' },
            { key: 'activityName', label: 'Training / Meeting' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'agenda', label: 'Agenda' },
          ],
          rows: filtered.trainings.map((t) => {
            const mId = getDisplayMeetingId(t);
            const summary = getMeetingParticipantSummary(t);
            return {
              _rawRecord: t,
              _tabId: 'trainings',
              _title: `Form 2: Meeting #${mId} — ${t.activityName}`,
              _subtitle: `${t.village} · ${t.dateOfTrainingMeeting || ''} · ${summary.count} beneficiary attendance`,
              meetingId: `#${mId}`,
              dateOfTrainingMeeting: t.dateOfTrainingMeeting || '—',
              year: formatYearFY(t.year, t.dateOfTrainingMeeting) || '—',
              village: t.village,
              gramPanchayat: t.gramPanchayat,
              participantCount: summary.count,
              nameOfParticipant: summary.namesPreview,
              beneficiaryType: t.beneficiaryType,
              theme: t.theme,
              activityName: t.activityName,
              costCategoryName: t.costCategoryName || '—',
              costCentreName: t.costCentreName || '—',
              agenda: t.agenda,
            };
          }),
        };

      case 'nutritionLogs':
        return {
          formTitle: 'Form 3: Health & Nutrition',
          openTabId: 'nutrition',
          exportFileName: 'Table_Form3_Health_Nutrition',
          columns: [
            { key: 'village', label: 'Village' },
            { key: 'cluster', label: 'Cluster' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'gender', label: 'Gender' },
            { key: 'beneficiaryType', label: 'Type' },
            { key: 'year', label: 'Year' },
            { key: 'season', label: 'Season' },
            { key: 'theme', label: 'Theme' },
            { key: 'activityName', label: 'Activity' },
            { key: 'areaHa', label: 'Area (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'remark', label: 'Remark' },
          ],
          rows: filtered.nutritionLogs.map((n) => {
            const formattedYear = formatYearFY(n.year, n.entryDate) || '—';
            return {
              _rawRecord: n,
              _tabId: 'nutrition',
              _title: `Form 3: Health & Nutrition — ${n.nameOfFarmer}`,
              _subtitle: `${n.village} · ${n.activityName} (${formattedYear})`,
              village: n.village,
              cluster: n.cluster,
              uniqueId: n.uniqueId,
              nameOfFarmer: n.nameOfFarmer,
              gender: n.gender,
              beneficiaryType: n.beneficiaryType,
              year: formattedYear,
              season: n.season,
              theme: n.theme,
              activityName: n.activityName,
              areaHa: toNum(n.areaHa),
              costCategoryName: n.costCategoryName || '—',
              costCentreName: n.costCentreName || '—',
              remark: n.remark || '—',
            };
          }),
        };

      case 'convergences':
        return {
          formTitle: 'Form 4: Convergence Projects',
          openTabId: 'convergence',
          exportFileName: 'Table_Form4_Convergence',
          columns: [
            { key: 'village', label: 'Village' },
            { key: 'year', label: 'Year' },
            { key: 'nameOfBeneficiary', label: 'Beneficiary' },
            { key: 'khasraNo', label: 'Khasra No' },
            { key: 'nameOfDepartment', label: 'Department' },
            { key: 'scheme', label: 'Scheme' },
            { key: 'activityName', label: 'Work / Activity' },
            { key: 'areaPlannedHa', label: 'Planned (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'areaCoveredHa', label: 'Covered (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'estimatedAmount', label: 'Est. Amount', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'actualExpenses', label: 'Actual Spend', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'workStatus', label: 'Status' },
          ],
          rows: filtered.convergences.map((c) => ({
            _rawRecord: c,
            _tabId: 'convergence',
            _title: `Form 4: Convergence — ${c.nameOfBeneficiary}`,
            _subtitle: `${c.village} · ${c.scheme} (${c.workStatus})`,
            village: c.village,
            year: formatYearFY(c.completionYear, c.workCompletionDate || c.entryDate || c.planSubmittedDate) || '—',
            nameOfBeneficiary: c.nameOfBeneficiary,
            khasraNo: c.khasraNo || '—',
            nameOfDepartment: c.nameOfDepartment,
            scheme: c.scheme,
            activityName: c.activityName,
            areaPlannedHa: toNum(c.areaPlannedHa),
            areaCoveredHa: toNum(c.areaCoveredHa),
            estimatedAmount: toNum(c.estimatedAmount),
            actualExpenses: toNum(c.actualExpenses),
            costCategoryName: c.costCategoryName || '—',
            costCentreName: c.costCentreName || '—',
            workStatus: c.workStatus,
          })),
        };

      case 'sprinklers':
        return {
          formTitle: 'Beneficiary Cash Contribution Register',
          openTabId: 'sprinkler',
          exportFileName: 'Table_Form5_Sprinklers',
          columns: [
            { key: 'village', label: 'Village' },
            { key: 'year', label: 'Year' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'khasraNo', label: 'Khasra No' },
            { key: 'activity', label: 'Activity' },
            { key: 'receiptNo', label: 'Receipt No' },
            { key: 'areaCoveredHac', label: 'Area (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'contributionAmount', label: 'Contribution', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'mobileNo', label: 'Mobile' },
          ],
          rows: filtered.sprinklers.map((s) => {
            const formattedYear = formatYearFY(s.year, s.entryDate) || '—';
            return {
              _rawRecord: s,
              _tabId: 'sprinkler',
              _title: `Beneficiary Cash Contribution Register — ${s.nameOfFarmer}`,
              _subtitle: `${s.village} · ${s.activity} (${formattedYear})`,
              village: s.village,
              year: formattedYear,
              nameOfFarmer: s.nameOfFarmer,
              uniqueId: s.uniqueId,
              khasraNo: s.khasraNo || '—',
              activity: s.activity,
              receiptNo: s.receiptNo || '—',
              areaCoveredHac: toNum(s.areaCoveredHac),
              contributionAmount: toNum(s.contributionAmount),
              costCategoryName: s.costCategoryName || '—',
              costCentreName: s.costCentreName || '—',
              mobileNo: s.mobileNo || '—',
            };
          }),
        };

      case 'cropDemoRecords':
        return {
          formTitle: 'Form 8: Crop Demo & Progress Sheet',
          openTabId: 'cropDemo',
          exportFileName: 'Table_Form8_Crop_Demo_Sheet',
          columns: [
            { key: 'nameOfProject', label: 'Project' },
            { key: 'village', label: 'Village' },
            { key: 'year', label: 'Year / Season' },
            { key: 'nameOfFarmer', label: 'Farmer Name' },
            { key: 'mainCrop', label: 'Main Crop' },
            { key: 'demoCrop', label: 'Demo Crop' },
            { key: 'totalAreaHa', label: 'Total (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'demoAreaHa', label: 'Demo (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'totalExp', label: 'Total Exp', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'totalProductionKg', label: 'Yield (kg)', align: 'right', numeric: true, sumSuffix: ' kg' },
            { key: 'sellValue', label: 'Sell Value', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'netProfit', label: 'Net Profit', align: 'right', numeric: true, sumPrefix: '₹' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
          ],
          rows: filtered.cropDemoRecords.map((c) => {
            const formattedYear = formatYearFY(c.year, c.sowingTransplantingDate || c.entryDate);
            return {
              _rawRecord: c,
              _tabId: 'cropDemo',
              _title: `Form 8: Crop Demo — ${c.nameOfFarmer}`,
              _subtitle: `${c.village} · ${c.nameOfProject || ''} (${formattedYear || '—'})`,
              nameOfProject: c.nameOfProject || '—',
              village: c.village,
              year: [formattedYear, c.season].filter(Boolean).join(' · ') || '—',
              nameOfFarmer: c.nameOfFarmer,
              mainCrop: c.mainCrop,
              demoCrop: c.demoCrop,
              totalAreaHa: toNum(c.totalAreaHa),
              demoAreaHa: toNum(c.demoAreaHa),
              totalExp: toNum(c.totalExp),
              totalProductionKg: toNum(c.totalProductionKg),
              sellValue: toNum(c.sellValue),
              netProfit: toNum(c.netProfit),
              costCategoryName: c.costCategoryName || '—',
              costCentreName: c.costCentreName || '—',
            };
          }),
        };

      case 'waterBudgets':
        return {
          formTitle: 'Form 9: पानी का बजट (Water Budget)',
          openTabId: 'waterBudget',
          exportFileName: 'Table_Form9_Water_Budget',
          columns: [
            { key: 'village', label: 'Village' },
            { key: 'monthYear', label: 'Month / Year' },
            { key: 'villageAreaHa', label: 'Village Area (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'rainfallMm', label: 'Rainfall (mm)', align: 'right', numeric: true },
            { key: 'totalAvailableWater', label: 'Available (Cr.L)', align: 'right', numeric: true },
            { key: 'waterLeftForCrops', label: 'For Crops (Cr.L)', align: 'right', numeric: true },
            { key: 'kharifTotalWater', label: 'Kharif Need', align: 'right', numeric: true },
            { key: 'rabiSummerTotalWater', label: 'Rabi/Sum Need', align: 'right', numeric: true },
            { key: 'finalWaterBalance', label: 'Final Balance', align: 'right', numeric: true, sumSuffix: ' Cr.L' },
            { key: 'status', label: 'Status' },
          ],
          rows: filtered.waterBudgets.map((w) => {
            const formattedMonthYear = formatMonthYearFY(w.monthYear, w.month) || w.monthYear || '—';
            return {
              _rawRecord: w,
              _tabId: 'waterBudget',
              _title: `Form 9: Water Budget — ${w.village}`,
              _subtitle: `${formattedMonthYear} · Status: ${w.status}`,
              village: w.village,
              monthYear: formattedMonthYear,
              villageAreaHa: toNum(w.villageAreaHa),
              rainfallMm: toNum(w.rainfallMm),
              totalAvailableWater: toNum(w.totalAvailableWater),
              waterLeftForCrops: toNum(w.waterLeftForCrops),
              kharifTotalWater: toNum(w.kharifTotalWater),
              rabiSummerTotalWater: toNum(w.rabiSummerTotalWater),
              finalWaterBalance: toNum(w.finalWaterBalance),
              status: w.status,
            };
          }),
        };

      case 'netPlans':
        return {
          formTitle: 'Form 10: भूमि नियोजन पत्रिका (Net Planning)',
          openTabId: 'netPlan',
          exportFileName: 'Table_Form10_Net_Plans',
          columns: [
            { key: 'planDate', label: 'Plan Date' },
            { key: 'village', label: 'Village' },
            { key: 'farmerName', label: 'Farmer Name' },
            { key: 'khasraNo', label: 'Khasra No' },
            { key: 'totalAreaHa', label: 'Total (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'irrigatedLandHa', label: 'Irrigated (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'unirrigatedLandHa', label: 'Unirrigated (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'wastelandHa', label: 'Wasteland (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'earthworkCum', label: 'Nala Earthwork (m³)', align: 'right', numeric: true, sumSuffix: ' m³' },
            { key: 'proposedPlants', label: 'Plants', align: 'right', numeric: true },
          ],
          rows: filtered.netPlans.map((n) => {
            const earthwork = (n.netPlanData?.nalaWorks || []).reduce(
              (acc, r) => acc + toNum(r.totalEarthworkCum),
              0
            );
            const plants = (n.netPlanData?.wastelandWorks || []).reduce(
              (acc, r) => acc + Math.max(0, Math.round(toNum(r.plantCount))),
              0
            );
            return {
              _rawRecord: n,
              _tabId: 'netPlan',
              _title: `Form 10: भूमि नियोजन पत्रिका — ${n.farmerName}`,
              _subtitle: `${n.village} · Khasra ${n.khasraNo || '—'} (${n.planDate || ''})`,
              planDate: n.planDate || '—',
              village: n.village,
              farmerName: n.farmerName,
              khasraNo: n.khasraNo || '—',
              totalAreaHa: toNum(n.totalAreaHa),
              irrigatedLandHa: toNum(n.irrigatedLandHa),
              unirrigatedLandHa: toNum(n.unirrigatedLandHa),
              wastelandHa: toNum(n.wastelandHa),
              earthworkCum: Number(earthwork.toFixed(2)),
              proposedPlants: plants,
            };
          }),
        };

      case 'rainfallLogs':
        return {
          formTitle: 'Form 11: Daily Rainfall Measurement & Rain Gauge Log Sheet',
          openTabId: 'rainfall',
          exportFileName: 'Table_Form11_Daily_Rainfall_Logs',
          columns: [
            { key: 'monthYear', label: 'Month & Year' },
            { key: 'village', label: 'Village' },
            { key: 'cluster', label: 'Cluster' },
            { key: 'stationId', label: 'Station ID' },
            { key: 'gaugeType', label: 'Gauge Type' },
            { key: 'observerName', label: 'Observer' },
            {
              key: 'totalMonthlyRainfallMm',
              label: 'Total Rain (mm)',
              align: 'right',
              numeric: true,
              sumSuffix: ' mm',
            },
            { key: 'totalRainyDays', label: 'Rainy Days', align: 'right', numeric: true },
            { key: 'totalDryDays', label: 'Dry/Tr Days', align: 'right', numeric: true },
            {
              key: 'highest24HrRainfallMm',
              label: 'Peak 24-Hr (mm)',
              align: 'right',
              numeric: true,
            },
          ],
          rows: filtered.rainfallLogs.map((r) => {
            const formattedMonthYear = formatMonthYearFY(r.monthYear, r.month, r.year) || '—';
            return {
              _rawRecord: r,
              _tabId: 'rainfall',
              _title: `Form 11: Daily Rainfall — ${r.village} (${formattedMonthYear})`,
              _subtitle: `Station ${r.stationId || '—'} · ${toNum(r.totalMonthlyRainfallMm).toFixed(1)} mm`,
              monthYear: formattedMonthYear,
              village: r.village,
              cluster: r.cluster || r.clusterName || '—',
              stationId: r.stationId || '—',
              gaugeType: r.gaugeType || 'Manual / Ordinary',
              observerName: r.observerName || '—',
              totalMonthlyRainfallMm: Number(toNum(r.totalMonthlyRainfallMm).toFixed(2)),
              totalRainyDays: toNum(r.totalRainyDays),
              totalDryDays: toNum(r.totalDryDays),
              highest24HrRainfallMm: Number(toNum(r.highest24HrRainfallMm).toFixed(2)),
            };
          }),
        };

      case 'dugwellLogs':
        return {
          formTitle: 'Form 12: Dugwell Groundwater Level Monitoring & Measurement',
          openTabId: 'dugwell',
          exportFileName: 'Table_Form12_Dugwell_Groundwater_Logs',
          columns: [
            { key: 'hydrologicalYear', label: 'Hydro Year' },
            { key: 'projectName', label: 'Project' },
            { key: 'districtName', label: 'District' },
            { key: 'tehsilName', label: 'Tehsil' },
            { key: 'cluster', label: 'Cluster' },
            { key: 'gramPanchayat', label: 'Gram Panchayat' },
            { key: 'village', label: 'Village' },
            { key: 'monitoringFrequency', label: 'Frequency' },
            { key: 'totalObservationWells', label: 'Wells', align: 'right', numeric: true },
            { key: 'totalMeasurementsLogged', label: 'Readings', align: 'right', numeric: true },
            { key: 'preMonsoonAvgBglM', label: 'Pre-Mon (m bgl)', align: 'right' },
            { key: 'postMonsoonAvgBglM', label: 'Post-Mon (m bgl)', align: 'right' },
            { key: 'netSeasonalRiseM', label: 'Net Rise (m)', align: 'right' },
            { key: 'totalDrySiltedWells', label: 'Dry/Silted', align: 'right', numeric: true },
          ],
          rows: filtered.dugwellLogs.map((d) => {
            const formattedHydroYear = formatYearFY(d.hydrologicalYear) || '—';
            return {
              _rawRecord: d,
              _tabId: 'dugwell',
              _title: `Form 12: Dugwell Monitoring — ${d.village} (${formattedHydroYear})`,
              _subtitle: `${d.cluster || d.clusterName || '—'} · ${d.totalObservationWells} wells · ${d.totalMeasurementsLogged} readings`,
              hydrologicalYear: formattedHydroYear,
              projectName: d.projectName || '—',
              districtName: d.districtName || '—',
              tehsilName: d.tehsilName || '—',
              cluster: d.cluster || d.clusterName || '—',
              gramPanchayat: d.gramPanchayat || '—',
              village: d.village,
              monitoringFrequency: d.monitoringFrequency || 'Monthly',
              totalObservationWells: toNum(d.totalObservationWells),
              totalMeasurementsLogged: toNum(d.totalMeasurementsLogged),
              preMonsoonAvgBglM:
                typeof d.preMonsoonAvgBglM === 'number' ? d.preMonsoonAvgBglM.toFixed(2) : '—',
              postMonsoonAvgBglM:
                typeof d.postMonsoonAvgBglM === 'number' ? d.postMonsoonAvgBglM.toFixed(2) : '—',
              netSeasonalRiseM:
                typeof d.netSeasonalRiseM === 'number'
                  ? `${d.netSeasonalRiseM >= 0 ? '+' : ''}${d.netSeasonalRiseM.toFixed(2)}`
                  : '—',
              totalDrySiltedWells: toNum(d.totalDrySiltedWells),
            };
          }),
        };

      case 'waterStorageStructures':
        return {
          formTitle: 'Water Storage Structure (WHS) Details',
          openTabId: 'waterStorageStructure',
          exportFileName: 'Table_Water_Storage_Structure_WHS_Details',
          columns: [
            { key: 'structureType', label: 'Structure Type' },
            { key: 'ownership', label: 'Ownership' },
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'memberUniqueId', label: 'Member Unique ID' },
            { key: 'beneficiaryName', label: 'Beneficiary' },
            { key: 'aadhaarNumber', label: 'Aadhaar Number' },
            { key: 'mobileNumber', label: 'Mobile Number' },
            { key: 'khasraNumber', label: 'Khasra / Survey No.' },
            { key: 'totalAreaHa', label: 'Total Area (ha)', align: 'right', numeric: true },
            { key: 'village', label: 'Village' },
            { key: 'workYear', label: 'Year' },
            { key: 'workStatus', label: 'Status' },
            { key: 'typeOfWork', label: 'Work Type' },
            { key: 'estimatedCost', label: 'Estimated (₹)', align: 'right', numeric: true },
            { key: 'totalActualExpenses', label: 'Actual (₹)', align: 'right', numeric: true },
            { key: 'totalContribution', label: 'Contribution (₹)', align: 'right', numeric: true },
            { key: 'volumeM3', label: 'Volume (m³)', align: 'right' },
            { key: 'storageCapacityTcm', label: 'TCM', align: 'right' },
            { key: 'storageLiters', label: 'Liters', align: 'right' },
            { key: 'storageHaM', label: 'ha-m', align: 'right' },
            { key: 'storageMcm', label: 'MCM', align: 'right' },
            { key: 'photosStatus', label: 'Photos (B/D/A)' },
          ],
          rows: (filtered.waterStorageStructures || []).map((w) => {
            const vol = Number.isFinite(Number(w.volumeM3)) && Number(w.volumeM3) > 0 ? Number(w.volumeM3) : 0;
            const tcm = vol > 0 ? vol / 1000 : 0;
            return {
              _rawRecord: w,
              _tabId: 'waterStorageStructure',
              _title: `WHS: ${w.structureType} — ${w.village}`,
              _subtitle: `${w.ownership}${w.ownershipOtherName ? ` (${w.ownershipOtherName})` : ''} · ${w.workStatus}`,
              structureType: w.structureType || '—',
              ownership: w.ownershipOtherName ? `${w.ownership} (${w.ownershipOtherName})` : w.ownership || '—',
              familyUniqueId: w.familyUniqueId || '—',
              memberUniqueId: w.memberUniqueId || '—',
              beneficiaryName: w.beneficiaryName || '—',
              aadhaarNumber: w.aadhaarNumber || '—',
              mobileNumber: w.mobileNumber || '—',
              khasraNumber: w.khasraNumber || '—',
              totalAreaHa: toNum(w.totalAreaHa),
              village: w.village || '—',
              workYear: formatYearFY(w.workYear) || w.workYear || '—',
              workStatus: w.workStatus || '—',
              typeOfWork: w.typeOfWork || '—',
              estimatedCost: toNum(w.estimatedCost),
              totalActualExpenses: toNum(w.totalActualExpenses),
              totalContribution: toNum(w.totalContribution),
              volumeM3: vol.toFixed(2),
              storageCapacityTcm: tcm.toFixed(3),
              storageLiters: Math.round(vol * 1000).toLocaleString('en-IN'),
              storageHaM: (vol / 10000).toFixed(4),
              storageMcm: (vol / 1000000).toFixed(6),
              photosStatus: `${w.beforeWorkPhoto ? '✓' : '—'} / ${w.duringWorkPhoto ? '✓' : '—'} / ${w.afterWorkPhoto ? '✓' : '—'}`,
            };
          }),
        };

      case 'swcWorks':
        return {
          formTitle: 'Soil & Water Conservation (SWC) Works',
          openTabId: 'swcWork',
          exportFileName: 'Table_SWC_Works_Records',
          columns: [
            { key: 'swcWorkCategory', label: 'SWC Category' },
            { key: 'activityWork', label: 'Activity / Work' },
            { key: 'ownership', label: 'Ownership' },
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'memberUniqueId', label: 'Member Unique ID' },
            { key: 'beneficiaryName', label: 'Beneficiary' },
            { key: 'aadhaarNumber', label: 'Aadhaar Number' },
            { key: 'mobileNumber', label: 'Mobile Number' },
            { key: 'khasraNumber', label: 'Khasra / Survey No.' },
            { key: 'totalAreaHa', label: 'Total Area (ha)', align: 'right', numeric: true },
            { key: 'village', label: 'Village' },
            { key: 'workYear', label: 'Year' },
            { key: 'workStatus', label: 'Status' },
            { key: 'typeOfWork', label: 'Work Type' },
            { key: 'estimatedCost', label: 'Estimated (₹)', align: 'right', numeric: true },
            { key: 'totalActualExpenses', label: 'Actual (₹)', align: 'right', numeric: true },
            { key: 'totalContribution', label: 'Contribution (₹)', align: 'right', numeric: true },
            { key: 'hasDimensions', label: 'Has Dim.' },
            { key: 'earthworkCum', label: 'Earth Work (m³)', align: 'right' },
            { key: 'saplingsSlipsCount', label: 'Saplings / Slips', align: 'right', numeric: true },
            { key: 'areaTreatedHa', label: 'Area Treated (ha)', align: 'right' },
            { key: 'photosStatus', label: 'Photos (B/D/A)' },
          ],
          rows: (filtered.swcWorks || []).map((s) => {
            const ew = Number.isFinite(Number(s.earthworkCum)) && Number(s.earthworkCum) > 0 ? Number(s.earthworkCum) : 0;
            const areaTreated = Number.isFinite(Number(s.areaTreatedHa)) && Number(s.areaTreatedHa) > 0 ? Number(s.areaTreatedHa) : 0;
            return {
              _rawRecord: s,
              _tabId: 'swcWork',
              _title: `SWC: ${s.activityWork || s.swcWorkCategory} — ${s.village}`,
              _subtitle: `${s.swcWorkCategory} · ${s.ownership}${s.ownershipOtherName ? ` (${s.ownershipOtherName})` : ''} · ${s.workStatus}`,
              swcWorkCategory: s.swcWorkCategory || '—',
              activityWork: s.activityWork || '—',
              ownership: s.ownershipOtherName ? `${s.ownership} (${s.ownershipOtherName})` : s.ownership || '—',
              familyUniqueId: s.familyUniqueId || '—',
              memberUniqueId: s.memberUniqueId || '—',
              beneficiaryName: s.beneficiaryName || '—',
              aadhaarNumber: s.aadhaarNumber || '—',
              mobileNumber: s.mobileNumber || '—',
              khasraNumber: s.khasraNumber || '—',
              totalAreaHa: toNum(s.totalAreaHa),
              village: s.village || '—',
              workYear: formatYearFY(s.workYear) || s.workYear || '—',
              workStatus: s.workStatus || '—',
              typeOfWork: s.typeOfWork || '—',
              estimatedCost: toNum(s.estimatedCost),
              totalActualExpenses: toNum(s.totalActualExpenses),
              totalContribution: toNum(s.totalContribution),
              hasDimensions: s.hasDimensions || 'No',
              earthworkCum: ew.toFixed(2),
              saplingsSlipsCount: toNum(s.saplingsSlipsCount),
              areaTreatedHa: areaTreated.toFixed(2),
              photosStatus: `${s.beforeWorkPhoto ? '✓' : '—'} / ${s.duringWorkPhoto ? '✓' : '—'} / ${s.afterWorkPhoto ? '✓' : '—'}`,
            };
          }),
        };

      case 'cropCuttingLogs':
        return {
          formTitle: 'Form 13: Crop Cutting Data (Demo vs Control Plot)',
          openTabId: 'cropCutting',
          exportFileName: 'Table_Form13_Crop_Cutting_Data',
          columns: [
            { key: 'year', label: 'Year' },
            { key: 'season', label: 'Season' },
            { key: 'crop', label: 'Crop' },
            { key: 'projectName', label: 'Project' },
            { key: 'districtName', label: 'District' },
            { key: 'tehsilName', label: 'Tehsil' },
            { key: 'cluster', label: 'Cluster' },
            { key: 'gramPanchayat', label: 'Gram Panchayat' },
            { key: 'village', label: 'Village' },
            { key: 'totalFarmerRows', label: 'Farmers', align: 'right', numeric: true },
            { key: 'avgDemoProductivityKgHa', label: 'Demo (kg/ha)', align: 'right' },
            { key: 'avgControlProductivityKgHa', label: 'Control (kg/ha)', align: 'right' },
            { key: 'productivityGainPct', label: 'Gain (%)', align: 'right' },
            { key: 'observerName', label: 'Observer' },
          ],
          rows: filtered.cropCuttingLogs.map((c) => {
            const formattedYear = formatYearFY(c.year, c.entryDate) || '—';
            return {
              _rawRecord: c,
              _tabId: 'cropCutting',
              _title: `Form 13: Crop Cutting Data — ${c.village} (${c.crop || 'Sheet'})`,
              _subtitle: `${formattedYear} · ${c.season || '—'} · ${c.totalFarmerRows} farmer row(s)`,
              year: formattedYear,
              season: c.season || '—',
              crop: c.crop || '—',
              projectName: c.projectName || '—',
              districtName: c.districtName || '—',
              tehsilName: c.tehsilName || '—',
              cluster: c.cluster || c.clusterName || '—',
              gramPanchayat: c.gramPanchayat || '—',
              village: c.village,
              totalFarmerRows: toNum(c.totalFarmerRows),
              avgDemoProductivityKgHa:
                typeof c.avgDemoProductivityKgHa === 'number'
                  ? c.avgDemoProductivityKgHa.toFixed(2)
                  : '—',
              avgControlProductivityKgHa:
                typeof c.avgControlProductivityKgHa === 'number'
                  ? c.avgControlProductivityKgHa.toFixed(2)
                  : '—',
              productivityGainPct:
                typeof c.productivityGainPct === 'number'
                  ? `${c.productivityGainPct >= 0 ? '+' : ''}${c.productivityGainPct.toFixed(1)}%`
                  : '—',
              observerName: c.observerName || '—',
            };
          }),
        };

      case 'kharifCropSurveys':
        return {
          formTitle: 'Surveys: Kharif Crop & Area Survey',
          openTabId: 'kharifCropSurvey',
          exportFileName: 'Table_Kharif_Crop_Area_Survey',
          columns: [
            { key: 'surveyYear', label: 'Year' },
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'farmerName', label: 'Beneficiary / Farmer' },
            { key: 'gender', label: 'Gender' },
            { key: 'category', label: 'Category' },
            { key: 'village', label: 'Village' },
            { key: 'khasraNumber', label: 'Khasra No.' },
            { key: 'landOwnership', label: 'Land Ownership' },
            { key: 'soilType', label: 'Soil Type' },
            { key: 'totalAreaHa', label: 'Total (ha)', align: 'right', numeric: true },
            { key: 'totalAreaSownHa', label: 'Sown (ha)', align: 'right', numeric: true },
            { key: 'totalAreaInOtherUseHa', label: 'Other Use (ha)', align: 'right', numeric: true },
            { key: 'fallowAreaHa', label: 'Fallow (ha)', align: 'right', numeric: true },
            { key: 'numberOfCropsSown', label: 'No. Crops', align: 'right', numeric: true },
            { key: 'cropNamesSummary', label: 'Crop Name(s)' },
            { key: 'totalProductionQuintal', label: 'Prod (Qtl)', align: 'right', numeric: true },
            { key: 'grossValueOfProduce', label: 'Gross Value (₹)', align: 'right', numeric: true },
            { key: 'costOfCultivation', label: 'Cost (₹)', align: 'right', numeric: true },
            { key: 'netIncome', label: 'Net Income (₹)', align: 'right', numeric: true },
          ],
          rows: (filtered.kharifCropSurveys || []).map((k) => {
            const fy = formatYearFY(k.surveyYear, k.entryDate) || '—';
            const uidKey = String(k.uniqueId ?? '').trim().toLowerCase();
            const famId =
              (uidKey && beneficiaryFamilyByUid.get(uidKey)) ||
              resolveBeneficiaryFamilyUniqueId({ uniqueId: k.uniqueId });
            return {
              _rawRecord: k,
              _tabId: 'kharifCropSurvey',
              _title: `Kharif Crop & Area Survey — ${cleanText(k.farmerName)}`,
              _subtitle: `Khasra ${cleanText(k.khasraNumber)} · ${cleanText(k.village)} · Kharif ${fy}`,
              surveyYear: fy,
              familyUniqueId: cleanText(famId),
              uniqueId: cleanText(k.uniqueId),
              farmerName: cleanText(k.farmerName),
              gender: cleanText(k.gender),
              category: cleanText(k.category),
              village: cleanText(k.village),
              khasraNumber: cleanText(k.khasraNumber),
              landOwnership: cleanText(k.landOwnership),
              soilType: cleanText(k.soilType),
              totalAreaHa: toNum(k.totalAreaHa),
              totalAreaSownHa: toNum(k.totalAreaSownHa),
              totalAreaInOtherUseHa: toNum(k.totalAreaInOtherUseHa),
              fallowAreaHa: toNum(k.fallowAreaHa),
              numberOfCropsSown: toNum(k.numberOfCropsSown),
              cropNamesSummary: cleanText(k.cropNamesSummary || 'Fallow'),
              totalProductionQuintal: toNum(k.totalProductionQuintal),
              grossValueOfProduce: toNum(k.grossValueOfProduce),
              costOfCultivation: toNum(k.costOfCultivation),
              netIncome: toNum(k.netIncome),
            };
          }),
        };

      case 'rabiCropSurveys':
        return {
          formTitle: 'Surveys: Rabi Crop & Area Survey',
          openTabId: 'rabiCropSurvey',
          exportFileName: 'Table_Rabi_Crop_Area_Survey',
          columns: [
            { key: 'surveyYear', label: 'Year' },
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'farmerName', label: 'Beneficiary / Farmer' },
            { key: 'gender', label: 'Gender' },
            { key: 'category', label: 'Category' },
            { key: 'village', label: 'Village' },
            { key: 'khasraNumber', label: 'Khasra No.' },
            { key: 'landOwnership', label: 'Land Ownership' },
            { key: 'soilType', label: 'Soil Type' },
            { key: 'totalAreaHa', label: 'Total (ha)', align: 'right', numeric: true },
            { key: 'totalAreaSownHa', label: 'Sown (ha)', align: 'right', numeric: true },
            { key: 'totalAreaInOtherUseHa', label: 'Other Use (ha)', align: 'right', numeric: true },
            { key: 'fallowAreaHa', label: 'Fallow (ha)', align: 'right', numeric: true },
            { key: 'numberOfCropsSown', label: 'No. Crops', align: 'right', numeric: true },
            { key: 'cropNamesSummary', label: 'Crop Name(s)' },
            { key: 'irrigationSystem', label: 'Irrigation System' },
            { key: 'irrigationSources', label: 'Source of Irrigation' },
            { key: 'totalIrrigatedAreaHa', label: 'Irrigated (ha)', align: 'right', numeric: true },
            { key: 'sourceWiseTotalIrrigatedAreaHa', label: 'Source-Wise (ha)', align: 'right', numeric: true },
            { key: 'irrigationSupportedBy', label: 'Supported By' },
            { key: 'totalProductionQuintal', label: 'Prod (Qtl)', align: 'right', numeric: true },
            { key: 'grossValueOfProduce', label: 'Gross Value (₹)', align: 'right', numeric: true },
            { key: 'costOfCultivation', label: 'Cost (₹)', align: 'right', numeric: true },
            { key: 'netIncome', label: 'Net Income (₹)', align: 'right', numeric: true },
          ],
          rows: (filtered.rabiCropSurveys || []).map((r) => {
            const fy = formatYearFY(r.surveyYear, r.entryDate) || '—';
            const uidKey = String(r.uniqueId ?? '').trim().toLowerCase();
            const famId =
              (uidKey && beneficiaryFamilyByUid.get(uidKey)) ||
              resolveBeneficiaryFamilyUniqueId({ uniqueId: r.uniqueId });
            return {
              _rawRecord: r,
              _tabId: 'rabiCropSurvey',
              _title: `Rabi Crop & Area Survey — ${cleanText(r.farmerName)}`,
              _subtitle: `Khasra ${cleanText(r.khasraNumber)} · ${cleanText(r.village)} · Rabi ${fy}`,
              surveyYear: fy,
              familyUniqueId: cleanText(famId),
              uniqueId: cleanText(r.uniqueId),
              farmerName: cleanText(r.farmerName),
              gender: cleanText(r.gender),
              category: cleanText(r.category),
              village: cleanText(r.village),
              khasraNumber: cleanText(r.khasraNumber),
              landOwnership: cleanText(r.landOwnership),
              soilType: cleanText(r.soilType),
              totalAreaHa: toNum(r.totalAreaHa),
              totalAreaSownHa: toNum(r.totalAreaSownHa),
              totalAreaInOtherUseHa: toNum(r.totalAreaInOtherUseHa),
              fallowAreaHa: toNum(r.fallowAreaHa),
              numberOfCropsSown: toNum(r.numberOfCropsSown),
              cropNamesSummary: cleanText(r.cropNamesSummary || 'Fallow'),
              irrigationSystem: cleanText(r.irrigationSystem),
              irrigationSources:
                Array.isArray(r.irrigationSources) && r.irrigationSources.length > 0
                  ? r.irrigationSources.join(', ')
                  : r.irrigationSystem === 'Unirrigated (Rainfed)'
                    ? 'Rainfed'
                    : '—',
              totalIrrigatedAreaHa: toNum(r.totalIrrigatedAreaHa),
              sourceWiseTotalIrrigatedAreaHa: toNum(r.sourceWiseTotalIrrigatedAreaHa),
              irrigationSupportedBy: cleanText(r.irrigationSupportedBy),
              totalProductionQuintal: toNum(r.totalProductionQuintal),
              grossValueOfProduce: toNum(r.grossValueOfProduce),
              costOfCultivation: toNum(r.costOfCultivation),
              netIncome: toNum(r.netIncome),
            };
          }),
        };

      case 'zaidCropSurveys':
        return {
          formTitle: 'Surveys: Zaid Crop & Area Survey',
          openTabId: 'zaidCropSurvey',
          exportFileName: 'Table_Zaid_Crop_Area_Survey',
          columns: [
            { key: 'surveyYear', label: 'Year' },
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'farmerName', label: 'Beneficiary / Farmer' },
            { key: 'gender', label: 'Gender' },
            { key: 'category', label: 'Category' },
            { key: 'village', label: 'Village' },
            { key: 'khasraNumber', label: 'Khasra No.' },
            { key: 'landOwnership', label: 'Land Ownership' },
            { key: 'soilType', label: 'Soil Type' },
            { key: 'totalAreaHa', label: 'Total (ha)', align: 'right', numeric: true },
            { key: 'totalAreaSownHa', label: 'Sown (ha)', align: 'right', numeric: true },
            { key: 'totalAreaInOtherUseHa', label: 'Other Use (ha)', align: 'right', numeric: true },
            { key: 'fallowAreaHa', label: 'Fallow (ha)', align: 'right', numeric: true },
            { key: 'numberOfCropsSown', label: 'No. Crops', align: 'right', numeric: true },
            { key: 'cropNamesSummary', label: 'Crop Name(s)' },
            { key: 'irrigationSystem', label: 'Irrigation System' },
            { key: 'irrigationSources', label: 'Source of Irrigation' },
            { key: 'totalIrrigatedAreaHa', label: 'Irrigated (ha)', align: 'right', numeric: true },
            { key: 'sourceWiseTotalIrrigatedAreaHa', label: 'Source-Wise (ha)', align: 'right', numeric: true },
            { key: 'irrigationSupportedBy', label: 'Supported By' },
            { key: 'totalProductionQuintal', label: 'Prod (Qtl)', align: 'right', numeric: true },
            { key: 'grossValueOfProduce', label: 'Gross Value (₹)', align: 'right', numeric: true },
            { key: 'costOfCultivation', label: 'Cost (₹)', align: 'right', numeric: true },
            { key: 'netIncome', label: 'Net Income (₹)', align: 'right', numeric: true },
          ],
          rows: (filtered.zaidCropSurveys || []).map((z) => {
            const fy = formatYearFY(z.surveyYear, z.entryDate) || '—';
            const uidKey = String(z.uniqueId ?? '').trim().toLowerCase();
            const famId =
              (uidKey && beneficiaryFamilyByUid.get(uidKey)) ||
              resolveBeneficiaryFamilyUniqueId({ uniqueId: z.uniqueId });
            return {
              _rawRecord: z,
              _tabId: 'zaidCropSurvey',
              _title: `Zaid Crop & Area Survey — ${cleanText(z.farmerName)}`,
              _subtitle: `Khasra ${cleanText(z.khasraNumber)} · ${cleanText(z.village)} · Zaid ${fy}`,
              surveyYear: fy,
              familyUniqueId: cleanText(famId),
              uniqueId: cleanText(z.uniqueId),
              farmerName: cleanText(z.farmerName),
              gender: cleanText(z.gender),
              category: cleanText(z.category),
              village: cleanText(z.village),
              khasraNumber: cleanText(z.khasraNumber),
              landOwnership: cleanText(z.landOwnership),
              soilType: cleanText(z.soilType),
              totalAreaHa: toNum(z.totalAreaHa),
              totalAreaSownHa: toNum(z.totalAreaSownHa),
              totalAreaInOtherUseHa: toNum(z.totalAreaInOtherUseHa),
              fallowAreaHa: toNum(z.fallowAreaHa),
              numberOfCropsSown: toNum(z.numberOfCropsSown),
              cropNamesSummary: cleanText(z.cropNamesSummary || 'Fallow'),
              irrigationSystem: cleanText(z.irrigationSystem),
              irrigationSources:
                Array.isArray(z.irrigationSources) && z.irrigationSources.length > 0
                  ? z.irrigationSources.join(', ')
                  : z.irrigationSystem === 'Unirrigated (Rainfed)'
                    ? 'Rainfed'
                    : '—',
              totalIrrigatedAreaHa: toNum(z.totalIrrigatedAreaHa),
              sourceWiseTotalIrrigatedAreaHa: toNum(z.sourceWiseTotalIrrigatedAreaHa),
              irrigationSupportedBy: cleanText(z.irrigationSupportedBy),
              totalProductionQuintal: toNum(z.totalProductionQuintal),
              grossValueOfProduce: toNum(z.grossValueOfProduce),
              costOfCultivation: toNum(z.costOfCultivation),
              netIncome: toNum(z.netIncome),
            };
          }),
        };

      case 'landRecords': {
        const beneficiaryLookup = new Map<string, (typeof filtered.beneficiaries)[number]>();
        for (const b of filtered.beneficiaries || []) {
          const key = String(b.uniqueId ?? '').trim().toLowerCase();
          if (key && !beneficiaryLookup.has(key)) {
            beneficiaryLookup.set(key, b);
          }
        }
        const enrichedLandRows = (filtered.landRecords || []).map((l) => {
          const uidKey = String(l.uniqueId ?? '').trim().toLowerCase();
          const matched = uidKey ? beneficiaryLookup.get(uidKey) : undefined;
          const resolvedFarmerName = l.farmerName || matched?.name || '';
          const resolvedFatherHusbandName =
            l.fatherHusbandName || matched?.fatherHusbandName || '';
          const resolvedGender = normalizeLinkedGender(l.gender || matched?.gender || '');
          const resolvedCategory = normalizeLinkedCategory(l.category || matched?.category || '');
          const resolvedFamilyUniqueId = matched
            ? resolveBeneficiaryFamilyUniqueId(matched)
            : l.uniqueId
              ? resolveBeneficiaryFamilyUniqueId({ uniqueId: l.uniqueId })
              : '';
          return {
            ...l,
            familyUniqueId: resolvedFamilyUniqueId,
            farmerName: resolvedFarmerName,
            fatherHusbandName: resolvedFatherHusbandName,
            gender: resolvedGender,
            category: resolvedCategory,
          };
        });

        return {
          formTitle: 'Baseline & Household Data: Land Records Detail',
          openTabId: 'landRecords',
          exportFileName: 'Table_Land_Records_Detail',
          columns: [
            { key: 'khasraNumber', label: 'Khasra / Survey No.' },
            { key: 'familyUniqueId', label: 'Family Unique ID' },
            { key: 'uniqueId', label: 'Unique ID' },
            { key: 'farmerName', label: 'Beneficiary Name' },
            { key: 'fatherHusbandName', label: 'Father / Husband Name' },
            { key: 'gender', label: 'Gender' },
            { key: 'category', label: 'Category' },
            { key: 'organizationName', label: 'Organization' },
            { key: 'projectName', label: 'Project' },
            { key: 'districtName', label: 'District' },
            { key: 'blockName', label: 'Block' },
            { key: 'village', label: 'Village' },
            { key: 'ownershipType', label: 'Ownership' },
            { key: 'landType', label: 'Land Type' },
            { key: 'totalLandHoldingHa', label: 'Holding (ha)', align: 'right', numeric: true, sumSuffix: ' ha' },
            { key: 'cultivableAreaHa', label: 'Cultivable (ha)', align: 'right', numeric: true, sumSuffix: ' ha' },
            { key: 'netSownAreaHa', label: 'Net Sown (ha)', align: 'right', numeric: true, sumSuffix: ' ha' },
            { key: 'kharifSummary', label: 'Kharif (Sown / Fallow)' },
            { key: 'rabiSummary', label: 'Rabi (Sown / Fallow)' },
            { key: 'zayadSummary', label: 'Zayad (Sown / Fallow)' },
            { key: 'irrigationStatus', label: 'Irrigation Status' },
            { key: 'soilTypes', label: 'Soil Types' },
            { key: 'existingTreesCount', label: 'Trees', align: 'right', numeric: true },
          ],
          rows: enrichedLandRows.map((l) => ({
            _rawRecord: l,
            _tabId: 'landRecords',
            _title: `Land Record — Khasra ${l.khasraNumber || '—'} (${l.village})`,
            _subtitle: [l.farmerName, l.ownershipType, l.projectName].filter(Boolean).join(' · '),
            khasraNumber: l.khasraNumber || '—',
            familyUniqueId: cleanText(l.familyUniqueId),
            uniqueId: l.uniqueId || '—',
            farmerName: l.farmerName || '—',
            fatherHusbandName: l.fatherHusbandName || '—',
            gender: l.gender || '—',
            category: l.category || '—',
            organizationName: l.organizationName || '—',
            projectName: l.projectName || '—',
            districtName: l.districtName || '—',
            blockName: l.blockName || '—',
            village: l.village,
            ownershipType: l.ownershipType,
            landType: l.landType,
            totalLandHoldingHa: toNum(l.totalLandHoldingHa),
            cultivableAreaHa: toNum(l.cultivableAreaHa),
            netSownAreaHa: toNum(l.netSownAreaHa),
            kharifSummary: `${toNum(l.kharifSownAreaHa)} / ${toNum(l.kharifFallowLandHa)} ha`,
            rabiSummary: `${toNum(l.rabiSownAreaHa)} / ${toNum(l.rabiFallowLandHa)} ha`,
            zayadSummary: `${toNum(l.zayadSownAreaHa)} / ${toNum(l.zayadFallowLandHa)} ha`,
            irrigationStatus: l.irrigationStatus,
            soilTypes: (l.soilTypes || []).join(', ') || '—',
            existingTreesCount: toNum(l.existingTreesCount),
          })),
        };
      }

      default: {
        // Temporary / Custom form selected
        if (selectedCustomForm) {
          const cleanNorm = (val: unknown) => String(val ?? '').trim().toLowerCase();
          const filteredCustomSubs = customSubs.filter((sub) => {
            if (filters.organization !== 'ALL') {
              const recOrg = (sub.organizationId || '').trim();
              if (recOrg && recOrg !== filters.organization) return false;
            }
            if (filters.project !== 'ALL' && !filters.project.startsWith('name:')) {
              const recProjId = (sub.projectId || selectedCustomForm.projectId || '').trim();
              if (recProjId && recProjId !== filters.project) return false;
            }
            const locMeta = projectLocations.find(
              (l) => cleanNorm(l.village) === cleanNorm(sub.village)
            );
            const parentProj = (sub.projectId || selectedCustomForm.projectId)
              ? scopedProjects.find(
                  (p) => p.id === (sub.projectId || selectedCustomForm.projectId)
                )
              : undefined;
            const recState = (
              sub.stateName ||
              locMeta?.stateName ||
              parentProj?.stateName ||
              ''
            ).trim();
            const recDist = (
              sub.districtName ||
              locMeta?.districtName ||
              parentProj?.districtName ||
              ''
            ).trim();
            const recBlock = (
              sub.blockName ||
              locMeta?.block ||
              parentProj?.blockName ||
              ''
            ).trim();
            const recCluster = (
              sub.clusterName ||
              locMeta?.cluster ||
              parentProj?.clusterName ||
              ''
            ).trim();
            const recGp = (sub.gramPanchayat || locMeta?.gramPanchayat || '').trim();

            if (filters.state !== 'ALL' && cleanNorm(recState) !== cleanNorm(filters.state)) {
              return false;
            }
            if (filters.district !== 'ALL' && cleanNorm(recDist) !== cleanNorm(filters.district)) {
              return false;
            }
            if (filters.block !== 'ALL' && cleanNorm(recBlock) !== cleanNorm(filters.block)) {
              return false;
            }
            if (filters.cluster !== 'ALL' && cleanNorm(recCluster) !== cleanNorm(filters.cluster)) {
              return false;
            }
            if (
              filters.gramPanchayat !== 'ALL' &&
              cleanNorm(recGp) !== cleanNorm(filters.gramPanchayat)
            ) {
              return false;
            }
            if (
              filters.village !== 'ALL' &&
              cleanNorm(sub.village) !== cleanNorm(filters.village)
            ) {
              return false;
            }
            return true;
          });
          const dynamicCols: TableColumn[] = [
            { key: 'createdAt', label: 'Submitted' },
            { key: 'village', label: 'Village' },
            ...(selectedCustomForm.fields || []).map((f) => {
              const isNumCol =
                f.type === 'number' ||
                f.type === 'amount' ||
                f.type === 'area_hectare' ||
                f.type === 'area_acre';
              return {
                key: f.id,
                label: f.label,
                align: (isNumCol ? 'right' : 'left') as 'left' | 'right',
                numeric: isNumCol,
              };
            }),
            { key: 'submittedByEmail', label: 'Submitted By' },
          ];
          const dynamicRows = filteredCustomSubs.map((sub) => {
            const out: Record<string, any> = {
              _rawRecord: {
                village: sub.village,
                submittedByEmail: sub.submittedByEmail,
                createdAt: sub.createdAt,
                ...sub.responses,
              },
              _tabId: 'tempForms',
              _title: `Temp Form: ${selectedCustomForm.title}`,
              _subtitle: `${sub.village || '—'} · ${formatDateShort(sub.createdAt)}`,
              createdAt: formatDateShort(sub.createdAt),
              village: sub.village || '—',
              submittedByEmail: sub.submittedByEmail || '—',
            };
            (selectedCustomForm.fields || []).forEach((f) => {
              const val = sub.responses?.[f.id];
              const parsedAtt = parseTempFormAttachment(val);
              if (parsedAtt) {
                out[f.id] = formatAttachmentDisplayName(val);
              } else if (typeof val === 'boolean') {
                out[f.id] = val ? 'Yes' : 'No';
              } else if (
                f.type === 'number' ||
                f.type === 'amount' ||
                f.type === 'area_hectare' ||
                f.type === 'area_acre'
              ) {
                out[f.id] = val !== undefined && val !== '' ? toNum(val) : '—';
              } else if (f.type === 'datetime' && typeof val === 'string' && val.trim()) {
                const parsedDt = new Date(val);
                out[f.id] = Number.isNaN(parsedDt.getTime())
                  ? val
                  : parsedDt.toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    });
              } else {
                out[f.id] = val !== undefined && val !== '' ? val : '—';
              }
            });
            return out;
          });
          return {
            formTitle: `Temporary Form: ${selectedCustomForm.title}`,
            openTabId: 'tempForms',
            exportFileName: `Table_TempForm_${selectedCustomForm.title.replace(/\W+/g, '_')}`,
            columns: dynamicCols,
            rows: dynamicRows,
          };
        }

        // Combined "All Forms" Unified Table
        const unifiedRows: Record<string, any>[] = [
          ...filtered.activities.map((a) => {
            const fd = (a.formData || {}) as Record<string, unknown>;
            const subKey = resolveCraSubFormKey(a);
            const organicMaxArea = Math.max(
              toNum(fd.fertilizerTotalCoveredAreaHa),
              toNum(fd.formulationTotalCoveredAreaHa)
            );
            const craAreaHa =
              toNum(fd.areaUnderCropRotationHa) ||
              toNum(fd.areaUnderMixedCroppingHa) ||
              toNum(fd.areaUnderMixedIntercroppingHa) ||
              organicMaxArea ||
              toNum(fd.totalRakbaHa) ||
              (/\bha\b|hectare/i.test(a.unit1Name || '') ? toNum(a.unit1Value) : 0);
            return {
              _rawRecord: a,
              _tabId: `cra:${subKey}`,
              _title: `${a.activityName || 'Climate-Resilient Agriculture (CRA)'} — ${cleanText(a.nameOfFarmer)}`,
              _subtitle: `${cleanText(a.village)} · ${cleanText(a.activityName)}`,
              formName: a.activityName || 'Climate-Resilient Agriculture (CRA)',
              village: cleanText(a.village),
              district: cleanText(a.districtName),
              state: cleanText(a.stateName),
              entityName: cleanText(a.nameOfFarmer),
              detail: a.season ? `${cleanText(a.activityName)} (${a.season})` : cleanText(a.activityName),
              keyMetric:
                toNum(a.unit1Value) > 0
                  ? `${toNum(a.unit1Value)} ${a.unit1Name || ''}`.trim()
                  : craAreaHa > 0
                    ? `${craAreaHa.toFixed(2)} Ha`
                    : '—',
              costCategoryName: cleanText(a.costCategoryName),
              costCentreName: cleanText(a.costCentreName),
              areaHa: craAreaHa,
              amountRs: 0,
              date: a.entryDate || formatDateShort(a.createdAt),
            };
          }),
          ...filtered.trainings.map((t) => {
            const mId = getDisplayMeetingId(t);
            const summary = getMeetingParticipantSummary(t);
            return {
              _rawRecord: t,
              _tabId: 'trainings',
              _title: `Form 2: Meeting #${mId} — ${cleanText(t.activityName)}`,
              _subtitle: `${cleanText(t.village)} · ${t.dateOfTrainingMeeting || ''}`,
              formName: 'Form 2: Trainings & Meetings',
              village: cleanText(t.village),
              district: cleanText(t.districtName),
              state: cleanText(t.stateName),
              entityName: `Meeting #${mId} · ${summary.namesPreview}`,
              detail: cleanText(t.activityName || t.agenda),
              keyMetric: `${summary.count} ${summary.count === 1 ? 'beneficiary' : 'beneficiaries'} · ${cleanText(t.beneficiaryType)}`,
              costCategoryName: cleanText(t.costCategoryName),
              costCentreName: cleanText(t.costCentreName),
              areaHa: 0,
              amountRs: 0,
              date: t.dateOfTrainingMeeting || formatDateShort(t.createdAt),
            };
          }),
          ...filtered.nutritionLogs.map((n) => ({
            _rawRecord: n,
            _tabId: 'nutrition',
            _title: `Form 3: Health & Nutrition — ${cleanText(n.nameOfFarmer)}`,
            _subtitle: `${cleanText(n.village)} · ${cleanText(n.activityName)}`,
            formName: 'Form 3: Health & Nutrition',
            village: cleanText(n.village),
            district: cleanText(n.districtName),
            state: cleanText(n.stateName),
            entityName: cleanText(n.nameOfFarmer),
            detail: cleanText(n.activityName),
            keyMetric: `${toNum(n.areaHa).toFixed(2)} Ha`,
            costCategoryName: cleanText(n.costCategoryName),
            costCentreName: cleanText(n.costCentreName),
            areaHa: toNum(n.areaHa),
            amountRs: 0,
            date: n.entryDate || formatDateShort(n.createdAt),
          })),
          ...filtered.convergences.map((c) => ({
            _rawRecord: c,
            _tabId: 'convergence',
            _title: `Form 4: Convergence — ${cleanText(c.nameOfBeneficiary)}`,
            _subtitle: `${cleanText(c.village)} · ${cleanText(c.scheme)}`,
            formName: 'Form 4: Convergence',
            village: cleanText(c.village),
            district: cleanText(c.districtName),
            state: cleanText(c.stateName),
            entityName: cleanText(c.nameOfBeneficiary),
            detail: c.workStatus ? `${cleanText(c.activityName)} (${c.workStatus})` : cleanText(c.activityName),
            keyMetric: `₹${Math.round(toNum(c.estimatedAmount)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(c.costCategoryName),
            costCentreName: cleanText(c.costCentreName),
            areaHa: toNum(c.areaCoveredHa) || toNum(c.areaPlannedHa),
            amountRs: toNum(c.estimatedAmount),
            date: c.sanctionDate || formatDateShort(c.createdAt),
          })),
          ...filtered.sprinklers.map((s) => ({
            _rawRecord: s,
            _tabId: 'sprinkler',
            _title: `Beneficiary Cash Contribution Register — ${cleanText(s.nameOfFarmer)}`,
            _subtitle: `${cleanText(s.village)} · ${cleanText(s.activity)}`,
            formName: 'Beneficiary Cash Contribution Register',
            village: cleanText(s.village),
            district: cleanText(s.districtName),
            state: cleanText(s.stateName),
            entityName: cleanText(s.nameOfFarmer),
            detail: `${cleanText(s.activity)} (Khasra ${cleanText(s.khasraNo)})`,
            keyMetric: `${toNum(s.areaCoveredHac).toFixed(2)} Ha · ₹${Math.round(
              toNum(s.contributionAmount)
            ).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(s.costCategoryName),
            costCentreName: cleanText(s.costCentreName),
            areaHa: toNum(s.areaCoveredHac),
            amountRs: toNum(s.contributionAmount),
            date: s.entryDate || formatDateShort(s.createdAt),
          })),
          ...filtered.cropDemoRecords.map((c) => ({
            _rawRecord: c,
            _tabId: 'cropDemo',
            _title: `Form 8: Crop Demo — ${cleanText(c.nameOfFarmer)}`,
            _subtitle: `${cleanText(c.village)} · ${cleanText(c.nameOfProject)}`,
            formName: 'Form 8: Crop Demo Sheet',
            village: cleanText(c.village),
            district: cleanText(c.dist || c.districtName),
            state: cleanText(c.stateName),
            entityName: cleanText(c.nameOfFarmer),
            detail: `${cleanText(c.mainCrop)} → ${cleanText(c.demoCrop)}`,
            keyMetric: `Net Profit ₹${Math.round(toNum(c.netProfit)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(c.costCategoryName),
            costCentreName: cleanText(c.costCentreName),
            areaHa: toNum(c.totalAreaHa),
            amountRs: toNum(c.netProfit),
            date: c.sowingTransplantingDate || formatDateShort(c.createdAt),
          })),
          ...filtered.waterBudgets.map((w) => {
            const formattedMonthYear = formatMonthYearFY(w.monthYear, w.month) || w.monthYear || '—';
            return {
              _rawRecord: w,
              _tabId: 'waterBudget',
              _title: `Form 9: Water Budget — ${cleanText(w.village)}`,
              _subtitle: `${formattedMonthYear} · ${cleanText(w.status)}`,
              formName: 'Form 9: Water Budget',
              village: cleanText(w.village),
              district: cleanText(w.districtName),
              state: cleanText(w.stateName),
              entityName: `${cleanText(w.village)} (${formattedMonthYear})`,
              detail: `Status: ${cleanText(w.status)} · Rain ${toNum(w.rainfallMm)} mm`,
              keyMetric: `Bal ${toNum(w.finalWaterBalance).toFixed(2)} Cr.L`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: toNum(w.villageAreaHa),
              amountRs: 0,
              date: formatDateShort(w.createdAt),
            };
          }),
          ...filtered.netPlans.map((n) => ({
            _rawRecord: n,
            _tabId: 'netPlan',
            _title: `Form 10: भूमि नियोजन पत्रिका — ${cleanText(n.farmerName)}`,
            _subtitle: `${cleanText(n.village)} · Khasra ${cleanText(n.khasraNo)}`,
            formName: 'Form 10: भूमि नियोजन पत्रिका',
            village: cleanText(n.village),
            district: cleanText(n.districtName),
            state: cleanText(n.stateName),
            entityName: cleanText(n.farmerName),
            detail: `Khasra ${cleanText(n.khasraNo)} · Irrig ${toNum(n.irrigatedLandHa)} Ha`,
            keyMetric: `${toNum(n.totalAreaHa).toFixed(2)} Ha`,
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: toNum(n.totalAreaHa),
            amountRs: 0,
            date: n.planDate || formatDateShort(n.createdAt),
          })),
          ...filtered.rainfallLogs.map((r) => {
            const formattedMonthYear = formatMonthYearFY(r.monthYear, r.month, r.year) || '—';
            return {
              _rawRecord: r,
              _tabId: 'rainfall',
              _title: `Form 11: Daily Rainfall — ${cleanText(r.village)}`,
              _subtitle: `${formattedMonthYear} · Station ${cleanText(r.stationId)}`,
              formName: 'Form 11: Daily Rainfall Log',
              village: cleanText(r.village),
              district: cleanText(r.districtName),
              state: cleanText(r.stateName),
              entityName: `${cleanText(r.village)} (${formattedMonthYear})`,
              detail: `Station ${cleanText(r.stationId)} · ${cleanText(r.gaugeType)}`,
              keyMetric: `${toNum(r.totalMonthlyRainfallMm).toFixed(1)} mm (${toNum(
                r.totalRainyDays
              )} rainy d)`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: 0,
              amountRs: 0,
              date: r.entryDate || formatDateShort(r.createdAt),
            };
          }),
          ...filtered.dugwellLogs.map((d) => {
            const formattedHydroYear = formatYearFY(d.hydrologicalYear) || '—';
            return {
              _rawRecord: d,
              _tabId: 'dugwell',
              _title: `Form 12: Dugwell Monitoring — ${cleanText(d.village)}`,
              _subtitle: `${formattedHydroYear} · ${cleanText(d.monitoringFrequency)}`,
              formName: 'Form 12: Dugwell Groundwater',
              village: cleanText(d.village),
              district: cleanText(d.districtName),
              state: cleanText(d.stateName),
              entityName: `${cleanText(d.village)} (${formattedHydroYear})`,
              detail: `${d.totalObservationWells} wells · ${cleanText(d.monitoringFrequency)}${d.watershedName ? ` · ${d.watershedName}` : ''}`,
              keyMetric:
                typeof d.netSeasonalRiseM === 'number'
                  ? `${d.netSeasonalRiseM >= 0 ? '+' : ''}${d.netSeasonalRiseM.toFixed(2)} m rise (${d.totalMeasurementsLogged} logs)`
                  : `${toNum(d.totalMeasurementsLogged)} readings`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: 0,
              amountRs: 0,
              date: d.entryDate || formatDateShort(d.createdAt),
            };
          }),
          ...(filtered.waterStorageStructures || []).map((w) => {
            const vol = Number.isFinite(Number(w.volumeM3)) && Number(w.volumeM3) > 0 ? Number(w.volumeM3) : 0;
            return {
              _rawRecord: w,
              _tabId: 'waterStorageStructure',
              _title: `WHS: ${cleanText(w.structureType)} — ${cleanText(w.village)}`,
              _subtitle: `${cleanText(w.ownership)} · ${cleanText(w.workStatus)}`,
              formName: 'Water Storage Structure (WHS)',
              village: cleanText(w.village),
              district: cleanText(w.districtName),
              state: cleanText(w.stateName),
              entityName: `${cleanText(w.beneficiaryName || w.ownership)} (${cleanText(w.structureType)})`,
              detail: `${cleanText(w.workStatus)} · ${cleanText(w.typeOfWork)} · ${w.khasraNumber ? `Khasra: ${w.khasraNumber}` : 'No Khasra'}`,
              keyMetric: `${vol.toFixed(2)} m³ (${(vol / 1000).toFixed(3)} TCM)`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: toNum(w.totalAreaHa),
              amountRs: toNum(w.totalActualExpenses),
              date: w.entryDate || w.workStartingDate || formatDateShort(w.createdAt),
            };
          }),
          ...(filtered.swcWorks || []).map((s) => {
            const ew = Number.isFinite(Number(s.earthworkCum)) && Number(s.earthworkCum) > 0 ? Number(s.earthworkCum) : 0;
            const areaTreated = Number.isFinite(Number(s.areaTreatedHa)) && Number(s.areaTreatedHa) > 0 ? Number(s.areaTreatedHa) : 0;
            return {
              _rawRecord: s,
              _tabId: 'swcWork',
              _title: `SWC: ${cleanText(s.activityWork || s.swcWorkCategory)} — ${cleanText(s.village)}`,
              _subtitle: `${cleanText(s.swcWorkCategory)} · ${cleanText(s.workStatus)}`,
              formName: 'Soil & Water Conservation (SWC) Works',
              village: cleanText(s.village),
              district: cleanText(s.districtName),
              state: cleanText(s.stateName),
              entityName: `${cleanText(s.beneficiaryName || s.ownership)} (${cleanText(s.activityWork || s.swcWorkCategory)})`,
              detail: `${cleanText(s.swcWorkCategory)} · ${cleanText(s.workStatus)} · ${cleanText(s.typeOfWork)}`,
              keyMetric: s.hasDimensions === 'Yes' ? `${ew.toFixed(2)} m³ · ${areaTreated.toFixed(2)} ha` : `${areaTreated.toFixed(2)} ha${toNum(s.saplingsSlipsCount) > 0 ? ` · ${toNum(s.saplingsSlipsCount)} saplings` : ''}`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: areaTreated,
              amountRs: toNum(s.totalActualExpenses),
              date: s.entryDate || s.workStartingDate || formatDateShort(s.createdAt),
            };
          }),
          ...filtered.cropCuttingLogs.map((c) => {
            const formattedYear = formatYearFY(c.year, c.entryDate);
            return {
              _rawRecord: c,
              _tabId: 'cropCutting',
              _title: `Form 13: Crop Cutting Data — ${cleanText(c.village)}`,
              _subtitle: `${c.crop || 'Crop'} · ${c.season || ''} ${formattedYear}`.trim(),
              formName: 'Form 13: Crop Cutting Data',
              village: cleanText(c.village),
              district: cleanText(c.districtName),
              state: cleanText(c.stateName),
              entityName: `${cleanText(c.village)} (${c.crop || 'Sheet'})`,
              detail: `${c.totalFarmerRows} farmer plots · ${c.season || '—'} ${formattedYear}`.trim(),
              keyMetric:
                typeof c.avgDemoProductivityKgHa === 'number'
                  ? `Demo ${Math.round(c.avgDemoProductivityKgHa)} kg/ha${
                      typeof c.productivityGainPct === 'number'
                        ? ` (${c.productivityGainPct >= 0 ? '+' : ''}${c.productivityGainPct.toFixed(1)}%)`
                        : ''
                    }`
                  : `${toNum(c.totalFarmerRows)} farmers`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: 0,
              amountRs: 0,
              date: c.entryDate || formatDateShort(c.createdAt),
            };
          }),
          ...(filtered.kharifCropSurveys || []).map((k) => {
            const fy = formatYearFY(k.surveyYear, k.entryDate);
            return {
              _rawRecord: k,
              _tabId: 'kharifCropSurvey',
              _title: `Kharif Crop & Area Survey — ${cleanText(k.farmerName)}`,
              _subtitle: `Khasra ${cleanText(k.khasraNumber)} · Kharif ${fy}`.trim(),
              formName: 'Kharif Crop & Area Survey',
              village: cleanText(k.village),
              district: cleanText(k.districtName),
              state: cleanText(k.stateName),
              entityName: `${cleanText(k.farmerName)} (ID #${cleanText(k.uniqueId)})`,
              detail: `Khasra ${cleanText(k.khasraNumber)} · ${cleanText(k.cropNamesSummary || 'Fallow')}`,
              keyMetric: `Sown ${toNum(k.totalAreaSownHa).toFixed(2)} ha · Net ₹${Math.round(toNum(k.netIncome)).toLocaleString('en-IN')}`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: toNum(k.totalAreaSownHa),
              amountRs: toNum(k.netIncome),
              date: k.entryDate || formatDateShort(k.createdAt),
            };
          }),
          ...(filtered.rabiCropSurveys || []).map((r) => {
            const fy = formatYearFY(r.surveyYear, r.entryDate);
            return {
              _rawRecord: r,
              _tabId: 'rabiCropSurvey',
              _title: `Rabi Crop & Area Survey — ${cleanText(r.farmerName)}`,
              _subtitle: `Khasra ${cleanText(r.khasraNumber)} · Rabi ${fy}`.trim(),
              formName: 'Rabi Crop & Area Survey',
              village: cleanText(r.village),
              district: cleanText(r.districtName),
              state: cleanText(r.stateName),
              entityName: `${cleanText(r.farmerName)} (ID #${cleanText(r.uniqueId)})`,
              detail: `Khasra ${cleanText(r.khasraNumber)} · ${cleanText(r.cropNamesSummary || 'Fallow')} · ${cleanText(r.irrigationSystem)}`,
              keyMetric: `Sown ${toNum(r.totalAreaSownHa).toFixed(2)} ha · Irrig ${toNum(r.totalIrrigatedAreaHa).toFixed(2)} ha · Net ₹${Math.round(toNum(r.netIncome)).toLocaleString('en-IN')}`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: toNum(r.totalAreaSownHa),
              amountRs: toNum(r.netIncome),
              date: r.entryDate || formatDateShort(r.createdAt),
            };
          }),
          ...(filtered.zaidCropSurveys || []).map((z) => {
            const fy = formatYearFY(z.surveyYear, z.entryDate);
            return {
              _rawRecord: z,
              _tabId: 'zaidCropSurvey',
              _title: `Zaid Crop & Area Survey — ${cleanText(z.farmerName)}`,
              _subtitle: `Khasra ${cleanText(z.khasraNumber)} · Zaid ${fy}`.trim(),
              formName: 'Zaid Crop & Area Survey',
              village: cleanText(z.village),
              district: cleanText(z.districtName),
              state: cleanText(z.stateName),
              entityName: `${cleanText(z.farmerName)} (ID #${cleanText(z.uniqueId)})`,
              detail: `Khasra ${cleanText(z.khasraNumber)} · ${cleanText(z.cropNamesSummary || 'Fallow')} · ${cleanText(z.irrigationSystem)}`,
              keyMetric: `Sown ${toNum(z.totalAreaSownHa).toFixed(2)} ha · Irrig ${toNum(z.totalIrrigatedAreaHa).toFixed(2)} ha · Net ₹${Math.round(toNum(z.netIncome)).toLocaleString('en-IN')}`,
              costCategoryName: '—',
              costCentreName: '—',
              areaHa: toNum(z.totalAreaSownHa),
              amountRs: toNum(z.netIncome),
              date: z.entryDate || formatDateShort(z.createdAt),
            };
          }),
          ...(filtered.landRecords || []).map((l) => ({
            _rawRecord: l,
            _tabId: 'landRecords',
            _title: `Land Records Detail — Khasra ${cleanText(l.khasraNumber)}`,
            _subtitle: `${cleanText(l.village)} · ${cleanText(l.ownershipType)}`,
            formName: 'Land Records Detail',
            village: cleanText(l.village),
            district: cleanText(l.districtName),
            state: cleanText(l.stateName),
            entityName: l.farmerName || `Khasra ${cleanText(l.khasraNumber)}`,
            detail: `${cleanText(l.ownershipType)} · ${cleanText(l.landType)} · ${cleanText(l.irrigationStatus)}`,
            keyMetric: `Cultivable ${toNum(l.cultivableAreaHa).toFixed(2)} ha · Net Sown ${toNum(l.netSownAreaHa).toFixed(2)} ha`,
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: toNum(l.cultivableAreaHa),
            amountRs: 0,
            date: l.entryDate || formatDateShort(l.createdAt),
          })),
          ...(filtered.financeGrants || []).map((g) => ({
            _rawRecord: g,
            _tabId: 'financeGrants',
            _title: `Grant ${cleanText(g.grantCode)} — ${cleanText(g.grantTitle)}`,
            _subtitle: `${cleanText(g.donorName)} · ${cleanText(g.status)}`,
            formName: 'Finance: Grants & Receipts',
            village: cleanText(g.village),
            district: cleanText(g.districtName),
            state: cleanText(g.stateName),
            entityName: cleanText(g.donorName || g.grantTitle),
            detail: `${cleanText(g.grantTitle)} (${cleanText(g.status)})`,
            keyMetric: `₹${Math.round(toNum(g.sanctionedAmount)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(g.costCategoryName),
            costCentreName: cleanText(g.costCentreName),
            areaHa: 0,
            amountRs: toNum(g.sanctionedAmount),
            date: formatDateShort(g.receiptDate || g.createdAt),
          })),
          ...(filtered.financeMasters || []).map((m) => ({
            _rawRecord: m,
            _tabId: 'financeMasters',
            _title: `Finance Master — ${cleanText(m.name)}`,
            _subtitle: `${cleanText(m.itemType)} · ${cleanText(m.status)}`,
            formName: 'Finance: Head & Activity Master',
            village: cleanText(m.village),
            district: cleanText(m.districtName),
            state: cleanText(m.stateName),
            entityName: cleanText(m.name),
            detail: `${cleanText(m.itemType)} · Code ${cleanText(m.code)}`,
            keyMetric: cleanText(m.status),
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(m.createdAt),
          })),
          ...(filtered.financeBudgets || []).map((b) => ({
            _rawRecord: b,
            _tabId: 'financeBudgets',
            _title: `Budget ${cleanText(b.budgetCode)} — ${cleanText(b.budgetHead)}`,
            _subtitle: `${cleanText(b.subHead)} · ${cleanText(b.status)}`,
            formName: 'Finance: Budget Master',
            village: cleanText(b.village),
            district: cleanText(b.districtName),
            state: cleanText(b.stateName),
            entityName: cleanText(b.budgetHead),
            detail: `${cleanText(b.subHead)} (${cleanText(b.status)})`,
            keyMetric: `₹${Math.round(toNum(b.revisedAmount || b.allocatedAmount)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(b.costCategoryName),
            costCentreName: cleanText(b.costCentreName),
            areaHa: 0,
            amountRs: toNum(b.revisedAmount || b.allocatedAmount),
            date: formatDateShort(b.createdAt),
          })),
          ...(filtered.financeExpenses || []).map((e) => ({
            _rawRecord: e,
            _tabId: 'financeExpenses',
            _title: `Expense ${cleanText(e.voucherNo)} — ${cleanText(e.vendorPayeeName)}`,
            _subtitle: `${cleanText(e.budgetHead)} · ${cleanText(e.approvalStatus)}`,
            formName: 'Finance: Expense Entry',
            village: cleanText(e.village),
            district: cleanText(e.districtName),
            state: cleanText(e.stateName),
            entityName: cleanText(e.vendorPayeeName),
            detail: `${cleanText(e.budgetHead)} (${cleanText(e.approvalStatus)})`,
            keyMetric: `₹${Math.round(toNum(e.netAmount || e.grossAmount)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(e.costCategoryName),
            costCentreName: cleanText(e.costCentreName),
            areaHa: 0,
            amountRs: toNum(e.netAmount || e.grossAmount),
            date: formatDateShort(e.expenseDate || e.createdAt),
          })),
          ...(filtered.financeBeneficiaryAccounts || []).map((a) => ({
            _rawRecord: a,
            _tabId: 'financeBeneficiaryAccounts',
            _title: `Beneficiary A/C — ${cleanText(a.beneficiaryName)}`,
            _subtitle: `${cleanText(a.bankName)} · ${cleanText(a.village)}`,
            formName: 'Finance: Beneficiary Accounts',
            village: cleanText(a.village),
            district: cleanText(a.districtName),
            state: cleanText(a.stateName),
            entityName: cleanText(a.beneficiaryName),
            detail: `${cleanText(a.bankName)} · IFSC ${cleanText(a.ifscCode)}`,
            keyMetric: cleanText(a.beneficiaryUniqueId),
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(a.createdAt),
          })),
          ...(filtered.financeVendorAccounts || []).map((v) => ({
            _rawRecord: v,
            _tabId: 'financeVendorAccounts',
            _title: `Vendor — ${cleanText(v.legalName || v.tradeName)}`,
            _subtitle: `${cleanText(v.vendorType)} · ${cleanText(v.status)}`,
            formName: 'Finance: Vendor Accounts',
            village: cleanText(v.village),
            district: cleanText(v.vendorDistrict || v.districtName),
            state: cleanText(v.vendorState || v.stateName),
            entityName: cleanText(v.legalName || v.tradeName),
            detail: `${cleanText(v.vendorType)} (${cleanText(v.status)})`,
            keyMetric: cleanText(v.gstinUin || v.panNumber),
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(v.createdAt),
          })),
          ...(filtered.costCategories || []).map((c) => ({
            _rawRecord: c,
            _tabId: 'financeCostCentres',
            _title: `Cost Category — ${cleanText(c.name)}`,
            _subtitle: `${cleanText(c.code)} · ${cleanText(c.status)}`,
            formName: 'Finance: Cost Categories',
            village: cleanText(c.village),
            district: cleanText(c.districtName),
            state: cleanText(c.stateName),
            entityName: cleanText(c.name),
            detail: `${cleanText(c.allocationScope)} (${cleanText(c.status)})`,
            keyMetric: cleanText(c.code),
            costCategoryName: cleanText(c.name),
            costCentreName: '—',
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(c.createdAt),
          })),
          ...(filtered.costCentres || []).map((c) => ({
            _rawRecord: c,
            _tabId: 'financeCostCentres',
            _title: `Cost Centre — ${cleanText(c.name)}`,
            _subtitle: `${cleanText(c.costCategoryName)} · ${cleanText(c.status)}`,
            formName: 'Finance: Cost Centres',
            village: cleanText(c.village),
            district: cleanText(c.districtName),
            state: cleanText(c.stateName),
            entityName: cleanText(c.name),
            detail: `${cleanText(c.centreType)} (${cleanText(c.status)})`,
            keyMetric: cleanText(c.code),
            costCategoryName: cleanText(c.costCategoryName),
            costCentreName: cleanText(c.name),
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(c.createdAt),
          })),
          ...(filtered.financeWorkOrders || []).map((w) => ({
            _rawRecord: w,
            _tabId: 'financeWorkOrders',
            _title: `WO ${cleanText(w.workOrderNo)} — ${cleanText(w.workTitle)}`,
            _subtitle: `${cleanText(w.vendorName)} · ${cleanText(w.orderStatus)}`,
            formName: 'Finance: Work Order Book',
            village: cleanText(w.village),
            district: cleanText(w.districtName),
            state: cleanText(w.stateName),
            entityName: cleanText(w.vendorName),
            detail: `${cleanText(w.workTitle)} (${cleanText(w.orderStatus)})`,
            keyMetric: `₹${Math.round(toNum(w.grossWorkOrderValue)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(w.costCategoryName),
            costCentreName: cleanText(w.costCentreName),
            areaHa: 0,
            amountRs: toNum(w.grossWorkOrderValue),
            date: formatDateShort(w.workOrderDate || w.createdAt),
          })),
          ...(filtered.financePurchaseOrders || []).map((p) => ({
            _rawRecord: p,
            _tabId: 'financePurchaseOrders',
            _title: `PO ${cleanText(p.poNumber)} — ${cleanText(p.vendorName)}`,
            _subtitle: `${cleanText(p.deliveryGodownName)} · ${cleanText(p.poStatus)}`,
            formName: 'Finance: Purchase Order Book',
            village: cleanText(p.village),
            district: cleanText(p.districtName),
            state: cleanText(p.stateName),
            entityName: cleanText(p.vendorName),
            detail: `PO ${cleanText(p.poNumber)} (${cleanText(p.poStatus)})`,
            keyMetric: `₹${Math.round(toNum(p.grandTotalPoValue)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(p.costCategoryName),
            costCentreName: cleanText(p.costCentreName),
            areaHa: 0,
            amountRs: toNum(p.grandTotalPoValue),
            date: formatDateShort(p.poDate || p.createdAt),
          })),
          ...(filtered.inventoryGodowns || []).map((g) => ({
            _rawRecord: g,
            _tabId: 'inventoryGodowns',
            _title: `Godown — ${cleanText(g.name)}`,
            _subtitle: `${cleanText(g.godownType)} · ${cleanText(g.status)}`,
            formName: 'Inventory: Godown & Store Master',
            village: cleanText(g.village),
            district: cleanText(g.districtName),
            state: cleanText(g.stateName),
            entityName: cleanText(g.name),
            detail: `${cleanText(g.godownType)} · ${cleanText(g.storeInchargeName)}`,
            keyMetric: cleanText(g.status),
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(g.createdAt),
          })),
          ...(filtered.inventoryItems || []).map((it) => ({
            _rawRecord: it,
            _tabId: 'inventoryCatalog',
            _title: `Item — ${cleanText(it.itemName)}`,
            _subtitle: `${cleanText(it.itemCategory)} · ${cleanText(it.currentGodownName)}`,
            formName: 'Inventory: Item & Asset Catalog',
            village: cleanText(it.village),
            district: cleanText(it.districtName),
            state: cleanText(it.stateName),
            entityName: cleanText(it.itemName),
            detail: `${cleanText(it.itemCategory)} · ${cleanText(it.currentGodownName)}`,
            keyMetric: `₹${Math.round(toNum(it.purchaseValue)).toLocaleString('en-IN')}`,
            costCategoryName: '—',
            costCentreName: '—',
            areaHa: 0,
            amountRs: toNum(it.purchaseValue),
            date: formatDateShort(it.purchaseDate || it.createdAt),
          })),
          ...(filtered.inventoryStockEntries || []).map((s) => ({
            _rawRecord: s,
            _tabId: 'inventoryCatalog',
            _title: `Stock Inward — ${cleanText(s.itemName)}`,
            _subtitle: `${cleanText(s.entryType)} · ${cleanText(s.godownName)}`,
            formName: 'Inventory: Stock Inward',
            village: cleanText(s.village),
            district: cleanText(s.districtName),
            state: cleanText(s.stateName),
            entityName: cleanText(s.itemName),
            detail: `${cleanText(s.entryType)} · ${toNum(s.quantity)} ${s.unit}`,
            keyMetric: `₹${Math.round(toNum(s.totalValue)).toLocaleString('en-IN')}`,
            costCategoryName: cleanText(s.costCategoryName),
            costCentreName: cleanText(s.costCentreName),
            areaHa: 0,
            amountRs: toNum(s.totalValue),
            date: formatDateShort(s.entryDate || s.createdAt),
          })),
          ...(filtered.inventoryTransfers || []).map((t) => ({
            _rawRecord: t,
            _tabId: 'inventoryTransfers',
            _title: `Transfer ${cleanText(t.challanRefNo)} — ${cleanText(t.itemName)}`,
            _subtitle: `${cleanText(t.fromGodownName)} → ${cleanText(t.toGodownName)}`,
            formName: 'Inventory: Stock Transfers',
            village: cleanText(t.toVillage || t.village),
            district: cleanText(t.districtName),
            state: cleanText(t.stateName),
            entityName: cleanText(t.itemName),
            detail: `${cleanText(t.fromGodownName)} → ${cleanText(t.toGodownName)}`,
            keyMetric: `${toNum(t.quantity)} ${t.unit}`,
            costCategoryName: cleanText(t.costCategoryName),
            costCentreName: cleanText(t.costCentreName),
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(t.transferDate || t.createdAt),
          })),
          ...(filtered.inventoryAllocations || []).map((a) => ({
            _rawRecord: a,
            _tabId: 'inventoryAllocations',
            _title: `Allocation ${cleanText(a.allocationRefNo)} — ${cleanText(a.itemName)}`,
            _subtitle: `${cleanText(a.recipientName)} (${cleanText(a.recipientType)})`,
            formName: 'Inventory: Allocations',
            village: cleanText(a.village),
            district: cleanText(a.districtName),
            state: cleanText(a.stateName),
            entityName: cleanText(a.recipientName),
            detail: `${cleanText(a.itemName)} · ${toNum(a.quantity)} ${a.unit}`,
            keyMetric: cleanText(a.recipientType),
            costCategoryName: cleanText(a.costCategoryName),
            costCentreName: cleanText(a.costCentreName),
            areaHa: 0,
            amountRs: 0,
            date: formatDateShort(a.handoverDate || a.createdAt),
          })),
        ];

        return {
          formTitle: 'All Forms (Combined Master Table)',
          openTabId: 'dashboard',
          exportFileName: 'Table_All_Forms_Combined',
          columns: [
            { key: 'formName', label: 'Form Module' },
            { key: 'date', label: 'Date' },
            { key: 'village', label: 'Village' },
            { key: 'district', label: 'District' },
            { key: 'state', label: 'State' },
            { key: 'entityName', label: 'Farmer / Participant / Village' },
            { key: 'detail', label: 'Activity / Plan Detail' },
            { key: 'keyMetric', label: 'Primary Metric' },
            { key: 'costCategoryName', label: 'Cost Category' },
            { key: 'costCentreName', label: 'Cost Centre' },
            { key: 'areaHa', label: 'Area (Ha)', align: 'right', numeric: true, sumSuffix: ' Ha' },
            { key: 'amountRs', label: 'Value / Fund', align: 'right', numeric: true, sumPrefix: '₹' },
          ],
          rows: unifiedRows,
        };
      }
    }
  }, [selectedForm, filtered, selectedCustomForm, customSubs, filters, scopedProjects, projectLocations, beneficiaryFamilyByUid]);

  const familyFilterOptions = useMemo(() => {
    if (!supportsFamilyFilter) return [];
    const counts = new Map<string, number>();
    for (const r of rows) {
      const fam = String(r.familyUniqueId ?? '').trim();
      if (fam && fam !== '—') {
        counts.set(fam, (counts.get(fam) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([familyUniqueId, count]) => ({ familyUniqueId, count }))
      .sort((a, b) => a.familyUniqueId.localeCompare(b.familyUniqueId));
  }, [supportsFamilyFilter, rows]);

  // Search + Family Filter + Sort
  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = rows;
    if (supportsFamilyFilter && familyFilter !== 'ALL') {
      list = list.filter((row) => String(row.familyUniqueId ?? '').trim() === familyFilter);
    }
    if (q) {
      list = list.filter((row) =>
        columns.some((col) =>
          String(row[col.key] ?? '')
            .toLowerCase()
            .includes(q)
        )
      );
    }

    if (sortCol) {
      const colDef = columns.find((c) => c.key === sortCol);
      list = [...list].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (colDef?.numeric) {
          return sortDir === 'asc' ? toNum(av) - toNum(bv) : toNum(bv) - toNum(av);
        }
        const sa = String(av ?? '').toLowerCase();
        const sb = String(bv ?? '').toLowerCase();
        return sortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
      });
    }
    return list;
  }, [rows, searchQuery, familyFilter, supportsFamilyFilter, sortCol, sortDir, columns]);

  // Numeric column totals for footer
  const columnTotals = useMemo(() => {
    const sums: Record<string, number> = {};
    columns.forEach((col) => {
      if (col.numeric) {
        sums[col.key] = visibleRows.reduce((acc, r) => acc + toNum(r[col.key]), 0);
      }
    });
    return sums;
  }, [columns, visibleRows]);

  const toggleSort = (key: string) => {
    if (sortCol === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(key);
      setSortDir('asc');
    }
  };

  const hasNumericColumns = columns.some((c) => c.numeric);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="bg-[#DCE5FC] rounded-xl border border-[#c0d0f8] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Table2 className="w-5 h-5 text-blue-600 shrink-0" />
              <h3 className="text-lg font-bold text-slate-900">
                All Forms Tabular Records
              </h3>
            </div>
            <p className="text-xs text-slate-700 mt-1">
              Select any form from the dropdown to inspect all submitted records in spreadsheet view with live totals and CSV export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {openTabId !== 'dashboard' && (
              <button
                type="button"
                onClick={() => onOpenFormTab(openTabId)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Entry Form</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const exportableRows = visibleRows.map((row) => {
                  const ordered: Record<string, any> = {};
                  for (const col of columns) {
                    const raw = row[col.key];
                    ordered[col.label] =
                      raw === undefined || raw === null || String(raw).trim() === '—'
                        ? ''
                        : raw;
                  }
                  return ordered;
                });
                onExportCSV(exportableRows, exportFileName);
              }}
              disabled={visibleRows.length === 0}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Table CSV</span>
            </button>
          </div>
        </div>

        {/* Form Selector Dropdown + Live Search */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-[#c0d0f8]">
          <div className="md:col-span-6">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Select Form Dataset
            </label>
            <select
              value={selectedForm}
              onChange={(e) => onChangeSelectedForm(e.target.value as FormSelectionKey)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              <option value="all">
                All Forms Combined ({analytics.totals.totalFormEntries} entries)
              </option>
              <optgroup label="Baseline &amp; Household Data">
                <option value="beneficiaries">
                  Beneficiary Register ({filtered.beneficiaries.length})
                </option>
                <option value="landRecords">
                  Land Records Detail ({(filtered.landRecords || []).length})
                </option>
              </optgroup>
              <optgroup label="Climate-Resilient Agriculture (CRA)">
                <option value="activities">
                  All CRA Forms Combined ({filtered.activities.length})
                </option>
                <option value="cra:crop_rotation_practices">
                  CRA: Crop Rotation Practices ({filtered.activities.filter((a) => matchCraSubForm(a, 'crop_rotation_practices')).length})
                </option>
                <option value="cra:soil_health_card_reports">
                  CRA: Soil Health Card Reports ({filtered.activities.filter((a) => matchCraSubForm(a, 'soil_health_card_reports')).length})
                </option>
                <option value="cra:mixed_intercropping">
                  CRA: Mixed &amp; Intercropping ({filtered.activities.filter((a) => matchCraSubForm(a, 'mixed_intercropping')).length})
                </option>
                <option value="cra:organic_fertilizers_formulations">
                  CRA: Use of Organic Fertilizers &amp; Organic Formulations (
                  {filtered.activities.filter((a) => matchCraSubForm(a, 'organic_fertilizers_formulations')).length})
                </option>
              </optgroup>
              <optgroup label="Pre-defined Forms &amp; Watershed">
                <option value="trainings">
                  Form 2: Trainings &amp; Meetings ({filtered.trainings.length})
                </option>
                <option value="nutritionLogs">
                  Form 3: Health &amp; Nutrition ({filtered.nutritionLogs.length})
                </option>
                <option value="convergences">
                  Form 4: Convergence Projects ({filtered.convergences.length})
                </option>
                <option value="sprinklers">
                  Beneficiary Cash Contribution Register ({filtered.sprinklers.length})
                </option>
                <option value="cropDemoRecords">
                  Form 8: Crop Demo Sheet ({filtered.cropDemoRecords.length})
                </option>
                <option value="waterBudgets">
                  Form 9: पानी का बजट / Water Budget ({filtered.waterBudgets.length})
                </option>
                <option value="netPlans">
                  Form 10: भूमि नियोजन पत्रिका / Net Plan ({filtered.netPlans.length})
                </option>
                <option value="rainfallLogs">
                  Form 11: Daily Rainfall Measurement ({filtered.rainfallLogs.length})
                </option>
                <option value="dugwellLogs">
                  Form 12: Dugwell Groundwater Monitoring ({filtered.dugwellLogs.length})
                </option>
                <option value="waterStorageStructures">
                  Water Storage Structure (WHS) Details ({(filtered.waterStorageStructures || []).length})
                </option>
                <option value="swcWorks">
                  Soil &amp; Water Conservation (SWC) Works ({(filtered.swcWorks || []).length})
                </option>
                <option value="cropCuttingLogs">
                  Form 13: Crop Cutting Data ({filtered.cropCuttingLogs.length})
                </option>
              </optgroup>
              <optgroup label="Surveys">
                <option value="kharifCropSurveys">
                  Kharif Crop &amp; Area Survey ({(filtered.kharifCropSurveys || []).length})
                </option>
                <option value="rabiCropSurveys">
                  Rabi Crop &amp; Area Survey ({(filtered.rabiCropSurveys || []).length})
                </option>
                <option value="zaidCropSurveys">
                  Zaid Crop &amp; Area Survey ({(filtered.zaidCropSurveys || []).length})
                </option>
              </optgroup>
              <optgroup label="Finance &amp; Grants Management">
                <option value="financeGrants">
                  Finance: Grants &amp; Fund Receipts ({(filtered.financeGrants || []).length})
                </option>
                <option value="financeMasters">
                  Finance: Head &amp; Activity Master ({(filtered.financeMasters || []).length})
                </option>
                <option value="financeBudgets">
                  Finance: Budget Master ({(filtered.financeBudgets || []).length})
                </option>
                <option value="financeExpenses">
                  Finance: Expense Entry ({(filtered.financeExpenses || []).length})
                </option>
                <option value="financeBeneficiaryAccounts">
                  Finance: Beneficiary Accounts ({(filtered.financeBeneficiaryAccounts || []).length})
                </option>
                <option value="financeVendorAccounts">
                  Finance: Vendor Accounts ({(filtered.financeVendorAccounts || []).length})
                </option>
                <option value="costCategories">
                  Finance: Cost Categories ({(filtered.costCategories || []).length})
                </option>
                <option value="costCentres">
                  Finance: Cost Centres ({(filtered.costCentres || []).length})
                </option>
                <option value="financeWorkOrders">
                  Finance: Work Order Book ({(filtered.financeWorkOrders || []).length})
                </option>
                <option value="financePurchaseOrders">
                  Finance: Purchase Order Book ({(filtered.financePurchaseOrders || []).length})
                </option>
              </optgroup>
              <optgroup label="Inventory &amp; Stock Management">
                <option value="inventoryGodowns">
                  Inventory: Godown &amp; Store Master ({(filtered.inventoryGodowns || []).length})
                </option>
                <option value="inventoryItems">
                  Inventory: Item &amp; Asset Catalog ({(filtered.inventoryItems || []).length})
                </option>
                <option value="inventoryStockEntries">
                  Inventory: Opening &amp; Stock Inward ({(filtered.inventoryStockEntries || []).length})
                </option>
                <option value="inventoryTransfers">
                  Inventory: Stock &amp; Asset Transfers ({(filtered.inventoryTransfers || []).length})
                </option>
                <option value="inventoryAllocations">
                  Inventory: Village &amp; Beneficiary Allocations ({(filtered.inventoryAllocations || []).length})
                </option>
              </optgroup>
              {filtered.customForms.length > 0 && (
                <optgroup label="Create Own Forms">
                  {filtered.customForms.map((cf) => (
                    <option key={cf.id} value={`custom:${cf.id}`}>
                      Temp Form: {cf.title}
                      {typeof cf.submissionCount === 'number' ? ` (${cf.submissionCount})` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className={supportsFamilyFilter && familyFilterOptions.length > 0 ? 'md:col-span-3' : 'md:col-span-6'}>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Search Within Table
            </label>
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter rows by farmer name, family ID, village, crop, khasra..."
                  className="w-full pl-3 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
            </div>
          </div>

          {supportsFamilyFilter && familyFilterOptions.length > 0 && (
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Filter by Family Unique ID
              </label>
              <select
                value={familyFilter}
                onChange={(e) => setFamilyFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              >
                <option value="ALL">All Families ({familyFilterOptions.length})</option>
                {familyFilterOptions.map((f) => (
                  <option key={f.familyUniqueId} value={f.familyUniqueId}>
                    {f.familyUniqueId} ({f.count})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Active Scope Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{formTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {visibleRows.length} {visibleRows.length === 1 ? 'record' : 'records'}
            </span>
            {!hideScopeResetBanner && hasActiveFilters && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-700 font-medium">
                  Filtered by:{' '}
                  {[
                    filters.organization !== 'ALL'
                      ? `Org: ${activeOrganization?.name || 'Selected'}`
                      : null,
                    filters.project !== 'ALL' ? 'Project Selected' : null,
                    filters.state !== 'ALL' ? `State: ${filters.state}` : null,
                    filters.district !== 'ALL' ? `District: ${filters.district}` : null,
                    filters.block !== 'ALL' ? `Block: ${filters.block}` : null,
                    filters.cluster !== 'ALL' ? `Cluster: ${filters.cluster}` : null,
                    filters.gramPanchayat !== 'ALL' ? `GP: ${filters.gramPanchayat}` : null,
                    filters.village !== 'ALL' ? `Village: ${filters.village}` : null,
                  ]
                    .filter(Boolean)
                    .join(' / ')}
                </span>
              </>
            )}
          </div>
          {!hideScopeResetBanner && hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Scope Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* High-Density Data Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loadingCustomSubs ? (
          <div className="py-16 text-center text-xs text-slate-500">
            Loading temporary form submissions from Cloud Database...
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <Table2 className="w-10 h-10 text-slate-300 mx-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-800">
                No matching records found for {formTitle}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {hasActiveFilters || searchQuery.trim()
                  ? 'Try clearing your Organization / Project / Geographic Hierarchy filters or search term.'
                  : 'Submit an entry in this form module to see records and calculations here.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {(hasActiveFilters || searchQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    onResetFilters();
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                >
                  Reset Filters
                </button>
              )}
              {openTabId !== 'dashboard' && (
                <button
                  type="button"
                  onClick={() => onOpenFormTab(openTabId)}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                >
                  Log First Entry
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[62vh]">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 text-right font-semibold w-10 border-r border-slate-200/70">
                    #
                  </th>
                  {columns.map((col) => {
                    const activeSort = sortCol === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`px-3 py-2.5 font-semibold whitespace-nowrap select-none ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={`inline-flex items-center gap-1 hover:text-slate-900 transition ${
                            col.align === 'right' ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>{col.label}</span>
                          {activeSort ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-blue-600" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-blue-600" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 text-slate-300" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap border-l border-slate-200/70">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {visibleRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-400 border-r border-slate-100">
                      {idx + 1}
                    </td>
                    {columns.map((col) => {
                      const rawVal = row[col.key];
                      const isMissing =
                        rawVal === undefined ||
                        rawVal === null ||
                        String(rawVal).trim() === '' ||
                        String(rawVal).trim() === '—';
                      const displayVal = col.numeric
                        ? isMissing
                          ? '—'
                          : `${col.sumPrefix || ''}${toNum(rawVal).toLocaleString('en-IN', {
                              maximumFractionDigits: 2,
                            })}`
                        : cleanText(rawVal);
                      return (
                        <td
                          key={col.key}
                          className={`px-3 py-2 whitespace-nowrap max-w-[240px] truncate ${
                            col.align === 'right'
                              ? 'text-right font-mono tabular-nums text-slate-900 font-medium'
                              : 'text-left text-slate-700'
                          }`}
                          title={displayVal}
                        >
                          {displayVal}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right whitespace-nowrap border-l border-slate-100">
                      <div className="inline-flex items-center gap-1">
                        {row._rawRecord && (
                          <button
                            type="button"
                            onClick={() =>
                              setViewingItem({
                                title: row._title || formTitle,
                                subtitle: row._subtitle,
                                tabId: row._tabId || openTabId,
                                record: row._rawRecord,
                              })
                            }
                            className="p-1.5 rounded text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                            title="View full record details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onEditRecord && row._rawRecord && row._tabId && row._tabId !== 'tempForms' && (
                          canEditRecordForProfile(profile, row._rawRecord, row._tabId) ? (
                            <button
                              type="button"
                              onClick={() => onEditRecord(row._tabId, row._rawRecord)}
                              className="p-1.5 rounded text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition"
                              title="Open in entry form & edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span
                              className="p-1.5 text-slate-300 cursor-not-allowed"
                              title="View-only: This form or village is read-only under your assigned permissions"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              {hasNumericColumns && (
                <tfoot className="sticky bottom-0 z-10 bg-slate-100 border-t border-slate-300 font-bold text-slate-900">
                  <tr>
                    <td className="px-3 py-2.5 text-right text-[11px] text-slate-600 border-r border-slate-200">
                      Total
                    </td>
                    {columns.map((col, cIdx) => {
                      if (col.numeric) {
                        const sum = columnTotals[col.key] || 0;
                        return (
                          <td
                            key={col.key}
                            className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap"
                          >
                            {col.sumPrefix || ''}
                            {sum.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            {col.sumSuffix || ''}
                          </td>
                        );
                      }
                      return (
                        <td key={col.key} className="px-3 py-2.5 text-left text-[11px] text-slate-500">
                          {cIdx === 0 ? `${visibleRows.length} rows` : ''}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2.5 border-l border-slate-200" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>

      <RecordDetailModal
        isOpen={!!viewingItem}
        onClose={() => setViewingItem(null)}
        title={viewingItem?.title || ''}
        subtitle={viewingItem?.subtitle}
        record={viewingItem?.record || null}
        onEdit={
          viewingItem &&
          onEditRecord &&
          viewingItem.tabId &&
          viewingItem.tabId !== 'tempForms' &&
          canEditRecordForProfile(profile, viewingItem.record, viewingItem.tabId)
            ? () => {
                const target = viewingItem;
                setViewingItem(null);
                onEditRecord(target.tabId, target.record);
              }
            : undefined
        }
      />
    </div>
  );
}
