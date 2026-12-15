/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus2,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  ClipboardCheck,
  Table2,
  Download,
  RefreshCw,
  AlertCircle,
  Power,
  Calendar,
  Send,
  Upload,
  FileSpreadsheet,
  Lock,
  Archive,
  ArchiveRestore,
  FolderKanban,
  Compass,
  MapPin,
  Camera,
  Image as ImageIcon,
  Paperclip,
  FileText,
  Eye,
  Phone,
  Mail,
  Clock,
  Hash,
  IndianRupee,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
import { canEditForm } from '../lib/roles';
import { downloadCSV } from '../utils';
import {
  createOrgMatchContext,
  recordMatchesOrganization,
} from '../utils/analytics';
import {
  loadSpreadsheetFile,
  parseSheetToFormDraft,
  type LoadedWorkbookContext,
  type ParsedSpreadsheetRow,
} from '../utils/excelFormParser';
import {
  type CustomFieldType,
  type CustomForm,
  type CustomFormField,
  type CustomFormSubmission,
  type ProjectLocation,
  type ProjectRecord,
  type ProjectTeamMember,
} from '../types';
import {
  archiveCustomFormRecord,
  bulkCreateCustomFormSubmissionRecords,
  createCustomFormRecord,
  createCustomFormSubmissionRecord,
  deleteCustomFormRecord,
  deleteCustomFormSubmissionRecord,
  listCustomFormsWithCounts,
  listCustomFormSubmissions,
  restoreCustomFormRecord,
  subscribeCustomForms,
  subscribeCustomFormSubmissions,
  updateCustomFormRecord,
} from '../db/customForms';
import { listProjectsBundle } from '../db/projects';
import { recordAuditLog, resolveTenantAdminUid } from '../db/users';
import { formatApiUserMessage } from '../lib/firebase';
import {
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  useGeoSelectionResolver,
  type ProjectGeoSelection,
} from './FormFieldControls';
import {
  downloadTempFormAttachment,
  formatAttachmentDisplayName,
  formatFileSize,
  parseTempFormAttachment,
  readAndOptimizePhotoFile,
  readDocumentAttachmentFile,
  serializeTempFormAttachment,
  type TempFormAttachmentPayload,
} from '../utils/tempFormAttachments';

const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Short Text',
  number: 'Number',
  mobile: 'Mobile No.',
  email: 'Email Address',
  date: 'Date',
  datetime: 'Date & Time',
  select: 'Dropdown Options',
  multiselect: 'Multi-Select Option',
  amount: 'Amount (₹)',
  area_hectare: 'Area (Hectare)',
  area_acre: 'Area (Acre)',
  unique_id: 'Unique ID',
  textarea: 'Long Text / Notes',
  checkbox: 'Yes / No Checkbox',
  latlong: 'Lat / Long (GPS Coordinates)',
  photo: 'Photo Attachment (Camera / Image)',
  document: 'Document Attachment (PDF / Doc / Sheet)',
};

const EMAIL_VALUE_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseMultiSelectValues(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function generateAutoUniqueId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `UID-${code}`;
}

