/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Building,
  Check,
  Edit2,
  MapPin,
  Phone,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  OFFICE_LEVEL_TYPES,
  type OfficeLevelType,
  type OrganizationOfficeRecord,
  type OrganizationRecord,
  type ProjectRecord,
} from '../types';
import {
  createOfficeRecord,
  deleteOfficeRecord,
  updateOfficeRecord,
} from '../db/offices';
import { recordAuditLog, resolveTenantAdminUid } from '../db/users';
import { formatApiUserMessage } from '../lib/firebase';
import { dedupeInEntryOrder, sortByEntryOrder } from '../lib/geoHierarchy';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';

const ALL_PROJECTS_SCOPE_ID = 'ALL_PROJECTS';
const ALL_PROJECTS_SCOPE_LABEL = 'All Projects';

function uniqueStrings(values: string[], includeCurrent?: string): string[] {
  const out = dedupeInEntryOrder(values);
  const cur = includeCurrent?.trim();
  if (cur && !out.some((v) => v.toLowerCase() === cur.toLowerCase())) {
    out.unshift(cur);
  }
  return out;
}

interface OfficeHierarchySectionProps {
  organizations: OrganizationRecord[];
  projects: ProjectRecord[];
  selectedOrgId: string;
  selectedProjectFilter: string;
  searchQuery: string;
  singleLockedOrgId: string | null;
  isOrganizationLocked: boolean;
  canManageOffices: boolean;
  externalCreateTrigger?: number;
  onNotice: (notice: { type: 'success' | 'error'; text: string } | null) => void;
}

