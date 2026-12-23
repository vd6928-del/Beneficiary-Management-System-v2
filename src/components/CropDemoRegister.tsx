/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Beneficiary,
  CostCategoryRecord,
  CostCentreRecord,
  Form8CropDemoRecord,
  VillageType,
} from '../types';
import { generateId } from '../utils';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import BeneficiarySearchSelect from './BeneficiarySearchSelect';
import {
  ProjectGeoLinkSelector,
  DatePeriodPicker,
  ManagedDropdown,
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  ProjectGeoSelection,
  deriveYearMonthFromDate,
  formatYearFY,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  PlusCircle,
  Search,
  Edit2,
  Trash2,
  Download,
  Check,
  AlertCircle,
  X,
  Eye,
  FileText,
  Table2,
  Wheat,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';

interface CropDemoRegisterProps {
  records: Form8CropDemoRecord[];
  beneficiaries: Beneficiary[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
  onAdd: (r: Form8CropDemoRecord) => void;
  onUpdate: (r: Form8CropDemoRecord) => void;
  onDelete: (id: string) => void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form8CropDemoRecord | null;
  onClearExternalEdit?: () => void;
}

type YesNo = 'Yes' | 'No';

interface FormState {
  // 1. Project details
  sn: string;
  nameOfProject: string;
  dist: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  village: VillageType;
  theme: string;
  activityName: string;
  year: string;
  season: string;

  // 2. Farmer details
  farmerIdSamagra: string;
  nameOfFarmer: string;
  fatherHusbandName: string;
  gender: 'Male' | 'Female' | 'Other' | '';
  beneficiaryType: 'Direct' | 'Indirect' | '';
  totalAreaHa: string;
  cultivableLandHa: string;
  fallowLandHa: string;
  areaInKharifHa: string;
  areaInRabiHa: string;
  demoAreaHa: string;
  isSriSciDemoFarmer: YesNo | '';
  farmPreciseAppUser: YesNo | '';
  mobileNo: string;

  // 3. Crop details
  mainCrop: string;
  demoCrop: string;
  sowingTransplantingDate: string;
  nameOfIntercrop: string;
  plantSpaceDetails: string;

  // 4. Land management
  soilTesting: YesNo | '';
  cropRotationHa: string;
  mixedCroppingHa: string;
  interCroppingHa: string;

  // 5. Pest and disease management
  dashparniArkLiter: string;
  nskeNeemarkLiter: string;
  neemastraLiter: string;
  trapCropName: string;
  birdPerchesNo: string;
  pheromoneTrapNo: string;
  lightTrapNo: string;
  yellowTrapNo: string;

  // 6. Nutrient management
  greenManureCultivationHa: string;
  useOfFym: YesNo | '';
  compostingPitsFym: YesNo | '';
  tetraVermiBed: YesNo | '';
  lowCostVermiBed: YesNo | '';
  nadep: YesNo | '';
  amrutKhadPits: YesNo | '';
  seedRootTreatment: YesNo | '';
  useOfWasteDecomposer: YesNo | '';
  jeevamrutLitre: string;
  amrutPaniLitre: string;
  vermiWashLitre: string;

  // 7. Soil moisture conservation
  cropResidueMulching: YesNo | '';
  bbfAreaHa: string;
  dripAreaHa: string;
  sprinklerAreaHa: string;
  waterBudgetingExercise: string;

  // 8. Livestock
  livestockHealthCampGp: string;
  goatRearing: string;
  backyardPoultry: string;
  cattleSheepPenning: string;
  promotionOfFodderCrop: string;
  silage: string;

  // 9. Nutrition
  kitchenGardeningAreaHa: string;
  multiLayerFarmingAreaHa: string;
  cultivationOfMilletsAreaHa: string;

  // 10. Capacity building
  beneficiaryFarmersExposure: YesNo | '';
  beneficiaryFfs: YesNo | '';
  beneficiaryAgroMetAdvisory: YesNo | '';
  beneficiaryBrc: YesNo | '';

  // 11. Expense details
  expOnSeed: string;
  expOnSowing: string;
  expOnFertilizer: string;
  expOnWeeding: string;
  expOnIrrigation: string;
  expOnTools: string;
  expOnIpm: string;
  expOnNpm: string;
  otherExp: string;

  // 12. Harvesting details
  totalProductionKg: string;
  sellValue: string;

  // 13. Documentation
  photo1: string;
  photo2: string;
  relatedDocuments: string;
}

const INITIAL_FORM_STATE: FormState = {
  sn: '',
  nameOfProject: '',
  dist: '',
  block: '',
  cluster: '',
  gramPanchayat: '',
  village: '',
  theme: '',
  activityName: '',
  year: '',
  season: '',

  farmerIdSamagra: '',
  nameOfFarmer: '',
  fatherHusbandName: '',
  gender: '',
  beneficiaryType: '',
  totalAreaHa: '',
  cultivableLandHa: '',
  fallowLandHa: '',
  areaInKharifHa: '',
  areaInRabiHa: '',
  demoAreaHa: '',
  isSriSciDemoFarmer: '',
  farmPreciseAppUser: '',
  mobileNo: '',

  mainCrop: '',
  demoCrop: '',
  sowingTransplantingDate: '',
  nameOfIntercrop: '',
  plantSpaceDetails: '',

  soilTesting: '',
  cropRotationHa: '',
  mixedCroppingHa: '',
  interCroppingHa: '',

  dashparniArkLiter: '',
  nskeNeemarkLiter: '',
  neemastraLiter: '',
  trapCropName: '',
  birdPerchesNo: '',
  pheromoneTrapNo: '',
  lightTrapNo: '',
  yellowTrapNo: '',

  greenManureCultivationHa: '',
  useOfFym: '',
  compostingPitsFym: '',
  tetraVermiBed: '',
  lowCostVermiBed: '',
  nadep: '',
  amrutKhadPits: '',
  seedRootTreatment: '',
  useOfWasteDecomposer: '',
  jeevamrutLitre: '',
  amrutPaniLitre: '',
  vermiWashLitre: '',

  cropResidueMulching: '',
  bbfAreaHa: '',
  dripAreaHa: '',
  sprinklerAreaHa: '',
  waterBudgetingExercise: '',

  livestockHealthCampGp: '',
  goatRearing: '',
  backyardPoultry: '',
  cattleSheepPenning: '',
  promotionOfFodderCrop: '',
  silage: '',

  kitchenGardeningAreaHa: '',
  multiLayerFarmingAreaHa: '',
  cultivationOfMilletsAreaHa: '',

  beneficiaryFarmersExposure: '',
  beneficiaryFfs: '',
  beneficiaryAgroMetAdvisory: '',
  beneficiaryBrc: '',

  expOnSeed: '',
  expOnSowing: '',
  expOnFertilizer: '',
  expOnWeeding: '',
  expOnIrrigation: '',
  expOnTools: '',
  expOnIpm: '',
  expOnNpm: '',
  otherExp: '',

  totalProductionKg: '',
  sellValue: '',

  photo1: '',
  photo2: '',
  relatedDocuments: '',
};

const SECTIONS = [
  { id: 'all', label: 'All Sections' },
  { id: 'project', label: '1. Project' },
  { id: 'farmer', label: '2. Farmer' },
  { id: 'crop', label: '3. Crop' },
  { id: 'land', label: '4. Land Mgmt' },
  { id: 'pest', label: '5. Pest & Disease' },
  { id: 'nutrient', label: '6. Nutrient' },
  { id: 'moisture', label: '7. Soil Moisture' },
  { id: 'livestock', label: '8. Livestock' },
  { id: 'nutrition', label: '9. Nutrition' },
  { id: 'capacity', label: '10. Capacity' },
  { id: 'expense', label: '11. Expenses' },
  { id: 'harvest', label: '12. Harvest & Docs' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

function parseNum(val: string): number | undefined {
  if (val.trim() === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function numToStr(val?: number): string {
  return val !== undefined && val !== null ? String(val) : '';
}

const CROP_DEMO_DETAILED_COLUMN_GROUPS: Array<{
  groupLabel: string;
  headerClass: string;
  subHeaderClass: string;
  columns: string[];
}> = [
  {
    groupLabel: '1. Project Details',
    headerClass: 'bg-slate-200 text-slate-900',
    subHeaderClass: 'bg-slate-100 text-slate-700',
    columns: [
      'S.N.',
      'Name of Project',
      'State',
      'Dist',
      'Tehsil',
      'Block',
      'Cluster',
      'Gram Panchayat',
      'Village',
      'Theme',
      'Activity name',
      'Year',
      'Season',
      'Entry Month',
      'Entry Date',
    ],
  },
  {
    groupLabel: '2. Farmer Details',
    headerClass: 'bg-emerald-100 text-emerald-950',
    subHeaderClass: 'bg-emerald-50 text-emerald-900',
    columns: [
      'Farmer ID (Samagra ID)',
      'Name of Farmer',
      'Father/Husband Name',
      'Gender',
      'Beneficiary Type',
      'Mobile No.',
      'Total Area (ha)',
      'Cultivable Land (ha)',
      'Fallow Land (ha)',
      'Area in Kharif (ha)',
      'Area in Rabi (ha)',
      'Demo Area (ha)',
      'Is SRI/SCI Demo Farmer?',
      'Farm Precise App User?',
    ],
  },
  {
    groupLabel: '3. Crop Details',
    headerClass: 'bg-lime-100 text-lime-950',
    subHeaderClass: 'bg-lime-50 text-lime-900',
    columns: [
      'Main Crop',
      'Demo Crop',
      'Sowing / Transplanting Date',
      'Name of Intercrop',
      'Plant Space Details',
    ],
  },
  {
    groupLabel: '4. Land Management',
    headerClass: 'bg-teal-100 text-teal-950',
    subHeaderClass: 'bg-teal-50 text-teal-900',
    columns: [
      'Soil Testing',
      'Crop Rotation (ha)',
      'Mixed Cropping (ha)',
      'Inter Cropping (ha)',
    ],
  },
  {
    groupLabel: '5. Pest & Disease Management',
    headerClass: 'bg-amber-100 text-amber-950',
    subHeaderClass: 'bg-amber-50 text-amber-900',
    columns: [
      'Dashparni Ark (L)',
      'NSKE / Neemark (L)',
      'Neemastra (L)',
      'Trap Crop Name',
      'Bird Perches (No.)',
      'Pheromone Trap (No.)',
      'Light Trap (No.)',
      'Yellow Trap (No.)',
    ],
  },
  {
    groupLabel: '6. Nutrient Management',
    headerClass: 'bg-cyan-100 text-cyan-950',
    subHeaderClass: 'bg-cyan-50 text-cyan-900',
    columns: [
      'Green Manure (ha)',
      'Use of FYM',
      'Composting Pits (FYM)',
      'Tetra Vermi Bed',
      'Low Cost Vermi-Bed',
      'NADEP',
      'Amrut Khad Pits',
      'Seed / Root Treatment',
      'Use of Waste Decomposer',
      'Jeevamrut (L)',
      'Amrut Pani (L)',
      'Vermi Wash (L)',
    ],
  },
  {
    groupLabel: '7. Soil Moisture Conservation',
    headerClass: 'bg-sky-100 text-sky-950',
    subHeaderClass: 'bg-sky-50 text-sky-900',
    columns: [
      'Crop Residue Mulching',
      'BBF Area (ha)',
      'Drip Area (ha)',
      'Sprinkler Area (ha)',
      'Water Budgeting Exercise',
    ],
  },
  {
    groupLabel: '8. Livestock',
    headerClass: 'bg-orange-100 text-orange-950',
    subHeaderClass: 'bg-orange-50 text-orange-900',
    columns: [
      'Livestock Health Camp (GP)',
      'Goat Rearing',
      'Backyard Poultry',
      'Cattle / Sheep Penning',
      'Promotion of Fodder Crop',
      'Silage',
    ],
  },
  {
    groupLabel: '9. Nutrition',
    headerClass: 'bg-fuchsia-100 text-fuchsia-950',
    subHeaderClass: 'bg-fuchsia-50 text-fuchsia-900',
    columns: [
      'Kitchen Gardening (ha)',
      'Multi-layer Farming (ha)',
      'Cultivation of Millets (ha)',
    ],
  },
  {
    groupLabel: '10. Capacity Building',
    headerClass: 'bg-indigo-100 text-indigo-950',
    subHeaderClass: 'bg-indigo-50 text-indigo-900',
    columns: [
      'Farmers Exposure',
      'Farmer Field School (FFS)',
      'Agro-met Advisory',
      'BRC',
    ],
  },
  {
    groupLabel: '11. Expense Details (₹)',
    headerClass: 'bg-rose-100 text-rose-950',
    subHeaderClass: 'bg-rose-50 text-rose-900',
    columns: [
      'Exp on Seed (₹)',
      'Exp on Sowing (₹)',
      'Exp on Fertilizer (₹)',
      'Exp on Weeding (₹)',
      'Exp on Irrigation (₹)',
      'Exp on Tools (₹)',
      'Exp on IPM (₹)',
      'Exp on NPM (₹)',
      'Other Exp (₹)',
      'Total Exp (₹)',
    ],
  },
  {
    groupLabel: '12. Harvesting & Profit',
    headerClass: 'bg-emerald-200 text-emerald-950',
    subHeaderClass: 'bg-emerald-50 text-emerald-900',
    columns: ['Total Production (Kg)', 'Sell Value (₹)', 'Net Profit (₹)'],
  },
  {
    groupLabel: '13. Documentation & Audit',
    headerClass: 'bg-violet-100 text-violet-950',
    subHeaderClass: 'bg-violet-50 text-violet-900',
    columns: [
      'Photo-1',
      'Photo-2',
      'Related Documents',
      'Organization',
      'Created By',
      'Created At',
    ],
  },
];

const CROP_DEMO_CURRENCY_COLUMNS = new Set([
  'Exp on Seed (₹)',
  'Exp on Sowing (₹)',
  'Exp on Fertilizer (₹)',
  'Exp on Weeding (₹)',
  'Exp on Irrigation (₹)',
  'Exp on Tools (₹)',
  'Exp on IPM (₹)',
  'Exp on NPM (₹)',
  'Other Exp (₹)',
  'Total Exp (₹)',
  'Sell Value (₹)',
  'Net Profit (₹)',
]);

function formatAuditDate(ts?: string): string {
  if (!ts) return '';
  const dt = new Date(ts);
  return Number.isNaN(dt.getTime()) ? ts : dt.toLocaleString('en-IN');
}

export default function CropDemoRegister({
  records,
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
}: CropDemoRegisterProps) {
  const resolveGeoSelection = useGeoSelectionResolver();
  const { activeOrganization } = usePortalConfig();
  const [form, setForm] = useState<FormState>(INITIAL_FORM_STATE);
  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [month, setMonth] = useState<string>('');
  const [selectedMasterUniqueId, setSelectedMasterUniqueId] = useState<string>('');
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<SectionId>('project');
  const [formError, setFormError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [tableViewMode, setTableViewMode] = useState<'summary' | 'detailed'>('summary');
  const [viewingRecord, setViewingRecord] = useState<Form8CropDemoRecord | null>(null);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // Auto-calculated Total Expense & Net Profit
  const totalExp = useMemo(() => {
    const sum =
      (parseNum(form.expOnSeed) || 0) +
      (parseNum(form.expOnSowing) || 0) +
      (parseNum(form.expOnFertilizer) || 0) +
      (parseNum(form.expOnWeeding) || 0) +
      (parseNum(form.expOnIrrigation) || 0) +
      (parseNum(form.expOnTools) || 0) +
      (parseNum(form.expOnIpm) || 0) +
      (parseNum(form.expOnNpm) || 0) +
      (parseNum(form.otherExp) || 0);
    return Number(sum.toFixed(2));
  }, [
    form.expOnSeed,
    form.expOnSowing,
    form.expOnFertilizer,
    form.expOnWeeding,
    form.expOnIrrigation,
    form.expOnTools,
    form.expOnIpm,
    form.expOnNpm,
    form.otherExp,
  ]);

  const netProfit = useMemo(() => {
    const sell = parseNum(form.sellValue);
    if (sell === undefined) return 0;
    return Number((sell - totalExp).toFixed(2));
  }, [form.sellValue, totalExp]);

  const handleAutofill = (b: Beneficiary) => {
    setSelectedMasterUniqueId(b.uniqueId);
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
    setForm((prev) => ({
      ...prev,
      nameOfProject: resolvedGeo.projectName || prev.nameOfProject,
      dist: resolvedGeo.districtName || prev.dist,
      block: resolvedGeo.blockName || prev.block,
      nameOfFarmer: b.name,
      fatherHusbandName: b.fatherHusbandName,
      gender: b.gender,
      village: resolvedGeo.villageName || b.village,
      cluster: resolvedGeo.clusterName || b.cluster || prev.cluster,
      gramPanchayat: resolvedGeo.gramPanchayat || b.gramPanchayat || prev.gramPanchayat,
      farmerIdSamagra: b.samagraId || b.uniqueId,
      mobileNo: b.mobileNo || prev.mobileNo,
    }));
  };

  const handleClearFarmer = () => {
    setSelectedMasterUniqueId('');
    setForm((prev) => ({
      ...prev,
      nameOfFarmer: '',
      fatherHusbandName: '',
      gender: '',
      farmerIdSamagra: '',
      mobileNo: '',
    }));
  };

  const resetForm = () => {
    setForm(INITIAL_FORM_STATE);
    setProjectGeo(EMPTY_PROJECT_GEO);
    setMonth('');
    setSelectedMasterUniqueId('');
    setIsEditing(false);
    setEditId(null);
    setFormError(null);
  };

  const handleEdit = (r: Form8CropDemoRecord) => {
    setIsEditing(true);
    setEditId(r.id);
    setFormError(null);
    onShowEntryForm?.();
    const resolvedGeo = resolveGeoSelection({
      organizationId: r.organizationId || '',
      organizationName: r.organizationName || '',
      projectId: r.projectId || '',
      projectName: r.projectName || r.nameOfProject || '',
      stateName: r.stateName || '',
      districtName: r.districtName || r.dist || '',
      tehsilName: r.tehsilName || '',
      blockName: r.blockName || r.block || '',
      clusterName: r.clusterName || r.cluster || '',
      gramPanchayat: r.gramPanchayat || '',
      villageName: r.village || '',
    });
    setProjectGeo(resolvedGeo);
    setMonth(r.month || deriveYearMonthFromDate(r.sowingTransplantingDate || r.entryDate || '').month || '');
    const matched = beneficiaries.find(
      (b) =>
        (r.farmerIdSamagra && (b.uniqueId === r.farmerIdSamagra || b.samagraId === r.farmerIdSamagra)) ||
        (b.name.toLowerCase() === (r.nameOfFarmer || '').toLowerCase() && b.village === r.village)
    );
    setSelectedMasterUniqueId(matched?.uniqueId || r.farmerIdSamagra || '');
    setForm({
      sn: r.sn || '',
      nameOfProject: resolvedGeo.projectName || r.nameOfProject || '',
      dist: resolvedGeo.districtName || r.dist || '',
      block: resolvedGeo.blockName || r.block || '',
      cluster: resolvedGeo.clusterName || r.cluster || '',
      gramPanchayat: resolvedGeo.gramPanchayat || r.gramPanchayat || '',
      village: resolvedGeo.villageName || r.village || '',
      theme: r.theme || '',
      activityName: r.activityName || '',
      year: formatYearFY(r.year, r.sowingTransplantingDate || r.entryDate),
      season: r.season || '',

      farmerIdSamagra: r.farmerIdSamagra || '',
      nameOfFarmer: r.nameOfFarmer || '',
      fatherHusbandName: r.fatherHusbandName || '',
      gender: r.gender || '',
      beneficiaryType: r.beneficiaryType || '',
      totalAreaHa: numToStr(r.totalAreaHa),
      cultivableLandHa: numToStr(r.cultivableLandHa),
      fallowLandHa: numToStr(r.fallowLandHa),
      areaInKharifHa: numToStr(r.areaInKharifHa),
      areaInRabiHa: numToStr(r.areaInRabiHa),
      demoAreaHa: numToStr(r.demoAreaHa),
      isSriSciDemoFarmer: r.isSriSciDemoFarmer === 'Yes' ? 'Yes' : 'No',
      farmPreciseAppUser: r.farmPreciseAppUser === 'Yes' ? 'Yes' : 'No',
      mobileNo: r.mobileNo || '',

      mainCrop: r.mainCrop || '',
      demoCrop: r.demoCrop || '',
      sowingTransplantingDate: r.sowingTransplantingDate || '',
      nameOfIntercrop: r.nameOfIntercrop || '',
      plantSpaceDetails: r.plantSpaceDetails || '',

      soilTesting: r.soilTesting === 'Yes' ? 'Yes' : 'No',
      cropRotationHa: numToStr(r.cropRotationHa),
      mixedCroppingHa: numToStr(r.mixedCroppingHa),
      interCroppingHa: numToStr(r.interCroppingHa),

      dashparniArkLiter: numToStr(r.dashparniArkLiter),
      nskeNeemarkLiter: numToStr(r.nskeNeemarkLiter),
      neemastraLiter: numToStr(r.neemastraLiter),
      trapCropName: r.trapCropName || '',
      birdPerchesNo: numToStr(r.birdPerchesNo),
      pheromoneTrapNo: numToStr(r.pheromoneTrapNo),
      lightTrapNo: numToStr(r.lightTrapNo),
      yellowTrapNo: numToStr(r.yellowTrapNo),

      greenManureCultivationHa: numToStr(r.greenManureCultivationHa),
      useOfFym: r.useOfFym === 'Yes' ? 'Yes' : 'No',
      compostingPitsFym: r.compostingPitsFym === 'Yes' ? 'Yes' : 'No',
      tetraVermiBed: r.tetraVermiBed === 'Yes' ? 'Yes' : 'No',
      lowCostVermiBed: r.lowCostVermiBed === 'Yes' ? 'Yes' : 'No',
      nadep: r.nadep === 'Yes' ? 'Yes' : 'No',
      amrutKhadPits: r.amrutKhadPits === 'Yes' ? 'Yes' : 'No',
      seedRootTreatment: r.seedRootTreatment === 'Yes' ? 'Yes' : 'No',
      useOfWasteDecomposer: r.useOfWasteDecomposer === 'Yes' ? 'Yes' : 'No',
      jeevamrutLitre: numToStr(r.jeevamrutLitre),
      amrutPaniLitre: numToStr(r.amrutPaniLitre),
      vermiWashLitre: numToStr(r.vermiWashLitre),

      cropResidueMulching: r.cropResidueMulching === 'Yes' ? 'Yes' : 'No',
      bbfAreaHa: numToStr(r.bbfAreaHa),
      dripAreaHa: numToStr(r.dripAreaHa),
      sprinklerAreaHa: numToStr(r.sprinklerAreaHa),
      waterBudgetingExercise: r.waterBudgetingExercise || '',

      livestockHealthCampGp: r.livestockHealthCampGp || '',
      goatRearing: r.goatRearing || '',
      backyardPoultry: r.backyardPoultry || '',
      cattleSheepPenning: r.cattleSheepPenning || '',
      promotionOfFodderCrop: r.promotionOfFodderCrop || '',
      silage: r.silage || '',

      kitchenGardeningAreaHa: numToStr(r.kitchenGardeningAreaHa),
      multiLayerFarmingAreaHa: numToStr(r.multiLayerFarmingAreaHa),
      cultivationOfMilletsAreaHa: numToStr(r.cultivationOfMilletsAreaHa),

      beneficiaryFarmersExposure: r.beneficiaryFarmersExposure === 'Yes' ? 'Yes' : 'No',
      beneficiaryFfs: r.beneficiaryFfs === 'Yes' ? 'Yes' : 'No',
      beneficiaryAgroMetAdvisory: r.beneficiaryAgroMetAdvisory === 'Yes' ? 'Yes' : 'No',
      beneficiaryBrc: r.beneficiaryBrc === 'Yes' ? 'Yes' : 'No',

      expOnSeed: numToStr(r.expOnSeed),
      expOnSowing: numToStr(r.expOnSowing),
      expOnFertilizer: numToStr(r.expOnFertilizer),
      expOnWeeding: numToStr(r.expOnWeeding),
      expOnIrrigation: numToStr(r.expOnIrrigation),
      expOnTools: numToStr(r.expOnTools),
      expOnIpm: numToStr(r.expOnIpm),
      expOnNpm: numToStr(r.expOnNpm),
      otherExp: numToStr(r.otherExp),

      totalProductionKg: numToStr(r.totalProductionKg),
      sellValue: numToStr(r.sellValue),

      photo1: r.photo1 || '',
      photo2: r.photo2 || '',
      relatedDocuments: r.relatedDocuments || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (externalEditRecord) {
      handleEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedVillage = projectGeo.villageName || form.village;
    if (!resolvedVillage) {
      setFormError('Village is required. Please select a Village in Section 1.');
      setActiveSection('project');
      return;
    }
    if (!selectedMasterUniqueId || !form.nameOfFarmer.trim()) {
      setFormError('Please strictly select a registered farmer from the Beneficiary Master catalog in Section 2.');
      setActiveSection('farmer');
      return;
    }
    if (!form.gender) {
      setFormError('Selected farmer must have a valid Gender in Section 2.');
      setActiveSection('farmer');
      return;
    }
    if (!form.beneficiaryType) {
      setFormError('Please select Beneficiary Type (Direct or Indirect) in Section 2.');
      setActiveSection('farmer');
      return;
    }
    setFormError(null);

    const toYesNo = (v: YesNo | ''): YesNo => (v === 'Yes' ? 'Yes' : 'No');
    const resolvedProjectName = projectGeo.projectName || form.nameOfProject.trim();

    const record: Form8CropDemoRecord = {
      id: isEditing && editId ? editId : generateId(),
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: resolvedProjectName || undefined,
      stateName: projectGeo.stateName || undefined,
      districtName: projectGeo.districtName || form.dist.trim() || undefined,
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || form.block.trim() || undefined,
      clusterName: projectGeo.clusterName || form.cluster.trim() || undefined,
      month: month || undefined,
      entryDate: form.sowingTransplantingDate || undefined,
      sn: form.sn.trim() || String(records.length + 1),
      nameOfProject: resolvedProjectName,
      dist: projectGeo.districtName || form.dist.trim(),
      block: projectGeo.blockName || form.block.trim(),
      cluster: projectGeo.clusterName || form.cluster.trim(),
      gramPanchayat: projectGeo.gramPanchayat || form.gramPanchayat.trim(),
      village: resolvedVillage,
      theme: form.theme.trim(),
      activityName: form.activityName.trim(),
      year: form.year.trim(),
      season: form.season,

      farmerIdSamagra: form.farmerIdSamagra.trim(),
      nameOfFarmer: form.nameOfFarmer.trim(),
      fatherHusbandName: form.fatherHusbandName.trim(),
      gender: form.gender,
      beneficiaryType: form.beneficiaryType,
      totalAreaHa: parseNum(form.totalAreaHa),
      cultivableLandHa: parseNum(form.cultivableLandHa),
      fallowLandHa: parseNum(form.fallowLandHa),
      areaInKharifHa: parseNum(form.areaInKharifHa),
      areaInRabiHa: parseNum(form.areaInRabiHa),
      demoAreaHa: parseNum(form.demoAreaHa),
      isSriSciDemoFarmer: toYesNo(form.isSriSciDemoFarmer),
      farmPreciseAppUser: toYesNo(form.farmPreciseAppUser),
      mobileNo: form.mobileNo.trim(),

      mainCrop: form.mainCrop.trim(),
      demoCrop: form.demoCrop.trim(),
      sowingTransplantingDate: form.sowingTransplantingDate || undefined,
      nameOfIntercrop: form.nameOfIntercrop.trim() || undefined,
      plantSpaceDetails: form.plantSpaceDetails.trim() || undefined,

      soilTesting: toYesNo(form.soilTesting),
      cropRotationHa: parseNum(form.cropRotationHa),
      mixedCroppingHa: parseNum(form.mixedCroppingHa),
      interCroppingHa: parseNum(form.interCroppingHa),

      dashparniArkLiter: parseNum(form.dashparniArkLiter),
      nskeNeemarkLiter: parseNum(form.nskeNeemarkLiter),
      neemastraLiter: parseNum(form.neemastraLiter),
      trapCropName: form.trapCropName.trim() || undefined,
      birdPerchesNo: parseNum(form.birdPerchesNo),
      pheromoneTrapNo: parseNum(form.pheromoneTrapNo),
      lightTrapNo: parseNum(form.lightTrapNo),
      yellowTrapNo: parseNum(form.yellowTrapNo),

      greenManureCultivationHa: parseNum(form.greenManureCultivationHa),
      useOfFym: toYesNo(form.useOfFym),
      compostingPitsFym: toYesNo(form.compostingPitsFym),
      tetraVermiBed: toYesNo(form.tetraVermiBed),
      lowCostVermiBed: toYesNo(form.lowCostVermiBed),
      nadep: toYesNo(form.nadep),
      amrutKhadPits: toYesNo(form.amrutKhadPits),
      seedRootTreatment: toYesNo(form.seedRootTreatment),
      useOfWasteDecomposer: toYesNo(form.useOfWasteDecomposer),
      jeevamrutLitre: parseNum(form.jeevamrutLitre),
      amrutPaniLitre: parseNum(form.amrutPaniLitre),
      vermiWashLitre: parseNum(form.vermiWashLitre),

      cropResidueMulching: toYesNo(form.cropResidueMulching),
      bbfAreaHa: parseNum(form.bbfAreaHa),
      dripAreaHa: parseNum(form.dripAreaHa),
      sprinklerAreaHa: parseNum(form.sprinklerAreaHa),
      waterBudgetingExercise: form.waterBudgetingExercise.trim() || undefined,

      livestockHealthCampGp: form.livestockHealthCampGp.trim() || undefined,
      goatRearing: form.goatRearing.trim() || undefined,
      backyardPoultry: form.backyardPoultry.trim() || undefined,
      cattleSheepPenning: form.cattleSheepPenning.trim() || undefined,
      promotionOfFodderCrop: form.promotionOfFodderCrop.trim() || undefined,
      silage: form.silage.trim() || undefined,

      kitchenGardeningAreaHa: parseNum(form.kitchenGardeningAreaHa),
      multiLayerFarmingAreaHa: parseNum(form.multiLayerFarmingAreaHa),
      cultivationOfMilletsAreaHa: parseNum(form.cultivationOfMilletsAreaHa),

      beneficiaryFarmersExposure: toYesNo(form.beneficiaryFarmersExposure),
      beneficiaryFfs: toYesNo(form.beneficiaryFfs),
      beneficiaryAgroMetAdvisory: toYesNo(form.beneficiaryAgroMetAdvisory),
      beneficiaryBrc: toYesNo(form.beneficiaryBrc),

      expOnSeed: parseNum(form.expOnSeed),
      expOnSowing: parseNum(form.expOnSowing),
      expOnFertilizer: parseNum(form.expOnFertilizer),
      expOnWeeding: parseNum(form.expOnWeeding),
      expOnIrrigation: parseNum(form.expOnIrrigation),
      expOnTools: parseNum(form.expOnTools),
      expOnIpm: parseNum(form.expOnIpm),
      expOnNpm: parseNum(form.expOnNpm),
      otherExp: parseNum(form.otherExp),
      totalExp,

      totalProductionKg: parseNum(form.totalProductionKg),
      sellValue: parseNum(form.sellValue),
      netProfit: parseNum(form.sellValue) !== undefined ? netProfit : undefined,

      photo1: form.photo1.trim() || undefined,
      photo2: form.photo2.trim() || undefined,
      relatedDocuments: form.relatedDocuments.trim() || undefined,

      createdAt:
        isEditing && editId
          ? records.find((x) => x.id === editId)?.createdAt || new Date().toISOString()
          : new Date().toISOString(),
    };

    if (isEditing) {
      onUpdate(record);
    } else {
      onAdd(record);
    }
    resetForm();
  };

  const handleExport = () => {
    const flatRows = records.map((r, idx) => ({
      'S.N.': r.sn || idx + 1,
      'Name of Project': r.nameOfProject,
      Dist: r.dist,
      Block: r.block,
      Cluster: r.cluster,
      'Gram Panchayat': r.gramPanchayat,
      Village: r.village,
      Theme: r.theme,
      'Activity name': r.activityName,
      Year: r.year,
      Season: r.season,
      'Farmer ID (Samagra ID)': r.farmerIdSamagra,
      'Name of Farmer': r.nameOfFarmer,
      'Father/Husband Name': r.fatherHusbandName,
      Gender: r.gender,
      'Beneficiary type (Direct / Indirect)': r.beneficiaryType,
      'Total area (ha)': r.totalAreaHa ?? '',
      'Cultivable land (Ha.)': r.cultivableLandHa ?? '',
      'Fallow land (Ha.)': r.fallowLandHa ?? '',
      'Area in Kharif (ha)': r.areaInKharifHa ?? '',
      'Area in Rabi (ha)': r.areaInRabiHa ?? '',
      'Demo area (ha)': r.demoAreaHa ?? '',
      'Is SRI/SCI demo Farmer? (Yes/No)': r.isSriSciDemoFarmer,
      'Farm Precise app user (Yes/No)': r.farmPreciseAppUser,
      'Mobile No.': r.mobileNo,
      'Main crop': r.mainCrop,
      'Demo crop': r.demoCrop,
      'Sowing/transplanting date': r.sowingTransplantingDate ?? '',
      'Name of intercrop': r.nameOfIntercrop ?? '',
      'Plant space details': r.plantSpaceDetails ?? '',
      'Soil testing (Yes/No)': r.soilTesting,
      'Crop Rotation (ha)': r.cropRotationHa ?? '',
      'Mixed cropping (Ha)': r.mixedCroppingHa ?? '',
      'Inter Cropping (ha)': r.interCroppingHa ?? '',
      'Dashparni Ark (liter)': r.dashparniArkLiter ?? '',
      'NSKE/Neemark (liter)': r.nskeNeemarkLiter ?? '',
      'Neemastra (liter)': r.neemastraLiter ?? '',
      'Trap Crop (name of crop)': r.trapCropName ?? '',
      'Bird Perches (No.)': r.birdPerchesNo ?? '',
      'Pheromone trap (No.)': r.pheromoneTrapNo ?? '',
      'Light trap (No.)': r.lightTrapNo ?? '',
      'Yellow Trap (No.)': r.yellowTrapNo ?? '',
      'Green manure cultivation (ha)': r.greenManureCultivationHa ?? '',
      'Use of FYM (Yes/No)': r.useOfFym,
      'Composting pits (FYM) (Yes/No)': r.compostingPitsFym,
      'Tetra Vermi bed (Yes/No)': r.tetraVermiBed,
      'Low cost vermi-bed (Yes/No)': r.lowCostVermiBed,
      'NADEP (Yes/No)': r.nadep,
      'Amrut khad pits (Yes/No)': r.amrutKhadPits,
      'Seed/Root Treatment (Yes/No)': r.seedRootTreatment,
      'Use of Waste decomposer (Yes/No)': r.useOfWasteDecomposer,
      'Jeevamrut (litre)': r.jeevamrutLitre ?? '',
      'Amrut Pani (litre)': r.amrutPaniLitre ?? '',
      'Vermi Wash (litre)': r.vermiWashLitre ?? '',
      'Crop residue mulching (Yes/No)': r.cropResidueMulching,
      'Broad Bed Furrow (BBF) (area/ha)': r.bbfAreaHa ?? '',
      'Drip (area/ha)': r.dripAreaHa ?? '',
      'Sprinkler (area/ha)': r.sprinklerAreaHa ?? '',
      'Water budgeting exercise': r.waterBudgetingExercise ?? '',
      'Livestock health camp through Gram panchayat': r.livestockHealthCampGp ?? '',
      'Goat rearing': r.goatRearing ?? '',
      'Back yard poultry': r.backyardPoultry ?? '',
      'Cattle/sheep penning for soil fertility': r.cattleSheepPenning ?? '',
      'Promotion of fodder crop': r.promotionOfFodderCrop ?? '',
      Silage: r.silage ?? '',
      'Kitchen gardening (area/ha)': r.kitchenGardeningAreaHa ?? '',
      'Multi layer farming (area/ha)': r.multiLayerFarmingAreaHa ?? '',
      'Cultivation of millets (area/ha)': r.cultivationOfMilletsAreaHa ?? '',
      'Beneficiary of Farmers Exposure (Yes/No)': r.beneficiaryFarmersExposure,
      'Beneficiary of Farmer Field School (FFS) (Yes/No)': r.beneficiaryFfs,
      'Beneficiary of Agro-met Advisory (Yes/No)': r.beneficiaryAgroMetAdvisory,
      'Beneficiary of BRC (Yes/No)': r.beneficiaryBrc,
      'Exp on Seed': r.expOnSeed ?? '',
      'Exp on Sowing': r.expOnSowing ?? '',
      'Exp on Fertilizer': r.expOnFertilizer ?? '',
      'Exp on Weeding': r.expOnWeeding ?? '',
      'Exp on Irrigation': r.expOnIrrigation ?? '',
      'Exp on Tools': r.expOnTools ?? '',
      'Exp. On IPM': r.expOnIpm ?? '',
      'Exp. On NPM': r.expOnNpm ?? '',
      'Other exp': r.otherExp ?? '',
      'Total exp': r.totalExp ?? '',
      'Total production (Kg)': r.totalProductionKg ?? '',
      'Sell value': r.sellValue ?? '',
      'Net Profit': r.netProfit ?? '',
      'Photo-1': r.photo1 ?? '',
      'Photo-2': r.photo2 ?? '',
      'Related documents': r.relatedDocuments ?? '',
    }));
    onExportCSV(flatRows, 'Form8_Crop_Demo_Farmer_Progress');
  };

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.nameOfFarmer.toLowerCase().includes(q) ||
        r.farmerIdSamagra.toLowerCase().includes(q) ||
        r.village.toLowerCase().includes(q) ||
        r.nameOfProject.toLowerCase().includes(q) ||
        r.mainCrop.toLowerCase().includes(q) ||
        r.demoCrop.toLowerCase().includes(q) ||
        r.season.toLowerCase().includes(q)
    );
  }, [records, searchTerm]);

  const detailedRows = useMemo(() => {
    return filteredRecords.map((r, idx) => {
      const cells: Record<string, string | number> = {
        'S.N.': r.sn || idx + 1,
        'Name of Project': r.nameOfProject || '',
        State: r.stateName || '',
        Dist: r.dist || r.districtName || '',
        Tehsil: r.tehsilName || '',
        Block: r.block || r.blockName || '',
        Cluster: r.cluster || r.clusterName || '',
        'Gram Panchayat': r.gramPanchayat || '',
        Village: r.village || r.villageName || '',
        Theme: r.theme || '',
        'Activity name': r.activityName || '',
        Year: r.year ? formatYearFY(r.year, r.sowingTransplantingDate || r.entryDate) : '',
        Season: r.season || '',
        'Entry Month': r.month || '',
        'Entry Date': r.entryDate || '',
        'Farmer ID (Samagra ID)': r.farmerIdSamagra || '',
        'Name of Farmer': r.nameOfFarmer || '',
        'Father/Husband Name': r.fatherHusbandName || '',
        Gender: r.gender || '',
        'Beneficiary Type': r.beneficiaryType || '',
        'Mobile No.': r.mobileNo || '',
        'Total Area (ha)': r.totalAreaHa ?? '',
        'Cultivable Land (ha)': r.cultivableLandHa ?? '',
        'Fallow Land (ha)': r.fallowLandHa ?? '',
        'Area in Kharif (ha)': r.areaInKharifHa ?? '',
        'Area in Rabi (ha)': r.areaInRabiHa ?? '',
        'Demo Area (ha)': r.demoAreaHa ?? '',
        'Is SRI/SCI Demo Farmer?': r.isSriSciDemoFarmer || '',
        'Farm Precise App User?': r.farmPreciseAppUser || '',
        'Main Crop': r.mainCrop || '',
        'Demo Crop': r.demoCrop || '',
        'Sowing / Transplanting Date': r.sowingTransplantingDate || '',
        'Name of Intercrop': r.nameOfIntercrop || '',
        'Plant Space Details': r.plantSpaceDetails || '',
        'Soil Testing': r.soilTesting || '',
        'Crop Rotation (ha)': r.cropRotationHa ?? '',
        'Mixed Cropping (ha)': r.mixedCroppingHa ?? '',
        'Inter Cropping (ha)': r.interCroppingHa ?? '',
        'Dashparni Ark (L)': r.dashparniArkLiter ?? '',
        'NSKE / Neemark (L)': r.nskeNeemarkLiter ?? '',
        'Neemastra (L)': r.neemastraLiter ?? '',
        'Trap Crop Name': r.trapCropName || '',
        'Bird Perches (No.)': r.birdPerchesNo ?? '',
        'Pheromone Trap (No.)': r.pheromoneTrapNo ?? '',
        'Light Trap (No.)': r.lightTrapNo ?? '',
        'Yellow Trap (No.)': r.yellowTrapNo ?? '',
        'Green Manure (ha)': r.greenManureCultivationHa ?? '',
        'Use of FYM': r.useOfFym || '',
        'Composting Pits (FYM)': r.compostingPitsFym || '',
        'Tetra Vermi Bed': r.tetraVermiBed || '',
        'Low Cost Vermi-Bed': r.lowCostVermiBed || '',
        NADEP: r.nadep || '',
        'Amrut Khad Pits': r.amrutKhadPits || '',
        'Seed / Root Treatment': r.seedRootTreatment || '',
        'Use of Waste Decomposer': r.useOfWasteDecomposer || '',
        'Jeevamrut (L)': r.jeevamrutLitre ?? '',
        'Amrut Pani (L)': r.amrutPaniLitre ?? '',
        'Vermi Wash (L)': r.vermiWashLitre ?? '',
        'Crop Residue Mulching': r.cropResidueMulching || '',
        'BBF Area (ha)': r.bbfAreaHa ?? '',
        'Drip Area (ha)': r.dripAreaHa ?? '',
        'Sprinkler Area (ha)': r.sprinklerAreaHa ?? '',
        'Water Budgeting Exercise': r.waterBudgetingExercise || '',
        'Livestock Health Camp (GP)': r.livestockHealthCampGp || '',
        'Goat Rearing': r.goatRearing || '',
        'Backyard Poultry': r.backyardPoultry || '',
        'Cattle / Sheep Penning': r.cattleSheepPenning || '',
        'Promotion of Fodder Crop': r.promotionOfFodderCrop || '',
        Silage: r.silage || '',
        'Kitchen Gardening (ha)': r.kitchenGardeningAreaHa ?? '',
        'Multi-layer Farming (ha)': r.multiLayerFarmingAreaHa ?? '',
        'Cultivation of Millets (ha)': r.cultivationOfMilletsAreaHa ?? '',
        'Farmers Exposure': r.beneficiaryFarmersExposure || '',
        'Farmer Field School (FFS)': r.beneficiaryFfs || '',
        'Agro-met Advisory': r.beneficiaryAgroMetAdvisory || '',
        BRC: r.beneficiaryBrc || '',
        'Exp on Seed (₹)': r.expOnSeed ?? '',
        'Exp on Sowing (₹)': r.expOnSowing ?? '',
        'Exp on Fertilizer (₹)': r.expOnFertilizer ?? '',
        'Exp on Weeding (₹)': r.expOnWeeding ?? '',
        'Exp on Irrigation (₹)': r.expOnIrrigation ?? '',
        'Exp on Tools (₹)': r.expOnTools ?? '',
        'Exp on IPM (₹)': r.expOnIpm ?? '',
        'Exp on NPM (₹)': r.expOnNpm ?? '',
        'Other Exp (₹)': r.otherExp ?? '',
        'Total Exp (₹)': r.totalExp ?? '',
        'Total Production (Kg)': r.totalProductionKg ?? '',
        'Sell Value (₹)': r.sellValue ?? '',
        'Net Profit (₹)': r.netProfit ?? '',
        'Photo-1': r.photo1 || '',
        'Photo-2': r.photo2 || '',
        'Related Documents': r.relatedDocuments || '',
        Organization: r.organizationName || '',
        'Created By': r.createdByEmail || '',
        'Created At': formatAuditDate(r.createdAt),
      };
      return { record: r, cells };
    });
  }, [filteredRecords]);

  const handleExportDetailedCSV = () => {
    const orderedCols = CROP_DEMO_DETAILED_COLUMN_GROUPS.flatMap((g) => g.columns);
    onExportCSV(
      detailedRows.map(({ cells }) => {
        const row: Record<string, string | number> = {};
        for (const col of orderedCols) {
          row[col] = cells[col] ?? '';
        }
        return row;
      }),
      'Form8_Crop_Demo_Detailed_View'
    );
  };

  const showSection = (id: SectionId) => activeSection === 'all' || activeSection === id;

  const stepSection = (dir: -1 | 1) => {
    const stepIds = SECTIONS.filter((s) => s.id !== 'all').map((s) => s.id);
    const idx = stepIds.indexOf(activeSection as any);
    if (idx === -1) {
      setActiveSection(dir === 1 ? stepIds[0] : stepIds[stepIds.length - 1]);
      return;
    }
    const nextIdx = Math.max(0, Math.min(stepIds.length - 1, idx + dir));
    setActiveSection(stepIds[nextIdx]);
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white';
  const labelCls = 'block text-[11px] font-semibold text-slate-700 mb-1';

  const renderYesNoSelect = (label: string, key: keyof FormState) => (
    <div>
      <label className={labelCls}>{label}</label>
      <select
        value={String(form[key])}
        onChange={(e) => setField(key, e.target.value as any)}
        className={inputCls}
      >
        <option value="">-- Select --</option>
        <option value="No">No</option>
        <option value="Yes">Yes</option>
      </select>
    </div>
  );

  const renderNumInput = (label: string, key: keyof FormState, placeholder = '0', step = 'any') => (
    <div>
      <label className={labelCls}>{label}</label>
      <input
        type="number"
        step={step}
        value={String(form[key])}
        onChange={(e) => setField(key, e.target.value as any)}
        placeholder={placeholder}
        className={inputCls}
      />
    </div>
  );

  const renderTextInput = (
    label: string,
    key: keyof FormState,
    placeholder = '',
    required = false,
    datalistId?: string
  ) => (
    <div>
      <label className={labelCls}>
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <input
        type="text"
        list={datalistId}
        required={required}
        value={String(form[key])}
        onChange={(e) => setField(key, e.target.value as any)}
        placeholder={placeholder}
        className={inputCls}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <datalist id="yes-no-suggestions">
        <option value="Yes" />
        <option value="No" />
      </datalist>

      {/* Main Form Card */}
      {!hideEntryForm && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Form Header */}
        <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-emerald-50/80 to-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Wheat className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing
                  ? 'Edit Crop Demo & Farmer Progress Record'
                  : 'Form 8: Comprehensive Crop Demo & Farmer Progress Entry'}
              </h3>
              <p className="text-xs text-slate-500">
                Complete 12-section farmer demonstration sheet: Project, Farmer, Crop, Land, IPM, Nutrient, Soil Moisture, Livestock, Nutrition, Capacity, Expenses & Harvest.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <DropdownManagerButton
              formTitle="Form 8: Crop Demo Register"
              fields={[
                { fieldKey: 'season', label: 'Seasons' },
                { fieldKey: 'crop_demo_theme', label: 'Themes' },
                { fieldKey: 'crop_demo_activity', label: 'Activities' },
                { fieldKey: 'crop_demo_crop', label: 'Crops' },
              ]}
            />
            {isEditing && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </div>

        {/* Section Jump Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
          {SECTIONS.map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition border ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>

        {/* Inline Validation Banner */}
        {formError && (
          <div className="mx-5 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
            <button type="button" onClick={() => setFormError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-6">
          {/* SECTION 1: PROJECT DETAILS */}
          {showSection('project') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                1. Project, Organization & Period Details
              </h4>

              <ProjectGeoLinkSelector
                value={projectGeo}
                onChange={(next) => {
                  setProjectGeo(next);
                  setForm((prev) => ({
                    ...prev,
                    nameOfProject: next.projectName || '',
                    dist: next.districtName || '',
                    block: next.blockName || '',
                    cluster: next.clusterName || '',
                    gramPanchayat: next.gramPanchayat || '',
                    village: (next.villageName || '') as VillageType,
                  }));
                }}
                showVillage
                requiredFields={{ villageName: true }}
              />

              <DatePeriodPicker
                year={form.year}
                onChangeYear={(y) => setField('year', y)}
                month={month}
                onChangeMonth={setMonth}
                date={form.sowingTransplantingDate}
                onChangeDate={(d) => {
                  setField('sowingTransplantingDate', d);
                  const derived = deriveYearMonthFromDate(d);
                  if (derived.month && !month) setMonth(derived.month);
                }}
                dateLabel="Sowing / Entry Date"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {renderTextInput('S.N.', 'sn', 'Auto or manual S.N.')}
                <ManagedDropdown
                  fieldKey="crop_demo_theme"
                  label="Theme"
                  value={form.theme}
                  onChange={(v) => setField('theme', v)}
                  defaultOptions={[
                    'Climate Resilient Agriculture',
                    'Sustainable Agriculture',
                    'Soil & Water Conservation',
                    'Crop Diversification',
                    'Natural Farming',
                  ]}
                />
                <ManagedDropdown
                  fieldKey="crop_demo_activity"
                  label="Activity Name"
                  value={form.activityName}
                  onChange={(v) => setField('activityName', v)}
                  defaultOptions={[
                    'Crop Demonstration',
                    'SRI / SCI Demo',
                    'Seed Replacement Demo',
                    'Multi-layer Farming',
                    'Millet Promotion',
                  ]}
                />
                <ManagedDropdown
                  fieldKey="season"
                  label="Season"
                  value={form.season}
                  onChange={(v) => setField('season', v)}
                  defaultOptions={['Kharif', 'Rabi', 'Zaid', 'Whole Year']}
                />
              </div>
            </section>
          )}

          {/* SECTION 2: FARMER DETAILS */}
          {showSection('farmer') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  2. Farmer Details (Strictly Selected from Beneficiary Master)
                </h4>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <BeneficiarySearchSelect
                  beneficiaries={beneficiaries}
                  onSelect={handleAutofill}
                  selectedUniqueId={selectedMasterUniqueId}
                  selectedName={form.nameOfFarmer}
                  onClear={handleClearFarmer}
                  geoFilter={projectGeo}
                  label="Select Farmer from Beneficiary Master Directory (Required)"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className={labelCls}>Farmer ID (Samagra / Unique ID)</label>
                  <input
                    type="text"
                    readOnly
                    value={form.farmerIdSamagra}
                    placeholder="Auto-filled from Master"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Name of Farmer <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    required
                    value={form.nameOfFarmer}
                    placeholder="Select farmer above"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className={labelCls}>Father/Husband Name</label>
                  <input
                    type="text"
                    readOnly
                    value={form.fatherHusbandName}
                    placeholder="Auto-filled from Master"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className={labelCls}>Gender</label>
                  <input
                    type="text"
                    readOnly
                    value={form.gender}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    Beneficiary type (User group) <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={form.beneficiaryType}
                    onChange={(e) =>
                      setField('beneficiaryType', e.target.value as 'Direct' | 'Indirect' | '')
                    }
                    required
                    className={inputCls}
                  >
                    <option value="">-- Select --</option>
                    <option value="Direct">Direct</option>
                    <option value="Indirect">Indirect</option>
                  </select>
                </div>
                {renderTextInput('Mobile No.', 'mobileNo', '10-digit mobile number')}
                {renderNumInput('Total area (ha)', 'totalAreaHa', '0.00')}
                {renderNumInput('Cultivable land (Ha.)', 'cultivableLandHa', '0.00')}
                {renderNumInput('Fallow / Fellow land (Ha.)', 'fallowLandHa', '0.00')}
                {renderNumInput('Area in Kharif (ha)', 'areaInKharifHa', '0.00')}
                {renderNumInput('Area in Rabi (ha)', 'areaInRabiHa', '0.00')}
                {renderNumInput('Demo area (ha)', 'demoAreaHa', '0.00')}
                {renderYesNoSelect('Is SRI/SCI demo Farmer? (Yes/No)', 'isSriSciDemoFarmer')}
                {renderYesNoSelect('Farm Precise app user (Yes/No)', 'farmPreciseAppUser')}
              </div>
            </section>
          )}

          {/* SECTION 3: CROP DETAILS */}
          {showSection('crop') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                3. Crop Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <ManagedDropdown
                  fieldKey="crop_demo_crop"
                  label="Main Crop"
                  value={form.mainCrop}
                  onChange={(v) => setField('mainCrop', v)}
                  defaultOptions={['Paddy', 'Wheat', 'Maize', 'Kodo Millet', 'Kutki', 'Gram', 'Soybean', 'Pigeon Pea', 'Mustard']}
                />
                <ManagedDropdown
                  fieldKey="crop_demo_crop"
                  label="Demo Crop"
                  value={form.demoCrop}
                  onChange={(v) => setField('demoCrop', v)}
                  defaultOptions={['SRI Paddy', 'Paddy', 'Wheat', 'Maize', 'Kodo Millet', 'Kutki', 'Gram', 'Soybean', 'Pigeon Pea', 'Vegetables']}
                />
                <div>
                  <label className={labelCls}>Sowing / transplanting date</label>
                  <input
                    type="date"
                    value={form.sowingTransplantingDate}
                    onChange={(e) => setField('sowingTransplantingDate', e.target.value)}
                    className={inputCls}
                  />
                </div>
                {renderTextInput('Name of intercrop', 'nameOfIntercrop', 'e.g., Pigeon Pea, Urad')}
                <div className="sm:col-span-2">
                  {renderTextInput(
                    'Plant space details',
                    'plantSpaceDetails',
                    'e.g., 25cm x 25cm (SRI spacing)'
                  )}
                </div>
              </div>
            </section>
          )}

          {/* SECTION 4: LAND MANAGEMENT */}
          {showSection('land') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                4. Land Management
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {renderYesNoSelect('Soil testing (Yes/No)', 'soilTesting')}
                {renderNumInput('Crop Rotation (ha)', 'cropRotationHa', '0.00')}
                {renderNumInput('Mixed cropping (Ha)', 'mixedCroppingHa', '0.00')}
                {renderNumInput('Inter Cropping (ha)', 'interCroppingHa', '0.00')}
              </div>
            </section>
          )}

          {/* SECTION 5: PEST AND DISEASE MANAGEMENT */}
          {showSection('pest') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                5. Pest and Disease Management
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {renderNumInput('Dashparni Ark (liter)', 'dashparniArkLiter', '0')}
                {renderNumInput('NSKE/Neemark (liter)', 'nskeNeemarkLiter', '0')}
                {renderNumInput('Neemastra (liter)', 'neemastraLiter', '0')}
                {renderTextInput('Trap Crop (name of crop)', 'trapCropName', 'e.g., Marigold')}
                {renderNumInput('Bird Perches (No.)', 'birdPerchesNo', '0', '1')}
                {renderNumInput('Pheromone trap (No.)', 'pheromoneTrapNo', '0', '1')}
                {renderNumInput('Light trap (No.)', 'lightTrapNo', '0', '1')}
                {renderNumInput('Yellow Trap (No.)', 'yellowTrapNo', '0', '1')}
              </div>
            </section>
          )}

          {/* SECTION 6: NUTRIENT MANAGEMENT */}
          {showSection('nutrient') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                6. Nutrient Management
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {renderNumInput('Green manure cultivation (ha)', 'greenManureCultivationHa', '0.00')}
                {renderYesNoSelect('Use of FYM (Yes/No)', 'useOfFym')}
                {renderYesNoSelect('Composting pits (FYM) (Yes/No)', 'compostingPitsFym')}
                {renderYesNoSelect('Tetra Vermi bed (Yes/No)', 'tetraVermiBed')}
                {renderYesNoSelect('Low cost vermi-bed (Yes/No)', 'lowCostVermiBed')}
                {renderYesNoSelect('NADEP (Yes/No)', 'nadep')}
                {renderYesNoSelect('Amrut khad pits (Yes/No)', 'amrutKhadPits')}
                {renderYesNoSelect('Seed / Root Treatment (Yes/No)', 'seedRootTreatment')}
                {renderYesNoSelect('Use of Waste decomposer (Yes/No)', 'useOfWasteDecomposer')}
                {renderNumInput('Jeevamrut (litre)', 'jeevamrutLitre', '0')}
                {renderNumInput('Amrut Pani (litre)', 'amrutPaniLitre', '0')}
                {renderNumInput('Vermi Wash (litre)', 'vermiWashLitre', '0')}
              </div>
            </section>
          )}

          {/* SECTION 7: SOIL MOISTURE CONSERVATION */}
          {showSection('moisture') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                7. Soil Moisture Conservation
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {renderYesNoSelect('Crop residue mulching (Yes/No)', 'cropResidueMulching')}
                {renderNumInput('Broad Bed Furrow (BBF) (area/ha)', 'bbfAreaHa', '0.00')}
                {renderNumInput('Drip (area/ha)', 'dripAreaHa', '0.00')}
                {renderNumInput('Sprinkler (area/ha)', 'sprinklerAreaHa', '0.00')}
                {renderTextInput(
                  'Water budgeting exercise',
                  'waterBudgetingExercise',
                  'Yes / No / Details',
                  false,
                  'yes-no-suggestions'
                )}
              </div>
            </section>
          )}

          {/* SECTION 8: LIVESTOCK */}
          {showSection('livestock') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                8. Livestock
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {renderTextInput(
                  'Livestock health camp through Gram panchayat',
                  'livestockHealthCampGp',
                  'Yes / No / No. of animals',
                  false,
                  'yes-no-suggestions'
                )}
                {renderTextInput(
                  'Goat rearing',
                  'goatRearing',
                  'Yes / No / Count',
                  false,
                  'yes-no-suggestions'
                )}
                {renderTextInput(
                  'Back yard poultry',
                  'backyardPoultry',
                  'Yes / No / Count',
                  false,
                  'yes-no-suggestions'
                )}
                {renderTextInput(
                  'Cattle/sheep penning for soil fertility',
                  'cattleSheepPenning',
                  'Yes / No / Area',
                  false,
                  'yes-no-suggestions'
                )}
                {renderTextInput(
                  'Promotion of fodder crop',
                  'promotionOfFodderCrop',
                  'Yes / No / Crop & Area',
                  false,
                  'yes-no-suggestions'
                )}
                {renderTextInput(
                  'Silage',
                  'silage',
                  'Yes / No / Quantity',
                  false,
                  'yes-no-suggestions'
                )}
              </div>
            </section>
          )}

          {/* SECTION 9: NUTRITION */}
          {showSection('nutrition') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                9. Nutrition
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {renderNumInput('Kitchen gardening (area/ha)', 'kitchenGardeningAreaHa', '0.00')}
                {renderNumInput('Multi layer farming (area/ha)', 'multiLayerFarmingAreaHa', '0.00')}
                {renderNumInput('Cultivation of millets (area/ha)', 'cultivationOfMilletsAreaHa', '0.00')}
              </div>
            </section>
          )}

          {/* SECTION 10: CAPACITY BUILDING */}
          {showSection('capacity') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                10. Capacity Building
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {renderYesNoSelect(
                  'Beneficiary of Farmers Exposure (Yes/No)',
                  'beneficiaryFarmersExposure'
                )}
                {renderYesNoSelect(
                  'Beneficiary of Farmer Field School (FFS) (Yes/No)',
                  'beneficiaryFfs'
                )}
                {renderYesNoSelect(
                  'Beneficiary of Agro-met Advisory (Yes/No)',
                  'beneficiaryAgroMetAdvisory'
                )}
                {renderYesNoSelect('Beneficiary of BRC (Yes/No)', 'beneficiaryBrc')}
              </div>
            </section>
          )}

          {/* SECTION 11: EXPENSE DETAILS */}
          {showSection('expense') && (
            <section className="space-y-4 pb-5 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  11. Expense Details (INR ₹)
                </h4>
                <span className="text-xs font-bold text-slate-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-lg">
                  Auto Total Exp: ₹{totalExp.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {renderNumInput('Exp on Seed (₹)', 'expOnSeed', '0')}
                {renderNumInput('Exp on Sowing (₹)', 'expOnSowing', '0')}
                {renderNumInput('Exp on Fertilizer (₹)', 'expOnFertilizer', '0')}
                {renderNumInput('Exp on Weeding (₹)', 'expOnWeeding', '0')}
                {renderNumInput('Exp on Irrigation (₹)', 'expOnIrrigation', '0')}
                {renderNumInput('Exp on Tools (₹)', 'expOnTools', '0')}
                {renderNumInput('Exp. On IPM (₹)', 'expOnIpm', '0')}
                {renderNumInput('Exp. On NPM (₹)', 'expOnNpm', '0')}
                {renderNumInput('Other exp (₹)', 'otherExp', '0')}
                <div>
                  <label className={labelCls}>Total exp (Auto-Calculated ₹)</label>
                  <input
                    type="text"
                    readOnly
                    value={totalExp.toFixed(2)}
                    className="w-full px-3 py-2 border border-amber-200 bg-amber-50/70 rounded-lg text-xs font-bold text-amber-900"
                  />
                </div>
              </div>
            </section>
          )}

          {/* SECTION 12 & 13: HARVESTING DETAILS & DOCUMENTATION */}
          {showSection('harvest') && (
            <section className="space-y-5">
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  12. Harvesting Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {renderNumInput('Total production (Kg)', 'totalProductionKg', '0')}
                  {renderNumInput('Sell value (₹)', 'sellValue', '0')}
                  <div>
                    <label className={labelCls}>Net Profit (Sell Value - Total Exp ₹)</label>
                    <input
                      type="text"
                      readOnly
                      value={form.sellValue.trim() !== '' ? netProfit.toFixed(2) : '—'}
                      className={`w-full px-3 py-2 border rounded-lg text-xs font-bold ${
                        form.sellValue.trim() === ''
                          ? 'border-slate-200 bg-slate-50 text-slate-500'
                          : netProfit >= 0
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  13. Documentation
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {renderTextInput('Photo-1', 'photo1', 'Photo link / filename / reference')}
                  {renderTextInput('Photo-2', 'photo2', 'Photo link / filename / reference')}
                  {renderTextInput(
                    'Related documents',
                    'relatedDocuments',
                    'Document link / reference'
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Footer Navigation & Submit Bar */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {activeSection !== 'all' && (
                <>
                  <button
                    type="button"
                    onClick={() => stepSection(-1)}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev Section
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSection(1)}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                  >
                    Next Section
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setActiveSection(activeSection === 'all' ? 'project' : 'all')}
                className="px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
              >
                {activeSection === 'all' ? 'Step-by-Step View' : 'Show All 12 Sections'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Reset Form
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm"
              >
                {isEditing ? <Check className="w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
                {isEditing ? 'Update Record' : 'Save Crop Demo Record'}
              </button>
            </div>
          </div>
        </form>
      </div>
      )}

      {/* Saved Records Table */}
      {!hideSummaryTable && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Saved Crop Demo & Farmer Progress Records ({filteredRecords.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Switch to Detailed View to inspect every field in separate columns, click the eye icon for a summary card, or export CSV.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold"
              role="group"
              aria-label="Crop Demo table view mode"
            >
              <button
                type="button"
                onClick={() => setTableViewMode('summary')}
                aria-pressed={tableViewMode === 'summary'}
                className={`px-2.5 py-1 rounded-md transition inline-flex items-center gap-1.5 ${
                  tableViewMode === 'summary'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Summary View</span>
              </button>
              <button
                type="button"
                onClick={() => setTableViewMode('detailed')}
                aria-pressed={tableViewMode === 'detailed'}
                className={`px-2.5 py-1 rounded-md transition inline-flex items-center gap-1.5 ${
                  tableViewMode === 'detailed'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Detailed View</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search farmer, crop, village..."
                  className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs w-52 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={
                tableViewMode === 'detailed' ? handleExportDetailedCSV : handleExport
              }
              disabled={
                tableViewMode === 'detailed'
                  ? filteredRecords.length === 0
                  : records.length === 0
              }
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition ${
                tableViewMode === 'detailed'
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {tableViewMode === 'detailed' ? 'Download Detailed CSV' : 'Export CSV'}
              </span>
            </button>
          </div>
        </div>

        {tableViewMode === 'detailed' ? (
          <div className="overflow-x-auto max-h-[68vh]">
            <table className="w-max min-w-full text-[11px] text-left border-collapse">
              <thead className="sticky top-0 z-20">
                <tr>
                  {CROP_DEMO_DETAILED_COLUMN_GROUPS.map((group) => (
                    <th
                      key={group.groupLabel}
                      colSpan={group.columns.length}
                      className={`px-3 py-2 text-center font-bold uppercase tracking-wider text-[10px] border-b border-r border-slate-300 whitespace-nowrap ${group.headerClass}`}
                    >
                      {group.groupLabel}
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    className="px-3 py-2 text-center font-bold uppercase tracking-wider text-[10px] border-b border-l border-slate-300 bg-slate-200 text-slate-900 sticky right-0 z-30 whitespace-nowrap"
                  >
                    Actions
                  </th>
                </tr>
                <tr>
                  {CROP_DEMO_DETAILED_COLUMN_GROUPS.flatMap((group) =>
                    group.columns.map((col) => (
                      <th
                        key={col}
                        className={`px-2.5 py-2 font-semibold border-b border-r border-slate-200 whitespace-nowrap ${group.subHeaderClass}`}
                      >
                        {col}
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {detailedRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        CROP_DEMO_DETAILED_COLUMN_GROUPS.reduce(
                          (sum, g) => sum + g.columns.length,
                          0
                        ) + 1
                      }
                      className="py-10 text-center text-slate-400 text-xs"
                    >
                      No crop demo records saved yet. Fill the form above to add your first entry.
                    </td>
                  </tr>
                ) : (
                  detailedRows.map(({ record: r, cells }, rowIdx) => {
                    const rowBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60';
                    const stickyBg = rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
                    return (
                      <tr
                        key={r.id}
                        className={`${rowBg} hover:bg-emerald-50/40 transition-colors`}
                      >
                        {CROP_DEMO_DETAILED_COLUMN_GROUPS.flatMap((group) =>
                          group.columns.map((col) => {
                            const raw = cells[col];
                            const isEmpty = raw === '' || raw === null || raw === undefined;
                            const isCurrency = CROP_DEMO_CURRENCY_COLUMNS.has(col);
                            const isNumeric =
                              isCurrency ||
                              col.includes('(ha)') ||
                              col.includes('(L)') ||
                              col.includes('(No.)') ||
                              col === 'Total Production (Kg)' ||
                              col === 'S.N.';
                            const display = isEmpty
                              ? null
                              : isCurrency && Number.isFinite(Number(raw))
                                ? `₹${Number(raw).toLocaleString('en-IN')}`
                                : String(raw);
                            return (
                              <td
                                key={col}
                                className={`px-2.5 py-2 border-r border-slate-200 whitespace-nowrap ${
                                  isNumeric ? 'text-right font-mono' : ''
                                } ${
                                  col === 'Name of Farmer' || col === 'Village'
                                    ? 'font-semibold text-slate-900'
                                    : col === 'Demo Crop'
                                      ? 'font-semibold text-emerald-700'
                                      : col === 'Net Profit (₹)' && !isEmpty
                                        ? Number(raw) >= 0
                                          ? 'font-bold text-emerald-700'
                                          : 'font-bold text-rose-600'
                                        : col === 'Total Exp (₹)'
                                          ? 'font-semibold text-slate-900'
                                          : col === 'Farmer ID (Samagra ID)' ||
                                              col === 'Mobile No.'
                                            ? 'font-mono text-slate-700'
                                            : 'text-slate-700'
                                }`}
                              >
                                {display === null ? (
                                  <span className="text-slate-300">—</span>
                                ) : (
                                  display
                                )}
                              </td>
                            );
                          })
                        )}
                        <td
                          className={`px-2.5 py-1.5 text-center border-l border-slate-200 ${stickyBg} sticky right-0 z-10 whitespace-nowrap`}
                        >
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(r)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                              title="View all 12 sections"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(r)}
                              className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                              title="Edit record"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(r.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                              title="Delete record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-bold">S.N.</th>
                <th className="py-2.5 px-4 font-bold">Project & Location</th>
                <th className="py-2.5 px-4 font-bold">Farmer & Samagra ID</th>
                <th className="py-2.5 px-4 font-bold">Crops & Demo Area</th>
                <th className="py-2.5 px-4 font-bold">Total Exp / Sell / Profit</th>
                <th className="py-2.5 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No crop demo records saved yet. Fill the form above to add your first entry.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-slate-500">{r.sn || idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{r.nameOfProject}</div>
                      <div className="text-[11px] text-slate-500">
                        {r.village}
                        {r.block ? ` · ${r.block}` : ''}
                        {r.year
                          ? ` · ${formatYearFY(r.year, r.sowingTransplantingDate || r.entryDate)} (${r.season})`
                          : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{r.nameOfFarmer}</div>
                      <div className="text-[11px] text-slate-500">
                        {r.farmerIdSamagra || '—'} · {r.gender} · {r.beneficiaryType}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-emerald-700">
                        {r.demoCrop || r.mainCrop || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Main: {r.mainCrop || '—'}
                        {r.demoAreaHa !== undefined ? ` · Demo: ${r.demoAreaHa} ha` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-[11px] text-slate-600">
                        Exp: ₹{(r.totalExp ?? 0).toLocaleString('en-IN')} · Sell: ₹
                        {(r.sellValue ?? 0).toLocaleString('en-IN')}
                      </div>
                      <div
                        className={`text-xs font-bold ${
                          (r.netProfit ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        Net Profit: ₹{(r.netProfit ?? 0).toLocaleString('en-IN')}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingRecord(r)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                          title="View all 12 sections"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(r)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                          title="Edit record"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(r.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          title="Delete record"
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
        )}
      </div>
      )}

      {/* Full Record Inspection Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {viewingRecord.nameOfFarmer} — {viewingRecord.nameOfProject}
                </h3>
                <p className="text-xs text-slate-500">
                  {viewingRecord.village} · {viewingRecord.year} ({viewingRecord.season})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-emerald-700 mb-1.5">Project & Farmer Details</div>
                <div>Dist / Block / Cluster: {viewingRecord.dist || '—'} / {viewingRecord.block || '—'} / {viewingRecord.cluster || '—'}</div>
                <div>Gram Panchayat / Village: {viewingRecord.gramPanchayat || '—'} / {viewingRecord.village}</div>
                <div>Theme / Activity: {viewingRecord.theme || '—'} / {viewingRecord.activityName || '—'}</div>
                <div>Samagra ID / Mobile: {viewingRecord.farmerIdSamagra || '—'} / {viewingRecord.mobileNo || '—'}</div>
                <div>Total / Cultivable / Fallow (ha): {viewingRecord.totalAreaHa ?? '—'} / {viewingRecord.cultivableLandHa ?? '—'} / {viewingRecord.fallowLandHa ?? '—'}</div>
                <div>Kharif / Rabi / Demo (ha): {viewingRecord.areaInKharifHa ?? '—'} / {viewingRecord.areaInRabiHa ?? '—'} / {viewingRecord.demoAreaHa ?? '—'}</div>
                <div>SRI/SCI Demo: {viewingRecord.isSriSciDemoFarmer} · Farm Precise App: {viewingRecord.farmPreciseAppUser}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-emerald-700 mb-1.5">Crop & Land Management</div>
                <div>Main / Demo Crop: {viewingRecord.mainCrop || '—'} / {viewingRecord.demoCrop || '—'}</div>
                <div>Sowing Date: {viewingRecord.sowingTransplantingDate || '—'}</div>
                <div>Intercrop / Plant Space: {viewingRecord.nameOfIntercrop || '—'} / {viewingRecord.plantSpaceDetails || '—'}</div>
                <div>Soil Testing: {viewingRecord.soilTesting}</div>
                <div>Rotation / Mixed / Inter Cropping (ha): {viewingRecord.cropRotationHa ?? '—'} / {viewingRecord.mixedCroppingHa ?? '—'} / {viewingRecord.interCroppingHa ?? '—'}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-emerald-700 mb-1.5">Pest, Disease & Nutrient Management</div>
                <div>Dashparni / NSKE / Neemastra (L): {viewingRecord.dashparniArkLiter ?? '—'} / {viewingRecord.nskeNeemarkLiter ?? '—'} / {viewingRecord.neemastraLiter ?? '—'}</div>
                <div>Trap Crop: {viewingRecord.trapCropName || '—'} · Bird/Pheromone/Light/Yellow: {viewingRecord.birdPerchesNo ?? 0}/{viewingRecord.pheromoneTrapNo ?? 0}/{viewingRecord.lightTrapNo ?? 0}/{viewingRecord.yellowTrapNo ?? 0}</div>
                <div>Green Manure (ha): {viewingRecord.greenManureCultivationHa ?? '—'} · FYM: {viewingRecord.useOfFym} · Composting Pits: {viewingRecord.compostingPitsFym}</div>
                <div>Tetra Vermi: {viewingRecord.tetraVermiBed} · Low-cost Vermi: {viewingRecord.lowCostVermiBed} · NADEP: {viewingRecord.nadep} · Amrut Khad: {viewingRecord.amrutKhadPits}</div>
                <div>Seed/Root Treatment: {viewingRecord.seedRootTreatment} · Waste Decomposer: {viewingRecord.useOfWasteDecomposer}</div>
                <div>Jeevamrut / Amrut Pani / Vermi Wash (L): {viewingRecord.jeevamrutLitre ?? '—'} / {viewingRecord.amrutPaniLitre ?? '—'} / {viewingRecord.vermiWashLitre ?? '—'}</div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-emerald-700 mb-1.5">Soil Moisture, Livestock, Nutrition & Capacity</div>
                <div>Mulching: {viewingRecord.cropResidueMulching} · BBF / Drip / Sprinkler (ha): {viewingRecord.bbfAreaHa ?? '—'} / {viewingRecord.dripAreaHa ?? '—'} / {viewingRecord.sprinklerAreaHa ?? '—'}</div>
                <div>Water Budgeting: {viewingRecord.waterBudgetingExercise || '—'}</div>
                <div>Livestock Camp / Goat / Poultry: {viewingRecord.livestockHealthCampGp || '—'} / {viewingRecord.goatRearing || '—'} / {viewingRecord.backyardPoultry || '—'}</div>
                <div>Penning / Fodder / Silage: {viewingRecord.cattleSheepPenning || '—'} / {viewingRecord.promotionOfFodderCrop || '—'} / {viewingRecord.silage || '—'}</div>
                <div>Kitchen Garden / Multi-layer / Millets (ha): {viewingRecord.kitchenGardeningAreaHa ?? '—'} / {viewingRecord.multiLayerFarmingAreaHa ?? '—'} / {viewingRecord.cultivationOfMilletsAreaHa ?? '—'}</div>
                <div>Exposure / FFS / Agro-met / BRC: {viewingRecord.beneficiaryFarmersExposure} / {viewingRecord.beneficiaryFfs} / {viewingRecord.beneficiaryAgroMetAdvisory} / {viewingRecord.beneficiaryBrc}</div>
              </div>

              <div className="md:col-span-2 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                <div className="font-bold text-emerald-800 mb-1.5">Expenses, Harvesting & Documentation</div>
                <div>
                  Expenses (₹): Seed {viewingRecord.expOnSeed ?? 0} · Sowing {viewingRecord.expOnSowing ?? 0} · Fertilizer {viewingRecord.expOnFertilizer ?? 0} · Weeding {viewingRecord.expOnWeeding ?? 0} · Irrigation {viewingRecord.expOnIrrigation ?? 0} · Tools {viewingRecord.expOnTools ?? 0} · IPM {viewingRecord.expOnIpm ?? 0} · NPM {viewingRecord.expOnNpm ?? 0} · Other {viewingRecord.otherExp ?? 0}
                </div>
                <div className="font-bold text-slate-900">
                  Total Expense: ₹{viewingRecord.totalExp ?? 0} · Production: {viewingRecord.totalProductionKg ?? '—'} Kg · Sell Value: ₹{viewingRecord.sellValue ?? 0} · Net Profit: ₹{viewingRecord.netProfit ?? 0}
                </div>
                <div>
                  Docs: Photo-1 ({viewingRecord.photo1 || '—'}) · Photo-2 ({viewingRecord.photo2 || '—'}) · Related ({viewingRecord.relatedDocuments || '—'})
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const rec = viewingRecord;
                  setViewingRecord(null);
                  handleEdit(rec);
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition flex items-center gap-1.5"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Open in Form & Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
