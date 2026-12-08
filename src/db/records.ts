/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  stripNulls,
  toIsoString,
} from './index';
import {
  buildAuditGeoMetadata,
  buildGeoUpdateMetadata,
  createFormDocument,
  deleteFormDocument,
  fetchFormDocuments,
  FORM_COLLECTIONS,
  getFormDocumentById,
  sanitizeFirestorePayload,
  sanitizeFirestoreValue,
  subscribeFormDocuments,
  updateFormDocument,
} from '../services/firestoreForms';
import type { ModuleKey } from '../types';
import { resolveTenantAdminUid, type DbUser } from './users';
import {
  canAccessOrganization,
  canAccessProject,
  canAccessVillage,
  canEditForm,
  canModifyRecord,
  getEffectiveAssignedOrgIds,
  getEffectivePermissions,
  MODULE_TO_FORM_KEY,
} from '../lib/roles';
import { validateBeneficiaryCombinationUniqueId } from '../lib/beneficiaryId';

const VALID_MODULES = Object.keys(FORM_COLLECTIONS) as ModuleKey[];

export function isValidModuleKey(value: string): value is ModuleKey {
  return VALID_MODULES.includes(value as ModuleKey);
}

function getCollectionName(module: ModuleKey): string {
  return FORM_COLLECTIONS[module];
}

function asString(v: unknown, fallback = '', maxLen = 2000): string {
  if (typeof v === 'string') return v.trim().slice(0, maxLen);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v).slice(0, maxLen);
  return fallback;
}

