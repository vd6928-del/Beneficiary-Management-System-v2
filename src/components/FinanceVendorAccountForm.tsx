/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FinanceVendorAccountRecord } from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  ALL_DISTRICTS_SCOPE_VALUE,
  ALL_PROJECTS_SCOPE_ID,
  ALL_PROJECTS_SCOPE_LABEL,
  ALL_STATES_SCOPE_VALUE,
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
  validateAccountNumberForBank,
} from '../data/indianBanks';
import { DISTRICTS_BY_STATE, INDIA_STATES_AND_UTS } from '../data/indiaLocations';
import {
  buildVendorUniqueId,
  COMMON_TDS_SECTION_RATES,
  EMAIL_REGEX,
  generateVendorAlnumToken6,
  GST_REGISTRATION_STATUS_OPTIONS,
  isGstinDisabledForStatus,
  isGstinMandatoryForStatus,
  MSME_ENTERPRISE_TYPE_OPTIONS,
  MSME_MAJOR_ACTIVITY_OPTIONS,
  PIN_CODE_REGEX,
  TDS_APPLICABLE_OPTIONS,
  validateGstinForStatus,
  VENDOR_ACCOUNT_TYPE_OPTIONS,
  VENDOR_CONSTITUTION_OPTIONS,
  VENDOR_STATUS_OPTIONS,
  VENDOR_TYPE_OPTIONS,
} from '../data/vendorOptions';
import {
  downloadTempFormAttachment,
  formatFileSize,
  parseTempFormAttachment,
  readAndOptimizePhotoFile,
  readDocumentAttachmentFile,
  serializeTempFormAttachment,
  type TempFormAttachmentPayload,
} from '../utils/tempFormAttachments';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit2,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  Landmark,
  MapPin,
  Paperclip,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface FinanceVendorAccountFormProps {
  records: FinanceVendorAccountRecord[];
  onAdd: (record: FinanceVendorAccountRecord) => void | Promise<void>;
  onUpdate: (record: FinanceVendorAccountRecord) => void | Promise<void>;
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

const ALLOWED_PROOF_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const ALLOWED_PROOF_EXT_RE = /\.(pdf|jpg|jpeg|png)$/i;

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Inactive':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Blacklisted':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function gstBadgeClass(status: string): string {
  if (status === 'Registered (Regular)') return 'bg-blue-50 text-blue-700 border-blue-200';
  if (status === 'Composition') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (status === 'UIN Holder') return 'bg-violet-50 text-violet-700 border-violet-200';
  if (status === 'Exempt') return 'bg-teal-50 text-teal-700 border-teal-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export default function FinanceVendorAccountForm({
  records,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: FinanceVendorAccountFormProps) {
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

  // Unique ID token (6-char alphanumeric) & saved ID when editing
  const [uniqueIdToken6, setUniqueIdToken6] = useState<string>(() => generateVendorAlnumToken6());
  const [lockedEditUniqueId, setLockedEditUniqueId] = useState<string>('');

  // Section 1: Identity & Classification
  const [vendorType, setVendorType] = useState<string>('Supplier');
  const [constitutionType, setConstitutionType] = useState<string>('Proprietorship');
  const [contactPersonName, setContactPersonName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive' | 'Blacklisted'>('Active');

  // Section 2: Address & Contact
  const [vendorState, setVendorState] = useState('Madhya Pradesh');
  const [vendorDistrict, setVendorDistrict] = useState('');
  const [customDistrict, setCustomDistrict] = useState('');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [alternateMobileNo, setAlternateMobileNo] = useState('');
  const [emailId, setEmailId] = useState('');

  // Section 3: Statutory / Tax / MSME
  const [tdsApplicable, setTdsApplicable] = useState<'Yes' | 'No'>('No');
  const [lowerNilTdsCertNo, setLowerNilTdsCertNo] = useState('');
  const [tdsSectionRate, setTdsSectionRate] = useState('');
  const [gstRegistrationStatus, setGstRegistrationStatus] = useState<string>('Unregistered');
  const [gstinUin, setGstinUin] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [msmeUdyamNo, setMsmeUdyamNo] = useState('');
  const [msmeEnterpriseType, setMsmeEnterpriseType] = useState<string>('Not Applicable');
  const [msmeMajorActivity, setMsmeMajorActivity] = useState<string>('Not Applicable');

  // Section 4: Bank Details & Proof
  const [accountType, setAccountType] = useState<string>('Current');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [selectedBankOption, setSelectedBankOption] = useState('');
  const [customBankName, setCustomBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  // UI-ONLY FIELD — never sent in API payload
  const [confirmBankAccountNumber, setConfirmBankAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [remarks, setRemarks] = useState('');
  const [bankProofAttachment, setBankProofAttachment] = useState<TempFormAttachmentPayload | null>(
    null
  );
  const [proofUploading, setProofUploading] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  // Bank dropdown state
  const [bankMenuOpen, setBankMenuOpen] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const bankMenuRef = useRef<HTMLDivElement | null>(null);

  // Register filters
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorTypeFilter, setVendorTypeFilter] = useState('ALL');
  const [gstFilter, setGstFilter] = useState('ALL');
  const [tdsFilter, setTdsFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modals
  const [viewingRecord, setViewingRecord] = useState<FinanceVendorAccountRecord | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<TempFormAttachmentPayload | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<FinanceVendorAccountRecord | null>(null);

  useEffect(() => {
    if (!editingId) {
      setGeo((prev) => {
        const resolved = resolveGeoSelection({
          ...prev,
          projectId: prev.projectId === ALL_PROJECTS_SCOPE_ID ? '' : prev.projectId,
          projectName: prev.projectId === ALL_PROJECTS_SCOPE_ID ? '' : prev.projectName,
        });
        return {
          ...resolved,
          projectId:
            prev.projectId === ALL_PROJECTS_SCOPE_ID ? ALL_PROJECTS_SCOPE_ID : resolved.projectId,
          projectName:
            prev.projectId === ALL_PROJECTS_SCOPE_ID
              ? ALL_PROJECTS_SCOPE_LABEL
              : resolved.projectName,
          stateName:
            prev.stateName === ALL_STATES_SCOPE_VALUE ? ALL_STATES_SCOPE_VALUE : resolved.stateName,
          districtName:
            prev.districtName === ALL_DISTRICTS_SCOPE_VALUE
              ? ALL_DISTRICTS_SCOPE_VALUE
              : resolved.districtName,
        };
      });
    }
  }, [activeOrganization?.id, activeProject?.id, editingId, resolveGeoSelection]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (bankMenuRef.current && !bankMenuRef.current.contains(e.target as Node)) {
        setBankMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Auto-computed Unique ID: VND-<STATE>-<VENDOR>-<6ALNUM>
  const computedUniqueId = useMemo(() => {
    if (editingId && lockedEditUniqueId) {
      return lockedEditUniqueId;
    }
    return buildVendorUniqueId(tradeName.trim() || legalName.trim(), vendorState, uniqueIdToken6);
  }, [editingId, lockedEditUniqueId, tradeName, legalName, vendorState, uniqueIdToken6]);

  const districtsForSelectedState = useMemo(() => {
    return DISTRICTS_BY_STATE[vendorState] || [];
  }, [vendorState]);

  const effectiveDistrict =
    vendorDistrict === '__OTHER__' ? customDistrict.trim() : vendorDistrict;

  const gstMandatory = isGstinMandatoryForStatus(gstRegistrationStatus);
  const gstDisabled = isGstinDisabledForStatus(gstRegistrationStatus);

  // Clear GSTIN when status becomes Unregistered / Exempt
  useEffect(() => {
    if (gstDisabled && gstinUin) {
      setGstinUin('');
    }
  }, [gstDisabled, gstinUin]);

  // Clear TDS sub-fields when TDS Applicable = No
  useEffect(() => {
    if (tdsApplicable === 'No') {
      if (lowerNilTdsCertNo) setLowerNilTdsCertNo('');
      if (tdsSectionRate) setTdsSectionRate('');
    }
  }, [tdsApplicable, lowerNilTdsCertNo, tdsSectionRate]);

  const gstCheck = useMemo(
    () => validateGstinForStatus(gstinUin, gstRegistrationStatus),
    [gstinUin, gstRegistrationStatus]
  );

  const effectiveBankName =
    selectedBankOption === 'Other Bank' ? customBankName.trim() : selectedBankOption;

  const activeBankRule = useMemo(
    () => getBankRuleByName(selectedBankOption || effectiveBankName),
    [selectedBankOption, effectiveBankName]
  );

  const accountValidation = useMemo(() => {
    if (!bankAccountNumber.trim()) return null;
    return validateAccountNumberForBank(
      bankAccountNumber,
      selectedBankOption === 'Other Bank' ? 'Other Bank' : effectiveBankName
    );
  }, [bankAccountNumber, selectedBankOption, effectiveBankName]);

  const panClean = panNumber.trim().toUpperCase();
  const panValid = panClean.length === 0 ? null : PAN_REGEX.test(panClean);

  const aadhaarClean = aadhaarNo.replace(/\D/g, '');
  const bankAccountDigitsClean = bankAccountNumber.replace(/\D/g, '');

  const ifscClean = ifscCode.trim().toUpperCase();
  const ifscValid = ifscClean.length === 0 ? null : IFSC_REGEX.test(ifscClean);

  // Live duplicate detection across PAN Number, Aadhaar Number & Bank Account Number
  const duplicateMatches = useMemo(() => {
    let panDup: FinanceVendorAccountRecord | null = null;
    let aadhaarDup: FinanceVendorAccountRecord | null = null;
    let accountDup: FinanceVendorAccountRecord | null = null;

    for (const r of records) {
      if (editingId && r.id === editingId) continue;

      if (!panDup && panClean) {
        const recPan = String(r.panNumber || '').trim().toUpperCase();
        if (recPan && recPan === panClean) {
          panDup = r;
        }
      }

      if (!aadhaarDup && aadhaarClean) {
        const recAadhaar = String(r.aadhaarNo || '').replace(/\D/g, '');
        if (recAadhaar && recAadhaar === aadhaarClean) {
          aadhaarDup = r;
        }
      }

      if (!accountDup && bankAccountDigitsClean) {
        const recAccount = String(r.bankAccountNumber || '').replace(/\D/g, '');
        if (recAccount && recAccount === bankAccountDigitsClean) {
          accountDup = r;
        }
      }

      if (panDup && aadhaarDup && accountDup) break;
    }

    return { panDup, aadhaarDup, accountDup };
  }, [records, editingId, panClean, aadhaarClean, bankAccountDigitsClean]);

  const hasAnyDuplicate = Boolean(
    duplicateMatches.panDup || duplicateMatches.aadhaarDup || duplicateMatches.accountDup
  );

  const formatDupVendor = (rec: FinanceVendorAccountRecord): string => {
    const name = rec.tradeName?.trim() || rec.legalName?.trim() || 'another vendor';
    const uid = rec.uniqueId?.trim() || '';
    return uid ? `${name} (#${uid})` : name;
  };

  const ifscPrefixHintMismatch = useMemo(() => {
    if (!ifscValid || !activeBankRule.ifscPrefixes || activeBankRule.ifscPrefixes.length === 0) {
      return false;
    }
    return !activeBankRule.ifscPrefixes.includes(ifscClean.slice(0, 4));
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

  const handleBankProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProofError(null);

    const mime = (file.type || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isJpgPng =
      mime === 'image/jpeg' || mime === 'image/png' || /\.(jpg|jpeg|png)$/i.test(file.name);

    if ((!ALLOWED_PROOF_MIMES.has(mime) && !ALLOWED_PROOF_EXT_RE.test(file.name)) || (!isPdf && !isJpgPng)) {
      setProofError('Only PDF, JPG, or PNG files are allowed for Cancelled Cheque / Passbook.');
      return;
    }

    setProofUploading(true);
    try {
      const payload = isPdf
        ? await readDocumentAttachmentFile(file)
        : await readAndOptimizePhotoFile(file);
      if (!ALLOWED_PROOF_MIMES.has(payload.mimeType.toLowerCase())) {
        throw new Error('Only PDF, JPG, or PNG files are supported.');
      }
      setBankProofAttachment(payload);
    } catch (err: any) {
      setProofError(err?.message || 'Unable to process attachment file.');
    } finally {
      setProofUploading(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setLockedEditUniqueId('');
    setUniqueIdToken6(generateVendorAlnumToken6());
    setVendorType('Supplier');
    setConstitutionType('Proprietorship');
    setContactPersonName('');
    setLegalName('');
    setTradeName('');
    setStatus('Active');
    setVendorState('Madhya Pradesh');
    setVendorDistrict('');
    setCustomDistrict('');
    setCity('');
    setPinCode('');
    setFullAddress('');
    setMobileNo('');
    setAlternateMobileNo('');
    setEmailId('');
    setTdsApplicable('No');
    setLowerNilTdsCertNo('');
    setTdsSectionRate('');
    setGstRegistrationStatus('Unregistered');
    setGstinUin('');
    setAadhaarNo('');
    setPanNumber('');
    setMsmeUdyamNo('');
    setMsmeEnterpriseType('Not Applicable');
    setMsmeMajorActivity('Not Applicable');
    setAccountType('Current');
    setAccountHolderName('');
    setSelectedBankOption('');
    setCustomBankName('');
    setBranchName('');
    setBankAccountNumber('');
    setConfirmBankAccountNumber('');
    setIfscCode('');
    setRemarks('');
    setBankProofAttachment(null);
    setProofError(null);
    setFormError(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
  };

  const handleStartEdit = (rec: FinanceVendorAccountRecord) => {
    setEditingId(rec.id);
    setLockedEditUniqueId(rec.uniqueId || '');
    setFormError(null);
    setProofError(null);

    setVendorType(rec.vendorType || 'Supplier');
    setConstitutionType(rec.constitutionType || 'Proprietorship');
    setContactPersonName(rec.contactPersonName || '');
    setLegalName(rec.legalName || '');
    setTradeName(rec.tradeName || '');
    setStatus(rec.status || 'Active');

    const st = rec.vendorState || 'Madhya Pradesh';
    setVendorState(st);
    const knownDistricts = DISTRICTS_BY_STATE[st] || [];
    if (rec.vendorDistrict && knownDistricts.includes(rec.vendorDistrict)) {
      setVendorDistrict(rec.vendorDistrict);
      setCustomDistrict('');
    } else if (rec.vendorDistrict) {
      setVendorDistrict('__OTHER__');
      setCustomDistrict(rec.vendorDistrict);
    } else {
      setVendorDistrict('');
      setCustomDistrict('');
    }

    setCity(rec.city || '');
    setPinCode(rec.pinCode || '');
    setFullAddress(rec.fullAddress || '');
    setMobileNo(rec.mobileNo || '');
    setAlternateMobileNo(rec.alternateMobileNo || '');
    setEmailId(rec.emailId || '');

    setTdsApplicable(rec.tdsApplicable === 'Yes' ? 'Yes' : 'No');
    setLowerNilTdsCertNo(rec.lowerNilTdsCertNo || '');
    setTdsSectionRate(rec.tdsSectionRate || '');
    setGstRegistrationStatus(rec.gstRegistrationStatus || 'Unregistered');
    setGstinUin(rec.gstinUin || '');
    setAadhaarNo(rec.aadhaarNo || '');
    setPanNumber(rec.panNumber || '');
    setMsmeUdyamNo(rec.msmeUdyamNo || '');
    setMsmeEnterpriseType(rec.msmeEnterpriseType || 'Not Applicable');
    setMsmeMajorActivity(rec.msmeMajorActivity || 'Not Applicable');

    setAccountType(rec.accountType || 'Current');
    setAccountHolderName(rec.accountHolderName || '');

    const exactBank = INDIAN_BANKS.find(
      (b) => b.name.toLowerCase() === (rec.bankName || '').trim().toLowerCase()
    );
    if (exactBank) {
      setSelectedBankOption(exactBank.name);
      setCustomBankName('');
    } else if (rec.bankName) {
      setSelectedBankOption('Other Bank');
      setCustomBankName(rec.bankName);
    } else {
      setSelectedBankOption('');
      setCustomBankName('');
    }

    setBranchName(rec.branchName || '');
    setBankAccountNumber(rec.bankAccountNumber || '');
    setConfirmBankAccountNumber(rec.bankAccountNumber || '');
    setIfscCode(rec.ifscCode || '');
    setRemarks(rec.remarks || '');
    setBankProofAttachment(parseTempFormAttachment(rec.bankProofAttachment));

    const resolvedEditGeo = resolveGeoSelection({
      organizationId: rec.organizationId || '',
      organizationName: rec.organizationName || '',
      projectId: rec.projectId === ALL_PROJECTS_SCOPE_ID ? '' : rec.projectId || '',
      projectName: rec.projectId === ALL_PROJECTS_SCOPE_ID ? '' : rec.projectName || '',
      stateName: rec.stateName === ALL_STATES_SCOPE_VALUE ? '' : rec.stateName || '',
      districtName: rec.districtName === ALL_DISTRICTS_SCOPE_VALUE ? '' : rec.districtName || '',
    });
    setGeo({
      ...resolvedEditGeo,
      projectId:
        rec.projectId === ALL_PROJECTS_SCOPE_ID
          ? ALL_PROJECTS_SCOPE_ID
          : resolvedEditGeo.projectId,
      projectName:
        rec.projectId === ALL_PROJECTS_SCOPE_ID
          ? ALL_PROJECTS_SCOPE_LABEL
          : resolvedEditGeo.projectName,
      stateName:
        rec.stateName === ALL_STATES_SCOPE_VALUE
          ? ALL_STATES_SCOPE_VALUE
          : resolvedEditGeo.stateName,
      districtName:
        rec.districtName === ALL_DISTRICTS_SCOPE_VALUE
          ? ALL_DISTRICTS_SCOPE_VALUE
          : resolvedEditGeo.districtName,
    });

    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!legalName.trim()) {
      setFormError('Legal Name is required.');
      return;
    }
    if (!vendorState.trim()) {
      setFormError('State is required.');
      return;
    }
    if (pinCode.trim() && !PIN_CODE_REGEX.test(pinCode.trim())) {
      setFormError('PIN Code must be exactly 6 digits.');
      return;
    }
    if (mobileNo.trim() && !/^\d{10}$/.test(mobileNo.trim())) {
      setFormError('Mobile / Contact No. must be exactly 10 digits.');
      return;
    }
    if (alternateMobileNo.trim() && !/^\d{10}$/.test(alternateMobileNo.trim())) {
      setFormError('Alternate Mobile No. must be exactly 10 digits.');
      return;
    }
    if (emailId.trim() && !EMAIL_REGEX.test(emailId.trim())) {
      setFormError('Please enter a valid Email ID.');
      return;
    }
    if (aadhaarNo.trim() && !/^\d{12}$/.test(aadhaarNo.trim())) {
      setFormError('Aadhaar Number must be exactly 12 digits.');
      return;
    }
    if (panClean && !PAN_REGEX.test(panClean)) {
      setFormError('PAN Number must be 10 characters in valid format (e.g., ABCDE1234F).');
      return;
    }

    // GST rules
    if (!gstCheck.valid) {
      setFormError(gstCheck.error || 'Please enter a valid 15-character GSTIN / UIN.');
      return;
    }

    // Bank rules
    if (!selectedBankOption) {
      setFormError('Please select Bank Name from the dropdown.');
      return;
    }
    if (selectedBankOption === 'Other Bank' && !customBankName.trim()) {
      setFormError('Please enter the custom Bank Name.');
      return;
    }
    if (!branchName.trim()) {
      setFormError('Branch Name is required.');
      return;
    }
    if (!ifscClean || !IFSC_REGEX.test(ifscClean)) {
      setFormError('IFSC Code must be 11 characters in valid format (e.g., SBIN0001234).');
      return;
    }

    const accCheck = validateAccountNumberForBank(
      bankAccountNumber,
      selectedBankOption === 'Other Bank' ? 'Other Bank' : effectiveBankName
    );
    if (!accCheck.valid) {
      setFormError(accCheck.error || 'Please enter a valid Bank Account Number.');
      return;
    }

    // UI-ONLY Confirm Bank Account Number exact match check
    if (accCheck.digits !== confirmBankAccountNumber.replace(/\D/g, '')) {
      setFormError('Bank Account Number and Confirm Bank Account Number must match exactly.');
      return;
    }

    // Prevent duplicate Vendor Account creation on PAN Number, Aadhaar Number & Bank Account Number
    const duplicateReasons: string[] = [];
    if (duplicateMatches.panDup) {
      duplicateReasons.push(
        `PAN Number (${panClean}) is already registered for ${formatDupVendor(duplicateMatches.panDup)}`
      );
    }
    if (duplicateMatches.aadhaarDup) {
      duplicateReasons.push(
        `Aadhaar Number (${aadhaarClean}) is already registered for ${formatDupVendor(duplicateMatches.aadhaarDup)}`
      );
    }
    if (duplicateMatches.accountDup) {
      duplicateReasons.push(
        `Bank Account Number (${accCheck.digits}) is already registered for ${formatDupVendor(duplicateMatches.accountDup)}`
      );
    }
    if (duplicateReasons.length > 0) {
      setFormError(`Duplicate Vendor Account blocked: ${duplicateReasons.join(' · ')}.`);
      return;
    }

    const existing = editingId ? records.find((r) => r.id === editingId) : null;

    const isAllProjectsSelected = geo.projectId === ALL_PROJECTS_SCOPE_ID;

    // Note: confirmBankAccountNumber is intentionally OMITTED from API payload (UI-only field)
    const payload: FinanceVendorAccountRecord = {
      id: editingId || generateId(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      organizationId: geo.organizationId || undefined,
      organizationName: geo.organizationName || undefined,
      projectId: isAllProjectsSelected ? ALL_PROJECTS_SCOPE_ID : geo.projectId || undefined,
      projectName: isAllProjectsSelected ? ALL_PROJECTS_SCOPE_LABEL : geo.projectName || undefined,
      stateName: geo.stateName || vendorState || undefined,
      districtName: geo.districtName || effectiveDistrict || undefined,
      village: '',
      uniqueId: computedUniqueId,
      vendorType,
      constitutionType,
      contactPersonName: contactPersonName.trim(),
      legalName: legalName.trim(),
      tradeName: tradeName.trim(),
      vendorState: vendorState.trim(),
      vendorDistrict: effectiveDistrict,
      city: city.trim(),
      pinCode: pinCode.replace(/\D/g, '').slice(0, 6),
      fullAddress: fullAddress.trim(),
      tdsApplicable,
      lowerNilTdsCertNo: tdsApplicable === 'Yes' ? lowerNilTdsCertNo.trim() : '',
      tdsSectionRate: tdsApplicable === 'Yes' ? tdsSectionRate.trim() : '',
      gstRegistrationStatus,
      gstinUin: gstDisabled ? '' : gstCheck.cleaned,
      mobileNo: mobileNo.replace(/\D/g, '').slice(0, 10),
      alternateMobileNo: alternateMobileNo.replace(/\D/g, '').slice(0, 10),
      emailId: emailId.trim(),
      aadhaarNo: aadhaarNo.replace(/\D/g, '').slice(0, 12),
      panNumber: panClean,
      msmeUdyamNo: msmeUdyamNo.trim().toUpperCase(),
      msmeEnterpriseType,
      msmeMajorActivity,
      accountType,
      accountHolderName: accountHolderName.trim() || legalName.trim(),
      bankName: effectiveBankName,
      branchName: branchName.trim(),
      bankAccountNumber: accCheck.digits,
      ifscCode: ifscClean,
      status,
      remarks: remarks.trim(),
      bankProofAttachment: bankProofAttachment
        ? serializeTempFormAttachment(bankProofAttachment)
        : '',
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdate(payload);
      } else {
        await onAdd(payload);
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save vendor account right now.');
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

  // KPIs & Filters
  const distinctStatesInRegister = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.vendorState).filter(Boolean))).sort();
  }, [records]);

  const kpis = useMemo(() => {
    let active = 0;
    let gstReg = 0;
    let tdsYes = 0;
    let withProof = 0;
    records.forEach((r) => {
      if (r.status === 'Active') active += 1;
      if (isGstinMandatoryForStatus(r.gstRegistrationStatus) && r.gstinUin) gstReg += 1;
      if (r.tdsApplicable === 'Yes') tdsYes += 1;
      if (parseTempFormAttachment(r.bankProofAttachment)) withProof += 1;
    });
    return {
      total: records.length,
      active,
      gstReg,
      tdsYes,
      withProof,
    };
  }, [records]);

  const hasActiveFilters =
    vendorTypeFilter !== 'ALL' ||
    gstFilter !== 'ALL' ||
    tdsFilter !== 'ALL' ||
    stateFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    Boolean(searchQuery.trim());

  const resetFilters = () => {
    setVendorTypeFilter('ALL');
    setGstFilter('ALL');
    setTdsFilter('ALL');
    setStateFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (vendorTypeFilter !== 'ALL' && r.vendorType !== vendorTypeFilter) return false;
      if (gstFilter !== 'ALL' && r.gstRegistrationStatus !== gstFilter) return false;
      if (tdsFilter !== 'ALL' && r.tdsApplicable !== tdsFilter) return false;
      if (stateFilter !== 'ALL' && r.vendorState !== stateFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return [
        r.uniqueId,
        r.legalName,
        r.tradeName,
        r.contactPersonName,
        r.vendorType,
        r.constitutionType,
        r.vendorState,
        r.vendorDistrict,
        r.city,
        r.pinCode,
        r.gstinUin,
        r.panNumber,
        r.aadhaarNo,
        r.mobileNo,
        r.emailId,
        r.msmeUdyamNo,
        r.bankName,
        r.branchName,
        r.bankAccountNumber,
        r.ifscCode,
        r.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [records, vendorTypeFilter, gstFilter, tdsFilter, stateFilter, statusFilter, searchQuery]);

  const handleExport = () => {
    const rows = filteredRecords.map((r, idx) => {
      const proof = parseTempFormAttachment(r.bankProofAttachment);
      return {
        'Sr. No.': idx + 1,
        'Unique ID': r.uniqueId || '',
        'Vendor Type': r.vendorType || '',
        'Constitution / Entity Type': r.constitutionType || '',
        'Legal Name': r.legalName || '',
        'Trade Name': r.tradeName || '',
        'Contact Person Name': r.contactPersonName || '',
        State: r.vendorState || '',
        District: r.vendorDistrict || '',
        City: r.city || '',
        'PIN Code': r.pinCode || '',
        'Full Address / Landmark': r.fullAddress || '',
        'Mobile / Contact No.': r.mobileNo || '',
        'Alternate Mobile No.': r.alternateMobileNo || '',
        'Email ID': r.emailId || '',
        'Aadhaar Number': r.aadhaarNo || '',
        'PAN Number': r.panNumber || '',
        'GST Registration Status': r.gstRegistrationStatus || '',
        'GSTIN / UIN': r.gstinUin || '',
        'TDS Applicable': r.tdsApplicable || 'No',
        'TDS Section / Rate': r.tdsSectionRate || '',
        'Lower / Nil TDS Certificate No.': r.lowerNilTdsCertNo || '',
        'MSME / Udyam Registration No': r.msmeUdyamNo || '',
        'MSME Enterprise Type': r.msmeEnterpriseType || '',
        'MSME Major Activity': r.msmeMajorActivity || '',
        'Account Type': r.accountType || '',
        'Account Holder / Favouring Name': r.accountHolderName || '',
        'Bank Name': r.bankName || '',
        'Branch Name': r.branchName || '',
        'Bank Account Number': r.bankAccountNumber || '',
        'IFSC Code': r.ifscCode || '',
        Status: r.status || '',
        'Bank Proof File': proof ? proof.name : '',
        'Scope Organization': r.organizationName || '',
        'Scope Project':
          r.projectId === ALL_PROJECTS_SCOPE_ID ? ALL_PROJECTS_SCOPE_LABEL : r.projectName || '',
        'Scope State': r.stateName || '',
        'Scope District': r.districtName || '',
        'Remarks / Notes': r.remarks || '',
      };
    });
    onExportCSV(rows, 'Finance_Vendor_Accounts');
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed';
  const labelCls = 'block text-xs font-semibold text-slate-700 mb-1';

  return (
    <div className="space-y-6">
      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Vendors</span>
            <Store className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
            {kpis.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{kpis.active} Active vendor(s)</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>GST Registered</span>
            <FileCheck2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-indigo-700 tabular-nums">
            {kpis.gstReg}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Regular / Composition / UIN</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>TDS Applicable</span>
            <Landmark className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-amber-700 tabular-nums">
            {kpis.tdsYes}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Vendors subject to TDS</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Bank Proof Verified</span>
            <Paperclip className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-emerald-700 tabular-nums">
            {kpis.withProof}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Cancelled Cheque / Passbook attached</div>
        </div>
      </div>

      {/* ENTRY FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-[#C6D9FC] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId
                    ? 'Edit Vendor Account Details'
                    : 'Vendor Accounts — Registration, Tax & Bank Master'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  Auto Unique ID (VND + State + Vendor Name + 6 Alphanumeric), GST/TDS rules, bank account length validation &amp; proof upload
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-6">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Organization & Project Scope */}
            <ProjectGeoLinkSelector
              value={geo}
              onChange={setGeo}
              showTehsil={false}
              showBlock={false}
              showCluster={false}
              showGramPanchayat={false}
              showVillage={false}
              allowScopeAllOptions
              compact
            />

            {/* SECTION 1: Vendor Identity & Classification */}
            <div className="space-y-3.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                1. Vendor Identity &amp; Classification
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Auto Unique ID */}
                <div className="lg:col-span-1">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Unique ID <span className="text-[10px] font-normal text-blue-700">(Auto-Generated)</span>
                    </label>
                    {!editingId && (
                      <button
                        type="button"
                        onClick={() => setUniqueIdToken6(generateVendorAlnumToken6())}
                        className="text-[10px] font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1"
                        title="Generate a fresh 6-character alphanumeric suffix"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Regenerate
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={computedUniqueId}
                    className={`${inputCls} font-mono font-bold tracking-wider bg-blue-50/70 border-blue-200 text-blue-950`}
                  />
                  <p className="mt-1 text-[10px] text-slate-500">
                    Format: <span className="font-mono font-semibold">VND-[State]-[Vendor]-[6 Alphanumeric]</span>
                  </p>
                </div>

                {/* Vendor Type */}
                <div>
                  <label className={labelCls}>
                    Vendor Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={vendorType}
                    onChange={(e) => setVendorType(e.target.value)}
                    required
                    className={inputCls}
                  >
                    {VENDOR_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Constitution / Entity Type */}
                <div>
                  <label className={labelCls}>
                    Constitution / Entity Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={constitutionType}
                    onChange={(e) => setConstitutionType(e.target.value)}
                    required
                    className={inputCls}
                  >
                    {VENDOR_CONSTITUTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Legal Name */}
                <div>
                  <label className={labelCls}>
                    Legal Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Registered legal name (as per PAN/GST)"
                    className={inputCls}
                  />
                </div>

                {/* Trade Name */}
                <div>
                  <label className={labelCls}>Trade Name</label>
                  <input
                    type="text"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    placeholder="Business / shop / brand name"
                    className={inputCls}
                  />
                </div>

                {/* Contact Person Name */}
                <div>
                  <label className={labelCls}>Contact Person Name</label>
                  <input
                    type="text"
                    value={contactPersonName}
                    onChange={(e) => setContactPersonName(e.target.value)}
                    placeholder="Primary contact person"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: Address & Contact Details */}
            <div className="space-y-3.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                2. Address &amp; Contact Information
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* State Dropdown */}
                <div>
                  <label className={labelCls}>
                    State <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={vendorState}
                    required
                    onChange={(e) => {
                      setVendorState(e.target.value);
                      setVendorDistrict('');
                      setCustomDistrict('');
                    }}
                    className={inputCls}
                  >
                    <option value="">-- Select State --</option>
                    {INDIA_STATES_AND_UTS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                {/* District Dropdown */}
                <div>
                  <label className={labelCls}>District</label>
                  <select
                    value={vendorDistrict}
                    onChange={(e) => {
                      setVendorDistrict(e.target.value);
                      if (e.target.value !== '__OTHER__') setCustomDistrict('');
                    }}
                    className={inputCls}
                  >
                    <option value="">-- Select District --</option>
                    {districtsForSelectedState.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    <option value="__OTHER__">Other / Enter Manually</option>
                  </select>
                  {vendorDistrict === '__OTHER__' && (
                    <input
                      type="text"
                      value={customDistrict}
                      onChange={(e) => setCustomDistrict(e.target.value)}
                      placeholder="Enter District Name"
                      className={`${inputCls} mt-2`}
                    />
                  )}
                </div>

                {/* City */}
                <div>
                  <label className={labelCls}>City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City / Town"
                    className={inputCls}
                  />
                </div>

                {/* PIN Code (TEXT) */}
                <div>
                  <label className={labelCls}>PIN Code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit PIN Code"
                    className={`${inputCls} font-mono`}
                  />
                  {pinCode.length > 0 && pinCode.length < 6 && (
                    <p className="mt-0.5 text-[10px] text-amber-700">{pinCode.length}/6 digits</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="md:col-span-2 lg:col-span-4">
                  <label className={labelCls}>Full Address / Landmark</label>
                  <input
                    type="text"
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder="Street, Building / Shop No., Area, Landmark"
                    className={inputCls}
                  />
                </div>

                {/* Mobile / Contact No. */}
                <div>
                  <label className={labelCls}>Mobile / Contact No.</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={mobileNo}
                    onChange={(e) => setMobileNo(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit mobile number"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                {/* Alternate Mobile No. */}
                <div>
                  <label className={labelCls}>Alternate Mobile No.</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    value={alternateMobileNo}
                    onChange={(e) =>
                      setAlternateMobileNo(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                    placeholder="Optional 10-digit mobile"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                {/* Email ID */}
                <div>
                  <label className={labelCls}>Email ID</label>
                  <input
                    type="email"
                    value={emailId}
                    onChange={(e) => setEmailId(e.target.value)}
                    placeholder="vendor@example.com"
                    className={inputCls}
                  />
                </div>

                {/* Vendor Status */}
                <div>
                  <label className={labelCls}>
                    Status <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as 'Active' | 'Inactive' | 'Blacklisted')
                    }
                    className={inputCls}
                  >
                    {VENDOR_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* SECTION 3: GST, TDS, PAN, Aadhaar & MSME */}
            <div className="space-y-3.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                3. Statutory, GST, TDS &amp; MSME Compliance
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* GST Registration Status */}
                <div>
                  <label className={labelCls}>
                    GST Registration Status <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={gstRegistrationStatus}
                    onChange={(e) => setGstRegistrationStatus(e.target.value)}
                    className={inputCls}
                  >
                    {GST_REGISTRATION_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* GSTIN / UIN (Conditional Mandatory / Disabled) */}
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      GSTIN / UIN {gstMandatory && <span className="text-rose-500">*</span>}
                    </label>
                    <span
                      className={`text-[10px] font-semibold ${
                        gstMandatory ? 'text-blue-700' : 'text-slate-400'
                      }`}
                    >
                      {gstMandatory ? 'Mandatory (15 chars)' : 'Disabled'}
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={15}
                    disabled={gstDisabled}
                    required={gstMandatory}
                    value={gstDisabled ? '' : gstinUin}
                    onChange={(e) =>
                      setGstinUin(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 15)
                      )
                    }
                    placeholder={
                      gstDisabled
                        ? `Disabled for ${gstRegistrationStatus}`
                        : 'e.g., 23ABCDE1234F1Z5 (15 chars)'
                    }
                    className={`${inputCls} font-mono uppercase tracking-wider`}
                  />
                  {!gstDisabled && gstinUin.length > 0 && (
                    <p
                      className={`mt-1 text-[10px] font-medium ${
                        gstCheck.valid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {gstCheck.valid
                        ? 'Valid 15-character GSTIN / UIN'
                        : gstCheck.error || `${gstinUin.length}/15 characters`}
                    </p>
                  )}
                </div>

                {/* PAN Number */}
                <div>
                  <label className={labelCls}>PAN Number</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={panNumber}
                    onChange={(e) =>
                      setPanNumber(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 10)
                      )
                    }
                    placeholder="e.g., ABCDE1234F (10 chars)"
                    className={`${inputCls} font-mono uppercase tracking-wider ${
                      duplicateMatches.panDup
                        ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                        : ''
                    }`}
                  />
                  {duplicateMatches.panDup ? (
                    <p className="mt-1 text-[10px] font-semibold text-rose-700 flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>
                        Duplicate PAN: already registered for{' '}
                        {formatDupVendor(duplicateMatches.panDup)}.
                      </span>
                    </p>
                  ) : (
                    panClean.length > 0 && (
                      <p
                        className={`mt-1 text-[10px] font-medium ${
                          panValid ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {panValid
                          ? 'Valid 10-char PAN format'
                          : `Format: AAAAA9999A (${panClean.length}/10)`}
                      </p>
                    )
                  )}
                </div>

                {/* Aadhaar Number */}
                <div>
                  <label className={labelCls}>Aadhaar Number</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={aadhaarNo}
                    onChange={(e) => setAadhaarNo(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="12-digit Aadhaar (Optional)"
                    className={`${inputCls} font-mono ${
                      duplicateMatches.aadhaarDup
                        ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                        : ''
                    }`}
                  />
                  {duplicateMatches.aadhaarDup ? (
                    <p className="mt-1 text-[10px] font-semibold text-rose-700 flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>
                        Duplicate Aadhaar: already registered for{' '}
                        {formatDupVendor(duplicateMatches.aadhaarDup)}.
                      </span>
                    </p>
                  ) : (
                    aadhaarNo.length > 0 &&
                    aadhaarNo.length < 12 && (
                      <p className="mt-0.5 text-[10px] text-amber-700">{aadhaarNo.length}/12 digits</p>
                    )
                  )}
                </div>
              </div>

              {/* TDS Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className={labelCls}>TDS Applicable</label>
                  <select
                    value={tdsApplicable}
                    onChange={(e) => setTdsApplicable(e.target.value as 'Yes' | 'No')}
                    className={inputCls}
                  >
                    {TDS_APPLICABLE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>
                    TDS Section / Rate{' '}
                    {tdsApplicable === 'No' && (
                      <span className="text-[10px] font-normal text-slate-400">(Disabled)</span>
                    )}
                  </label>
                  <input
                    type="text"
                    list="vendor-tds-section-list"
                    disabled={tdsApplicable === 'No'}
                    value={tdsApplicable === 'Yes' ? tdsSectionRate : ''}
                    onChange={(e) => setTdsSectionRate(e.target.value)}
                    placeholder={
                      tdsApplicable === 'No'
                        ? 'Enable TDS Applicable to fill'
                        : 'Select or type e.g., 194C - 2%'
                    }
                    className={inputCls}
                  />
                  <datalist id="vendor-tds-section-list">
                    {COMMON_TDS_SECTION_RATES.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className={labelCls}>
                    Lower / Nil TDS Certificate No.{' '}
                    {tdsApplicable === 'No' && (
                      <span className="text-[10px] font-normal text-slate-400">(Disabled)</span>
                    )}
                  </label>
                  <input
                    type="text"
                    disabled={tdsApplicable === 'No'}
                    value={tdsApplicable === 'Yes' ? lowerNilTdsCertNo : ''}
                    onChange={(e) => setLowerNilTdsCertNo(e.target.value)}
                    placeholder={
                      tdsApplicable === 'No'
                        ? 'Enable TDS Applicable to fill'
                        : 'Sec 197 Certificate No. (if any)'
                    }
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              {/* MSME Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>MSME / Udyam Registration No</label>
                  <input
                    type="text"
                    value={msmeUdyamNo}
                    onChange={(e) => setMsmeUdyamNo(e.target.value.toUpperCase())}
                    placeholder="e.g., UDYAM-MP-00-0012345"
                    className={`${inputCls} font-mono uppercase`}
                  />
                </div>

                <div>
                  <label className={labelCls}>MSME Enterprise Type</label>
                  <select
                    value={msmeEnterpriseType}
                    onChange={(e) => setMsmeEnterpriseType(e.target.value)}
                    className={inputCls}
                  >
                    {MSME_ENTERPRISE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>MSME Major Activity</label>
                  <select
                    value={msmeMajorActivity}
                    onChange={(e) => setMsmeMajorActivity(e.target.value)}
                    className={inputCls}
                  >
                    {MSME_MAJOR_ACTIVITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* SECTION 4: Bank Account Details & Bank Proof */}
            <div className="space-y-3.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                4. Bank Account Details &amp; Cancelled Cheque / Passbook Proof
              </h5>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Account Type */}
                <div>
                  <label className={labelCls}>
                    Account Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value)}
                    className={inputCls}
                  >
                    {VENDOR_ACCOUNT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Account Holder / Favouring Name */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Account Holder / Favouring Name
                    </label>
                    {legalName.trim() && accountHolderName !== legalName.trim() && (
                      <button
                        type="button"
                        onClick={() => setAccountHolderName(legalName.trim())}
                        className="text-[10px] font-semibold text-blue-700 hover:underline"
                      >
                        Same as Legal Name
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value)}
                    placeholder="Name as per bank passbook / cheque"
                    className={inputCls}
                  />
                </div>

                {/* Searchable Bank Name Dropdown */}
                <div ref={bankMenuRef} className="relative">
                  <label className={labelCls}>
                    Bank Name <span className="text-rose-500">*</span>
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
                    <p className="mt-1 text-[10px] text-blue-700 font-medium">
                      Rule: <strong>{formatBankAccountLengthRule(activeBankRule)}</strong>
                      {activeBankRule.ifscPrefixes && activeBankRule.ifscPrefixes.length > 0 && (
                        <span> · IFSC: {activeBankRule.ifscPrefixes.join(' / ')}</span>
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
                              placeholder="Search bank or IFSC prefix..."
                              className="w-full pl-3 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                              autoFocus
                            />
                          </div>
                        </div>
                      </div>
                      <div className="max-h-60 overflow-y-auto py-1">
                        {filteredBanks.length === 0 ? (
                          <div className="px-3 py-4 text-center text-xs text-slate-400">
                            No matching bank found. Select &ldquo;Other Bank&rdquo;.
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
                                {items.map((bank) => (
                                  <button
                                    key={bank.name}
                                    type="button"
                                    onClick={() => {
                                      setSelectedBankOption(bank.name);
                                      if (bank.name !== 'Other Bank') setCustomBankName('');
                                      setBankMenuOpen(false);
                                      setBankSearch('');
                                    }}
                                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition ${
                                      selectedBankOption === bank.name
                                        ? 'bg-blue-50 text-blue-800 font-bold'
                                        : 'text-slate-800 hover:bg-slate-50'
                                    }`}
                                  >
                                    <span className="truncate">{bank.name}</span>
                                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                      {formatBankAccountLengthRule(bank)}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {selectedBankOption === 'Other Bank' && (
                    <input
                      type="text"
                      required
                      value={customBankName}
                      onChange={(e) => setCustomBankName(e.target.value)}
                      placeholder="Enter Bank Name"
                      className={`${inputCls} mt-2`}
                    />
                  )}
                </div>

                {/* Branch Name */}
                <div>
                  <label className={labelCls}>
                    Branch Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="Enter branch name"
                    className={inputCls}
                  />
                </div>

                {/* IFSC Code */}
                <div>
                  <label className={labelCls}>
                    IFSC Code <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={11}
                    value={ifscCode}
                    onChange={(e) =>
                      setIfscCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 11)
                      )
                    }
                    placeholder="e.g., SBIN0001234 (11 chars)"
                    className={`${inputCls} font-mono uppercase tracking-wider`}
                  />
                  {ifscClean.length > 0 && (
                    <p
                      className={`mt-1 text-[10px] font-medium ${
                        ifscValid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {ifscValid
                        ? 'Valid 11-character IFSC Code'
                        : `Format: AAAA0XXXXXX (${ifscClean.length}/11)`}
                    </p>
                  )}
                  {ifscPrefixHintMismatch && (
                    <p className="mt-0.5 text-[10px] text-amber-700">
                      Note: {activeBankRule.name} typically uses IFSC prefix{' '}
                      <strong>{activeBankRule.ifscPrefixes?.join(' / ')}</strong>.
                    </p>
                  )}
                </div>

                {/* Bank Account Number (TEXT preserving leading zeros) */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Bank Account Number <span className="text-rose-500">*</span>
                    </label>
                    {selectedBankOption && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          accountValidation?.valid
                            ? 'bg-emerald-50 text-emerald-700'
                            : bankAccountNumber.length > 0
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {bankAccountNumber.length} /{' '}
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
                    value={bankAccountNumber}
                    onChange={(e) =>
                      setBankAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18))
                    }
                    placeholder="Leading zeros preserved (e.g., 001234...)"
                    className={`${inputCls} font-mono tracking-wide ${
                      duplicateMatches.accountDup || (accountValidation && !accountValidation.valid)
                        ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                        : accountValidation?.valid
                          ? 'border-emerald-400 focus:ring-emerald-500'
                          : ''
                    }`}
                  />
                  {duplicateMatches.accountDup ? (
                    <p className="mt-1 text-[10px] font-semibold text-rose-700 flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>
                        Duplicate Account Number: already registered for{' '}
                        {formatDupVendor(duplicateMatches.accountDup)}.
                      </span>
                    </p>
                  ) : (
                    accountValidation && (
                      <p
                        className={`mt-1 text-[10px] font-medium flex items-center gap-1 ${
                          accountValidation.valid ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {accountValidation.valid ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>Valid length for {activeBankRule.name}</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>{accountValidation.error}</span>
                          </>
                        )}
                      </p>
                    )
                  )}
                </div>

                {/* Confirm Bank Account Number (UI-ONLY) */}
                <div>
                  <label className={labelCls}>
                    Confirm Bank Account Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={18}
                    value={confirmBankAccountNumber}
                    onChange={(e) =>
                      setConfirmBankAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18))
                    }
                    placeholder="Re-enter Bank Account Number"
                    className={`${inputCls} font-mono tracking-wide ${
                      confirmBankAccountNumber.length > 0 &&
                      confirmBankAccountNumber !== bankAccountNumber
                        ? 'border-rose-400 focus:ring-rose-500'
                        : confirmBankAccountNumber.length > 0 &&
                            confirmBankAccountNumber === bankAccountNumber
                          ? 'border-emerald-400 focus:ring-emerald-500'
                          : ''
                    }`}
                  />
                  {confirmBankAccountNumber.length > 0 && (
                    <p
                      className={`mt-1 text-[10px] font-medium ${
                        confirmBankAccountNumber === bankAccountNumber
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      }`}
                    >
                      {confirmBankAccountNumber === bankAccountNumber
                        ? 'Bank Account Numbers match.'
                        : 'Bank Account Numbers do not match.'}
                    </p>
                  )}
                </div>

                {/* Bank Proof Attachment (PDF / JPG / PNG) */}
                <div className="lg:col-span-2">
                  <label className={labelCls}>
                    Bank Proof (Cancelled Cheque / Passbook) — PDF / JPG / PNG
                  </label>
                  <input
                    ref={proofInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    onChange={handleBankProofUpload}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={proofUploading}
                      onClick={() => proofInputRef.current?.click()}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5 text-blue-600" />
                      <span>
                        {proofUploading
                          ? 'Processing...'
                          : bankProofAttachment
                            ? 'Replace Proof File'
                            : 'Upload PDF / JPG / PNG'}
                      </span>
                    </button>

                    {bankProofAttachment && (
                      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
                        <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span className="font-semibold text-emerald-900 max-w-[200px] truncate">
                          {bankProofAttachment.name}
                        </span>
                        {bankProofAttachment.size > 0 && (
                          <span className="text-[10px] text-emerald-700 font-mono">
                            ({formatFileSize(bankProofAttachment.size)})
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewAttachment(bankProofAttachment)}
                          className="text-blue-700 hover:underline font-semibold"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setBankProofAttachment(null)}
                          className="text-rose-600 hover:text-rose-800"
                          title="Remove attachment"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {proofError && (
                    <p className="mt-1 text-[11px] text-rose-600 font-medium">{proofError}</p>
                  )}
                </div>

                {/* Remarks / Notes */}
                <div className="md:col-span-2 lg:col-span-3">
                  <label className={labelCls}>Remarks / Notes</label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Payment terms, contract notes, KYC verification remarks..."
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {hasAnyDuplicate && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  Duplicate entry detected — cannot save while PAN Number, Aadhaar Number, or Bank Account Number matches an existing Vendor Account.
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="submit"
                disabled={submitting || proofUploading || hasAnyDuplicate}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Vendor Account'
                    : 'Save Vendor Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VENDOR ACCOUNT REGISTER TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span>Vendor Accounts Register</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {filteredRecords.length}
                  </span>
                  {canDelete && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200"
                      title="Every deletion requires solving an Arithmetic CAPTCHA"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      <span>CAPTCHA Delete Protected</span>
                    </span>
                  )}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  All registered vendors with Unique ID, GST/TDS/MSME compliance, bank accounts &amp; proof documents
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
                      placeholder="Search Unique ID, name, GSTIN, PAN, A/C..."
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

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Filter className="w-3.5 h-3.5" />
                Filters:
              </span>

              <select
                value={vendorTypeFilter}
                onChange={(e) => setVendorTypeFilter(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[165px]"
              >
                <option value="ALL">All Vendor Types</option>
                {VENDOR_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={gstFilter}
                onChange={(e) => setGstFilter(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700"
              >
                <option value="ALL">All GST Statuses</option>
                {GST_REGISTRATION_STATUS_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>

              <select
                value={tdsFilter}
                onChange={(e) => setTdsFilter(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700"
              >
                <option value="ALL">TDS: All</option>
                <option value="Yes">TDS: Yes</option>
                <option value="No">TDS: No</option>
              </select>

              {distinctStatesInRegister.length > 0 && (
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700 max-w-[150px]"
                >
                  <option value="ALL">All States</option>
                  {distinctStatesInRegister.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                {VENDOR_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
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
                  <th className="py-2.5 px-3 font-bold">Vendor &amp; Unique ID</th>
                  <th className="py-2.5 px-3 font-bold">Type &amp; Contact</th>
                  <th className="py-2.5 px-3 font-bold">Tax (GST / PAN / TDS)</th>
                  <th className="py-2.5 px-3 font-bold">Bank &amp; Account</th>
                  <th className="py-2.5 px-3 font-bold">Status</th>
                  <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No vendor accounts found. Add your first vendor account above.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => {
                    const proof = parseTempFormAttachment(r.bankProofAttachment);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 align-top min-w-[220px]">
                          <div className="font-mono text-[10px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded inline-block mb-1">
                            {r.uniqueId}
                          </div>
                          <div className="font-bold text-slate-900">{r.legalName}</div>
                          {r.tradeName && r.tradeName !== r.legalName && (
                            <div className="text-[11px] text-slate-600">Trade: {r.tradeName}</div>
                          )}
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              {[r.city, r.vendorDistrict, r.vendorState, r.pinCode]
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          </div>
                          {(r.projectId === ALL_PROJECTS_SCOPE_ID ||
                            r.stateName === ALL_STATES_SCOPE_VALUE ||
                            r.districtName === ALL_DISTRICTS_SCOPE_VALUE) && (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {r.projectId === ALL_PROJECTS_SCOPE_ID && (
                                <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  All Projects
                                </span>
                              )}
                              {r.stateName === ALL_STATES_SCOPE_VALUE && (
                                <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                  All States
                                </span>
                              )}
                              {r.districtName === ALL_DISTRICTS_SCOPE_VALUE && (
                                <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                                  All Districts
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top min-w-[175px]">
                          <div className="font-semibold text-slate-800">{r.vendorType}</div>
                          <div className="text-[11px] text-slate-500">{r.constitutionType}</div>
                          {r.contactPersonName && (
                            <div className="text-[11px] text-slate-700 mt-0.5">
                              {r.contactPersonName}
                            </div>
                          )}
                          {r.mobileNo && (
                            <div className="text-[11px] font-mono text-slate-600 flex items-center gap-1 mt-0.5">
                              <Phone className="w-2.5 h-2.5 text-slate-400" />
                              <span>{r.mobileNo}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top min-w-[185px]">
                          <div className="flex flex-wrap items-center gap-1 mb-1">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold border ${gstBadgeClass(
                                r.gstRegistrationStatus
                              )}`}
                            >
                              {r.gstRegistrationStatus}
                            </span>
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                r.tdsApplicable === 'Yes'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200'
                              }`}
                            >
                              TDS: {r.tdsApplicable}
                            </span>
                          </div>
                          {r.gstinUin && (
                            <div className="text-[11px] font-mono font-semibold text-slate-800">
                              GSTIN: {r.gstinUin}
                            </div>
                          )}
                          {r.panNumber && (
                            <div className="text-[11px] font-mono text-slate-600">
                              PAN: {r.panNumber}
                            </div>
                          )}
                          {r.msmeUdyamNo && (
                            <div className="text-[10px] font-mono text-indigo-700">
                              MSME: {r.msmeUdyamNo}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top min-w-[200px]">
                          <div className="font-semibold text-slate-900">
                            {r.bankName}{' '}
                            <span className="text-[10px] font-normal text-slate-500">
                              ({r.accountType})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">{r.branchName}</div>
                          <div className="font-mono font-bold text-slate-900 mt-0.5">
                            {r.bankAccountNumber}
                          </div>
                          <div className="text-[11px] font-mono font-semibold text-indigo-700">
                            {r.ifscCode}
                          </div>
                          {proof && (
                            <button
                              type="button"
                              onClick={() => setPreviewAttachment(proof)}
                              className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:underline"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>View Proof</span>
                            </button>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusBadgeClass(
                              r.status
                            )}`}
                          >
                            {r.status}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(r)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                              title="View Vendor Details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {!hideEntryForm && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(r)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                title="Edit Vendor"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(r)}
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                                title="Delete Vendor (Arithmetic CAPTCHA Protected)"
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

      {/* VIEW VENDOR DETAILS MODAL */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#C6D9FC] border-b border-[#8AAEF7] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white text-blue-900 border border-blue-200 shrink-0">
                  {viewingRecord.uniqueId}
                </span>
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {viewingRecord.legalName}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1 rounded-lg text-slate-700 hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Identity & Address */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800 mb-2">
                  Vendor Profile &amp; Contact
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    ['Vendor Type', viewingRecord.vendorType],
                    ['Constitution / Entity', viewingRecord.constitutionType],
                    ['Status', viewingRecord.status],
                    ['Legal Name', viewingRecord.legalName],
                    ['Trade Name', viewingRecord.tradeName || '—'],
                    ['Contact Person', viewingRecord.contactPersonName || '—'],
                    ['Mobile No.', viewingRecord.mobileNo || '—'],
                    ['Alternate Mobile', viewingRecord.alternateMobileNo || '—'],
                    ['Email ID', viewingRecord.emailId || '—'],
                    ['State', viewingRecord.vendorState || '—'],
                    ['District', viewingRecord.vendorDistrict || '—'],
                    ['City & PIN', [viewingRecord.city, viewingRecord.pinCode].filter(Boolean).join(' - ') || '—'],
                    ['Organization', viewingRecord.organizationName || '—'],
                    [
                      'Applicability: Project',
                      viewingRecord.projectId === ALL_PROJECTS_SCOPE_ID
                        ? ALL_PROJECTS_SCOPE_LABEL
                        : viewingRecord.projectName || '—',
                    ],
                    ['Applicability: State', viewingRecord.stateName || '—'],
                    ['Applicability: District', viewingRecord.districtName || '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">{k}</div>
                      <div className="mt-0.5 font-semibold text-slate-900 break-words">{v}</div>
                    </div>
                  ))}
                  {viewingRecord.fullAddress && (
                    <div className="col-span-2 sm:col-span-3 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Full Address / Landmark
                      </div>
                      <div className="mt-0.5 text-slate-900">{viewingRecord.fullAddress}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Tax, GST, TDS & MSME */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 mb-2">
                  GST, TDS, PAN, Aadhaar &amp; MSME
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    ['GST Status', viewingRecord.gstRegistrationStatus],
                    ['GSTIN / UIN', viewingRecord.gstinUin || '—'],
                    ['PAN Number', viewingRecord.panNumber || '—'],
                    ['Aadhaar Number', viewingRecord.aadhaarNo || '—'],
                    ['TDS Applicable', viewingRecord.tdsApplicable],
                    ['TDS Section / Rate', viewingRecord.tdsSectionRate || '—'],
                    ['Lower / Nil TDS Cert No.', viewingRecord.lowerNilTdsCertNo || '—'],
                    ['MSME / Udyam No.', viewingRecord.msmeUdyamNo || '—'],
                    [
                      'MSME Type / Activity',
                      `${viewingRecord.msmeEnterpriseType} · ${viewingRecord.msmeMajorActivity}`,
                    ],
                  ].map(([k, v]) => (
                    <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase text-slate-500">{k}</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-900 break-words">
                        {v}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bank & Proof */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-2">
                  Bank Account &amp; Proof
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    ['Account Type', viewingRecord.accountType],
                    ['Account Holder', viewingRecord.accountHolderName || '—'],
                    ['Bank Name', viewingRecord.bankName],
                    ['Branch Name', viewingRecord.branchName],
                    ['Account Number', viewingRecord.bankAccountNumber],
                    ['IFSC Code', viewingRecord.ifscCode],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100"
                    >
                      <div className="text-[10px] font-bold uppercase text-slate-500">{k}</div>
                      <div className="mt-0.5 font-mono font-bold text-slate-900 break-words">
                        {v}
                      </div>
                    </div>
                  ))}
                </div>

                {(() => {
                  const proof = parseTempFormAttachment(viewingRecord.bankProofAttachment);
                  if (!proof) return null;
                  return (
                    <div className="mt-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip className="w-4 h-4 text-blue-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{proof.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {proof.mimeType} {proof.size > 0 ? `· ${formatFileSize(proof.size)}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewAttachment(proof)}
                          className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-xs font-semibold"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTempFormAttachment(proof)}
                          className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {viewingRecord.remarks && (
                  <div className="mt-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Remarks / Notes
                    </div>
                    <div className="mt-0.5 text-slate-800">{viewingRecord.remarks}</div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
              {canDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingRecord;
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

      {/* BANK PROOF PREVIEW MODAL */}
      {previewAttachment && (
        <div className="fixed inset-0 z-[55] bg-slate-900/70 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 truncate">
                Bank Proof — {previewAttachment.name}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadTempFormAttachment(previewAttachment)}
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
              {previewAttachment.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewAttachment.dataUrl}
                  title={previewAttachment.name}
                  className="w-full h-[70vh] rounded border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.name}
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
        title="Confirm Vendor Account Deletion"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.legalName} (${deleteTarget.uniqueId}) — ${deleteTarget.bankName}`
            : ''
        }
        itemSublabel={
          deleteTarget
            ? [
                `A/C: ${deleteTarget.bankAccountNumber}`,
                `IFSC: ${deleteTarget.ifscCode}`,
                deleteTarget.gstinUin ? `GSTIN: ${deleteTarget.gstinUin}` : '',
                deleteTarget.panNumber ? `PAN: ${deleteTarget.panNumber}` : '',
              ]
                .filter(Boolean)
                .join(' | ')
            : undefined
        }
        warningMessage="This will permanently delete this vendor profile, tax compliance info, bank account, and attached proof from Vendor Accounts. Solve the arithmetic CAPTCHA below to confirm."
        confirmButtonLabel="Delete Permanently"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
