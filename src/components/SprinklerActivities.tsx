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
  Form5SprinklerActivity,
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
  formatYearFY,
  useGeoSelectionResolver,
} from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import {
  AlertCircle,
  Check,
  Download,
  Droplets,
  Edit2,
  Eye,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface SprinklerActivitiesProps {
  sprinklers: Form5SprinklerActivity[];
  beneficiaries: Beneficiary[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
  onAdd: (s: Form5SprinklerActivity) => void;
  onUpdate: (s: Form5SprinklerActivity) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form5SprinklerActivity | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_SPRINKLER_THEMES = [
  'Micro Irrigation',
  'Water Use Efficiency',
  'Climate Resilient Agriculture',
];

const DEFAULT_SPRINKLER_ACTIVITIES = [
  'Sprinkler Set Installation (15 Nozzles)',
  'Sprinkler Set Installation (30 Nozzles)',
  'Mini Sprinkler System',
  'Drip Irrigation System',
  'Portable Rain Gun Unit',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'sprinkler_theme', label: 'Theme' },
  { fieldKey: 'sprinkler_activity', label: 'Activity / Intervention' },
];

export default function SprinklerActivities({
  sprinklers,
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
}: SprinklerActivitiesProps) {
  const resolveGeoSelection = useGeoSelectionResolver();
  const { activeOrganization } = usePortalConfig();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form5SprinklerActivity | null>(null);

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);

  // Form Fields
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [nameOfFarmer, setNameOfFarmer] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [theme, setTheme] = useState('');
  const [activity, setActivity] = useState('');
  const [beneficiaryType, setBeneficiaryType] = useState<'Direct' | 'Indirect' | ''>('');
  const [khasraNo, setKhasraNo] = useState('');
  const [contributionAmount, setContributionAmount] = useState<number | ''>('');
  const [receiptNo, setReceiptNo] = useState('');
  const [uniqueId, setUniqueId] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [areaCoveredHac, setAreaCoveredHac] = useState<number | ''>('');
  const [photo1, setPhoto1] = useState('');
  const [photo2, setPhoto2] = useState('');
  const [relatedDocuments, setRelatedDocuments] = useState('');

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    setCluster(next.clusterName || '');
    setGramPanchayat(next.gramPanchayat || '');
    setVillage(next.villageName || '');
  };

  const handleAutofill = (b: Beneficiary) => {
    setUniqueId(b.uniqueId);
    setNameOfFarmer(b.name);
    setFatherHusbandName(b.fatherHusbandName);
    setGender(b.gender);
    if (b.mobileNo) setMobileNo(b.mobileNo);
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
    if (resolvedGeo.gramPanchayat || b.gramPanchayat) {
      setGramPanchayat(resolvedGeo.gramPanchayat || b.gramPanchayat);
    }
    setFormError(null);
  };

  const clearSelectedBeneficiary = () => {
    setUniqueId('');
    setNameOfFarmer('');
    setFatherHusbandName('');
    setGender('');
    setMobileNo('');
  };

  const handleEdit = (s: Form5SprinklerActivity) => {
    setIsEditing(true);
    setEditId(s.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: s.organizationId || '',
      organizationName: s.organizationName || '',
      projectId: s.projectId || '',
      projectName: s.projectName || '',
      stateName: s.stateName || '',
      districtName: s.districtName || '',
      tehsilName: s.tehsilName || '',
      blockName: s.blockName || '',
      clusterName: s.clusterName || s.cluster || '',
      gramPanchayat: s.gramPanchayat || '',
      villageName: s.village || '',
    });
    setProjectGeo(resolvedGeo);
    setCluster(resolvedGeo.clusterName || s.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || s.gramPanchayat);
    setVillage(resolvedGeo.villageName || s.village);
    setYear(formatYearFY(s.year, s.entryDate));
    setMonth(s.month || '');
    setEntryDate(s.entryDate || '');
    setNameOfFarmer(s.nameOfFarmer);
    setFatherHusbandName(s.fatherHusbandName);
    setGender(s.gender);
    setTheme(s.theme);
    setActivity(s.activity);
    setBeneficiaryType(s.beneficiaryType);
    setKhasraNo(s.khasraNo);
    setContributionAmount(s.contributionAmount);
    setReceiptNo(s.receiptNo);
    setUniqueId(s.uniqueId);
    setMobileNo(s.mobileNo);
    setAreaCoveredHac(s.areaCoveredHac);
    setPhoto1(s.photo1 || '');
    setPhoto2(s.photo2 || '');
    setRelatedDocuments(s.relatedDocuments || '');
    setCostAllocation({
      costCategoryId: s.costCategoryId || '',
      costCategoryName: s.costCategoryName || '',
      costCentreId: s.costCentreId || '',
      costCentreName: s.costCentreName || '',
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
    setProjectGeo(EMPTY_PROJECT_GEO);
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setCluster('');
    setGramPanchayat('');
    setVillage('');
    setYear('');
    setMonth('');
    setEntryDate('');
    setNameOfFarmer('');
    setFatherHusbandName('');
    setGender('');
    setTheme('');
    setActivity('');
    setBeneficiaryType('');
    setKhasraNo('');
    setContributionAmount('');
    setReceiptNo('');
    setUniqueId('');
    setMobileNo('');
    setAreaCoveredHac('');
    setPhoto1('');
    setPhoto2('');
    setRelatedDocuments('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uniqueId.trim() || !nameOfFarmer.trim()) {
      setFormError('Please select a Farmer strictly from the Beneficiary Master list.');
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
    if (!activity.trim() || contributionAmount === '' || areaCoveredHac === '') {
      setFormError('Activity, Contribution Amount, and Area Covered (ha) are required.');
      return;
    }
    setFormError(null);

    const sprinklerData: Form5SprinklerActivity = {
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
      gramPanchayat: gramPanchayat.trim(),
      village,
      year,
      month: month || undefined,
      entryDate: entryDate || undefined,
      nameOfFarmer: nameOfFarmer.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      theme,
      activity: activity.trim(),
      beneficiaryType,
      khasraNo: khasraNo.trim(),
      contributionAmount: Number(contributionAmount),
      receiptNo: receiptNo.trim(),
      uniqueId: uniqueId.trim(),
      mobileNo: mobileNo.trim(),
      areaCoveredHac: Number(areaCoveredHac),
      photo1,
      photo2,
      relatedDocuments: relatedDocuments.trim() || undefined,
      costCategoryId: costAllocation.costCategoryId || undefined,
      costCategoryName: costAllocation.costCategoryName || undefined,
      costCentreId: costAllocation.costCentreId || undefined,
      costCentreName: costAllocation.costCentreName || undefined,
      createdAt:
        isEditing && editId
          ? sprinklers.find((sp) => sp.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(sprinklerData);
    } else {
      onAdd(sprinklerData);
    }
    resetForm();
  };

  const filtered = sprinklers.filter(
    (s) =>
      s.nameOfFarmer.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.uniqueId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.activity.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.receiptNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.village.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.costCategoryName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.costCentreName || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Column: Form */}
      {!hideEntryForm && (
        <div
          className={`${
            hideSummaryTable ? 'lg:col-span-12' : 'lg:col-span-5'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6`}
        >
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-100 flex items-center justify-center text-sky-700 shrink-0">
                <Droplets className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {isEditing
                    ? 'Edit Beneficiary Cash Contribution Register'
                    : 'Beneficiary Cash Contribution Register'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  CRA-05: Micro irrigation, sprinkler sets, subsidies, and beneficiary cash contributions.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Beneficiary Cash Contribution Register"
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
            selectedUniqueId={uniqueId}
            selectedName={nameOfFarmer}
            onClear={clearSelectedBeneficiary}
            geoFilter={projectGeo}
            required
          />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Farmer Numeric Unique ID <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={uniqueId}
                  readOnly
                  placeholder="Select from Beneficiary Master"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-700 cursor-not-allowed"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Name of Farmer <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={nameOfFarmer}
                  readOnly
                  placeholder="Auto-filled from Beneficiary Master"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Father / Husband Name
                </label>
                <input
                  type="text"
                  value={fatherHusbandName}
                  readOnly
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Gender</label>
                <input
                  type="text"
                  value={gender}
                  readOnly
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={mobileNo}
                  readOnly
                  placeholder="Auto-filled from Beneficiary Master"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-700 cursor-not-allowed"
                />
              </div>
            </div>



            <DatePeriodPicker
              year={year}
              month={month}
              date={entryDate}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setEntryDate}
              dateLabel="Installation / Issue Date"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="sprinkler_theme"
                label="Theme"
                value={theme}
                onChange={setTheme}
                defaultOptions={DEFAULT_SPRINKLER_THEMES}
                accentRingClass="focus:ring-sky-500"
              />

              <ManagedDropdown
                fieldKey="sprinkler_activity"
                label="Activity / Intervention"
                value={activity}
                onChange={setActivity}
                defaultOptions={DEFAULT_SPRINKLER_ACTIVITIES}
                required
                placeholder="Select Irrigation Activity"
                accentRingClass="focus:ring-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Khasra No.</label>
                <input
                  type="text"
                  value={khasraNo}
                  onChange={(e) => setKhasraNo(e.target.value)}
                  placeholder="Land Survey No."
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Contribution (Rs) *
                </label>
                <input
                  type="number"
                  value={contributionAmount}
                  onChange={(e) =>
                    setContributionAmount(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  placeholder="Contribution Amount"
                  className="w-full px-2.5 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Receipt No.
                </label>
                <input
                  type="text"
                  value={receiptNo}
                  onChange={(e) => setReceiptNo(e.target.value)}
                  placeholder="Receipt No."
                  className="w-full px-2.5 py-2 border border-gray-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Area Covered (ha) *
                </label>
                <input
                  type="number"
                  step="any"
                  value={areaCoveredHac}
                  onChange={(e) =>
                    setAreaCoveredHac(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  placeholder="Area in Hectare"
                  className="w-full px-2.5 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Photo-1 Status
                </label>
                <select
                  value={photo1}
                  onChange={(e) => setPhoto1(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">-- Select --</option>
                  <option value="Available">Available</option>
                  <option value="Pending">Pending</option>
                  <option value="N/A">N/A</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Photo-2 Status
                </label>
                <select
                  value={photo2}
                  onChange={(e) => setPhoto2(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">-- Select --</option>
                  <option value="Available">Available</option>
                  <option value="Pending">Pending</option>
                  <option value="N/A">N/A</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Related Documents &amp; Verification Remarks
              </label>
              <input
                type="text"
                value={relatedDocuments}
                onChange={(e) => setRelatedDocuments(e.target.value)}
                placeholder="e.g., Land map attached, subsidy verified"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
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
                className="flex-1 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update Entry' : 'Save Contribution Record'}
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
              <Droplets className="w-5 h-5 text-sky-600" />
              <h2 className="text-xl font-bold text-gray-900">Beneficiary Cash Contribution Register</h2>
              <span className="bg-sky-100 text-sky-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                {filtered.length} entries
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

          <div className="mb-6 flex items-center gap-2">
            <Search className="h-4 w-4 text-gray-400 shrink-0" />
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                placeholder="Search by farmer, receipt no, activity, or village..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-3 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Farmer Details</th>
                  <th className="p-3">Location &amp; ID</th>
                  <th className="p-3">Activity &amp; Theme</th>
                  <th className="p-3">Financials</th>
                  <th className="p-3">Evidences</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-gray-400">
                      No records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{s.nameOfFarmer}</div>
                        <div className="text-[10px] text-gray-500">
                          Father: {s.fatherHusbandName || 'N/A'}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          {s.gender} • Mob: {s.mobileNo || 'N/A'}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{s.village}</div>
                        <div className="text-[10px] text-gray-400">GP: {s.gramPanchayat}</div>
                        <div className="font-mono text-[9px] text-gray-500 bg-gray-100 px-1 py-0.5 rounded inline-block mt-0.5">
                          #{s.uniqueId}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-sky-900">{s.activity}</div>
                        <div className="text-[10px] text-gray-500">
                          {s.theme} • {s.month ? `${s.month} ` : ''}
                          {formatYearFY(s.year, s.entryDate)} • {s.beneficiaryType}
                        </div>
                        {s.khasraNo && (
                          <div className="text-[10px] text-gray-400 font-mono">
                            Khasra: {s.khasraNo}
                          </div>
                        )}
                        {(s.costCategoryName || s.costCentreName) && (
                          <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[10px] font-semibold">
                            <span>Cost:</span>
                            <span>
                              {[s.costCategoryName, s.costCentreName].filter(Boolean).join(' → ')}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-gray-700">
                          Contr: ₹{s.contributionAmount.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-gray-500 font-mono">
                          Receipt: {s.receiptNo}
                        </div>
                        <div className="text-[10px] text-sky-700 font-bold mt-0.5">
                          Area: {s.areaCoveredHac} ha
                        </div>
                      </td>
                      <td className="p-3 space-y-0.5">
                        <div className="text-[10px]">
                          Photo-1:{' '}
                          <span
                            className={`font-semibold ${
                              s.photo1 === 'Available' ? 'text-green-600' : 'text-amber-600'
                            }`}
                          >
                            {s.photo1}
                          </span>
                        </div>
                        <div className="text-[10px]">
                          Photo-2:{' '}
                          <span
                            className={`font-semibold ${
                              s.photo2 === 'Available' ? 'text-green-600' : 'text-amber-600'
                            }`}
                          >
                            {s.photo2}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(s)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(s)}
                            className="p-1.5 bg-gray-50 hover:bg-sky-50 text-gray-500 hover:text-sky-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(s.id)}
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
        title={viewingRecord ? `Beneficiary Cash Contribution Register: ${viewingRecord.activity}` : ''}
        subtitle={
          viewingRecord
            ? `Farmer: ${viewingRecord.nameOfFarmer} (#${viewingRecord.uniqueId}) · ${viewingRecord.village}`
            : ''
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        onEdit={viewingRecord ? () => handleEdit(viewingRecord) : undefined}
      />
    </div>
  );
}
