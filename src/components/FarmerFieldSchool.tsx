/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Form6FarmerFieldSchool, Beneficiary, VillageType } from '../types';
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
  BookOpen,
  Check,
  Download,
  Edit2,
  Eye,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface FarmerFieldSchoolProps {
  ffsLogs: Form6FarmerFieldSchool[];
  beneficiaries: Beneficiary[];
  onAdd: (f: Form6FarmerFieldSchool) => void;
  onUpdate: (f: Form6FarmerFieldSchool) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form6FarmerFieldSchool | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_SEASONS = ['Kharif', 'Rabi', 'Zaid', 'Annual'];
const DEFAULT_FFS_THEMES = [
  'Integrated Pest Management',
  'Integrated Nutrient Management',
  'Climate Resilient Agriculture',
  'Natural & Organic Farming',
  'Seed Production & Conservation',
];
const DEFAULT_FFS_ACTIVITIES = [
  'FFS Regular Sessions',
  'Agro-Ecosystem Analysis (AESA)',
  'Field Day Demonstration',
  'Exposure Visit',
];
const DEFAULT_FFS_CROPS = [
  'Paddy',
  'Wheat',
  'Gram (Chickpea)',
  'Maize',
  'Kodo / Kutki Millet',
  'Pigeon Pea (Tur)',
  'Soybean',
  'Mustard',
  'Vegetables',
];
const DEFAULT_FFS_TOPICS = [
  'Trichogramma Cards & Pheromone Trap Setup',
  'Seed Treatment with Beejamrut',
  'SRI Nursery & Transplanting Practices',
  'Dashparni Ark & Neemastra Preparation',
  'Soil Testing & Compost Application',
  'Pest & Beneficial Insect Identification',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'village_name', label: 'Village' },
  { fieldKey: 'cluster_name', label: 'Cluster' },
  { fieldKey: 'gram_panchayat', label: 'Gram Panchayat' },
  { fieldKey: 'season', label: 'Season' },
  { fieldKey: 'ffs_theme', label: 'Theme' },
  { fieldKey: 'ffs_activity', label: 'Activity Name' },
  { fieldKey: 'ffs_crop', label: 'Crop Name' },
  { fieldKey: 'ffs_topic', label: 'FFS Session Topic' },
];

