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

      case 'cra:organic_fertilizers_formulations': {
        const organicActs = filtered.activities.filter((a) => {
          const fd = a.formData as Record<string, unknown> | undefined;
          return (
            fd?.relatedFormKey === 'organic_fertilizers_formulations' ||
            a.activityName === 'Use of Organic Fertilizers & Organic Formulations'
          );
        });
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
            const isOrganic =
              fd.relatedFormKey === 'organic_fertilizers_formulations' ||
              a.activityName === 'Use of Organic Fertilizers & Organic Formulations';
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
              _tabId: isOrganic ? 'cra:organic_fertilizers_formulations' : 'cra',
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
              <optgroup label="Pre-defined Forms (1–13)">
                <option value="activities">
                  Climate-Resilient Agriculture (CRA) ({filtered.activities.length})
                </option>
                <option value="cra:organic_fertilizers_formulations">
                  CRA: Use of Organic Fertilizers &amp; Organic Formulations (
                  {
                    filtered.activities.filter((a) => {
                      const fd = a.formData as Record<string, unknown> | undefined;
                      return (
                        fd?.relatedFormKey === 'organic_fertilizers_formulations' ||
                        a.activityName === 'Use of Organic Fertilizers & Organic Formulations'
                      );
                    }).length
                  }
                  )
                </option>
                <option value="trainings">
                  Form 2: Trainings & Meetings ({filtered.trainings.length})
                </option>
                <option value="nutritionLogs">
                  Form 3: Health & Nutrition ({filtered.nutritionLogs.length})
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
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter rows by farmer name, family ID, village, crop, khasra..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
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
