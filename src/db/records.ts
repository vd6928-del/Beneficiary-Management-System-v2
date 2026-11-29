/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  stripNulls,
  toIsoString,
} from './index';
import type { ModuleKey } from '../types';
import { VILLAGES } from '../types';
import type { DbUser } from './users';
import { canAccessVillage, canModifyRecord, getRoleMetadata } from '../lib/roles';

const MODULE_COLLECTION_MAP: Record<ModuleKey, string> = {
  beneficiaries: 'beneficiaries',
  activities: 'cra_activities',
  trainings: 'trainings_meetings',
  nutritionLogs: 'health_nutrition',
  convergences: 'convergences',
  sprinklers: 'sprinklers',
  ffsLogs: 'ffs_logs',
  vdcMeetings: 'vdc_meetings',
  cropDemoRecords: 'crop_demo_records',
  waterBudgets: 'water_budgets',
};

const VALID_MODULES = Object.keys(MODULE_COLLECTION_MAP) as ModuleKey[];

export function isValidModuleKey(value: string): value is ModuleKey {
  return VALID_MODULES.includes(value as ModuleKey);
}

function getCollectionName(module: ModuleKey): string {
  return MODULE_COLLECTION_MAP[module];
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

function serializeDoc(id: string, raw: Record<string, any>) {
  const { updatedAt: _u, createdAt, ...rest } = raw;
  return stripNulls({
    ...rest,
    id,
    createdAt: toIsoString(createdAt),
  });
}

function getVillageFilter(user: DbUser): string[] | null {
  const perms = getRoleMetadata(user.role).permissions;
  if (perms.canViewAllVillages) return null;
  if (!user.assignedVillages || user.assignedVillages.length === 0) return null;
  return user.assignedVillages.slice(0, 20);
}

function buildMutableFields(
  module: ModuleKey,
  body: Record<string, unknown>
): Record<string, unknown> {
  switch (module) {
    case 'beneficiaries':
      return {
        uniqueId: asString(body.uniqueId, '', 120) || sanitizeDocId(),
        name: asString(body.name, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        village: asString(body.village, '', 120),
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        samagraId: asOptionalString(body.samagraId, 100),
        mobileNo: asOptionalString(body.mobileNo, 30),
        hamletTola: asOptionalString(body.hamletTola, 120),
        headOfHH: asOptionalString(body.headOfHH, 20),
      };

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
          ? (body.budgetData as Record<string, unknown>)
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
  }
}

async function fetchModuleList(module: ModuleKey, villageFilter: string[] | null) {
  const colName = getCollectionName(module);
  try {
    const colRef = collection(db, colName);
    const q = villageFilter
      ? query(colRef, where('village', 'in', villageFilter))
      : colRef;
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => serializeDoc(d.id, d.data()))
      .sort((a: any, b: any) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function getAllModuleDataForUser(user: DbUser) {
  const villageFilter = getVillageFilter(user);

  const [
    beneficiaries,
    activities,
    trainings,
    nutritionLogs,
    convergences,
    sprinklers,
    ffsLogs,
    vdcMeetings,
    cropDemoRecords,
    waterBudgets,
  ] = await Promise.all([
    fetchModuleList('beneficiaries', villageFilter),
    fetchModuleList('activities', villageFilter),
    fetchModuleList('trainings', villageFilter),
    fetchModuleList('nutritionLogs', villageFilter),
    fetchModuleList('convergences', villageFilter),
    fetchModuleList('sprinklers', villageFilter),
    fetchModuleList('ffsLogs', villageFilter),
    fetchModuleList('vdcMeetings', villageFilter),
    fetchModuleList('cropDemoRecords', villageFilter),
    fetchModuleList('waterBudgets', villageFilter),
  ]);

  return {
    beneficiaries,
    activities,
    trainings,
    nutritionLogs,
    convergences,
    sprinklers,
    ffsLogs,
    vdcMeetings,
    cropDemoRecords,
    waterBudgets,
  };
}

export async function createModuleRecord(
  module: ModuleKey,
  body: Record<string, unknown>,
  actor: DbUser
) {
  const perms = getRoleMetadata(actor.role).permissions;
  if (!perms.canCreateRecords) {
    throw new Error('Your role cannot create records.');
  }

  const village = asString(body.village, '', 120);
  if (!village || !VILLAGES.includes(village as any)) {
    throw new Error('A valid village must be selected.');
  }
  if (!canAccessVillage(actor.role, actor.assignedVillages, village)) {
    throw new Error(
      `Access denied. Your account is not authorized to submit records for ${village}.`
    );
  }

  const colName = getCollectionName(module);
  const recordId = sanitizeDocId(body.id);
  const docRef = doc(db, colName, recordId);

  const payload = {
    ...buildMutableFields(module, body),
    createdByUid: sanitizeDocId(actor.uid),
    createdByEmail: actor.email.trim().toLowerCase().slice(0, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
    const saved = await getDoc(docRef);
    return serializeDoc(saved.id, saved.data() || payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colName}/${recordId}`);
  }
}

export async function updateModuleRecord(
  module: ModuleKey,
  id: string,
  body: Record<string, unknown>,
  actor: DbUser
) {
  const colName = getCollectionName(module);
  const docId = sanitizeDocId(id);
  const docRef = doc(db, colName, docId);

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      throw new Error('Record not found.');
    }
    const existing = existingSnap.data();

    if (
      !canModifyRecord(
        actor.role,
        actor.uid,
        actor.assignedVillages,
        String(existing.village || ''),
        existing.createdByUid ? String(existing.createdByUid) : null
      )
    ) {
      throw new Error(
        actor.role === 'field_worker'
          ? 'Field Workers can only edit records they personally submitted.'
          : 'Access denied. You cannot modify records outside your assigned villages.'
      );
    }

    const targetVillage = asString(body.village, String(existing.village || ''), 120);
    if (
      !targetVillage ||
      !VILLAGES.includes(targetVillage as any) ||
      !canAccessVillage(actor.role, actor.assignedVillages, targetVillage)
    ) {
      throw new Error(`You are not authorized to move this record to ${targetVillage}.`);
    }

    const updatePayload = {
      ...buildMutableFields(module, { ...body, village: targetVillage }),
      updatedAt: serverTimestamp(),
    };

    await updateDoc(docRef, updatePayload);
    const refreshed = await getDoc(docRef);
    return serializeDoc(refreshed.id, refreshed.data() || { ...existing, ...updatePayload });
  } catch (error: any) {
    if (
      error instanceof Error &&
      (error.message.includes('Record not found') ||
        error.message.includes('Access denied') ||
        error.message.includes('Field Workers') ||
        error.message.includes('not authorized'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${docId}`);
  }
}

export async function deleteModuleRecord(
  module: ModuleKey,
  id: string,
  actor: DbUser
): Promise<boolean> {
  const perms = getRoleMetadata(actor.role).permissions;
  if (!perms.canDeleteRecords) {
    throw new Error('Access denied. Field Workers do not have permission to delete records.');
  }

  const colName = getCollectionName(module);
  const docId = sanitizeDocId(id);
  const docRef = doc(db, colName, docId);

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) return false;
    const existing = existingSnap.data();

    if (!canAccessVillage(actor.role, actor.assignedVillages, String(existing.village || ''))) {
      throw new Error('Access denied. You cannot delete records outside your assigned villages.');
    }

    await deleteDoc(docRef);
    return true;
  } catch (error: any) {
    if (error instanceof Error && error.message.includes('Access denied')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${docId}`);
  }
}

export async function seedAllModuleData(
  seedData: Partial<Record<ModuleKey, any[]>>,
  actor: DbUser
) {
  if (actor.role !== 'admin') {
    throw new Error('Only Administrators can populate demo data.');
  }

  try {
    const existingCheck = await getDocs(query(collection(db, 'beneficiaries'), limit(1)));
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
  const actorUid = sanitizeDocId(actor.uid);
  const actorEmail = actor.email.trim().toLowerCase().slice(0, 200);

  for (const mod of VALID_MODULES) {
    const rows = seedData[mod];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const colName = getCollectionName(mod);
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const docId = sanitizeDocId((row as any).id);
      operations.push({
        colName,
        docId,
        data: {
          ...buildMutableFields(mod, row as Record<string, unknown>),
          createdByUid: actorUid,
          createdByEmail: actorEmail,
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
