/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Form2TrainingMeeting, TrainingParticipant } from '../types';

export function isValidSixDigitMeetingId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{6}$/.test(value.trim());
}

/**
 * Generates a deterministic 6-digit numeric meeting ID (100000–999999) from any
 * legacy record ID or text seed so older records still display a consistent 6-digit ID.
 */
export function deterministicSixDigitId(seed: string): string {
  const clean = String(seed || '').trim();
  if (!clean) return '100000';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 100000 + (Math.abs(hash) % 900000);
  return String(num);
}

/**
 * Resolves the 6-digit meeting ID for display. Uses stored `meetingId` when valid,
 * otherwise falls back deterministically from the record UUID/ID.
 */
export function getDisplayMeetingId(
  record: Partial<Form2TrainingMeeting> | null | undefined
): string {
  if (!record) return '—';
  const stored = String(record.meetingId || '').trim();
  if (/^\d{6}$/.test(stored)) return stored;
  return deterministicSixDigitId(String(record.id || record.dateOfTrainingMeeting || 'meeting'));
}

/**
 * Generates a fresh random 6-digit numeric ID (100000–999999) avoiding collisions
 * with existing meeting IDs.
 */
export function generateUniqueSixDigitMeetingId(
  existingIds: Iterable<string | undefined | null>
): string {
  const used = new Set<string>();
  for (const id of existingIds) {
    const clean = String(id || '').trim();
    if (/^\d{6}$/.test(clean)) used.add(clean);
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = String(100000 + Math.floor(Math.random() * 900000));
    if (!used.has(candidate)) return candidate;
  }
  return deterministicSixDigitId(`${Date.now()}-${Math.random()}`);
}

function normalizeGender(val: unknown): 'Male' | 'Female' | 'Other' {
  const s = String(val ?? '').trim();
  if (s === 'Female' || s === 'Other') return s;
  return 'Male';
}

/**
 * Extracts a normalized list of participants from a Form 2 meeting record,
 * supporting both new multi-beneficiary records and legacy single-participant records.
 */
export function getMeetingParticipants(
  record: Partial<Form2TrainingMeeting> | null | undefined
): TrainingParticipant[] {
  if (!record) return [];
  const rawList = Array.isArray(record.participants) ? record.participants : [];
  const seen = new Set<string>();
  const out: TrainingParticipant[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const uniqueId = String(item.uniqueId || '').trim();
    const nameOfParticipant = String(item.nameOfParticipant || '').trim();
    if (!uniqueId && !nameOfParticipant) continue;
    const dedupeKey = (uniqueId || nameOfParticipant).toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      uniqueId,
      nameOfParticipant: nameOfParticipant || uniqueId,
      fatherHusbandName: String(item.fatherHusbandName || '').trim(),
      gender: normalizeGender(item.gender),
      aadhaarNo: String(item.aadhaarNo || '').trim() || undefined,
      mobileNo: String(item.mobileNo || '').trim() || undefined,
      village: String(item.village || record.village || '').trim() || undefined,
      beneficiaryType:
        item.beneficiaryType === 'Indirect'
          ? 'Indirect'
          : item.beneficiaryType === 'Direct'
            ? 'Direct'
            : record.beneficiaryType,
    });
  }

  if (out.length > 0) return out;

  const fallbackUniqueId = String(record.uniqueId || '').trim();
  const fallbackName = String(record.nameOfParticipant || '').trim();
  if (!fallbackUniqueId && !fallbackName) return [];

  return [
    {
      uniqueId: fallbackUniqueId,
      nameOfParticipant: fallbackName || fallbackUniqueId,
      fatherHusbandName: String(record.fatherHusbandName || '').trim(),
      gender: normalizeGender(record.gender),
      aadhaarNo: String(record.aadhaarNo || '').trim() || undefined,
      mobileNo: String(record.mobileNo || '').trim() || undefined,
      village: String(record.village || '').trim() || undefined,
      beneficiaryType: record.beneficiaryType === 'Indirect' ? 'Indirect' : 'Direct',
    },
  ];
}

export function getMeetingParticipantSummary(
  record: Partial<Form2TrainingMeeting> | null | undefined
): {
  count: number;
  participants: TrainingParticipant[];
  primaryName: string;
  namesPreview: string;
} {
  const participants = getMeetingParticipants(record);
  const count = participants.length;
  if (count === 0) {
    return {
      count: 0,
      participants: [],
      primaryName: '—',
      namesPreview: '—',
    };
  }
  const primaryName = participants[0].nameOfParticipant;
  const namesPreview =
    count === 1
      ? primaryName
      : count <= 3
        ? participants.map((p) => p.nameOfParticipant).join(', ')
        : `${participants
            .slice(0, 2)
            .map((p) => p.nameOfParticipant)
            .join(', ')} +${count - 2} more`;

  return { count, participants, primaryName, namesPreview };
}
