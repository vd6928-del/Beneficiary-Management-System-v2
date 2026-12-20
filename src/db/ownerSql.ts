/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import { and, desc, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import {
  ensureBeneficiariesSchemaOnDemand,
  ensureFinanceSchemaOnDemand,
  ensureInventorySchemaOnDemand,
  ensureKharifCropSurveysSchemaOnDemand,
  ensureLandRecordsSchemaOnDemand,
  ensurePortalLoginHistorySchemaOnDemand,
  ensureRabiCropSurveysSchemaOnDemand,
  ensureSwcWorksSchemaOnDemand,
  ensureWaterStorageStructuresSchemaOnDemand,
  ensureZaidCropSurveysSchemaOnDemand,
  extractSqlErrorCode,
  pool,
  sqlDb,
} from './sqlPool.ts';
import {
  beneficiaries,
  convergences,
  craActivities,
  cropCuttingLogs,
  cropDemoRecords,
  dugwellLogs,
  waterStorageStructures,
  swcWorks,
  financeBudgets,
  financeExpenses,
  financeGrants,
  financePurchaseOrders,
  financeWorkOrders,
  healthNutrition,
  inventoryAllocations,
  inventoryItems,
  kharifCropSurveys,
  landRecords,
  locationDirectory,
  netPlans,
  organizations,
  portalAuditLogs,
  portalCustomForms,
  portalCustomFormSubmissions,
  portalLoginHistory,
  portalProjectLocations,
  portalProjects,
  rabiCropSurveys,
  rainfallLogs,
  roleInvitations,
  sprinklers,
  trainingsMeetings,
  users,
  waterBudgets,
  zaidCropSurveys,
} from './schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getAppOwnerEmail, type BackendActor } from '../middleware/auth.ts';
import { getRoleMetadata } from '../lib/roles.ts';

function cleanStr(raw: unknown, maxLen = 200): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

/**
 * Masks Aadhaar-like 12-digit numbers, bank account numbers, and sensitive numeric identifiers
 * by default (e.g., XXXX-XXXX-1234) so PII is never exposed in Owner Panel summaries or logs.
 */
export function maskSensitiveText(raw: string): string {
  if (!raw) return '';
  return raw
    // 12-digit Aadhaar (with or without spaces/hyphens)
    .replace(/\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/g, 'XXXX-XXXX-$3')
    // 9 to 18-digit account numbers
    .replace(/\b\d{5,14}(\d{4})\b/g, 'XXXXXX$1');
}

export function maskPhoneNumber(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function parseDeviceSummary(userAgent: string): string {
  const ua = userAgent || '';
  if (!ua.trim()) return 'Unknown Browser / Device';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let formFactor = 'Desktop';
  if (/iPad|Tablet/i.test(ua)) formFactor = 'Tablet';
  else if (/Mobile|Android|iPhone|iPod/i.test(ua)) formFactor = 'Mobile';

  return `${browser} · ${os} (${formFactor})`;
}

export interface RecordLoginEventInput {
  userUid?: string | null;
  email: string;
  displayName?: string;
  role?: string;
  ownerUid?: string | null;
  organizationId?: string | null;
  organizationName?: string;
  status: 'Success' | 'Failed';
  authMethod?: 'google' | 'password' | 'session';
  failureReason?: string;
  ipAddress?: string;
  userAgent?: string;
}

export async function recordLoginEventSql(input: RecordLoginEventInput): Promise<void> {
  const email = cleanStr(input.email, 200).toLowerCase();
  if (!email) return;

  let resolvedUid = cleanStr(input.userUid, 128) || null;
  let resolvedName = cleanStr(input.displayName, 160);
  let resolvedRole = cleanStr(input.role, 64);
  let resolvedOwnerUid = cleanStr(input.ownerUid, 128) || null;
  let resolvedOrgId = cleanStr(input.organizationId, 128) || null;
  let resolvedOrgName = cleanStr(input.organizationName, 200);

  try {
    // Enrich missing user/org metadata safely from Cloud SQL users table
    if (!resolvedUid || !resolvedOrgName || !resolvedRole) {
      const matched = await sqlDb
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const u = matched[0];
      if (u) {
        resolvedUid = resolvedUid || u.uid;
        resolvedName = resolvedName || u.displayName || '';
        resolvedRole = resolvedRole || u.role || '';
        resolvedOwnerUid = resolvedOwnerUid || u.ownerUid || u.uid;
        resolvedOrgId =
          resolvedOrgId ||
          u.organizationId ||
          (Array.isArray(u.assignedOrganizationIds) ? u.assignedOrganizationIds[0] || null : null);
        resolvedOrgName = resolvedOrgName || u.organizationName || '';
      }
    }

    if (resolvedOrgId && !resolvedOrgName) {
      const orgRows = await sqlDb
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, resolvedOrgId))
        .limit(1);
      if (orgRows[0]?.name) {
        resolvedOrgName = orgRows[0].name;
      }
    } else if (!resolvedOrgName && resolvedOwnerUid) {
      const orgRows = await sqlDb
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(eq(organizations.ownerUid, resolvedOwnerUid))
        .limit(1);
      if (orgRows[0]) {
        resolvedOrgId = resolvedOrgId || orgRows[0].id;
        resolvedOrgName = orgRows[0].name;
      }
    }

    const ua = cleanStr(input.userAgent, 400);
    const deviceSummary = parseDeviceSummary(ua);
    const safeIp = cleanStr(input.ipAddress, 100);
    const safeStatus: 'Success' | 'Failed' = input.status === 'Failed' ? 'Failed' : 'Success';
    const safeMethod =
      input.authMethod === 'google' || input.authMethod === 'session'
        ? input.authMethod
        : 'password';
    const safeFailure = maskSensitiveText(cleanStr(input.failureReason, 240));

    const insertValues = {
      id: `login_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`,
      userUid: resolvedUid,
      email,
      displayName: resolvedName || email.split('@')[0] || 'User',
      role: resolvedRole || (email === getAppOwnerEmail() ? 'admin' : 'unknown'),
      ownerUid: resolvedOwnerUid,
      organizationId: resolvedOrgId,
      organizationName: resolvedOrgName || (email === getAppOwnerEmail() ? 'Platform Owner' : 'Unassigned Workspace'),
      status: safeStatus,
      authMethod: safeMethod,
      failureReason: safeStatus === 'Failed' ? safeFailure : '',
      ipAddress: safeIp,
      userAgent: ua,
      deviceSummary,
      createdAt: new Date(),
    };

    try {
      await sqlDb.insert(portalLoginHistory).values(insertValues);
    } catch (insertErr) {
      const code = extractSqlErrorCode(insertErr);
      if (code === '42P01' || code === '42703') {
        const healed = await ensurePortalLoginHistorySchemaOnDemand();
        if (healed) {
          await sqlDb.insert(portalLoginHistory).values(insertValues);
          return;
        }
      }
      throw insertErr;
    }
  } catch (error) {
    // Non-blocking telemetry: never break user login flow if logging hits a transient error
    console.error('Failed to record login event:', error);
  }
}

