/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Form1CRAActivity, Beneficiary, VillageType } from '../types';
import { generateId } from '../utils';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import {
  DatePeriodPicker,
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  AlertCircle,
  Check,
  ClipboardList,
  Download,
  Edit2,
  Eye,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface CRAActivitiesProps {
  activities: Form1CRAActivity[];
  beneficiaries: Beneficiary[];
  onAdd: (act: Form1CRAActivity) => void;
  onUpdate: (act: Form1CRAActivity) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form1CRAActivity | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_SEASONS = ['Kharif', 'Rabi', 'Zaid', 'Whole Year'];
const DEFAULT_THEMES = [
  'Climate Resilient Agriculture',
  'Crop Diversification',
  'Soil Health Management',
  'Natural Farming',
  'Water Use Efficiency',
];
const DEFAULT_ACTIVITIES = [
  'Ridge and Furrow Sowing',
  'SRI Paddy Cultivation',
  'Broad Bed Furrow (BBF)',
  'Intercropping Demonstration',
  'Seed Treatment & Line Sowing',
  'Millet Promotion',
];
const DEFAULT_UNITS = [
  'Area Covered (Acre)',
  'Area Covered (Hectare)',
  'Seed Quantity (Kg)',
  'Yield Percentage (%)',
  'Production (Kg)',
  'Compost Applied (Kg)',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'village_name', label: 'Village' },
  { fieldKey: 'cluster_name', label: 'Cluster' },
  { fieldKey: 'season', label: 'Season' },
  { fieldKey: 'cra_theme', label: 'Theme' },
  { fieldKey: 'cra_activity', label: 'Activity Name' },
  { fieldKey: 'cra_unit', label: 'Unit Metric Names' },
];

export default function CRAActivities({
  activities,
  beneficiaries,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: CRAActivitiesProps) {
  const { allVillages, allClusters } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form1CRAActivity | null>(null);

  // Project & Geo Selection
  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);

  // Form Fields
  const [cluster, setCluster] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [uniqueId, setUniqueId] = useState('');
  const [nameOfFarmer, setNameOfFarmer] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [beneficiaryType, setBeneficiaryType] = useState<'Direct' | 'Indirect' | ''>('');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [season, setSeason] = useState('');
  const [theme, setTheme] = useState('');
  const [activityName, setActivityName] = useState('');
  const [unit1Name, setUnit1Name] = useState('');
  const [unit1Value, setUnit1Value] = useState<number | ''>('');
  const [unit2Name, setUnit2Name] = useState('');
  const [unit2Value, setUnit2Value] = useState<number | ''>('');
  const [unit3Name, setUnit3Name] = useState('');
  const [unit3Value, setUnit3Value] = useState<number | ''>('');
  const [remark, setRemark] = useState('');

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    if (next.clusterName !== projectGeo.clusterName || next.clusterName) {
      setCluster(next.clusterName);
    }
    if (next.villageName !== projectGeo.villageName || next.villageName) {
      setVillage(next.villageName);
    }
  };

  const handleAutofill = (b: Beneficiary) => {
    setUniqueId(b.uniqueId);
    setNameOfFarmer(b.name);
    setFatherHusbandName(b.fatherHusbandName);
    setGender(b.gender);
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
    setUniqueId('');
    setNameOfFarmer('');
    setFatherHusbandName('');
    setGender('');
  };

  const handleEdit = (act: Form1CRAActivity) => {
    setIsEditing(true);
    setEditId(act.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: act.organizationId || '',
      organizationName: act.organizationName || '',
      projectId: act.projectId || '',
      projectName: act.projectName || '',
      stateName: act.stateName || '',
      districtName: act.districtName || '',
      tehsilName: act.tehsilName || '',
      blockName: act.blockName || '',
      clusterName: act.clusterName || act.cluster || '',
      villageName: act.village || '',
    });
    setProjectGeo(resolvedGeo);
    setCluster(resolvedGeo.clusterName || act.cluster);
    setVillage(resolvedGeo.villageName || act.village);
    setUniqueId(act.uniqueId);
    setNameOfFarmer(act.nameOfFarmer);
    setFatherHusbandName(act.fatherHusbandName);
    setGender(act.gender);
    setBeneficiaryType(act.beneficiaryType);
    setYear(act.year);
    setMonth(act.month || '');
    setEntryDate(act.entryDate || '');
    setSeason(act.season);
    setTheme(act.theme);
    setActivityName(act.activityName);
    setUnit1Name(act.unit1Name);
    setUnit1Value(act.unit1Value);
    setUnit2Name(act.unit2Name || '');
    setUnit2Value(act.unit2Value !== undefined ? act.unit2Value : '');
    setUnit3Name(act.unit3Name || '');
    setUnit3Value(act.unit3Value !== undefined ? act.unit3Value : '');
    setRemark(act.remark || '');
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
    setCluster('');
    setVillage('');
    setUniqueId('');
    setNameOfFarmer('');
    setFatherHusbandName('');
    setGender('');
    setBeneficiaryType('');
    setYear('');
    setMonth('');
    setEntryDate('');
    setSeason('');
    setTheme('');
    setActivityName('');
    setUnit1Name('');
    setUnit1Value('');
    setUnit2Name('');
    setUnit2Value('');
    setUnit3Name('');
    setUnit3Value('');
    setRemark('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uniqueId.trim() || !nameOfFarmer.trim()) {
      setFormError('Please select a registered Farmer strictly from the Beneficiary Master list.');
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
    if (!activityName.trim()) {
      setFormError('Please select or add an Activity Name before submitting.');
      return;
    }
    setFormError(null);

    const activityData: Form1CRAActivity = {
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
      uniqueId: uniqueId.trim(),
      nameOfFarmer: nameOfFarmer.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      beneficiaryType,
      year,
      month: month || undefined,
      entryDate: entryDate || undefined,
      season,
      theme,
      activityName: activityName.trim(),
      unit1Name: unit1Name.trim(),
      unit1Value: Number(unit1Value) || 0,
      unit2Name: unit2Name.trim() || undefined,
      unit2Value: unit2Value !== '' ? Number(unit2Value) : undefined,
      unit3Name: unit3Name.trim() || undefined,
      unit3Value: unit3Value !== '' ? Number(unit3Value) : undefined,
      remark: remark.trim() || undefined,
      createdAt:
        isEditing && editId
          ? activities.find((a) => a.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(activityData);
    } else {
      onAdd(activityData);
    }
    resetForm();
  };

  const filtered = activities.filter(
    (act) =>
      act.nameOfFarmer.toLowerCase().includes(searchTerm.toLowerCase()) ||
      act.uniqueId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      act.activityName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      act.village.toLowerCase().includes(searchTerm.toLowerCase())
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
              <div className="w-10 h-10 rounded-xl bg-teal-100 flex items-center justify-center text-teal-700 shrink-0">
                <ClipboardList className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {isEditing ? 'Edit CRA Activity' : 'Record CRA Activity'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Form 1: Climate Resilient Agriculture intervention tracking.
                </p>
              </div>
            </div>
            <DropdownManagerButton formTitle="Form 1: CRA Activities" fields={DROPDOWN_MANAGER_FIELDS} />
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

          {/* Organization / Project / Geo Hierarchy */}
          <ProjectGeoLinkSelector value={projectGeo} onChange={handleProjectGeoChange} />

          {/* Strict Master Beneficiary Selector */}
          <BeneficiarySearchSelect
            beneficiaries={beneficiaries}
            onSelect={handleAutofill}
            selectedUniqueId={uniqueId}
            selectedName={nameOfFarmer}
            onClear={clearSelectedBeneficiary}
            required
          />

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Locked Farmer Details synced from Beneficiary Master */}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Father / Husband Name
                </label>
                <input
                  type="text"
                  value={fatherHusbandName}
                  readOnly
                  placeholder="Auto-filled from Beneficiary Master"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Gender (Master)
                </label>
                <input
                  type="text"
                  value={gender}
                  readOnly
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-slate-50 text-slate-700 cursor-not-allowed"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="village_name"
                label="Village"
                value={village}
                onChange={(v) => setVillage(v)}
                defaultOptions={allVillages}
                required
                accentRingClass="focus:ring-teal-500"
              />

              <ManagedDropdown
                fieldKey="cluster_name"
                label="Cluster"
                value={cluster}
                onChange={setCluster}
                defaultOptions={allClusters}
                placeholder="Select Cluster"
                accentRingClass="focus:ring-teal-500"
              />
            </div>

            {/* Year, Month & Entry Date */}
            <DatePeriodPicker
              year={year}
              month={month}
              date={entryDate}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setEntryDate}
              dateLabel="Activity Date"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="season"
                label="Season"
                value={season}
                onChange={setSeason}
                defaultOptions={DEFAULT_SEASONS}
                accentRingClass="focus:ring-teal-500"
              />

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Beneficiary Type (User Group)
                </label>
                <div className="flex gap-2">
                  {(['Direct', 'Indirect'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setBeneficiaryType(t)}
                      className={`flex-1 py-2 px-3 text-xs border rounded-lg font-medium transition-all ${
                        beneficiaryType === t
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="cra_theme"
                label="Theme"
                value={theme}
                onChange={setTheme}
                defaultOptions={DEFAULT_THEMES}
                accentRingClass="focus:ring-teal-500"
              />

              <ManagedDropdown
                fieldKey="cra_activity"
                label="Activity Name"
                value={activityName}
                onChange={setActivityName}
                defaultOptions={DEFAULT_ACTIVITIES}
                required
                placeholder="Select CRA Activity"
                accentRingClass="focus:ring-teal-500"
              />
            </div>

            {/* Unit Metric Grid */}
            <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 space-y-3">
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                Intervention Metrics
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <ManagedDropdown
                  fieldKey="cra_unit"
                  label="Unit-1 Name"
                  value={unit1Name}
                  onChange={setUnit1Name}
                  defaultOptions={DEFAULT_UNITS}
                  accentRingClass="focus:ring-teal-500"
                />
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Unit-1 Value <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={unit1Value}
                    onChange={(e) => setUnit1Value(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <ManagedDropdown
                  fieldKey="cra_unit"
                  label="Unit-2 Name (Optional)"
                  value={unit2Name}
                  onChange={setUnit2Name}
                  defaultOptions={DEFAULT_UNITS}
                  placeholder="-- Optional --"
                  accentRingClass="focus:ring-teal-500"
                />
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Unit-2 Value (Optional)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={unit2Value}
                    onChange={(e) => setUnit2Value(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <ManagedDropdown
                  fieldKey="cra_unit"
                  label="Unit-3 Name (Optional)"
                  value={unit3Name}
                  onChange={setUnit3Name}
                  defaultOptions={DEFAULT_UNITS}
                  placeholder="-- Optional --"
                  accentRingClass="focus:ring-teal-500"
                />
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Unit-3 Value (Optional)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={unit3Value}
                    onChange={(e) => setUnit3Value(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Remarks</label>
              <textarea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Observation, benefits, remarks..."
                rows={2}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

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
                className="flex-1 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update Intervention' : 'Add Intervention'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Right Column: Submitted Table / Log */}
      {!hideSummaryTable && (
        <div
          className={`${
            hideEntryForm ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6 overflow-hidden`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-teal-600" />
              <h2 className="text-xl font-bold text-gray-900">Submitted CRA Records</h2>
              <span className="bg-teal-100 text-teal-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                {filtered.length} logs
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
              placeholder="Search by farmer name, ID, village, or activity..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Farmer &amp; ID</th>
                  <th className="p-3">Location</th>
                  <th className="p-3">Activity</th>
                  <th className="p-3">Theme &amp; Period</th>
                  <th className="p-3">Metrics</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-gray-400">
                      No CRA activity records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((act) => (
                    <tr key={act.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{act.nameOfFarmer}</div>
                        <div className="font-mono text-[10px] text-gray-400">#{act.uniqueId}</div>
                        <div className="text-[10px] text-gray-500">
                          {act.gender} | {act.beneficiaryType}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{act.village}</div>
                        <div className="text-[10px] text-gray-400">{act.cluster}</div>
                        {act.projectName && (
                          <div className="text-[10px] text-blue-600 font-medium truncate max-w-[140px]">
                            {act.projectName}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-teal-900">{act.activityName}</div>
                        {act.remark && (
                          <div
                            className="text-[10px] text-gray-500 italic truncate max-w-[150px]"
                            title={act.remark}
                          >
                            {act.remark}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{act.theme}</div>
                        <div className="text-[10px] text-gray-500">
                          {act.season} • {act.month ? `${act.month} ` : ''}
                          {act.year}
                        </div>
                        {act.entryDate && (
                          <div className="text-[10px] font-mono text-gray-400">{act.entryDate}</div>
                        )}
                      </td>
                      <td className="p-3 space-y-0.5">
                        <div className="text-[10px]">
                          <span className="text-gray-400">{act.unit1Name}:</span>{' '}
                          <span className="font-semibold text-gray-700">{act.unit1Value}</span>
                        </div>
                        {act.unit2Name && act.unit2Value !== undefined && (
                          <div className="text-[10px]">
                            <span className="text-gray-400">{act.unit2Name}:</span>{' '}
                            <span className="font-semibold text-gray-700">{act.unit2Value}</span>
                          </div>
                        )}
                        {act.unit3Name && act.unit3Value !== undefined && (
                          <div className="text-[10px]">
                            <span className="text-gray-400">{act.unit3Name}:</span>{' '}
                            <span className="font-semibold text-gray-700">{act.unit3Value}</span>
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(act)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(act)}
                            className="p-1.5 bg-gray-50 hover:bg-teal-50 text-gray-500 hover:text-teal-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(act.id)}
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
        title={viewingRecord ? `CRA Activity: ${viewingRecord.activityName}` : ''}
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