function formatDateTimeDisplay(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '—';
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatInrAmount(val: string | number): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function parseLatLongValue(raw: string): { lat: string; lng: string } | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const parts = cleaned.split(',').map((p) => p.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const latNum = Number(parts[0]);
  const lngNum = Number(parts[1]);
  if (
    !Number.isFinite(latNum) ||
    !Number.isFinite(lngNum) ||
    latNum < -90 ||
    latNum > 90 ||
    lngNum < -180 ||
    lngNum > 180
  ) {
    return null;
  }
  return { lat: parts[0], lng: parts[1] };
}

export interface TempFormBuilderProps {
  initialFormId?: string | null;
  initialMode?: 'list' | 'archived' | 'design' | 'fill' | 'responses' | 'import';
  navigationKey?: number;
  selectedHeaderProjectId?: string | null;
  onFormsChanged?: () => void;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
}

export default function TempFormBuilder({
  initialFormId = null,
  initialMode = 'list',
  navigationKey = 0,
  selectedHeaderProjectId = null,
  onFormsChanged,
  hideEntryForm = false,
  onShowEntryForm,
}: TempFormBuilderProps) {
  const { profile, permissions, isAppOwner } = useAuth();
  const {
    organizations,
    userAssignedOrganizationIds,
    activeOrganizationId,
    activeOrganization,
    userAssignedProjectIds,
  } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const singleLockedOrgId =
    userAssignedOrganizationIds && userAssignedOrganizationIds.length === 1
      ? userAssignedOrganizationIds[0]
      : null;
  const tenantAdminUid = profile ? resolveTenantAdminUid(profile) : '';
  const restrictSubsToOwnUid =
    (profile?.role === 'field_worker' || profile?.role === 'team_member') &&
    (!userAssignedOrganizationIds || userAssignedOrganizationIds.length === 0) &&
    (!userAssignedProjectIds || userAssignedProjectIds.length === 0);
  const canDesign = Boolean(permissions?.canDesignTempForms);
  const canCreateEntry =
    Boolean(permissions?.canCreateRecords) && canEditForm(profile, 'tempForms');
  const canExport = Boolean(permissions?.canExportData);

  const [forms, setForms] = useState<CustomForm[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectLocations, setProjectLocations] = useState<ProjectLocation[]>([]);
  const [projectTeamMembers, setProjectTeamMembers] = useState<ProjectTeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();
  const [notice, setInlineNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const setNotice = useCallback(
    (next: { type: 'success' | 'error'; text: string } | null) => {
      if (next && next.type === 'success') {
        setInlineNotice(null);
        showToast('success', next.text);
        return;
      }
      setInlineNotice(next);
    },
    [showToast]
  );

  // Active mode: list | design | fill | responses
  const [mode, setMode] = useState<'list' | 'design' | 'fill' | 'responses'>('list');
  const [listTab, setListTab] = useState<'active' | 'archived'>('active');
  const [projectFilterId, setProjectFilterId] = useState<string>(selectedHeaderProjectId || 'ALL');
  const [activeForm, setActiveForm] = useState<CustomForm | null>(null);

  // Designer State (Admin & Project Manager)
  const [editingFormId, setEditingFormId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formProjectId, setFormProjectId] = useState<string>('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [fields, setFields] = useState<CustomFormField[]>([]);
  const [savingForm, setSavingForm] = useState(false);

  // New Field Draft inside Designer
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<CustomFieldType>('text');
  const [newRequired, setNewRequired] = useState(true);
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [newOptionsText, setNewOptionsText] = useState('');

  // Fill Form State
  const [fillGeo, setFillGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [fillValues, setFillValues] = useState<Record<string, string | number | boolean>>({});
  const [submittingEntry, setSubmittingEntry] = useState(false);
  const [capturingGpsFieldId, setCapturingGpsFieldId] = useState<string | null>(null);
  const [gpsFieldNotice, setGpsFieldNotice] = useState<Record<string, string>>({});
  const [processingFileFieldId, setProcessingFileFieldId] = useState<string | null>(null);
  const [fileFieldError, setFileFieldError] = useState<Record<string, string>>({});
  const [previewAttachment, setPreviewAttachment] = useState<{
    label: string;
    attachment: TempFormAttachmentPayload;
  } | null>(null);

  // Submissions View State
  const [submissions, setSubmissions] = useState<CustomFormSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  // Archive & Delete Confirmation Modals
  const [archiveFormTarget, setArchiveFormTarget] = useState<CustomForm | null>(null);
  const [archivingFormId, setArchivingFormId] = useState<string | null>(null);
  const [deleteFormTarget, setDeleteFormTarget] = useState<CustomForm | null>(null);

  // App-Owner-Only Excel / CSV Auto-Form Designer State
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [workbookCtx, setWorkbookCtx] = useState<LoadedWorkbookContext | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [maxHeaderRowIndex, setMaxHeaderRowIndex] = useState(0);
  const [parsedExcelRows, setParsedExcelRows] = useState<ParsedSpreadsheetRow[]>([]);
  const [totalExcelRawRows, setTotalExcelRawRows] = useState(0);
  const [detectedVillageCol, setDetectedVillageCol] = useState<string | null>(null);
  const [importExcelRowsOnPublish, setImportExcelRowsOnPublish] = useState(false);
  const [parsingExcel, setParsingExcel] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);

  const canViewArchived = Boolean(
    profile &&
      (profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge')
  );

  // Sync top-header project filter into local list filter
  useEffect(() => {
    setProjectFilterId(selectedHeaderProjectId || 'ALL');
  }, [selectedHeaderProjectId]);

  const loadWorkspace = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const includeInactive =
        profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge';
      const onlyOwnUid = restrictSubsToOwnUid ? profile.uid : undefined;

      const [fData, pData] = await Promise.all([
        listCustomFormsWithCounts(
          includeInactive,
          onlyOwnUid,
          userAssignedOrganizationIds,
          userAssignedProjectIds,
          tenantAdminUid
        ),
        listProjectsBundle(
          includeInactive,
          userAssignedOrganizationIds,
          userAssignedProjectIds,
          tenantAdminUid
        ),
      ]);
      setForms(Array.isArray(fData) ? fData : []);
      setProjects(Array.isArray(pData.projects) ? pData.projects : []);
      setProjectLocations(Array.isArray(pData.locations) ? pData.locations : []);
      setProjectTeamMembers(Array.isArray(pData.teamMembers) ? pData.teamMembers : []);
    } catch (err: unknown) {
      console.error('Failed to load temporary forms:', err);
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Unable to load temporary forms.'),
      });
    } finally {
      setLoading(false);
    }
  }, [profile, userAssignedOrganizationIds, userAssignedProjectIds, restrictSubsToOwnUid, tenantAdminUid]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Real-time Firestore onSnapshot sync for temporary form definitions
  useEffect(() => {
    if (!profile || !tenantAdminUid) return;
    const includeInactive =
      profile.role === 'admin' ||
      profile.role === 'project_manager' ||
      profile.role === 'state_incharge';
    const unsub = subscribeCustomForms(
      includeInactive,
      (liveForms) => {
        setForms((prev) => {
          const countById = new Map(prev.map((f) => [f.id, f.submissionCount]));
          return liveForms.map((f) => ({
            ...f,
            submissionCount: countById.get(f.id) ?? f.submissionCount,
          }));
        });
      },
      (err) => {
        console.error('Live temporary forms subscription error:', err);
      },
      userAssignedOrganizationIds,
      userAssignedProjectIds,
      tenantAdminUid
    );
    return () => unsub();
  }, [profile, tenantAdminUid, userAssignedOrganizationIds, userAssignedProjectIds]);

  // Real-time Firestore onSnapshot sync for active form submissions when viewing responses
  useEffect(() => {
    if (!profile || mode !== 'responses' || !activeForm) return;
    const onlyOwnUid = restrictSubsToOwnUid ? profile.uid : undefined;
    const unsub = subscribeCustomFormSubmissions(
      activeForm.id,
      onlyOwnUid,
      (liveSubs) => {
        setSubmissions(liveSubs);
        setLoadingSubmissions(false);
        setForms((prev) =>
          prev.map((f) =>
            f.id === activeForm.id ? { ...f, submissionCount: liveSubs.length } : f
          )
        );
      },
      (err) => {
        console.error('Live submissions subscription error:', err);
        setLoadingSubmissions(false);
      }
    );
    return () => unsub();
  }, [profile, mode, activeForm, restrictSubsToOwnUid]);

  const orgMatchCtx = useMemo(
    () => createOrgMatchContext(activeOrganizationId, organizations, projects),
    [activeOrganizationId, organizations, projects]
  );

  const orgScopedProjects = useMemo(
    () =>
      activeOrganizationId === 'ALL'
        ? projects
        : projects.filter((p) => recordMatchesOrganization(p, orgMatchCtx)),
    [activeOrganizationId, projects, orgMatchCtx]
  );

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  // Determine respective projects the signed-in user is scoped to (within active organization)
  const { eligibleProjects, restrictedProjectIds } = useMemo(() => {
    if (!profile) {
      return { eligibleProjects: [] as ProjectRecord[], restrictedProjectIds: null as Set<string> | null };
    }
    if (profile.role === 'admin' || profile.role === 'state_incharge') {
      return { eligibleProjects: orgScopedProjects, restrictedProjectIds: null as Set<string> | null };
    }

    const userEmail = String(profile.email ?? '').trim().toLowerCase();
    const assignedVillagesSet = new Set(
      (profile.assignedVillages || [])
        .map((v) => String(v ?? '').trim().toLowerCase())
        .filter(Boolean)
    );
    const matchedIds = new Set<string>(userAssignedProjectIds || []);

    // 1. Direct team assignment or project creator (Project Managers)
    for (const member of projectTeamMembers) {
      if (String(member.memberEmail ?? '').trim().toLowerCase() === userEmail && member.projectId) {
        matchedIds.add(member.projectId);
      }
    }
    for (const proj of orgScopedProjects) {
      if (proj.createdByUid === profile.uid) {
        matchedIds.add(proj.id);
      }
    }

    // 2. Village-based project membership (Field Workers & village-scoped PMs)
    if (assignedVillagesSet.size > 0) {
      for (const loc of projectLocations) {
        if (assignedVillagesSet.has(String(loc.village ?? '').trim().toLowerCase()) && loc.projectId) {
          matchedIds.add(loc.projectId);
        }
      }
    }

    if (matchedIds.size > 0) {
      const scoped = orgScopedProjects.filter((p) => matchedIds.has(p.id));
      return { eligibleProjects: scoped, restrictedProjectIds: matchedIds };
    }
    return { eligibleProjects: orgScopedProjects, restrictedProjectIds: null as Set<string> | null };
  }, [profile, userAssignedProjectIds, orgScopedProjects, projectTeamMembers, projectLocations]);

  const resolveDefaultProjectId = useCallback((): string => {
    if (selectedHeaderProjectId && eligibleProjects.some((p) => p.id === selectedHeaderProjectId)) {
      return selectedHeaderProjectId;
    }
    if (projectFilterId !== 'ALL' && eligibleProjects.some((p) => p.id === projectFilterId)) {
      return projectFilterId;
    }
    if (eligibleProjects.length === 1) {
      return eligibleProjects[0].id;
    }
    return '';
  }, [selectedHeaderProjectId, projectFilterId, eligibleProjects]);

  // Scoped forms list: strictly respect active organization, assigned project(s), and selected project filter
  const scopedForms = useMemo(() => {
    return forms.filter((form) => {
      if (!recordMatchesOrganization(form, orgMatchCtx)) return false;
      // Field workers never see archived forms
      if (!canViewArchived && form.isArchived) return false;
      // If user is assigned to specific project(s), only show those respective projects' forms (or own forms)
      if (restrictedProjectIds && restrictedProjectIds.size > 0) {
        const belongsToAssignedProject =
          Boolean(form.projectId) && restrictedProjectIds.has(form.projectId!);
        const isOwnForm = Boolean(profile && form.createdByUid === profile.uid);
        if (!belongsToAssignedProject && !isOwnForm) return false;
      }
      if (projectFilterId !== 'ALL') {
        return form.projectId === projectFilterId;
      }
      return true;
    });
  }, [forms, orgMatchCtx, canViewArchived, restrictedProjectIds, profile, projectFilterId]);

  const activeFormsList = useMemo(
    () => scopedForms.filter((f) => !f.isArchived),
    [scopedForms]
  );

  const archivedFormsList = useMemo(
    () => scopedForms.filter((f) => Boolean(f.isArchived)),
    [scopedForms]
  );

  const displayedForms = listTab === 'archived' ? archivedFormsList : activeFormsList;

  // Sync external dropdown selection (open specific temporary form, archived list, or designer)
  const lastHandledNavKeyRef = useRef<number>(-1);

  useEffect(() => {
    if (loading) return;
    if (lastHandledNavKeyRef.current === navigationKey) return;
    lastHandledNavKeyRef.current = navigationKey;

    if (initialMode === 'import' && isAppOwner) {
      setEditingFormId(null);
      setFormTitle('');
      setFormDescription('');
      setFormProjectId(resolveDefaultProjectId());
      setFormIsActive(true);
      setFields([]);
      setWorkbookCtx(null);
      setSelectedSheet('');
      setHeaderRowIndex(0);
      setMaxHeaderRowIndex(0);
      setParsedExcelRows([]);
      setTotalExcelRawRows(0);
      setDetectedVillageCol(null);
      setImportExcelRowsOnPublish(false);
      setEditingFieldId(null);
      if (excelInputRef.current) excelInputRef.current.value = '';
      setNotice(null);
      setMode('design');
      return;
    }

    if (initialMode === 'design' && canDesign) {
      setEditingFormId(null);
      setFormTitle('');
      setFormDescription('');
      setFormProjectId(resolveDefaultProjectId());
      setFormIsActive(true);
      setWorkbookCtx(null);
      setSelectedSheet('');
      setParsedExcelRows([]);
      setTotalExcelRawRows(0);
      setDetectedVillageCol(null);
      setImportExcelRowsOnPublish(false);
      setEditingFieldId(null);
      if (excelInputRef.current) excelInputRef.current.value = '';
      setFields([]);
      setNotice(null);
      setMode('design');
      return;
    }

    if (initialMode === 'archived' && canViewArchived) {
      setListTab('archived');
      setMode('list');
      return;
    }

    if (initialMode === 'fill' && initialFormId != null) {
      const target = forms.find((f) => f.id === initialFormId);
      if (target) {
        if (target.isArchived) {
          setListTab('archived');
          setMode('list');
          setNotice({
            type: 'error',
            text: `"${target.title}" is archived. You can still view its collected responses and export CSV reports under Archived Forms.`,
          });
          return;
        }
        const isExpired =
          Boolean(target.expiresAt) &&
          target.expiresAt! < new Date().toISOString().slice(0, 10);
        if (!canCreateEntry) {
          void openResponses(target);
          return;
        }
        if (target.isActive && !isExpired) {
          setActiveForm(target);
          const linkedProj = target.projectId ? projectMap.get(target.projectId) : null;
          setFillGeo(
            resolveGeoSelection({
              organizationId: target.organizationId || linkedProj?.organizationId || '',
              organizationName: target.organizationName || linkedProj?.organizationName || '',
              projectId: target.projectId || '',
              projectName: target.projectName || linkedProj?.name || '',
              stateName: linkedProj?.stateName || '',
              districtName: linkedProj?.districtName || '',
              blockName: linkedProj?.blockName || '',
              villageName: '',
            })
          );
          const initial: Record<string, string | number | boolean> = {};
          target.fields.forEach((f) => {
            initial[f.id] = f.type === 'checkbox' ? false : '';
          });
          setFillValues(initial);
          setGpsFieldNotice({});
          setCapturingGpsFieldId(null);
          setFileFieldError({});
          setProcessingFileFieldId(null);
          setNotice(null);
          setMode('fill');
        } else {
          setMode('list');
          setNotice({
            type: 'error',
            text: `"${target.title}" is currently closed or expired.`,
          });
        }
        return;
      }
    }

    if (initialMode === 'list' || (initialMode === 'import' && !isAppOwner)) {
      setListTab('active');
      setMode('list');
    }
  }, [
    initialFormId,
    initialMode,
    navigationKey,
    loading,
    forms,
    canDesign,
    canViewArchived,
    isAppOwner,
    resolveDefaultProjectId,
    projectMap,
    resolveGeoSelection,
  ]);

  const selectedDesignerProject = useMemo(
    () => (formProjectId ? projectMap.get(formProjectId) || null : null),
    [formProjectId, projectMap]
  );

  const selectedDesignerLocations = useMemo(() => {
    if (!formProjectId) return [] as ProjectLocation[];
    return projectLocations.filter((l) => l.projectId === formProjectId);
  }, [formProjectId, projectLocations]);

  const clearExcelUpload = () => {
    setWorkbookCtx(null);
    setSelectedSheet('');
    setHeaderRowIndex(0);
    setMaxHeaderRowIndex(0);
    setParsedExcelRows([]);
    setTotalExcelRawRows(0);
    setDetectedVillageCol(null);
    setImportExcelRowsOnPublish(false);
    setEditingFieldId(null);
    if (excelInputRef.current) {
      excelInputRef.current.value = '';
    }
  };

  const openDesignerNew = () => {
    setEditingFormId(null);
    setFormTitle('');
    setFormDescription('');
    setFormProjectId(resolveDefaultProjectId());
    setFormIsActive(true);
    clearExcelUpload();
    setFields([]);
    setNotice(null);
    setMode('design');
  };

  const openExcelImportDesigner = () => {
    if (!isAppOwner) return;
    setEditingFormId(null);
    setFormTitle('');
    setFormDescription('');
    setFormProjectId(resolveDefaultProjectId());
    setFormIsActive(true);
    clearExcelUpload();
    setFields([]);
    setNotice(null);
    setMode('design');
  };

  const openDesignerEdit = (form: CustomForm) => {
    if (form.isArchived) {
      setNotice({
        type: 'error',
        text: `Restore "${form.title}" from archive before editing its fields.`,
      });
      return;
    }
    setEditingFormId(form.id);
    setFormTitle(form.title);
    setFormDescription(form.description || '');
    setFormProjectId(form.projectId ? String(form.projectId) : resolveDefaultProjectId());
    setFormIsActive(form.isActive);
    clearExcelUpload();
    setFields(form.fields || []);
    setNotice(null);
    setMode('design');
  };

  const applySheetDraft = (
    ctx: LoadedWorkbookContext,
    sheetName: string,
    headerOverride?: number
  ) => {
    try {
      const draft = parseSheetToFormDraft(ctx, sheetName, headerOverride);
      setSelectedSheet(draft.sheetName);
      setHeaderRowIndex(draft.headerRowIndex);
      setMaxHeaderRowIndex(draft.maxHeaderCandidateRow);
      setFields(draft.fields);
      setParsedExcelRows(draft.rows);
      setTotalExcelRawRows(draft.totalRawRows);
      setDetectedVillageCol(draft.detectedVillageColumnLabel);
      setFormTitle(draft.suggestedTitle);
      setEditingFieldId(null);
      setNotice({
        type: 'success',
        text: `Detected ${draft.fields.length} form fields${
          draft.rows.length > 0
            ? ` and ${draft.rows.length} data row${draft.rows.length === 1 ? '' : 's'}`
            : ''
        } from "${ctx.fileName}" (${draft.sheetName}). Review or edit fields below before publishing.`,
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || 'Could not parse the selected sheet.',
      });
    }
  };

  const handleExcelFileSelected = async (file: File | null | undefined) => {
    if (!file || !isAppOwner) return;
    const lowerName = file.name.toLowerCase();
    if (
      !lowerName.endsWith('.xlsx') &&
      !lowerName.endsWith('.xls') &&
      !lowerName.endsWith('.csv')
    ) {
      setNotice({
        type: 'error',
        text: 'Please upload a valid Excel (.xlsx, .xls) or CSV (.csv) file.',
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setNotice({
        type: 'error',
        text: 'File is too large. Please upload a file under 10 MB.',
      });
      return;
    }

    setParsingExcel(true);
    setNotice(null);
    try {
      const ctx = await loadSpreadsheetFile(file);
      setWorkbookCtx(ctx);
      setImportExcelRowsOnPublish(false);
      applySheetDraft(ctx, ctx.sheetNames[0]);
    } catch (err: any) {
      console.error('Excel/CSV parse failed:', err);
      setNotice({
        type: 'error',
        text: err?.message || 'Could not read the uploaded Excel/CSV file.',
      });
    } finally {
      setParsingExcel(false);
    }
  };

  const handleUpdateFieldInline = (
    fieldId: string,
    patch: Partial<CustomFormField>
  ) => {
    setFields((prev) =>
      prev.map((f) => {
        if (f.id !== fieldId) return f;
        const next: CustomFormField = { ...f, ...patch };
        if (next.type !== 'select' && next.type !== 'multiselect') {
          delete next.options;
        } else if (!next.options) {
          next.options = [];
        }
        return next;
      })
    );
  };

  const handleAddFieldToDraft = () => {
    if (!newLabel.trim()) return;
    const slug = newLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32);
    const id = `${slug || 'field'}_${Math.random().toString(36).slice(2, 6)}`;
    const needsOptions = newType === 'select' || newType === 'multiselect';
    const options = needsOptions
      ? newOptionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    if (needsOptions && (!options || options.length === 0)) {
      setNotice({
        type: 'error',
        text: `Please provide comma-separated options for a ${
          newType === 'multiselect' ? 'Multi-Select' : 'Dropdown'
        } field.`,
      });
      return;
    }

    setFields((prev) => [
      ...prev,
      {
        id,
        label: newLabel.trim(),
        type: newType,
        required: newRequired,
        placeholder: newPlaceholder.trim() || undefined,
        options,
      },
    ]);
    setNewLabel('');
    setNewType('text');
    setNewRequired(true);
    setNewPlaceholder('');
    setNewOptionsText('');
    setNotice(null);
  };

  const moveField = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handleSaveFormDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!formTitle.trim() || fields.length === 0) {
      setNotice({
        type: 'error',
        text: 'Please provide a Form Title and at least one field.',
      });
      return;
    }

    const selectedProject = formProjectId ? projectMap.get(formProjectId) : null;
    if (!formProjectId || !selectedProject) {
      setNotice({
        type: 'error',
        text: 'Please select a respective project. Temporary forms can only be created for a specific project and are not applied organization-wide.',
      });
      return;
    }

    const resolvedOrgId =
      singleLockedOrgId ||
      selectedProject.organizationId ||
      activeOrganization?.id ||
      null;
    const resolvedOrgName =
      selectedProject.organizationName ||
      organizations.find((o) => o.id === resolvedOrgId)?.name ||
      activeOrganization?.name ||
      profile.organizationName ||
      null;

    setSavingForm(true);
    setNotice(null);
    try {
      const saved = editingFormId
        ? await updateCustomFormRecord(editingFormId, {
            title: formTitle.trim(),
            description: formDescription.trim(),
            projectId: formProjectId,
            projectName: selectedProject.name,
            organizationId: resolvedOrgId,
            organizationName: resolvedOrgName,
            expiresAt: null,
            isActive: formIsActive,
            fields,
          })
        : await createCustomFormRecord({
            ownerAdminUid: tenantAdminUid,
            title: formTitle.trim(),
            description: formDescription.trim(),
            projectId: formProjectId,
            projectName: selectedProject.name,
            organizationId: resolvedOrgId,
            organizationName: resolvedOrgName,
            expiresAt: null,
            isActive: formIsActive,
            fields,
            createdByUid: profile.uid,
            createdByEmail: profile.email,
            createdByRole: profile.role,
            stateName: selectedProject.stateName || profile.stateName,
            districtName: selectedProject.districtName || profile.districtName,
            blockName: selectedProject.blockName || '',
            villageName: '',
          });

      if (!saved) {
        setNotice({ type: 'error', text: 'Temporary form not found.' });
        return;
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: saved.projectId || null,
        action: editingFormId ? 'UPDATE_TEMP_FORM' : 'CREATE_TEMP_FORM',
        resourceType: 'custom_form',
        resourceId: saved.id,
        summary: `${editingFormId ? 'Updated' : 'Designed'} temporary form "${saved.title}" (${saved.fields.length} fields)`,
      });

      let importedRowCount = 0;
      let importWarning = '';
      if (
        isAppOwner &&
        !editingFormId &&
        importExcelRowsOnPublish &&
        parsedExcelRows.length > 0 &&
        saved.id
      ) {
        try {
          importedRowCount = await bulkCreateCustomFormSubmissionRecords({
            formId: saved.id,
            projectId: saved.projectId,
            organizationId: resolvedOrgId,
            organizationName: resolvedOrgName,
            fields: saved.fields,
            rows: parsedExcelRows,
            submittedByUid: profile.uid,
            submittedByEmail: profile.email,
            submittedByRole: profile.role,
            stateName: selectedProject.stateName || profile.stateName,
            districtName: selectedProject.districtName || profile.districtName,
            assignedVillages: profile.assignedVillages,
          });
          void recordAuditLog({
            actorUid: profile.uid,
            actorEmail: profile.email,
            actorRole: profile.role,
            ownerAdminUid: tenantAdminUid,
            projectId: saved.projectId || null,
            action: 'BULK_IMPORT_TEMP_FORM',
            resourceType: 'custom_form_submission',
            resourceId: saved.id,
            summary: `Owner imported ${importedRowCount} rows from Excel/CSV into "${saved.title}"`,
          });
        } catch (impErr: unknown) {
          importWarning = ` (Row import skipped: ${formatApiUserMessage(impErr, 'failed')})`;
        }
      }

      setNotice({
        type: 'success',
        text: editingFormId
          ? `Temporary form "${saved.title}" updated.`
          : importedRowCount > 0
            ? `Temporary form "${saved.title}" published with ${importedRowCount} imported row${importedRowCount === 1 ? '' : 's'}.${importWarning}`
            : `Temporary form "${saved.title}" published for data collection.${importWarning}`,
      });
      clearExcelUpload();
      await loadWorkspace();
      onFormsChanged?.();
      setMode('list');
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to save temporary form.'),
      });
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleFormStatus = async (form: CustomForm) => {
    if (!profile) return;
    if (form.isArchived) {
      setNotice({
        type: 'error',
        text: `"${form.title}" is archived. Restore it first to reopen data entry.`,
      });
      return;
    }
    setNotice(null);
    try {
      const updated = await updateCustomFormRecord(form.id, {
        isActive: !form.isActive,
      });
      if (!updated) {
        setNotice({ type: 'error', text: 'Temporary form not found.' });
        return;
      }
      setForms((prev) =>
        prev.map((f) => (f.id === form.id ? { ...f, isActive: updated.isActive } : f))
      );
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: form.projectId || null,
        action: 'UPDATE_TEMP_FORM',
        resourceType: 'custom_form',
        resourceId: form.id,
        summary: `Updated temporary form "${form.title}" (${updated.isActive ? 'Active' : 'Closed'})`,
      });
      onFormsChanged?.();
      setNotice({
        type: 'success',
        text: `"${form.title}" is now ${updated.isActive ? 'Active' : 'Closed'}.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to update form status.'),
      });
    }
  };

  const handleConfirmArchiveForm = async () => {
    if (!archiveFormTarget || !profile) return;
    setArchivingFormId(archiveFormTarget.id);
    setNotice(null);
    try {
      const archived = await archiveCustomFormRecord(archiveFormTarget.id, {
        uid: profile.uid,
        email: profile.email,
      });
      if (!archived) {
        setNotice({ type: 'error', text: 'Temporary form not found.' });
        return;
      }
      setForms((prev) =>
        prev.map((f) =>
          f.id === archiveFormTarget.id
            ? {
                ...f,
                isActive: false,
                isArchived: true,
                archivedAt: archived.archivedAt,
                archivedByUid: archived.archivedByUid,
                archivedByEmail: archived.archivedByEmail,
              }
            : f
        )
      );
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: archiveFormTarget.projectId || null,
        action: 'ARCHIVE_TEMP_FORM',
        resourceType: 'custom_form',
        resourceId: archiveFormTarget.id,
        summary: `Archived temporary form "${archiveFormTarget.title}" (all responses and reports preserved)`,
      });
      onFormsChanged?.();
      setNotice({
        type: 'success',
        text: `"${archiveFormTarget.title}" moved to Archive. All ${archiveFormTarget.submissionCount || 0} responses and CSV reports remain safely preserved under Archived Forms.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to archive temporary form.'),
      });
    } finally {
      setArchivingFormId(null);
      setArchiveFormTarget(null);
    }
  };

  const handleRestoreForm = async (form: CustomForm) => {
    if (!profile) return;
    setArchivingFormId(form.id);
    setNotice(null);
    try {
      const restored = await restoreCustomFormRecord(form.id, true);
      if (!restored) {
        setNotice({ type: 'error', text: 'Temporary form not found.' });
        return;
      }
      setForms((prev) =>
        prev.map((f) =>
          f.id === form.id
            ? {
                ...f,
                isActive: restored.isActive,
                isArchived: false,
                archivedAt: null,
                archivedByUid: null,
                archivedByEmail: null,
              }
            : f
        )
      );
      setActiveForm((prev) =>
        prev && prev.id === form.id
          ? {
              ...prev,
              isActive: restored.isActive,
              isArchived: false,
              archivedAt: null,
              archivedByUid: null,
              archivedByEmail: null,
            }
          : prev
      );
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: form.projectId || null,
        action: 'RESTORE_TEMP_FORM',
        resourceType: 'custom_form',
        resourceId: form.id,
        summary: `Restored archived temporary form "${form.title}" to Active`,
      });
      onFormsChanged?.();
      setNotice({
        type: 'success',
        text: `"${form.title}" restored to Active Forms with all collected responses intact.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to restore temporary form.'),
      });
    } finally {
      setArchivingFormId(null);
    }
  };

  const handleConfirmDeleteForm = async () => {
    if (!deleteFormTarget || !profile) return;
    setNotice(null);
    try {
      await deleteCustomFormRecord(deleteFormTarget.id);
      setForms((prev) => prev.filter((f) => f.id !== deleteFormTarget.id));
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: deleteFormTarget.projectId || null,
        action: 'DELETE_TEMP_FORM',
        resourceType: 'custom_form',
        resourceId: deleteFormTarget.id,
        summary: `Deleted temporary form "${deleteFormTarget.title}"`,
      });
      onFormsChanged?.();
      setNotice({ type: 'success', text: `Deleted "${deleteFormTarget.title}".` });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to delete form.'),
      });
    } finally {
      setDeleteFormTarget(null);
    }
  };

  const openFillForm = (form: CustomForm) => {
    if (!canCreateEntry) {
      void openResponses(form);
      return;
    }
    setActiveForm(form);
    const linkedProj = form.projectId ? projectMap.get(form.projectId) : null;
    setFillGeo(
      resolveGeoSelection({
        organizationId: form.organizationId || linkedProj?.organizationId || '',
        organizationName: form.organizationName || linkedProj?.organizationName || '',
        projectId: form.projectId || '',
        projectName: form.projectName || linkedProj?.name || '',
        stateName: linkedProj?.stateName || '',
        districtName: linkedProj?.districtName || '',
        blockName: linkedProj?.blockName || '',
        villageName: '',
      })
    );
    const initial: Record<string, string | number | boolean> = {};
    form.fields.forEach((f) => {
      initial[f.id] = f.type === 'checkbox' ? false : '';
    });
    setFillValues(initial);
    setGpsFieldNotice({});
    setCapturingGpsFieldId(null);
    setFileFieldError({});
    setProcessingFileFieldId(null);
    setNotice(null);
    setMode('fill');
  };

  const handleAttachCustomFile = async (
    fieldId: string,
    kind: 'photo' | 'document',
    file: File | null | undefined
  ) => {
    if (!file) return;
    setFileFieldError((prev) => {
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
    setProcessingFileFieldId(fieldId);
    try {
      const payload =
        kind === 'photo'
          ? await readAndOptimizePhotoFile(file)
          : await readDocumentAttachmentFile(file);
      setFillValues((prev) => ({
        ...prev,
        [fieldId]: serializeTempFormAttachment(payload),
      }));
    } catch (err: any) {
      setFileFieldError((prev) => ({
        ...prev,
        [fieldId]: err?.message || 'Unable to attach the selected file.',
      }));
    } finally {
      setProcessingFileFieldId((curr) => (curr === fieldId ? null : curr));
    }
  };

  const handleCaptureFieldGps = (fieldId: string) => {
    setGpsFieldNotice((prev) => {
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsFieldNotice((prev) => ({
        ...prev,
        [fieldId]:
          'GPS geolocation is not supported in this browser. Please enter Latitude, Longitude manually.',
      }));
      return;
    }
    setCapturingGpsFieldId(fieldId);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setFillValues((prev) => ({ ...prev, [fieldId]: `${lat}, ${lng}` }));
        setCapturingGpsFieldId((curr) => (curr === fieldId ? null : curr));
      },
      () => {
        setGpsFieldNotice((prev) => ({
          ...prev,
          [fieldId]:
            'Unable to read GPS location. Please allow location access or enter Latitude, Longitude manually.',
        }));
        setCapturingGpsFieldId((curr) => (curr === fieldId ? null : curr));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmitTempFormEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeForm || !profile) return;
    if (!canCreateEntry) {
      setNotice({ type: 'error', text: 'Your account has View-Only access and cannot submit responses.' });
      return;
    }
    if (!activeForm.isActive) {
      setNotice({ type: 'error', text: 'This temporary form is currently closed.' });
      return;
    }
    if (activeForm.expiresAt && activeForm.expiresAt < new Date().toISOString().slice(0, 10)) {
      setNotice({ type: 'error', text: 'This temporary form has expired.' });
      return;
    }

    const sanitizedResponses: Record<string, string | number | boolean> = {};
    for (const field of activeForm.fields) {
      const rawVal = fillValues[field.id];
      if (field.type === 'checkbox') {
        const boolVal = Boolean(rawVal);
        if (field.required && !boolVal) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        sanitizedResponses[field.id] = boolVal;
      } else if (field.type === 'number') {
        const isEmpty = rawVal === undefined || rawVal === null || rawVal === '';
        if (field.required && isEmpty) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        if (!isEmpty) {
          const rawStr = String(rawVal).trim();
          const num = Number(rawStr);
          if (!Number.isFinite(num)) {
            setNotice({ type: 'error', text: `"${field.label}" must be a valid number.` });
            return;
          }
          const unsigned = rawStr.replace(/^[+-]/, '');
          const digitsOnly = unsigned.replace('.', '');
          const needsExactText =
            rawStr.startsWith('+') ||
            /^0\d/.test(unsigned) ||
            /\.\d*0$/.test(unsigned) ||
            digitsOnly.length >= 15;
          sanitizedResponses[field.id] = needsExactText ? rawStr : num;
        } else {
          sanitizedResponses[field.id] = '';
        }
      } else if (
        field.type === 'amount' ||
        field.type === 'area_hectare' ||
        field.type === 'area_acre'
      ) {
        const isEmpty = rawVal === undefined || rawVal === null || String(rawVal).trim() === '';
        if (field.required && isEmpty) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        if (!isEmpty) {
          const num = Number(String(rawVal).replace(/,/g, '').trim());
          if (!Number.isFinite(num) || num < 0) {
            setNotice({
              type: 'error',
              text: `"${field.label}" must be a valid non-negative number.`,
            });
            return;
          }
          sanitizedResponses[field.id] = num;
        } else {
          sanitizedResponses[field.id] = '';
        }
      } else if (field.type === 'mobile') {
        const digits = String(rawVal ?? '').replace(/\D/g, '');
        if (field.required && !digits) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        if (digits && !/^\d{10}$/.test(digits)) {
          setNotice({
            type: 'error',
            text: `"${field.label}" must be a valid 10-digit mobile number.`,
          });
          return;
        }
        sanitizedResponses[field.id] = digits;
      } else if (field.type === 'email') {
        const emailStr = String(rawVal ?? '').trim().toLowerCase();
        if (field.required && !emailStr) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        if (emailStr && !EMAIL_VALUE_REGEX.test(emailStr)) {
          setNotice({
            type: 'error',
            text: `"${field.label}" must be a valid email address (e.g., name@example.com).`,
          });
          return;
        }
        sanitizedResponses[field.id] = emailStr;
      } else if (field.type === 'multiselect') {
        const selected = parseMultiSelectValues(rawVal);
        if (field.required && selected.length === 0) {
          setNotice({
            type: 'error',
            text: `Please select at least one option for "${field.label}".`,
          });
          return;
        }
        sanitizedResponses[field.id] = selected.join(', ');
      } else if (field.type === 'unique_id') {
        const uidVal = String(rawVal ?? '').trim().toUpperCase();
        if (field.required && !uidVal) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        sanitizedResponses[field.id] = uidVal;
      } else if (field.type === 'latlong') {
        const strVal =
          typeof rawVal === 'string' ? rawVal.trim() : rawVal != null ? String(rawVal).trim() : '';
        if (field.required && !strVal) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        if (strVal) {
          const parsed = parseLatLongValue(strVal);
          if (!parsed) {
            setNotice({
              type: 'error',
              text: `"${field.label}" must be valid Latitude, Longitude (e.g., 22.598712, 80.371245).`,
            });
            return;
          }
          sanitizedResponses[field.id] = `${parsed.lat}, ${parsed.lng}`;
        } else {
          sanitizedResponses[field.id] = '';
        }
      } else if (field.type === 'photo' || field.type === 'document') {
        const rawStr = typeof rawVal === 'string' ? rawVal.trim() : '';
        if (field.required && !rawStr) {
          setNotice({
            type: 'error',
            text: `"${field.label}" is required. Please attach a ${field.type === 'photo' ? 'photo' : 'document'}.`,
          });
          return;
        }
        if (rawStr) {
          const parsedAtt = parseTempFormAttachment(rawStr);
          if (!parsedAtt) {
            setNotice({
              type: 'error',
              text: `"${field.label}" contains an invalid file attachment. Please re-upload.`,
            });
            return;
          }
          sanitizedResponses[field.id] = serializeTempFormAttachment(parsedAtt);
        } else {
          sanitizedResponses[field.id] = '';
        }
      } else {
        const strVal =
          typeof rawVal === 'string' ? rawVal.trim() : rawVal != null ? String(rawVal) : '';
        if (field.required && !strVal) {
          setNotice({ type: 'error', text: `"${field.label}" is required.` });
          return;
        }
        sanitizedResponses[field.id] = strVal;
      }
    }

    const linkedProj = activeForm.projectId ? projectMap.get(activeForm.projectId) : null;
    const subOrgId =
      singleLockedOrgId ||
      activeForm.organizationId ||
      linkedProj?.organizationId ||
      activeOrganization?.id ||
      null;
    const subOrgName =
      activeForm.organizationName ||
      linkedProj?.organizationName ||
      organizations.find((o) => o.id === subOrgId)?.name ||
      activeOrganization?.name ||
      profile.organizationName ||
      null;

    const resolvedVillage = (fillGeo.villageName || '').trim();
    const resolvedStateName =
      fillGeo.stateName || linkedProj?.stateName || profile.stateName;
    const resolvedDistrictName =
      fillGeo.districtName || linkedProj?.districtName || profile.districtName;
    const resolvedProjectId = fillGeo.projectId || activeForm.projectId;
    const resolvedProjectName =
      fillGeo.projectName || activeForm.projectName || linkedProj?.name || null;

    setSubmittingEntry(true);
    setNotice(null);
    try {
      const created = await createCustomFormSubmissionRecord({
        formId: activeForm.id,
        projectId: resolvedProjectId,
        projectName: resolvedProjectName,
        organizationId: fillGeo.organizationId || subOrgId,
        organizationName: fillGeo.organizationName || subOrgName,
        village: resolvedVillage,
        responses: sanitizedResponses,
        submittedByUid: profile.uid,
        submittedByEmail: profile.email,
        submittedByRole: profile.role,
        stateName: resolvedStateName,
        districtName: resolvedDistrictName,
        tehsilName: fillGeo.tehsilName || undefined,
        blockName: fillGeo.blockName || linkedProj?.blockName || undefined,
        clusterName: fillGeo.clusterName || undefined,
        gramPanchayat: fillGeo.gramPanchayat || undefined,
        assignedVillages: profile.assignedVillages,
      });

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: resolvedProjectId || null,
        action: 'SUBMIT_TEMP_FORM',
        resourceType: 'custom_form_submission',
        resourceId: created.id,
        village: resolvedVillage || null,
        summary: `Submitted response to temporary form "${activeForm.title}"`,
      });

      setNotice({
        type: 'success',
        text: `Entry submitted to "${activeForm.title}".`,
      });
      // Reset inputs for fast continuous field data collection
      const cleared: Record<string, string | number | boolean> = {};
      activeForm.fields.forEach((f) => {
        cleared[f.id] = f.type === 'checkbox' ? false : '';
      });
      setFillValues(cleared);
      setGpsFieldNotice({});
      setFileFieldError({});
      await loadWorkspace();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to submit response.'),
      });
    } finally {
      setSubmittingEntry(false);
    }
  };

  const openResponses = async (form: CustomForm) => {
    if (!profile) return;
    setActiveForm(form);
    setMode('responses');
    setLoadingSubmissions(true);
    setNotice(null);
    try {
      const onlyOwnUid = restrictSubsToOwnUid ? profile.uid : undefined;
      const data = await listCustomFormSubmissions(form.id, onlyOwnUid);
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Could not load responses.'),
      });
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!activeForm || !profile) return;
    try {
      await deleteCustomFormSubmissionRecord(activeForm.id, submissionId);
      setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: activeForm.projectId || null,
        action: 'DELETE_TEMP_FORM_SUBMISSION',
        resourceType: 'custom_form_submission',
        resourceId: submissionId,
        summary: `Deleted response from temporary form "${activeForm.title}"`,
      });
      await loadWorkspace();
      setNotice({ type: 'success', text: 'Submission deleted.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to delete submission.'),
      });
    }
  };

  const handleExportResponsesCSV = () => {
    if (!activeForm || !canExport || submissions.length === 0) return;
    const projectLabel =
      (activeForm.projectId ? projectMap.get(activeForm.projectId)?.name : null) ||
      activeForm.projectName ||
      '';
    const rows = submissions.map((s) => {
      const flat: Record<string, any> = {
        Submission_ID: s.id,
        Project: s.projectName || projectLabel,
        Form_Status: activeForm.isArchived ? 'Archived' : activeForm.isActive ? 'Active' : 'Closed',
        State: s.stateName || '',
        District: s.districtName || '',
        Tehsil: s.tehsilName || '',
        Block: s.blockName || '',
        Cluster: s.clusterName || '',
        Gram_Panchayat: s.gramPanchayat || '',
        Village: s.village || '',
        Submitted_By: s.submittedByEmail,
        Submitted_At: new Date(s.createdAt).toLocaleString(),
      };
      activeForm.fields.forEach((f) => {
        const v = s.responses?.[f.id];
        const parsedAtt = parseTempFormAttachment(v);
        if (parsedAtt) {
          flat[f.label] = formatAttachmentDisplayName(v);
        } else if (typeof v === 'boolean') {
          flat[f.label] = v ? 'Yes' : 'No';
        } else if (f.type === 'datetime' && typeof v === 'string' && v.trim()) {
          flat[f.label] = formatDateTimeDisplay(v);
        } else {
          flat[f.label] = v ?? '';
        }
      });
      return flat;
    });
    const safeName = activeForm.title.replace(/[^a-zA-Z0-9_-]+/g, '_');
    downloadCSV(rows, `TempForm_${safeName}_Responses`);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <FilePlus2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Create Own Forms
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {canDesign
                ? 'Design custom temporary survey or field data collection forms on the fly, link them to projects, and collect live entries from field teams.'
                : 'View or fill active temporary data collection forms assigned by your State Incharge, Project Manager, Team Member (L2.1), or Administrator.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode !== 'list' && (
            <button
              onClick={() => setMode('list')}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
            >
              ← Back to All Forms
            </button>
          )}
          {mode === 'list' && (
            <button
              onClick={loadWorkspace}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
          {isAppOwner && mode !== 'design' && (
            <button
              onClick={openExcelImportDesigner}
              className="px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition flex items-center gap-1.5"
              title="Owner Only: Design a temporary form directly from an Excel or CSV file"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Import Excel / CSV
            </button>
          )}
          {canDesign && mode !== 'design' && (
            <button
              onClick={openDesignerNew}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Design New Form
            </button>
          )}
        </div>
      </div>

      {/* Notice Banner */}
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
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{notice.text}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-500 hover:text-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MODE 1: FORM LIST (Active & Archived Tabs + Respective Project Scope) */}
      {mode === 'list' && (
        <div className="space-y-4">
          {/* Sub-navigation: Active Forms vs Archived Forms + Project Filter */}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setListTab('active')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 ${
                  listTab === 'active'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-indigo-600" />
                <span>Active Forms</span>
                <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                  {activeFormsList.length}
                </span>
              </button>
              {canViewArchived && (
                <button
                  type="button"
                  onClick={() => setListTab('archived')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition flex items-center gap-1.5 ${
                    listTab === 'archived'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5 text-amber-700" />
                  <span>Archived Forms</span>
                  <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
                    {archivedFormsList.length}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <FolderKanban className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <label htmlFor="temp-forms-project-filter" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                Project Scope:
              </label>
              <select
                id="temp-forms-project-filter"
                value={projectFilterId}
                onChange={(e) => setProjectFilterId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-[240px]"
              >
                <option value="ALL">
                  {restrictedProjectIds
                    ? `My Projects (${eligibleProjects.length})`
                    : `All Projects (${eligibleProjects.length})`}
                </option>
                {eligibleProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {listTab === 'archived' && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <Archive className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Archived Temporary Forms — Data &amp; Reports Preserved.</span>{' '}
                Archived forms are hidden from active data-entry menus, while every collected response and CSV report remains safely stored and exportable anytime.
              </div>
            </div>
          )}

          {displayedForms.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center space-y-3">
              {listTab === 'archived' ? (
                <>
                  <Archive className="w-10 h-10 text-slate-300 mx-auto" />
                  <h3 className="text-sm font-bold text-slate-700">
                    No Archived Temporary Forms
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    When a temporary form is no longer needed, use the Archive option on any active form to move it here without losing any data or reports.
                  </p>
                </>
              ) : (
                <>
                  <FilePlus2 className="w-10 h-10 text-slate-300 mx-auto" />
                  <h3 className="text-sm font-bold text-slate-700">
                    No Temporary Forms Available
                    {projectFilterId !== 'ALL' && projectMap.get(projectFilterId)
                      ? ` for ${projectMap.get(projectFilterId)!.name}`
                      : ''}
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {canDesign
                      ? 'Design a project-specific temporary survey or field data collection form. Each temporary form applies only to its respective project.'
                      : 'No active temporary data collection forms are published for your project right now.'}
                  </p>
                  {canDesign && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {isAppOwner && (
                        <button
                          onClick={openExcelImportDesigner}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                          Import from Excel / CSV
                        </button>
                      )}
                      <button
                        onClick={openDesignerNew}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold"
                      >
                        <Plus className="w-4 h-4" />
                        Create First Temporary Form
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {displayedForms.map((form) => {
                const linkedProject = form.projectId ? projectMap.get(form.projectId) : null;
                const projectDisplayName = linkedProject?.name || form.projectName || null;
                const isExpired =
                  Boolean(form.expiresAt) &&
                  form.expiresAt! < new Date().toISOString().slice(0, 10);
                const isArchived = Boolean(form.isArchived);
                const canFill = !isArchived && form.isActive && !isExpired;
                const isBusy = archivingFormId === form.id;

                return (
                  <div
                    key={form.id}
                    className={`bg-white rounded-xl border p-5 shadow-sm flex flex-col justify-between gap-4 transition ${
                      isArchived
                        ? 'border-amber-200/90 bg-amber-50/15 hover:border-amber-300'
                        : 'border-slate-200 hover:border-indigo-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                              isArchived
                                ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                : canFill
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {isArchived
                              ? 'Archived'
                              : isExpired
                                ? 'Expired'
                                : form.isActive
                                  ? 'Active'
                                  : 'Closed'}
                          </span>
                          {projectDisplayName && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                              Project: {projectDisplayName}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {form.fields.length} fields · {form.submissionCount || 0} entries
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900">{form.title}</h3>
                      {form.description && (
                        <p className="text-xs text-slate-500 leading-relaxed">
                          {form.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-1">
                        <span>By {form.createdByEmail}</span>
                        {isArchived && form.archivedAt && (
                          <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                            <Archive className="w-3 h-3" />
                            Archived {new Date(form.archivedAt).toLocaleDateString()}
                            {form.archivedByEmail ? ` by ${form.archivedByEmail}` : ''}
                          </span>
                        )}
                        {!isArchived && form.expiresAt && (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Calendar className="w-3 h-3" />
                            Valid till {form.expiresAt}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {!isArchived && canCreateEntry && (
                          <button
                            onClick={() => openFillForm(form)}
                            disabled={!canFill}
                            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            Fill Form
                          </button>
                        )}
                        <button
                          onClick={() => openResponses(form)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                            isArchived
                              ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <Table2 className="w-3.5 h-3.5" />
                          {isArchived
                            ? `Data & Reports (${form.submissionCount || 0})`
                            : `Responses (${form.submissionCount || 0})`}
                        </button>
                      </div>

                      {canDesign && (
                        <div className="flex items-center gap-1.5">
                          {isArchived ? (
                            <>
                              <button
                                onClick={() => handleRestoreForm(form)}
                                disabled={isBusy}
                                title="Restore form back to Active Forms"
                                className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 disabled:opacity-60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                              >
                                <ArchiveRestore className="w-3.5 h-3.5" />
                                {isBusy ? 'Restoring...' : 'Restore'}
                              </button>
                              <button
                                onClick={() => setDeleteFormTarget(form)}
                                title="Permanently delete form and its responses"
                                className="p-1.5 bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-700 rounded transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => setArchiveFormTarget(form)}
                                disabled={isBusy}
                                title="Move to Archive (preserves all data & reports)"
                                className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 disabled:opacity-60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                              >
                                <Archive className="w-3.5 h-3.5" />
                                Archive
                              </button>
                              <button
                                onClick={() => handleToggleFormStatus(form)}
                                title={form.isActive ? 'Close form' : 'Re-open form'}
                                className="p-1.5 bg-slate-50 hover:bg-amber-50 text-slate-500 hover:text-amber-700 rounded transition"
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => openDesignerEdit(form)}
                                title="Edit form fields"
                                className="p-1.5 bg-slate-50 hover:bg-blue-50 text-slate-500 hover:text-blue-700 rounded transition"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeleteFormTarget(form)}
                                title="Delete form permanently"
                                className="p-1.5 bg-slate-50 hover:bg-rose-50 text-slate-500 hover:text-rose-700 rounded transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: TEMPORARY FORM DESIGNER (Admin & Project Manager ONLY) */}
      {mode === 'design' && canDesign && (
        <form onSubmit={handleSaveFormDesign} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* App-Owner-Only Direct Excel (.xlsx/.xls) / CSV Upload Panel */}
          {isAppOwner && !editingFormId && (
            <div className="lg:col-span-12 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white rounded-xl border border-emerald-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900">
                        Design Form Directly from Excel (.xlsx / .xls) or CSV
                      </h3>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-800 text-[10px] font-bold uppercase">
                        <Lock className="w-2.5 h-2.5" />
                        Owner Only
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Upload any spreadsheet to automatically generate form columns, input types (Date, Number, Dropdown, Checkbox, Lat/Long, Text), and optionally import existing rows.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                    onChange={(e) => handleExcelFileSelected(e.target.files?.[0])}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={parsingExcel}
                    onClick={() => excelInputRef.current?.click()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {parsingExcel
                      ? 'Reading File...'
                      : workbookCtx
                        ? 'Choose Another File'
                        : 'Upload .xlsx / .csv File'}
                  </button>
                  {workbookCtx && (
                    <button
                      type="button"
                      onClick={clearExcelUpload}
                      className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-xs font-semibold transition"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {workbookCtx && (
                <div className="bg-white rounded-lg border border-emerald-200/80 p-4 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500">Uploaded File</div>
                      <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                        {workbookCtx.fileName}
                      </div>
                    </div>

                    {workbookCtx.sheetNames.length > 1 ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Select Excel Sheet
                        </label>
                        <select
                          value={selectedSheet}
                          onChange={(e) => applySheetDraft(workbookCtx, e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                        >
                          {workbookCtx.sheetNames.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500">Sheet</div>
                        <div className="text-xs font-semibold text-slate-800 mt-0.5">
                          {selectedSheet}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Column Header Row
                      </label>
                      <select
                        value={headerRowIndex}
                        onChange={(e) =>
                          applySheetDraft(workbookCtx, selectedSheet, Number(e.target.value))
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                      >
                        {Array.from({ length: maxHeaderRowIndex + 1 }, (_, i) => (
                          <option key={i} value={i}>
                            Row {i + 1}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {parsedExcelRows.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={importExcelRowsOnPublish}
                          onChange={(e) => setImportExcelRowsOnPublish(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          Also import {parsedExcelRows.length} existing data row
                          {parsedExcelRows.length === 1 ? '' : 's'} into this form after publishing
                          {totalExcelRawRows > 500 ? ' (first 500 rows)' : ''}
                        </span>
                      </label>
                      {detectedVillageCol && (
                        <span className="text-[11px] text-emerald-700 font-medium">
                          Village mapped from &ldquo;{detectedVillageCol}&rdquo;
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Left: Metadata & Add Field Controls */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                {editingFormId ? 'Edit Temporary Form Settings' : '1. Form Details'}
              </h3>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Form Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., Kharif Seed Distribution Rapid Survey"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Instructions / Description
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Briefly explain what data field workers should collect..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Respective Project <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={formProjectId}
                  onChange={(e) => setFormProjectId(e.target.value)}
                  disabled={Boolean(
                    editingFormId &&
                      forms.find((f) => f.id === editingFormId)?.projectId
                  )}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Select Respective Project (Required) --</option>
                  {eligibleProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code}){p.stateName ? ` · ${p.stateName}` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {editingFormId && forms.find((f) => f.id === editingFormId)?.projectId
                    ? 'Bound exclusively to this project so collected data stays isolated.'
                    : 'Applies only to the selected project — not applied across the entire organization.'}
                </p>
                {selectedDesignerProject && (
                  <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-0.5">
                    <div className="font-semibold text-slate-800">
                      Linked Geographic Scope ({selectedDesignerLocations.length} location{selectedDesignerLocations.length === 1 ? '' : 's'})
                    </div>
                    <div className="text-slate-600">
                      Org: {selectedDesignerProject.organizationName || '—'} · State:{' '}
                      {selectedDesignerProject.stateName || '—'} · District:{' '}
                      {selectedDesignerProject.districtName || '—'} · Block:{' '}
                      {selectedDesignerProject.blockName || '—'}
                    </div>
                  </div>
                )}
                {eligibleProjects.length === 0 && (
                  <p className="text-[11px] text-rose-600 font-semibold mt-1">
                    Create or assign a project under Organizations &amp; Projects before creating a form.
                  </p>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Publish form as Active immediately
              </label>
            </div>

            {/* Add Custom Field Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">2. Add Custom Question / Field</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Field Label
                  </label>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="e.g., Crop Area (Acre)"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Input Type
                  </label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as CustomFieldType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                  >
                    {(Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map((t) => (
                      <option key={t} value={t}>
                        {FIELD_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {newType === 'select' || newType === 'multiselect' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {newType === 'multiselect'
                      ? 'Multi-Select Options (comma-separated)'
                      : 'Dropdown Options (comma-separated)'}
                  </label>
                  <input
                    type="text"
                    value={newOptionsText}
                    onChange={(e) => setNewOptionsText(e.target.value)}
                    placeholder="e.g., Paddy, Wheat, Maize, Pulses"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                  />
                  {newType === 'multiselect' && (
                    <p className="text-[11px] text-indigo-700 mt-1 flex items-center gap-1">
                      <ListChecks className="w-3 h-3 shrink-0" />
                      <span>Field teams can pick multiple options simultaneously.</span>
                    </p>
                  )}
                </div>
              ) : newType === 'photo' ? (
                <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-800 flex items-start gap-2">
                  <Camera className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <span>
                    Field teams can capture a live photo using their camera or upload an image (JPG, PNG, WEBP). Photos are auto-optimized for fast saving.
                  </span>
                </div>
              ) : newType === 'document' ? (
                <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-800 flex items-start gap-2">
                  <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <span>
                    Field teams can attach supporting documents (PDF, DOC/DOCX, XLS/XLSX, CSV, TXT, or Image up to 5 MB).
                  </span>
                </div>
              ) : (
                newType !== 'checkbox' &&
                newType !== 'date' &&
                newType !== 'datetime' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Helper Placeholder (Optional)
                    </label>
                    <input
                      type="text"
                      value={newPlaceholder}
                      onChange={(e) => setNewPlaceholder(e.target.value)}
                      placeholder={
                        newType === 'latlong'
                          ? 'e.g., 22.598712, 80.371245'
                          : newType === 'mobile'
                            ? 'e.g., 9876543210'
                            : newType === 'email'
                              ? 'e.g., name@example.com'
                              : newType === 'amount'
                                ? 'e.g., 15000.00'
                                : newType === 'area_hectare'
                                  ? 'e.g., 1.25'
                                  : newType === 'area_acre'
                                    ? 'e.g., 2.50'
                                    : newType === 'unique_id'
                                      ? 'e.g., UID-AB12CD'
                                      : 'Short hint shown inside the input'
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                    />
                    {newType === 'latlong' && (
                      <p className="text-[11px] text-indigo-700 mt-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>
                          Field teams can auto-capture current GPS coordinates or enter Latitude, Longitude manually.
                        </span>
                      </p>
                    )}
                    {newType === 'unique_id' && (
                      <p className="text-[11px] text-indigo-700 mt-1 flex items-center gap-1">
                        <Hash className="w-3 h-3 shrink-0" />
                        <span>
                          Field teams can type a Unique ID manually or click Auto-Generate while submitting.
                        </span>
                      </p>
                    )}
                  </div>
                )
              )}

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRequired}
                    onChange={(e) => setNewRequired(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Required field
                </label>

                <button
                  type="button"
                  onClick={handleAddFieldToDraft}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Field
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Structure & Publish */}
          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  3. Form Structure Preview ({fields.length} fields)
                </h3>
                <span className="text-[11px] text-slate-400">
                  Village field is included automatically
                </span>
              </div>

              {fields.length === 0 ? (
                <div className="p-8 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-400">
                  Add fields from the left panel to build your temporary data collection form.
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {fields.map((field, idx) => {
                    const isEditing = editingFieldId === field.id;
                    return (
                      <div
                        key={field.id}
                        className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-800">
                                {idx + 1}. {field.label}
                              </span>
                              {field.required && (
                                <span className="text-[10px] font-bold text-rose-600">
                                  *Required
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {FIELD_TYPE_LABELS[field.type]}
                              {field.options && field.options.length > 0 && (
                                <span> · Options: {field.options.join(', ')}</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingFieldId(isEditing ? null : field.id)
                              }
                              title="Edit field settings"
                              className={`p-1 rounded transition ${
                                isEditing
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'text-slate-400 hover:text-indigo-700'
                              }`}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === fields.length - 1}
                              className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFields((prev) => prev.filter((f) => f.id !== field.id))
                              }
                              className="p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white p-2.5 rounded-lg">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Field Label
                              </label>
                              <input
                                type="text"
                                value={field.label}
                                onChange={(e) =>
                                  handleUpdateFieldInline(field.id, {
                                    label: e.target.value,
                                  })
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Input Type
                              </label>
                              <select
                                value={field.type}
                                onChange={(e) =>
                                  handleUpdateFieldInline(field.id, {
                                    type: e.target.value as CustomFieldType,
                                  })
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                              >
                                {(Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map(
                                  (t) => (
                                    <option key={t} value={t}>
                                      {FIELD_TYPE_LABELS[t]}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>
                            {(field.type === 'select' || field.type === 'multiselect') && (
                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  {field.type === 'multiselect'
                                    ? 'Multi-Select Options (comma-separated)'
                                    : 'Dropdown Options (comma-separated)'}
                                </label>
                                <input
                                  type="text"
                                  value={(field.options || []).join(', ')}
                                  onChange={(e) =>
                                    handleUpdateFieldInline(field.id, {
                                      options: e.target.value
                                        .split(',')
                                        .map((s) => s.trim())
                                        .filter(Boolean),
                                    })
                                  }
                                  className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                                />
                              </div>
                            )}
                            <div className="sm:col-span-2 flex items-center justify-between">
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={field.required}
                                  onChange={(e) =>
                                    handleUpdateFieldInline(field.id, {
                                      required: e.target.checked,
                                    })
                                  }
                                  className="rounded border-slate-300 text-indigo-600"
                                />
                                Required field
                              </label>
                              <button
                                type="button"
                                onClick={() => setEditingFieldId(null)}
                                className="px-2.5 py-1 bg-indigo-600 text-white rounded text-[11px] font-semibold"
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMode('list')}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingForm || fields.length === 0 || !formProjectId}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {savingForm
                  ? 'Saving...'
                  : editingFormId
                    ? 'Save Form Changes'
                    : 'Publish Temporary Form'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* MODE 3: FILL TEMPORARY FORM */}
      {mode === 'fill' && activeForm && (
        hideEntryForm ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm max-w-2xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{activeForm.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Entry form is currently hidden. Click Show Form to fill out entries or view collected responses.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onShowEntryForm && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition whitespace-nowrap"
                >
                  Show Form
                </button>
              )}
              <button
                type="button"
                onClick={() => openResponses(activeForm)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                View Responses
              </button>
            </div>
          </div>
        ) : (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm max-w-2xl mx-auto">
          <div className="mb-5 pb-4 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">{activeForm.title}</h3>
            {activeForm.description && (
              <p className="text-xs text-slate-500 mt-1">{activeForm.description}</p>
            )}
          </div>

          <form onSubmit={handleSubmitTempFormEntry} className="space-y-4">
            <ProjectGeoLinkSelector
              value={fillGeo}
              onChange={setFillGeo}
              lockedOrganizationId={
                activeForm.organizationId ||
                (activeForm.projectId ? projectMap.get(activeForm.projectId)?.organizationId : null) ||
                null
              }
              lockedProjectId={activeForm.projectId || null}
              showVillage
              showGramPanchayat
              compact
            />

            {activeForm.fields.map((field) => (
              <div key={field.id}>
                {field.type !== 'checkbox' && (
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {field.label}{' '}
                    {field.required && <span className="text-rose-500">*</span>}
                  </label>
                )}

                {field.type === 'text' && (
                  <input
                    type="text"
                    required={field.required}
                    placeholder={field.placeholder || ''}
                    value={String(fillValues[field.id] ?? '')}
                    onChange={(e) =>
                      setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}

                {field.type === 'number' && (
                  <input
                    type="number"
                    step="any"
                    required={field.required}
                    placeholder={field.placeholder || ''}
                    value={String(fillValues[field.id] ?? '')}
                    onChange={(e) =>
                      setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}

                {field.type === 'date' && (
                  <input
                    type="date"
                    required={field.required}
                    value={String(fillValues[field.id] ?? '')}
                    onChange={(e) =>
                      setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}

                {field.type === 'mobile' && (() => {
                  const digits = String(fillValues[field.id] ?? '').replace(/\D/g, '').slice(0, 10);
                  return (
                    <div className="space-y-1">
                      <div className="flex items-stretch">
                        <span className="inline-flex items-center gap-1 px-2.5 border border-r-0 border-slate-200 rounded-l-lg bg-slate-50 text-xs font-semibold text-slate-600">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          +91
                        </span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          required={field.required}
                          placeholder={field.placeholder || '10-digit mobile number'}
                          value={digits}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/\D/g, '').slice(0, 10);
                            setFillValues((prev) => ({ ...prev, [field.id]: cleaned }));
                          }}
                          className="w-full px-3 py-2 border border-slate-200 rounded-r-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      {digits.length > 0 && (
                        <p
                          className={`text-[11px] font-medium ${
                            digits.length === 10 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {digits.length}/10 digits
                        </p>
                      )}
                    </div>
                  );
                })()}

                {field.type === 'email' && (
                  <div className="flex items-stretch">
                    <span className="inline-flex items-center px-2.5 border border-r-0 border-slate-200 rounded-l-lg bg-slate-50 text-slate-400">
                      <Mail className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="email"
                      required={field.required}
                      placeholder={field.placeholder || 'name@example.com'}
                      value={String(fillValues[field.id] ?? '')}
                      onChange={(e) =>
                        setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-r-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}

                {field.type === 'datetime' && (
                  <input
                    type="datetime-local"
                    required={field.required}
                    value={String(fillValues[field.id] ?? '')}
                    onChange={(e) =>
                      setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}

                {field.type === 'amount' && (
                  <div className="flex items-stretch">
                    <span className="inline-flex items-center px-3 border border-r-0 border-slate-200 rounded-l-lg bg-slate-50 text-xs font-bold text-slate-700">
                      <IndianRupee className="w-3.5 h-3.5 text-slate-500" />
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      required={field.required}
                      placeholder={field.placeholder || '0.00'}
                      value={String(fillValues[field.id] ?? '')}
                      onChange={(e) =>
                        setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-r-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}

                {field.type === 'area_hectare' && (
                  <div className="flex items-stretch">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      required={field.required}
                      placeholder={field.placeholder || '0.00'}
                      value={String(fillValues[field.id] ?? '')}
                      onChange={(e) =>
                        setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-l-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <span className="inline-flex items-center px-3 border border-l-0 border-slate-200 rounded-r-lg bg-slate-50 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                      Hectare (Ha)
                    </span>
                  </div>
                )}

                {field.type === 'area_acre' && (
                  <div className="flex items-stretch">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      required={field.required}
                      placeholder={field.placeholder || '0.00'}
                      value={String(fillValues[field.id] ?? '')}
                      onChange={(e) =>
                        setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-l-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <span className="inline-flex items-center px-3 border border-l-0 border-slate-200 rounded-r-lg bg-slate-50 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                      Acre
                    </span>
                  </div>
                )}

                {field.type === 'unique_id' && (
                  <div className="flex gap-2">
                    <div className="flex items-stretch flex-1">
                      <span className="inline-flex items-center px-2.5 border border-r-0 border-slate-200 rounded-l-lg bg-slate-50 text-slate-400">
                        <Hash className="w-3.5 h-3.5" />
                      </span>
                      <input
                        type="text"
                        required={field.required}
                        placeholder={field.placeholder || 'e.g., UID-AB12CD'}
                        value={String(fillValues[field.id] ?? '')}
                        onChange={(e) =>
                          setFillValues((prev) => ({
                            ...prev,
                            [field.id]: e.target.value.toUpperCase(),
                          }))
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-r-lg text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFillValues((prev) => ({
                          ...prev,
                          [field.id]: generateAutoUniqueId(),
                        }))
                      }
                      title="Generate random Unique ID"
                      className="px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Generate</span>
                    </button>
                  </div>
                )}

                {field.type === 'select' && (
                  <select
                    required={field.required}
                    value={String(fillValues[field.id] ?? '')}
                    onChange={(e) =>
                      setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select an option --</option>
                    {(field.options || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                )}

                {field.type === 'multiselect' && (() => {
                  const selectedList = parseMultiSelectValues(fillValues[field.id]);
                  const selectedSet = new Set(selectedList);
                  const opts = field.options || [];
                  const toggleOption = (opt: string) => {
                    const next = selectedSet.has(opt)
                      ? selectedList.filter((item) => item !== opt)
                      : [...selectedList, opt];
                    setFillValues((prev) => ({ ...prev, [field.id]: next.join(', ') }));
                  };
                  return (
                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-2">
                      {opts.length === 0 ? (
                        <p className="text-[11px] text-slate-400">
                          No options configured for this field.
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-2">
                            {opts.map((opt) => {
                              const checked = selectedSet.has(opt);
                              return (
                                <label
                                  key={opt}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer select-none transition ${
                                    checked
                                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs'
                                      : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleOption(opt)}
                                    className="sr-only"
                                  />
                                  <span
                                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                      checked
                                        ? 'bg-white/20 border-white/40 text-white'
                                        : 'border-slate-300 bg-white'
                                    }`}
                                  >
                                    {checked && <Check className="w-2.5 h-2.5" />}
                                  </span>
                                  <span>{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                            <span>
                              {selectedList.length > 0
                                ? `${selectedList.length} selected: ${selectedList.join(', ')}`
                                : 'Select one or more options'}
                            </span>
                            {selectedList.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFillValues((prev) => ({ ...prev, [field.id]: '' }))
                                }
                                className="text-rose-600 hover:underline font-semibold ml-2 shrink-0"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}

                {field.type === 'textarea' && (
                  <textarea
                    rows={3}
                    required={field.required}
                    placeholder={field.placeholder || ''}
                    value={String(fillValues[field.id] ?? '')}
                    onChange={(e) =>
                      setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                )}

                {field.type === 'checkbox' && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(fillValues[field.id])}
                      onChange={(e) =>
                        setFillValues((prev) => ({ ...prev, [field.id]: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      {field.label}{' '}
                      {field.required && <span className="text-rose-500">*</span>}
                    </span>
                  </label>
                )}

                {field.type === 'latlong' && (() => {
                  const rawCoord = String(fillValues[field.id] ?? '');
                  const parsedCoord = parseLatLongValue(rawCoord);
                  const isCapturing = capturingGpsFieldId === field.id;
                  return (
                    <div className="space-y-1">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required={field.required}
                          placeholder={field.placeholder || 'e.g., 22.598712, 80.371245'}
                          value={rawCoord}
                          onChange={(e) => {
                            setFillValues((prev) => ({ ...prev, [field.id]: e.target.value }));
                            if (gpsFieldNotice[field.id]) {
                              setGpsFieldNotice((prev) => {
                                const next = { ...prev };
                                delete next[field.id];
                                return next;
                              });
                            }
                          }}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleCaptureFieldGps(field.id)}
                          disabled={isCapturing}
                          title="Capture current GPS coordinates (Latitude, Longitude)"
                          className="px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                        >
                          <Compass
                            className={`w-3.5 h-3.5 ${isCapturing ? 'animate-spin' : ''}`}
                          />
                          <span>{isCapturing ? 'Reading...' : 'Capture GPS'}</span>
                        </button>
                      </div>
                      {parsedCoord && (
                        <p className="text-[11px] text-emerald-700 font-mono flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>
                            Lat: {parsedCoord.lat} · Long: {parsedCoord.lng}
                          </span>
                        </p>
                      )}
                      {gpsFieldNotice[field.id] && (
                        <p className="text-[11px] text-amber-700">{gpsFieldNotice[field.id]}</p>
                      )}
                    </div>
                  );
                })()}

                {field.type === 'photo' && (() => {
                  const attached = parseTempFormAttachment(fillValues[field.id]);
                  const isBusy = processingFileFieldId === field.id;
                  return (
                    <div className="space-y-2">
                      {attached ? (
                        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 flex flex-col sm:flex-row sm:items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAttachment({ label: field.label, attachment: attached })
                            }
                            className="shrink-0 group relative rounded-lg overflow-hidden border border-slate-200 bg-white w-20 h-20 flex items-center justify-center"
                            title="Preview full photo"
                          >
                            <img
                              src={attached.dataUrl}
                              alt={attached.name}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                              <Eye className="w-4 h-4" />
                            </span>
                          </button>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-bold text-slate-800 truncate">
                              {attached.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Photo attached · {formatFileSize(attached.size)}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewAttachment({ label: field.label, attachment: attached })
                                }
                                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" />
                                Preview
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFillValues((prev) => ({ ...prev, [field.id]: '' }))
                                }
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <X className="w-3 h-3" />
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex flex-wrap items-center gap-2">
                          <label className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition">
                            <Camera className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Processing...' : 'Take Photo'}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              capture="environment"
                              disabled={isBusy}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                void handleAttachCustomFile(field.id, 'photo', file);
                              }}
                              className="hidden"
                            />
                          </label>
                          <label className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition">
                            <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Choose Photo</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              disabled={isBusy}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                void handleAttachCustomFile(field.id, 'photo', file);
                              }}
                              className="hidden"
                            />
                          </label>
                          <span className="text-[11px] text-slate-500">
                            JPG, PNG, WEBP (auto-optimized)
                          </span>
                        </div>
                      )}
                      {fileFieldError[field.id] && (
                        <p className="text-[11px] font-medium text-rose-600">
                          {fileFieldError[field.id]}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {field.type === 'document' && (() => {
                  const attached = parseTempFormAttachment(fillValues[field.id]);
                  const isBusy = processingFileFieldId === field.id;
                  return (
                    <div className="space-y-2">
                      {attached ? (
                        <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate">
                                {attached.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Document attached · {formatFileSize(attached.size)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => downloadTempFormAttachment(attached)}
                              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" />
                              Download
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFillValues((prev) => ({ ...prev, [field.id]: '' }))
                              }
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <X className="w-3 h-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
                          <label className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-2xs">
                            <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{isBusy ? 'Attaching...' : 'Attach Document'}</span>
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.jpg,.jpeg,.png,.webp"
                              disabled={isBusy}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                void handleAttachCustomFile(field.id, 'document', file);
                              }}
                              className="hidden"
                            />
                          </label>
                          <span className="text-[11px] text-slate-500">
                            PDF, Word, Excel, CSV, TXT, or Image (max 5 MB)
                          </span>
                        </div>
                      )}
                      {fileFieldError[field.id] && (
                        <p className="text-[11px] font-medium text-rose-600">
                          {fileFieldError[field.id]}
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            ))}

            <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMode('list')}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingEntry}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingEntry ? 'Submitting...' : 'Submit Entry'}
              </button>
            </div>
          </form>
        </div>
        )
      )}

      {/* MODE 4: VIEW COLLECTED RESPONSES & REPORTS */}
      {mode === 'responses' && activeForm && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Collected Responses &amp; Reports · {activeForm.title}
                </h3>
                {activeForm.isArchived && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold uppercase">
                    <Archive className="w-3 h-3" />
                    Archived · Data Preserved
                  </span>
                )}
                {(activeForm.projectId ? projectMap.get(activeForm.projectId)?.name : activeForm.projectName) && (
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 text-[10px] font-semibold">
                    Project:{' '}
                    {(activeForm.projectId && projectMap.get(activeForm.projectId)?.name) ||
                      activeForm.projectName}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {submissions.length} record{submissions.length !== 1 ? 's' : ''} collected
                {activeForm.isArchived && activeForm.archivedAt
                  ? ` · Archived on ${new Date(activeForm.archivedAt).toLocaleDateString()}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canDesign && activeForm.isArchived && (
                <button
                  onClick={() => handleRestoreForm(activeForm)}
                  disabled={archivingFormId === activeForm.id}
                  className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <ArchiveRestore className="w-3.5 h-3.5" />
                  Restore Form
                </button>
              )}
              {canExport && submissions.length > 0 && (
                <button
                  onClick={handleExportResponsesCSV}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV Report
                </button>
              )}
            </div>
          </div>

          {loadingSubmissions ? (
            <div className="p-10 text-center text-xs text-slate-400">Loading responses...</div>
          ) : submissions.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No responses submitted for this form yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-bold whitespace-nowrap">Date &amp; By</th>
                    <th className="py-2.5 px-4 font-bold whitespace-nowrap">State &amp; District</th>
                    <th className="py-2.5 px-4 font-bold whitespace-nowrap">Village</th>
                    {activeForm.fields.map((f) => (
                      <th key={f.id} className="py-2.5 px-4 font-bold whitespace-nowrap">
                        {f.label}
                      </th>
                    ))}
                    {canDesign && !activeForm.isArchived && (
                      <th className="py-2.5 px-4 font-bold text-right">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-700">
                          {sub.submittedByEmail}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(sub.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                        <div>{sub.stateName || '—'}</div>
                        {(sub.districtName || sub.blockName) && (
                          <div className="text-[10px] text-slate-400">
                            {[sub.districtName, sub.blockName].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-blue-700 whitespace-nowrap">
                        <div>{sub.village || '—'}</div>
                        {sub.gramPanchayat && (
                          <div className="text-[10px] font-normal text-slate-400">
                            GP: {sub.gramPanchayat}
                          </div>
                        )}
                      </td>
                      {activeForm.fields.map((f) => {
                        const val = sub.responses?.[f.id];
                        const parsedAtt = parseTempFormAttachment(val);
                        return (
                          <td key={f.id} className="py-2.5 px-4 text-slate-700">
                            {parsedAtt ? (
                              parsedAtt.kind === 'photo' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewAttachment({
                                      label: f.label,
                                      attachment: parsedAtt,
                                    })
                                  }
                                  className="inline-flex items-center gap-2 group text-left"
                                  title={`View photo: ${parsedAtt.name}`}
                                >
                                  <img
                                    src={parsedAtt.dataUrl}
                                    alt={parsedAtt.name}
                                    className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0 group-hover:ring-2 group-hover:ring-indigo-400 transition"
                                  />
                                  <span className="text-[11px] font-semibold text-indigo-700 group-hover:underline max-w-[130px] truncate">
                                    {parsedAtt.name}
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => downloadTempFormAttachment(parsedAtt)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-semibold whitespace-nowrap transition"
                                  title={`Download ${parsedAtt.name}`}
                                >
                                  <Paperclip className="w-3 h-3 shrink-0" />
                                  <span className="max-w-[140px] truncate">{parsedAtt.name}</span>
                                  <Download className="w-3 h-3 shrink-0" />
                                </button>
                              )
                            ) : typeof val === 'boolean' ? (
                              val ? 'Yes' : 'No'
                            ) : f.type === 'latlong' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                                <MapPin className="w-3 h-3 text-indigo-500 shrink-0" />
                                <span>{String(val)}</span>
                              </span>
                            ) : f.type === 'mobile' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                                <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{String(val)}</span>
                              </span>
                            ) : f.type === 'email' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-800 whitespace-nowrap">
                                <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{String(val)}</span>
                              </span>
                            ) : f.type === 'datetime' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-800 whitespace-nowrap">
                                <Clock className="w-3 h-3 text-indigo-500 shrink-0" />
                                <span>{formatDateTimeDisplay(String(val))}</span>
                              </span>
                            ) : f.type === 'amount' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="font-mono font-semibold text-emerald-700 whitespace-nowrap">
                                {formatInrAmount(val)}
                              </span>
                            ) : f.type === 'area_hectare' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="font-mono text-slate-800 whitespace-nowrap">
                                {String(val)} Ha
                              </span>
                            ) : f.type === 'area_acre' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="font-mono text-slate-800 whitespace-nowrap">
                                {String(val)} Acre
                              </span>
                            ) : f.type === 'unique_id' && val !== undefined && String(val).trim() !== '' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[11px] font-semibold whitespace-nowrap">
                                {String(val)}
                              </span>
                            ) : f.type === 'multiselect' && val !== undefined && String(val).trim() !== '' ? (
                              <div className="flex flex-wrap gap-1">
                                {parseMultiSelectValues(val).map((item) => (
                                  <span
                                    key={item}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-semibold whitespace-nowrap"
                                  >
                                    {item}
                                  </span>
                                ))}
                              </div>
                            ) : val !== undefined && val !== '' ? (
                              String(val)
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}
                      {canDesign && !activeForm.isArchived && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={() => handleDeleteSubmission(sub.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Archive Form Confirmation Modal */}
      {archiveFormTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Archive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Archive Temporary Form?</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Move <strong>{archiveFormTarget.title}</strong> to Archive? Field teams will no longer see it for new entries, while all{' '}
                  <strong>{archiveFormTarget.submissionCount || 0} collected responses and CSV reports</strong> remain safely preserved under the Archived Forms tab.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setArchiveFormTarget(null)}
                disabled={archivingFormId === archiveFormTarget.id}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmArchiveForm}
                disabled={archivingFormId === archiveFormTarget.id}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5" />
                {archivingFormId === archiveFormTarget.id ? 'Archiving...' : 'Move to Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Form Confirmation Modal */}
      {deleteFormTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Delete Temporary Form?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Permanently delete <strong>{deleteFormTarget.title}</strong> and all of its collected
              responses? This cannot be undone.
              {!deleteFormTarget.isArchived && (
                <span className="block mt-1.5 text-amber-800 font-medium">
                  Tip: Use Archive instead if you want to retire this form without losing data and reports.
                </span>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteFormTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteForm}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
              >
                Delete Form
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo / Attachment Preview Lightbox Modal */}
      {previewAttachment && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {previewAttachment.label}
                </h4>
                <p className="text-[11px] text-slate-500 truncate">
                  {previewAttachment.attachment.name}
                  {previewAttachment.attachment.size > 0
                    ? ` · ${formatFileSize(previewAttachment.attachment.size)}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadTempFormAttachment(previewAttachment.attachment)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-900/5 flex items-center justify-center max-h-[75vh] overflow-auto">
              {previewAttachment.attachment.kind === 'photo' ||
              previewAttachment.attachment.mimeType.startsWith('image/') ? (
                <img
                  src={previewAttachment.attachment.dataUrl}
                  alt={previewAttachment.attachment.name}
                  className="max-h-[68vh] max-w-full rounded-lg object-contain shadow-sm bg-white"
                />
              ) : (
                <div className="py-10 text-center space-y-3">
                  <FileText className="w-12 h-12 text-indigo-500 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">
                    {previewAttachment.attachment.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => downloadTempFormAttachment(previewAttachment.attachment)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Document
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