interface OrgGeoNodeVillage {
  name: string;
}
interface OrgGeoNodeGp {
  name: string;
  villages: OrgGeoNodeVillage[];
}
interface OrgGeoNodeCluster {
  name: string;
  gramPanchayats: OrgGeoNodeGp[];
}
interface OrgGeoNodeBlock {
  name: string;
  clusters: OrgGeoNodeCluster[];
}
interface OrgGeoNodeDistrict {
  name: string;
  blocks: OrgGeoNodeBlock[];
}
interface OrgGeoNodeState {
  name: string;
  districts: OrgGeoNodeDistrict[];
}

function buildGeoTree(
  rows: Array<{
    stateName?: string | null;
    districtName?: string | null;
    blockName?: string | null;
    clusterName?: string | null;
    gramPanchayat?: string | null;
    villageName?: string | null;
  }>
): {
  tree: OrgGeoNodeState[];
  counts: {
    states: number;
    districts: number;
    blocks: number;
    clusters: number;
    gramPanchayats: number;
    villages: number;
  };
} {
  const stateMap = new Map<
    string,
    Map<string, Map<string, Map<string, Map<string, Set<string>>>>>
  >();

  const statesSet = new Set<string>();
  const districtsSet = new Set<string>();
  const blocksSet = new Set<string>();
  const clustersSet = new Set<string>();
  const gpsSet = new Set<string>();
  const villagesSet = new Set<string>();

  for (const r of rows) {
    const st = cleanStr(r.stateName, 120);
    const dist = cleanStr(r.districtName, 120);
    const blk = cleanStr(r.blockName, 120);
    const cl = cleanStr(r.clusterName, 120);
    const gp = cleanStr(r.gramPanchayat, 120);
    const vil = cleanStr(r.villageName, 120);

    if (st) statesSet.add(st.toLowerCase());
    if (dist) districtsSet.add(`${st.toLowerCase()}::${dist.toLowerCase()}`);
    if (blk) blocksSet.add(`${dist.toLowerCase()}::${blk.toLowerCase()}`);
    if (cl) clustersSet.add(`${blk.toLowerCase()}::${cl.toLowerCase()}`);
    if (gp) gpsSet.add(`${cl.toLowerCase()}::${gp.toLowerCase()}`);
    if (vil) villagesSet.add(`${gp.toLowerCase()}::${vil.toLowerCase()}`);

    const stKey = st || 'Unspecified State';
    const distKey = dist || 'Unspecified District';
    const blkKey = blk || 'Unspecified Block';
    const clKey = cl || 'General Cluster';
    const gpKey = gp || 'General GP';

    if (!st && !dist && !blk && !cl && !gp && !vil) continue;

    if (!stateMap.has(stKey)) stateMap.set(stKey, new Map());
    const dMap = stateMap.get(stKey)!;
    if (!dMap.has(distKey)) dMap.set(distKey, new Map());
    const bMap = dMap.get(distKey)!;
    if (!bMap.has(blkKey)) bMap.set(blkKey, new Map());
    const cMap = bMap.get(blkKey)!;
    if (!cMap.has(clKey)) cMap.set(clKey, new Map());
    const gMap = cMap.get(clKey)!;
    if (!gMap.has(gpKey)) gMap.set(gpKey, new Set());
    if (vil) gMap.get(gpKey)!.add(vil);
  }

  const tree: OrgGeoNodeState[] = Array.from(stateMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([stateName, dMap]) => ({
      name: stateName,
      districts: Array.from(dMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([districtName, bMap]) => ({
          name: districtName,
          blocks: Array.from(bMap.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([blockName, cMap]) => ({
              name: blockName,
              clusters: Array.from(cMap.entries())
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([clusterName, gMap]) => ({
                  name: clusterName,
                  gramPanchayats: Array.from(gMap.entries())
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([gpName, vSet]) => ({
                      name: gpName,
                      villages: Array.from(vSet)
                        .sort((a, b) => a.localeCompare(b))
                        .map((name) => ({ name })),
                    })),
                })),
            })),
        })),
    }));

  return {
    tree,
    counts: {
      states: statesSet.size,
      districts: districtsSet.size,
      blocks: blocksSet.size,
      clusters: clustersSet.size,
      gramPanchayats: gpsSet.size,
      villages: villagesSet.size,
    },
  };
}

interface TableGroupCountRow {
  organizationId: string | null;
  ownerUid: string | null;
  cnt: number;
}