export default function OfficeHierarchySection({
  organizations,
  projects,
  selectedOrgId,
  selectedProjectFilter,
  searchQuery,
  singleLockedOrgId,
  isOrganizationLocked,
  canManageOffices,
  externalCreateTrigger = 0,
  onNotice,
}: OfficeHierarchySectionProps) {
  const { profile } = useAuth();
  const {
    offices,
    orgOfficeLocations,
    dropdownOptions,
    userAssignedProjectIds,
    refreshConfig,
  } = usePortalConfig();
  const tenantAdminUid = profile ? resolveTenantAdminUid(profile) : '';
  const hasOrgWideProjectAccess = !userAssignedProjectIds || userAssignedProjectIds.length === 0;

  const [showForm, setShowForm] = useState(false);
  const [editingOffice, setEditingOffice] = useState<OrganizationOfficeRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [organizationId, setOrganizationId] = useState(
    singleLockedOrgId || (selectedOrgId !== 'ALL' ? selectedOrgId : '')
  );
  const [officeLevelType, setOfficeLevelType] = useState<OfficeLevelType>('Project Office');
  const [projectId, setProjectId] = useState(
    selectedProjectFilter !== 'ALL' ? selectedProjectFilter : ''
  );
  const [officeCode, setOfficeCode] = useState('');
  const [officeName, setOfficeName] = useState('');
  const [stateName, setStateName] = useState('');
  const [districtName, setDistrictName] = useState('');
  const [tehsilName, setTehsilName] = useState('');
  const [blockName, setBlockName] = useState('');
  const [address, setAddress] = useState('');
  const [inchargeName, setInchargeName] = useState('');
  const [inchargePhone, setInchargePhone] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  const [filterLevel, setFilterLevel] = useState<'ALL' | OfficeLevelType>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<OrganizationOfficeRecord | null>(null);

  const orgProjectsForForm = useMemo(() => {
    const orgId = singleLockedOrgId || organizationId;
    return projects.filter((p) => !orgId || p.organizationId === orgId);
  }, [projects, organizationId, singleLockedOrgId]);

  // New Office creation is linked strictly to Location Directory -> Organizations & Office Locations tab
  const orderedOrgOfficeLocations = useMemo(
    () => sortByEntryOrder(orgOfficeLocations),
    [orgOfficeLocations]
  );

  const stateOptions = useMemo(() => {
    const dirStates = orderedOrgOfficeLocations.map((e) => e.stateName);
    const customStates = dropdownOptions
      .filter((opt) => opt.fieldKey === 'org_office_state_name')
      .map((opt) => opt.value);
    return uniqueStrings([...dirStates, ...customStates], stateName);
  }, [orderedOrgOfficeLocations, dropdownOptions, stateName]);

  const districtOptions = useMemo(() => {
    const cleanState = stateName.trim().toLowerCase();
    const matchedDir = orderedOrgOfficeLocations.filter(
      (e) => !cleanState || e.stateName.trim().toLowerCase() === cleanState
    );
    const customDistricts = dropdownOptions
      .filter((opt) => {
        if (opt.fieldKey === 'org_office_district_name' || opt.fieldKey === 'hq_district_name') {
          return true;
        }
        if (opt.fieldKey.startsWith('hq_district_name::')) {
          const optState = opt.fieldKey.slice('hq_district_name::'.length).trim().toLowerCase();
          return !cleanState || optState === cleanState;
        }
        return false;
      })
      .map((opt) => opt.value);
    const base = [...matchedDir.map((e) => e.districtName), ...customDistricts];
    return uniqueStrings(base, districtName);
  }, [orderedOrgOfficeLocations, dropdownOptions, stateName, districtName]);

  const tehsilOptions = useMemo(() => {
    const matched = orderedOrgOfficeLocations.filter(
      (e) =>
        (!stateName || e.stateName.trim().toLowerCase() === stateName.trim().toLowerCase()) &&
        (!districtName || e.districtName.trim().toLowerCase() === districtName.trim().toLowerCase())
    );
    const customTehsils = dropdownOptions
      .filter((opt) => opt.fieldKey === 'org_office_tehsil_name')
      .map((opt) => opt.value);
    return uniqueStrings([...matched.map((e) => e.tehsilName), ...customTehsils], tehsilName);
  }, [orderedOrgOfficeLocations, dropdownOptions, stateName, districtName, tehsilName]);

  const blockOptions = useMemo(() => {
    const matched = orderedOrgOfficeLocations.filter(
      (e) =>
        (!stateName || e.stateName.trim().toLowerCase() === stateName.trim().toLowerCase()) &&
        (!districtName || e.districtName.trim().toLowerCase() === districtName.trim().toLowerCase()) &&
        (!tehsilName || e.tehsilName.trim().toLowerCase() === tehsilName.trim().toLowerCase())
    );
    const customBlocks = dropdownOptions
      .filter((opt) => opt.fieldKey === 'org_office_block_name')
      .map((opt) => opt.value);
    return uniqueStrings([...matched.map((e) => e.blockName), ...customBlocks], blockName);
  }, [orderedOrgOfficeLocations, dropdownOptions, stateName, districtName, tehsilName, blockName]);

  const resetForm = (closeDrawer = true) => {
    setEditingOffice(null);
    const defaultOrgId =
      singleLockedOrgId ||
      (selectedOrgId !== 'ALL' ? selectedOrgId : organizations[0]?.id || '');
    const matchingProj = projects.find(
      (p) =>
        p.id === selectedProjectFilter && (!defaultOrgId || p.organizationId === defaultOrgId)
    );
    const defaultOrg = organizations.find((o) => o.id === defaultOrgId);
    const candidateState = defaultOrg?.stateName || '';
    const candidateDistrict = defaultOrg?.districtName || '';
    const hasStateInOrgDir =
      candidateState &&
      orderedOrgOfficeLocations.some(
        (e) => e.stateName.trim().toLowerCase() === candidateState.trim().toLowerCase()
      );
    const hasDistInOrgDir =
      candidateDistrict &&
      orderedOrgOfficeLocations.some(
        (e) =>
          (!candidateState ||
            e.stateName.trim().toLowerCase() === candidateState.trim().toLowerCase()) &&
          e.districtName.trim().toLowerCase() === candidateDistrict.trim().toLowerCase()
      );
    setOrganizationId(defaultOrgId);
    setOfficeLevelType('Project Office');
    setProjectId(matchingProj?.id || (hasOrgWideProjectAccess ? ALL_PROJECTS_SCOPE_ID : ''));
    setOfficeCode('');
    setOfficeName('');
    setStateName(hasStateInOrgDir ? candidateState : '');
    setDistrictName(hasDistInOrgDir ? candidateDistrict : '');
    setTehsilName('');
    setBlockName('');
    setAddress('');
    setInchargeName('');
    setInchargePhone('');
    setStatus('Active');
    if (closeDrawer) setShowForm(false);
  };

  useEffect(() => {
    if (externalCreateTrigger > 0 && canManageOffices) {
      resetForm(false);
      setShowForm(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger]);

  const handleOpenEdit = (office: OrganizationOfficeRecord) => {
    setEditingOffice(office);
    setOrganizationId(singleLockedOrgId || office.organizationId || '');
    setOfficeLevelType(office.officeLevelType || 'Project Office');
    setProjectId(office.projectId || ALL_PROJECTS_SCOPE_ID);
    setOfficeCode(office.officeCode || '');
    setOfficeName(office.officeName || '');
    setStateName(office.stateName || '');
    setDistrictName(office.districtName || '');
    setTehsilName(office.tehsilName || '');
    setBlockName(office.blockName || '');
    setAddress(office.address || '');
    setInchargeName(office.inchargeName || '');
    setInchargePhone(office.inchargePhone || '');
    setStatus(office.status === 'Inactive' ? 'Inactive' : 'Active');
    setShowForm(true);
  };

  const handleProjectChange = (nextProjId: string) => {
    setProjectId(nextProjId);
    if (nextProjId && nextProjId !== ALL_PROJECTS_SCOPE_ID) {
      const proj = projects.find((p) => p.id === nextProjId);
      if (proj) {
        const matchedEntry = orderedOrgOfficeLocations.find(
          (e) =>
            proj.stateName &&
            proj.districtName &&
            e.stateName.trim().toLowerCase() === proj.stateName.trim().toLowerCase() &&
            e.districtName.trim().toLowerCase() === proj.districtName.trim().toLowerCase()
        );
        if (matchedEntry) {
          setStateName(matchedEntry.stateName);
          setDistrictName(matchedEntry.districtName);
          if (
            proj.tehsil &&
            matchedEntry.tehsilName.trim().toLowerCase() === proj.tehsil.trim().toLowerCase()
          ) {
            setTehsilName(matchedEntry.tehsilName);
          }
          if (
            proj.blockName &&
            matchedEntry.blockName.trim().toLowerCase() === proj.blockName.trim().toLowerCase()
          ) {
            setBlockName(matchedEntry.blockName);
          }
        }
      }
    }
  };

  const handleLevelChange = (nextLevel: OfficeLevelType) => {
    setOfficeLevelType(nextLevel);
    if (nextLevel === 'Project Office' && projectId === ALL_PROJECTS_SCOPE_ID) {
      setProjectId(orgProjectsForForm[0]?.id || '');
    } else if (nextLevel === 'State Level Office') {
      setDistrictName('');
      setTehsilName('');
      setBlockName('');
    } else if (nextLevel === 'District Level Office') {
      setTehsilName('');
      setBlockName('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageOffices || !profile) return;
    onNotice(null);

    const effectiveOrgId = singleLockedOrgId || organizationId;
    if (!effectiveOrgId) {
      onNotice({ type: 'error', text: 'Please select an Organization for this Office.' });
      return;
    }
    if (officeLevelType === 'Project Office' && (!projectId || projectId === ALL_PROJECTS_SCOPE_ID)) {
      onNotice({
        type: 'error',
        text: 'A specific Project is compulsory when Office Level Type is Project Office.',
      });
      return;
    }
    if (!officeName.trim()) {
      onNotice({ type: 'error', text: 'Office Name is compulsory.' });
      return;
    }
    if (!stateName.trim()) {
      onNotice({ type: 'error', text: 'State is compulsory for an Office.' });
      return;
    }
    if (officeLevelType !== 'State Level Office' && !districtName.trim()) {
      onNotice({
        type: 'error',
        text: `District is compulsory for ${officeLevelType}.`,
      });
      return;
    }
    if (officeLevelType === 'Tehsil Level Office' && !tehsilName.trim()) {
      onNotice({ type: 'error', text: 'Tehsil is compulsory for Tehsil Level Office.' });
      return;
    }
    if (officeLevelType === 'Block Level Office' && !blockName.trim()) {
      onNotice({ type: 'error', text: 'Block is compulsory for Block Level Office.' });
      return;
    }
    if (!address.trim()) {
      onNotice({ type: 'error', text: 'Office Address is compulsory.' });
      return;
    }

    const cleanPhone = inchargePhone.trim().replace(/[\s-]/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('+91') && cleanPhone.length === 13
        ? cleanPhone.slice(3)
        : cleanPhone.startsWith('91') && cleanPhone.length === 12
          ? cleanPhone.slice(2)
          : cleanPhone;
    if (normalizedPhone && !/^\d{10}$/.test(normalizedPhone)) {
      onNotice({
        type: 'error',
        text: 'In-charge Phone must be a valid 10-digit mobile number.',
      });
      return;
    }

    const org = organizations.find((o) => o.id === effectiveOrgId);
    const proj =
      projectId && projectId !== ALL_PROJECTS_SCOPE_ID
        ? projects.find((p) => p.id === projectId)
        : null;

    const payload = {
      organizationId: effectiveOrgId,
      organizationName: org?.name || '',
      projectId: proj ? proj.id : ALL_PROJECTS_SCOPE_ID,
      projectName: proj ? proj.name : ALL_PROJECTS_SCOPE_LABEL,
      officeLevelType,
      officeCode: officeCode.trim().toUpperCase(),
      officeName: officeName.trim(),
      stateName: stateName.trim(),
      districtName: districtName.trim(),
      tehsilName: tehsilName.trim(),
      blockName: blockName.trim(),
      address: address.trim(),
      inchargeName: inchargeName.trim(),
      inchargePhone: normalizedPhone,
      status,
    };

    setSaving(true);
    try {
      const saved = editingOffice
        ? await updateOfficeRecord(editingOffice.id, payload)
        : await createOfficeRecord(payload);

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: saved.projectId !== ALL_PROJECTS_SCOPE_ID ? saved.projectId : undefined,
        action: editingOffice ? 'UPDATE_ORGANIZATION' : 'CREATE_ORGANIZATION',
        resourceType: 'organization',
        resourceId: saved.id,
        summary: `${editingOffice ? 'Updated' : 'Created'} ${saved.officeLevelType} "${saved.officeName}" (${saved.officeCode})`,
      });

      await refreshConfig();
      onNotice({
        type: 'success',
        text: editingOffice
          ? `Updated office "${saved.officeName}".`
          : `Created ${saved.officeLevelType} "${saved.officeName}" (${saved.officeCode}).`,
      });
      resetForm(true);
    } catch (err: unknown) {
      onNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Unable to save Office.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteOfficeRecord(deleteTarget.id);
      await refreshConfig();
      onNotice({ type: 'success', text: `Deleted office "${deleteTarget.officeName}".` });
      if (editingOffice?.id === deleteTarget.id) {
        resetForm(true);
      }
    } catch (err: unknown) {
      onNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to delete office.'),
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  const filteredOffices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offices.filter((o) => {
      if (selectedOrgId !== 'ALL' && o.organizationId !== selectedOrgId) return false;
      if (
        selectedProjectFilter !== 'ALL' &&
        o.projectId !== ALL_PROJECTS_SCOPE_ID &&
        o.projectId !== selectedProjectFilter
      ) {
        return false;
      }
      if (filterLevel !== 'ALL' && o.officeLevelType !== filterLevel) return false;
      if (!q) return true;
      return [
        o.officeCode,
        o.officeName,
        o.officeLevelType,
        o.organizationName,
        o.projectName,
        o.stateName,
        o.districtName,
        o.tehsilName,
        o.blockName,
        o.address,
        o.inchargeName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [offices, selectedOrgId, selectedProjectFilter, filterLevel, searchQuery]);

  return (
    <div className="space-y-4">
      {showForm && canManageOffices && (
        <div className="bg-white rounded-xl border border-indigo-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingOffice
                  ? `Edit Office — ${editingOffice.officeName}`
                  : 'Create Office in Organization Hierarchy'}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Register State, District, Tehsil, Block, or Project Offices for Purchase Orders, Work Orders, Cost Centres, Godowns, and Stock tracking without requiring a village.
              </p>
            </div>
            <button
              type="button"
              onClick={() => resetForm(true)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Organization *
                </label>
                <select
                  required
                  value={singleLockedOrgId || organizationId}
                  disabled={isOrganizationLocked}
                  onChange={(e) => {
                    const nextOrgId = e.target.value;
                    setOrganizationId(nextOrgId);
                    setProjectId(hasOrgWideProjectAccess ? ALL_PROJECTS_SCOPE_ID : '');
                    const org = organizations.find((o) => o.id === nextOrgId);
                    if (org?.stateName) setStateName(org.stateName);
                    if (org?.districtName) setDistrictName(org.districtName);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
                >
                  {!isOrganizationLocked && <option value="">-- Select Organization --</option>}
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Office Level Type *
                </label>
                <select
                  required
                  value={officeLevelType}
                  onChange={(e) => handleLevelChange(e.target.value as OfficeLevelType)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {OFFICE_LEVEL_TYPES.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Linked Project {officeLevelType === 'Project Office' ? '*' : '(or All Projects)'}
                </label>
                <select
                  required={officeLevelType === 'Project Office'}
                  value={projectId}
                  onChange={(e) => handleProjectChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {officeLevelType !== 'Project Office' && hasOrgWideProjectAccess && (
                    <option value={ALL_PROJECTS_SCOPE_ID}>All Projects (Organization-Wide)</option>
                  )}
                  {officeLevelType === 'Project Office' && (
                    <option value="">-- Select Project --</option>
                  )}
                  {orgProjectsForForm.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Office Code (Auto if blank)
                </label>
                <input
                  type="text"
                  value={officeCode}
                  onChange={(e) => setOfficeCode(e.target.value)}
                  placeholder="e.g. OFC-001"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Office Name *
                </label>
                <input
                  type="text"
                  required
                  value={officeName}
                  onChange={(e) => setOfficeName(e.target.value)}
                  placeholder={`e.g. ${
                    officeLevelType === 'State Level Office'
                      ? 'MP State Coordination Office, Bhopal'
                      : officeLevelType === 'District Level Office'
                        ? 'Mandla District Office'
                        : officeLevelType === 'Tehsil Level Office'
                          ? 'Niwas Tehsil Field Office'
                          : officeLevelType === 'Block Level Office'
                            ? 'Narayanganj Block Office'
                            : 'Mandla Watershed Project Office'
                  }`}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">State *</label>
                <select
                  required
                  value={stateName}
                  onChange={(e) => {
                    setStateName(e.target.value);
                    setDistrictName('');
                    setTehsilName('');
                    setBlockName('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select State --</option>
                  {stateOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                {orderedOrgOfficeLocations.length === 0 && (
                  <p className="text-[10px] text-indigo-700 mt-1">
                    Linked to Location Directory → Organizations & Office Locations tab.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  District {officeLevelType !== 'State Level Office' ? '*' : '(Optional)'}
                </label>
                <select
                  required={officeLevelType !== 'State Level Office'}
                  value={districtName}
                  onChange={(e) => {
                    setDistrictName(e.target.value);
                    setTehsilName('');
                    setBlockName('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select District --</option>
                  {districtOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tehsil {officeLevelType === 'Tehsil Level Office' ? '*' : '(Optional)'}
                </label>
                <select
                  required={officeLevelType === 'Tehsil Level Office'}
                  value={tehsilName}
                  onChange={(e) => {
                    setTehsilName(e.target.value);
                    setBlockName('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Tehsil --</option>
                  {tehsilOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Block {officeLevelType === 'Block Level Office' ? '*' : '(Optional)'}
                </label>
                <select
                  required={officeLevelType === 'Block Level Office'}
                  value={blockName}
                  onChange={(e) => setBlockName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Block --</option>
                  {blockOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                  <span>Office In-charge</span>
                </label>
                <input
                  type="text"
                  value={inchargeName}
                  onChange={(e) => setInchargeName(e.target.value)}
                  placeholder="Nodal Officer / Manager"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>In-charge Phone</span>
                </label>
                <input
                  type="tel"
                  value={inchargePhone}
                  onChange={(e) => setInchargePhone(e.target.value)}
                  placeholder="10-digit mobile"
                  maxLength={14}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Office Address *
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Building / Street / Ward / PIN Code"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value === 'Inactive' ? 'Inactive' : 'Active')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => resetForm(true)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {saving ? 'Saving...' : editingOffice ? 'Update Office' : 'Create Office'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* OFFICE DIRECTORY TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#98b3f2] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Building className="w-4 h-4 text-blue-800 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">
              Office Hierarchy Directory (State / District / Tehsil / Block / Project Offices)
            </h3>
            <span className="text-xs text-slate-700 font-mono tabular-nums">
              ({filteredOffices.length}
              {filteredOffices.length !== offices.length ? ` of ${offices.length}` : ''})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterLevel}
              onChange={(e) => setFilterLevel(e.target.value as 'ALL' | OfficeLevelType)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Office Levels</option>
              {OFFICE_LEVEL_TYPES.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>

            {canManageOffices && (
              <button
                type="button"
                onClick={() => {
                  resetForm(false);
                  setShowForm(true);
                }}
                className="px-3 py-1.5 bg-[#ACC9F8] hover:bg-[#95baf5] text-slate-900 border border-[#7fa8ee] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Office</span>
              </button>
            )}
          </div>
        </div>

        {filteredOffices.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Building className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              {offices.length === 0
                ? 'No offices registered yet'
                : 'No offices match your active filters'}
            </p>
            <p className="text-[11px] text-slate-400">
              Register State, District, Tehsil, Block, or Project Offices so Finance and Godown modules can operate at Office Level without needing a village.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold w-10">#</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Code</th>
                  <th className="py-2.5 px-3 font-semibold">Office Name &amp; Address</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Office Level</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Organization &amp; Project</th>
                  <th className="py-2.5 px-3 font-semibold">State / District / Tehsil / Block</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">In-charge</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
                  {canManageOffices && (
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOffices.map((o, idx) => (
                  <tr key={o.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 text-slate-400 font-mono tabular-nums align-top">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-blue-700 whitespace-nowrap align-top">
                      {o.officeCode || '—'}
                    </td>
                    <td className="py-3 px-3 align-top max-w-xs">
                      <div className="font-semibold text-slate-900">{o.officeName}</div>
                      {o.address && (
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-start gap-1">
                          <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                          <span>{o.address}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap align-top">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-semibold">
                        {o.officeLevelType}
                      </span>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <div className="font-medium text-slate-800">{o.organizationName || '—'}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.projectId === ALL_PROJECTS_SCOPE_ID
                          ? 'All Projects (Org-Wide)'
                          : o.projectName || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 align-top">
                      {[o.stateName, o.districtName, o.tehsilName, o.blockName]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      {o.inchargeName || o.inchargePhone ? (
                        <div>
                          <div className="font-medium text-slate-800">{o.inchargeName || '—'}</div>
                          {o.inchargePhone && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {o.inchargePhone}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap align-top">
                      <span
                        className={`text-xs font-semibold ${
                          o.status === 'Active' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    {canManageOffices && (
                      <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(o)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                            title="Edit office"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(o)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-0.5 transition"
                            title="Delete office (Arithmetic CAPTCHA Protected)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <CaptchaLockIndicator size="xs" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Office from Organization Hierarchy"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.officeCode ? `${deleteTarget.officeCode} — ` : ''}${deleteTarget.officeName}`
            : ''
        }
        itemSublabel={
          deleteTarget
            ? `${deleteTarget.officeLevelType} · ${deleteTarget.organizationName || ''}`
            : ''
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
