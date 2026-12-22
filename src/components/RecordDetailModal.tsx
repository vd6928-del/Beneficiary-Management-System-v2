/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Download, Edit2, Eye, Paperclip, X } from 'lucide-react';
import { formatMonthYearFY, formatYearFY } from './FormFieldControls';
import {
  downloadTempFormAttachment,
  formatFileSize,
  parseTempFormAttachment,
} from '../utils/tempFormAttachments';

interface RecordDetailModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  record: Record<string, any> | null;
  onClose: () => void;
  onEdit?: () => void;
  canEdit?: boolean;
  extraContent?: React.ReactNode;
}

const HIDDEN_KEYS = new Set([
  'id',
  'createdByUid',
  'assignedVillages',
  'organizationId',
  'projectId',
  'role',
  'costCategoryId',
  'costCentreId',
  'budgetData',
  'netPlanData',
  'rainfallData',
  'dugwellData',
  'cropCuttingData',
  'landRecordId',
  'cropEntries',
]);

function formatLabel(key: string): string {
  const customLabels: Record<string, string> = {
    meetingId: 'Meeting Alphanumeric Unique ID',
    uniqueId: 'Beneficiary Unique ID',
    nameOfFarmer: 'Farmer Name',
    nameOfParticipant: 'Participant Name',
    nameOfBeneficiary: 'Beneficiary Name',
    farmerName: 'Beneficiary / Farmer Name',
    fatherHusbandName: 'Father / Husband Name',
    gender: 'Gender',
    organizationName: 'Organization',
    projectName: 'Project Name',
    nameOfProject: 'Project Name',
    costCategoryName: 'Cost Category',
    costCentreName: 'Cost Centre',
    stateName: 'State',
    districtName: 'District',
    dist: 'District',
    tehsilName: 'Tehsil',
    blockName: 'Block',
    block: 'Block',
    clusterName: 'Cluster',
    cluster: 'Cluster',
    village: 'Village',
    villageName: 'Village',
    gramPanchayat: 'Gram Panchayat',
    samagraId: 'Samagra ID',
    samagraIdNo: 'Samagra ID',
    aadhaarNo: 'Aadhaar Number',
    farmerIdSamagra: 'Farmer ID / Samagra',
    mobileNo: 'Mobile Number',
    headOfHH: 'Head of Household',
    category: 'Category',
    hamletTola: 'Hamlet / Tola',
    surveySeason: 'Crop & Area Survey Season',
    surveyYear: 'Crop & Area Survey Year',
    landOwnership: 'Land Ownership',
    soilType: 'Soil Type',
    totalAreaHa: 'Total Area (ha)',
    totalAreaSownHa: 'Total Area Sown (ha)',
    otherUseTypes: 'Area in Other Use',
    otherUseAreaBreakdown: 'Other Use Area Breakdown (ha)',
    totalAreaInOtherUseHa: 'Total Area in Other Use (ha)',
    fallowAreaHa: 'Fallow Area (ha)',
    numberOfCropsSown: 'Number of Crops Sown',
    cropNamesSummary: 'Crop Name(s)',
    irrigationSystem: 'Irrigation System / Arrangement',
    irrigatedAreaSprinklerHa: 'Irrigated Area by Sprinkler / Nozzle (ha)',
    irrigatedAreaDripHa: 'Irrigated Area by Drip (ha)',
    irrigatedAreaRaingunHa: 'Irrigated Area by Raingun (ha)',
    irrigatedAreaSurfaceFloodHa: 'Irrigated Area by Surface / Flood (ha)',
    totalIrrigatedAreaHa: 'Total Irrigated Area (ha)',
    sourceAreaDugWellHa: 'Source Area: Dug Well (ha)',
    sourceAreaTubewellHa: 'Source Area: Tubewell (ha)',
    sourceAreaRiverHa: 'Source Area: River (ha)',
    sourceAreaFarmPondHa: 'Source Area: Farm Pond (ha)',
    sourceAreaCheckDamHa: 'Source Area: Check Dam (ha)',
    sourceAreaEarthenCheckDamHa: 'Source Area: Earthen Check Dam (ha)',
    sourceAreaOtherStructureHa: 'Source Area: Other Structure (ha)',
    otherSourceStructureName: 'Other Source / Structure Name',
    sourceWiseTotalIrrigatedAreaHa: 'Source-Wise Rabi Irrigated Area (ha)',
    irrigationSupportedBy: 'Source of Irrigation Supported By',
    totalProductionQuintal: 'Total Production (Quintal)',
    grossValueOfProduce: 'Gross Value of Produce (₹)',
    costOfCultivation: 'Cost of Cultivation (₹)',
    netIncome: 'Net Income (₹)',
    beneficiaryType: 'Beneficiary Type',
    entryDate: 'Entry Date',
    dateOfTrainingMeeting: 'Training / Meeting Date',
    dateOfFFS: 'FFS Date',
    planDate: 'Plan Date',
    monthYear: 'Month & Year',
    areaHa: 'Area (Ha)',
    areaPlannedHa: 'Planned Area (Ha)',
    areaCoveredHa: 'Covered Area (Ha)',
    areaCoveredHac: 'Area Covered (Ha)',
    estimatedAmount: 'Estimated Amount (₹)',
    actualExpenses: 'Actual Expenses (₹)',
    contributionAmount: 'Contribution Amount (₹)',
    khasraNo: 'Khasra No.',
    villageCode: 'Village Code',
    watershedName: 'Watershed / Micro-Watershed',
    hydrologicalYear: 'Hydrological Year',
    monitoringFrequency: 'Monitoring Frequency',
    observerName: 'Facilitator / Observer Name',
    totalObservationWells: 'Observation Wells Logged',
    totalMeasurementsLogged: 'Water Level Readings Logged',
    preMonsoonAvgBglM: 'Pre-Monsoon Avg (May, m bgl)',
    postMonsoonAvgBglM: 'Post-Monsoon Avg (Nov, m bgl)',
    netSeasonalRiseM: 'Net Seasonal Rise / Recharge (m)',
    totalDrySiltedWells: 'Dry / Silted Wells Observed',
    observerSignature: 'Observer Signature',
    verifiedBy: 'Verified By (Coordinator / Engineer)',
    totalFarmerRows: 'Farmer Plots Logged',
    avgDemoProductivityKgHa: 'Avg Demo Productivity (kg/ha)',
    avgControlProductivityKgHa: 'Avg Control Productivity (kg/ha)',
    productivityGainPct: 'Demo vs Control Gain (%)',
    ownershipType: 'Ownership Type',
    khasraNumber: 'Khasra / Survey Number',
    landType: 'Land Type',
    soilTypes: 'Soil Type(s)',
    totalLandHoldingHa: 'Total Land Holding (ha)',
    cultivableAreaHa: 'Cultivable Area (ha)',
    netSownAreaHa: 'Net Sown Area (ha)',
    kharifSownAreaHa: 'Kharif Sown Area (ha)',
    kharifFallowLandHa: 'Kharif Fallow Land (ha)',
    rabiSownAreaHa: 'Rabi Sown Area (ha)',
    rabiFallowLandHa: 'Rabi Fallow Land (ha)',
    zayadSownAreaHa: 'Zayad Sown Area (ha)',
    zayadFallowLandHa: 'Zayad Fallow Land (ha)',
    irrigationSources: 'Irrigation Source(s)',
    irrigationSourceAreas: 'Irrigation Source Area (ha)',
    irrigationStatus: 'Irrigation Status',
    majorKharifCrops: 'Major Kharif Crops',
    majorRabiCrops: 'Major Rabi Crops',
    horticulturePlantationAreaHa: 'Horticulture / Plantation Area (ha)',
    majorZayadiCrops: 'Major Zayadi Crops',
    microIrrigationSystems: 'Irrigation Method(s)',
    irrigationMethodAreas: 'Irrigation Method Area (ha)',
    landSlope: 'Land Slope / Topography',
    forestRevenueLandType: 'Forest / Revenue Land Type',
    existingTreesCount: 'Existing Fruit / Timber Trees',
    fodderPastureAreaHa: 'Fodder / Pasture Area (ha)',
    barrenWastelandNonAgriAreaHa: 'Barren Land / Wasteland / Non-Agricultural Area (ha)',
    bushesScrubLandAreaHa: 'a. Bushes / Scrub Land (ha)',
    stonyLandAreaHa: 'b. Stony Land (ha)',
    cultivableWastelandAreaHa: 'Cultivable / Culturable Wasteland (ha)',
    organicFarmingAreaHa: 'Organic / Natural Farming Area (ha)',
    familyUniqueId: 'Family Unique ID',
    memberUniqueId: 'Member Unique ID',
    totalRakbaHa: 'Total Rakba (ha)',
    reportingPeriod: 'Reporting Period',
    reportingPeriodDetail: 'Month / Quarter / Season',
    cropSeasonFilter: 'Crop Season Filter',
    cropsSelected: 'Selected Crops',
    organicFertilizers: 'Organic Fertilizers (Tab 1)',
    fertilizerCropUsages: 'Fertilizer Crop-Wise Usage',
    fertilizerTotalQuintal: 'Fertilizer Total (Quintal)',
    fertilizerTotalLiter: 'Fertilizer Total (Liter)',
    fertilizerTotalCoveredAreaHa: 'Fertilizer Covered Area (ha)',
    organicFormulations: 'Organic Formulations (Tab 2)',
    formulationCropUsages: 'Formulation Crop-Wise Usage',
    formulationTotalQuintal: 'Formulation Total (Quintal)',
    formulationTotalLiter: 'Formulation Total (Liter)',
    formulationTotalCoveredAreaHa: 'Formulation Covered Area (ha)',
    ownership: 'Ownership',
    ownershipOtherName: 'Other Ownership Name',
    beneficiaryName: 'Beneficiary Name',
    aadhaarNumber: 'Aadhaar Number',
    mobileNumber: 'Mobile Number',
    structureType: 'Structure Type',
    workYear: 'Year of Work',
    workMonth: 'Month of Work',
    workStartingDate: 'Work Starting Date',
    workEndDate: 'Work End Date',
    workStatus: 'Work Status',
    typeOfWork: 'Type of Work',
    estimatedCost: 'Estimated Cost (₹)',
    totalActualExpenses: 'Total Actual Expenses (₹)',
    cashContribution: 'Cash Contribution (₹)',
    kindShramdanContribution: 'Kind / Shramdan Contribution (₹)',
    totalContribution: 'Total Contribution (₹)',
    avgWidthM: 'Average Width (m)',
    avgHeightDepthM: 'Average Height / Depth (m)',
    avgLengthOrBackwaterM: 'Average Length / Backwater Length (m)',
    volumeM3: 'Volume (m³)',
    storageCapacityTcm: 'Storage Capacity (TCM)',
    beforeWorkPhoto: 'Before Work Photo (Geo-tagged)',
    beforeWorkPhotoGps: 'Before Photo GPS',
    beforeWorkPhotoCapturedAt: 'Before Photo Captured At',
    duringWorkPhoto: 'During Work Photo (Geo-tagged)',
    duringWorkPhotoGps: 'During Photo GPS',
    duringWorkPhotoCapturedAt: 'During Photo Captured At',
    afterWorkPhoto: 'After Work Photo (Geo-tagged)',
    afterWorkPhotoGps: 'After Photo GPS',
    afterWorkPhotoCapturedAt: 'After Photo Captured At',
    gpsCoordinates: 'GPS Coordinates (Lat / Long)',
    createdByEmail: 'Recorded By',
    createdAt: 'Created At',
  };
  if (customLabels[key]) return customLabels[key];
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

const VERBATIM_ID_KEY_RE =
  /(samagra|aadhaar|mobile|phone|account|ifsc|gstin|pan|pinCode|pincode|uniqueId|khasra|voucher|receipt|stationId|villageCode|meetingId|grantCode|budgetCode)/i;

function formatValue(val: unknown, key?: string): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'string' && val.trim() === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (key === 'year' || key === 'completionYear' || key === 'hydrologicalYear') {
    return formatYearFY(String(val)) || String(val);
  }
  if (key === 'monthYear') {
    return formatMonthYearFY(String(val)) || String(val);
  }
  if (key && VERBATIM_ID_KEY_RE.test(key)) {
    return String(val).trim() || '—';
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : '—';
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return '—';
    if (val.every((item) => typeof item === 'string' || typeof item === 'number')) {
      return val.join(', ');
    }
    if (
      val.every(
        (item) =>
          item &&
          typeof item === 'object' &&
          'cropName' in (item as Record<string, unknown>)
      )
    ) {
      return val
        .map((item) => {
          const u = item as Record<string, unknown>;
          const inputPart = u.inputName ? ` — ${String(u.inputName)}` : '';
          return `${String(u.cropName)}${inputPart}: ${u.quantityUsed ?? 0} ${u.unit ?? 'Quintal'} (${u.coveredAreaHa ?? 0} ha)`;
        })
        .join('; ');
    }
    return `${val.length} items`;
  }
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return String(val);
}

