/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Form2TrainingMeeting, Beneficiary, VillageType } from '../types';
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
  Download,
  Edit2,
  Eye,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';

interface TrainingsMeetingsProps {
  trainings: Form2TrainingMeeting[];
  beneficiaries: Beneficiary[];
  onAdd: (t: Form2TrainingMeeting) => void;
  onUpdate: (t: Form2TrainingMeeting) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form2TrainingMeeting | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_TRAINING_THEMES = [
  'General Capacity Building',
  'Organic & Natural Farming',
  'Climate Resilient Agriculture',
  'Water Budgeting & Conservation',
  'Nutrition & Health Awareness',
  'Governance & Institution Building',
];

const DEFAULT_TRAINING_ACTIVITIES = [
  'Village Level Training',
  'Vermicomposting Training',
  'NPM / Bio-input Preparation Workshop',
  'Exposure Visit Orientation',
  'Water Budgeting Meeting',
  'Farmer Group Review Meeting',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'village_name', label: 'Village' },
  { fieldKey: 'cluster_name', label: 'Cluster' },
  { fieldKey: 'gram_panchayat', label: 'Gram Panchayat' },
  { fieldKey: 'training_theme', label: 'Theme' },
  { fieldKey: 'training_activity', label: 'Activity Name' },
];

export default function TrainingsMeetings({
  trainings,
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
}: TrainingsMeetingsProps) {
  const { allVillages, allClusters, allGramPanchayats } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form2TrainingMeeting | null>(null);

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);

  // Form Fields
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [village, setVillage] = useState<VillageType>('');
  const [uniqueId, setUniqueId] = useState('');
  const [nameOfParticipant, setNameOfParticipant] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [mobileNo, setMobileNo] = useState('');
  const [theme, setTheme] = useState('');
  const [activityName, setActivityName] = useState('');
  const [dateOfTrainingMeeting, setDateOfTrainingMeeting] = useState('');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [beneficiaryType, setBeneficiaryType] = useState<'Direct' | 'Indirect' | ''>('');
  const [agenda, setAgenda] = useState('');
  const [remarks, setRemarks] = useState('');

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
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
    setNameOfParticipant(b.name);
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
    setNameOfParticipant('');
    setFatherHusbandName('');
    setGender('');
    setMobileNo('');
  };

  const handleEdit = (t: Form2TrainingMeeting) => {
    setIsEditing(true);
    setEditId(t.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: t.organizationId || '',
      organizationName: t.organizationName || '',
      projectId: t.projectId || '',
      projectName: t.projectName || '',
      stateName: t.stateName || '',
      districtName: t.districtName || '',
      tehsilName: t.tehsilName || '',
      blockName: t.blockName || '',
      clusterName: t.clusterName || t.cluster || '',
      gramPanchayat: t.gramPanchayat || '',
      villageName: t.village || '',
    });
    setProjectGeo(resolvedGeo);
    setCluster(resolvedGeo.clusterName || t.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || t.gramPanchayat);
    setVillage(resolvedGeo.villageName || t.village);
    setUniqueId(t.uniqueId);
    setNameOfParticipant(t.nameOfParticipant);
    setFatherHusbandName(t.fatherHusbandName);
    setGender(t.gender);
    setMobileNo(t.mobileNo);
    setTheme(t.theme);
    setActivityName(t.activityName);
    setDateOfTrainingMeeting(t.dateOfTrainingMeeting);
    setYear(t.year);
    setMonth(t.month || '');
    setBeneficiaryType(t.beneficiaryType);
    setAgenda(t.agenda);
    setRemarks(t.remarks || '');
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
    setGramPanchayat('');
    setVillage('');
    setUniqueId('');
    setNameOfParticipant('');
    setFatherHusbandName('');
    setGender('');
    setMobileNo('');
    setTheme('');
    setActivityName('');
    setDateOfTrainingMeeting('');
    setYear('');
    setMonth('');
    setBeneficiaryType('');
    setAgenda('');
    setRemarks('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uniqueId.trim() || !nameOfParticipant.trim()) {
      setFormError('Please select a Participant strictly from the Beneficiary Master list.');
      return;
    }
    if (!village) {
      setFormError('Please select a Village before submitting.');
      return;
    }
    if (!gender) {
      setFormError('Selected participant must have a valid Gender.');
      return;
    }
    if (!beneficiaryType) {
      setFormError('Please select Beneficiary Type (Direct or Indirect).');
      return;
    }
    if (!activityName.trim() || !dateOfTrainingMeeting) {
      setFormError('Activity Name and Date of Training/Meeting are required.');
      return;
    }
    setFormError(null);

    const trainingData: Form2TrainingMeeting = {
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
      uniqueId: uniqueId.trim(),
      nameOfParticipant: nameOfParticipant.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      mobileNo: mobileNo.trim(),
      theme: theme.trim(),
      activityName: activityName.trim(),
      dateOfTrainingMeeting,
      entryDate: dateOfTrainingMeeting,
      year,
      month: month || undefined,
      beneficiaryType,
      agenda: agenda.trim(),
      remarks: remarks.trim() || undefined,
      createdAt:
        isEditing && editId
          ? trainings.find((tr) => tr.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(trainingData);
    } else {
      onAdd(trainingData);
    }
    resetForm();
  };

  const filtered = trainings.filter(
    (t) =>
      t.nameOfParticipant.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.uniqueId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.activityName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.agenda.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.village.toLowerCase().includes(searchTerm.toLowerCase())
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
              <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-700 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {isEditing ? 'Edit Training/Meeting' : 'Record Training/Meeting'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Form 2: Tracks farmer presence, agenda, and outcomes of key events.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Form 2: Trainings & Meetings"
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
            selectedName={nameOfParticipant}
            onClear={clearSelectedBeneficiary}
            label="Select Participant strictly from Beneficiary Master"
            required
          />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Beneficiary Unique ID <span className="text-red-500">*</span>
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
                  Name of Participant <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={nameOfParticipant}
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
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                accentRingClass="focus:ring-indigo-500"
              />
              <ManagedDropdown
                fieldKey="cluster_name"
                label="Cluster"
                value={cluster}
                onChange={setCluster}
                defaultOptions={allClusters}
                placeholder="Select Cluster"
                accentRingClass="focus:ring-indigo-500"
              />
              <ManagedDropdown
                fieldKey="gram_panchayat"
                label="Gram Panchayat"
                value={gramPanchayat}
                onChange={setGramPanchayat}
                defaultOptions={allGramPanchayats}
                placeholder="Select GP"
                accentRingClass="focus:ring-indigo-500"
              />
            </div>

            <DatePeriodPicker
              year={year}
              month={month}
              date={dateOfTrainingMeeting}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setDateOfTrainingMeeting}
              dateLabel="Training / Meeting Date"
              requireDate
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="training_theme"
                label="Theme"
                value={theme}
                onChange={setTheme}
                defaultOptions={DEFAULT_TRAINING_THEMES}
                accentRingClass="focus:ring-indigo-500"
              />

              <ManagedDropdown
                fieldKey="training_activity"
                label="Activity Name"
                value={activityName}
                onChange={setActivityName}
                defaultOptions={DEFAULT_TRAINING_ACTIVITIES}
                required
                placeholder="Select Training / Meeting"
                accentRingClass="focus:ring-indigo-500"
              />
            </div>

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
                    className={`flex-1 py-1.5 px-3 text-xs border rounded-lg font-medium transition-all ${
                      beneficiaryType === t
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Agenda of Training/Meeting <span className="text-red-500">*</span>
              </label>
              <textarea
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="Provide a detailed description of topics covered..."
                rows={3}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Remarks</label>
              <textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Outcome, next actions, feedback..."
                rows={2}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update Training' : 'Record Attendance'}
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
              <Users className="w-5 h-5 text-indigo-600" />
              <h2 className="text-xl font-bold text-gray-900 font-sans">
                Trainings &amp; Meetings Attendance
              </h2>
              <span className="bg-indigo-100 text-indigo-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                {filtered.length} attendees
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
              placeholder="Search attendees, activities, agendas, or villages..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Participant</th>
                  <th className="p-3">Location &amp; Mob</th>
                  <th className="p-3">Activity &amp; Agenda</th>
                  <th className="p-3">Theme &amp; Date</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-gray-400">
                      No attendee records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((t) => (
                    <tr key={t.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{t.nameOfParticipant}</div>
                        <div className="font-mono text-[10px] text-gray-400">#{t.uniqueId}</div>
                        <div className="text-[10px] text-gray-500">Rel: {t.fatherHusbandName}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{t.village}</div>
                        <div className="text-[10px] text-gray-400">GP: {t.gramPanchayat}</div>
                        {t.mobileNo && (
                          <div className="text-[10px] text-gray-500 font-mono">{t.mobileNo}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-indigo-900">{t.activityName}</div>
                        <p
                          className="text-[10px] text-gray-500 font-medium max-w-[200px]"
                          title={t.agenda}
                        >
                          Agenda: <span className="text-gray-600 font-normal">{t.agenda}</span>
                        </p>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-gray-700">{t.theme}</div>
                        <div className="text-[10px] text-gray-400 font-mono">
                          {t.dateOfTrainingMeeting}
                        </div>
                        <div className="text-[10px] text-gray-500 font-semibold">
                          {t.month ? `${t.month} • ` : ''}
                          {t.year} • {t.beneficiaryType}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(t)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(t)}
                            className="p-1.5 bg-gray-50 hover:bg-indigo-50 text-gray-500 hover:text-indigo-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(t.id)}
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
        title={viewingRecord ? `Training / Meeting: ${viewingRecord.activityName}` : ''}
        subtitle={
          viewingRecord
            ? `Participant: ${viewingRecord.nameOfParticipant} (#${viewingRecord.uniqueId}) · ${viewingRecord.village}`
            : ''
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        onEdit={viewingRecord ? () => handleEdit(viewingRecord) : undefined}
      />
    </div>
  );
}
