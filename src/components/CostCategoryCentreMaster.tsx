/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Edit2,
  FolderTree,
  GitBranch,
  Layers,
  Plus,
  Power,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  OFFICE_LEVEL_TYPES,
  type CostAllocationScope,
  type CostAllocationStatus,
  type CostCategoryRecord,
  type CostCentreRecord,
  type CostCentreType,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  ALL_PROJECTS_SCOPE_ID,
  ALL_PROJECTS_SCOPE_LABEL,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';

interface CostCategoryCentreMasterProps {
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  onAddCategory: (record: CostCategoryRecord) => void | Promise<void>;
  onUpdateCategory: (record: CostCategoryRecord) => void | Promise<void>;
  onDeleteCategory: (id: string) => void | Promise<void>;
  onAddCentre: (record: CostCentreRecord) => void | Promise<void>;
  onUpdateCentre: (record: CostCentreRecord) => void | Promise<void>;
  onDeleteCentre: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

type MasterSubTab = 'categories' | 'centres' | 'hierarchy';

const ALLOCATION_SCOPES: CostAllocationScope[] = [
  'All Modules',
  'Finance Only',
  'Projects & Activities',
  'Beneficiary & Inputs',
];

const COST_CENTRE_TYPES: CostCentreType[] = [
  'Project',
  'Activity / Program',
  'Beneficiary / Group',
  'Department / Unit',
  'Village / Cluster',
  'General',
];

function nextCategoryCode(existingCount: number): string {
  return `CCAT-${String(existingCount + 1).padStart(3, '0')}`;
}

function nextCentreCode(existingCount: number): string {
  return `CC-${String(existingCount + 1).padStart(3, '0')}`;
}

function formatLocationScopeLabel(rec: {
  locationScopeType?: string;
  officeLevelType?: string;
  officeName?: string;
  villageName?: string;
  village?: string;
  districtName?: string;
  stateName?: string;
}): string {
  if (rec.locationScopeType === 'Office Level') {
    const level = rec.officeLevelType || 'Office Level';
    const name = rec.officeName || '';
    return name ? `${level}: ${name}` : level;
  }
  const v = rec.village || rec.villageName || '';
  if (v) return `Village: ${v}`;
  const loc = [rec.districtName, rec.stateName].filter(Boolean).join(', ');
  return loc ? `Project Village (${loc})` : 'Project Village';
}

export default function CostCategoryCentreMaster({
  costCategories,
  costCentres,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onAddCentre,
  onUpdateCentre,
  onDeleteCentre,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: CostCategoryCentreMasterProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject, scopedProjects, projects } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [activeTab, setActiveTab] = useState<MasterSubTab>('categories');
  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );

