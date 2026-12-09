/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Beneficiary, VillageType } from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canEditRecordForProfile } from '../lib/roles';
import { applyGeoSelectionChange, buildLinkedGeoNodes } from '../lib/geoHierarchy';
import {
  buildCombinationUniqueIdPrefix,
  computeNextCombinationUniqueId,
  getMissingGeoFieldsForUniqueId,
  validateBeneficiaryCombinationUniqueId,
} from '../lib/beneficiaryId';
import {
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  type ProjectGeoSelection,
} from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import BeneficiaryDocumentsPanel from './BeneficiaryDocumentsPanel';
import {
  UserPlus,
  Search,
  Users,
  Trash2,
  Edit2,
  Download,
  Check,
  MapPin,
  Phone,
  FileText,
  Eye,
  Hash,
  Lock,
  AlertCircle,
  Copy,
} from 'lucide-react';

interface BeneficiaryMasterProps {
  beneficiaries: Beneficiary[];
  allBeneficiaries?: Beneficiary[];
  onAdd: (b: Beneficiary) => boolean | void | Promise<boolean | void>;
  onUpdate: (b: Beneficiary) => boolean | void | Promise<boolean | void>;
  onDelete: (id: string) => void;
  onExportCSV: () => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Beneficiary | null;
  onClearExternalEdit?: () => void;
}



const BENEFICIARY_CATEGORIES = [
  'सामान्य वर्ग (General / Unreserved - UR)',
  'अन्य पिछड़ा वर्ग (OBC - Other Backward Class)',
  'अनुसूचित जाति (SC - Scheduled Castes)',
  'अनुसूचित जनजाति (ST - Scheduled Tribes)',
] as const;