function asOptionalString(v: unknown, maxLen = 2000): string | null {
  if (typeof v === 'string' && v.trim().length > 0) return v.trim().slice(0, maxLen);
  return null;
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asOptionalNumber(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : null;
}

function asInt(v: unknown, fallback = 0): number {
  return Math.round(asNumber(v, fallback));
}

function asOptionalInt(v: unknown): number | null {
  const n = asOptionalNumber(v);
  return n !== null ? Math.round(n) : null;
}

function asGender(v: unknown): 'Male' | 'Female' | 'Other' {
  const s = asString(v, 'Male', 20);
  if (s === 'Female' || s === 'Other') return s;
  return 'Male';
}

function asBeneficiaryType(v: unknown): 'Direct' | 'Indirect' {
  return asString(v, 'Direct', 20) === 'Indirect' ? 'Indirect' : 'Direct';
}

function asWorkStatus(v: unknown): 'Planned' | 'In Progress' | 'Completed' | 'Delayed' {
  const s = asString(v, 'Planned', 30);
  if (s === 'In Progress' || s === 'Completed' || s === 'Delayed') return s;
  return 'Planned';
}

function asWaterStatus(v: unknown): 'Safe' | 'Unsafe' {
  return asString(v, 'Safe', 20) === 'Unsafe' ? 'Unsafe' : 'Safe';
}

function asGaugeType(v: unknown): 'Manual / Ordinary' | 'Automatic (AWS)' {
  return asString(v, 'Manual / Ordinary', 40) === 'Automatic (AWS)'
    ? 'Automatic (AWS)'
    : 'Manual / Ordinary';
}

function asMonitoringFrequency(v: unknown): 'Monthly' | 'Pre & Post Monsoon' {
  return asString(v, 'Monthly', 40) === 'Pre & Post Monsoon'
    ? 'Pre & Post Monsoon'
    : 'Monthly';
}

function serializeDoc(id: string, raw: Record<string, any>) {
  const { updatedAt: _u, createdAt, ...rest } = raw;
  return stripNulls({
    ...rest,
    id,
    createdAt: toIsoString(createdAt),
  });
}

function getVillageFilter(user: DbUser): string[] | null {
  const perms = getEffectivePermissions(user);
  if (perms.canViewAllVillages) return null;
  if (!user.assignedVillages || user.assignedVillages.length === 0) return null;
  return user.assignedVillages.slice(0, 30);
}

function getOrganizationFilter(user: DbUser): string[] | null {
  if (user.role === 'admin') return null;
  const orgIds = getEffectiveAssignedOrgIds(user);
  return orgIds.length > 0 ? orgIds.slice(0, 30) : null;
}

function getProjectFilter(user: DbUser): string[] | null {
  if (user.role === 'admin') return null;
  if (!Array.isArray(user.assignedProjectIds) || user.assignedProjectIds.length === 0) {
    return null;
  }
  return user.assignedProjectIds.slice(0, 30);
}

function filterRecordsByScope(
  records: any[],
  tenantAdminUid: string,
  orgFilter: string[] | null,
  projectFilter: string[] | null,
  villageFilter: string[] | null
): any[] {
  let out = records.filter(
    (r) => !r.ownerAdminUid || String(r.ownerAdminUid).trim() === tenantAdminUid
  );
  if (projectFilter && orgFilter && orgFilter.length > 0) {
    const allowedOrgs = new Set(orgFilter);
    out = out.filter(
      (r) => !r.organizationId || allowedOrgs.has(String(r.organizationId).trim())
    );
  }
  if (!projectFilter && (!orgFilter || orgFilter.length === 0) && villageFilter && villageFilter.length > 0) {
    const allowed = new Set(villageFilter.map((v) => v.toLowerCase()));
    out = out.filter((r) => allowed.has(String(r.village || '').trim().toLowerCase()));
  }
  return out;
}

function buildMutableFields(
  module: ModuleKey,
  body: Record<string, unknown>
): Record<string, unknown> {
  switch (module) {
    case 'beneficiaries': {
      const aadhaarVal = asOptionalString(body.aadhaarNo, 20);
      if (aadhaarVal && !/^\d{12}$/.test(aadhaarVal)) {
        throw new Error('Aadhaar Number must be exactly 12 digits.');
      }
      const mobileVal = asOptionalString(body.mobileNo, 30);
      if (mobileVal && !/^\d{10}$/.test(mobileVal)) {
        throw new Error('Mobile Number must be exactly 10 digits.');
      }
      return {
        uniqueId: asString(body.uniqueId, '', 120) || sanitizeDocId(),
        name: asString(body.name, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        village: asString(body.village, '', 120),
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        samagraId: asOptionalString(body.samagraId, 100),
        aadhaarNo: aadhaarVal,
        mobileNo: mobileVal,
        hamletTola: asOptionalString(body.hamletTola, 120),
        headOfHH: asOptionalString(body.headOfHH, 20),
        category: asOptionalString(body.category, 120),
      };
    }

    case 'activities':
      return {
        cluster: asString(body.cluster, '', 120),
        village: asString(body.village, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        unit1Name: asString(body.unit1Name, '', 100),
        unit1Value: asNumber(body.unit1Value),
        unit2Name: asOptionalString(body.unit2Name, 100),
        unit2Value: asOptionalNumber(body.unit2Value),
        unit3Name: asOptionalString(body.unit3Name, 100),
        unit3Value: asOptionalNumber(body.unit3Value),
        remark: asOptionalString(body.remark, 1000),
      };

    case 'trainings':
      return {
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        nameOfParticipant: asString(body.nameOfParticipant, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        mobileNo: asString(body.mobileNo, '', 30),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        dateOfTrainingMeeting: asString(body.dateOfTrainingMeeting, '', 40),
        year: asString(body.year, '', 40),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        agenda: asString(body.agenda, '', 1000),
        remarks: asOptionalString(body.remarks, 1000),
      };

    case 'nutritionLogs':
      return {
        cluster: asString(body.cluster, '', 120),
        village: asString(body.village, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        areaHa: asNumber(body.areaHa),
        remark: asOptionalString(body.remark, 1000),
      };

    case 'convergences':
      return {
        cluster: asString(body.cluster, '', 120),
        village: asString(body.village, '', 120),
        samagraId: asString(body.samagraId, '', 100),
        nameOfBeneficiary: asString(body.nameOfBeneficiary, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        theme: asString(body.theme, '', 160),
        khasraNo: asString(body.khasraNo, '', 120),
        areaPlannedHa: asNumber(body.areaPlannedHa),
        nameOfDepartment: asString(body.nameOfDepartment, '', 200),
        typesOfActivitiesWork: asString(body.typesOfActivitiesWork, '', 200),
        activityName: asString(body.activityName, '', 240),
        length: asOptionalNumber(body.length),
        width: asOptionalNumber(body.width),
        height: asOptionalNumber(body.height),
        volumeCum: asOptionalNumber(body.volumeCum),
        capacityCrLiter: asOptionalNumber(body.capacityCrLiter),
        lat: asOptionalNumber(body.lat),
        long: asOptionalNumber(body.long),
        implementationBy: asString(body.implementationBy, '', 200),
        scheme: asString(body.scheme, '', 200),
        estimatedAmount: asNumber(body.estimatedAmount),
        planSubmittedDate: asOptionalString(body.planSubmittedDate, 40),
        sanctionDate: asOptionalString(body.sanctionDate, 40),
        tsAs: asOptionalString(body.tsAs, 120),
        areaCoveredHa: asOptionalNumber(body.areaCoveredHa),
        workStatus: asWorkStatus(body.workStatus),
        workStartingDate: asOptionalString(body.workStartingDate, 40),
        workCompletionDate: asOptionalString(body.workCompletionDate, 40),
        completionYear: asOptionalString(body.completionYear, 40),
        actualExpenses: asOptionalNumber(body.actualExpenses),
        evidencePhoto: asOptionalString(body.evidencePhoto, 500),
        evidenceProceedings: asOptionalString(body.evidenceProceedings, 500),
        evidenceLetter: asOptionalString(body.evidenceLetter, 500),
      };

    case 'sprinklers':
      return {
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        year: asString(body.year, '', 40),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        theme: asString(body.theme, '', 160),
        activity: asString(body.activity, '', 240),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        khasraNo: asString(body.khasraNo, '', 120),
        contributionAmount: asNumber(body.contributionAmount),
        receiptNo: asString(body.receiptNo, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        mobileNo: asString(body.mobileNo, '', 30),
        areaCoveredHac: asNumber(body.areaCoveredHac),
        photo1: asOptionalString(body.photo1, 500),
        photo2: asOptionalString(body.photo2, 500),
        relatedDocuments: asOptionalString(body.relatedDocuments, 500),
      };

    case 'ffsLogs':
      return {
        nameOfProject: asString(body.nameOfProject, '', 200),
        dist: asString(body.dist, '', 120),
        block: asString(body.block, '', 120),
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        dateOfFFS: asString(body.dateOfFFS, '', 40),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        uniqueId: asString(body.uniqueId, '', 120),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        mobileNo: asString(body.mobileNo, '', 30),
        totalPresenceIncludingPrevious: asInt(body.totalPresenceIncludingPrevious),
        totalPresenceInExposureVisit: asInt(body.totalPresenceInExposureVisit),
        nameOfCrop: asString(body.nameOfCrop, '', 120),
        topicOfFFS: asString(body.topicOfFFS, '', 300),
      };

    case 'vdcMeetings':
      return {
        village: asString(body.village, '', 120),
        placeOfMeeting: asString(body.placeOfMeeting, '', 200),
        year: asString(body.year, '', 40),
        date: asString(body.date, '', 40),
        nameOfParticipant: asString(body.nameOfParticipant, '', 160),
        headOfHH: asString(body.headOfHH, 'Yes', 20),
        hamletTola: asString(body.hamletTola, '', 120),
        samagraIdNo: asString(body.samagraIdNo, '', 100),
        mobileNo: asString(body.mobileNo, '', 30),
        meetingsAttended: asInt(body.meetingsAttended, 1),
        agenda: asString(body.agenda, '', 1000),
        decisionTaken: asString(body.decisionTaken, '', 1000),
        activityImplementation: asString(body.activityImplementation, '', 1000),
      };

    case 'cropDemoRecords': {
      const expSeed = asOptionalNumber(body.expOnSeed);
      const expSowing = asOptionalNumber(body.expOnSowing);
      const expFert = asOptionalNumber(body.expOnFertilizer);
      const expWeed = asOptionalNumber(body.expOnWeeding);
      const expIrr = asOptionalNumber(body.expOnIrrigation);
      const expTools = asOptionalNumber(body.expOnTools);
      const expIpm = asOptionalNumber(body.expOnIpm);
      const expNpm = asOptionalNumber(body.expOnNpm);
      const expOther = asOptionalNumber(body.otherExp);
      const computedTotalExp =
        asOptionalNumber(body.totalExp) ??
        Number(
          (
            (expSeed || 0) +
            (expSowing || 0) +
            (expFert || 0) +
            (expWeed || 0) +
            (expIrr || 0) +
            (expTools || 0) +
            (expIpm || 0) +
            (expNpm || 0) +
            (expOther || 0)
          ).toFixed(2)
        );
      const sellVal = asOptionalNumber(body.sellValue);
      const computedNetProfit =
        asOptionalNumber(body.netProfit) ??
        (sellVal !== null ? Number((sellVal - computedTotalExp).toFixed(2)) : null);

      return {
        sn: asOptionalString(body.sn, 40),
        nameOfProject: asString(body.nameOfProject, '', 200),
        dist: asString(body.dist, '', 120),
        block: asString(body.block, '', 120),
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        farmerIdSamagra: asString(body.farmerIdSamagra, '', 100),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        totalAreaHa: asOptionalNumber(body.totalAreaHa),
        cultivableLandHa: asOptionalNumber(body.cultivableLandHa),
        fallowLandHa: asOptionalNumber(body.fallowLandHa),
        areaInKharifHa: asOptionalNumber(body.areaInKharifHa),
        areaInRabiHa: asOptionalNumber(body.areaInRabiHa),
        demoAreaHa: asOptionalNumber(body.demoAreaHa),
        isSriSciDemoFarmer: asString(body.isSriSciDemoFarmer, 'No', 20),
        farmPreciseAppUser: asString(body.farmPreciseAppUser, 'No', 20),
        mobileNo: asString(body.mobileNo, '', 30),
        mainCrop: asString(body.mainCrop, '', 120),
        demoCrop: asString(body.demoCrop, '', 120),
        sowingTransplantingDate: asOptionalString(body.sowingTransplantingDate, 40),
        nameOfIntercrop: asOptionalString(body.nameOfIntercrop, 120),
        plantSpaceDetails: asOptionalString(body.plantSpaceDetails, 200),
        soilTesting: asString(body.soilTesting, 'No', 20),
        cropRotationHa: asOptionalNumber(body.cropRotationHa),
        mixedCroppingHa: asOptionalNumber(body.mixedCroppingHa),
        interCroppingHa: asOptionalNumber(body.interCroppingHa),
        dashparniArkLiter: asOptionalNumber(body.dashparniArkLiter),
        nskeNeemarkLiter: asOptionalNumber(body.nskeNeemarkLiter),
        neemastraLiter: asOptionalNumber(body.neemastraLiter),
        trapCropName: asOptionalString(body.trapCropName, 120),
        birdPerchesNo: asOptionalInt(body.birdPerchesNo),
        pheromoneTrapNo: asOptionalInt(body.pheromoneTrapNo),
        lightTrapNo: asOptionalInt(body.lightTrapNo),
        yellowTrapNo: asOptionalInt(body.yellowTrapNo),
        greenManureCultivationHa: asOptionalNumber(body.greenManureCultivationHa),
        useOfFym: asString(body.useOfFym, 'No', 20),
        compostingPitsFym: asString(body.compostingPitsFym, 'No', 20),
        tetraVermiBed: asString(body.tetraVermiBed, 'No', 20),
        lowCostVermiBed: asString(body.lowCostVermiBed, 'No', 20),
        nadep: asString(body.nadep, 'No', 20),
        amrutKhadPits: asString(body.amrutKhadPits, 'No', 20),
        seedRootTreatment: asString(body.seedRootTreatment, 'No', 20),
        useOfWasteDecomposer: asString(body.useOfWasteDecomposer, 'No', 20),
        jeevamrutLitre: asOptionalNumber(body.jeevamrutLitre),
        amrutPaniLitre: asOptionalNumber(body.amrutPaniLitre),
        vermiWashLitre: asOptionalNumber(body.vermiWashLitre),
        cropResidueMulching: asString(body.cropResidueMulching, 'No', 20),
        bbfAreaHa: asOptionalNumber(body.bbfAreaHa),
        dripAreaHa: asOptionalNumber(body.dripAreaHa),
        sprinklerAreaHa: asOptionalNumber(body.sprinklerAreaHa),
        waterBudgetingExercise: asOptionalString(body.waterBudgetingExercise, 200),
        livestockHealthCampGp: asOptionalString(body.livestockHealthCampGp, 200),
        goatRearing: asOptionalString(body.goatRearing, 200),
        backyardPoultry: asOptionalString(body.backyardPoultry, 200),
        cattleSheepPenning: asOptionalString(body.cattleSheepPenning, 200),
        promotionOfFodderCrop: asOptionalString(body.promotionOfFodderCrop, 200),
        silage: asOptionalString(body.silage, 200),
        kitchenGardeningAreaHa: asOptionalNumber(body.kitchenGardeningAreaHa),
        multiLayerFarmingAreaHa: asOptionalNumber(body.multiLayerFarmingAreaHa),
        cultivationOfMilletsAreaHa: asOptionalNumber(body.cultivationOfMilletsAreaHa),
        beneficiaryFarmersExposure: asString(body.beneficiaryFarmersExposure, 'No', 20),
        beneficiaryFfs: asString(body.beneficiaryFfs, 'No', 20),
        beneficiaryAgroMetAdvisory: asString(body.beneficiaryAgroMetAdvisory, 'No', 20),
        beneficiaryBrc: asString(body.beneficiaryBrc, 'No', 20),
        expOnSeed: expSeed,
        expOnSowing: expSowing,
        expOnFertilizer: expFert,
        expOnWeeding: expWeed,
        expOnIrrigation: expIrr,
        expOnTools: expTools,
        expOnIpm: expIpm,
        expOnNpm: expNpm,
        otherExp: expOther,
        totalExp: computedTotalExp,
        totalProductionKg: asOptionalNumber(body.totalProductionKg),
        sellValue: sellVal,
        netProfit: computedNetProfit,
        photo1: asOptionalString(body.photo1, 500),
        photo2: asOptionalString(body.photo2, 500),
        relatedDocuments: asOptionalString(body.relatedDocuments, 500),
      };
    }

    case 'waterBudgets': {
      const budgetData =
        body.budgetData && typeof body.budgetData === 'object'
          ? (sanitizeFirestoreValue(body.budgetData) as Record<string, unknown>)
          : {};
      return {
        village: asString(body.village, '', 120),
        monthYear: asString(body.monthYear, '', 60),
        villageAreaHa: asNumber(body.villageAreaHa),
        rainfallMm: asNumber(body.rainfallMm),
        totalRainfallWater: asNumber(body.totalRainfallWater),
        totalNaturalWater: asNumber(body.totalNaturalWater),
        structuresWater: asNumber(body.structuresWater),
        importedWater: asNumber(body.importedWater),
        totalAvailableWater: asNumber(body.totalAvailableWater),
        drinkingWaterNeed: asNumber(body.drinkingWaterNeed),
        nonAgriEtLoss: asNumber(body.nonAgriEtLoss),
        waterLeftForCrops: asNumber(body.waterLeftForCrops),
        kharifTotalWater: asNumber(body.kharifTotalWater),
        kharifWaterIndex: asNumber(body.kharifWaterIndex),
        remainingAfterKharif: asNumber(body.remainingAfterKharif),
        rabiSummerTotalWater: asNumber(body.rabiSummerTotalWater),
        finalWaterBalance: asNumber(body.finalWaterBalance),
        rabiWaterIndex: asNumber(body.rabiWaterIndex),
        status: asWaterStatus(body.status),
        budgetData,
      };
    }

    case 'netPlans': {
      const netPlanData =
        body.netPlanData && typeof body.netPlanData === 'object'
          ? (sanitizeFirestoreValue(body.netPlanData) as Record<string, unknown>)
          : {};
      const irrigatedLandHa = asNumber(body.irrigatedLandHa);
      const unirrigatedLandHa = asNumber(body.unirrigatedLandHa);
      const wastelandHa = asNumber(body.wastelandHa);
      const totalAreaRaw = asOptionalNumber(body.totalAreaHa);
      const totalAreaHa =
        totalAreaRaw !== null
          ? totalAreaRaw
          : Number((irrigatedLandHa + unirrigatedLandHa + wastelandHa).toFixed(3));
      return {
        village: asString(body.village, '', 120),
        farmerName: asString(body.farmerName, '', 160),
        uniqueId: asString(body.uniqueId, '', 120),
        khasraNo: asString(body.khasraNo, '', 120),
        planDate: asString(body.planDate, '', 40),
        totalAreaHa,
        irrigatedLandHa,
        unirrigatedLandHa,
        wastelandHa,
        netPlanData,
      };
    }

    case 'rainfallLogs': {
      const rainfallData =
        body.rainfallData && typeof body.rainfallData === 'object'
          ? (sanitizeFirestoreValue(body.rainfallData) as Record<string, unknown>)
          : { entries: {} };
      const monthNumber = Math.min(12, Math.max(1, asInt(body.monthNumber, 1)));
      return {
        village: asString(body.village, '', 120),
        villageCode: asString(body.villageCode, '', 60),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        stationId: asString(body.stationId, '', 80),
        gaugeType: asGaugeType(body.gaugeType),
        gpsCoordinates: asString(body.gpsCoordinates, '', 100),
        year: asString(body.year, String(new Date().getFullYear()), 10),
        month: asString(body.month, '', 40),
        monthNumber,
        monthYear: asString(body.monthYear, '', 60),
        observerName: asString(body.observerName, '', 160),
        observerMobile: asString(body.observerMobile, '', 30),
        standardObservationTime: asString(
          body.standardObservationTime,
          '08:30 AM IST',
          40
        ),
        totalMonthlyRainfallMm: Number(asNumber(body.totalMonthlyRainfallMm).toFixed(2)),
        normalRainfallMm: asOptionalNumber(body.normalRainfallMm),
        totalRainyDays: Math.max(0, asInt(body.totalRainyDays)),
        totalDryDays: Math.max(0, asInt(body.totalDryDays)),
        highest24HrRainfallMm: Number(asNumber(body.highest24HrRainfallMm).toFixed(2)),
        highest24HrDate: asString(body.highest24HrDate, '', 40),
        departureFromNormalPct: asOptionalNumber(body.departureFromNormalPct),
        observerSignatureDate: asString(body.observerSignatureDate, '', 120),
        verifiedByDate: asString(body.verifiedByDate, '', 120),
        rainfallData,
      };
    }

    case 'dugwellLogs': {
      const dugwellData =
        body.dugwellData && typeof body.dugwellData === 'object'
          ? (sanitizeFirestoreValue(body.dugwellData) as Record<string, unknown>)
          : { baselineWells: [], measurementLogs: [] };
      const preAvg = asOptionalNumber(body.preMonsoonAvgBglM);
      const postAvg = asOptionalNumber(body.postMonsoonAvgBglM);
      const netRiseRaw = asOptionalNumber(body.netSeasonalRiseM);
      const netSeasonalRiseM =
        netRiseRaw !== null
          ? Number(netRiseRaw.toFixed(2))
          : preAvg !== null && postAvg !== null
            ? Number((preAvg - postAvg).toFixed(2))
            : null;
      return {
        village: asString(body.village, '', 120),
        villageCode: asString(body.villageCode, '', 60),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        watershedName: asString(body.watershedName, '', 160),
        hydrologicalYear: asString(body.hydrologicalYear, '', 40),
        monitoringFrequency: asMonitoringFrequency(body.monitoringFrequency),
        observerName: asString(body.observerName, '', 160),
        totalObservationWells: Math.max(0, asInt(body.totalObservationWells)),
        totalMeasurementsLogged: Math.max(0, asInt(body.totalMeasurementsLogged)),
        preMonsoonAvgBglM: preAvg !== null ? Number(preAvg.toFixed(2)) : null,
        postMonsoonAvgBglM: postAvg !== null ? Number(postAvg.toFixed(2)) : null,
        netSeasonalRiseM,
        totalDrySiltedWells: Math.max(0, asInt(body.totalDrySiltedWells)),
        observerSignature: asString(body.observerSignature, '', 160),
        verifiedBy: asString(body.verifiedBy, '', 160),
        dugwellData,
      };
    }

    case 'cropCuttingLogs': {
      const cropCuttingData =
        body.cropCuttingData && typeof body.cropCuttingData === 'object'
          ? (sanitizeFirestoreValue(body.cropCuttingData) as Record<string, unknown>)
          : { rows: [] };
      const avgDemo = asOptionalNumber(body.avgDemoProductivityKgHa);
      const avgCtrl = asOptionalNumber(body.avgControlProductivityKgHa);
      const gainRaw = asOptionalNumber(body.productivityGainPct);
      const productivityGainPct =
        gainRaw !== null
          ? Number(gainRaw.toFixed(2))
          : avgDemo !== null && avgCtrl !== null && avgCtrl > 0
            ? Number((((avgDemo - avgCtrl) / avgCtrl) * 100).toFixed(2))
            : null;
      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        crop: asString(body.crop, '', 120),
        totalFarmerRows: Math.max(0, asInt(body.totalFarmerRows)),
        avgDemoProductivityKgHa: avgDemo !== null ? Number(avgDemo.toFixed(2)) : null,
        avgControlProductivityKgHa: avgCtrl !== null ? Number(avgCtrl.toFixed(2)) : null,
        productivityGainPct,
        observerName: asString(body.observerName, '', 160),
        cropCuttingData,
      };
    }
  }
}

function buildRecordQueryFilters(
  user: DbUser,
  tenantAdminUid: string,
  projectFilter: string[] | null,
  orgFilter: string[] | null
) {
  if (user.role === 'admin') {
    return [{ field: 'ownerAdminUid', op: '==' as const, value: tenantAdminUid }];
  }
  if (projectFilter) {
    return [{ field: 'projectId', op: 'in' as const, value: projectFilter }];
  }
  if (orgFilter && orgFilter.length > 0) {
    if (orgFilter.length === 1) {
      return [{ field: 'organizationId', op: '==' as const, value: orgFilter[0] }];
    }
    return [{ field: 'organizationId', op: 'in' as const, value: orgFilter.slice(0, 30) }];
  }
  return [{ field: 'ownerAdminUid', op: '==' as const, value: tenantAdminUid }];
}

async function fetchModuleList(
  module: ModuleKey,
  user: DbUser,
  tenantAdminUid: string,
  projectFilter: string[] | null,
  orgFilter: string[] | null,
  villageFilter: string[] | null
) {
  const colName = getCollectionName(module);
  const filters = buildRecordQueryFilters(user, tenantAdminUid, projectFilter, orgFilter);
  const docs = await fetchFormDocuments(colName, {
    filters,
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  const rows = docs.map((d) => serializeDoc(d.id, d.data));
  return filterRecordsByScope(rows, tenantAdminUid, orgFilter, projectFilter, villageFilter);
}

export async function fetchModuleRecords(module: ModuleKey, user: DbUser) {
  const tenantAdminUid = resolveTenantAdminUid(user);
  const projectFilter = getProjectFilter(user);
  const orgFilter = getOrganizationFilter(user);
  const villageFilter = getVillageFilter(user);
  return fetchModuleList(module, user, tenantAdminUid, projectFilter, orgFilter, villageFilter);
}

export function subscribeModuleRecords(
  module: ModuleKey,
  user: DbUser,
  onData: (records: any[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const colName = getCollectionName(module);
  const tenantAdminUid = resolveTenantAdminUid(user);
  const projectFilter = getProjectFilter(user);
  const orgFilter = getOrganizationFilter(user);
  const villageFilter = getVillageFilter(user);
  const filters = buildRecordQueryFilters(user, tenantAdminUid, projectFilter, orgFilter);
  return subscribeFormDocuments(
    colName,
    {
      filters,
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => {
      const rows = docs.map((d) => serializeDoc(d.id, d.data));
      onData(filterRecordsByScope(rows, tenantAdminUid, orgFilter, projectFilter, villageFilter));
    },
    onError
  );
}

/**
 * Subscribes in real time (via Firestore onSnapshot) to all 10 domain form
 * collections for the authenticated user, returning a combined unsubscribe fn.
 */
export function subscribeAllModuleDataForUser(
  user: DbUser,
  onModuleUpdate: (module: ModuleKey, records: any[]) => void,
  options: {
    onInitialSyncComplete?: () => void;
    onError?: (module: ModuleKey, error: unknown) => void;
  } = {}
): Unsubscribe {
  const pending = new Set<ModuleKey>(VALID_MODULES);
  let notifiedInitial = false;

  const markReady = (mod: ModuleKey) => {
    pending.delete(mod);
    if (!notifiedInitial && pending.size === 0) {
      notifiedInitial = true;
      options.onInitialSyncComplete?.();
    }
  };

  const unsubscribers = VALID_MODULES.map((mod) =>
    subscribeModuleRecords(
      mod,
      user,
      (records) => {
        onModuleUpdate(mod, records);
        markReady(mod);
      },
      (err) => {
        markReady(mod);
        options.onError?.(mod, err);
      }
    )
  );

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export async function getAllModuleDataForUser(user: DbUser) {
  const tenantAdminUid = resolveTenantAdminUid(user);
  const projectFilter = getProjectFilter(user);
  const orgFilter = getOrganizationFilter(user);
  const villageFilter = getVillageFilter(user);

  const keys: ModuleKey[] = [
    'beneficiaries',
    'activities',
    'trainings',
    'nutritionLogs',
    'convergences',
    'sprinklers',
    'ffsLogs',
    'vdcMeetings',
    'cropDemoRecords',
    'waterBudgets',
    'netPlans',
    'rainfallLogs',
    'dugwellLogs',
    'cropCuttingLogs',
  ];

  const settled = await Promise.allSettled(
    keys.map((key) =>
      fetchModuleList(key, user, tenantAdminUid, projectFilter, orgFilter, villageFilter)
    )
  );

  const result: Record<ModuleKey, any[]> = {
    beneficiaries: [],
    activities: [],
    trainings: [],
    nutritionLogs: [],
    convergences: [],
    sprinklers: [],
    ffsLogs: [],
    vdcMeetings: [],
    cropDemoRecords: [],
    waterBudgets: [],
    netPlans: [],
    rainfallLogs: [],
    dugwellLogs: [],
    cropCuttingLogs: [],
  };
  const errors: Partial<Record<ModuleKey, unknown>> = {};

  settled.forEach((outcome, idx) => {
    const key = keys[idx];
    if (outcome.status === 'fulfilled') {
      result[key] = outcome.value;
    } else {
      errors[key] = outcome.reason;
    }
  });

  if (Object.keys(errors).length === keys.length) {
    throw errors.beneficiaries ?? new Error('Unable to load records from Firestore.');
  }

  return {
    ...result,
    _errors: errors,
  };
}

async function fetchScopedBeneficiariesForUniqueness(actor: DbUser) {
  const tenantAdminUid = resolveTenantAdminUid(actor);
  const filters = buildRecordQueryFilters(
    actor,
    tenantAdminUid,
    getProjectFilter(actor),
    getOrganizationFilter(actor)
  );
  try {
    return await fetchFormDocuments('beneficiaries', { filters });
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (
      msg.includes('permission') ||
      msg.includes('insufficient')
    ) {
      try {
        return await fetchFormDocuments('beneficiaries', {
          filters: [{ field: 'createdByUid', op: '==' as const, value: actor.uid }],
        });
      } catch {
        return [];
      }
    }
    throw err;
  }
}

async function ensureUniqueBeneficiaryAadhaar(
  aadhaarNo: unknown,
  actor: DbUser,
  excludeDocId?: string
): Promise<void> {
  if (typeof aadhaarNo !== 'string' || !/^\d{12}$/.test(aadhaarNo.trim())) {
    return;
  }
  const cleanAadhaar = aadhaarNo.trim();
  const docs = await fetchScopedBeneficiariesForUniqueness(actor);
  const duplicate = docs.find(
    (d) =>
      d.id !== excludeDocId &&
      String(d.data?.aadhaarNo || '').trim() === cleanAadhaar
  );
  if (duplicate) {
    const existingName = String(duplicate.data?.name || 'another beneficiary').trim();
    const existingUniqueId = String(duplicate.data?.uniqueId || '').trim();
    throw new Error(
      `Duplicate Beneficiary: Aadhaar Number ${cleanAadhaar} is already registered to ${existingName}${existingUniqueId ? ` (ID #${existingUniqueId})` : ''}.`
    );
  }
}

async function ensureUniqueBeneficiaryUniqueId(
  uniqueId: unknown,
  actor: DbUser,
  excludeDocId?: string
): Promise<void> {
  if (typeof uniqueId !== 'string' || !uniqueId.trim()) {
    return;
  }
  const cleanUniqueId = uniqueId.trim().toUpperCase();
  const docs = await fetchScopedBeneficiariesForUniqueness(actor);
  const duplicate = docs.find(
    (d) =>
      d.id !== excludeDocId &&
      String(d.data?.uniqueId || '').trim().toUpperCase() === cleanUniqueId
  );
  if (duplicate) {
    const existingName = String(duplicate.data?.name || 'another beneficiary').trim();
    throw new Error(
      `Duplicate Unique ID: ${cleanUniqueId} is already assigned to ${existingName}.`
    );
  }
}

export async function createModuleRecord(
  module: ModuleKey,
  body: Record<string, unknown>,
  actor: DbUser
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canCreateRecords) {
    throw new Error('Your role or form permissions do not allow creating records.');
  }

  const formKey = MODULE_TO_FORM_KEY[module];
  if (formKey && !canEditForm(actor, formKey)) {
    throw new Error(
      'This form is set to View Only or Hidden in your assigned permissions. You cannot add new records here.'
    );
  }

  const village = asString(body.village, '', 120);
  if (!village) {
    throw new Error('A valid village must be selected.');
  }
  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  const targetOrgId = asOptionalString(body.organizationId, 128);
  if (targetOrgId && !canAccessOrganization(actor.role, actorOrgIds, targetOrgId)) {
    throw new Error(
      'Access denied. Please select one of your assigned organizations before submitting this form.'
    );
  }
  const targetProjectId = asOptionalString(body.projectId, 128);
  if (!canAccessProject(actor.role, actor.assignedProjectIds, targetProjectId)) {
    throw new Error(
      'Access denied. Please select one of your assigned projects before submitting this form.'
    );
  }
  if (!canAccessVillage(actor.role, actor.assignedVillages, village)) {
    throw new Error(
      actor.role === 'field_worker'
        ? `Field Workers can view records of all project villages, but can only submit forms for their own assigned village(s) (${actor.assignedVillages.join(', ')}).`
        : `Access denied. Your account is not authorized to submit records for ${village}.`
    );
  }

  const colName = getCollectionName(module);
  const mutableFields = buildMutableFields(module, body);

  if (module === 'beneficiaries') {
    const comboErr = validateBeneficiaryCombinationUniqueId(
      String(mutableFields.uniqueId || ''),
      {
        stateName: asString(body.stateName, '', 120),
        districtName: asString(body.districtName, '', 120),
        blockName: asString(body.blockName, '', 120),
        villageName: village,
      }
    );
    if (comboErr) {
      throw new Error(comboErr);
    }
    mutableFields.uniqueId = String(mutableFields.uniqueId || '').trim().toUpperCase();
    await ensureUniqueBeneficiaryUniqueId(mutableFields.uniqueId, actor);
    if (mutableFields.aadhaarNo) {
      await ensureUniqueBeneficiaryAadhaar(mutableFields.aadhaarNo, actor);
    }
  }

  const fieldsToSave =
    module === 'beneficiaries' ? stripNulls(mutableFields) : mutableFields;

  const saved = await createFormDocument(colName, fieldsToSave, actor, {
    rawBody: { ...body, village },
    includeAuditGeo: true,
    includeUpdatedAt: true,
  });
  return serializeDoc(saved.id, saved.data);
}

export async function updateModuleRecord(
  module: ModuleKey,
  id: string,
  body: Record<string, unknown>,
  actor: DbUser
) {
  const colName = getCollectionName(module);
  const docId = sanitizeDocId(id);

  const existingDoc = await getFormDocumentById(colName, docId);
  if (!existingDoc) {
    throw new Error('Record not found.');
  }
  const existing = existingDoc.data;
  const actorTenantUid = resolveTenantAdminUid(actor);
  if (existing.ownerAdminUid && String(existing.ownerAdminUid) !== actorTenantUid) {
    throw new Error('Access denied. This record belongs to another administrator workspace.');
  }

  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  if (
    existing.organizationId &&
    !canAccessOrganization(actor.role, actorOrgIds, String(existing.organizationId))
  ) {
    throw new Error('Access denied. This record belongs to another organization.');
  }

  const existingProjectId = existing.projectId ? String(existing.projectId) : null;
  if (!canAccessProject(actor.role, actor.assignedProjectIds, existingProjectId)) {
    throw new Error('Access denied. This record belongs to another project.');
  }

  const formKey = MODULE_TO_FORM_KEY[module];
  if (formKey && !canEditForm(actor, formKey)) {
    throw new Error(
      'This form is set to View Only or Hidden in your assigned permissions. You cannot modify records here.'
    );
  }

  if (
    !canModifyRecord(
      actor.role,
      actor.uid,
      actor.assignedVillages,
      String(existing.village || ''),
      existing.createdByUid ? String(existing.createdByUid) : null,
      actor.assignedProjectIds,
      existingProjectId,
      actor.accessMode
    )
  ) {
    throw new Error(
      actor.role === 'field_worker'
        ? 'Field Workers can view records of all project villages, but can only edit forms for their own assigned village(s).'
        : 'Access denied. You cannot modify records outside your assigned scope.'
    );
  }

  const targetVillage = asString(body.village, String(existing.village || ''), 120);
  if (
    !targetVillage ||
    !canAccessVillage(actor.role, actor.assignedVillages, targetVillage)
  ) {
    throw new Error(
      actor.role === 'field_worker'
        ? `Field Workers can only save edits under their own assigned village(s) (${actor.assignedVillages.join(', ')}).`
        : `You are not authorized to move this record to ${targetVillage}.`
    );
  }

  // Prevent Field Workers and Team Members from reassigning record organization or project
  const safeBody: Record<string, unknown> =
    actor.role === 'field_worker' || actor.role === 'team_member'
      ? {
          ...body,
          village: targetVillage,
          organizationId: existing.organizationId ?? body.organizationId,
          organizationName: existing.organizationName ?? body.organizationName,
          projectId: existing.projectId ?? body.projectId,
          projectName: existing.projectName ?? body.projectName,
        }
      : { ...body, village: targetVillage };

  const targetOrgId = asOptionalString(safeBody.organizationId, 128);
  if (targetOrgId && !canAccessOrganization(actor.role, actorOrgIds, targetOrgId)) {
    throw new Error('Access denied. You cannot move this record to an unassigned organization.');
  }
  const targetProjectId = asOptionalString(safeBody.projectId, 128);
  if (!canAccessProject(actor.role, actor.assignedProjectIds, targetProjectId)) {
    throw new Error('Access denied. You cannot move this record to an unassigned project.');
  }

  const updatePayload = {
    ...buildMutableFields(module, safeBody),
    ...buildGeoUpdateMetadata(actor, safeBody),
  };
  if (module === 'beneficiaries') {
    const incomingUniqueId = String(updatePayload.uniqueId || '').trim().toUpperCase();
    const existingUniqueId = String(existing.uniqueId || '').trim().toUpperCase();
    if (incomingUniqueId && incomingUniqueId !== existingUniqueId) {
      const comboErr = validateBeneficiaryCombinationUniqueId(incomingUniqueId, {
        stateName: asString(safeBody.stateName, String(existing.stateName || ''), 120),
        districtName: asString(safeBody.districtName, String(existing.districtName || ''), 120),
        blockName: asString(safeBody.blockName, String(existing.blockName || ''), 120),
        villageName: targetVillage,
      });
      if (comboErr) {
        throw new Error(comboErr);
      }
      updatePayload.uniqueId = incomingUniqueId;
    }
    await ensureUniqueBeneficiaryUniqueId(updatePayload.uniqueId, actor, docId);
    if (updatePayload.aadhaarNo) {
      await ensureUniqueBeneficiaryAadhaar(updatePayload.aadhaarNo, actor, docId);
    }
  }
  const finalUpdatePayload =
    module === 'beneficiaries'
      ? Object.fromEntries(
          Object.entries(updatePayload).filter(
            ([k, v]) => v !== null || k in existing
          )
        )
      : updatePayload;
  const refreshed = await updateFormDocument(colName, docId, finalUpdatePayload);
  return serializeDoc(refreshed.id, refreshed.data);
}

export async function deleteModuleRecord(
  module: ModuleKey,
  id: string,
  actor: DbUser
): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canDeleteRecords) {
    throw new Error('Access denied. Your role does not have permission to delete records.');
  }

  const colName = getCollectionName(module);
  const docId = sanitizeDocId(id);

  const existingDoc = await getFormDocumentById(colName, docId);
  if (!existingDoc) return false;

  const actorTenantUid = resolveTenantAdminUid(actor);
  if (existingDoc.data.ownerAdminUid && String(existingDoc.data.ownerAdminUid) !== actorTenantUid) {
    throw new Error('Access denied. This record belongs to another administrator workspace.');
  }

  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  if (
    existingDoc.data.organizationId &&
    !canAccessOrganization(actor.role, actorOrgIds, String(existingDoc.data.organizationId))
  ) {
    throw new Error('Access denied. This record belongs to another organization.');
  }

  const existingProjectId = existingDoc.data.projectId
    ? String(existingDoc.data.projectId)
    : null;
  if (!canAccessProject(actor.role, actor.assignedProjectIds, existingProjectId)) {
    throw new Error('Access denied. This record belongs to another project.');
  }

  if (
    !canAccessVillage(
      actor.role,
      actor.assignedVillages,
      String(existingDoc.data.village || '')
    )
  ) {
    throw new Error('Access denied. You cannot delete records outside your assigned villages.');
  }

  return deleteFormDocument(colName, docId);
}

export async function seedAllModuleData(
  seedData: Partial<Record<ModuleKey, any[]>>,
  actor: DbUser
) {
  if (actor.role !== 'admin') {
    throw new Error('Only Administrators can populate demo data.');
  }

  try {
    const tenantUid = resolveTenantAdminUid(actor);
    const existingCheck = await getDocs(
      query(
        collection(db, 'beneficiaries'),
        where('ownerAdminUid', '==', tenantUid),
        limit(1)
      )
    );
    if (!existingCheck.empty) {
      throw new Error('Demo data can only be populated when the catalog is empty.');
    }
  } catch (error: any) {
    if (error instanceof Error && error.message.includes('when the catalog is empty')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, 'beneficiaries');
  }

  const operations: Array<{ colName: string; docId: string; data: Record<string, unknown> }> = [];

  for (const mod of VALID_MODULES) {
    const rows = seedData[mod];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const colName = getCollectionName(mod);
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const rawRow = row as Record<string, unknown>;
      const docId = sanitizeDocId(rawRow.id);
      operations.push({
        colName,
        docId,
        data: {
          ...sanitizeFirestorePayload(buildMutableFields(mod, rawRow)),
          ...sanitizeFirestorePayload(buildAuditGeoMetadata(actor, rawRow)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
      const slice = operations.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of slice) {
        batch.set(doc(db, op.colName, op.docId), op.data);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_batch');
  }
}
