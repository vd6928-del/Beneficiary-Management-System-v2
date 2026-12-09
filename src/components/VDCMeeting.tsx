/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Form7VDCMeetingRecord, Beneficiary, VillageType } from '../types';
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
  MessageSquare,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface VDCMeetingProps {
  vdcMeetings: Form7VDCMeetingRecord[];
  beneficiaries: Beneficiary[];
  onAdd: (v: Form7VDCMeetingRecord) => void;
  onUpdate: (v: Form7VDCMeetingRecord) => void;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form7VDCMeetingRecord | null;
  onClearExternalEdit?: () => void;
}

const DEFAULT_VDC_PLACES = [
  'Gram Panchayat Bhawan',
  'Community Hall / Chaupal',
  'Anganwadi Center',
  'Primary School Premises',
  'Village Temple / Common Ground',
];

const DROPDOWN_MANAGER_FIELDS = [
  { fieldKey: 'village_name', label: 'Village' },
  { fieldKey: 'vdc_place', label: 'Place of Meeting' },
];

export default function VDCMeeting({
  vdcMeetings,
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
}: VDCMeetingProps) {
  const { allVillages } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form7VDCMeetingRecord | null>(null);
  const [selectedMasterUniqueId, setSelectedMasterUniqueId] = useState('');

  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);

  // Form Fields
  const [village, setVillage] = useState<VillageType>('');
  const [placeOfMeeting, setPlaceOfMeeting] = useState('');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [date, setDate] = useState('');
  const [nameOfParticipant, setNameOfParticipant] = useState('');
  const [headOfHH, setHeadOfHH] = useState<'Yes' | 'No' | ''>('');
  const [hamletTola, setHamletTola] = useState('');
  const [samagraIdNo, setSamagraIdNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [meetingsAttended, setMeetingsAttended] = useState<number | ''>('');
  const [agenda, setAgenda] = useState('');
  const [decisionTaken, setDecisionTaken] = useState('');
  const [activityImplementation, setActivityImplementation] = useState('');

  // Table Search
  const [searchTerm, setSearchTerm] = useState('');

  const handleProjectGeoChange = (next: ProjectGeoSelection) => {
    setProjectGeo(next);
    if (next.villageName !== projectGeo.villageName || next.villageName) {
      setVillage(next.villageName);
    }
  };

  const handleAutofill = (b: Beneficiary) => {
    setSelectedMasterUniqueId(b.uniqueId);
    setNameOfParticipant(b.name);
    setHeadOfHH(b.headOfHH || '');
    if (b.hamletTola) setHamletTola(b.hamletTola);
    setSamagraIdNo(b.samagraId || b.uniqueId);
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
    setFormError(null);
  };

  const clearSelectedBeneficiary = () => {
    setSelectedMasterUniqueId('');
    setNameOfParticipant('');
    setHeadOfHH('');
    setSamagraIdNo('');
    setHamletTola('');
    setMobileNo('');
  };

  const handleEdit = (v: Form7VDCMeetingRecord) => {
    setIsEditing(true);
    setEditId(v.id);
    setFormError(null);
    const resolvedGeo = resolveGeoSelection({
      organizationId: v.organizationId || '',
      organizationName: v.organizationName || '',
      projectId: v.projectId || '',
      projectName: v.projectName || '',
      stateName: v.stateName || '',
      districtName: v.districtName || '',
      tehsilName: v.tehsilName || '',
      blockName: v.blockName || '',
      clusterName: v.clusterName || '',
      villageName: v.village || '',
    });
    setProjectGeo(resolvedGeo);
    setVillage(resolvedGeo.villageName || v.village);
    setPlaceOfMeeting(v.placeOfMeeting);
    setYear(v.year);
    setMonth(v.month || '');
    setDate(v.date);
    setNameOfParticipant(v.nameOfParticipant);
    setHeadOfHH(v.headOfHH);
    setHamletTola(v.hamletTola);
    setSamagraIdNo(v.samagraIdNo);
    setMobileNo(v.mobileNo);
    setMeetingsAttended(v.meetingsAttended);
    setAgenda(v.agenda);
    setDecisionTaken(v.decisionTaken);
    setActivityImplementation(v.activityImplementation);
    const matched = beneficiaries.find(
      (b) =>
        b.samagraId === v.samagraIdNo ||
        b.uniqueId === v.samagraIdNo ||
        b.name.toLowerCase() === v.nameOfParticipant.toLowerCase()
    );
    setSelectedMasterUniqueId(matched?.uniqueId || v.samagraIdNo);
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
    setVillage('');
    setPlaceOfMeeting('');
    setYear('');
    setMonth('');
    setDate('');
    setNameOfParticipant('');
    setHeadOfHH('');
    setHamletTola('');
    setSamagraIdNo('');
    setMobileNo('');
    setMeetingsAttended('');
    setAgenda('');
    setDecisionTaken('');
    setActivityImplementation('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameOfParticipant.trim()) {
      setFormError('Please select a Participant strictly from the Beneficiary Master list.');
      return;
    }
    if (!village) {
      setFormError('Please select a Village before submitting.');
      return;
    }
    if (!headOfHH) {
      setFormError('Please select Head of Household (Yes or No).');
      return;
    }
    if (!placeOfMeeting.trim() || !agenda.trim() || !date) {
      setFormError('Place of Meeting, Date, and Agenda are required.');
      return;
    }
    setFormError(null);

    const vdcData: Form7VDCMeetingRecord = {
      id: isEditing && editId ? editId : generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || undefined,
      clusterName: projectGeo.clusterName || undefined,
      village,
      placeOfMeeting: placeOfMeeting.trim(),
      year,
      month: month || undefined,
      date,
      entryDate: date,
      nameOfParticipant: nameOfParticipant.trim(),
      headOfHH,
      hamletTola: hamletTola.trim(),
      samagraIdNo: samagraIdNo.trim() || selectedMasterUniqueId || '',
      mobileNo: mobileNo.trim(),
      meetingsAttended: Number(meetingsAttended) || 0,
      agenda: agenda.trim(),
      decisionTaken: decisionTaken.trim(),
      activityImplementation: activityImplementation.trim(),
      createdAt:
        isEditing && editId
          ? vdcMeetings.find((vd) => vd.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(vdcData);
    } else {
      onAdd(vdcData);
    }
    resetForm();
  };

  const filtered = vdcMeetings.filter(
    (v) =>
      v.nameOfParticipant.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.placeOfMeeting.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.agenda.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.decisionTaken.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.village.toLowerCase().includes(searchTerm.toLowerCase())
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
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900 font-sans">
                  {isEditing ? 'Edit VDC Meeting Record' : 'Record VDC Meeting'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Form 7: Village Development Committee deliberations, agendas and decisions.
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Form 7: VDC Meetings"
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
            selectedUniqueId={selectedMasterUniqueId}
            selectedName={nameOfParticipant}
            onClear={clearSelectedBeneficiary}
            label="Select VDC Participant strictly from Beneficiary Master"
            required
          />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ManagedDropdown
                fieldKey="village_name"
                label="Village"
                value={village}
                onChange={setVillage}
                defaultOptions={allVillages}
                required
                accentRingClass="focus:ring-orange-500"
              />

              <ManagedDropdown
                fieldKey="vdc_place"
                label="Place of Meeting"
                value={placeOfMeeting}
                onChange={setPlaceOfMeeting}
                defaultOptions={DEFAULT_VDC_PLACES}
                required
                placeholder="Select Venue"
                accentRingClass="focus:ring-orange-500"
              />
            </div>

            <DatePeriodPicker
              year={year}
              month={month}
              date={date}
              onChangeYear={setYear}
              onChangeMonth={setMonth}
              onChangeDate={setDate}
              dateLabel="Date of Meeting"
              requireDate
            />

            <div className="pt-2 border-t border-gray-100">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
                Participant Details (Synced from Master)
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Head of Household (HH)?
                  </label>
                  <div className="flex gap-2">
                    {(['Yes', 'No'] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setHeadOfHH(h)}
                        className={`flex-1 py-2 px-3 text-xs border rounded-lg font-medium transition-all ${
                          headOfHH === h
                            ? 'bg-orange-600 text-white border-orange-600'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Hamlet / Tola
                  </label>
                  <input
                    type="text"
                    value={hamletTola}
                    onChange={(e) => setHamletTola(e.target.value)}
                    placeholder="e.g., Gond Tola"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Samagra / Master ID
                  </label>
                  <input
                    type="text"
                    value={samagraIdNo}
                    readOnly
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-700 cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={mobileNo}
                    onChange={(e) => setMobileNo(e.target.value)}
                    placeholder="Mobile"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    No. of Meetings Attended *
                  </label>
                  <input
                    type="number"
                    value={meetingsAttended}
                    onChange={(e) =>
                      setMeetingsAttended(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    placeholder="Count"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
                    required
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-gray-100 space-y-4">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Minutes &amp; Decisions
              </h3>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Agenda of Meeting <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder="What was the core topic of the meeting..."
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Decision Taken by Group <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={decisionTaken}
                  onChange={(e) => setDecisionTaken(e.target.value)}
                  placeholder="Key agreements and approvals..."
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Activity Implementation Related to Meeting Agenda{' '}
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={activityImplementation}
                  onChange={(e) => setActivityImplementation(e.target.value)}
                  placeholder="How will this decision be actioned in the field..."
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none"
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
                className="flex-1 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {isEditing ? 'Update VDC Log' : 'Add VDC Meeting Entry'}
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
              <MessageSquare className="w-5 h-5 text-orange-600" />
              <h2 className="text-xl font-bold text-gray-900 font-sans">
                VDC Meeting Deliberation Logs
              </h2>
              <span className="bg-orange-100 text-orange-800 text-xs font-semibold px-2 py-0.5 rounded-full">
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
              placeholder="Search by participant, place, agenda, decision, or village..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 bg-white"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-[600px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 font-semibold border-b border-gray-100">
                  <th className="p-3">Participant Details</th>
                  <th className="p-3">Meeting Details</th>
                  <th className="p-3">Agenda</th>
                  <th className="p-3">Decisions &amp; Implementation</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-12 text-gray-400">
                      No VDC meeting records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((v) => (
                    <tr key={v.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-gray-900">{v.nameOfParticipant}</div>
                        <div className="text-[10px] text-gray-500">
                          Head of HH: {v.headOfHH} • {v.hamletTola}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          ID: {v.samagraIdNo} | Mob: {v.mobileNo}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-orange-950">{v.village}</div>
                        <div className="text-[10px] text-gray-500">{v.placeOfMeeting}</div>
                        <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                          {v.date} ({v.month ? `${v.month} ` : ''}
                          {v.year})
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-700 mt-1">
                          Attended: {v.meetingsAttended} meets
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-gray-800 max-w-[150px] truncate" title={v.agenda}>
                          Agenda: <span className="font-normal text-gray-600">{v.agenda}</span>
                        </div>
                      </td>
                      <td className="p-3 space-y-1">
                        <div
                          className="text-[10px] font-medium text-gray-900 max-w-[180px]"
                          title={v.decisionTaken}
                        >
                          <span className="font-bold text-emerald-800">Decision:</span>{' '}
                          {v.decisionTaken}
                        </div>
                        <div
                          className="text-[10px] text-orange-800 max-w-[180px]"
                          title={v.activityImplementation}
                        >
                          <span className="font-bold">Action:</span> {v.activityImplementation}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setViewingRecord(v)}
                            className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(v)}
                            className="p-1.5 bg-gray-50 hover:bg-orange-50 text-gray-500 hover:text-orange-700 rounded transition"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDelete(v.id)}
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
        title={viewingRecord ? `VDC Meeting: ${viewingRecord.placeOfMeeting}` : ''}
        subtitle={
          viewingRecord
            ? `Participant: ${viewingRecord.nameOfParticipant} · ${viewingRecord.village} · ${viewingRecord.date}`
            : ''
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        onEdit={viewingRecord ? () => handleEdit(viewingRecord) : undefined}
      />
    </div>
  );
}
