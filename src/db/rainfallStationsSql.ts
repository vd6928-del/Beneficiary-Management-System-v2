/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  ensureRainfallStationSetupsSchemaOnDemand,
  extractSqlErrorCode,
  sqlDb,
} from './sqlPool.ts';
import {
  rainfallStationSetups,
  type SqlRainfallStationSetupRow,
} from './schema.ts';
import type { BackendActor } from '../middleware/auth.ts';
import { HttpStatusError } from './beneficiariesSql.ts';
import {
  canAccessForm,
  canAccessOrganization,
  canAccessProject,
  canAccessVillage,
  canEditForm,
  getEffectiveAssignedOrgIds,
  isValidSecurityRole,
} from '../lib/roles.ts';
import type { RainfallStationSetupRecord, SecurityRole } from '../types.ts';

function cleanStr(value: unknown, maxLen = 160, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function asGaugeType(value: unknown): 'Manual / Ordinary' | 'Automatic (AWS)' {
  return value === 'Automatic (AWS)' ? 'Automatic (AWS)' : 'Manual / Ordinary';
}

function matchesOwnerScope(
  actor: BackendActor,
  rowOwnerUid: string | null | undefined,
  rowCreatedByUid: string | null | undefined
): boolean {
  if (rowOwnerUid && rowOwnerUid.trim()) {
    return rowOwnerUid.trim() === actor.ownerUid;
  }
  if (rowCreatedByUid && rowCreatedByUid.trim()) {
    return rowCreatedByUid.trim() === actor.ownerUid || rowCreatedByUid.trim() === actor.uid;
  }
  return actor.role === 'admin' && actor.ownerUid === actor.uid;
}

function orgAllowedForActor(actor: BackendActor, orgId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  const allowed = getEffectiveAssignedOrgIds(actor);
  return canAccessOrganization(actor.role, allowed, orgId);
}

function projectAllowedForActor(actor: BackendActor, projectId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  return canAccessProject(actor.role, actor.assignedProjectIds, projectId);
}

function villageAllowedForActor(actor: BackendActor, village: string): boolean {
  return canAccessVillage(actor.role, actor.assignedVillages, village);
}

function canReadRow(actor: BackendActor, row: SqlRainfallStationSetupRow): boolean {
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) return false;
  if (!orgAllowedForActor(actor, row.organizationId)) return false;
  if (!projectAllowedForActor(actor, row.projectId)) return false;
  if (!villageAllowedForActor(actor, row.village)) return false;
  return true;
}

function serializeStationSetupRow(row: SqlRainfallStationSetupRow): RainfallStationSetupRecord {
  return {
    id: row.id,
    createdByUid: row.createdByUid || undefined,
    createdByEmail: row.createdByEmail || undefined,
    role: (isValidSecurityRole(row.role) ? row.role : undefined) as SecurityRole | undefined,
    organizationId: row.organizationId || '',
    organizationName: row.organizationName || '',
    projectId: row.projectId || '',
    projectName: row.projectName || '',
    stateName: row.stateName || '',
    districtName: row.districtName || '',
    tehsilName: row.tehsilName || '',
    blockName: row.blockName || '',
    clusterName: row.clusterName || row.cluster || '',
    villageName: row.villageName || row.village || '',
    month: row.month || undefined,
    entryDate: row.entryDate || undefined,
    village: row.village,
    villageCode: row.villageCode || '',
    gramPanchayat: row.gramPanchayat || '',
    cluster: row.cluster || row.clusterName || '',
    stationId: row.stationId,
    gaugeType: asGaugeType(row.gaugeType),
    gpsCoordinates: row.gpsCoordinates || '',
    observerName: row.observerName,
    observerMobile: row.observerMobile || '',
    standardObservationTime: row.standardObservationTime || '08:30 AM IST',
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

async function withStationSetupsSchema<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const ok = await ensureRainfallStationSetupsSchemaOnDemand();
      if (ok) {
        return await op();
      }
    }
    throw err;
  }
}

interface ValidatedStationSetupInput {
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  village: string;
  villageCode: string;
  stationId: string;
  gaugeType: 'Manual / Ordinary' | 'Automatic (AWS)';
  gpsCoordinates: string;
  observerName: string;
  observerMobile: string;
  standardObservationTime: string;
}