export default function FarmerFieldSchool({
  ffsLogs,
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
}: FarmerFieldSchoolProps) {
  const { allVillages, allClusters, allGramPanchayats } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form6FarmerFieldSchool | null>(null);

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);

  // Form Fields
  const [nameOfProject, setNameOfProject] = useState('');
  const [dist, setDist] = useState('');
  const [block, setBlock] = useState('');
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [theme, setTheme] = useState('');
  const [activityName, setActivityName] = useState('');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [season, setSeason] = useState('');
  const [dateOfFFS, setDateOfFFS] = useState('');
  const [nameOfFarmer, setNameOfFarmer] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [uniqueId, setUniqueId] = useState('');
  const [beneficiaryType, setBeneficiaryType] = useState<'Direct' | 'Indirect' | ''>('');
  const [mobileNo, setMobileNo] = useState('');
  const [totalPresenceIncludingPrevious, setTotalPresenceIncludingPrevious] = useState<number | ''>(
    ''
  );
  const [totalPresenceInExposureVisit, setTotalPresenceInExposureVisit] = useState<number | ''>('');
  const [nameOfCrop, setNameOfCrop] = useState('');
  const [topicOfFFS, setTopicOfFFS] = useState('');

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    if (next.projectName !== projectGeo.projectName || next.projectName) {
      setNameOfProject(next.projectName);
    }
    if (next.districtName !== projectGeo.districtName || next.districtName) {
      setDist(next.districtName);
    }
    if (next.blockName !== projectGeo.blockName || next.blockName) {
      setBlock(next.blockName);
    }
    if (next.clusterName !== projectGeo.clusterName || next.clusterName) {
      setCluster(next.clusterName);
    }
    if (next.gramPanchayat !== projectGeo.gramPanchayat || next.gramPanchayat) {
      setGramPanchayat(next.gramPanchayat);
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
    if (resolvedGeo.projectName || b.projectName) {
      setNameOfProject(resolvedGeo.projectName || b.projectName || '');
    }
    if (resolvedGeo.districtName || b.districtName) {
      setDist(resolvedGeo.districtName || b.districtName || '');
    }
    if (resolvedGeo.blockName || b.blockName) {
      setBlock(resolvedGeo.blockName || b.blockName || '');
    }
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

  const handleEdit = (f: Form6FarmerFieldSchool) => {
    setIsEditing(true);
    setEditId(f.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: f.organizationId || '',
      organizationName: f.organizationName || '',
      projectId: f.projectId || '',
      projectName: f.projectName || f.nameOfProject || '',
      stateName: f.stateName || '',
      districtName: f.districtName || f.dist || '',
      tehsilName: f.tehsilName || '',
      blockName: f.blockName || f.block || '',
      clusterName: f.clusterName || f.cluster || '',
      gramPanchayat: f.gramPanchayat || '',
      villageName: f.village || '',
    });
    setProjectGeo(resolvedGeo);
    setNameOfProject(resolvedGeo.projectName || f.nameOfProject);
    setDist(resolvedGeo.districtName || f.dist);
    setBlock(resolvedGeo.blockName || f.block);
    setCluster(resolvedGeo.clusterName || f.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || f.gramPanchayat);
    setVillage(resolvedGeo.villageName || f.village);
    setTheme(f.theme);
    setActivityName(f.activityName);
    setYear(f.year);
    setMonth(f.month || '');
    setSeason(f.season);
    setDateOfFFS(f.dateOfFFS);
    setNameOfFarmer(f.nameOfFarmer);
    setFatherHusbandName(f.fatherHusbandName);
    setGender(f.gender);
    setUniqueId(f.uniqueId);
    setBeneficiaryType(f.beneficiaryType);
    setMobileNo(f.mobileNo);
    setTotalPresenceIncludingPrevious(f.totalPresenceIncludingPrevious);
    setTotalPresenceInExposureVisit(f.totalPresenceInExposureVisit);
    setNameOfCrop(f.nameOfCrop);
    setTopicOfFFS(f.topicOfFFS);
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
    setNameOfProject('');
    setDist('');
    setBlock('');
    setCluster('');
    setGramPanchayat('');
    setVillage('');
    setTheme('');
    setActivityName('');
    setYear('');
    setMonth('');
    setSeason('');
    setDateOfFFS('');
    setNameOfFarmer('');
    setFatherHusbandName('');
    setGender('');
    setUniqueId('');
    setBeneficiaryType('');
    setMobileNo('');
    setTotalPresenceIncludingPrevious('');
    setTotalPresenceInExposureVisit('');
    setNameOfCrop('');
    setTopicOfFFS('');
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
    if (!topicOfFFS.trim() || !nameOfCrop.trim() || !dateOfFFS) {
      setFormError('FFS Date, Crop Name, and Topic of FFS Session are required.');
      return;
    }
    setFormError(null);

    const ffsData: Form6FarmerFieldSchool = {
      id: isEditing && editId ? editId : generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || nameOfProject.trim(),
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || dist.trim() || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || block.trim() || undefined,
      clusterName: projectGeo.clusterName || cluster.trim() || undefined,
      nameOfProject: projectGeo.projectName || nameOfProject.trim(),
      dist: projectGeo.districtName || dist.trim(),
      block: projectGeo.blockName || block.trim(),
      cluster: cluster.trim() || projectGeo.clusterName || '',
      gramPanchayat: gramPanchayat.trim(),
      village,
      theme: theme.trim(),
      activityName: activityName.trim(),
      year,
      month: month || undefined,
      season,
      dateOfFFS,
      entryDate: dateOfFFS,
      nameOfFarmer: nameOfFarmer.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      uniqueId: uniqueId.trim(),
      beneficiaryType,
      mobileNo: mobileNo.trim(),
      totalPresenceIncludingPrevious: Number(totalPresenceIncludingPrevious) || 0,
      totalPresenceInExposureVisit: Number(totalPresenceInExposureVisit) || 0,
      nameOfCrop: nameOfCrop.trim(),
      topicOfFFS: topicOfFFS.trim(),
      createdAt:
        isEditing && editId
          ? ffsLogs.find((ff) => ff.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(ffsData);
    } else {
      onAdd(ffsData);
    }
    resetForm();
  };

  const filtered = ffsLogs.filter(
    (f) =>
      f.nameOfFarmer.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.uniqueId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.topicOfFFS.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.nameOfCrop.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.village.toLowerCase().includes(searchTerm.toLowerCase())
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
              <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 font-sans">
                  {isEditing ? 'Edit FFS Session Log' : 'Record Farmer Field School (FFS)'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Form 6: Field-level practical farming school sessions and attendance.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Form 6: Farmer Field School"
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

          <ProjectGeoLinkSelector value={projectGeo} onChange={handleProjectGeoChange} />

          <BeneficiarySearchSelect
            beneficiaries={beneficiaries}
            onSelect={handleAutofill}
            selectedUniqueId={uniqueId}
            selectedName={nameOfFarmer}
            onClear={clearSelectedBeneficiary}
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
                  onChange={(e) => setMobileNo(e.target.value)}
                  placeholder="Mobile"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <ManagedDropdown
                fieldKey="village_name"
                label="Village"
                value={village}
                onChange={setVillage}
                defaultOptions={allVillages}
                required
                accentRingClass="focus:ring-emerald-500"
              />
              <ManagedDropdown
                fieldKey="cluster_name"
                label="Cluster"
                value={cluster}
                onChange={setCluster}
                defaultOptions={allClusters}
                placeholder="Select Cluster"
                accentRingClass="focus:ring-emerald-500"
              />
              <ManagedDropdown
                fieldKey="gram_panchayat"
                label="Gram Panchayat"
                value={gramPanchayat}
                onChange={setGramPanchayat}
                defaultOptions={allGramPanchayats}
                placeholder="Select GP"
                accentRingClass="focus:ring-emerald-500"
              />
            </div>

            <DatePeriodPicker
              year={year}
              month={month}
              date={dateOfFFS}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setDateOfFFS}
              dateLabel="FFS Date"
              requireDate
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="season"
                label="Season"
                value={season}
                onChange={setSeason}
                defaultOptions={DEFAULT_SEASONS}
                accentRingClass="focus:ring-emerald-500"
              />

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
                          ? 'bg-emerald-600 text-white border-emerald-600'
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
                fieldKey="ffs_theme"
                label="Theme"
                value={theme}
                onChange={setTheme}
                defaultOptions={DEFAULT_FFS_THEMES}
                accentRingClass="focus:ring-emerald-500"
              />
              <ManagedDropdown
                fieldKey="ffs_activity"
                label="Activity Name"
                value={activityName}
                onChange={setActivityName}
                defaultOptions={DEFAULT_FFS_ACTIVITIES}
                accentRingClass="focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="ffs_crop"
                label="Name of Crop"
                value={nameOfCrop}
                onChange={setNameOfCrop}
                defaultOptions={DEFAULT_FFS_CROPS}
                required
                placeholder="Select Crop"
                accentRingClass="focus:ring-emerald-500"
              />
              <ManagedDropdown
                fieldKey="ffs_topic"
                label="Topic of FFS Session"
                value={topicOfFFS}
                onChange={setTopicOfFFS}
                defaultOptions={DEFAULT_FFS_TOPICS}
                required
                placeholder="Select FFS Topic"
                accentRingClass="focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-100">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Total Presence (inc. Prev) *
                </label>
                <input
                  type="number"
                  value={totalPresenceIncludingPrevious}
                  onChange={(e) =>
                    setTotalPresenceIncludingPrevious(
                      e.target.value === '' ? '' : Number(e.target.value)
                    )
                  }
                  placeholder="No. of sessions"
                  className="w-full px-3 py-1.5 border border-gray-200 bg-white rounded text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Exposure Visit Presence *
                </label>
                <input
                  type="number"
                  value={totalPresenceInExposureVisit}
                  onChange={(e) =>
                    setTotalPresenceInExposureVisit(
                      e.target.value === '' ? '' : Number(e.target.value)
                    )
                  }
                  placeholder="Exposure visit count"
                  className="w-full px-3 py-1.5 border border-gray-200 bg-white rounded text-xs"
                  required
                />
              </div>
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
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update FFS Log' : 'Add FFS Session'}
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
              <BookOpen className="w-5 h-5 text-emerald-600" />
              <h2 className="text-xl font-bold text-gray-900 font-sans">
                Farmer Field School Registry
              </h2>
              <span className="bg-emerald-100 text-emerald-800 text-xs font-semibold px-2 py-0.5 rounded-full">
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

          <div className="relative mb-6">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by farmer, crop, session topic, or village..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Farmer &amp; ID</th>
                  <th className="p-3">Location Details</th>
                  <th className="p-3">Crop &amp; Topic</th>
                  <th className="p-3">Attendance</th>
                  <th className="p-3">Theme &amp; Date</th>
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
                  filtered.map((f) => (
                    <tr key={f.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{f.nameOfFarmer}</div>
                        <div className="text-[10px] text-gray-500">
                          F/H: {f.fatherHusbandName || 'N/A'}
                        </div>
                        <div className="font-mono text-[9px] text-gray-400 mt-0.5">
                          #{f.uniqueId}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{f.village}</div>
                        <div className="text-[10px] text-gray-400">
                          {f.cluster} • {f.block}
                        </div>
                        {f.mobileNo && (
                          <div className="text-[10px] text-gray-500 font-mono">{f.mobileNo}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 mb-1">
                          Crop: {f.nameOfCrop}
                        </div>
                        <div className="font-bold text-gray-800 max-w-[200px]" title={f.topicOfFFS}>
                          {f.topicOfFFS}
                        </div>
                        <div className="text-[10px] text-gray-400 font-medium">
                          {f.nameOfProject}
                        </div>
                      </td>
                      <td className="p-3 space-y-1">
                        <div className="text-[10px]">
                          Total Attended:{' '}
                          <span className="font-bold text-gray-700">
                            {f.totalPresenceIncludingPrevious}
                          </span>
                        </div>
                        <div className="text-[10px]">
                          Exposures:{' '}
                          <span className="font-bold text-emerald-700">
                            {f.totalPresenceInExposureVisit}
                          </span>
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-gray-700">{f.theme}</div>
                        <div className="text-[10px] text-gray-400 font-mono">{f.dateOfFFS}</div>
                        <div className="text-[10px] text-gray-500">
                          {f.season} • {f.month ? `${f.month} ` : ''}
                          {f.year}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(f)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(f)}
                            className="p-1.5 bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-emerald-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(f.id)}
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
        title={viewingRecord ? `FFS Session: ${viewingRecord.nameOfCrop}` : ''}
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