async function getExistingColumnsForTable(table: any): Promise<Set<string>> {
  try {
    const pgName = getTableConfig(table).name;
    const res = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
      [pgName]
    );
    return new Set(
      (res.rows as Array<{ column_name?: string }>)
        .map((r) => String(r.column_name || '').trim())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

async function safeSelectTable<T = any>(
  table: any,
  options?: {
    orderByCol?: any;
    whereCond?: any;
    limit?: number;
    ensureFn?: () => Promise<boolean>;
  }
): Promise<T[]> {
  const runFullQuery = async (): Promise<T[]> => {
    let q: any = sqlDb.select().from(table);
    if (options?.whereCond) q = q.where(options.whereCond);
    if (options?.orderByCol) q = q.orderBy(desc(options.orderByCol));
    if (options?.limit) q = q.limit(options.limit);
    return (await q) as T[];
  };

  try {
    return await runFullQuery();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code !== '42P01' && code !== '42703' && code !== '42501') {
      throw err;
    }

    if ((code === '42P01' || code === '42703') && options?.ensureFn) {
      const healed = await options.ensureFn();
      if (healed) {
        try {
          return await runFullQuery();
        } catch {
          // Fall through to column intersection / graceful empty fallback
        }
      }
    }

    if (code === '42703') {
      try {
        const existingCols = await getExistingColumnsForTable(table);
        if (existingCols.size > 0) {
          const allCols = getTableColumns(table) as Record<string, any>;
          const selectShape: Record<string, any> = {};
          for (const [propKey, colDef] of Object.entries(allCols)) {
            if (colDef && typeof colDef.name === 'string' && existingCols.has(colDef.name)) {
              selectShape[propKey] = colDef;
            }
          }
          if (Object.keys(selectShape).length > 0) {
            let q: any = sqlDb.select(selectShape).from(table);
            if (options?.orderByCol && existingCols.has(options.orderByCol.name)) {
              q = q.orderBy(desc(options.orderByCol));
            }
            if (options?.limit) q = q.limit(options.limit);
            return (await q) as T[];
          }
        }
      } catch (fallbackErr) {
        console.warn('Owner panel column-intersection fallback failed:', fallbackErr);
      }
    }

    console.warn(`Owner panel skipped uninitialized table/column (${code}) for ${getTableConfig(table).name}.`);
    return [];
  }
}

async function countGrouped(
  table: any,
  hasOrgId = true,
  ensureFn?: () => Promise<boolean>
): Promise<TableGroupCountRow[]> {
  const runCount = async (useOrgId: boolean): Promise<TableGroupCountRow[]> => {
    if (useOrgId) {
      const rows = await sqlDb
        .select({
          organizationId: table.organizationId,
          ownerUid: table.ownerUid,
          cnt: sql<number>`count(*)::int`,
        })
        .from(table)
        .groupBy(table.organizationId, table.ownerUid);
      return rows.map((r: any) => ({
        organizationId: r.organizationId ? String(r.organizationId) : null,
        ownerUid: r.ownerUid ? String(r.ownerUid) : null,
        cnt: Number(r.cnt || 0),
      }));
    }

    const rows = await sqlDb
      .select({
        ownerUid: table.ownerUid,
        cnt: sql<number>`count(*)::int`,
      })
      .from(table)
      .groupBy(table.ownerUid);
    return rows.map((r: any) => ({
      organizationId: null,
      ownerUid: r.ownerUid ? String(r.ownerUid) : null,
      cnt: Number(r.cnt || 0),
    }));
  };

  try {
    return await runCount(hasOrgId);
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code !== '42P01' && code !== '42703' && code !== '42501') {
      throw err;
    }

    if ((code === '42P01' || code === '42703') && ensureFn) {
      const healed = await ensureFn();
      if (healed) {
        try {
          return await runCount(hasOrgId);
        } catch {
          // Fall through to graceful fallback
        }
      }
    }

    if (code === '42703' && hasOrgId) {
      try {
        return await runCount(false);
      } catch {
        // Table may also lack owner_uid on a legacy schema; fall back to total count
        try {
          const totalRows = await sqlDb
            .select({ cnt: sql<number>`count(*)::int` })
            .from(table);
          const cnt = Number(totalRows[0]?.cnt || 0);
          return cnt > 0 ? [{ organizationId: null, ownerUid: null, cnt }] : [];
        } catch {
          return [];
        }
      }
    }

    console.warn(`Owner panel skipped count for uninitialized table ${getTableConfig(table).name} (${code}).`);
    return [];
  }
}

async function countRecentLogins24h(since24h: Date): Promise<Array<{ status: string; cnt: number }>> {
  const runQuery = async () =>
    sqlDb
      .select({
        status: portalLoginHistory.status,
        cnt: sql<number>`count(*)::int`,
      })
      .from(portalLoginHistory)
      .where(gte(portalLoginHistory.createdAt, since24h))
      .groupBy(portalLoginHistory.status);

  try {
    return await runQuery();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensurePortalLoginHistorySchemaOnDemand();
      if (healed) {
        try {
          return await runQuery();
        } catch {
          return [];
        }
      }
      return [];
    }
    if (code === '42501') {
      return [];
    }
    throw err;
  }
}