function validateAndNormalizeStationInput(
  actor: BackendActor,
  body: Record<string, unknown>
): ValidatedStationSetupInput {
  const organizationId = cleanStr(body.organizationId, 120);
  const organizationName = cleanStr(body.organizationName, 180);
  const projectId = cleanStr(body.projectId, 120);
  const projectName = cleanStr(body.projectName, 180);
  const stateName = cleanStr(body.stateName, 120);
  const districtName = cleanStr(body.districtName, 120);
  const tehsilName = cleanStr(body.tehsilName, 120);
  const blockName = cleanStr(body.blockName, 120);
  const clusterName = cleanStr(body.clusterName || body.cluster, 120);
  const gramPanchayat = cleanStr(body.gramPanchayat, 120);
  const village = cleanStr(body.village || body.villageName, 120);
  const villageCode = cleanStr(body.villageCode, 60);
  const stationId = cleanStr(body.stationId, 80);
  const gaugeType = asGaugeType(body.gaugeType);
  const gpsCoordinates = cleanStr(body.gpsCoordinates, 100);
  const observerName = cleanStr(body.observerName, 160);
  const observerMobile = cleanStr(body.observerMobile, 30);
  const standardObservationTime = cleanStr(body.standardObservationTime, 40, '08:30 AM IST') || '08:30 AM IST';

  const missing: string[] = [];
  if (!organizationId) missing.push('Organization');
  if (!projectId) missing.push('Project Name');
  if (!stateName) missing.push('State');
  if (!districtName) missing.push('District');
  if (!tehsilName) missing.push('Tehsil');
  if (!blockName) missing.push('Block');
  if (!clusterName) missing.push('Cluster');
  if (!gramPanchayat) missing.push('Gram Panchayat');
  if (!village) missing.push('Village');
  if (missing.length > 0) {
    throw new HttpStatusError(
      400,
      `Please select all required Project & Geography fields: ${missing.join(', ')}.`
    );
  }
  if (!stationId) {
    throw new HttpStatusError(400, 'Rain Gauge Station ID is required.');
  }
  if (!observerName) {
    throw new HttpStatusError(400, 'Observer / Facilitator Name is required.');
  }
  if (observerMobile && !/^[0-9+\-\s()]{6,20}$/.test(observerMobile)) {
    throw new HttpStatusError(400, 'Please enter a valid Observer Mobile Number.');
  }

  if (!orgAllowedForActor(actor, organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Organization is outside your assigned scope.');
  }
  if (!projectAllowedForActor(actor, projectId)) {
    throw new HttpStatusError(403, 'Access denied: Project is outside your assigned scope.');
  }
  if (!villageAllowedForActor(actor, village)) {
    throw new HttpStatusError(403, 'Access denied: Village is outside your assigned scope.');
  }

  return {
    organizationId,
    organizationName,
    projectId,
    projectName,
    stateName,
    districtName,
    tehsilName,
    blockName,
    clusterName,
    gramPanchayat,
    village,
    villageCode,
    stationId,
    gaugeType,
    gpsCoordinates,
    observerName,
    observerMobile,
    standardObservationTime,
  };
}

export async function listRainfallStationSetupsSql(
  actor: BackendActor
): Promise<RainfallStationSetupRecord[]> {
  if (!canAccessForm(actor, 'rainfall')) {
    return [];
  }
  const rows = await withStationSetupsSchema(() =>
    sqlDb
      .select()
      .from(rainfallStationSetups)
      .where(eq(rainfallStationSetups.ownerUid, actor.ownerUid))
      .orderBy(desc(rainfallStationSetups.updatedAt))
  );
  return rows.filter((row) => canReadRow(actor, row)).map(serializeStationSetupRow);
}

export async function upsertRainfallStationSetupSql(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<{ record: RainfallStationSetupRecord; updated: boolean }> {
  if (!canEditForm(actor, 'rainfall')) {
    throw new HttpStatusError(
      403,
      'Access denied: You do not have permission to configure Form 11 station setups.'
    );
  }

  const input = validateAndNormalizeStationInput(actor, body);
  const vNorm = input.village.toLowerCase();
  const orgNorm = input.organizationId.toLowerCase();
  const projNorm = input.projectId.toLowerCase();

  // Check if a setup already exists for the same tenant + organization + project + village
  const tenantRows = await withStationSetupsSchema(() =>
    sqlDb
      .select()
      .from(rainfallStationSetups)
      .where(eq(rainfallStationSetups.ownerUid, actor.ownerUid))
  );
  const existing = tenantRows.find(
    (r) =>
      (r.organizationId || '').trim().toLowerCase() === orgNorm &&
      (r.projectId || '').trim().toLowerCase() === projNorm &&
      (r.village || '').trim().toLowerCase() === vNorm
  );

  const now = new Date();
  if (existing) {
    if (!canReadRow(actor, existing)) {
      throw new HttpStatusError(403, 'Access denied to update this village station setup.');
    }
    const [updated] = await withStationSetupsSchema(() =>
      sqlDb
        .update(rainfallStationSetups)
        .set({
          organizationId: input.organizationId,
          organizationName: input.organizationName,
          projectId: input.projectId,
          projectName: input.projectName,
          stateName: input.stateName,
          districtName: input.districtName,
          tehsilName: input.tehsilName,
          blockName: input.blockName,
          clusterName: input.clusterName,
          cluster: input.clusterName,
          gramPanchayat: input.gramPanchayat,
          village: input.village,
          villageName: input.village,
          villageCode: input.villageCode,
          stationId: input.stationId,
          gaugeType: input.gaugeType,
          gpsCoordinates: input.gpsCoordinates,
          observerName: input.observerName,
          observerMobile: input.observerMobile,
          standardObservationTime: input.standardObservationTime,
          entryDate: now.toISOString().slice(0, 10),
          updatedAt: now,
        })
        .where(
          and(
            eq(rainfallStationSetups.id, existing.id),
            eq(rainfallStationSetups.ownerUid, actor.ownerUid)
          )
        )
        .returning()
    );
    return { record: serializeStationSetupRow(updated), updated: true };
  }

  const [inserted] = await withStationSetupsSchema(() =>
    sqlDb
      .insert(rainfallStationSetups)
      .values({
        id: crypto.randomUUID(),
        ownerUid: actor.ownerUid,
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        role: actor.role,
        organizationId: input.organizationId,
        organizationName: input.organizationName,
        projectId: input.projectId,
        projectName: input.projectName,
        stateName: input.stateName,
        districtName: input.districtName,
        tehsilName: input.tehsilName,
        blockName: input.blockName,
        clusterName: input.clusterName,
        cluster: input.clusterName,
        gramPanchayat: input.gramPanchayat,
        village: input.village,
        villageName: input.village,
        villageCode: input.villageCode,
        stationId: input.stationId,
        gaugeType: input.gaugeType,
        gpsCoordinates: input.gpsCoordinates,
        observerName: input.observerName,
        observerMobile: input.observerMobile,
        standardObservationTime: input.standardObservationTime,
        entryDate: now.toISOString().slice(0, 10),
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  );

  return { record: serializeStationSetupRow(inserted), updated: false };
}

export async function updateRainfallStationSetupSql(
  actor: BackendActor,
  id: string,
  body: Record<string, unknown>
): Promise<RainfallStationSetupRecord> {
  if (!canEditForm(actor, 'rainfall')) {
    throw new HttpStatusError(
      403,
      'Access denied: You do not have permission to edit Form 11 station setups.'
    );
  }
  const cleanId = cleanStr(id, 128);
  if (!cleanId) {
    throw new HttpStatusError(400, 'Invalid station setup ID.');
  }

  const rows = await withStationSetupsSchema(() =>
    sqlDb
      .select()
      .from(rainfallStationSetups)
      .where(
        and(
          eq(rainfallStationSetups.id, cleanId),
          eq(rainfallStationSetups.ownerUid, actor.ownerUid)
        )
      )
      .limit(1)
  );
  const existing = rows[0];
  if (!existing) {
    throw new HttpStatusError(404, 'Station setup record not found.');
  }
  if (!canReadRow(actor, existing)) {
    throw new HttpStatusError(403, 'Access denied to modify this station setup.');
  }

  const input = validateAndNormalizeStationInput(actor, body);
  const now = new Date();
  const [updated] = await withStationSetupsSchema(() =>
    sqlDb
      .update(rainfallStationSetups)
      .set({
        organizationId: input.organizationId,
        organizationName: input.organizationName,
        projectId: input.projectId,
        projectName: input.projectName,
        stateName: input.stateName,
        districtName: input.districtName,
        tehsilName: input.tehsilName,
        blockName: input.blockName,
        clusterName: input.clusterName,
        cluster: input.clusterName,
        gramPanchayat: input.gramPanchayat,
        village: input.village,
        villageName: input.village,
        villageCode: input.villageCode,
        stationId: input.stationId,
        gaugeType: input.gaugeType,
        gpsCoordinates: input.gpsCoordinates,
        observerName: input.observerName,
        observerMobile: input.observerMobile,
        standardObservationTime: input.standardObservationTime,
        entryDate: now.toISOString().slice(0, 10),
        updatedAt: now,
      })
      .where(
        and(
          eq(rainfallStationSetups.id, existing.id),
          eq(rainfallStationSetups.ownerUid, actor.ownerUid)
        )
      )
      .returning()
  );

  return serializeStationSetupRow(updated);
}

export async function deleteRainfallStationSetupSql(
  actor: BackendActor,
  id: string
): Promise<boolean> {
  if (!canEditForm(actor, 'rainfall')) {
    throw new HttpStatusError(
      403,
      'Access denied: You do not have permission to delete Form 11 station setups.'
    );
  }
  const cleanId = cleanStr(id, 128);
  if (!cleanId) {
    throw new HttpStatusError(400, 'Invalid station setup ID.');
  }

  const rows = await withStationSetupsSchema(() =>
    sqlDb
      .select()
      .from(rainfallStationSetups)
      .where(
        and(
          eq(rainfallStationSetups.id, cleanId),
          eq(rainfallStationSetups.ownerUid, actor.ownerUid)
        )
      )
      .limit(1)
  );
  const existing = rows[0];
  if (!existing) return false;
  if (!canReadRow(actor, existing)) {
    throw new HttpStatusError(403, 'Access denied to delete this station setup.');
  }

  await withStationSetupsSchema(() =>
    sqlDb
      .delete(rainfallStationSetups)
      .where(
        and(
          eq(rainfallStationSetups.id, existing.id),
          eq(rainfallStationSetups.ownerUid, actor.ownerUid)
        )
      )
  );
  return true;
}
