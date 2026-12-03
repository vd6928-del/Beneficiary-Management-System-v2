/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  MapPin,
  MapPinned,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import type { LocationDirectoryEntry } from '../types';
import {
  createLocationDirectoryEntry,
  deleteLocationDirectoryEntry,
  updateLocationDirectoryEntry,
} from '../db/locationDirectory';
import {
  DISTRICTS_BY_STATE,
  INDIA_STATES_AND_UTS,
  getReferenceDistrictsForState,
} from '../data/indiaLocations';
import { DropdownManagerButton, ManagedDropdown } from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import { formatFirestoreUserMessage } from '../services/firestoreForms';

interface LocationDirectoryProps {
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
}

interface LocationFormState {
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
}

const INITIAL_FORM_STATE: LocationFormState = {
  stateName: 'Madhya Pradesh',
  districtName: 'Mandla',
  tehsilName: '',
  blockName: '',
  clusterName: '',
  gramPanchayat: '',
  villageName: '',
};

function dedupeList(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function buildLocationSignature(loc: {
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
}): string {
  return [
    loc.stateName,
    loc.districtName,
    loc.tehsilName,
    loc.blockName,
    loc.clusterName,
    loc.gramPanchayat,
    loc.villageName,
  ]
    .map((v) => v.trim().toLowerCase())
    .join('|');
}

export default function LocationDirectory({
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
}: LocationDirectoryProps) {
  const { profile, permissions } = useAuth();
  const {
    locationDirectory,
    allStates,
    allDistricts,
  } = usePortalConfig();

  const [form, setForm] = useState<LocationFormState>(INITIAL_FORM_STATE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<LocationDirectoryEntry | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Table search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterState, setFilterState] = useState('');
  const [filterDistrict, setFilterDistrict] = useState('');
  const [filterBlock, setFilterBlock] = useState('');

  const isManagerOrAbove = Boolean(
    profile &&
      (profile.role === 'admin' ||
        profile.role === 'state_incharge' ||
        profile.role === 'project_manager')
  );

  // Cascading + pre-populated dropdown option lists
  const stateOptions = useMemo(
    () =>
      dedupeList([
        ...INDIA_STATES_AND_UTS,
        ...allStates,
        ...locationDirectory.map((e) => e.stateName),
      ]),
    [allStates, locationDirectory]
  );

  const districtOptions = useMemo(() => {
    const refForState = getReferenceDistrictsForState(form.stateName);
    const dirForState = locationDirectory
      .filter(
        (e) =>
          !form.stateName ||
          e.stateName.toLowerCase() === form.stateName.toLowerCase()
      )
      .map((e) => e.districtName);
    const hasMappedState = Boolean(form.stateName && DISTRICTS_BY_STATE[form.stateName]);
    return dedupeList([
      ...refForState,
      ...dirForState,
      ...(hasMappedState ? [] : allDistricts),
    ]);
  }, [form.stateName, locationDirectory, allDistricts]);

  const tehsilOptions = useMemo(() => {
    const dirForDist = locationDirectory
      .filter(
        (e) =>
          !form.districtName ||
          e.districtName.toLowerCase() === form.districtName.toLowerCase()
      )
      .map((e) => e.tehsilName);
    return dedupeList(dirForDist);
  }, [form.districtName, locationDirectory]);

  const blockOptions = useMemo(() => {
    const dirForDist = locationDirectory
      .filter(
        (e) =>
          !form.districtName ||
          e.districtName.toLowerCase() === form.districtName.toLowerCase()
      )
      .map((e) => e.blockName);
    return dedupeList(dirForDist);
  }, [form.districtName, locationDirectory]);

  const clusterOptions = useMemo(() => {
    const dirClusters = locationDirectory
      .filter(
        (e) =>
          !form.blockName ||
          e.blockName.toLowerCase() === form.blockName.toLowerCase()
      )
      .map((e) => e.clusterName);
    return dedupeList(dirClusters);
  }, [form.blockName, locationDirectory]);

  const gramPanchayatOptions = useMemo(() => {
    const dirForBlock = locationDirectory
      .filter(
        (e) =>
          !form.blockName ||
          e.blockName.toLowerCase() === form.blockName.toLowerCase()
      )
      .map((e) => e.gramPanchayat);
    return dedupeList(dirForBlock);
  }, [form.blockName, locationDirectory]);

  const villageOptions = useMemo(() => {
    const dirForBlock = locationDirectory
      .filter(
        (e) =>
          !form.blockName ||
          e.blockName.toLowerCase() === form.blockName.toLowerCase()
      )
      .map((e) => e.villageName);
    return dedupeList(dirForBlock);
  }, [form.blockName, locationDirectory]);

  // Smart cascading handlers
  const handleStateChange = (nextState: string) => {
    const validDistricts = nextState ? getReferenceDistrictsForState(nextState) : [];
    const savedDistricts = locationDirectory
      .filter((e) => e.stateName.toLowerCase() === nextState.toLowerCase())
      .map((e) => e.districtName);
    const combined = new Set(
      [...validDistricts, ...savedDistricts].map((d) => d.toLowerCase())
    );
    const keepDistrict =
      form.districtName && combined.has(form.districtName.toLowerCase());

    setForm((prev) => ({
      ...prev,
      stateName: nextState,
      districtName: keepDistrict ? prev.districtName : '',
      tehsilName: keepDistrict ? prev.tehsilName : '',
      blockName: keepDistrict ? prev.blockName : '',
      gramPanchayat: keepDistrict ? prev.gramPanchayat : '',
      villageName: keepDistrict ? prev.villageName : '',
    }));
  };

  const handleDistrictChange = (nextDistrict: string) => {
    const savedForDist = locationDirectory.filter(
      (e) => e.districtName.toLowerCase() === nextDistrict.toLowerCase()
    );
    const tehsilSet = new Set(
      savedForDist.map((e) => e.tehsilName.toLowerCase()).filter(Boolean)
    );
    const blockSet = new Set(
      savedForDist.map((e) => e.blockName.toLowerCase()).filter(Boolean)
    );

    const keepTehsil = form.tehsilName && tehsilSet.has(form.tehsilName.toLowerCase());
    const keepBlock = form.blockName && blockSet.has(form.blockName.toLowerCase());

    setForm((prev) => ({
      ...prev,
      districtName: nextDistrict,
      tehsilName: keepTehsil ? prev.tehsilName : '',
      blockName: keepBlock ? prev.blockName : '',
      gramPanchayat: keepBlock ? prev.gramPanchayat : '',
      villageName: keepBlock ? prev.villageName : '',
    }));
  };

  const handleBlockChange = (nextBlock: string) => {
    setForm((prev) => ({
      ...prev,
      blockName: nextBlock,
    }));
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(INITIAL_FORM_STATE);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || saving) return;

    const cleanState = form.stateName.trim();
    const cleanDistrict = form.districtName.trim();
    const cleanVillage = form.villageName.trim();

    if (!cleanState || !cleanDistrict || !cleanVillage) {
      setNotice({
        type: 'error',
        message: 'State, District, and Village are required fields.',
      });
      return;
    }

    const candidateSig = buildLocationSignature(form);
    const duplicate = locationDirectory.find(
      (entry) => entry.id !== editingId && buildLocationSignature(entry) === candidateSig
    );
    if (duplicate) {
      setNotice({
        type: 'error',
        message: `Location "${cleanVillage}" (${cleanDistrict}, ${cleanState}) with the same hierarchy already exists in the directory.`,
      });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      if (editingId) {
        await updateLocationDirectoryEntry(editingId, {
          stateName: cleanState,
          districtName: cleanDistrict,
          tehsilName: form.tehsilName.trim(),
          blockName: form.blockName.trim(),
          clusterName: form.clusterName.trim(),
          gramPanchayat: form.gramPanchayat.trim(),
          villageName: cleanVillage,
        });
        setNotice({
          type: 'success',
          message: `Updated location "${cleanVillage}" in Location Directory.`,
        });
        setEditingId(null);
        setForm((prev) => ({
          ...prev,
          gramPanchayat: '',
          villageName: '',
        }));
      } else {
        await createLocationDirectoryEntry({
          stateName: cleanState,
          districtName: cleanDistrict,
          tehsilName: form.tehsilName.trim(),
          blockName: form.blockName.trim(),
          clusterName: form.clusterName.trim(),
          gramPanchayat: form.gramPanchayat.trim(),
          villageName: cleanVillage,
          createdByUid: profile.uid,
          createdByEmail: profile.email,
        });
        setNotice({
          type: 'success',
          message: `Saved "${cleanVillage}" to Location Directory and synced across portal dropdowns.`,
        });
        setForm((prev) => ({
          ...prev,
          gramPanchayat: '',
          villageName: '',
        }));
      }
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: formatFirestoreUserMessage(
          err,
          'Could not save Location Directory entry right now.'
        ),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (entry: LocationDirectoryEntry) => {
    setEditingId(entry.id);
    setForm({
      stateName: entry.stateName,
      districtName: entry.districtName,
      tehsilName: entry.tehsilName,
      blockName: entry.blockName,
      clusterName: entry.clusterName,
      gramPanchayat: entry.gramPanchayat,
      villageName: entry.villageName,
    });
    setNotice(null);
    if (hideEntryForm && onShowEntryForm) {
      onShowEntryForm();
    }
  };

  const handleConfirmDelete = async (id: string) => {
    if (!isManagerOrAbove || deletingId) return;
    setDeletingId(id);
    setNotice(null);
    try {
      await deleteLocationDirectoryEntry(id);
      if (editingId === id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      setNotice({
        type: 'success',
        message: 'Location Directory record deleted.',
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: formatFirestoreUserMessage(
          err,
          'You do not have permission to delete this location record.'
        ),
      });
    } finally {
      setDeletingId(null);
    }
  };

  // Directory summary stats
  const summaryStats = useMemo(() => {
    const states = new Set<string>();
    const districts = new Set<string>();
    const tehsils = new Set<string>();
    const blocks = new Set<string>();
    const clusters = new Set<string>();
    const gps = new Set<string>();
    const villages = new Set<string>();
    for (const row of locationDirectory) {
      if (row.stateName) states.add(row.stateName.toLowerCase());
      if (row.districtName) districts.add(row.districtName.toLowerCase());
      if (row.tehsilName) tehsils.add(row.tehsilName.toLowerCase());
      if (row.blockName) blocks.add(row.blockName.toLowerCase());
      if (row.clusterName) clusters.add(row.clusterName.toLowerCase());
      if (row.gramPanchayat) gps.add(row.gramPanchayat.toLowerCase());
      if (row.villageName) villages.add(row.villageName.toLowerCase());
    }
    return {
      total: locationDirectory.length,
      states: states.size,
      districts: districts.size,
      tehsils: tehsils.size,
      blocks: blocks.size,
      clusters: clusters.size,
      gramPanchayats: gps.size,
      villages: villages.size,
    };
  }, [locationDirectory]);

  // Table filter options derived from saved rows
  const savedStates = useMemo(
    () => dedupeList(locationDirectory.map((e) => e.stateName)).sort(),
    [locationDirectory]
  );

  const savedDistricts = useMemo(
    () =>
      dedupeList(
        locationDirectory
          .filter((e) => !filterState || e.stateName === filterState)
          .map((e) => e.districtName)
      ).sort(),
    [locationDirectory, filterState]
  );

  const savedBlocks = useMemo(
    () =>
      dedupeList(
        locationDirectory
          .filter(
            (e) =>
              (!filterState || e.stateName === filterState) &&
              (!filterDistrict || e.districtName === filterDistrict)
          )
          .map((e) => e.blockName)
      ).sort(),
    [locationDirectory, filterState, filterDistrict]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locationDirectory.filter((entry) => {
      if (filterState && entry.stateName !== filterState) return false;
      if (filterDistrict && entry.districtName !== filterDistrict) return false;
      if (filterBlock && entry.blockName !== filterBlock) return false;
      if (!q) return true;
      return (
        entry.stateName.toLowerCase().includes(q) ||
        entry.districtName.toLowerCase().includes(q) ||
        entry.tehsilName.toLowerCase().includes(q) ||
        entry.blockName.toLowerCase().includes(q) ||
        entry.clusterName.toLowerCase().includes(q) ||
        entry.gramPanchayat.toLowerCase().includes(q) ||
        entry.villageName.toLowerCase().includes(q)
      );
    });
  }, [locationDirectory, searchQuery, filterState, filterDistrict, filterBlock]);

  const handleExportDirectory = () => {
    const rows = filteredEntries.map((entry, idx) => ({
      'S.No': idx + 1,
      State: entry.stateName,
      District: entry.districtName,
      Tehsil: entry.tehsilName,
      Block: entry.blockName,
      Cluster: entry.clusterName,
      'Gram Panchayat': entry.gramPanchayat,
      Village: entry.villageName,
      'Recorded By': entry.createdByEmail,
      'Created At': entry.createdAt,
    }));
    onExportCSV(rows, 'Location_Directory_Master');
  };

  const canEditEntry = (entry: LocationDirectoryEntry) =>
    Boolean(profile && (isManagerOrAbove || entry.createdByUid === profile.uid));

  return (
    <div className="space-y-6">
      {/* Inline Notice Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-500 hover:text-slate-800"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Entry Form Card */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                <MapPinned className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {editingId ? 'Edit Location Directory Entry' : 'Location Directory Master Form'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pre-populated with State &amp; District lists. Add Tehsil, Block, Cluster, Gram Panchayat &amp; Village options directly using + Add Option.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <DropdownManagerButton
                formTitle="Location Directory (All 7 Geographic Dropdowns)"
                fields={[
                  { fieldKey: 'state_name', label: 'State' },
                  { fieldKey: 'district_name', label: 'District' },
                  { fieldKey: 'tehsil_name', label: 'Tehsil' },
                  { fieldKey: 'block_name', label: 'Block' },
                  { fieldKey: 'cluster_name', label: 'Cluster' },
                  { fieldKey: 'gram_panchayat', label: 'Gram Panchayat' },
                  { fieldKey: 'village_name', label: 'Village' },
                ]}
              />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <ManagedDropdown
                fieldKey="state_name"
                label="State"
                value={form.stateName}
                onChange={handleStateChange}
                defaultOptions={stateOptions}
                required
                placeholder="-- Select State --"
              />

              <ManagedDropdown
                fieldKey="district_name"
                label="District"
                value={form.districtName}
                onChange={handleDistrictChange}
                defaultOptions={districtOptions}
                required
                placeholder="-- Select District --"
              />

              <ManagedDropdown
                fieldKey="tehsil_name"
                label="Tehsil"
                value={form.tehsilName}
                onChange={(v) => setForm((prev) => ({ ...prev, tehsilName: v }))}
                defaultOptions={tehsilOptions}
                placeholder="-- Select Tehsil --"
              />

              <ManagedDropdown
                fieldKey="block_name"
                label="Block"
                value={form.blockName}
                onChange={handleBlockChange}
                defaultOptions={blockOptions}
                placeholder="-- Select Block --"
              />

              <ManagedDropdown
                fieldKey="cluster_name"
                label="Cluster"
                value={form.clusterName}
                onChange={(v) => setForm((prev) => ({ ...prev, clusterName: v }))}
                defaultOptions={clusterOptions}
                placeholder="-- Select Cluster --"
              />

              <ManagedDropdown
                fieldKey="gram_panchayat"
                label="Gram Panchayat"
                value={form.gramPanchayat}
                onChange={(v) => setForm((prev) => ({ ...prev, gramPanchayat: v }))}
                defaultOptions={gramPanchayatOptions}
                placeholder="-- Select Gram Panchayat --"
              />

              <ManagedDropdown
                fieldKey="village_name"
                label="Village"
                value={form.villageName}
                onChange={(v) => setForm((prev) => ({ ...prev, villageName: v }))}
                defaultOptions={villageOptions}
                required
                placeholder="-- Select Village --"
                className="sm:col-span-2"
              />
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">
                Tip: Use <span className="font-semibold text-blue-700">+ Add Option</span> above any dropdown to add a new State, District, Tehsil, Block, Cluster, Gram Panchayat, or Village instantly.
              </p>
              <div className="flex items-center gap-2">
                {editingId ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Edit</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  {editingId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>
                    {saving
                      ? 'Saving...'
                      : editingId
                        ? 'Update Location'
                        : 'Save Location Entry'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Summary Metrics Strip (Unboxed hairline grid) */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
            {[
              { label: 'Saved Entries', value: summaryStats.total, accent: 'text-blue-700' },
              { label: 'States', value: summaryStats.states, accent: 'text-slate-900' },
              { label: 'Districts', value: summaryStats.districts, accent: 'text-slate-900' },
              { label: 'Tehsils', value: summaryStats.tehsils, accent: 'text-slate-900' },
              { label: 'Blocks', value: summaryStats.blocks, accent: 'text-slate-900' },
              { label: 'Clusters', value: summaryStats.clusters, accent: 'text-slate-900' },
              { label: 'Gram Panchayats', value: summaryStats.gramPanchayats, accent: 'text-slate-900' },
              { label: 'Villages', value: summaryStats.villages, accent: 'text-emerald-700' },
            ].map((metric) => (
              <div key={metric.label} className="px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  {metric.label}
                </p>
                <p className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${metric.accent}`}>
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          {/* Filter & Action Toolbar */}
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search village, GP, cluster, block..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <select
                value={filterState}
                onChange={(e) => {
                  setFilterState(e.target.value);
                  setFilterDistrict('');
                  setFilterBlock('');
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All States ({savedStates.length})</option>
                {savedStates.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={filterDistrict}
                onChange={(e) => {
                  setFilterDistrict(e.target.value);
                  setFilterBlock('');
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Districts ({savedDistricts.length})</option>
                {savedDistricts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={filterBlock}
                onChange={(e) => setFilterBlock(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Blocks ({savedBlocks.length})</option>
                {savedBlocks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              {(searchQuery || filterState || filterDistrict || filterBlock) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterState('');
                    setFilterDistrict('');
                    setFilterBlock('');
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
                >
                  Clear Filters
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hideEntryForm && onShowEntryForm && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Location</span>
                </button>
              )}

              {permissions?.canExportData && (
                <button
                  type="button"
                  onClick={handleExportDirectory}
                  disabled={filteredEntries.length === 0}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Saved Directory Table */}
          <div className="overflow-x-auto">
            {filteredEntries.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  {locationDirectory.length === 0
                    ? 'No locations saved in Location Directory yet'
                    : 'No locations match the current filter'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  {locationDirectory.length === 0
                    ? 'Select State and District above, use + Add Option to add Tehsil, Block, Cluster, Gram Panchayat, and Village values, and save your first entry.'
                    : 'Try clearing your search query or selecting a different State, District, or Block.'}
                </p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4 w-12">#</th>
                    <th className="py-2.5 px-4">State</th>
                    <th className="py-2.5 px-4">District</th>
                    <th className="py-2.5 px-4">Tehsil</th>
                    <th className="py-2.5 px-4">Block</th>
                    <th className="py-2.5 px-4">Cluster</th>
                    <th className="py-2.5 px-4">Gram Panchayat</th>
                    <th className="py-2.5 px-4">Village</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEntries.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        editingId === entry.id ? 'bg-blue-50/50' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-800">
                        {entry.stateName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {entry.districtName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {entry.tehsilName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {entry.blockName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {entry.clusterName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {entry.gramPanchayat || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {entry.villageName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === entry.id ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => void handleConfirmDelete(entry.id)}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-semibold"
                            >
                              {deletingId === entry.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded text-[11px] font-semibold"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(entry)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="View location details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEditEntry(entry) && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(entry)}
                                className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                                title="Edit location"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isManagerOrAbove && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(entry.id)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Delete location"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <RecordDetailModal
        isOpen={Boolean(viewingRecord)}
        title="Location Directory Record"
        subtitle={
          viewingRecord
            ? `${viewingRecord.villageName} · ${viewingRecord.districtName}, ${viewingRecord.stateName}`
            : undefined
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        canEdit={Boolean(viewingRecord && canEditEntry(viewingRecord))}
        onEdit={
          viewingRecord
            ? () => {
                const target = viewingRecord;
                setViewingRecord(null);
                handleStartEdit(target);
              }
            : undefined
        }
      />
    </div>
  );
}
