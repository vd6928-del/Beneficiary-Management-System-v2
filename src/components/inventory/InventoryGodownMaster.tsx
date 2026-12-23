/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Edit2,
  MapPin,
  Package,
  Phone,
  Power,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Warehouse,
  X,
} from 'lucide-react';
import {
  OFFICE_LEVEL_TYPES,
  type InventoryAllocationRecord,
  type InventoryGodownRecord,
  type InventoryGodownStatus,
  type InventoryGodownType,
  type InventoryItemRecord,
  type InventoryStockEntryRecord,
  type InventoryTransferRecord,
} from '../../types';
import { generateId } from '../../utils';
import { useAuth } from '../../contexts/AuthContext';
import { usePortalConfig } from '../../contexts/PortalConfigContext';
import {
  ALL_PROJECTS_SCOPE_ID,
  ALL_PROJECTS_SCOPE_LABEL,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from '../FormFieldControls';
import ArithmeticCaptchaDeleteModal from '../ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from '../CaptchaLockIndicator';
import {
  computeInventoryBalances,
  exportInventoryToExcel,
  formatCurrencyINR,
  formatQty,
} from '../../lib/inventoryLedger';

interface InventoryGodownMasterProps {
  godowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  transfers: InventoryTransferRecord[];
  allocations: InventoryAllocationRecord[];
  onAdd: (record: InventoryGodownRecord) => void | Promise<void>;
  onUpdate: (record: InventoryGodownRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const GODOWN_TYPES: InventoryGodownType[] = [
  'Project Office Main Store',
  'Block Store',
  'Cluster Sub-Store',
  'Village Storage Point',
];

function nextGodownCode(count: number): string {
  return `GDW-${String(count + 1).padStart(3, '0')}`;
}

export default function InventoryGodownMaster({
  godowns,
  items,
  stockEntries,
  transfers,
  allocations,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: InventoryGodownMasterProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editingRecord, setEditingRecord] = useState<InventoryGodownRecord | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [godownType, setGodownType] = useState<InventoryGodownType>('Project Office Main Store');
  const [locationAddress, setLocationAddress] = useState('');
  const [storeInchargeName, setStoreInchargeName] = useState('');
  const [storeInchargePhone, setStoreInchargePhone] = useState('');
  const [capacityNote, setCapacityNote] = useState('');
  const [status, setStatus] = useState<InventoryGodownStatus>('Active');
  const [remarks, setRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterLocationScope, setFilterLocationScope] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<'ALL' | InventoryGodownType>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | InventoryGodownStatus>('ALL');

  const [deleteTarget, setDeleteTarget] = useState<{
    record: InventoryGodownRecord;
    linkedStockUnits: number;
  } | null>(null);

  useEffect(() => {
    if (!editingRecord) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingRecord, resolveGeoSelection]);

  const { godownTotals } = useMemo(
    () =>
      computeInventoryBalances({
        godowns,
        items,
        stockEntries,
        transfers,
        allocations,
      }),
    [godowns, items, stockEntries, transfers, allocations]
  );

  const sortedGodowns = useMemo(
    () =>
      [...godowns].sort(
        (a, b) =>
          (a.godownType || '').localeCompare(b.godownType || '') ||
          (a.code || '').localeCompare(b.code || '') ||
          a.name.localeCompare(b.name)
      ),
    [godowns]
  );

  const filteredGodowns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedGodowns.filter((g) => {
      const scopeType = g.locationScopeType || 'Project Village';
      if (filterLocationScope === 'Project Village' && scopeType === 'Office Level') return false;
      if (filterLocationScope === 'Office Level' && scopeType !== 'Office Level') return false;
      if (
        filterLocationScope !== 'ALL' &&
        filterLocationScope !== 'Project Village' &&
        filterLocationScope !== 'Office Level' &&
        (scopeType !== 'Office Level' || g.officeLevelType !== filterLocationScope)
      ) {
        return false;
      }
      if (filterType !== 'ALL' && g.godownType !== filterType) return false;
      if (filterStatus !== 'ALL' && g.status !== filterStatus) return false;
      if (!q) return true;
      return [
        g.code,
        g.name,
        g.godownType,
        g.locationScopeType,
        g.officeLevelType,
        g.officeName,
        g.officeAddress,
        g.projectName,
        g.stateName,
        g.districtName,
        g.tehsilName,
        g.village,
        g.clusterName,
        g.blockName,
        g.storeInchargeName,
        g.storeInchargePhone,
        g.locationAddress,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [sortedGodowns, filterLocationScope, filterType, filterStatus, searchQuery]);

  const activeGodownCount = useMemo(
    () => godowns.filter((g) => g.status !== 'Inactive').length,
    [godowns]
  );

  const totalPortfolioValuation = useMemo(() => {
    let sum = 0;
    godownTotals.forEach((stat) => {
      sum += stat.totalValue;
    });
    return sum;
  }, [godownTotals]);

  const resetForm = () => {
    setEditingRecord(null);
    setCode('');
    setName('');
    setGodownType('Project Office Main Store');
    setLocationAddress('');
    setStoreInchargeName('');
    setStoreInchargePhone('');
    setCapacityNote('');
    setStatus('Active');
    setRemarks('');
    setFormError(null);
  };

  const handleGeoChange = (nextGeo: ProjectGeoSelection) => {
    setGeo(nextGeo);
    if (nextGeo.locationScopeType === 'Office Level') {
      const officeChanged =
        nextGeo.officeId !== geo.officeId ||
        nextGeo.officeLevelType !== geo.officeLevelType ||
        nextGeo.locationScopeType !== geo.locationScopeType;
      if (officeChanged) {
        if (!editingRecord) {
          if (
            nextGeo.officeLevelType === 'Block Level Office' ||
            nextGeo.officeLevelType === 'Tehsil Level Office'
          ) {
            setGodownType('Block Store');
          } else {
            setGodownType('Project Office Main Store');
          }
        }
        if (nextGeo.officeAddress && !locationAddress.trim()) {
          setLocationAddress(nextGeo.officeAddress);
        }
      }
    }
  };

  const handleEdit = (g: InventoryGodownRecord) => {
    setEditingRecord(g);
    setCode(g.code || '');
    setName(g.name || '');
    setGodownType(g.godownType || 'Project Office Main Store');
    setLocationAddress(g.locationAddress || '');
    setStoreInchargeName(g.storeInchargeName || '');
    setStoreInchargePhone(g.storeInchargePhone || '');
    setCapacityNote(g.capacityNote || '');
    setStatus(g.status === 'Inactive' ? 'Inactive' : 'Active');
    setRemarks(g.remarks || '');
    setGeo(
      resolveGeoSelection({
        organizationId: g.organizationId || '',
        organizationName: g.organizationName || '',
        projectId: g.projectId || '',
        projectName: g.projectName || '',
        locationScopeType: g.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: g.officeLevelType || '',
        officeId: g.officeId || '',
        officeName: g.officeName || '',
        officeAddress: g.officeAddress || '',
        stateName: g.stateName || '',
        districtName: g.districtName || '',
        tehsilName: g.tehsilName || '',
        blockName: g.blockName || '',
        clusterName: g.clusterName || '',
        gramPanchayat: g.gramPanchayat || '',
        villageName: g.villageName || g.village || '',
      })
    );
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    if (!geo.organizationId) {
      setFormError('Organization is required.');
      return;
    }

    const isOfficeMode = geo.locationScopeType === 'Office Level';
    if (isOfficeMode && (!geo.officeLevelType || !geo.officeId)) {
      setFormError('Please select both Office Level Type and Office Name for Office Level godown.');
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Godown / Store Name is required.');
      return;
    }

    const cleanPhone = storeInchargePhone.trim().replace(/[\s-]/g, '');
    const normalizedPhone =
      cleanPhone.startsWith('+91') && cleanPhone.length === 13
        ? cleanPhone.slice(3)
        : cleanPhone.startsWith('91') && cleanPhone.length === 12
          ? cleanPhone.slice(2)
          : cleanPhone;
    if (normalizedPhone && !/^\d{10}$/.test(normalizedPhone)) {
      setFormError('Store In-charge Phone must be a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: InventoryGodownRecord = {
        ...(editingRecord || {}),
        id: editingRecord?.id || generateId(),
        createdAt: editingRecord?.createdAt || new Date().toISOString(),
        organizationId: geo.organizationId || undefined,
        organizationName: geo.organizationName || undefined,
        projectId:
          geo.projectId ||
          (activeProject?.id ? activeProject.id : ALL_PROJECTS_SCOPE_ID),
        projectName:
          geo.projectName ||
          (activeProject?.name ? activeProject.name : ALL_PROJECTS_SCOPE_LABEL),
        locationScopeType: isOfficeMode ? 'Office Level' : 'Project Village',
        officeLevelType: isOfficeMode ? geo.officeLevelType || '' : '',
        officeId: isOfficeMode ? geo.officeId || '' : '',
        officeName: isOfficeMode ? geo.officeName || '' : '',
        officeAddress: isOfficeMode ? geo.officeAddress || '' : '',
        stateName: geo.stateName || undefined,
        districtName: geo.districtName || undefined,
        tehsilName: geo.tehsilName || undefined,
        blockName: geo.blockName || undefined,
        clusterName: isOfficeMode ? undefined : geo.clusterName || undefined,
        gramPanchayat: isOfficeMode ? undefined : geo.gramPanchayat || undefined,
        villageName: isOfficeMode ? undefined : geo.villageName || undefined,
        village: isOfficeMode ? '' : geo.villageName || '',
        code: (code.trim() || editingRecord?.code || nextGodownCode(godowns.length)).toUpperCase(),
        name: cleanName,
        godownType,
        locationAddress: locationAddress.trim() || (isOfficeMode ? geo.officeAddress || '' : ''),
        storeInchargeName: storeInchargeName.trim(),
        storeInchargePhone: normalizedPhone,
        capacityNote: capacityNote.trim(),
        status,
        remarks: remarks.trim(),
      };

      if (editingRecord) {
        await onUpdate(payload);
        setSuccessNote(`Updated Godown / Store "${payload.name}".`);
      } else {
        await onAdd(payload);
        setSuccessNote(`Created Godown / Store "${payload.name}" (${payload.code}).`);
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Godown / Store.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (g: InventoryGodownRecord) => {
    const nextStatus: InventoryGodownStatus = g.status === 'Inactive' ? 'Active' : 'Inactive';
    try {
      await onUpdate({ ...g, status: nextStatus });
      setSuccessNote(`Godown "${g.name}" marked as ${nextStatus}.`);
      setFormError(null);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update Godown status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDelete(deleteTarget.record.id);
    if (editingRecord?.id === deleteTarget.record.id) {
      resetForm();
    }
    setDeleteTarget(null);
  };

  const buildExportRows = () =>
    filteredGodowns.map((g, idx) => {
      const stat = godownTotals.get(g.id);
      const isOffice = g.locationScopeType === 'Office Level';
      return {
        'S.No': idx + 1,
        'Godown Code': g.code || '—',
        'Godown / Store Name': g.name,
        'Store Type': g.godownType,
        'Location Scope': isOffice ? 'Office Level' : 'Project Village',
        'Office Level': isOffice ? g.officeLevelType || '—' : '—',
        'Office Name': isOffice ? g.officeName || '—' : '—',
        Project: g.projectName || '—',
        State: g.stateName || '—',
        District: g.districtName || '—',
        Tehsil: g.tehsilName || '—',
        Block: g.blockName || '—',
        Cluster: isOffice ? '—' : g.clusterName || '—',
        'Village / Location': isOffice
          ? `${g.officeLevelType || 'Office'}: ${g.officeName || '—'}`
          : g.village || g.villageName || '—',
        'Location Address': g.locationAddress || g.officeAddress || '—',
        'Store In-charge': g.storeInchargeName || '—',
        'In-charge Phone': g.storeInchargePhone || '—',
        'Capacity Note': g.capacityNote || '—',
        'Active Stock SKUs': stat?.skuCount || 0,
        'Available Units': stat?.totalUnits || 0,
        'Stock Value (INR)': stat ? stat.totalValue.toFixed(2) : '0.00',
        Status: g.status,
        Organization: g.organizationName || '—',
        Remarks: g.remarks || '',
      };
    });

  return (
    <div className="space-y-5">
      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Godowns &amp; Stores</span>
            <Warehouse className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {godowns.length}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700 font-medium">
            {activeGodownCount} active · {godowns.length - activeGodownCount} inactive
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Main &amp; Block Stores</span>
            <Building2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums font-mono">
            {
              godowns.filter(
                (g) =>
                  g.godownType === 'Project Office Main Store' ||
                  g.godownType === 'Block Store'
              ).length
            }
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Project office &amp; block hubs
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Cluster &amp; Village Stores</span>
            <MapPin className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular-nums font-mono">
            {
              godowns.filter(
                (g) =>
                  g.godownType === 'Cluster Sub-Store' ||
                  g.godownType === 'Village Storage Point'
              ).length
            }
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Field-level distribution points
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Current Store Stock Value</span>
            <Package className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums font-mono">
            {formatCurrencyINR(totalPortfolioValuation)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Across {godownTotals.size} stocked godowns
          </div>
        </div>
      </div>

      {/* ENTRY FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Warehouse className="w-5 h-5 text-blue-950" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingRecord
                    ? `Edit Godown / Storage Location — ${editingRecord.name}`
                    : 'Create Godown / Storage Location (Tally-Style Store Master)'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  Define Project Office Main Stores, Block Stores, Cluster Sub-Stores, or Village Storage Points under your organization hierarchy.
                </p>
              </div>
            </div>

            {editingRecord && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <ProjectGeoLinkSelector
              value={geo}
              onChange={handleGeoChange}
              compact={true}
              allowScopeAllOptions={true}
              enableOfficeScope={true}
              allowAllProjectsInOfficeMode={true}
              requiredFields={{
                stateName: false,
                districtName: false,
                blockName: false,
                villageName: false,
              }}
            />

            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {successNote && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successNote}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Godown Code
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={nextGodownCode(godowns.length)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Godown / Store Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mandla Project Central Store, Sukhram Village Grain & Input Point"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Location Type *
                </label>
                <select
                  value={godownType}
                  onChange={(e) => setGodownType(e.target.value as InventoryGodownType)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {GODOWN_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                  <span>Store In-charge Name</span>
                </label>
                <input
                  type="text"
                  value={storeInchargeName}
                  onChange={(e) => setStoreInchargeName(e.target.value)}
                  placeholder="e.g. Suresh Tiwari"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>In-charge Phone (10-digit)</span>
                </label>
                <input
                  type="tel"
                  value={storeInchargePhone}
                  onChange={(e) => setStoreInchargePhone(e.target.value)}
                  placeholder="9876543210"
                  maxLength={14}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Capacity / Size Note
                </label>
                <input
                  type="text"
                  value={capacityNote}
                  onChange={(e) => setCapacityNote(e.target.value)}
                  placeholder="e.g. 50 MT / 2 Rooms / Asset Locker"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value === 'Inactive' ? 'Inactive' : 'Active')
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Physical Address / Landmark
                </label>
                <input
                  type="text"
                  value={locationAddress}
                  onChange={(e) => setLocationAddress(e.target.value)}
                  placeholder="Building, Panchayat Bhawan, or Street Address..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional operational instructions or security details..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={resetForm}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : editingRecord
                      ? 'Update Godown / Store'
                      : 'Save Godown / Store'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REGISTER TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-800">
                Godown &amp; Store Register ({filteredGodowns.length})
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search code, store, village, in-charge..."
                    className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-56"
                  />
                </div>
              </div>

              <select
                value={filterLocationScope}
                onChange={(e) => setFilterLocationScope(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Location Scopes</option>
                <option value="Project Village">Project Village</option>
                <option value="Office Level">All Office Levels</option>
                {OFFICE_LEVEL_TYPES.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'ALL' | InventoryGodownType)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Store Types</option>
                {GODOWN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'ALL' | InventoryGodownStatus)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Status</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>

              <button
                type="button"
                onClick={() => onExportCSV(buildExportRows(), 'Inventory_Godowns_Master.csv')}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportInventoryToExcel(
                    [{ name: 'Godown Master', rows: buildExportRows() }],
                    'Inventory_Godowns_Master.xlsx'
                  )
                }
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Excel</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Godown / Store Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Location Scope, Project &amp; Geography</th>
                  <th className="px-4 py-3">Store In-charge</th>
                  <th className="px-4 py-3 text-right">Stock SKUs &amp; Value</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredGodowns.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No Godowns / Stores found. Create a Project Office Main Store, Block Store, Cluster Sub-Store, or Village Storage Point above.
                    </td>
                  </tr>
                ) : (
                  filteredGodowns.map((g) => {
                    const stat = godownTotals.get(g.id);
                    const isOffice = g.locationScopeType === 'Office Level';
                    return (
                      <tr key={g.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 font-mono font-semibold text-blue-700 whitespace-nowrap">
                          {g.code || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{g.name}</div>
                          {g.locationAddress && (
                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {g.locationAddress}
                            </div>
                          )}
                          {g.capacityNote && (
                            <div className="text-[10px] text-slate-400">
                              Cap: {g.capacityNote}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-medium">
                            {g.godownType}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                isOffice
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : 'bg-teal-50 text-teal-800 border-teal-200'
                              }`}
                            >
                              {isOffice
                                ? `${g.officeLevelType || 'Office Level'}: ${g.officeName || '—'}`
                                : 'Project Village'}
                            </span>
                          </div>
                          <div className="font-medium text-slate-800 mt-0.5">
                            {g.projectName || '—'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {isOffice
                              ? [g.stateName, g.districtName, g.tehsilName, g.blockName]
                                  .filter(Boolean)
                                  .join(' · ') || 'Office Hierarchy'
                              : [g.village || g.villageName, g.clusterName, g.blockName]
                                  .filter(Boolean)
                                  .join(' · ') || 'Office / Project Level'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">
                            {g.storeInchargeName || '—'}
                          </div>
                          {g.storeInchargePhone && (
                            <div className="font-mono text-[11px] text-slate-500">
                              {g.storeInchargePhone}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                          {stat ? (
                            <div>
                              <div className="font-bold text-slate-900">
                                {formatCurrencyINR(stat.totalValue)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {stat.skuCount} SKUs · {formatQty(stat.totalUnits)} units
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Empty (₹0.00)</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                              g.status === 'Inactive'
                                ? 'bg-slate-100 text-slate-600 border-slate-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {g.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!hideEntryForm && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(g)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                                  title={
                                    g.status === 'Inactive'
                                      ? 'Activate Godown'
                                      : 'Deactivate Godown'
                                  }
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEdit(g)}
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                                  title="Edit Godown"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    record: g,
                                    linkedStockUnits: stat?.totalUnits || 0,
                                  })
                                }
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                                title="Delete Godown (Arithmetic CAPTCHA Protected)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Godown / Storage Location"
        itemLabel={deleteTarget ? `${deleteTarget.record.code} — ${deleteTarget.record.name}` : ''}
        itemSublabel={
          deleteTarget
            ? `${deleteTarget.record.godownType} · ${deleteTarget.record.projectName || ''}`
            : ''
        }
        warningMessage={
          deleteTarget && deleteTarget.linkedStockUnits > 0
            ? `This godown currently holds ${formatQty(deleteTarget.linkedStockUnits)} units in stock. Transfer or allocate existing stock before deleting.`
            : undefined
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
