/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Beneficiary,
  FinanceBeneficiaryAccountRecord,
  PanVerificationStatus,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { sameGeo } from '../lib/geoHierarchy';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import {
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  formatBankAccountLengthRule,
  getBankRuleByName,
  IFSC_REGEX,
  INDIAN_BANKS,
  PAN_REGEX,
  PAN_VERIFICATION_STATUS_OPTIONS,
  validateAccountNumberForBank,
} from '../data/indianBanks';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Download,
  Edit2,
  Eye,
  FileText,
  Filter,
  Landmark,
  MapPin,
  Paperclip,
  Phone,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  downloadTempFormAttachment,
  formatFileSize,
  parseTempFormAttachment,
  readAndOptimizePhotoFile,
  readDocumentAttachmentFile,
  serializeTempFormAttachment,
  TempFormAttachmentPayload,
} from '../utils/tempFormAttachments';

interface FinanceBeneficiaryAccountFormProps {
  records: FinanceBeneficiaryAccountRecord[];
  beneficiaries: Beneficiary[];
  onAdd: (record: FinanceBeneficiaryAccountRecord) => void | Promise<void>;
  onUpdate: (record: FinanceBeneficiaryAccountRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const BANK_CATEGORIES = [
  'Public Sector',
  'Private Sector',
  'Small Finance',
  'Payments Bank',
  'Regional Rural / Cooperative',
  'Other',
] as const;

const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const ALLOWED_DOC_EXT_RE = /\.(pdf|jpg|jpeg|png)$/i;
type BeneficiaryAttachmentKey = 'aadhaar' | 'pan' | 'passbook';

function panStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Verified / Active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Pending':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Invalid / Inactive':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Name Mismatch':
      return 'bg-orange-50 text-orange-800 border-orange-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function formatAadhaarDisplay(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
  }
  return raw || '—';
}