  // Category Form State
  const [editingCategory, setEditingCategory] = useState<CostCategoryRecord | null>(null);
  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catScope, setCatScope] = useState<CostAllocationScope>('All Modules');
  const [catAllowRevenue, setCatAllowRevenue] = useState(true);
  const [catAllowNonRevenue, setCatAllowNonRevenue] = useState(false);
  const [catDescription, setCatDescription] = useState('');
  const [catStatus, setCatStatus] = useState<CostAllocationStatus>('Active');
  const [catRemarks, setCatRemarks] = useState('');

  // Centre Form State
  const [editingCentre, setEditingCentre] = useState<CostCentreRecord | null>(null);
  const [centreCategoryId, setCentreCategoryId] = useState('');
  const [centreCode, setCentreCode] = useState('');
  const [centreName, setCentreName] = useState('');
  const [centreType, setCentreType] = useState<CostCentreType>('Project');
  const [centreLinkedProjectId, setCentreLinkedProjectId] = useState('');
  const [centreDescription, setCentreDescription] = useState('');
  const [centreStatus, setCentreStatus] = useState<CostAllocationStatus>('Active');
  const [centreRemarks, setCentreRemarks] = useState('');

  // Feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  // Register Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | CostAllocationStatus>('ALL');
  const [filterCentreType, setFilterCentreType] = useState<'ALL' | CostCentreType>('ALL');
  const [filterLocationScope, setFilterLocationScope] = useState<string>('ALL');

  // Delete Prompt
  const [deleteTarget, setDeleteTarget] = useState<
    | {
        kind: 'category';
        record: CostCategoryRecord;
        linkedCount: number;
      }
    | {
        kind: 'centre';
        record: CostCentreRecord;
      }
    | null
  >(null);

  useEffect(() => {
    if (!editingCategory && !editingCentre) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingCategory, editingCentre, resolveGeoSelection]);

  const availableProjects = useMemo(
    () => (scopedProjects.length > 0 ? scopedProjects : projects),
    [scopedProjects, projects]
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, CostCategoryRecord>();
    costCategories.forEach((c) => map.set(c.id, c));
    return map;
  }, [costCategories]);

  const sortedCategories = useMemo(
    () =>
      [...costCategories].sort(
        (a, b) => (a.code || '').localeCompare(b.code || '') || a.name.localeCompare(b.name)
      ),
    [costCategories]
  );

  const sortedCentres = useMemo(
    () =>
      [...costCentres].sort(
        (a, b) =>
          (a.costCategoryName || '').localeCompare(b.costCategoryName || '') ||
          (a.code || '').localeCompare(b.code || '') ||
          a.name.localeCompare(b.name)
      ),
    [costCentres]
  );

  const activeCategoryCount = useMemo(
    () => costCategories.filter((c) => c.status !== 'Inactive').length,
    [costCategories]
  );

  const activeCentreCount = useMemo(
    () => costCentres.filter((c) => c.status !== 'Inactive').length,
    [costCentres]
  );

  // Categories selectable for Cost Centre parent (respects org isolation + active rule)
  const selectableParentCategories = useMemo(() => {
    const targetOrgId = String(geo.organizationId || '').trim();
    return sortedCategories.filter((cat) => {
      const isCurrentlySelected = Boolean(centreCategoryId && cat.id === centreCategoryId);
      const catOrg = String(cat.organizationId || '').trim();
      if (!isCurrentlySelected && targetOrgId && catOrg && catOrg !== targetOrgId) {
        return false;
      }
      if (!isCurrentlySelected && cat.status === 'Inactive') {
        return false;
      }
      return true;
    });
  }, [sortedCategories, geo.organizationId, centreCategoryId]);

  const buildGeoMeta = (selection: ProjectGeoSelection) => {
    const isOffice = selection.locationScopeType === 'Office Level';
    return {
      organizationId: selection.organizationId || undefined,
      organizationName: selection.organizationName || undefined,
      projectId:
        selection.projectId ||
        (activeProject?.id ? activeProject.id : ALL_PROJECTS_SCOPE_ID),
      projectName:
        selection.projectName ||
        (activeProject?.name ? activeProject.name : ALL_PROJECTS_SCOPE_LABEL),
      locationScopeType: (isOffice ? 'Office Level' : 'Project Village') as
        | 'Office Level'
        | 'Project Village',
      officeLevelType: isOffice ? selection.officeLevelType || '' : '',
      officeId: isOffice ? selection.officeId || '' : '',
      officeName: isOffice ? selection.officeName || '' : '',
      officeAddress: isOffice ? selection.officeAddress || '' : '',
      stateName: selection.stateName || undefined,
      districtName: selection.districtName || undefined,
      tehsilName: selection.tehsilName || undefined,
      blockName: selection.blockName || undefined,
      clusterName: isOffice ? '' : selection.clusterName || undefined,
      villageName: isOffice ? '' : selection.villageName || undefined,
      village: isOffice ? '' : selection.villageName || '',
    };
  };

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setCatCode('');
    setCatName('');
    setCatScope('All Modules');
    setCatAllowRevenue(true);
    setCatAllowNonRevenue(false);
    setCatDescription('');
    setCatStatus('Active');
    setCatRemarks('');
    setFormError(null);
  };

  const resetCentreForm = () => {
    setEditingCentre(null);
    setCentreCategoryId('');
    setCentreCode('');
    setCentreName('');
    setCentreType('Project');
    setCentreLinkedProjectId('');
    setCentreDescription('');
    setCentreStatus('Active');
    setCentreRemarks('');
    setFormError(null);
  };

  const handleEditCategory = (cat: CostCategoryRecord) => {
    setActiveTab('categories');
    setEditingCategory(cat);
    setCatCode(cat.code || '');
    setCatName(cat.name || '');
    setCatScope(cat.allocationScope || 'All Modules');
    setCatAllowRevenue(cat.allowRevenueItems !== false);
    setCatAllowNonRevenue(Boolean(cat.allowNonRevenueItems));
    setCatDescription(cat.description || '');
    setCatStatus(cat.status === 'Inactive' ? 'Inactive' : 'Active');
    setCatRemarks(cat.remarks || '');
    setGeo(
      resolveGeoSelection({
        organizationId: cat.organizationId || '',
        organizationName: cat.organizationName || '',
        projectId: cat.projectId || '',
        projectName: cat.projectName || '',
        locationScopeType:
          cat.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: cat.officeLevelType || '',
        officeId: cat.officeId || '',
        officeName: cat.officeName || '',
        officeAddress: cat.officeAddress || '',
        stateName: cat.stateName || '',
        districtName: cat.districtName || '',
        tehsilName: cat.tehsilName || '',
        blockName: cat.blockName || '',
      })
    );
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleEditCentre = (centre: CostCentreRecord) => {
    setActiveTab('centres');
    setEditingCentre(centre);
    setCentreCategoryId(centre.costCategoryId || '');
    setCentreCode(centre.code || '');
    setCentreName(centre.name || '');
    setCentreType(centre.centreType || 'Project');
    setCentreLinkedProjectId(centre.linkedProjectId || '');
    setCentreDescription(centre.description || '');
    setCentreStatus(centre.status === 'Inactive' ? 'Inactive' : 'Active');
    setCentreRemarks(centre.remarks || '');
    setGeo(
      resolveGeoSelection({
        organizationId: centre.organizationId || '',
        organizationName: centre.organizationName || '',
        projectId: centre.projectId || '',
        projectName: centre.projectName || '',
        locationScopeType:
          centre.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: centre.officeLevelType || '',
        officeId: centre.officeId || '',
        officeName: centre.officeName || '',
        officeAddress: centre.officeAddress || '',
        stateName: centre.stateName || '',
        districtName: centre.districtName || '',
        tehsilName: centre.tehsilName || '',
        blockName: centre.blockName || '',
      })
    );
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleSubmitCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    if (geo.locationScopeType === 'Office Level' && (!geo.officeLevelType || !geo.officeId)) {
      setFormError('Please select both Office Level Type and Office Name for Office Level scope.');
      return;
    }

    const cleanName = catName.trim();
    if (!cleanName) {
      setFormError('Cost Category Name is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: CostCategoryRecord = {
        ...(editingCategory || {}),
        id: editingCategory?.id || generateId(),
        createdAt: editingCategory?.createdAt || new Date().toISOString(),
        ...buildGeoMeta(geo),
        code: (catCode.trim() || editingCategory?.code || nextCategoryCode(costCategories.length)).toUpperCase(),
        name: cleanName,
        allocationScope: catScope,
        allowRevenueItems: catAllowRevenue,
        allowNonRevenueItems: catAllowNonRevenue,
        description: catDescription.trim(),
        status: catStatus,
        remarks: catRemarks.trim(),
      };

      if (editingCategory) {
        await onUpdateCategory(payload);
        setSuccessNote(`Updated Cost Category "${payload.name}".`);
      } else {
        await onAddCategory(payload);
        setSuccessNote(`Created Cost Category "${payload.name}".`);
      }
      resetCategoryForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Cost Category.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    if (geo.locationScopeType === 'Office Level' && (!geo.officeLevelType || !geo.officeId)) {
      setFormError('Please select both Office Level Type and Office Name for Office Level scope.');
      return;
    }
    if (!centreCategoryId) {
      setFormError('Please select a parent Cost Category first.');
      return;
    }
    const parent = categoryById.get(centreCategoryId);
    if (!parent) {
      setFormError('Selected Cost Category could not be found.');
      return;
    }
    const cleanName = centreName.trim();
    if (!cleanName) {
      setFormError('Cost Centre Name is required.');
      return;
    }

    const linkedProj = centreLinkedProjectId
      ? availableProjects.find((p) => p.id === centreLinkedProjectId)
      : null;

    setSubmitting(true);
    try {
      const payload: CostCentreRecord = {
        ...(editingCentre || {}),
        id: editingCentre?.id || generateId(),
        createdAt: editingCentre?.createdAt || new Date().toISOString(),
        ...buildGeoMeta(geo),
        costCategoryId: parent.id,
        costCategoryName: parent.name,
        code: (centreCode.trim() || editingCentre?.code || nextCentreCode(costCentres.length)).toUpperCase(),
        name: cleanName,
        centreType,
        linkedProjectId: linkedProj?.id || '',
        linkedProjectName: linkedProj?.name || '',
        description: centreDescription.trim(),
        status: centreStatus,
        remarks: centreRemarks.trim(),
      };

      if (editingCentre) {
        await onUpdateCentre(payload);
        setSuccessNote(`Updated Cost Centre "${payload.name}".`);
      } else {
        await onAddCentre(payload);
        setSuccessNote(`Created Cost Centre "${payload.name}" under "${parent.name}".`);
      }
      resetCentreForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Cost Centre.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCategoryStatus = async (cat: CostCategoryRecord) => {
    const nextStatus: CostAllocationStatus = cat.status === 'Inactive' ? 'Active' : 'Inactive';
    try {
      await onUpdateCategory({ ...cat, status: nextStatus });
      setSuccessNote(`Cost Category "${cat.name}" marked as ${nextStatus}.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update Cost Category status.');
    }
  };

  const handleToggleCentreStatus = async (centre: CostCentreRecord) => {
    const nextStatus: CostAllocationStatus = centre.status === 'Inactive' ? 'Active' : 'Inactive';
    try {
      await onUpdateCentre({ ...centre, status: nextStatus });
      setSuccessNote(`Cost Centre "${centre.name}" marked as ${nextStatus}.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update Cost Centre status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'category') {
      await onDeleteCategory(deleteTarget.record.id);
      if (editingCategory?.id === deleteTarget.record.id) {
        resetCategoryForm();
      }
    } else {
      await onDeleteCentre(deleteTarget.record.id);
      if (editingCentre?.id === deleteTarget.record.id) {
        resetCentreForm();
      }
    }
    setDeleteTarget(null);
  };

  const matchesLocationScopeFilter = (rec: {
    locationScopeType?: string;
    officeLevelType?: string;
  }) => {
    if (filterLocationScope === 'ALL') return true;
    const isOffice = rec.locationScopeType === 'Office Level';
    if (filterLocationScope === 'Project Village') return !isOffice;
    if (filterLocationScope === 'Office Level') return isOffice;
    return isOffice && rec.officeLevelType === filterLocationScope;
  };

  // Filtered Register Data
  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedCategories.filter((cat) => {
      if (filterStatus !== 'ALL' && cat.status !== filterStatus) return false;
      if (!matchesLocationScopeFilter(cat)) return false;
      if (!q) return true;
      return [
        cat.code,
        cat.name,
        cat.allocationScope,
        cat.description,
        cat.organizationName,
        cat.officeLevelType,
        cat.officeName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [sortedCategories, filterStatus, filterLocationScope, searchQuery]);

  const filteredCentres = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedCentres.filter((centre) => {
      if (filterStatus !== 'ALL' && centre.status !== filterStatus) return false;
      if (filterCategoryId !== 'ALL' && centre.costCategoryId !== filterCategoryId) return false;
      if (filterCentreType !== 'ALL' && centre.centreType !== filterCentreType) return false;
      if (!matchesLocationScopeFilter(centre)) return false;
      if (!q) return true;
      const parentName =
        categoryById.get(centre.costCategoryId)?.name || centre.costCategoryName || '';
      return [
        centre.code,
        centre.name,
        parentName,
        centre.centreType,
        centre.linkedProjectName,
        centre.description,
        centre.organizationName,
        centre.officeLevelType,
        centre.officeName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    sortedCentres,
    filterStatus,
    filterCategoryId,
    filterCentreType,
    filterLocationScope,
    searchQuery,
    categoryById,
  ]);

  const hierarchyRows = useMemo(() => {
    const rows: Array<{
      key: string;
      category: CostCategoryRecord;
      centre: CostCentreRecord | null;
    }> = [];

    for (const cat of sortedCategories) {
      const children = sortedCentres.filter((c) => c.costCategoryId === cat.id);
      if (children.length === 0) {
        rows.push({ key: `cat_${cat.id}`, category: cat, centre: null });
      } else {
        for (const centre of children) {
          rows.push({ key: `cen_${centre.id}`, category: cat, centre });
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (filterCategoryId !== 'ALL' && row.category.id !== filterCategoryId) return false;
      const effectiveStatus = row.centre ? row.centre.status : row.category.status;
      if (filterStatus !== 'ALL' && effectiveStatus !== filterStatus) return false;
      if (!matchesLocationScopeFilter(row.centre || row.category)) return false;
      if (!q) return true;
      return [
        row.category.code,
        row.category.name,
        row.category.allocationScope,
        row.centre?.code,
        row.centre?.name,
        row.centre?.centreType,
        row.centre?.linkedProjectName,
        row.centre?.officeName || row.category.officeName,
        row.centre?.officeLevelType || row.category.officeLevelType,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [sortedCategories, sortedCentres, filterCategoryId, filterStatus, filterLocationScope, searchQuery]);

  const handleExportCurrentCSV = () => {
    if (activeTab === 'categories') {
      onExportCSV(
        filteredCategories.map((c, idx) => ({
          'S.No': idx + 1,
          Code: c.code,
          'Cost Category Name': c.name,
          'Allocation Scope': c.allocationScope,
          'Location Scope': formatLocationScopeLabel(c),
          'Office Level Type': c.officeLevelType || '',
          'Office Name': c.officeName || '',
          'Revenue Items': c.allowRevenueItems ? 'Yes' : 'No',
          'Non-Revenue Items': c.allowNonRevenueItems ? 'Yes' : 'No',
          'Linked Centres': costCentres.filter((cc) => cc.costCategoryId === c.id).length,
          Status: c.status,
          Organization: c.organizationName || '',
          Project: c.projectName || '',
          Description: c.description,
          Remarks: c.remarks,
        })),
        'Cost_Categories_Master.csv'
      );
      return;
    }
    if (activeTab === 'centres') {
      onExportCSV(
        filteredCentres.map((cc, idx) => ({
          'S.No': idx + 1,
          Code: cc.code,
          'Cost Category': categoryById.get(cc.costCategoryId)?.name || cc.costCategoryName,
          'Cost Centre Name': cc.name,
          'Centre Type': cc.centreType,
          'Location Scope': formatLocationScopeLabel(cc),
          'Office Level Type': cc.officeLevelType || '',
          'Office Name': cc.officeName || '',
          'Linked Project': cc.linkedProjectName || cc.projectName || '',
          Status: cc.status,
          Organization: cc.organizationName || '',
          Description: cc.description,
          Remarks: cc.remarks,
        })),
        'Cost_Centres_Master.csv'
      );
      return;
    }
    onExportCSV(
      hierarchyRows.map((r, idx) => {
        const scopeSource = r.centre || r.category;
        return {
          'S.No': idx + 1,
          'Category Code': r.category.code,
          'Cost Category': r.category.name,
          'Category Status': r.category.status,
          'Allocation Scope': r.category.allocationScope,
          'Location Scope': formatLocationScopeLabel(scopeSource),
          'Office Level Type': scopeSource.officeLevelType || '',
          'Office Name': scopeSource.officeName || '',
          'Centre Code': r.centre?.code || '',
          'Cost Centre': r.centre?.name || '—',
          'Centre Type': r.centre?.centreType || '',
          'Centre Status': r.centre?.status || '',
          'Linked Project': r.centre?.linkedProjectName || '',
          Organization: r.category.organizationName || '',
        };
      }),
      'Cost_Category_Centre_Hierarchy.csv'
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeTab === 'categories'
              ? 'border-indigo-500 ring-2 ring-indigo-100'
              : 'border-slate-200 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>1. Cost Categories</span>
            <Layers className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {costCategories.length}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700 font-medium">
            {activeCategoryCount} active · {costCategories.length - activeCategoryCount} inactive
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('centres')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeTab === 'centres'
              ? 'border-teal-500 ring-2 ring-teal-100'
              : 'border-slate-200 hover:border-teal-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>2. Cost Centres</span>
            <GitBranch className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular-nums">
            {costCentres.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-medium">
            {activeCentreCount} active · linked to parent categories
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('hierarchy')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeTab === 'hierarchy'
              ? 'border-blue-500 ring-2 ring-blue-100'
              : 'border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>3. Cost Hierarchy Tree</span>
            <FolderTree className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-blue-700 tabular-nums">
            {hierarchyRows.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Category → Cost Centre mapping
          </div>
        </button>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Dependent Dropdown Ready</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-sm font-bold text-slate-800">
            Category → Centre
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Active masters automatically appear in Finance, CRA &amp; Activity forms
          </div>
        </div>
      </div>

      {/* SUB-TAB SWITCHER */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => {
            setActiveTab('categories');
            setFormError(null);
            setSuccessNote(null);
          }}
          className={`flex-1 min-w-[170px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeTab === 'categories'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>1. Cost Category Master</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeTab === 'categories'
                ? 'bg-indigo-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {costCategories.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('centres');
            setFormError(null);
            setSuccessNote(null);
          }}
          className={`flex-1 min-w-[170px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeTab === 'centres'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>2. Cost Centre Master</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeTab === 'centres'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {costCentres.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('hierarchy');
            setFormError(null);
            setSuccessNote(null);
          }}
          className={`flex-1 min-w-[170px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeTab === 'hierarchy'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>3. Cost Allocation Hierarchy</span>
        </button>
      </div>

      {/* CREATION / EDIT FORM FOR COST CATEGORY & COST CENTRE */}
      {!hideEntryForm && activeTab !== 'hierarchy' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeTab === 'categories' ? (
                <Layers className="w-5 h-5 text-indigo-900" />
              ) : (
                <GitBranch className="w-5 h-5 text-teal-900" />
              )}
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeTab === 'categories'
                    ? editingCategory
                      ? `Edit Cost Category — ${editingCategory.name}`
                      : 'Create New Cost Category (Tally-Style Primary Classification)'
                    : editingCentre
                      ? `Edit Cost Centre — ${editingCentre.name}`
                      : 'Create New Cost Centre (Linked to Parent Cost Category)'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  {activeTab === 'categories'
                    ? 'Group related Cost Centres under high-level categories such as Project, Activity Stream, Department, or Village Cluster.'
                    : 'Every Cost Centre belongs to one Cost Category and filters dynamically when users select that Cost Category in Finance or Activity forms.'}
                </p>
              </div>
            </div>

            {(editingCategory || editingCentre) && (
              <button
                type="button"
                onClick={activeTab === 'categories' ? resetCategoryForm : resetCentreForm}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <form
            onSubmit={activeTab === 'categories' ? handleSubmitCategory : handleSubmitCentre}
            className="p-5 space-y-4"
          >
            {/* Workspace / Organization / Office Scope */}
            <ProjectGeoLinkSelector
              value={geo}
              onChange={setGeo}
              compact={true}
              allowScopeAllOptions={true}
              enableOfficeScope={true}
              allowAllProjectsInOfficeMode={true}
              showTehsil={false}
              showBlock={false}
              showCluster={false}
              showGramPanchayat={false}
              showVillage={false}
              requiredFields={{
                stateName: false,
                districtName: false,
                blockName: false,
                villageName: false,
              }}
            />

            {activeTab === 'centres' && selectableParentCategories.length === 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Please create at least one <strong>Active Cost Category</strong> in this
                    organization before creating a Cost Centre.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('categories')}
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold inline-flex items-center gap-1"
                >
                  <span>Go to Cost Category Master</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}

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

            {activeTab === 'categories' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Category Code
                    </label>
                    <input
                      type="text"
                      value={catCode}
                      onChange={(e) => setCatCode(e.target.value)}
                      placeholder={nextCategoryCode(costCategories.length)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Category Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="e.g. Watershed Intervention, Crop Input Support, Admin & Staff"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Status
                    </label>
                    <select
                      value={catStatus}
                      onChange={(e) =>
                        setCatStatus(e.target.value === 'Inactive' ? 'Inactive' : 'Active')
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Applicable Module Scope
                    </label>
                    <select
                      value={catScope}
                      onChange={(e) => setCatScope(e.target.value as CostAllocationScope)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {ALLOCATION_SCOPES.map((sc) => (
                        <option key={sc} value={sc}>
                          {sc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={catAllowRevenue}
                        onChange={(e) => setCatAllowRevenue(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                      <span>Allocate Revenue Items</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={catAllowNonRevenue}
                        onChange={(e) => setCatAllowNonRevenue(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                      <span>Non-Revenue Items</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Description / Remarks
                    </label>
                    <input
                      type="text"
                      value={catDescription}
                      onChange={(e) => setCatDescription(e.target.value)}
                      placeholder="Short note on usage..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Parent Cost Category *
                    </label>
                    <select
                      required
                      value={centreCategoryId}
                      onChange={(e) => setCentreCategoryId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option value="">-- Select Parent Cost Category --</option>
                      {selectableParentCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.code ? `${cat.code} — ${cat.name}` : cat.name}
                          {cat.status === 'Inactive' ? ' (Inactive)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Centre Code
                    </label>
                    <input
                      type="text"
                      value={centreCode}
                      onChange={(e) => setCentreCode(e.target.value)}
                      placeholder={nextCentreCode(costCentres.length)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Status
                    </label>
                    <select
                      value={centreStatus}
                      onChange={(e) =>
                        setCentreStatus(e.target.value === 'Inactive' ? 'Inactive' : 'Active')
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Centre Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={centreName}
                      onChange={(e) => setCentreName(e.target.value)}
                      placeholder="e.g. Kharif Seed Demo Unit, Sukhram Check Dam, Farmer Field School"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Centre Type
                    </label>
                    <select
                      value={centreType}
                      onChange={(e) => setCentreType(e.target.value as CostCentreType)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      {COST_CENTRE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Linked Project (Optional)
                    </label>
                    <select
                      value={centreLinkedProjectId}
                      onChange={(e) => setCentreLinkedProjectId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option value="">-- Any / Organization-wide --</option>
                      {availableProjects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Description
                    </label>
                    <input
                      type="text"
                      value={centreDescription}
                      onChange={(e) => setCentreDescription(e.target.value)}
                      placeholder="Purpose or tracking scope..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Remarks
                    </label>
                    <input
                      type="text"
                      value={centreRemarks}
                      onChange={(e) => setCentreRemarks(e.target.value)}
                      placeholder="Optional internal remarks..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={activeTab === 'categories' ? resetCategoryForm : resetCentreForm}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : activeTab === 'categories'
                      ? editingCategory
                        ? 'Update Cost Category'
                        : 'Save Cost Category'
                      : editingCentre
                        ? 'Update Cost Centre'
                        : 'Save Cost Centre'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REGISTER & HIERARCHY TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-800">
                {activeTab === 'categories'
                  ? `Cost Categories Register (${filteredCategories.length})`
                  : activeTab === 'centres'
                    ? `Cost Centres Register (${filteredCentres.length})`
                    : `Cost Category → Cost Centre Hierarchy (${hierarchyRows.length})`}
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
                    placeholder="Search code or name..."
                    className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 w-48"
                  />
                </div>
              </div>

              {(activeTab === 'centres' || activeTab === 'hierarchy') && (
                <select
                  value={filterCategoryId}
                  onChange={(e) => setFilterCategoryId(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Cost Categories</option>
                  {sortedCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}

              {activeTab === 'centres' && (
                <select
                  value={filterCentreType}
                  onChange={(e) =>
                    setFilterCentreType(e.target.value as 'ALL' | CostCentreType)
                  }
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Types</option>
                  {COST_CENTRE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={filterLocationScope}
                onChange={(e) => setFilterLocationScope(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(e.target.value as 'ALL' | CostAllocationStatus)
                }
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active Only</option>
                <option value="Inactive">Inactive Only</option>
              </select>

              <button
                type="button"
                onClick={handleExportCurrentCSV}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {activeTab === 'categories' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold w-10 text-center">#</th>
                    <th className="py-2.5 px-3 font-bold">Code</th>
                    <th className="py-2.5 px-3 font-bold">Cost Category Name</th>
                    <th className="py-2.5 px-3 font-bold">Scope</th>
                    <th className="py-2.5 px-3 font-bold">Revenue / Non-Rev</th>
                    <th className="py-2.5 px-3 font-bold text-center">Centres</th>
                    <th className="py-2.5 px-3 font-bold">Organization &amp; Location Scope</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCategories.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        No Cost Categories found. Create one above to begin Tally-style cost tracking.
                      </td>
                    </tr>
                  ) : (
                    filteredCategories.map((cat, idx) => {
                      const linkedCount = costCentres.filter(
                        (cc) => cc.costCategoryId === cat.id
                      ).length;
                      return (
                        <tr key={cat.id} className="hover:bg-indigo-50/30">
                          <td className="py-2.5 px-3 text-center text-slate-500 font-mono">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">
                            {cat.code || '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{cat.name}</div>
                            {cat.description && (
                              <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                {cat.description}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {cat.allocationScope || 'All Modules'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {[
                              cat.allowRevenueItems !== false ? 'Revenue' : null,
                              cat.allowNonRevenueItems ? 'Non-Revenue' : null,
                            ]
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setFilterCategoryId(cat.id);
                                setActiveTab('centres');
                              }}
                              className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-bold hover:bg-teal-100"
                              title="View linked Cost Centres"
                            >
                              {linkedCount}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <div>{cat.organizationName || 'All / Workspace'}</div>
                            <div className="text-[11px] font-medium text-indigo-700">
                              {formatLocationScopeLabel(cat)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${
                                cat.status === 'Inactive'
                                  ? 'bg-slate-100 text-slate-600 border-slate-300'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {cat.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleCategoryStatus(cat)}
                                className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                                title={`Mark ${cat.status === 'Inactive' ? 'Active' : 'Inactive'}`}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditCategory(cat)}
                                className="p-1.5 rounded hover:bg-blue-50 text-blue-600"
                                title="Edit Cost Category"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: 'category',
                                      record: cat,
                                      linkedCount,
                                    })
                                  }
                                  className="p-1.5 rounded hover:bg-rose-50 text-rose-600 inline-flex items-center gap-0.5"
                                  title="Delete Cost Category (Arithmetic CAPTCHA Protected)"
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
            )}

            {activeTab === 'centres' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold w-10 text-center">#</th>
                    <th className="py-2.5 px-3 font-bold">Code</th>
                    <th className="py-2.5 px-3 font-bold">Parent Cost Category</th>
                    <th className="py-2.5 px-3 font-bold">Cost Centre Name</th>
                    <th className="py-2.5 px-3 font-bold">Type</th>
                    <th className="py-2.5 px-3 font-bold">Linked Project</th>
                    <th className="py-2.5 px-3 font-bold">Organization &amp; Location Scope</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCentres.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        No Cost Centres match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredCentres.map((centre, idx) => {
                      const parent = categoryById.get(centre.costCategoryId);
                      return (
                        <tr key={centre.id} className="hover:bg-teal-50/30">
                          <td className="py-2.5 px-3 text-center text-slate-500 font-mono">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-teal-700">
                            {centre.code || '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                              {parent?.name || centre.costCategoryName || '—'}
                              {parent?.status === 'Inactive' ? ' (Inactive)' : ''}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{centre.name}</div>
                            {centre.description && (
                              <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                {centre.description}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{centre.centreType}</td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {centre.linkedProjectName || centre.projectName || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            <div>{centre.organizationName || 'All / Workspace'}</div>
                            <div className="text-[11px] font-medium text-indigo-700">
                              {formatLocationScopeLabel(centre)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${
                                centre.status === 'Inactive'
                                  ? 'bg-slate-100 text-slate-600 border-slate-300'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {centre.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleCentreStatus(centre)}
                                className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                                title={`Mark ${centre.status === 'Inactive' ? 'Active' : 'Inactive'}`}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditCentre(centre)}
                                className="p-1.5 rounded hover:bg-blue-50 text-blue-600"
                                title="Edit Cost Centre"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: 'centre',
                                      record: centre,
                                    })
                                  }
                                  className="p-1.5 rounded hover:bg-rose-50 text-rose-600 inline-flex items-center gap-0.5"
                                  title="Delete Cost Centre (Arithmetic CAPTCHA Protected)"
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
            )}

            {activeTab === 'hierarchy' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold w-10 text-center">#</th>
                    <th className="py-2.5 px-3 font-bold">Cost Category</th>
                    <th className="py-2.5 px-3 font-bold">Scope</th>
                    <th className="py-2.5 px-3 font-bold">Cost Centre</th>
                    <th className="py-2.5 px-3 font-bold">Centre Type</th>
                    <th className="py-2.5 px-3 font-bold">Linked Project &amp; Scope</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hierarchyRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No Cost Categories or Centres configured yet.
                      </td>
                    </tr>
                  ) : (
                    hierarchyRows.map((r, idx) => (
                      <tr key={r.key} className="hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 text-center text-slate-500 font-mono">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-indigo-900">
                          {r.category.code ? `${r.category.code} — ` : ''}
                          {r.category.name}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {r.category.allocationScope}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-teal-800">
                          {r.centre ? (
                            <span>
                              {r.centre.code ? `${r.centre.code} — ` : ''}
                              {r.centre.name}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-normal">
                              — (No Cost Centre linked yet)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {r.centre?.centreType || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          <div>{r.centre?.linkedProjectName || r.category.projectName || '—'}</div>
                          <div className="text-[11px] font-medium text-indigo-700">
                            {formatLocationScopeLabel(r.centre || r.category)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${
                              (r.centre?.status || r.category.status) === 'Inactive'
                                ? 'bg-slate-100 text-slate-600 border-slate-300'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {r.centre?.status || r.category.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'category'
            ? 'Delete Cost Category'
            : 'Delete Cost Centre'
        }
        itemLabel={deleteTarget ? deleteTarget.record.name : ''}
        itemSublabel={
          deleteTarget?.kind === 'category'
            ? `Code: ${deleteTarget.record.code || '—'} · Scope: ${deleteTarget.record.allocationScope}`
            : deleteTarget
              ? `Category: ${deleteTarget.record.costCategoryName} · Code: ${deleteTarget.record.code || '—'}`
              : undefined
        }
        warningMessage={
          deleteTarget?.kind === 'category' && deleteTarget.linkedCount > 0
            ? `Warning: ${deleteTarget.linkedCount} Cost Centre(s) are currently linked to this Cost Category. You must delete or reassign them before deleting this category.`
            : undefined
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