export default function RecordDetailModal({
  isOpen,
  title,
  subtitle,
  record,
  onClose,
  onEdit,
  canEdit = true,
  extraContent,
}: RecordDetailModalProps) {
  if (!isOpen || !record) return null;

  const entries = Object.entries(record).filter(
    ([key, val]) =>
      !HIDDEN_KEYS.has(key) &&
      val !== undefined &&
      val !== null &&
      val !== '' &&
      (typeof val !== 'object' ||
        (Array.isArray(val) &&
          val.length > 0 &&
          (val.every((item) => typeof item === 'string' || typeof item === 'number') ||
            val.every(
              (item) =>
                item &&
                typeof item === 'object' &&
                'cropName' in (item as Record<string, unknown>)
            ))))
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">{title}</h3>
              {subtitle && (
                <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit();
                }}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit Record</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {entries.map(([key, value]) => {
              const attachment = parseTempFormAttachment(value);
              return (
                <div
                  key={key}
                  className="p-3 rounded-xl bg-slate-50/70 border border-slate-100"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {formatLabel(key)}
                  </div>
                  {attachment ? (
                    <div className="mt-1.5 space-y-2">
                      {attachment.kind === 'photo' && (
                        <img
                          src={attachment.dataUrl}
                          alt={attachment.name}
                          className="max-h-40 rounded-lg border border-slate-200 object-contain bg-white"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 truncate">
                          <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className="truncate">{attachment.name}</span>
                          {attachment.size > 0 && (
                            <span className="text-[10px] text-slate-400 shrink-0">
                              ({formatFileSize(attachment.size)})
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadTempFormAttachment(attachment)}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm font-semibold text-slate-800 mt-1 break-words">
                      {formatValue(value, key)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {Array.isArray(record.participants) && record.participants.length > 0 && (
            <div className="mt-4 border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                Meeting Participants ({record.participants.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-white border-b border-slate-200 text-slate-500">
                      <th className="px-3 py-1.5 font-semibold w-8">#</th>
                      <th className="px-3 py-1.5 font-semibold">Unique ID</th>
                      <th className="px-3 py-1.5 font-semibold">Beneficiary Name</th>
                      <th className="px-3 py-1.5 font-semibold">Father / Husband Name</th>
                      <th className="px-3 py-1.5 font-semibold">Gender</th>
                      <th className="px-3 py-1.5 font-semibold">Category</th>
                      <th className="px-3 py-1.5 font-semibold">Hamlet / Tola</th>
                      <th className="px-3 py-1.5 font-semibold">Aadhaar No.</th>
                      <th className="px-3 py-1.5 font-semibold">Mobile</th>
                      <th className="px-3 py-1.5 font-semibold">Type</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {record.participants.map((p: any, idx: number) => (
                      <tr key={`${p.uniqueId || idx}-${idx}`}>
                        <td className="px-3 py-1.5 font-mono tabular-nums text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-1.5 font-mono font-semibold text-indigo-800 whitespace-nowrap">
                          #{p.uniqueId || '—'}
                        </td>
                        <td className="px-3 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                          {p.nameOfParticipant || '—'}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                          {p.fatherHusbandName || '—'}
                        </td>
                        <td className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                          {p.gender || '—'}
                        </td>
                        <td className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                          {p.category || '—'}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                          {p.hamletTola || '—'}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.aadhaarNo || '—'}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.mobileNo || '—'}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">
                          {p.beneficiaryType || record.beneficiaryType || 'Direct'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {extraContent}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold transition"
          >
            Close
          </button>
          {canEdit && onEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit();
              }}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Open in Form &amp; Edit</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