export default function FinanceBeneficiaryAccountForm({
  records,
  beneficiaries,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: FinanceBeneficiaryAccountFormProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Linked Beneficiary Register fields
  const [beneficiaryId, setBeneficiaryId] = useState('');
  const [beneficiaryUniqueId, setBeneficiaryUniqueId] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [fatherHusbandName, setFatherHusbandName] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [mobileNo, setMobileNo] = useState('');

  // PAN & Bank fields
  const [panNumber, setPanNumber] = useState('');
  const [panVerificationStatus, setPanVerificationStatus] = useState<PanVerificationStatus[]>([
    'Pending',
  ]);
  const [selectedBankOption, setSelectedBankOption] = useState('');
  const [customBankName, setCustomBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [remarks, setRemarks] = useState('');

  // KYC & Bank Proof Attachments (PDF, JPG, PNG)
  const [aadhaarAttachment, setAadhaarAttachment] = useState<TempFormAttachmentPayload | null>(null);
  const [panAttachment, setPanAttachment] = useState<TempFormAttachmentPayload | null>(null);
  const [bankPassbookAttachment, setBankPassbookAttachment] =
    useState<TempFormAttachmentPayload | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState<BeneficiaryAttachmentKey | null>(
    null
  );
  const [attachmentErrors, setAttachmentErrors] = useState<
    Partial<Record<BeneficiaryAttachmentKey, string>>
  >({});
  const aadhaarInputRef = useRef<HTMLInputElement | null>(null);
  const panInputRef = useRef<HTMLInputElement | null>(null);
  const passbookInputRef = useRef<HTMLInputElement | null>(null);

  // Dropdown open states
  const [panStatusMenuOpen, setPanStatusMenuOpen] = useState(false);
  const panStatusMenuRef = useRef<HTMLDivElement | null>(null);

  const [bankMenuOpen, setBankMenuOpen] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const bankMenuRef = useRef<HTMLDivElement | null>(null);

  // Register filters (Organizations, Projects & Geographic Hierarchy + Bank + PAN + Search)
  const [searchQuery, setSearchQuery] = useState('');
  const [orgFilter, setOrgFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [blockFilter, setBlockFilter] = useState('ALL');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [bankFilter, setBankFilter] = useState('ALL');
  const [panStatusFilter, setPanStatusFilter] = useState('ALL');

  // Modals
  const [viewingRecord, setViewingRecord] = useState<FinanceBeneficiaryAccountRecord | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{
    label: string;
    file: TempFormAttachmentPayload;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinanceBeneficiaryAccountRecord | null>(null);

  useEffect(() => {
    if (!editingId) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingId, resolveGeoSelection]);

  // Close custom dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panStatusMenuRef.current && !panStatusMenuRef.current.contains(target)) {
        setPanStatusMenuOpen(false);
      }
      if (bankMenuRef.current && !bankMenuRef.current.contains(target)) {
        setBankMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fast Beneficiary Register lookups
  const beneficiaryById = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    (beneficiaries || []).forEach((b) => {
      if (b.id) map.set(b.id, b);
    });
    return map;
  }, [beneficiaries]);

  const beneficiaryByUniqueId = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    (beneficiaries || []).forEach((b) => {
      const key = (b.uniqueId || '').trim().toLowerCase();
      if (key) map.set(key, b);
    });
    return map;
  }, [beneficiaries]);

  const resolveMasterForRecord = (rec: FinanceBeneficiaryAccountRecord): Beneficiary | null => {
    if (rec.beneficiaryId && beneficiaryById.has(rec.beneficiaryId)) {
      return beneficiaryById.get(rec.beneficiaryId) || null;
    }
    const uidKey = (rec.beneficiaryUniqueId || '').trim().toLowerCase();
    if (uidKey && beneficiaryByUniqueId.has(uidKey)) {
      return beneficiaryByUniqueId.get(uidKey) || null;
    }
    return null;
  };

  // Beneficiaries scoped to selected Organization, Project & Geographic Hierarchy
  const scopedBeneficiariesForDropdown = useMemo(() => {
    return (beneficiaries || []).filter((b) => {
      if (geo.organizationId && b.organizationId && b.organizationId !== geo.organizationId) {
        return false;
      }
      if (geo.projectId && b.projectId && b.projectId !== geo.projectId) {
        return false;
      }
      if (geo.stateName && b.stateName && !sameGeo(b.stateName, geo.stateName)) {
        return false;
      }
      if (geo.districtName && b.districtName && !sameGeo(b.districtName, geo.districtName)) {
        return false;
      }
      if (geo.tehsilName && b.tehsilName && !sameGeo(b.tehsilName, geo.tehsilName)) {
        return false;
      }
      if (geo.blockName && b.blockName && !sameGeo(b.blockName, geo.blockName)) {
        return false;
      }
      const bCluster = b.clusterName || b.cluster;
      if (geo.clusterName && bCluster && !sameGeo(bCluster, geo.clusterName)) {
        return false;
      }
      if (geo.gramPanchayat && b.gramPanchayat && !sameGeo(b.gramPanchayat, geo.gramPanchayat)) {
        return false;
      }
      if (geo.villageName && !sameGeo(b.village || b.villageName, geo.villageName)) {
        return false;
      }
      return true;
    });
  }, [beneficiaries, geo]);

  const linkedBeneficiary = useMemo(() => {
    if (beneficiaryId && beneficiaryById.has(beneficiaryId)) {
      return beneficiaryById.get(beneficiaryId) || null;
    }
    const key = beneficiaryUniqueId.trim().toLowerCase();
    if (key && beneficiaryByUniqueId.has(key)) {
      return beneficiaryByUniqueId.get(key) || null;
    }
    return null;
  }, [beneficiaryId, beneficiaryUniqueId, beneficiaryById, beneficiaryByUniqueId]);

  // Keep linked Beneficiary Register fields synced when master beneficiary is selected
  useEffect(() => {
    if (!linkedBeneficiary) return;
    if (linkedBeneficiary.id && beneficiaryId !== linkedBeneficiary.id) {
      setBeneficiaryId(linkedBeneficiary.id);
    }
    if (linkedBeneficiary.uniqueId && beneficiaryUniqueId !== linkedBeneficiary.uniqueId) {
      setBeneficiaryUniqueId(linkedBeneficiary.uniqueId);
    }
    if (linkedBeneficiary.name && beneficiaryName !== linkedBeneficiary.name) {
      setBeneficiaryName(linkedBeneficiary.name);
    }
    if (
      linkedBeneficiary.fatherHusbandName &&
      fatherHusbandName !== linkedBeneficiary.fatherHusbandName
    ) {
      setFatherHusbandName(linkedBeneficiary.fatherHusbandName);
    }
    if (linkedBeneficiary.aadhaarNo && aadhaarNo !== linkedBeneficiary.aadhaarNo) {
      setAadhaarNo(linkedBeneficiary.aadhaarNo);
    }
    if (linkedBeneficiary.mobileNo && mobileNo !== linkedBeneficiary.mobileNo) {
      setMobileNo(linkedBeneficiary.mobileNo);
    }
  }, [
    linkedBeneficiary,
    beneficiaryId,
    beneficiaryUniqueId,
    beneficiaryName,
    fatherHusbandName,
    aadhaarNo,
    mobileNo,
  ]);

  const effectiveBankName =
    selectedBankOption === 'Other Bank' ? customBankName.trim() : selectedBankOption;

  const activeBankRule = useMemo(
    () => getBankRuleByName(selectedBankOption || effectiveBankName),
    [selectedBankOption, effectiveBankName]
  );

  const accountValidation = useMemo(() => {
    if (!accountNumber.trim()) return null;
    return validateAccountNumberForBank(
      accountNumber,
      selectedBankOption === 'Other Bank' ? 'Other Bank' : effectiveBankName
    );
  }, [accountNumber, selectedBankOption, effectiveBankName]);

  const panClean = panNumber.trim().toUpperCase();
  const panValid = panClean.length === 0 ? null : PAN_REGEX.test(panClean);

  const ifscClean = ifscCode.trim().toUpperCase();
  const ifscValid = ifscClean.length === 0 ? null : IFSC_REGEX.test(ifscClean);

  const aadhaarClean = aadhaarNo.replace(/\D/g, '');
  const aadhaarValid = aadhaarClean.length === 0 ? null : /^\d{12}$/.test(aadhaarClean);

  const mobileClean = mobileNo.replace(/\D/g, '');
  const mobileValid = mobileClean.length === 0 ? null : /^\d{10}$/.test(mobileClean);

  const accountDigitsClean = accountNumber.replace(/\D/g, '');

  // Live duplicate detection across Aadhaar Number, PAN Number & Bank Account Number
  const duplicateMatches = useMemo(() => {
    let aadhaarDup: FinanceBeneficiaryAccountRecord | null = null;
    let panDup: FinanceBeneficiaryAccountRecord | null = null;
    let accountDup: FinanceBeneficiaryAccountRecord | null = null;

    for (const r of records) {
      if (editingId && r.id === editingId) continue;
      const master = resolveMasterForRecord(r);

      if (!aadhaarDup && aadhaarClean) {
        const recAadhaar = String(r.aadhaarNo || master?.aadhaarNo || '').replace(/\D/g, '');
        if (recAadhaar && recAadhaar === aadhaarClean) {
          aadhaarDup = r;
        }
      }

      if (!panDup && panClean) {
        const recPan = String(r.panNumber || '').trim().toUpperCase();
        if (recPan && recPan === panClean) {
          panDup = r;
        }
      }

      if (!accountDup && accountDigitsClean) {
        const recAccount = String(r.accountNumber || '').replace(/\D/g, '');
        if (recAccount && recAccount === accountDigitsClean) {
          accountDup = r;
        }
      }

      if (aadhaarDup && panDup && accountDup) break;
    }

    return { aadhaarDup, panDup, accountDup };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, editingId, aadhaarClean, panClean, accountDigitsClean, beneficiaryById, beneficiaryByUniqueId]);

  const hasAnyDuplicate = Boolean(
    duplicateMatches.aadhaarDup || duplicateMatches.panDup || duplicateMatches.accountDup
  );

  const formatDupHolder = (rec: FinanceBeneficiaryAccountRecord): string => {
    const m = resolveMasterForRecord(rec);
    const name = rec.beneficiaryName || m?.name || 'another beneficiary';
    const uid = rec.beneficiaryUniqueId || m?.uniqueId || '';
    return uid ? `${name} (#${uid})` : name;
  };

  const ifscPrefixHintMismatch = useMemo(() => {
    if (!ifscValid || !activeBankRule.ifscPrefixes || activeBankRule.ifscPrefixes.length === 0) {
      return false;
    }
    const enteredPrefix = ifscClean.slice(0, 4);
    return !activeBankRule.ifscPrefixes.includes(enteredPrefix);
  }, [ifscValid, ifscClean, activeBankRule]);

  const filteredBanks = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return INDIAN_BANKS;
    return INDIAN_BANKS.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        (b.ifscPrefixes || []).some((p) => p.toLowerCase().includes(q))
    );
  }, [bankSearch]);

  const clearLinkedBeneficiary = () => {
    setBeneficiaryId('');
    setBeneficiaryUniqueId('');
    setBeneficiaryName('');
    setFatherHusbandName('');
    setAadhaarNo('');
    setMobileNo('');
  };

  const handleAttachmentUpload = async (
    key: BeneficiaryAttachmentKey,
    label: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAttachmentErrors((prev) => ({ ...prev, [key]: undefined }));

    const mime = (file.type || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isJpgPng =
      mime === 'image/jpeg' || mime === 'image/png' || /\.(jpg|jpeg|png)$/i.test(file.name);

    if (
      (!ALLOWED_DOC_MIMES.has(mime) && !ALLOWED_DOC_EXT_RE.test(file.name)) ||
      (!isPdf && !isJpgPng)
    ) {
      setAttachmentErrors((prev) => ({
        ...prev,
        [key]: `Only PDF, JPG, or PNG files are allowed for ${label}.`,
      }));
      return;
    }

    setUploadingAttachment(key);
    try {
      const payload = isPdf
        ? await readDocumentAttachmentFile(file)
        : await readAndOptimizePhotoFile(file);
      if (!ALLOWED_DOC_MIMES.has(payload.mimeType.toLowerCase())) {
        throw new Error(`Only PDF, JPG, or PNG files are allowed for ${label}.`);
      }
      if (key === 'aadhaar') setAadhaarAttachment(payload);
      else if (key === 'pan') setPanAttachment(payload);
      else setBankPassbookAttachment(payload);
    } catch (err: any) {
      setAttachmentErrors((prev) => ({
        ...prev,
        [key]: err?.message || `Unable to process ${label} file.`,
      }));
    } finally {
      setUploadingAttachment(null);
    }
  };

  const resetForm = (keepGeo = false) => {
    setEditingId(null);
    clearLinkedBeneficiary();
    setPanNumber('');
    setPanVerificationStatus(['Pending']);
    setSelectedBankOption('');
    setCustomBankName('');
    setBranchName('');
    setIfscCode('');
    setAccountNumber('');
    setConfirmAccountNumber('');
    setRemarks('');
    setAadhaarAttachment(null);
    setPanAttachment(null);
    setBankPassbookAttachment(null);
    setAttachmentErrors({});
    setFormError(null);
    if (!keepGeo) {
      setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    }
  };

  const togglePanStatus = (status: PanVerificationStatus) => {
    setPanVerificationStatus((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]
    );
  };

  const handleSelectBeneficiary = (b: Beneficiary) => {
    setBeneficiaryId(b.id);
    setBeneficiaryUniqueId(b.uniqueId || '');
    setBeneficiaryName(b.name || '');
    setFatherHusbandName(b.fatherHusbandName || '');
    setAadhaarNo(b.aadhaarNo ? b.aadhaarNo.replace(/\D/g, '').slice(0, 12) : '');
    setMobileNo(b.mobileNo ? b.mobileNo.replace(/\D/g, '').slice(-10) : '');
    setGeo((prev) =>
      resolveGeoSelection({
        organizationId: b.organizationId || prev.organizationId,
        organizationName: b.organizationName || prev.organizationName,
        projectId: b.projectId || prev.projectId,
        projectName: b.projectName || prev.projectName,
        stateName: b.stateName || prev.stateName,
        districtName: b.districtName || prev.districtName,
        tehsilName: b.tehsilName || prev.tehsilName,
        blockName: b.blockName || prev.blockName,
        clusterName: b.clusterName || b.cluster || prev.clusterName,
        gramPanchayat: b.gramPanchayat || prev.gramPanchayat,
        villageName: b.villageName || b.village || prev.villageName,
      })
    );
  };

  const handleStartEdit = (rec: FinanceBeneficiaryAccountRecord) => {
    const matchedMaster = resolveMasterForRecord(rec);

    setEditingId(rec.id);
    setFormError(null);
    setBeneficiaryId(rec.beneficiaryId || matchedMaster?.id || '');
    setBeneficiaryUniqueId(rec.beneficiaryUniqueId || matchedMaster?.uniqueId || '');
    setBeneficiaryName(rec.beneficiaryName || matchedMaster?.name || '');
    setFatherHusbandName(rec.fatherHusbandName || matchedMaster?.fatherHusbandName || '');
    setAadhaarNo(rec.aadhaarNo || matchedMaster?.aadhaarNo || '');
    setMobileNo(rec.mobileNo || matchedMaster?.mobileNo || '');
    setPanNumber(rec.panNumber || '');
    const statuses =
      Array.isArray(rec.panVerificationStatus) && rec.panVerificationStatus.length > 0
        ? (rec.panVerificationStatus as PanVerificationStatus[])
        : (['Pending'] as PanVerificationStatus[]);
    setPanVerificationStatus(statuses);

    const exactMatch = INDIAN_BANKS.find(
      (b) => b.name.toLowerCase() === (rec.bankName || '').trim().toLowerCase()
    );
    if (exactMatch) {
      setSelectedBankOption(exactMatch.name);
      setCustomBankName('');
    } else if (rec.bankName) {
      setSelectedBankOption('Other Bank');
      setCustomBankName(rec.bankName);
    } else {
      setSelectedBankOption('');
      setCustomBankName('');
    }

    setBranchName(rec.branchName || '');
    setIfscCode(rec.ifscCode || '');
    setAccountNumber(rec.accountNumber || '');
    setConfirmAccountNumber(rec.accountNumber || '');
    setRemarks(rec.remarks || '');
    setAadhaarAttachment(parseTempFormAttachment(rec.aadhaarAttachment));
    setPanAttachment(parseTempFormAttachment(rec.panAttachment));
    setBankPassbookAttachment(parseTempFormAttachment(rec.bankPassbookAttachment));
    setAttachmentErrors({});
    setGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId || matchedMaster?.organizationId || '',
        organizationName: rec.organizationName || matchedMaster?.organizationName || '',
        projectId: rec.projectId || matchedMaster?.projectId || '',
        projectName: rec.projectName || matchedMaster?.projectName || '',
        stateName: rec.stateName || matchedMaster?.stateName || '',
        districtName: rec.districtName || matchedMaster?.districtName || '',
        tehsilName: rec.tehsilName || matchedMaster?.tehsilName || '',
        blockName: rec.blockName || matchedMaster?.blockName || '',
        clusterName: rec.clusterName || matchedMaster?.clusterName || matchedMaster?.cluster || '',
        gramPanchayat: rec.gramPanchayat || matchedMaster?.gramPanchayat || '',
        villageName: rec.villageName || rec.village || matchedMaster?.villageName || matchedMaster?.village || '',
      })
    );
    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!beneficiaryName.trim()) {
      setFormError('Beneficiary Name is required. Please select from Beneficiary Register or enter name.');
      return;
    }

    if (aadhaarClean && !/^\d{12}$/.test(aadhaarClean)) {
      setFormError('Aadhaar Number must be exactly 12 digits.');
      return;
    }

    if (mobileClean && !/^\d{10}$/.test(mobileClean)) {
      setFormError('Mobile Number must be exactly 10 digits.');
      return;
    }

    if (panClean && !PAN_REGEX.test(panClean)) {
      setFormError('PAN Number must be 10 characters in valid format (e.g., ABCDE1234F).');
      return;
    }

    if (panVerificationStatus.length === 0) {
      setFormError('Please select at least one PAN Verification Status.');
      return;
    }

    if (!selectedBankOption) {
      setFormError('Please select Name of the Bank from the dropdown.');
      return;
    }
    if (selectedBankOption === 'Other Bank' && !customBankName.trim()) {
      setFormError('Please specify the Bank Name.');
      return;
    }

    if (!branchName.trim()) {
      setFormError('Branch Name is required.');
      return;
    }

    if (!ifscClean || !IFSC_REGEX.test(ifscClean)) {
      setFormError('IFS Code must be 11 characters in valid format (e.g., SBIN0001234).');
      return;
    }

    const accCheck = validateAccountNumberForBank(
      accountNumber,
      selectedBankOption === 'Other Bank' ? 'Other Bank' : effectiveBankName
    );
    if (!accCheck.valid) {
      setFormError(accCheck.error || 'Please enter a valid bank account number.');
      return;
    }

    if (confirmAccountNumber.trim() && confirmAccountNumber.replace(/\D/g, '') !== accCheck.digits) {
      setFormError('Account Number and Confirm Account Number do not match.');
      return;
    }

    // Prevent duplicate Beneficiary Account creation on Aadhaar Number, PAN Number & Account Number
    const duplicateReasons: string[] = [];
    if (duplicateMatches.aadhaarDup) {
      duplicateReasons.push(
        `Aadhaar Number (${formatAadhaarDisplay(aadhaarClean)}) is already registered for ${formatDupHolder(duplicateMatches.aadhaarDup)}`
      );
    }
    if (duplicateMatches.panDup) {
      duplicateReasons.push(
        `PAN Number (${panClean}) is already registered for ${formatDupHolder(duplicateMatches.panDup)}`
      );
    }
    if (duplicateMatches.accountDup) {
      duplicateReasons.push(
        `Bank Account Number (${accCheck.digits}) is already registered for ${formatDupHolder(duplicateMatches.accountDup)}`
      );
    }
    if (duplicateReasons.length > 0) {
      setFormError(`Duplicate Beneficiary Account blocked: ${duplicateReasons.join(' · ')}.`);
      return;
    }

    const existing = editingId ? records.find((r) => r.id === editingId) : null;
    const payload: FinanceBeneficiaryAccountRecord = {
      id: editingId || generateId(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      organizationId: geo.organizationId || undefined,
      organizationName: geo.organizationName || undefined,
      projectId: geo.projectId || undefined,
      projectName: geo.projectName || undefined,
      stateName: geo.stateName || undefined,
      districtName: geo.districtName || undefined,
      tehsilName: geo.tehsilName || undefined,
      blockName: geo.blockName || undefined,
      clusterName: geo.clusterName || undefined,
      gramPanchayat: geo.gramPanchayat || '',
      villageName: geo.villageName || undefined,
      village: geo.villageName || '',
      beneficiaryId: beneficiaryId.trim(),
      beneficiaryUniqueId: beneficiaryUniqueId.trim(),
      beneficiaryName: beneficiaryName.trim(),
      fatherHusbandName: fatherHusbandName.trim(),
      aadhaarNo: aadhaarClean,
      mobileNo: mobileClean,
      panNumber: panClean,
      panVerificationStatus: [...panVerificationStatus],
      bankName: effectiveBankName,
      branchName: branchName.trim(),
      ifscCode: ifscClean,
      accountNumber: accCheck.digits,
      remarks: remarks.trim(),
      aadhaarAttachment: aadhaarAttachment ? serializeTempFormAttachment(aadhaarAttachment) : '',
      panAttachment: panAttachment ? serializeTempFormAttachment(panAttachment) : '',
      bankPassbookAttachment: bankPassbookAttachment
        ? serializeTempFormAttachment(bankPassbookAttachment)
        : '',
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdate(payload);
      } else {
        await onAdd(payload);
      }
      resetForm(true);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save beneficiary account right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDelete(deleteTarget.id);
    if (editingId === deleteTarget.id) {
      resetForm();
    }
    setDeleteTarget(null);
  };

  // Hydrate records with live fallback fields from matched Beneficiary Register master entries
  const enrichedRecords = useMemo(() => {
    return records.map((r) => {
      const m = resolveMasterForRecord(r);
      return {
        ...r,
        organizationName: r.organizationName || m?.organizationName || '',
        projectName: r.projectName || m?.projectName || '',
        stateName: r.stateName || m?.stateName || '',
        districtName: r.districtName || m?.districtName || '',
        tehsilName: r.tehsilName || m?.tehsilName || '',
        blockName: r.blockName || m?.blockName || '',
        clusterName: r.clusterName || m?.clusterName || m?.cluster || '',
        gramPanchayat: r.gramPanchayat || m?.gramPanchayat || '',
        villageName: r.villageName || r.village || m?.villageName || m?.village || '',
        beneficiaryUniqueId: r.beneficiaryUniqueId || m?.uniqueId || '',
        beneficiaryName: r.beneficiaryName || m?.name || '',
        fatherHusbandName: r.fatherHusbandName || m?.fatherHusbandName || '',
        aadhaarNo: r.aadhaarNo || m?.aadhaarNo || '',
        mobileNo: r.mobileNo || m?.mobileNo || '',
        _isMasterLinked: Boolean(m),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, beneficiaryById, beneficiaryByUniqueId]);

  // Distinct filter options for Register Organizations, Projects & Geographic Hierarchy
  const registerFilterOptions = useMemo(() => {
    const uniq = (vals: (string | undefined)[]) =>
      Array.from(new Set(vals.map((v) => (v || '').trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      );

    const byOrg = enrichedRecords.filter(
      (r) => orgFilter === 'ALL' || r.organizationName === orgFilter
    );
    const byProj = byOrg.filter(
      (r) => projectFilter === 'ALL' || r.projectName === projectFilter
    );
    const byState = byProj.filter(
      (r) => stateFilter === 'ALL' || r.stateName === stateFilter
    );
    const byDist = byState.filter(
      (r) => districtFilter === 'ALL' || r.districtName === districtFilter
    );
    const byBlock = byDist.filter(
      (r) => blockFilter === 'ALL' || r.blockName === blockFilter
    );

    return {
      organizations: uniq(enrichedRecords.map((r) => r.organizationName)),
      projects: uniq(byOrg.map((r) => r.projectName)),
      states: uniq(byProj.map((r) => r.stateName)),
      districts: uniq(byState.map((r) => r.districtName)),
      blocks: uniq(byDist.map((r) => r.blockName)),
      villages: uniq(byBlock.map((r) => r.villageName || r.village)),
      banks: uniq(enrichedRecords.map((r) => r.bankName)),
    };
  }, [enrichedRecords, orgFilter, projectFilter, stateFilter, districtFilter, blockFilter]);

  const hasActiveRegisterFilters =
    orgFilter !== 'ALL' ||
    projectFilter !== 'ALL' ||
    stateFilter !== 'ALL' ||
    districtFilter !== 'ALL' ||
    blockFilter !== 'ALL' ||
    villageFilter !== 'ALL' ||
    bankFilter !== 'ALL' ||
    panStatusFilter !== 'ALL' ||
    Boolean(searchQuery.trim());

  const resetRegisterFilters = () => {
    setOrgFilter('ALL');
    setProjectFilter('ALL');
    setStateFilter('ALL');
    setDistrictFilter('ALL');
    setBlockFilter('ALL');
    setVillageFilter('ALL');
    setBankFilter('ALL');
    setPanStatusFilter('ALL');
    setSearchQuery('');
  };

  const kpis = useMemo(() => {
    let verified = 0;
    let attention = 0;
    let masterLinked = 0;
    enrichedRecords.forEach((r) => {
      if (r._isMasterLinked || r.beneficiaryUniqueId) masterLinked += 1;
      const st = Array.isArray(r.panVerificationStatus) ? r.panVerificationStatus : [];
      if (st.includes('Verified / Active')) verified += 1;
      if (
        st.includes('Pending') ||
        st.includes('Invalid / Inactive') ||
        st.includes('Name Mismatch')
      ) {
        attention += 1;
      }
    });
    return {
      total: enrichedRecords.length,
      verified,
      attention,
      masterLinked,
      banks: registerFilterOptions.banks.length,
    };
  }, [enrichedRecords, registerFilterOptions.banks.length]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRecords.filter((r) => {
      if (orgFilter !== 'ALL' && r.organizationName !== orgFilter) return false;
      if (projectFilter !== 'ALL' && r.projectName !== projectFilter) return false;
      if (stateFilter !== 'ALL' && r.stateName !== stateFilter) return false;
      if (districtFilter !== 'ALL' && r.districtName !== districtFilter) return false;
      if (blockFilter !== 'ALL' && r.blockName !== blockFilter) return false;
      if (villageFilter !== 'ALL' && (r.villageName || r.village) !== villageFilter) return false;
      if (bankFilter !== 'ALL' && r.bankName !== bankFilter) return false;
      if (panStatusFilter !== 'ALL') {
        const st = Array.isArray(r.panVerificationStatus) ? r.panVerificationStatus : [];
        if (!st.includes(panStatusFilter as PanVerificationStatus)) return false;
      }
      if (!q) return true;
      return [
        r.beneficiaryUniqueId,
        r.beneficiaryName,
        r.fatherHusbandName,
        r.aadhaarNo,
        r.mobileNo,
        r.panNumber,
        r.bankName,
        r.branchName,
        r.ifscCode,
        r.accountNumber,
        r.organizationName,
        r.projectName,
        r.stateName,
        r.districtName,
        r.tehsilName,
        r.blockName,
        r.clusterName,
        r.gramPanchayat,
        r.villageName,
        ...(Array.isArray(r.panVerificationStatus) ? r.panVerificationStatus : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    enrichedRecords,
    orgFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    blockFilter,
    villageFilter,
    bankFilter,
    panStatusFilter,
    searchQuery,
  ]);

  const handleExport = () => {
    const rows = filteredRecords.map((r, idx) => ({
      'Sr. No.': idx + 1,
      Organization: r.organizationName || '',
      Project: r.projectName || '',
      State: r.stateName || '',
      District: r.districtName || '',
      Tehsil: r.tehsilName || '',
      Block: r.blockName || '',
      Cluster: r.clusterName || '',
      'Gram Panchayat': r.gramPanchayat || '',
      Village: r.villageName || r.village || '',
      'Unique ID': r.beneficiaryUniqueId || '',
      'Beneficiary Name': r.beneficiaryName || '',
      'Father / Husband Name': r.fatherHusbandName || '',
      'Aadhaar Number': r.aadhaarNo || '',
      'Mobile Number': r.mobileNo || '',
      'PAN Number': r.panNumber || '',
      'PAN Verification Status': Array.isArray(r.panVerificationStatus)
        ? r.panVerificationStatus.join(', ')
        : '',
      'Name of the Bank': r.bankName || '',
      'Branch Name': r.branchName || '',
      'IFS Code': r.ifscCode || '',
      'Account Number': r.accountNumber || '',
      'Aadhaar Attachment': parseTempFormAttachment(r.aadhaarAttachment)?.name || '',
      'PAN Attachment': parseTempFormAttachment(r.panAttachment)?.name || '',
      'Bank Passbook Attachment': parseTempFormAttachment(r.bankPassbookAttachment)?.name || '',
      Remarks: r.remarks || '',
    }));
    onExportCSV(rows, 'Finance_Beneficiary_Accounts');
  };

  const viewingEnriched = useMemo(() => {
    if (!viewingRecord) return null;
    return enrichedRecords.find((r) => r.id === viewingRecord.id) || viewingRecord;
  }, [viewingRecord, enrichedRecords]);

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';

  return (
    <div className="space-y-6">
      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Accounts</span>
            <CreditCard className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
            {kpis.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis.masterLinked} linked with Beneficiary Register
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>PAN Verified / Active</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-emerald-700 tabular-nums">
            {kpis.verified}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Ready for DBT / transfer</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Pending / Attention</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-amber-700 tabular-nums">
            {kpis.attention}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Pending, Invalid or Mismatch</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Banks Covered</span>
            <Landmark className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-indigo-700 tabular-nums">
            {kpis.banks}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Distinct banks in register</div>
        </div>
      </div>

      {/* ENTRY FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-[#C6D9FC] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId
                    ? 'Edit Beneficiary Account Details'
                    : 'Beneficiary Account — PAN & Bank Details Entry'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  Linked with Organizations, Projects &amp; Geographic Hierarchy and Beneficiary Register Entries
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={() => resetForm(false)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Organization, Project & Geographic Hierarchy */}
            <div className="space-y-3">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                1. Registered Organization, Project &amp; Geographic Hierarchy
              </h5>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={setGeo}
                showVillage
                showGramPanchayat
              />
            </div>

            {/* 2. Linked Beneficiary Register Entry */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-xs font-bold text-emerald-950">
                    2. Link Beneficiary Register Entry (Unique ID, Beneficiary Name, Father / Husband Name, Aadhaar &amp; Mobile)
                  </span>
                </div>
                <div className="w-full sm:w-80">
                  <select
                    value={beneficiaryUniqueId}
                    onChange={(e) => {
                      const chosenId = e.target.value;
                      if (!chosenId) {
                        clearLinkedBeneficiary();
                        return;
                      }
                      const matched = beneficiaryByUniqueId.get(chosenId.trim().toLowerCase());
                      if (matched) handleSelectBeneficiary(matched);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
                  >
                    <option value="">
                      -- Quick Select Beneficiary ({scopedBeneficiariesForDropdown.length}) --
                    </option>
                    {scopedBeneficiariesForDropdown.map((b) => (
                      <option key={b.id} value={b.uniqueId}>
                        #{b.uniqueId} — {b.name}
                        {b.fatherHusbandName ? ` (S/O, W/O: ${b.fatherHusbandName})` : ''}
                        {b.mobileNo ? ` · ${b.mobileNo}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <BeneficiarySearchSelect
                beneficiaries={beneficiaries}
                onSelect={handleSelectBeneficiary}
                selectedUniqueId={beneficiaryUniqueId}
                selectedName={beneficiaryName}
                onClear={clearLinkedBeneficiary}
                geoFilter={geo}
                label="Search & Link from Beneficiary Register Entries"
                required={false}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {/* Unique ID */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Unique ID</label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={linkedBeneficiary ? linkedBeneficiary.uniqueId : beneficiaryUniqueId}
                    readOnly={Boolean(linkedBeneficiary)}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      const val = e.target.value;
                      setBeneficiaryUniqueId(val);
                      const matched = beneficiaryByUniqueId.get(val.trim().toLowerCase());
                      if (matched) {
                        handleSelectBeneficiary(matched);
                      } else {
                        setBeneficiaryId('');
                      }
                    }}
                    placeholder="Auto-filled Unique ID"
                    className={`${inputCls} font-mono ${
                      linkedBeneficiary ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                    }`}
                  />
                </div>

                {/* Beneficiary Name */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Beneficiary Name <span className="text-rose-500">*</span>
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={linkedBeneficiary ? linkedBeneficiary.name || '' : beneficiaryName}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setBeneficiaryName(e.target.value);
                    }}
                    readOnly={Boolean(linkedBeneficiary)}
                    placeholder="Auto-filled from Register"
                    className={`${inputCls} ${
                      linkedBeneficiary ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                    }`}
                  />
                </div>

                {/* Father / Husband Name */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Father / Husband Name
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={
                      linkedBeneficiary
                        ? linkedBeneficiary.fatherHusbandName || ''
                        : fatherHusbandName
                    }
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      setFatherHusbandName(e.target.value);
                    }}
                    readOnly={Boolean(linkedBeneficiary)}
                    placeholder="Auto-filled from Register"
                    className={`${inputCls} ${
                      linkedBeneficiary ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                    }`}
                  />
                </div>

                {/* Aadhaar Number */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Aadhaar Number
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={linkedBeneficiary ? linkedBeneficiary.aadhaarNo || '' : aadhaarNo}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                      setAadhaarNo(digits);
                    }}
                    readOnly={Boolean(linkedBeneficiary)}
                    placeholder="12-digit Aadhaar No."
                    className={`${inputCls} font-mono ${
                      duplicateMatches.aadhaarDup
                        ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                        : linkedBeneficiary
                          ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                          : aadhaarValid === false
                            ? 'border-amber-400 focus:ring-amber-500'
                            : ''
                    }`}
                  />
                  {duplicateMatches.aadhaarDup ? (
                    <p className="mt-1 text-[10px] text-rose-700 font-semibold flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>
                        Duplicate Aadhaar: already exists for{' '}
                        {formatDupHolder(duplicateMatches.aadhaarDup)}.
                      </span>
                    </p>
                  ) : (
                    aadhaarClean.length > 0 &&
                    aadhaarValid === false && (
                      <p className="mt-0.5 text-[10px] text-amber-700 font-medium">
                        {aadhaarClean.length}/12 digits
                      </p>
                    )
                  )}
                </div>

                {/* Mobile Number */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Mobile Number
                    </label>
                    {linkedBeneficiary && (
                      <span className="text-[10px] font-semibold text-emerald-700">Locked · Register</span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={linkedBeneficiary ? linkedBeneficiary.mobileNo || '' : mobileNo}
                    onChange={(e) => {
                      if (linkedBeneficiary) return;
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setMobileNo(digits);
                    }}
                    readOnly={Boolean(linkedBeneficiary)}
                    placeholder="10-digit Mobile No."
                    className={`${inputCls} font-mono ${
                      linkedBeneficiary
                        ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                        : mobileValid === false
                          ? 'border-amber-400 focus:ring-amber-500'
                          : ''
                    }`}
                  />
                  {mobileClean.length > 0 && mobileValid === false && (
                    <p className="mt-0.5 text-[10px] text-amber-700 font-medium">
                      {mobileClean.length}/10 digits
                    </p>
                  )}
                </div>
              </div>
              {linkedBeneficiary && (
                <p className="text-[11px] font-medium text-emerald-800 bg-emerald-100/70 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                  Beneficiary details are fetched read-only. Update any detail only in the Beneficiary Register.
                </p>
              )}
            </div>

            {/* 3. PAN & Bank Details */}
            <div className="space-y-4">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                3. PAN Verification &amp; Bank Account Details
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>PAN Number</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={panNumber}
                    onChange={(e) => {
                      const cleaned = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 10);
                      setPanNumber(cleaned);
                    }}
                    placeholder="e.g., ABCDE1234F (10 characters)"
                    className={`${inputCls} font-mono uppercase tracking-wider ${
                      duplicateMatches.panDup
                        ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                        : ''
                    }`}
                  />
                  {duplicateMatches.panDup ? (
                    <p className="mt-1 text-[11px] font-semibold text-rose-700 flex items-start gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Duplicate PAN Number: Already registered for{' '}
                        {formatDupHolder(duplicateMatches.panDup)}.
                      </span>
                    </p>
                  ) : (
                    panClean.length > 0 && (
                      <p
                        className={`mt-1 text-[11px] font-medium flex items-center gap-1 ${
                          panValid ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {panValid ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Valid 10-character PAN format ({panClean})</span>
                          </>
                        ) : (
                          <span>
                            Format: 5 letters + 4 digits + 1 letter (e.g., ABCDE1234F) —{' '}
                            {panClean.length}/10
                          </span>
                        )}
                      </p>
                    )
                  )}
                </div>

                {/* Multi-Select PAN Verification Status Dropdown */}
                <div ref={panStatusMenuRef} className="relative">
                  <label className={labelCls}>
                    PAN Verification Status (Multi-Select) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setPanStatusMenuOpen((prev) => !prev)}
                    className="w-full min-h-[36px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs text-left bg-white hover:bg-slate-50 flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      {panVerificationStatus.length === 0 ? (
                        <span className="text-slate-400">-- Select PAN Verification Status --</span>
                      ) : (
                        panVerificationStatus.map((status) => (
                          <span
                            key={status}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${panStatusBadgeClass(
                              status
                            )}`}
                          >
                            <span>{status}</span>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                togglePanStatus(status);
                              }}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter' || ev.key === ' ') {
                                  ev.preventDefault();
                                  ev.stopPropagation();
                                  togglePanStatus(status);
                                }
                              }}
                              className="hover:opacity-75 cursor-pointer"
                              aria-label={`Remove ${status}`}
                            >
                              <X className="w-3 h-3" />
                            </span>
                          </span>
                        ))
                      )}
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </button>

                  {panStatusMenuOpen && (
                    <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                      <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-600">Select one or more statuses</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPanVerificationStatus([...PAN_VERIFICATION_STATUS_OPTIONS])
                            }
                            className="text-blue-700 hover:underline font-semibold"
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={() => setPanVerificationStatus([])}
                            className="text-slate-500 hover:text-rose-600 font-semibold"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="p-1.5 space-y-1">
                        {PAN_VERIFICATION_STATUS_OPTIONS.map((opt) => {
                          const checked = panVerificationStatus.includes(opt);
                          return (
                            <label
                              key={opt}
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition ${
                                checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePanStatus(opt)}
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold border ${panStatusBadgeClass(
                                    opt
                                  )}`}
                                >
                                  {opt}
                                </span>
                              </span>
                              {checked && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Bank Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Name of the Bank Dropdown */}
                <div ref={bankMenuRef} className="relative">
                  <label className={labelCls}>
                    Name of the Bank <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setBankMenuOpen((prev) => !prev)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-left bg-white hover:bg-slate-50 flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <span className="truncate font-medium text-slate-900">
                      {selectedBankOption || '-- Select Bank Name --'}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </button>

                  {selectedBankOption && (
                    <p className="mt-1 text-[11px] text-blue-700 font-medium">
                      Account No. length rule:{' '}
                      <strong>{formatBankAccountLengthRule(activeBankRule)}</strong>
                      {activeBankRule.ifscPrefixes && activeBankRule.ifscPrefixes.length > 0 && (
                        <span> · IFSC prefix: {activeBankRule.ifscPrefixes.join(' / ')}</span>
                      )}
                    </p>
                  )}

                  {bankMenuOpen && (
                    <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                      <div className="p-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <div className="relative flex-1 min-w-0">
                            <input
                              type="text"
                              value={bankSearch}
                              onChange={(e) => setBankSearch(e.target.value)}
                              placeholder="Search bank name or IFSC prefix..."
                              className="w-full pl-3 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                              autoFocus
                            />
                          </div>
                        </div>
                      </div>
                      <div className="max-h-64 overflow-y-auto py-1">
                        {filteredBanks.length === 0 ? (
                          <div className="px-3 py-4 text-center text-xs text-slate-400">
                            No matching bank found. Try &ldquo;Other Bank&rdquo;.
                          </div>
                        ) : (
                          BANK_CATEGORIES.map((category) => {
                            const items = filteredBanks.filter((b) => b.category === category);
                            if (items.length === 0) return null;
                            return (
                              <div key={category} className="mb-1">
                                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50">
                                  {category}
                                </div>
                                {items.map((bank) => {
                                  const isSelected = selectedBankOption === bank.name;
                                  return (
                                    <button
                                      key={bank.name}
                                      type="button"
                                      onClick={() => {
                                        setSelectedBankOption(bank.name);
                                        if (bank.name !== 'Other Bank') {
                                          setCustomBankName('');
                                        }
                                        setBankMenuOpen(false);
                                        setBankSearch('');
                                      }}
                                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition ${
                                        isSelected
                                          ? 'bg-blue-50 text-blue-800 font-bold'
                                          : 'text-slate-800 hover:bg-slate-50'
                                      }`}
                                    >
                                      <span className="truncate">{bank.name}</span>
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                        {formatBankAccountLengthRule(bank)}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {selectedBankOption === 'Other Bank' && (
                    <div className="mt-2">
                      <input
                        type="text"
                        required
                        value={customBankName}
                        onChange={(e) => setCustomBankName(e.target.value)}
                        placeholder="Enter Bank Name"
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>

                {/* Branch Name Input */}
                <div>
                  <label className={labelCls}>
                    Branch Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Enter bank branch name"
                    className={inputCls}
                  />
                </div>

                {/* IFS Code Input */}
                <div>
                  <label className={labelCls}>
                    IFS Code <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={11}
                    value={ifscCode}
                    onChange={(e) => {
                      const cleaned = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 11);
                      setIfscCode(cleaned);
                    }}
                    placeholder="e.g., SBIN0001234 (11 characters)"
                    className={`${inputCls} font-mono uppercase tracking-wider`}
                  />
                  {ifscClean.length > 0 && (
                    <p
                      className={`mt-1 text-[11px] font-medium flex items-center gap-1 ${
                        ifscValid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {ifscValid ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Valid 11-character IFS Code</span>
                        </>
                      ) : (
                        <span>
                          Format: 4 letters + 0 + 6 alphanumeric ({ifscClean.length}/11)
                        </span>
                      )}
                    </p>
                  )}
                  {ifscPrefixHintMismatch && (
                    <p className="mt-0.5 text-[11px] text-amber-700">
                      Note: Selected bank typically uses IFSC starting with{' '}
                      <strong>{activeBankRule.ifscPrefixes?.join(' / ')}</strong>. Please
                      double-check.
                    </p>
                  )}
                </div>
              </div>

              {/* Account Number with Bank Length Validation + Confirm + Remarks */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Account Number <span className="text-rose-500">*</span>
                    </label>
                    {selectedBankOption && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          accountValidation?.valid
                            ? 'bg-emerald-50 text-emerald-700'
                            : accountNumber.length > 0
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {accountNumber.replace(/\D/g, '').length} /{' '}
                        {activeBankRule.minLength === activeBankRule.maxLength
                          ? activeBankRule.minLength
                          : `${activeBankRule.minLength}–${activeBankRule.maxLength}`}{' '}
                        digits
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={18}
                    value={accountNumber}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 18);
                      setAccountNumber(digitsOnly);
                    }}
                    placeholder={
                      selectedBankOption
                        ? `Enter ${formatBankAccountLengthRule(activeBankRule)} account number`
                        : 'Select bank first, then enter account number'
                    }
                    className={`${inputCls} font-mono tracking-wide ${
                      duplicateMatches.accountDup || (accountValidation && !accountValidation.valid)
                        ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                        : accountValidation?.valid
                          ? 'border-emerald-400 focus:ring-emerald-500'
                          : ''
                    }`}
                  />
                  {duplicateMatches.accountDup ? (
                    <p className="mt-1 text-[11px] font-semibold text-rose-700 flex items-start gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Duplicate Account Number: Already registered for{' '}
                        {formatDupHolder(duplicateMatches.accountDup)}.
                      </span>
                    </p>
                  ) : (
                    accountValidation && (
                      <p
                        className={`mt-1 text-[11px] font-medium flex items-center gap-1 ${
                          accountValidation.valid ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {accountValidation.valid ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Valid account number length for {activeBankRule.name}</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{accountValidation.error}</span>
                          </>
                        )}
                      </p>
                    )
                  )}
                </div>

                <div>
                  <label className={labelCls}>Confirm Account Number</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={18}
                    value={confirmAccountNumber}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 18);
                      setConfirmAccountNumber(digitsOnly);
                    }}
                    placeholder="Re-enter account number to verify"
                    className={`${inputCls} font-mono tracking-wide`}
                  />
                  {confirmAccountNumber.length > 0 && (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        confirmAccountNumber === accountNumber
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }`}
                    >
                      {confirmAccountNumber === accountNumber
                        ? 'Account numbers match.'
                        : 'Account numbers do not match.'}
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Remarks (Optional)</label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Any passbook / KYC note"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* 4. KYC & Bank Document Attachments (PDF, JPG, PNG) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  4. KYC &amp; Bank Proof Attachments (PDF, JPG, PNG)
                </h5>
                <span className="text-[11px] text-slate-500 font-medium">
                  Allowed formats: PDF, JPG, PNG (Max 5 MB each)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(
                  [
                    {
                      key: 'aadhaar' as const,
                      label: 'Aadhaar Number — Attachment',
                      hint: 'Upload Aadhaar Card copy (PDF, JPG, PNG)',
                      file: aadhaarAttachment,
                      inputRef: aadhaarInputRef,
                      onClear: () => setAadhaarAttachment(null),
                    },
                    {
                      key: 'pan' as const,
                      label: 'PAN Number — Attachment',
                      hint: 'Upload PAN Card copy (PDF, JPG, PNG)',
                      file: panAttachment,
                      inputRef: panInputRef,
                      onClear: () => setPanAttachment(null),
                    },
                    {
                      key: 'passbook' as const,
                      label: 'Bank Passbook — Attachment',
                      hint: 'Upload Bank Passbook / Cancelled Cheque (PDF, JPG, PNG)',
                      file: bankPassbookAttachment,
                      inputRef: passbookInputRef,
                      onClear: () => setBankPassbookAttachment(null),
                    },
                  ] as const
                ).map((slot) => {
                  const isBusy = uploadingAttachment === slot.key;
                  const errMsg = attachmentErrors[slot.key];
                  return (
                    <div
                      key={slot.key}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {slot.label}
                        </label>
                        <p className="text-[11px] text-slate-500 mt-0.5">{slot.hint}</p>
                      </div>

                      <input
                        ref={slot.inputRef}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        onChange={(ev) => handleAttachmentUpload(slot.key, slot.label, ev)}
                        className="hidden"
                      />

                      <div className="space-y-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => slot.inputRef.current?.click()}
                          className="w-full px-3 py-2 bg-white hover:bg-blue-50 border border-slate-300 hover:border-blue-300 text-slate-800 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                        >
                          <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>
                            {isBusy
                              ? 'Processing...'
                              : slot.file
                                ? 'Replace File (PDF / JPG / PNG)'
                                : 'Upload PDF / JPG / PNG'}
                          </span>
                        </button>

                        {slot.file && (
                          <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span
                                className="text-[11px] font-semibold text-emerald-900 truncate flex-1"
                                title={slot.file.name}
                              >
                                {slot.file.name}
                              </span>
                              {slot.file.size > 0 && (
                                <span className="text-[10px] text-emerald-700 font-mono shrink-0">
                                  {formatFileSize(slot.file.size)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewAttachment({ label: slot.label, file: slot.file! })
                                  }
                                  className="text-[11px] text-blue-700 hover:underline font-semibold inline-flex items-center gap-1"
                                >
                                  <Eye className="w-3 h-3" />
                                  Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadTempFormAttachment(slot.file!)}
                                  className="text-[11px] text-slate-700 hover:underline font-semibold inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" />
                                  Download
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={slot.onClear}
                                className="text-rose-600 hover:text-rose-800 p-0.5 rounded"
                                title={`Remove ${slot.label}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {errMsg && (
                          <p className="text-[11px] text-rose-600 font-medium flex items-start gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>{errMsg}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {hasAnyDuplicate && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  Duplicate entry detected — cannot save while Aadhaar Number, PAN Number, or Bank Account Number matches an existing Beneficiary Account.
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => resetForm(false)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="submit"
                disabled={submitting || hasAnyDuplicate}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Beneficiary Account'
                    : 'Save Beneficiary Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REGISTER TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span>Beneficiary Account Register</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {filteredRecords.length}
                  </span>
                  {canDelete && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200"
                      title="Every deletion requires solving an Arithmetic CAPTCHA to prevent accidental removal"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>CAPTCHA Delete Protected</span>
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Linked with Organizations, Projects &amp; Geographic Hierarchy and Beneficiary Register (Unique ID, Name, Father / Husband Name, Aadhaar &amp; Mobile)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search ID, name, Aadhaar, mobile, PAN, A/C..."
                      className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white w-64 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExport}
                  disabled={filteredRecords.length === 0}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {/* Cascading Organization, Project, Geo Hierarchy, Bank & PAN Status Filters */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Filter className="w-3.5 h-3.5" />
                Filters:
              </span>

              {registerFilterOptions.organizations.length > 0 && (
                <select
                  value={orgFilter}
                  onChange={(e) => {
                    setOrgFilter(e.target.value);
                    setProjectFilter('ALL');
                    setStateFilter('ALL');
                    setDistrictFilter('ALL');
                    setBlockFilter('ALL');
                    setVillageFilter('ALL');
                  }}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[160px]"
                >
                  <option value="ALL">All Organizations</option>
                  {registerFilterOptions.organizations.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}

              {registerFilterOptions.projects.length > 0 && (
                <select
                  value={projectFilter}
                  onChange={(e) => {
                    setProjectFilter(e.target.value);
                    setStateFilter('ALL');
                    setDistrictFilter('ALL');
                    setBlockFilter('ALL');
                    setVillageFilter('ALL');
                  }}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[160px]"
                >
                  <option value="ALL">All Projects</option>
                  {registerFilterOptions.projects.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              )}

              {registerFilterOptions.states.length > 0 && (
                <select
                  value={stateFilter}
                  onChange={(e) => {
                    setStateFilter(e.target.value);
                    setDistrictFilter('ALL');
                    setBlockFilter('ALL');
                    setVillageFilter('ALL');
                  }}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[140px]"
                >
                  <option value="ALL">All States</option>
                  {registerFilterOptions.states.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}

              {registerFilterOptions.districts.length > 0 && (
                <select
                  value={districtFilter}
                  onChange={(e) => {
                    setDistrictFilter(e.target.value);
                    setBlockFilter('ALL');
                    setVillageFilter('ALL');
                  }}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[140px]"
                >
                  <option value="ALL">All Districts</option>
                  {registerFilterOptions.districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}

              {registerFilterOptions.blocks.length > 0 && (
                <select
                  value={blockFilter}
                  onChange={(e) => {
                    setBlockFilter(e.target.value);
                    setVillageFilter('ALL');
                  }}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[140px]"
                >
                  <option value="ALL">All Blocks</option>
                  {registerFilterOptions.blocks.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}

              {registerFilterOptions.villages.length > 0 && (
                <select
                  value={villageFilter}
                  onChange={(e) => setVillageFilter(e.target.value)}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[140px]"
                >
                  <option value="ALL">All Villages</option>
                  {registerFilterOptions.villages.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={bankFilter}
                onChange={(e) => setBankFilter(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[160px]"
              >
                <option value="ALL">All Banks</option>
                {registerFilterOptions.banks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                value={panStatusFilter}
                onChange={(e) => setPanStatusFilter(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700"
              >
                <option value="ALL">All PAN Statuses</option>
                {PAN_VERIFICATION_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              {hasActiveRegisterFilters && (
                <button
                  type="button"
                  onClick={resetRegisterFilters}
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-2.5 px-3 font-bold">Beneficiary &amp; KYC Details</th>
                  <th className="py-2.5 px-3 font-bold">Org / Project &amp; Geography</th>
                  <th className="py-2.5 px-3 font-bold">PAN &amp; Status</th>
                  <th className="py-2.5 px-3 font-bold">Bank &amp; Branch</th>
                  <th className="py-2.5 px-3 font-bold">IFSC &amp; Account No.</th>
                  <th className="py-2.5 px-3 font-bold">Documents</th>
                  <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No beneficiary account records match the current view. Add a new beneficiary bank account above.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => {
                    const statuses = Array.isArray(r.panVerificationStatus)
                      ? r.panVerificationStatus
                      : [];
                    const geoLine = [
                      r.villageName || r.village,
                      r.gramPanchayat ? `GP: ${r.gramPanchayat}` : '',
                      r.blockName,
                      r.districtName,
                      r.stateName,
                    ]
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* Beneficiary Register Linked Details */}
                        <td className="py-2.5 px-3 align-top min-w-[230px]">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{r.beneficiaryName || '—'}</span>
                            {r.beneficiaryUniqueId && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                #{r.beneficiaryUniqueId}
                              </span>
                            )}
                          </div>
                          {r.fatherHusbandName && (
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              S/O, W/O: <span className="font-medium">{r.fatherHusbandName}</span>
                            </div>
                          )}
                          {(r.aadhaarNo || r.mobileNo) && (
                            <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono">
                              {r.aadhaarNo && (
                                <span title="Aadhaar Number">
                                  UID: {formatAadhaarDisplay(r.aadhaarNo)}
                                </span>
                              )}
                              {r.mobileNo && (
                                <span
                                  className="inline-flex items-center gap-0.5"
                                  title="Mobile Number"
                                >
                                  <Phone className="w-2.5 h-2.5 text-slate-400" />
                                  {r.mobileNo}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Organization / Project / Geo Hierarchy */}
                        <td className="py-2.5 px-3 align-top min-w-[200px]">
                          {(r.organizationName || r.projectName) && (
                            <div className="text-[11px] font-semibold text-slate-800">
                              {[r.organizationName, r.projectName].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {geoLine ? (
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-start gap-1">
                              <MapPin className="w-3 h-3 text-blue-500 shrink-0 mt-0.5" />
                              <span>{geoLine}</span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>

                        {/* PAN & Multi-Status */}
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {r.panNumber || '—'}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {statuses.length === 0 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              statuses.map((st) => (
                                <span
                                  key={st}
                                  className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${panStatusBadgeClass(
                                    st
                                  )}`}
                                >
                                  {st}
                                </span>
                              ))
                            )}
                          </div>
                        </td>

                        {/* Bank & Branch */}
                        <td className="py-2.5 px-3 align-top min-w-[160px]">
                          <div className="font-semibold text-slate-900">{r.bankName}</div>
                          <div className="text-[11px] text-slate-500">{r.branchName}</div>
                        </td>

                        {/* IFSC & Account Number */}
                        <td className="py-2.5 px-3 align-top whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900">
                            {r.accountNumber}
                          </div>
                          <div className="text-[11px] font-mono font-semibold text-indigo-700 mt-0.5">
                            {r.ifscCode}
                          </div>
                        </td>

                        {/* KYC & Bank Documents */}
                        <td className="py-2.5 px-3 align-top">
                          {(() => {
                            const docs = [
                              {
                                short: 'Aadhaar',
                                label: 'Aadhaar Attachment',
                                file: parseTempFormAttachment(r.aadhaarAttachment),
                              },
                              {
                                short: 'PAN',
                                label: 'PAN Attachment',
                                file: parseTempFormAttachment(r.panAttachment),
                              },
                              {
                                short: 'Passbook',
                                label: 'Bank Passbook Attachment',
                                file: parseTempFormAttachment(r.bankPassbookAttachment),
                              },
                            ].filter((d) => Boolean(d.file));
                            if (docs.length === 0) {
                              return <span className="text-[11px] text-slate-400">—</span>;
                            }
                            return (
                              <div className="flex flex-wrap gap-1">
                                {docs.map((doc) => (
                                  <button
                                    key={doc.short}
                                    type="button"
                                    onClick={() =>
                                      setPreviewAttachment({ label: doc.label, file: doc.file! })
                                    }
                                    title={`Preview ${doc.label}: ${doc.file!.name}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold whitespace-nowrap"
                                  >
                                    <Paperclip className="w-2.5 h-2.5 shrink-0" />
                                    <span>{doc.short}</span>
                                  </button>
                                ))}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(r)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                              title="View Account Details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {!hideEntryForm && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(r)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                title="Edit Account"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(r)}
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                                title="Delete Account (Arithmetic CAPTCHA Protected)"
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

      {/* VIEW DETAILS MODAL */}
      {viewingEnriched && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#C6D9FC] border-b border-[#8AAEF7] flex items-center justify-between shrink-0">
              <h4 className="text-sm font-bold text-slate-900">
                Beneficiary Account Details — {viewingEnriched.beneficiaryName}
              </h4>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1 rounded-lg text-slate-700 hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Organization, Project & Geo Hierarchy */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800 mb-2">
                  Organization, Project &amp; Geographic Hierarchy
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Organization</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.organizationName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Project</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.projectName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">State</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.stateName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">District</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.districtName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Tehsil</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.tehsilName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Block</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.blockName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Cluster</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.clusterName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Gram Panchayat
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.gramPanchayat || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Village</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.villageName || viewingEnriched.village || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Linked Beneficiary Register Entry */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-2">
                  Beneficiary Register Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Unique ID</div>
                    <div className="mt-0.5 font-mono font-bold text-emerald-900">
                      {viewingEnriched.beneficiaryUniqueId || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Beneficiary Name
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.beneficiaryName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Father / Husband Name
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.fatherHusbandName || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Aadhaar Number
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-900">
                      {formatAadhaarDisplay(viewingEnriched.aadhaarNo)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Mobile Number
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-900">
                      {viewingEnriched.mobileNo || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* PAN & Bank Details */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 mb-2">
                  PAN &amp; Bank Account Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">PAN Number</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900">
                      {viewingEnriched.panNumber || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      PAN Verification Status
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {(viewingEnriched.panVerificationStatus || []).map((st) => (
                        <span
                          key={st}
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold border ${panStatusBadgeClass(
                            st
                          )}`}
                        >
                          {st}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Name of the Bank
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.bankName}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Branch Name
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {viewingEnriched.branchName}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">IFS Code</div>
                    <div className="mt-0.5 font-mono font-bold text-indigo-700">
                      {viewingEnriched.ifscCode}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Account Number
                    </div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900">
                      {viewingEnriched.accountNumber}
                    </div>
                  </div>
                  {viewingEnriched.remarks && (
                    <div className="sm:col-span-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Remarks</div>
                      <div className="mt-0.5 text-slate-800">{viewingEnriched.remarks}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* KYC & Bank Document Attachments */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800 mb-2">
                  KYC &amp; Bank Proof Attachments (PDF / JPG / PNG)
                </div>
                <div className="space-y-2">
                  {[
                    {
                      label: 'Aadhaar Number — Attachment',
                      file: parseTempFormAttachment(viewingEnriched.aadhaarAttachment),
                    },
                    {
                      label: 'PAN Number — Attachment',
                      file: parseTempFormAttachment(viewingEnriched.panAttachment),
                    },
                    {
                      label: 'Bank Passbook — Attachment',
                      file: parseTempFormAttachment(viewingEnriched.bankPassbookAttachment),
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip
                          className={`w-4 h-4 shrink-0 ${
                            item.file ? 'text-blue-600' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-slate-500">
                            {item.label}
                          </div>
                          {item.file ? (
                            <div className="font-semibold text-slate-900 truncate">
                              {item.file.name}
                              {item.file.size > 0 && (
                                <span className="ml-1.5 text-[10px] font-mono text-slate-500">
                                  ({formatFileSize(item.file.size)})
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400">Not uploaded</div>
                          )}
                        </div>
                      </div>
                      {item.file && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAttachment({ label: item.label, file: item.file! })
                            }
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadTempFormAttachment(item.file!)}
                            className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
              {canDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingEnriched;
                    setViewingRecord(null);
                    setDeleteTarget(target);
                  }}
                  className="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete (CAPTCHA)</span>
                  <CaptchaLockIndicator />
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ATTACHMENT PREVIEW MODAL */}
      {previewAttachment && (
        <div className="fixed inset-0 z-[55] bg-slate-900/70 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 truncate">
                {previewAttachment.label} — {previewAttachment.file.name}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadTempFormAttachment(previewAttachment.file)}
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="p-1 text-slate-600 hover:bg-slate-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-slate-50 min-h-[360px]">
              {previewAttachment.file.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewAttachment.file.dataUrl}
                  title={previewAttachment.file.name}
                  className="w-full h-[70vh] rounded border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={previewAttachment.file.dataUrl}
                  alt={previewAttachment.file.name}
                  className="max-w-full max-h-[70vh] object-contain rounded border border-slate-200 shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ARITHMETIC CAPTCHA DELETE MODAL */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Confirm Beneficiary Account Deletion"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.beneficiaryName}${
                deleteTarget.beneficiaryUniqueId ? ` (ID #${deleteTarget.beneficiaryUniqueId})` : ''
              } — ${deleteTarget.bankName}`
            : ''
        }
        itemSublabel={
          deleteTarget
            ? [
                `A/C: ${deleteTarget.accountNumber}`,
                `IFSC: ${deleteTarget.ifscCode}`,
                deleteTarget.panNumber ? `PAN: ${deleteTarget.panNumber}` : '',
                deleteTarget.fatherHusbandName
                  ? `S/O, W/O: ${deleteTarget.fatherHusbandName}`
                  : '',
              ]
                .filter(Boolean)
                .join(' | ')
            : undefined
        }
        warningMessage="This will permanently delete the beneficiary's bank account and PAN verification record from the Beneficiary Account Register. Solve the arithmetic CAPTCHA below to confirm deletion."
        confirmButtonLabel="Delete Permanently"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