export default function BeneficiaryMaster({
  beneficiaries,
  allBeneficiaries,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: BeneficiaryMasterProps) {
  const { profile, permissions } = useAuth();
  const {
    allVillages,
    organizations,
    scopedProjects,
    scopedProjectLocations,
    locationDirectory,
  } = usePortalConfig();

  // Form State
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [originalEditUniqueId, setOriginalEditUniqueId] = useState<string | null>(null);
  const [viewRecord, setViewRecord] = useState<Beneficiary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  const [geo, setGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [uniqueId, setUniqueId] = useState('');
  const [name, setName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [village, setVillage] = useState<VillageType>('');
  const [cluster, setCluster] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [hamletTola, setHamletTola] = useState('');
  const [headOfHH, setHeadOfHH] = useState<'Yes' | 'No' | ''>('');
  const [category, setCategory] = useState('');

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [villageFilter, setVillageFilter] = useState<string>('All');
  const [genderFilter, setGenderFilter] = useState<string>('All');

  const beneficiaryPool = useMemo(
    () => (allBeneficiaries && allBeneficiaries.length > 0 ? allBeneficiaries : beneficiaries),
    [allBeneficiaries, beneficiaries]
  );

  const geoForUniqueId = useMemo(
    () => ({
      stateName: geo.stateName,
      districtName: geo.districtName,
      blockName: geo.blockName,
      villageName: (village || geo.villageName || '').trim(),
    }),
    [geo.stateName, geo.districtName, geo.blockName, geo.villageName, village]
  );

  const missingGeoForUniqueId = useMemo(
    () => getMissingGeoFieldsForUniqueId(geoForUniqueId),
    [geoForUniqueId]
  );

  const expectedUniqueIdPrefix = useMemo(
    () => buildCombinationUniqueIdPrefix(geoForUniqueId),
    [geoForUniqueId]
  );

  const nextCombinationUniqueId = useMemo(
    () =>
      computeNextCombinationUniqueId(
        beneficiaryPool,
        geoForUniqueId,
        isEditing ? editId : null
      ),
    [beneficiaryPool, geoForUniqueId, isEditing, editId]
  );

  const duplicateUniqueIdMatch = useMemo(() => {
    const clean = (isEditing ? uniqueId : nextCombinationUniqueId).trim().toUpperCase();
    if (!clean) return null;
    return (
      beneficiaryPool.find(
        (b) =>
          (!isEditing || b.id !== editId) &&
          String(b.uniqueId || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [isEditing, uniqueId, nextCombinationUniqueId, beneficiaryPool, editId]);

  const uniqueIdValidationError = useMemo(() => {
    const activeUniqueId = (isEditing ? uniqueId : nextCombinationUniqueId).trim();
    if (isEditing && originalEditUniqueId && activeUniqueId === originalEditUniqueId.trim()) {
      return null;
    }
    return validateBeneficiaryCombinationUniqueId(activeUniqueId, geoForUniqueId);
  }, [isEditing, uniqueId, nextCombinationUniqueId, originalEditUniqueId, geoForUniqueId]);

  const duplicateAadhaarMatch = useMemo(() => {
    const clean = aadhaarNo.trim();
    if (!/^\d{12}$/.test(clean)) return null;
    return (
      beneficiaryPool.find(
        (b) =>
          (!isEditing || b.id !== editId) &&
          String(b.aadhaarNo || '').trim() === clean
      ) || null
    );
  }, [aadhaarNo, beneficiaryPool, isEditing, editId]);

  // Keep combination Unique ID synchronized when creating a new beneficiary
  useEffect(() => {
    if (!isEditing) {
      setUniqueId(nextCombinationUniqueId);
    }
  }, [isEditing, nextCombinationUniqueId]);

  // Sync geo cluster/gramPanchayat/village selections into fields
  const handleGeoChange = useCallback((next: ProjectGeoSelection) => {
    setGeo(next);
    setCluster(next.clusterName || '');
    setGramPanchayat(next.gramPanchayat || '');
    setVillage(next.villageName || '');
  }, []);

  const resetForm = () => {
    setIsEditing(false);
    setEditId(null);
    setOriginalEditUniqueId(null);
    setFormError(null);
    setGeo(EMPTY_PROJECT_GEO);
    setUniqueId('');
    setName('');
    setFatherHusbandName('');
    setGender('');
    setVillage('');
    setCluster('');
    setGramPanchayat('');
    setAadhaarNo('');
    setMobileNo('');
    setHamletTola('');
    setHeadOfHH('');
    setCategory('');
  };

  const handleEdit = (b: Beneficiary) => {
    if (!canEditRecordForProfile(profile, b)) {
      setFormError(
        'View-only record: Field Workers can view all project villages, but can only edit records in their own assigned village(s).'
      );
      return;
    }
    setIsEditing(true);
    setEditId(b.id);
    setOriginalEditUniqueId(b.uniqueId);
    setFormError(null);
    const initialGeo: ProjectGeoSelection = {
      organizationId: b.organizationId || '',
      organizationName: b.organizationName || '',
      projectId: b.projectId || '',
      projectName: b.projectName || '',
      stateName: b.stateName || '',
      districtName: b.districtName || '',
      tehsilName: b.tehsilName || '',
      blockName: b.blockName || '',
      clusterName: b.clusterName || b.cluster || '',
      gramPanchayat: b.gramPanchayat || '',
      villageName: b.village || '',
    };

    const resolvedGeo: ProjectGeoSelection =
      b.village &&
      (!b.projectId || !b.organizationId || !b.stateName || !b.districtName || !b.blockName)
        ? applyGeoSelectionChange({
            nodes: buildLinkedGeoNodes({
              organizations,
              projects: scopedProjects,
              projectLocations: scopedProjectLocations,
              locationDirectory,
              allowedVillages:
                profile?.role === 'field_worker' && profile.assignedVillages.length > 0
                  ? profile.assignedVillages
                  : null,
            }),
            organizations,
            projects: scopedProjects,
            locationDirectory,
            current: {
              ...initialGeo,
              gramPanchayat: initialGeo.gramPanchayat || '',
            },
            field: 'villageName',
            nextValue: b.village,
            allowedVillages:
              profile?.role === 'field_worker' && profile.assignedVillages.length > 0
                ? profile.assignedVillages
                : null,
          })
        : initialGeo;

    setGeo(resolvedGeo);
    setUniqueId(b.uniqueId);
    setName(b.name);
    setFatherHusbandName(b.fatherHusbandName);
    setGender(b.gender);
    setVillage(resolvedGeo.villageName || b.village);
    setCluster(resolvedGeo.clusterName || b.cluster);
    setGramPanchayat(resolvedGeo.gramPanchayat || b.gramPanchayat);
    setAadhaarNo(b.aadhaarNo || '');
    setMobileNo(b.mobileNo || '');
    setHamletTola(b.hamletTola || '');
    setHeadOfHH(b.headOfHH || '');
    setCategory(b.category || '');
    onShowEntryForm?.();

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const resolvedUniqueId = (
      isEditing ? uniqueId.trim() : nextCombinationUniqueId.trim()
    ).toUpperCase();
    const resolvedVillage = (village || geo.villageName || '').trim();

    if (
      !isEditing ||
      (originalEditUniqueId && resolvedUniqueId !== originalEditUniqueId.trim().toUpperCase())
    ) {
      const comboError = validateBeneficiaryCombinationUniqueId(
        resolvedUniqueId,
        geoForUniqueId
      );
      if (comboError) {
        setFormError(comboError);
        return;
      }
    }

    if (!name.trim() || !resolvedUniqueId || !resolvedVillage) {
      setFormError(
        'Please fill in Beneficiary Name with Surname, State/District/Block/Village, and Unique ID.'
      );
      return;
    }

    if (!gender) {
      setFormError('Please select Gender.');
      return;
    }

    const cleanAadhaar = aadhaarNo.trim();
    if (cleanAadhaar && !/^\d{12}$/.test(cleanAadhaar)) {
      setFormError('Aadhaar Number must be exactly 12 digits.');
      return;
    }

    if (duplicateAadhaarMatch) {
      setFormError(
        `Duplicate Beneficiary: Aadhaar Number ${cleanAadhaar} is already registered to ${duplicateAadhaarMatch.name} (ID #${duplicateAadhaarMatch.uniqueId}${duplicateAadhaarMatch.village ? `, Village: ${duplicateAadhaarMatch.village}` : ''}).`
      );
      return;
    }

    const cleanMobile = mobileNo.trim();
    if (cleanMobile && !/^\d{10}$/.test(cleanMobile)) {
      setFormError('Mobile Number must be exactly 10 digits.');
      return;
    }

    if (duplicateUniqueIdMatch) {
      setFormError(
        `A beneficiary with Unique ID ${resolvedUniqueId} already exists (${duplicateUniqueIdMatch.name}).`
      );
      return;
    }

    setFormError(null);
    const beneficiaryData: Beneficiary = {
      id: isEditing && editId ? editId : generateId(),
      organizationId: geo.organizationId || undefined,
      organizationName: geo.organizationName || undefined,
      projectId: geo.projectId || undefined,
      projectName: geo.projectName || undefined,
      stateName: geo.stateName || undefined,
      districtName: geo.districtName || undefined,
      tehsilName: geo.tehsilName || undefined,
      blockName: geo.blockName || undefined,
      clusterName: (cluster || geo.clusterName || '').trim() || undefined,
      villageName: resolvedVillage,
      uniqueId: resolvedUniqueId,
      name: name.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      gender,
      village: resolvedVillage,
      cluster: (cluster || geo.clusterName || '').trim(),
      gramPanchayat: (gramPanchayat || geo.gramPanchayat || '').trim(),
      aadhaarNo: cleanAadhaar || undefined,
      mobileNo: cleanMobile || undefined,
      hamletTola: hamletTola.trim() || undefined,
      headOfHH: headOfHH || undefined,
      category: category.trim() || undefined,
      createdAt:
        isEditing && editId
          ? beneficiaries.find((b) => b.id === editId)?.createdAt ||
            new Date().toISOString()
          : new Date().toISOString(),
    };

    setSubmitting(true);
    try {
      const result = isEditing
        ? await onUpdate(beneficiaryData)
        : await onAdd(beneficiaryData);
      if (result !== false) {
        resetForm();
      } else {
        setFormError(
          'Beneficiary entry could not be saved. Please check the alert banner above for permission or validation details.'
        );
      }
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save beneficiary entry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered Beneficiaries
  const filtered = beneficiaries.filter((b) => {
    const matchesSearch =
      b.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.uniqueId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (b.fatherHusbandName &&
        b.fatherHusbandName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (b.mobileNo && b.mobileNo.includes(searchTerm)) ||
      (b.aadhaarNo && b.aadhaarNo.includes(searchTerm));

    const matchesVillage = villageFilter === 'All' || b.village === villageFilter;
    const matchesGender = genderFilter === 'All' || b.gender === genderFilter;

    return matchesSearch && matchesVillage && matchesGender;
  });

  const filterVillages = useMemo(
    () =>
      Array.from(
        new Set([...allVillages, ...beneficiaries.map((b) => b.village).filter(Boolean)])
      ),
    [allVillages, beneficiaries]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Column: Register / Edit Form */}
      {!hideEntryForm && (
        <div
          className={`${
            hideSummaryTable ? 'lg:col-span-12' : 'lg:col-span-5'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6`}
        >
          <div className="flex items-start justify-between gap-3 -mx-6 -mt-6 px-6 py-4 rounded-t-2xl mb-5 bg-[#8FBC8F] border-b border-[#7aa87a]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/85 flex items-center justify-center text-emerald-800 shrink-0 shadow-xs">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {isEditing ? 'Edit Beneficiary' : 'Beneficiary Register'}
                </h2>
                <p className="text-xs text-gray-800 mt-0.5">
                  {isEditing
                    ? 'Modify the details of registered farmer.'
                    : 'Auto-assigns Unique ID from State, District, Block, Village & 0001 combination.'}
                </p>
              </div>
            </div>
            <DropdownManagerButton
              formTitle="Beneficiary Master Form"
              fields={[
                { fieldKey: 'state_name', label: 'State' },
                { fieldKey: 'district_name', label: 'District' },
                { fieldKey: 'tehsil_name', label: 'Tehsil' },
                { fieldKey: 'block_name', label: 'Block' },
                { fieldKey: 'cluster_name', label: 'Cluster' },
                { fieldKey: 'village_name', label: 'Village' },
                { fieldKey: 'gram_panchayat', label: 'Gram Panchayat' },
              ]}
            />
          </div>

          {formError && (
            <div className="mb-4 space-y-2.5">
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
              {(formError.toLowerCase().includes('permission') ||
                formError.toLowerCase().includes('firestore.rules') ||
                formError.toLowerCase().includes('(default)')) && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                  <p className="font-bold">
                    Cloud Firestore <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">(default)</code> database ko updated Beneficiary rules chahiye (Aadhaar &amp; Category fields ke liye)
                  </p>
                  <p className="text-[11px] text-amber-900">
                    Workspace ki <code className="font-mono">firestore.rules</code> file update ho chuki hai. Agar aapka app <code className="font-mono">(default)</code> database se connected hai, to CLI ya Firebase Console → Firestore Database → <code className="font-mono">(default)</code> → Rules mein publish karein.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText('firebase deploy --only firestore:rules');
                        setCopiedCmd(true);
                        setTimeout(() => setCopiedCmd(false), 2500);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 font-semibold transition flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedCmd ? 'Copied!' : 'Copy CLI Command'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const snippet = `function isValidBeneficiary(data) {
      return data.keys().hasAll([
          'uniqueId', 'name', 'fatherHusbandName', 'gender', 'village',
          'cluster', 'gramPanchayat', 'createdByUid', 'createdByEmail',
          'createdAt', 'updatedAt'
        ]) &&
        data.keys().hasOnly([
          'uniqueId', 'name', 'fatherHusbandName', 'gender', 'village',
          'cluster', 'gramPanchayat', 'samagraId', 'aadhaarNo', 'mobileNo', 'hamletTola',
          'headOfHH', 'category', 'role', 'organizationId', 'organizationName', 'projectId',
          'projectName', 'stateName', 'districtName', 'tehsilName', 'blockName',
          'clusterName', 'villageName', 'month', 'entryDate', 'assignedVillages',
          'ownerAdminUid', 'createdByUid', 'createdByEmail', 'createdAt', 'updatedAt'
        ]) &&
        isBoundedString(data.uniqueId, 1, 120) &&
        isBoundedString(data.name, 1, 160) &&
        isBoundedString(data.fatherHusbandName, 0, 160) &&
        data.gender in ['Male', 'Female', 'Other'] &&
        isBoundedString(data.village, 1, 120) &&
        isBoundedString(data.cluster, 0, 120) &&
        isBoundedString(data.gramPanchayat, 0, 120) &&
        isOptionalBoundedString(data, 'samagraId', 100) &&
        (!('aadhaarNo' in data) || data.aadhaarNo == null || (data.aadhaarNo is string && data.aadhaarNo.size() <= 20 && data.aadhaarNo.matches('^[0-9]{12}$'))) &&
        isOptionalBoundedString(data, 'mobileNo', 30) &&
        isOptionalBoundedString(data, 'hamletTola', 120) &&
        isOptionalBoundedString(data, 'headOfHH', 20) &&
        isOptionalBoundedString(data, 'category', 120) &&
        hasValidAuditGeoMetadata(data);
    }

    match /beneficiaries/{recordId} {
      allow get: if isVerifiedUser() && isValidId(recordId) && canReadDomainRecord(existing());
      allow list: if isVerifiedUser() && canListDomainRecord(resource.data);
      allow create: if isVerifiedUser() &&
        isValidId(recordId) &&
        isValidBeneficiary(incoming()) &&
        incoming().createdByUid == request.auth.uid &&
        incoming().createdAt == request.time &&
        incoming().updatedAt == request.time &&
        canCreateDomainRecord('directory', incoming());
      allow update: if isVerifiedUser() &&
        isValidId(recordId) &&
        isValidBeneficiary(incoming()) &&
        incoming().createdByUid == existing().createdByUid &&
        incoming().createdAt == existing().createdAt &&
        incoming().updatedAt == request.time &&
        incoming().diff(existing()).affectedKeys().hasOnly([
          'uniqueId', 'name', 'fatherHusbandName', 'gender', 'village',
          'cluster', 'gramPanchayat', 'samagraId', 'aadhaarNo', 'mobileNo', 'hamletTola',
          'headOfHH', 'category', 'organizationId', 'organizationName', 'projectId', 'projectName',
          'stateName', 'districtName', 'tehsilName', 'blockName', 'clusterName',
          'villageName', 'month', 'entryDate', 'ownerAdminUid', 'updatedAt'
        ]) &&
        canUpdateDomainRecord('directory', existing(), incoming());
      allow delete: if isVerifiedUser() &&
        isValidId(recordId) &&
        canDeleteDomainRecord('directory', existing());
    }`;
                        void navigator.clipboard?.writeText(snippet);
                        setCopiedRules(true);
                        setTimeout(() => setCopiedRules(false), 2500);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-semibold transition flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedRules ? 'Copied!' : 'Copy Beneficiary Rules'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <ProjectGeoLinkSelector value={geo} onChange={handleGeoChange} compact />

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                  <Hash className="w-3 h-3 text-emerald-600" />
                  Beneficiary Unique ID (State-Dist-Block-Village-0001){' '}
                  <span className="text-red-500">*</span>
                </label>
                {isEditing &&
                  expectedUniqueIdPrefix &&
                  uniqueId.trim().toUpperCase() !==
                    nextCombinationUniqueId.trim().toUpperCase() &&
                  (!expectedUniqueIdPrefix ||
                    !uniqueId.trim().toUpperCase().startsWith(`${expectedUniqueIdPrefix}-`)) && (
                    <button
                      type="button"
                      onClick={() => setUniqueId(nextCombinationUniqueId)}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 underline"
                    >
                      Generate Combination ID
                    </button>
                  )}
              </div>
              <input
                type="text"
                value={isEditing ? uniqueId : nextCombinationUniqueId}
                readOnly
                placeholder="Select State, District, Block & Village (e.g. MP-MAN-BIC-SUK-0001)"
                className={`w-full px-3 py-2 border rounded-lg text-sm font-mono font-bold cursor-not-allowed ${
                  duplicateUniqueIdMatch ||
                  (!isEditing && missingGeoForUniqueId.length > 0) ||
                  uniqueIdValidationError
                    ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                    : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                }`}
                title="Auto-generated from State, District, Block, Village and 0001 sequence"
              />
              {duplicateUniqueIdMatch ? (
                <p className="text-[10px] text-rose-600 font-semibold mt-0.5">
                  Duplicate Unique ID: already assigned to {duplicateUniqueIdMatch.name}.
                </p>
              ) : !isEditing && missingGeoForUniqueId.length > 0 ? (
                <p className="text-[10px] text-amber-700 font-medium mt-0.5">
                  Select {missingGeoForUniqueId.join(', ')} above to generate Unique ID (Format:
                  STATE-DIST-BLOCK-VILLAGE-0001).
                </p>
              ) : uniqueIdValidationError ? (
                <p className="text-[10px] text-rose-600 font-medium mt-0.5">
                  {uniqueIdValidationError}
                </p>
              ) : expectedUniqueIdPrefix ? (
                <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                  Valid combination ID ({expectedUniqueIdPrefix}-0001 series)
                </p>
              ) : (
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Auto-generated from State, District, Block, Village + 0001 sequence
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Beneficiary Name with Surname <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Beneficiary Name with Surname"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Father/Husband Name
                </label>
                <input
                  type="text"
                  value={fatherHusbandName}
                  onChange={(e) => setFatherHusbandName(e.target.value)}
                  placeholder="Father or Husband's Name"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Gender <span className="text-red-500">*</span>
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other' | '')}
                  required
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select Gender --</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Head of Household?
                </label>
                <select
                  value={headOfHH}
                  onChange={(e) => setHeadOfHH(e.target.value as 'Yes' | 'No' | '')}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select --</option>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Aadhaar Number
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={aadhaarNo}
                  onChange={(e) =>
                    setAadhaarNo(e.target.value.replace(/\D/g, '').slice(0, 12))
                  }
                  minLength={12}
                  maxLength={12}
                  pattern="\d{12}"
                  title="Aadhaar Number must be exactly 12 digits"
                  placeholder="12-digit Aadhaar Number"
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 ${
                    duplicateAadhaarMatch || (aadhaarNo.length > 0 && aadhaarNo.length !== 12)
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-gray-200 focus:ring-emerald-500'
                  }`}
                />
                {duplicateAadhaarMatch ? (
                  <p className="text-[10px] mt-0.5 font-semibold text-rose-600">
                    Already registered: {duplicateAadhaarMatch.name} (ID #
                    {duplicateAadhaarMatch.uniqueId}
                    {duplicateAadhaarMatch.village ? `, ${duplicateAadhaarMatch.village}` : ''})
                  </p>
                ) : (
                  aadhaarNo.length > 0 && (
                    <p
                      className={`text-[10px] mt-0.5 font-medium ${
                        aadhaarNo.length === 12 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {aadhaarNo.length === 12
                        ? 'Valid 12-digit Aadhaar Number'
                        : `Enter 12 digits (${aadhaarNo.length}/12)`}
                    </p>
                  )
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={mobileNo}
                  onChange={(e) =>
                    setMobileNo(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  minLength={10}
                  maxLength={10}
                  pattern="\d{10}"
                  title="Mobile Number must be exactly 10 digits"
                  placeholder="10-digit Mobile No."
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 ${
                    mobileNo.length > 0 && mobileNo.length !== 10
                      ? 'border-rose-300 focus:ring-rose-500'
                      : 'border-gray-200 focus:ring-emerald-500'
                  }`}
                />
                {mobileNo.length > 0 && (
                  <p
                    className={`text-[10px] mt-0.5 font-medium ${
                      mobileNo.length === 10 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {mobileNo.length === 10
                      ? 'Valid 10-digit Mobile Number'
                      : `Enter 10 digits (${mobileNo.length}/10)`}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Select Category --</option>
                  {BENEFICIARY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Hamlet / Tola
                </label>
                <input
                  type="text"
                  value={hamletTola}
                  onChange={(e) => setHamletTola(e.target.value)}
                  placeholder="e.g., Patel Tola, Purana Ward"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                disabled={submitting}
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {submitting
                  ? 'Saving...'
                  : isEditing
                    ? 'Update Beneficiary'
                    : 'Register Farmer'}
              </button>
            </div>
          </form>

          {isEditing && editId && (
            <BeneficiaryDocumentsPanel
              beneficiaryId={editId}
              canModify={true}
            />
          )}
        </div>
      )}

      {/* Right Column: Directory & Table */}
      {!hideSummaryTable && (
        <div
          className={`${
            hideEntryForm ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-white rounded-2xl border border-gray-100 shadow-sm p-6`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" />
              <h2 className="text-xl font-bold text-gray-900">Beneficiary Directory</h2>
              <span className="bg-emerald-100 text-emerald-800 text-xs font-semibold px-2 py-0.5 rounded-full ml-1">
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

          {/* Search & Filters Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search by name, ID, Aadhaar, mobile..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
              />
            </div>

            <div>
              <select
                value={villageFilter}
                onChange={(e) => setVillageFilter(e.target.value)}
                className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
              >
                <option value="All">All Villages</option>
                {filterVillages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
              >
                <option value="All">All Genders</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          {/* Directory List / Cards */}
          {filtered.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-gray-100 rounded-xl">
              <Users className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-500">No beneficiaries registered</p>
              <p className="text-xs text-gray-400 mt-1">
                Try registering a new farmer or resetting filters.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {filtered.map((b, idx) => (
                <div
                  key={b.id}
                  className="p-4 border border-gray-100 hover:border-emerald-200 rounded-xl hover:shadow-sm transition bg-white flex flex-col sm:flex-row justify-between gap-4 items-start sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono text-slate-400">
                        S.N. {idx + 1}
                      </span>
                      <span className="bg-emerald-100 text-emerald-900 font-mono text-[11px] px-2 py-0.5 rounded font-bold">
                        ID #{b.uniqueId}
                      </span>
                      <span className="font-bold text-gray-900 text-sm">{b.name}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                          b.gender === 'Female'
                            ? 'bg-pink-50 text-pink-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {b.gender}
                      </span>
                    </div>

                    <p className="text-xs text-gray-500 flex items-center gap-1">
                      <span className="font-semibold">Father/Husband:</span>{' '}
                      {b.fatherHusbandName || 'N/A'}
                    </p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400 pt-1">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-600" />
                        Village: <span className="font-semibold text-gray-600">{b.village}</span>
                      </span>
                      {b.projectName && (
                        <span className="text-blue-700 font-medium">
                          Project: {b.projectName}
                        </span>
                      )}
                      {b.mobileNo && (
                        <span className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-gray-400" />
                          {b.mobileNo}
                        </span>
                      )}
                      {b.aadhaarNo && (
                        <span className="flex items-center gap-1">
                          <FileText className="w-3 h-3 text-gray-400" />
                          Aadhaar: {b.aadhaarNo}
                        </span>
                      )}
                      {b.category && (
                        <span>
                          Category: <span className="font-semibold text-gray-600">{b.category}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-gray-50">
                    <button
                      type="button"
                      onClick={() => setViewRecord(b)}
                      className="p-1.5 bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-700 rounded transition"
                      title="Open & View Details"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {canEditRecordForProfile(profile, b) ? (
                      <button
                        type="button"
                        onClick={() => handleEdit(b)}
                        className="p-1.5 bg-gray-50 hover:bg-emerald-50 text-gray-500 hover:text-emerald-700 rounded transition"
                        title="Edit Beneficiary"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span
                        className="p-1.5 bg-slate-50 text-slate-300 rounded cursor-not-allowed"
                        title="View-only: belongs to another village"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    )}
                    {permissions?.canDeleteRecords && canEditRecordForProfile(profile, b) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Are you sure you want to delete ${b.name}?`)) {
                            onDelete(b.id);
                          }
                        }}
                        className="p-1.5 bg-gray-50 hover:bg-rose-50 text-gray-500 hover:text-rose-700 rounded transition"
                        title="Delete Beneficiary"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <RecordDetailModal
        isOpen={Boolean(viewRecord)}
        title={viewRecord ? `Beneficiary: ${viewRecord.name}` : ''}
        subtitle={viewRecord ? `Unique ID #${viewRecord.uniqueId} · ${viewRecord.village}` : ''}
        record={viewRecord}
        onClose={() => setViewRecord(null)}
        onEdit={
          viewRecord && canEditRecordForProfile(profile, viewRecord)
            ? () => {
                handleEdit(viewRecord);
              }
            : undefined
        }
        extraContent={
          viewRecord ? (
            <BeneficiaryDocumentsPanel
              beneficiaryId={viewRecord.id}
              canModify={canEditRecordForProfile(profile, viewRecord)}
            />
          ) : undefined
        }
      />
    </div>
  );
}