export async function getOwnerOverviewSql() {
  const ownerEmail = getAppOwnerEmail();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    allOrgs,
    allProjects,
    allProjectLocations,
    allLocationDir,
    allUsers,
    allInvitations,
    logins24hRows,
    benCounts,
    landCounts,
    craCounts,
    trainCounts,
    nutCounts,
    convCounts,
    sprCounts,
    cropDemoCounts,
    waterCounts,
    netPlanCounts,
    rainCounts,
    dugwellCounts,
    whsCounts,
    cropCutCounts,
    kharifCounts,
    rabiCounts,
    zaidCounts,
    customFormCounts,
    customSubCounts,
    grantCounts,
    budgetCounts,
    expenseCounts,
    workOrderCounts,
    purchaseOrderCounts,
    invItemCounts,
    invAllocCounts,
  ] = await Promise.all([
    safeSelectTable<typeof organizations.$inferSelect>(organizations, {
      orderByCol: organizations.createdAt,
    }),
    safeSelectTable<typeof portalProjects.$inferSelect>(portalProjects, {
      orderByCol: portalProjects.createdAt,
    }),
    safeSelectTable<typeof portalProjectLocations.$inferSelect>(portalProjectLocations),
    safeSelectTable<typeof locationDirectory.$inferSelect>(locationDirectory),
    safeSelectTable<typeof users.$inferSelect>(users, { orderByCol: users.createdAt }),
    safeSelectTable<typeof roleInvitations.$inferSelect>(roleInvitations),
    countRecentLogins24h(since24h),
    countGrouped(beneficiaries, true, ensureBeneficiariesSchemaOnDemand),
    countGrouped(landRecords, true, ensureLandRecordsSchemaOnDemand),
    countGrouped(craActivities),
    countGrouped(trainingsMeetings),
    countGrouped(healthNutrition),
    countGrouped(convergences),
    countGrouped(sprinklers),
    countGrouped(cropDemoRecords),
    countGrouped(waterBudgets),
    countGrouped(netPlans),
    countGrouped(rainfallLogs),
    countGrouped(dugwellLogs),
    countGrouped(waterStorageStructures, true, ensureWaterStorageStructuresSchemaOnDemand),
    countGrouped(swcWorks, true, ensureSwcWorksSchemaOnDemand),
    countGrouped(cropCuttingLogs),
    countGrouped(kharifCropSurveys, true, ensureKharifCropSurveysSchemaOnDemand),
    countGrouped(rabiCropSurveys, true, ensureRabiCropSurveysSchemaOnDemand),
    countGrouped(zaidCropSurveys, true, ensureZaidCropSurveysSchemaOnDemand),
    countGrouped(portalCustomForms),
    countGrouped(portalCustomFormSubmissions),
    countGrouped(financeGrants, true, ensureFinanceSchemaOnDemand),
    countGrouped(financeBudgets, true, ensureFinanceSchemaOnDemand),
    countGrouped(financeExpenses, true, ensureFinanceSchemaOnDemand),
    countGrouped(financeWorkOrders, true, ensureFinanceSchemaOnDemand),
    countGrouped(financePurchaseOrders, true, ensureFinanceSchemaOnDemand),
    countGrouped(inventoryItems, true, ensureInventorySchemaOnDemand),
    countGrouped(inventoryAllocations, true, ensureInventorySchemaOnDemand),
  ]);

  const userByUid = new Map(allUsers.map((u) => [u.uid, u]));
  const orgById = new Map(allOrgs.map((o) => [o.id, o]));
  const ownerToOrgs = new Map<string, typeof allOrgs>();
  for (const o of allOrgs) {
    const list = ownerToOrgs.get(o.ownerUid) || [];
    list.push(o);
    ownerToOrgs.set(o.ownerUid, list);
  }

  // Helper to resolve which org bucket a record belongs to
  const resolveBucketId = (orgId: string | null, ownerUid: string | null): string => {
    if (orgId && orgById.has(orgId)) return orgId;
    if (ownerUid) {
      const ownedOrgs = ownerToOrgs.get(ownerUid);
      if (ownedOrgs && ownedOrgs.length === 1) return ownedOrgs[0].id;
    }
    return '__unassigned__';
  };

  type Breakdown = {
    beneficiaries: number;
    landRecords: number;
    predefinedForms: number;
    surveys: number;
    customForms: number;
    financeInventory: number;
    total: number;
  };
  const emptyBreakdown = (): Breakdown => ({
    beneficiaries: 0,
    landRecords: 0,
    predefinedForms: 0,
    surveys: 0,
    customForms: 0,
    financeInventory: 0,
    total: 0,
  });

  const recordCountsByOrg = new Map<string, Breakdown>();
  const addCounts = (
    rows: TableGroupCountRow[],
    field: keyof Omit<Breakdown, 'total'>
  ) => {
    for (const r of rows) {
      const bucket = resolveBucketId(r.organizationId, r.ownerUid);
      const curr = recordCountsByOrg.get(bucket) || emptyBreakdown();
      curr[field] += r.cnt;
      curr.total += r.cnt;
      recordCountsByOrg.set(bucket, curr);
    }
  };

  addCounts(benCounts, 'beneficiaries');
  addCounts(landCounts, 'landRecords');
  addCounts(craCounts, 'predefinedForms');
  addCounts(trainCounts, 'predefinedForms');
  addCounts(nutCounts, 'predefinedForms');
  addCounts(convCounts, 'predefinedForms');
  addCounts(sprCounts, 'predefinedForms');
  addCounts(cropDemoCounts, 'predefinedForms');
  addCounts(waterCounts, 'predefinedForms');
  addCounts(netPlanCounts, 'predefinedForms');
  addCounts(rainCounts, 'predefinedForms');
  addCounts(dugwellCounts, 'predefinedForms');
  addCounts(whsCounts, 'predefinedForms');
  addCounts(cropCutCounts, 'predefinedForms');
  addCounts(kharifCounts, 'surveys');
  addCounts(rabiCounts, 'surveys');
  addCounts(zaidCounts, 'surveys');
  addCounts(customFormCounts, 'customForms');
  addCounts(customSubCounts, 'customForms');
  addCounts(grantCounts, 'financeInventory');
  addCounts(budgetCounts, 'financeInventory');
  addCounts(expenseCounts, 'financeInventory');
  addCounts(workOrderCounts, 'financeInventory');
  addCounts(purchaseOrderCounts, 'financeInventory');
  addCounts(invItemCounts, 'financeInventory');
  addCounts(invAllocCounts, 'financeInventory');

  // Index project locations by projectId
  const locsByProjectId = new Map<string, typeof allProjectLocations>();
  for (const loc of allProjectLocations) {
    const list = locsByProjectId.get(loc.projectId) || [];
    list.push(loc);
    locsByProjectId.set(loc.projectId, list);
  }

  // Index locationDirectory by ownerUid
  const dirByOwnerUid = new Map<string, typeof allLocationDir>();
  for (const d of allLocationDir) {
    const list = dirByOwnerUid.get(d.ownerUid) || [];
    list.push(d);
    dirByOwnerUid.set(d.ownerUid, list);
  }

  const allGeoRowsForGlobal: Array<{
    stateName?: string | null;
    districtName?: string | null;
    blockName?: string | null;
    clusterName?: string | null;
    gramPanchayat?: string | null;
    villageName?: string | null;
  }> = [];

  const orgSummaries = allOrgs.map((org) => {
    const orgProjects = allProjects.filter(
      (p) => p.organizationId === org.id || (!p.organizationId && p.ownerUid === org.ownerUid)
    );

    const orgGeoRows: Array<{
      stateName?: string | null;
      districtName?: string | null;
      blockName?: string | null;
      clusterName?: string | null;
      gramPanchayat?: string | null;
      villageName?: string | null;
    }> = [];

    if (org.stateName || org.districtName) {
      orgGeoRows.push({ stateName: org.stateName, districtName: org.districtName });
    }

    const projectItems = orgProjects.map((p) => {
      const pLocs = locsByProjectId.get(p.id) || [];
      const pGeoRows: typeof orgGeoRows = [];
      if (p.stateName || p.districtName || p.blockName || p.clusterName || p.villageName) {
        pGeoRows.push({
          stateName: p.stateName,
          districtName: p.districtName,
          blockName: p.blockName,
          clusterName: p.clusterName,
          villageName: p.villageName,
        });
      }
      for (const l of pLocs) {
        pGeoRows.push({
          stateName: l.stateName,
          districtName: l.districtName,
          blockName: l.block,
          clusterName: l.cluster,
          gramPanchayat: l.gramPanchayat,
          villageName: l.village,
        });
      }
      orgGeoRows.push(...pGeoRows);
      const pGeo = buildGeoTree(pGeoRows);
      return {
        id: p.id,
        name: p.name,
        code: p.code,
        status: p.status || 'Active',
        stateName: p.stateName,
        districtName: p.districtName,
        blockName: p.blockName,
        clusterName: p.clusterName,
        villageName: p.villageName,
        locationsCount: pLocs.length,
        geoCounts: pGeo.counts,
        createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : String(p.createdAt),
      };
    });

    // Include owner's location directory entries if owner has this org
    const ownerDir = dirByOwnerUid.get(org.ownerUid) || [];
    for (const d of ownerDir) {
      orgGeoRows.push({
        stateName: d.stateName,
        districtName: d.districtName,
        blockName: d.blockName,
        clusterName: d.clusterName,
        gramPanchayat: d.gramPanchayat,
        villageName: d.villageName,
      });
    }

    allGeoRowsForGlobal.push(...orgGeoRows);
    const geo = buildGeoTree(orgGeoRows);

    // Users belonging to this org
    const orgUsers = allUsers.filter((u) => {
      const assignedIds = Array.isArray(u.assignedOrganizationIds) ? u.assignedOrganizationIds : [];
      if (u.organizationId === org.id || assignedIds.includes(org.id)) return true;
      if (u.uid === org.ownerUid) return true;
      if (u.ownerUid === org.ownerUid && u.role === 'admin') return true;
      return false;
    });
    const adminsCount = orgUsers.filter((u) => u.role === 'admin').length;
    const activeUsersCount = orgUsers.filter((u) => u.isActive !== false).length;
    const inactiveUsersCount = orgUsers.filter((u) => u.isActive === false).length;

    const orgInvitations = allInvitations.filter((inv) => {
      const assignedIds = Array.isArray(inv.assignedOrganizationIds)
        ? inv.assignedOrganizationIds
        : [];
      return inv.organizationId === org.id || assignedIds.includes(org.id);
    });

    const ownerUser = userByUid.get(org.ownerUid);
    const breakdown = recordCountsByOrg.get(org.id) || emptyBreakdown();

    return {
      id: org.id,
      name: org.name,
      code: org.code,
      status: org.status || 'Active',
      description: org.description || '',
      stateName: org.stateName,
      districtName: org.districtName,
      contactPerson: org.contactPerson || ownerUser?.displayName || '',
      contactEmail: org.contactEmail || ownerUser?.email || org.createdByEmail || '',
      contactPhoneMasked: maskPhoneNumber(org.contactPhone || ownerUser?.mobileNo),
      ownerUid: org.ownerUid,
      ownerName: ownerUser?.displayName || '',
      ownerEmail: ownerUser?.email || org.createdByEmail || '',
      createdAt: org.createdAt instanceof Date ? org.createdAt.toISOString() : String(org.createdAt),
      projectsCount: projectItems.length,
      projects: projectItems,
      usersCount: orgUsers.length,
      adminsCount,
      activeUsersCount,
      inactiveUsersCount,
      invitationsCount: orgInvitations.length,
      totalRecordsCount: breakdown.total,
      recordsBreakdown: breakdown,
      geoCounts: geo.counts,
      geoTree: geo.tree,
    };
  });

  // Also include any global project locations / directory entries from workspaces without an org
  for (const loc of allProjectLocations) {
    allGeoRowsForGlobal.push({
      stateName: loc.stateName,
      districtName: loc.districtName,
      blockName: loc.block,
      clusterName: loc.cluster,
      gramPanchayat: loc.gramPanchayat,
      villageName: loc.village,
    });
  }
  for (const d of allLocationDir) {
    allGeoRowsForGlobal.push({
      stateName: d.stateName,
      districtName: d.districtName,
      blockName: d.blockName,
      clusterName: d.clusterName,
      gramPanchayat: d.gramPanchayat,
      villageName: d.villageName,
    });
  }

  const globalGeo = buildGeoTree(allGeoRowsForGlobal);
  const unassignedBreakdown = recordCountsByOrg.get('__unassigned__') || emptyBreakdown();
  const totalRecords =
    orgSummaries.reduce((acc, o) => acc + o.totalRecordsCount, 0) + unassignedBreakdown.total;

  let logins24hSuccess = 0;
  let logins24hFailed = 0;
  for (const row of logins24hRows) {
    if (row.status === 'Failed') logins24hFailed += Number(row.cnt || 0);
    else logins24hSuccess += Number(row.cnt || 0);
  }

  return {
    platformOwnerEmail: ownerEmail,
    summary: {
      totalOrganizations: allOrgs.length,
      activeOrganizations: allOrgs.filter((o) => (o.status || 'Active') === 'Active').length,
      inactiveOrganizations: allOrgs.filter((o) => (o.status || 'Active') !== 'Active').length,
      totalProjects: allProjects.length,
      totalUsers: allUsers.length,
      totalAdmins: allUsers.filter((u) => u.role === 'admin').length,
      activeUsers: allUsers.filter((u) => u.isActive !== false).length,
      inactiveUsers: allUsers.filter((u) => u.isActive === false).length,
      pendingInvitations: allInvitations.length,
      totalRecords,
      unassignedWorkspaceRecords: unassignedBreakdown.total,
      logins24hSuccess,
      logins24hFailed,
      geoCoverage: globalGeo.counts,
    },
    organizations: orgSummaries,
  };
}

