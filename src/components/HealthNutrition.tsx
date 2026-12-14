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
  Form3HealthNutrition,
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
  Edit2,
  Eye,
  Heart,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface HealthNutritionProps {
  nutritionLogs: Form3HealthNutrition[];
  beneficiaries: Beneficiary[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
  onAdd: (hn: Form3HealthNutrition) => void;
  onUpdate: (hn: Form3HealthNutrition) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form3HealthNutrition | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_SEASONS = ['Kharif', 'Rabi', 'Zaid', 'Whole Year'];
const DEFAULT_NUTRITION_THEMES = [
  'Nutri-Kitchen Garden',
  'Maternal & Child Nutrition',
  'Millet & Dietary Diversity',
  'Backyard Fruit & Vegetable Cultivation',
];
const DEFAULT_NUTRITION_ACTIVITIES = [
  'Circular Nutri-Garden Setup',
  'Backyard Vegetable Seed Kit Distribution',
  'Fruit Sapling Plantation',
  'Moringa / Drumstick Plantation',
  'Dietary Diversity Awareness Session',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'season', label: 'Season' },
  { fieldKey: 'nutrition_theme', label: 'Theme' },
  { fieldKey: 'nutrition_activity', label: 'Activity Name' },
];

export default function HealthNutrition({
  nutritionLogs,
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
}: HealthNutritionProps) {
  const resolveGeoSelection = useGeoSelectionResolver();
  const { activeOrganization } = usePortalConfig();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form3HealthNutrition | null>(null);

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);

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
  const [areaHa, setAreaHa] = useState<number | ''>('');
  const [remark, setRemark] = useState('');

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    setCluster(next.clusterName || '');
    setVillage(next.villageName || '');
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

  const handleEdit = (hn: Form3HealthNutrition) => {
    setIsEditing(true);
    setEditId(hn.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: hn.organizationId || '',
      organizationName: hn.organizationName || '',
      projectId: hn.projectId || '',
      projectName: hn.projectName || '',
      stateName: hn.stateName || '',
      districtName: hn.districtName || '',
      tehsilName: hn.tehsilName || '',
      blockName: hn.blockName || '',
      clusterName: hn.clusterName || hn.cluster || '',
      villageName: hn.village || '',
    });
    setProjectGeo(resolvedGeo);
    setCluster(resolvedGeo.clusterName || hn.cluster);
    setVillage(resolvedGeo.villageName || hn.village);
    setUniqueId(hn.uniqueId);
    setNameOfFarmer(hn.nameOfFarmer);
    setFatherHusbandName(hn.fatherHusbandName);
    setGender(hn.gender);
    setBeneficiaryType(hn.beneficiaryType);
    setYear(formatYearFY(hn.year, hn.entryDate));
    setMonth(hn.month || '');
    setEntryDate(hn.entryDate || '');
    setSeason(hn.season);
    setTheme(hn.theme);
    setActivityName(hn.activityName);
    setAreaHa(hn.areaHa);
    setRemark(hn.remark || '');
    setCostAllocation({
      costCategoryId: hn.costCategoryId || '',
      costCategoryName: hn.costCategoryName || '',
      costCentreId: hn.costCentreId || '',
      costCentreName: hn.costCentreName || '',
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
    setAreaHa('');
    setRemark('');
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
      setFormError('Please select User Group Type (Direct or Indirect).');
      return;
    }
    if (!activityName.trim() || areaHa === '') {
      setFormError('Activity Name and Area Covered (ha) are required.');
      return;
    }
    setFormError(null);

    const nutritionData: Form3HealthNutrition = {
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
      areaHa: Number(areaHa) || 0,
      remark: remark.trim() || undefined,
      costCategoryId: costAllocation.costCategoryId || undefined,
      costCategoryName: costAllocation.costCategoryName || undefined,
      costCentreId: costAllocation.costCentreId || undefined,
      costCentreName: costAllocation.costCentreName || undefined,
      createdAt:
        isEditing && editId
          ? nutritionLogs.find((n) => n.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(nutritionData);
    } else {
      onAdd(nutritionData);
    }
    resetForm();
  };

  const filtered = nutritionLogs.filter(
    (hn) =>
      hn.nameOfFarmer.toLowerCase().includes(searchTerm.toLowerCase()) ||
      hn.uniqueId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      hn.activityName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      hn.village.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (hn.costCategoryName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (hn.costCentreName || '').toLowerCase().includes(searchTerm.toLowerCase())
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
              <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center text-rose-700 shrink-0">
                <Heart className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {isEditing ? 'Edit Health & Nutrition' : 'Record Health & Nutrition'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Form 3: Circular nutri-gardens and village dietary health interventions.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Form 3: Health & Nutrition"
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            </div>



            <DatePeriodPicker
              year={year}
              month={month}
              date={entryDate}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setEntryDate}
              dateLabel="Intervention Date"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="season"
                label="Season"
                value={season}
                onChange={setSeason}
                defaultOptions={DEFAULT_SEASONS}
                accentRingClass="focus:ring-rose-500"
              />

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  User Group Type
                </label>
                <div className="flex gap-2">
                  {(['Direct', 'Indirect'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setBeneficiaryType(t)}
                      className={`flex-1 py-2 px-3 text-xs border rounded-lg font-medium transition-all ${
                        beneficiaryType === t
                          ? 'bg-rose-600 text-white border-rose-600'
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
                fieldKey="nutrition_theme"
                label="Theme"
                value={theme}
                onChange={setTheme}
                defaultOptions={DEFAULT_NUTRITION_THEMES}
                accentRingClass="focus:ring-rose-500"
              />

              <ManagedDropdown
                fieldKey="nutrition_activity"
                label="Activity Name"
                value={activityName}
                onChange={setActivityName}
                defaultOptions={DEFAULT_NUTRITION_ACTIVITIES}
                required
                placeholder="Select Nutrition Activity"
                accentRingClass="focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Area Covered (Hectares) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="any"
                value={areaHa}
                onChange={(e) => setAreaHa(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="e.g., 0.02"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Remark</label>
              <textarea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Health status, species planted, remarks..."
                rows={2}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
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
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update Entry' : 'Record Intervention'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Right Column: List Table */}
      {!hideSummaryTable && (
        <div
          className={`${
            hideEntryForm ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6 overflow-hidden`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Heart className="w-5 h-5 text-rose-600" />
              <h2 className="text-xl font-bold text-gray-900">Health &amp; Nutrition Records</h2>
              <span className="bg-rose-100 text-rose-800 text-xs font-semibold px-2 py-0.5 rounded-full">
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
              placeholder="Search by name, ID, village, or activity..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 bg-white"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Farmer &amp; ID</th>
                  <th className="p-3">Location</th>
                  <th className="p-3">Activity &amp; Details</th>
                  <th className="p-3">Area (Ha)</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-gray-400">
                      No records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((hn) => (
                    <tr key={hn.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{hn.nameOfFarmer}</div>
                        <div className="font-mono text-[10px] text-gray-400">#{hn.uniqueId}</div>
                        <div className="text-[10px] text-gray-500">
                          {hn.gender} • {hn.beneficiaryType}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{hn.village}</div>
                        <div className="text-[10px] text-gray-400">{hn.cluster}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-rose-900">{hn.activityName}</div>
                        <div className="text-[10px] text-gray-500">
                          {hn.theme} • {hn.season} • {hn.month ? `${hn.month} ` : ''}
                          {formatYearFY(hn.year, hn.entryDate)}
                        </div>
                        {(hn.costCategoryName || hn.costCentreName) && (
                          <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[10px] font-semibold">
                            <span>Cost:</span>
                            <span>
                              {[hn.costCategoryName, hn.costCentreName].filter(Boolean).join(' → ')}
                            </span>
                          </div>
                        )}
                        {hn.remark && (
                          <div className="text-[10px] text-gray-400 italic mt-0.5" title={hn.remark}>
                            {hn.remark}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-semibold text-gray-700 font-mono">{hn.areaHa} ha</td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(hn)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(hn)}
                            className="p-1.5 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(hn.id)}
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
        title={viewingRecord ? `Health & Nutrition: ${viewingRecord.activityName}` : ''}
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
