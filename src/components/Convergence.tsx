/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Beneficiary,
  CostAllocationSelection,
  CostCategoryRecord,
  CostCentreRecord,
  Form4Convergence,
  VillageType,
} from '../types';
import { generateId } from '../utils';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import CostAllocationFields, { EMPTY_COST_ALLOCATION } from './CostAllocationFields';
import {
  DatePeriodPicker,
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  YEAR_OPTIONS,
  formatYearFY,
  useGeoSelectionResolver,
} from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import {
  AlertCircle,
  Check,
  Compass,
  Download,
  Edit2,
  Eye,
  Layers,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface ConvergenceProps {
  convergences: Form4Convergence[];
  beneficiaries: Beneficiary[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
  onAdd: (c: Form4Convergence) => void;
  onUpdate: (c: Form4Convergence) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form4Convergence | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_DEPARTMENTS = [
  'Panchayat & Rural Development (MGNREGA)',
  'Department of Agriculture',
  'Department of Horticulture',
  'Water Resources Department',
  'Forest Department',
  'Animal Husbandry Department',
];

const DEFAULT_THEMES = [
  'Water Security & Soil Conservation',
  'Convergence Infrastructure',
  'Irrigation Enhancement',
  'Land Development',
  'Livelihood Asset Creation',
];

const DEFAULT_WORK_TYPES = [
  'Water Harvesting Structure',
  'Land Configuration & Bunding',
  'Irrigation Well / Dugwell',
  'Plantation / Horticulture',
  'Check Dam / Gabion',
];

const DEFAULT_ACTIVITIES = [
  'Farm Pond Construction',
  'Field Bunding / Medbandhi',
  'Kapildhara Dugwell',
  'Check Dam / Stop Dam',
  'Nala Treatment / Loose Boulder Structure',
  'Orchard Plantation',
];

const DEFAULT_IMPL_AGENCIES = [
  'Gram Panchayat',
  'Janpad Panchayat',
  'Department of Agriculture',
  'Watershed Committee',
  'RES / Irrigation Dept',
];

const DEFAULT_SCHEMES = [
  'MGNREGA',
  'PMKSY / WDC',
  'Kapildhara Scheme',
  'Balram Talab Yojana',
  'RKVY',
  'State Horticulture Mission',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'convergence_dept', label: 'Department' },
  { fieldKey: 'convergence_theme', label: 'Theme' },
  { fieldKey: 'convergence_work_type', label: 'Type of Work' },
  { fieldKey: 'convergence_activity', label: 'Activity Name' },
  { fieldKey: 'convergence_impl_by', label: 'Implementation Agency' },
  { fieldKey: 'convergence_scheme', label: 'Scheme Name' },
];

export default function Convergence({
  convergences,
  beneficiaries,
  costCategories = [],
  costCentres = [],
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: ConvergenceProps) {
  const resolveGeoSelection = useGeoSelectionResolver();
  const { activeOrganization } = usePortalConfig();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form4Convergence | null>(null);
  const [selectedMasterUniqueId, setSelectedMasterUniqueId] = useState('');

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);

  // Form Fields
  const [cluster, setCluster] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [samagraId, setSamagraId] = useState('');
  const [nameOfBeneficiary, setNameOfBeneficiary] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [beneficiaryType, setBeneficiaryType] = useState<'Direct' | 'Indirect' | ''>('');
  const [theme, setTheme] = useState('');
  const [khasraNo, setKhasraNo] = useState('');
  const [areaPlannedHa, setAreaPlannedHa] = useState<number | ''>('');
  const [nameOfDepartment, setNameOfDepartment] = useState('');
  const [typesOfActivitiesWork, setTypesOfActivitiesWork] = useState('');
  const [activityName, setActivityName] = useState('');

  // Period Metadata
  const [entryYear, setEntryYear] = useState('');
  const [month, setMonth] = useState('');
  const [entryDate, setEntryDate] = useState('');

  // Dimensions
  const [length, setLength] = useState<number | ''>('');
  const [width, setWidth] = useState<number | ''>('');
  const [height, setHeight] = useState<number | ''>('');
  const [volumeCum, setVolumeCum] = useState<number | ''>('');
  const [capacityCrLiter, setCapacityCrLiter] = useState<number | ''>('');

  // Location Coordinates
  const [lat, setLat] = useState<number | ''>('');
  const [long, setLong] = useState<number | ''>('');

  // Implementation / Schemes
  const [implementationBy, setImplementationBy] = useState('');
  const [scheme, setScheme] = useState('');
  const [estimatedAmount, setEstimatedAmount] = useState<number | ''>('');
  const [planSubmittedDate, setPlanSubmittedDate] = useState('');
  const [sanctionDate, setSanctionDate] = useState('');
  const [tsAs, setTsAs] = useState('');

  // Progress
  const [areaCoveredHa, setAreaCoveredHa] = useState<number | ''>('');
  const [workStatus, setWorkStatus] = useState<Form4Convergence['workStatus'] | ''>('');
  const [workStartingDate, setWorkStartingDate] = useState('');
  const [workCompletionDate, setWorkCompletionDate] = useState('');
  const [completionYear, setCompletionYear] = useState('');
  const [actualExpenses, setActualExpenses] = useState<number | ''>('');

  // Evidence Checkbox states
  const [hasPhoto, setHasPhoto] = useState(false);
  const [hasProceedings, setHasProceedings] = useState(false);
  const [hasLetter, setHasLetter] = useState(false);

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  // Auto-calculate Volume (length * width * height)
  useEffect(() => {
    if (length !== '' && width !== '' && height !== '') {
      const vol = Number(length) * Number(width) * Number(height);
      setVolumeCum(Number(vol.toFixed(3)));
      const capCr = (vol * 1000) / 10000000;
      setCapacityCrLiter(Number(capCr.toFixed(6)));
    }
  }, [length, width, height]);

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    setCluster(next.clusterName || '');
    setVillage(next.villageName || '');
  };

  const handleAutofill = (b: Beneficiary) => {
    setSelectedMasterUniqueId(b.uniqueId);
    setNameOfBeneficiary(b.name);
    setFatherHusbandName(b.fatherHusbandName);
    setGender(b.gender);
    setSamagraId(b.samagraId || b.uniqueId);
    const resolvedGeo = resolveGeoSelection({
      organizationId: b.organizationId || projectGeo.organizationId,
      organizationName: b.organizationName || projectGeo.organizationName,
      projectId: b.projectId || projectGeo.projectId,
      projectName: b.projectName || projectGeo.projectName,
      stateName: b.stateName || '',
      districtName: b.districtName || '',
      tehsilName: b.tehsilName || '',
      blockName: b.blockName || '',
      clusterName: b.clusterName || b.cluster || '',
      gramPanchayat: b.gramPanchayat || '',
      villageName: b.village || b.villageName || '',
    });
    setProjectGeo(resolvedGeo);
    setVillage(resolvedGeo.villageName || b.village);
    if (resolvedGeo.clusterName || b.cluster) {
      setCluster(resolvedGeo.clusterName || b.cluster);
    }
    setFormError(null);
  };

  const clearSelectedBeneficiary = () => {
    setSelectedMasterUniqueId('');
    setNameOfBeneficiary('');
    setFatherHusbandName('');
    setGender('');
    setSamagraId('');
  };

  const handleEdit = (c: Form4Convergence) => {
    setIsEditing(true);
    setEditId(c.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: c.organizationId || '',
      organizationName: c.organizationName || '',
      projectId: c.projectId || '',
      projectName: c.projectName || '',
      stateName: c.stateName || '',
      districtName: c.districtName || '',
      tehsilName: c.tehsilName || '',
      blockName: c.blockName || '',
      clusterName: c.clusterName || c.cluster || '',
      villageName: c.village || '',
    });
    setProjectGeo(resolvedGeo);
    setCluster(resolvedGeo.clusterName || c.cluster);
    setVillage(resolvedGeo.villageName || c.village);
    setSamagraId(c.samagraId);
    setNameOfBeneficiary(c.nameOfBeneficiary);
    setFatherHusbandName(c.fatherHusbandName);
    setGender(c.gender);
    setBeneficiaryType(c.beneficiaryType);
    const matched = beneficiaries.find(
      (b) =>
        b.samagraId === c.samagraId ||
        b.uniqueId === c.samagraId ||
        b.name.toLowerCase() === c.nameOfBeneficiary.toLowerCase()
    );
    setSelectedMasterUniqueId(matched?.uniqueId || c.samagraId);
    setTheme(c.theme);
    setKhasraNo(c.khasraNo);
    setAreaPlannedHa(c.areaPlannedHa);
    setNameOfDepartment(c.nameOfDepartment);
    setTypesOfActivitiesWork(c.typesOfActivitiesWork);
    setActivityName(c.activityName);

    setEntryYear(formatYearFY(c.completionYear || '', c.entryDate || c.planSubmittedDate));
    setMonth(c.month || '');
    setEntryDate(c.entryDate || c.planSubmittedDate || '');

    setLength(c.length !== undefined ? c.length : '');
    setWidth(c.width !== undefined ? c.width : '');
    setHeight(c.height !== undefined ? c.height : '');
    setVolumeCum(c.volumeCum !== undefined ? c.volumeCum : '');
    setCapacityCrLiter(c.capacityCrLiter !== undefined ? c.capacityCrLiter : '');

    setLat(c.lat !== undefined ? c.lat : '');
    setLong(c.long !== undefined ? c.long : '');

    setImplementationBy(c.implementationBy);
    setScheme(c.scheme);
    setEstimatedAmount(c.estimatedAmount);
    setPlanSubmittedDate(c.planSubmittedDate || '');
    setSanctionDate(c.sanctionDate || '');
    setTsAs(c.tsAs || '');

    setAreaCoveredHa(c.areaCoveredHa !== undefined ? c.areaCoveredHa : '');
    setWorkStatus(c.workStatus);
    setWorkStartingDate(c.workStartingDate || '');
    setWorkCompletionDate(c.workCompletionDate || '');
    setCompletionYear(formatYearFY(c.completionYear || '', c.workCompletionDate));
    setActualExpenses(c.actualExpenses !== undefined ? c.actualExpenses : '');

    setHasPhoto(c.evidencePhoto === 'Yes');
    setHasProceedings(c.evidenceProceedings === 'Yes');
    setHasLetter(c.evidenceLetter === 'Yes');
    setCostAllocation({
      costCategoryId: c.costCategoryId || '',
      costCategoryName: c.costCategoryName || '',
      costCentreId: c.costCentreId || '',
      costCentreName: c.costCentreName || '',
    });

    onShowEntryForm?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
  }, [externalEditRecord]);

  const resetForm = () => {
    setIsEditing(false);
    setEditId(null);
    setFormError(null);
    setSelectedMasterUniqueId('');
    setProjectGeo(EMPTY_PROJECT_GEO);
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setCluster('');
    setVillage('');
    setSamagraId('');
    setNameOfBeneficiary('');
    setFatherHusbandName('');
    setGender('');
    setBeneficiaryType('');
    setTheme('');
    setKhasraNo('');
    setAreaPlannedHa('');
    setNameOfDepartment('');
    setTypesOfActivitiesWork('');
    setActivityName('');
    setEntryYear('');
    setMonth('');
    setEntryDate('');
    setLength('');
    setWidth('');
    setHeight('');
    setVolumeCum('');
    setCapacityCrLiter('');
    setLat('');
    setLong('');
    setImplementationBy('');
    setScheme('');
    setEstimatedAmount('');
    setPlanSubmittedDate('');
    setSanctionDate('');
    setTsAs('');
    setAreaCoveredHa('');
    setWorkStatus('');
    setWorkStartingDate('');
    setWorkCompletionDate('');
    setCompletionYear('');
    setActualExpenses('');
    setHasPhoto(false);
    setHasProceedings(false);
    setHasLetter(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameOfBeneficiary.trim() || !samagraId.trim()) {
      setFormError('Please select a Beneficiary strictly from the Beneficiary Master list.');
      return;
    }
    if (!village) {
      setFormError('Please select a Village before submitting.');
      return;
    }
    if (!gender) {
      setFormError('Selected beneficiary must have a valid Gender.');
      return;
    }
    if (!beneficiaryType) {
      setFormError('Please select Beneficiary Type (Direct or Indirect).');
      return;
    }
    if (!workStatus) {
      setFormError('Please select Work Status before submitting.');
      return;
    }
    if (!activityName.trim() || estimatedAmount === '') {
      setFormError('Activity Name and Estimated Amount (INR) are required.');
      return;
    }
    setFormError(null);

    const convData: Form4Convergence = {
      id: isEditing && editId ? editId : generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || undefined,
      clusterName: projectGeo.clusterName || cluster.trim() || undefined,
      cluster: cluster.trim() || projectGeo.clusterName || '',
      village,
      samagraId: samagraId.trim(),
      nameOfBeneficiary: nameOfBeneficiary.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      beneficiaryType,
      theme: theme.trim(),
      khasraNo: khasraNo.trim(),
      areaPlannedHa: Number(areaPlannedHa) || 0,
      nameOfDepartment: nameOfDepartment.trim(),
      typesOfActivitiesWork: typesOfActivitiesWork.trim(),
      activityName: activityName.trim(),

      month: month || undefined,
      entryDate: entryDate || planSubmittedDate || undefined,

      length: length !== '' ? Number(length) : undefined,
      width: width !== '' ? Number(width) : undefined,
      height: height !== '' ? Number(height) : undefined,
      volumeCum: volumeCum !== '' ? Number(volumeCum) : undefined,
      capacityCrLiter: capacityCrLiter !== '' ? Number(capacityCrLiter) : undefined,

      lat: lat !== '' ? Number(lat) : undefined,
      long: long !== '' ? Number(long) : undefined,

      implementationBy: implementationBy.trim(),
      scheme: scheme.trim(),
      estimatedAmount: Number(estimatedAmount),
      planSubmittedDate: planSubmittedDate || undefined,
      sanctionDate: sanctionDate || undefined,
      tsAs: tsAs || undefined,

      areaCoveredHa: areaCoveredHa !== '' ? Number(areaCoveredHa) : undefined,
      workStatus,
      workStartingDate: workStartingDate || undefined,
      workCompletionDate: workCompletionDate || undefined,
      completionYear: completionYear || entryYear || undefined,
      actualExpenses: actualExpenses !== '' ? Number(actualExpenses) : undefined,

      evidencePhoto: hasPhoto ? 'Yes' : 'No',
      evidenceProceedings: hasProceedings ? 'Yes' : 'No',
      evidenceLetter: hasLetter ? 'Yes' : 'No',
      costCategoryId: costAllocation.costCategoryId || undefined,
      costCategoryName: costAllocation.costCategoryName || undefined,
      costCentreId: costAllocation.costCentreId || undefined,
      costCentreName: costAllocation.costCentreName || undefined,

      createdAt:
        isEditing && editId
          ? convergences.find((co) => co.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(convData);
    } else {
      onAdd(convData);
    }
    resetForm();
  };

  const filtered = convergences.filter(
    (c) =>
      c.nameOfBeneficiary.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.samagraId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.activityName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.nameOfDepartment.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.village.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.costCategoryName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.costCentreName || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Column: Form */}
      {!hideEntryForm && (
        <div
          className={`${
            hideSummaryTable ? 'lg:col-span-12' : 'lg:col-span-5 max-h-[1000px] overflow-y-auto pr-2'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6`}
        >
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center text-orange-700 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 font-sans">
                  {isEditing ? 'Edit Convergence Activity' : 'Record Convergence Activity'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Form 4: MGNREGS, Dept of Ag, and other departmental convergences.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Form 4: Convergence Activities"
              fields={DROPDOWN_MANAGER_FIELDS}
            />
          </div>

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
              <button type="button" onClick={() => setFormError(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <ProjectGeoLinkSelector
            value={projectGeo}
            onChange={handleProjectGeoChange}
            requiredFields={{ villageName: true }}
          />

          <BeneficiarySearchSelect
            beneficiaries={beneficiaries}
            onSelect={handleAutofill}
            selectedUniqueId={selectedMasterUniqueId}
            selectedName={nameOfBeneficiary}
            onClear={clearSelectedBeneficiary}
            label="Select Beneficiary strictly from Beneficiary Master"
            geoFilter={projectGeo}
            required
          />

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Base Section */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                General Information
              </h3>

              <DatePeriodPicker
                year={entryYear}
                month={month}
                date={entryDate}
                onChangeYear={(y) => {
                  setEntryYear(y);
                  if (!completionYear) setCompletionYear(y);
                }}
                onChangeMonth={setMonth}
                onChangeDate={setEntryDate}
                dateLabel="Entry / Reporting Date"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Name of Beneficiary <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={nameOfBeneficiary}
                    readOnly
                    placeholder="Auto-filled from Beneficiary Master"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Samagra / Unique ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={samagraId}
                    readOnly
                    placeholder="Auto-filled from Beneficiary Master"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-700 cursor-not-allowed"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Father/Husband Name
                  </label>
                  <input
                    type="text"
                    value={fatherHusbandName}
                    readOnly
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Beneficiary Type
                  </label>
                  <div className="flex gap-2">
                    {(['Direct', 'Indirect'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setBeneficiaryType(t)}
                        className={`flex-1 py-2 px-3 text-xs border rounded-lg font-medium transition-all ${
                          beneficiaryType === t
                            ? 'bg-orange-600 text-white border-orange-600'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>



              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Khasra No.
                  </label>
                  <input
                    type="text"
                    value={khasraNo}
                    onChange={(e) => setKhasraNo(e.target.value)}
                    placeholder="e.g., 102/4"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Area Planned (ha)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={areaPlannedHa}
                    onChange={(e) =>
                      setAreaPlannedHa(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    placeholder="e.g., 0.5"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Activity / Work Details */}
            <div className="space-y-4 pt-2 border-t border-gray-100">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Department &amp; Work Description
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ManagedDropdown
                  fieldKey="convergence_dept"
                  label="Name of Department"
                  value={nameOfDepartment}
                  onChange={setNameOfDepartment}
                  defaultOptions={DEFAULT_DEPARTMENTS}
                  placeholder="Select Department"
                  accentRingClass="focus:ring-orange-500"
                />

                <ManagedDropdown
                  fieldKey="convergence_theme"
                  label="Theme"
                  value={theme}
                  onChange={setTheme}
                  defaultOptions={DEFAULT_THEMES}
                  accentRingClass="focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ManagedDropdown
                  fieldKey="convergence_work_type"
                  label="Type of Work"
                  value={typesOfActivitiesWork}
                  onChange={setTypesOfActivitiesWork}
                  defaultOptions={DEFAULT_WORK_TYPES}
                  placeholder="Select Work Type"
                  accentRingClass="focus:ring-orange-500"
                />

                <ManagedDropdown
                  fieldKey="convergence_activity"
                  label="Activity Name"
                  value={activityName}
                  onChange={setActivityName}
                  defaultOptions={DEFAULT_ACTIVITIES}
                  required
                  placeholder="Select Activity"
                  accentRingClass="focus:ring-orange-500"
                />
              </div>
            </div>

            {/* Geometry / Engineering Details */}
            <div className="space-y-3 bg-orange-50/50 p-4 rounded-xl border border-orange-100">
              <h4 className="text-xs font-bold text-orange-950 uppercase tracking-wider flex items-center gap-1">
                <Compass className="w-3.5 h-3.5" />
                Infrastructure Dimensions &amp; Coordinates
              </h4>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Length (m)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={length}
                    onChange={(e) => setLength(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="Length"
                    className="w-full px-2 py-1.5 border border-orange-200 rounded bg-white text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Width (m)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={width}
                    onChange={(e) => setWidth(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="Width"
                    className="w-full px-2 py-1.5 border border-orange-200 rounded bg-white text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Height (m)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={height}
                    onChange={(e) => setHeight(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="Height"
                    className="w-full px-2 py-1.5 border border-orange-200 rounded bg-white text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Volume (Cum) [Auto]
                  </label>
                  <input
                    type="text"
                    value={volumeCum}
                    disabled
                    placeholder="Auto calculated"
                    className="w-full px-2 py-1.5 border border-orange-100 rounded bg-orange-100/50 text-xs text-orange-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Capacity (Cr Ltr) [Auto]
                  </label>
                  <input
                    type="text"
                    value={capacityCrLiter}
                    disabled
                    placeholder="Auto calculated"
                    className="w-full px-2 py-1.5 border border-orange-100 rounded bg-orange-100/50 text-xs text-orange-950 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-orange-100">
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Latitude (Decimal)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={lat}
                    onChange={(e) => setLat(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="e.g., 22.8456"
                    className="w-full px-2 py-1.5 border border-orange-200 rounded bg-white text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-orange-800 mb-0.5">
                    Longitude (Decimal)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={long}
                    onChange={(e) => setLong(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="e.g., 80.3421"
                    className="w-full px-2 py-1.5 border border-orange-200 rounded bg-white text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Scheme, Estimates & Submissions */}
            <div className="space-y-4 pt-2 border-t border-gray-100">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Financials &amp; Project Timeline
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ManagedDropdown
                  fieldKey="convergence_impl_by"
                  label="Implementation Agency"
                  value={implementationBy}
                  onChange={setImplementationBy}
                  defaultOptions={DEFAULT_IMPL_AGENCIES}
                  accentRingClass="focus:ring-orange-500"
                />

                <ManagedDropdown
                  fieldKey="convergence_scheme"
                  label="Scheme Name"
                  value={scheme}
                  onChange={setScheme}
                  defaultOptions={DEFAULT_SCHEMES}
                  accentRingClass="focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Estimated Amt (INR) *
                  </label>
                  <input
                    type="number"
                    value={estimatedAmount}
                    onChange={(e) =>
                      setEstimatedAmount(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    placeholder="Est Rs."
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Actual Exp (INR)
                  </label>
                  <input
                    type="number"
                    value={actualExpenses}
                    onChange={(e) =>
                      setActualExpenses(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    placeholder="Actual Rs."
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    TS / AS Reference
                  </label>
                  <input
                    type="text"
                    value={tsAs}
                    onChange={(e) => setTsAs(e.target.value)}
                    placeholder="Order No."
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Plan Submitted Date
                  </label>
                  <input
                    type="date"
                    value={planSubmittedDate}
                    onChange={(e) => setPlanSubmittedDate(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Sanction Date
                  </label>
                  <input
                    type="date"
                    value={sanctionDate}
                    onChange={(e) => setSanctionDate(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Status & Work Execution */}
            <div className="space-y-4 pt-2 border-t border-gray-100">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Project Execution &amp; Progress
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Work Status <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={workStatus}
                    onChange={(e) =>
                      setWorkStatus(e.target.value as Form4Convergence['workStatus'] | '')
                    }
                    required
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="">-- Select Work Status --</option>
                    <option value="Planned">Planned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Delayed">Delayed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Area Covered (ha)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={areaCoveredHa}
                    onChange={(e) =>
                      setAreaCoveredHa(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    placeholder="e.g., 0.45"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Work Start Date
                  </label>
                  <input
                    type="date"
                    value={workStartingDate}
                    onChange={(e) => setWorkStartingDate(e.target.value)}
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Work Completion Date
                  </label>
                  <input
                    type="date"
                    value={workCompletionDate}
                    onChange={(e) => setWorkCompletionDate(e.target.value)}
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Completion Year
                  </label>
                  <select
                    value={completionYear}
                    onChange={(e) => setCompletionYear(e.target.value)}
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-md text-xs bg-white focus:outline-none focus:ring-1"
                  >
                    <option value="">-- Select --</option>
                    {YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Evidence Checkboxes */}
            <div className="space-y-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                Type of Evidence Submitted
              </h4>
              <div className="flex flex-col sm:flex-row gap-4">
                <label className="flex items-center gap-2 cursor-pointer text-sm select-none text-gray-600">
                  <input
                    type="checkbox"
                    checked={hasPhoto}
                    onChange={(e) => setHasPhoto(e.target.checked)}
                    className="rounded text-orange-600 focus:ring-orange-500 w-4 h-4"
                  />
                  Evidence Photo
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-sm select-none text-gray-600">
                  <input
                    type="checkbox"
                    checked={hasProceedings}
                    onChange={(e) => setHasProceedings(e.target.checked)}
                    className="rounded text-orange-600 focus:ring-orange-500 w-4 h-4"
                  />
                  Meeting Proceedings
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-sm select-none text-gray-600">
                  <input
                    type="checkbox"
                    checked={hasLetter}
                    onChange={(e) => setHasLetter(e.target.checked)}
                    className="rounded text-orange-600 focus:ring-orange-500 w-4 h-4"
                  />
                  Sanction Letter
                </label>
              </div>
            </div>

            <CostAllocationFields
              compact
              moduleScope={['Projects & Activities', 'Beneficiary & Inputs']}
              organizationId={projectGeo.organizationId || activeOrganization?.id}
              value={costAllocation}
              onChange={setCostAllocation}
              costCategories={costCategories}
              costCentres={costCentres}
            />

            <div className="pt-4 flex gap-3">
              {isEditing && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 py-2 border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg text-sm font-semibold transition"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="flex-1 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update Convergence Entry' : 'Add Convergence Project'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Right Column: Submitted Table */}
      {!hideSummaryTable && (
        <div
          className={`${
            hideEntryForm ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6 overflow-hidden`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-orange-600" />
              <h2 className="text-xl font-bold text-gray-900">Convergence Projects Registry</h2>
              <span className="bg-orange-100 text-orange-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                {filtered.length} projects
              </span>
            </div>

            <button
              onClick={onExportCSV}
              className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          <div className="relative mb-6">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by beneficiary, Samagra, department, activity..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 bg-white"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Beneficiary</th>
                  <th className="p-3">Infrastructure / Activity</th>
                  <th className="p-3">Status &amp; Dates</th>
                  <th className="p-3">Estimates &amp; Expenses</th>
                  <th className="p-3">Technical (Dimensions)</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-gray-400">
                      No convergence project records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{c.nameOfBeneficiary}</div>
                        <div className="font-mono text-[10px] text-gray-400">ID: {c.samagraId}</div>
                        <div className="text-[10px] text-gray-500">
                          {c.gender} • {c.village}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-orange-950">{c.activityName}</div>
                        <div className="text-[10px] text-gray-500">
                          Dept:{' '}
                          <span className="text-gray-700 font-medium">{c.nameOfDepartment}</span>
                        </div>
                        <div className="text-[10px] text-gray-400">
                          Scheme: {c.scheme} • Khasra: {c.khasraNo}
                        </div>
                        {(c.costCategoryName || c.costCentreName) && (
                          <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[10px] font-semibold">
                            <span>Cost:</span>
                            <span>
                              {[c.costCategoryName, c.costCentreName].filter(Boolean).join(' → ')}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            c.workStatus === 'Completed'
                              ? 'bg-green-100 text-green-800'
                              : c.workStatus === 'In Progress'
                                ? 'bg-amber-100 text-amber-800'
                                : c.workStatus === 'Delayed'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {c.workStatus}
                        </span>
                        {(c.completionYear || c.workCompletionDate) && (
                          <div className="text-[9px] font-mono font-semibold text-blue-700 mt-0.5">
                            Year: {formatYearFY(c.completionYear, c.workCompletionDate || c.entryDate)}
                          </div>
                        )}
                        {c.workStartingDate && (
                          <div className="text-[9px] text-gray-400 mt-0.5 font-mono">
                            Start: {c.workStartingDate}
                          </div>
                        )}
                        {c.workCompletionDate && (
                          <div className="text-[9px] font-mono font-semibold text-green-700">
                            End: {c.workCompletionDate}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-gray-800">
                          Est: ₹{c.estimatedAmount.toLocaleString()}
                        </div>
                        {c.actualExpenses !== undefined && (
                          <div className="text-[10px] text-teal-700 font-medium">
                            Spent: ₹{c.actualExpenses.toLocaleString()}
                          </div>
                        )}
                        {c.tsAs && (
                          <div className="text-[9px] text-gray-400 font-mono mt-0.5">
                            TS/AS: {c.tsAs}
                          </div>
                        )}
                      </td>
                      <td className="p-3 space-y-0.5">
                        {c.length !== undefined && (
                          <div className="text-[10px] font-medium text-gray-600">
                            {c.length}m × {c.width}m × {c.height}m
                          </div>
                        )}
                        {c.volumeCum !== undefined && (
                          <div className="text-[10px] text-orange-950">
                            Vol: <span className="font-bold">{c.volumeCum} Cum</span>
                          </div>
                        )}
                        {c.capacityCrLiter !== undefined && (
                          <div className="text-[9px] text-orange-800 font-semibold">
                            Cap: {c.capacityCrLiter} Cr Ltr
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(c)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(c)}
                            className="p-1.5 bg-gray-50 hover:bg-orange-50 text-gray-500 hover:text-orange-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(c.id)}
                            className="p-1.5 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 rounded transition"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <RecordDetailModal
        isOpen={Boolean(viewingRecord)}
        title={viewingRecord ? `Convergence: ${viewingRecord.activityName}` : ''}
        subtitle={
          viewingRecord
            ? `Beneficiary: ${viewingRecord.nameOfBeneficiary} · ${viewingRecord.village}`
            : ''
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        onEdit={viewingRecord ? () => handleEdit(viewingRecord) : undefined}
      />
    </div>
  );
}