export interface OwnerUsersQuery {
  search?: string;
  organizationId?: string;
  role?: string;
  status?: 'ALL' | 'Active' | 'Inactive';
}

export async function listOwnerUsersSql(query: OwnerUsersQuery = {}) {
  const ownerEmail = getAppOwnerEmail();
  const [allUsers, allOrgs, allInvitations] = await Promise.all([
    safeSelectTable<typeof users.$inferSelect>(users, { orderByCol: users.lastLoginAt }),
    safeSelectTable<typeof organizations.$inferSelect>(organizations),
    safeSelectTable<typeof roleInvitations.$inferSelect>(roleInvitations, {
      orderByCol: roleInvitations.createdAt,
    }),
  ]);

  const orgById = new Map(allOrgs.map((o) => [o.id, o]));
  const orgsByOwnerUid = new Map<string, typeof allOrgs>();
  for (const o of allOrgs) {
    const list = orgsByOwnerUid.get(o.ownerUid) || [];
    list.push(o);
    orgsByOwnerUid.set(o.ownerUid, list);
  }
  const userByUid = new Map(allUsers.map((u) => [u.uid, u]));

  const mappedUsers = allUsers.map((u) => {
    const emailLower = (u.email || '').trim().toLowerCase();
    const isSuperAdmin = u.role === 'admin' && emailLower === ownerEmail;
    const assignedOrgIds = Array.isArray(u.assignedOrganizationIds) ? u.assignedOrganizationIds : [];
    const ownerOrgs = orgsByOwnerUid.get(u.uid) || orgsByOwnerUid.get(u.ownerUid || '') || [];

    const orgIds = new Set<string>();
    if (u.organizationId) orgIds.add(u.organizationId);
    for (const id of assignedOrgIds) {
      if (id) orgIds.add(id);
    }
    if (u.role === 'admin') {
      for (const o of orgsByOwnerUid.get(u.uid) || []) {
        orgIds.add(o.id);
      }
    }

    const resolvedOrgNames: string[] = [];
    for (const id of orgIds) {
      const found = orgById.get(id);
      if (found) resolvedOrgNames.push(found.name);
    }
    if (resolvedOrgNames.length === 0 && u.organizationName) {
      resolvedOrgNames.push(u.organizationName);
    } else if (resolvedOrgNames.length === 0 && ownerOrgs.length > 0) {
      resolvedOrgNames.push(ownerOrgs[0].name);
    }

    const primaryOrgId =
      u.organizationId ||
      assignedOrgIds[0] ||
      (u.role === 'admin' ? orgsByOwnerUid.get(u.uid)?.[0]?.id || null : null);
    const primaryOrgName =
      resolvedOrgNames[0] || (isSuperAdmin ? 'Platform Owner' : 'Direct / Unassigned Workspace');

    const roleMeta = getRoleMetadata(u.role as any);
    const ownerUser = u.ownerUid ? userByUid.get(u.ownerUid) : undefined;

    return {
      uid: u.uid,
      displayName: u.displayName || emailLower.split('@')[0] || 'User',
      email: u.email,
      mobileNoMasked: maskPhoneNumber(u.mobileNo),
      role: u.role,
      roleLabel: isSuperAdmin ? 'Platform Owner (SUPER_ADMIN)' : roleMeta.label,
      isPlatformOwner: isSuperAdmin,
      accessMode: u.accessMode || 'edit',
      organizationId: primaryOrgId,
      organizationName: primaryOrgName,
      organizationIds: Array.from(orgIds),
      organizationNames: resolvedOrgNames,
      ownerUid: u.ownerUid || u.uid,
      ownerEmail: ownerUser?.email || u.email,
      stateName: u.stateName || '',
      districtName: u.districtName || '',
      projectsCount: Array.isArray(u.assignedProjectIds) ? u.assignedProjectIds.length : 0,
      villagesCount: Array.isArray(u.assignedVillages) ? u.assignedVillages.length : 0,
      isActive: u.isActive !== false,
      status: u.isActive !== false ? ('Active' as const) : ('Inactive' as const),
      createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt || ''),
      lastLoginAt:
        u.lastLoginAt instanceof Date ? u.lastLoginAt.toISOString() : String(u.lastLoginAt || ''),
    };
  });

  const search = cleanStr(query.search, 120).toLowerCase();
  const orgFilter = cleanStr(query.organizationId, 128);
  const roleFilter = cleanStr(query.role, 64);
  const statusFilter = query.status || 'ALL';

  const filtered = mappedUsers.filter((u) => {
    if (orgFilter && orgFilter !== 'ALL') {
      if (orgFilter === '__unassigned__') {
        if (u.organizationIds.length > 0) return false;
      } else if (!u.organizationIds.includes(orgFilter) && u.organizationId !== orgFilter) {
        return false;
      }
    }
    if (roleFilter && roleFilter !== 'ALL') {
      if (roleFilter === 'SUPER_ADMIN') {
        if (!u.isPlatformOwner) return false;
      } else if (u.role !== roleFilter) {
        return false;
      }
    }
    if (statusFilter === 'Active' && !u.isActive) return false;
    if (statusFilter === 'Inactive' && u.isActive) return false;
    if (search) {
      const hay = [
        u.displayName,
        u.email,
        u.organizationName,
        ...u.organizationNames,
        u.roleLabel,
        u.stateName,
        u.districtName,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return {
    users: filtered,
    totalCount: mappedUsers.length,
    pendingInvitationsCount: allInvitations.length,
    organizations: allOrgs.map((o) => ({ id: o.id, name: o.name, code: o.code, status: o.status })),
  };
}

export async function setOwnerUserStatusSql(
  actor: BackendActor,
  targetUid: string,
  isActive: boolean
) {
  const uid = cleanStr(targetUid, 128);
  if (!uid) {
    throw Object.assign(new Error('Target user UID is required.'), { status: 400 });
  }
  const existingRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
  const target = existingRows[0];
  if (!target) {
    throw Object.assign(new Error('User account not found.'), { status: 404 });
  }

  const ownerEmail = getAppOwnerEmail();
  if (
    target.uid === actor.uid ||
    target.email.trim().toLowerCase() === ownerEmail
  ) {
    throw Object.assign(
      new Error('Platform Owner (SUPER_ADMIN) account cannot be deactivated.'),
      { status: 400 }
    );
  }

  const [updated] = await sqlDb
    .update(users)
    .set({
      isActive,
      updatedAt: new Date(),
    })
    .where(eq(users.uid, uid))
    .returning();

  // Best-effort sync with Firebase Auth disabled flag
  try {
    await adminAuth.updateUser(uid, { disabled: !isActive });
  } catch (err) {
    console.warn('Firebase Admin updateUser skipped/failed (Cloud SQL status enforced):', err);
  }

  await sqlDb.insert(portalAuditLogs).values({
    id: `audit_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`,
    ownerUid: target.ownerUid || actor.uid,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: 'SUPER_ADMIN',
    action: isActive ? 'OWNER_ACTIVATE_USER' : 'OWNER_DEACTIVATE_USER',
    resourceType: 'user',
    resourceId: target.uid,
    projectId: null,
    village: null,
    summary: `Platform Owner ${isActive ? 'activated' : 'deactivated'} account ${target.displayName || target.email} (${target.email}, role: ${target.role}).`,
    createdAt: new Date(),
  });

  return {
    uid: updated.uid,
    email: updated.email,
    displayName: updated.displayName,
    isActive: updated.isActive,
    status: updated.isActive ? 'Active' : 'Inactive',
  };
}

export async function setOwnerOrganizationStatusSql(
  actor: BackendActor,
  orgId: string,
  status: 'Active' | 'Inactive'
) {
  const cleanId = cleanStr(orgId, 128);
  if (!cleanId) {
    throw Object.assign(new Error('Organization ID is required.'), { status: 400 });
  }
  const existingRows = await sqlDb
    .select()
    .from(organizations)
    .where(eq(organizations.id, cleanId))
    .limit(1);
  const target = existingRows[0];
  if (!target) {
    throw Object.assign(new Error('Organization not found.'), { status: 404 });
  }

  const [updated] = await sqlDb
    .update(organizations)
    .set({
      status,
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, cleanId))
    .returning();

  await sqlDb.insert(portalAuditLogs).values({
    id: `audit_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`,
    ownerUid: target.ownerUid || actor.uid,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: 'SUPER_ADMIN',
    action: status === 'Active' ? 'OWNER_ACTIVATE_ORGANIZATION' : 'OWNER_SUSPEND_ORGANIZATION',
    resourceType: 'organization',
    resourceId: target.id,
    projectId: null,
    village: null,
    summary: `Platform Owner set organization "${target.name}" (${target.code}) status to ${status}.`,
    createdAt: new Date(),
  });

  return {
    id: updated.id,
    name: updated.name,
    code: updated.code,
    status: updated.status,
  };
}

export async function generateOwnerPasswordResetSql(actor: BackendActor, targetUid: string) {
  const uid = cleanStr(targetUid, 128);
  if (!uid) {
    throw Object.assign(new Error('Target user UID is required.'), { status: 400 });
  }
  const existingRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
  const target = existingRows[0];
  if (!target || !target.email) {
    throw Object.assign(new Error('User account not found.'), { status: 404 });
  }

  let resetLink: string | null = null;
  let deliveryMode: 'admin_link' | 'firebase_email_fallback' = 'firebase_email_fallback';
  try {
    resetLink = await adminAuth.generatePasswordResetLink(target.email);
    deliveryMode = 'admin_link';
  } catch (err) {
    console.warn('adminAuth.generatePasswordResetLink unavailable, falling back to client email trigger:', err);
  }

  await sqlDb.insert(portalAuditLogs).values({
    id: `audit_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`,
    ownerUid: target.ownerUid || actor.uid,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: 'SUPER_ADMIN',
    action: 'OWNER_PASSWORD_RESET_LINK',
    resourceType: 'user',
    resourceId: target.uid,
    projectId: null,
    village: null,
    summary: `Platform Owner initiated a password reset for ${target.displayName || target.email} (${target.email}).`,
    createdAt: new Date(),
  });

  return {
    uid: target.uid,
    email: target.email,
    deliveryMode,
    resetLink,
  };
}

export interface OwnerLogsQuery {
  search?: string;
  organizationId?: string;
  status?: 'ALL' | 'Success' | 'Failed';
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export async function listOwnerLoginHistoryAndAuditSql(query: OwnerLogsQuery = {}) {
  const limit = Math.min(Math.max(Number(query.limit || 200), 10), 500);
  const search = cleanStr(query.search, 120).toLowerCase();
  const orgId = cleanStr(query.organizationId, 128);
  const statusFilter = query.status || 'ALL';

  const parsedFrom =
    query.dateFrom && !Number.isNaN(Date.parse(query.dateFrom))
      ? new Date(`${query.dateFrom}T00:00:00.000Z`)
      : null;
  const parsedTo =
    query.dateTo && !Number.isNaN(Date.parse(query.dateTo))
      ? new Date(`${query.dateTo}T23:59:59.999Z`)
      : null;

  const loginConds: any[] = [];
  if (statusFilter === 'Success' || statusFilter === 'Failed') {
    loginConds.push(eq(portalLoginHistory.status, statusFilter));
  }
  if (orgId && orgId !== 'ALL') {
    loginConds.push(eq(portalLoginHistory.organizationId, orgId));
  }
  if (parsedFrom) {
    loginConds.push(gte(portalLoginHistory.createdAt, parsedFrom));
  }
  if (parsedTo) {
    loginConds.push(lte(portalLoginHistory.createdAt, parsedTo));
  }

  const auditConds: any[] = [];
  if (parsedFrom) {
    auditConds.push(gte(portalAuditLogs.createdAt, parsedFrom));
  }
  if (parsedTo) {
    auditConds.push(lte(portalAuditLogs.createdAt, parsedTo));
  }

  const [loginRows, auditRows, allOrgs, allUsers] = await Promise.all([
    safeSelectTable<typeof portalLoginHistory.$inferSelect>(portalLoginHistory, {
      whereCond: loginConds.length > 0 ? and(...loginConds) : undefined,
      orderByCol: portalLoginHistory.createdAt,
      limit,
      ensureFn: ensurePortalLoginHistorySchemaOnDemand,
    }),
    safeSelectTable<typeof portalAuditLogs.$inferSelect>(portalAuditLogs, {
      whereCond: auditConds.length > 0 ? and(...auditConds) : undefined,
      orderByCol: portalAuditLogs.createdAt,
      limit,
    }),
    safeSelectTable<typeof organizations.$inferSelect>(organizations),
    safeSelectTable<typeof users.$inferSelect>(users),
  ]);

  const orgByOwner = new Map<string, string>();
  const orgIdByOwner = new Map<string, string>();
  for (const o of allOrgs) {
    if (!orgByOwner.has(o.ownerUid)) {
      orgByOwner.set(o.ownerUid, o.name);
      orgIdByOwner.set(o.ownerUid, o.id);
    }
  }
  const orgNameById = new Map(allOrgs.map((o) => [o.id, o.name]));
  const userNameByUid = new Map(allUsers.map((u) => [u.uid, u.displayName || u.email]));

  const loginHistory = loginRows
    .map((r) => ({
      id: r.id,
      userUid: r.userUid,
      displayName: r.displayName || (r.userUid ? userNameByUid.get(r.userUid) : '') || r.email.split('@')[0],
      email: r.email,
      role: r.role || '',
      organizationId: r.organizationId || (r.ownerUid ? orgIdByOwner.get(r.ownerUid) || null : null),
      organizationName:
        r.organizationName ||
        (r.organizationId ? orgNameById.get(r.organizationId) : '') ||
        (r.ownerUid ? orgByOwner.get(r.ownerUid) : '') ||
        'Unassigned Workspace',
      status: (r.status === 'Failed' ? 'Failed' : 'Success') as 'Success' | 'Failed',
      authMethod: r.authMethod || 'password',
      failureReason: maskSensitiveText(r.failureReason || ''),
      ipAddress: r.ipAddress || '',
      deviceSummary: r.deviceSummary || parseDeviceSummary(r.userAgent || ''),
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt || ''),
    }))
    .filter((item) => {
      if (!search) return true;
      const hay = [
        item.displayName,
        item.email,
        item.organizationName,
        item.status,
        item.deviceSummary,
        item.failureReason,
        item.ipAddress,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(search);
    });

  const auditLogs = auditRows
    .map((a) => {
      const resolvedOrgId = orgIdByOwner.get(a.ownerUid) || null;
      const resolvedOrgName = orgByOwner.get(a.ownerUid) || 'Platform / Direct Workspace';
      return {
        id: a.id,
        ownerUid: a.ownerUid,
        organizationId: resolvedOrgId,
        organizationName: resolvedOrgName,
        actorUid: a.actorUid,
        actorName: userNameByUid.get(a.actorUid) || a.actorEmail,
        actorEmail: a.actorEmail,
        actorRole: a.actorRole,
        action: a.action,
        resourceType: a.resourceType,
        resourceId: a.resourceId || null,
        village: a.village || null,
        summary: maskSensitiveText(a.summary || ''),
        createdAt: a.createdAt instanceof Date ? a.createdAt.toISOString() : String(a.createdAt || ''),
      };
    })
    .filter((item) => {
      if (orgId && orgId !== 'ALL' && item.organizationId !== orgId) return false;
      if (!search) return true;
      const hay = [
        item.actorName,
        item.actorEmail,
        item.organizationName,
        item.action,
        item.resourceType,
        item.summary,
        item.village || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(search);
    });

  return {
    loginHistory,
    auditLogs,
    organizations: allOrgs.map((o) => ({ id: o.id, name: o.name, code: o.code })),
  };
}
