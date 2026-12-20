/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Form2TrainingMeeting, TrainingParticipant } from '../types';

const ALPHANUMERIC_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const LETTER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGIT_CHARS = '23456789';

export function isValidMeetingId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z0-9]{6}$/i.test(value.trim());
}

export const isValidSixDigitMeetingId = isValidMeetingId;

/**
 * Generates a deterministic 6-character alphanumeric meeting ID (e.g. "K7M4P2") from any
 * legacy record ID or text seed so older records still display a consistent alphanumeric ID.
 */
export function deterministicAlphanumericMeetingId(seed: string): string {
  const clean = String(seed || '').trim() || 'meeting';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const chars: string[] = [];
  let state = Math.abs(hash) >>> 0;
  for (let i = 0; i < 6; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    chars.push(ALPHANUMERIC_CHARS[state % ALPHANUMERIC_CHARS.length]);
  }
  if (!/[A-Z]/.test(chars.join(''))) {
    chars[0] = LETTER_CHARS[state % LETTER_CHARS.length];
  }
  if (!/[0-9]/.test(chars.join(''))) {
    chars[5] = DIGIT_CHARS[(state >>> 4) % DIGIT_CHARS.length];
  }
  return chars.join('');
}

export const deterministicSixDigitId = deterministicAlphanumericMeetingId;

/**
 * Resolves the 6-character alphanumeric meeting ID for display. Uses stored `meetingId`
 * when valid (uppercase 6-char alphanumeric), otherwise falls back deterministically.
 */
export function getDisplayMeetingId(
  record: Partial<Form2TrainingMeeting> | null | undefined
): string {
  if (!record) return '—';
  const stored = String(record.meetingId || '').trim().toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(stored)) return stored;
  return deterministicAlphanumericMeetingId(
    String(record.id || record.dateOfTrainingMeeting || 'meeting')
  );
}

/**
 * Generates a fresh random 6-character alphanumeric ID (always containing both letters
 * and digits) avoiding collisions with existing meeting IDs.
 */
export function generateUniqueMeetingId(
  existingIds: Iterable<string | undefined | null>
): string {
  const used = new Set<string>();
  for (const id of existingIds) {
    const clean = String(id || '').trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(clean)) used.add(clean);
  }
  for (let attempt = 0; attempt < 250; attempt++) {
    const chars: string[] = [];
    for (let i = 0; i < 6; i++) {
      chars.push(ALPHANUMERIC_CHARS[Math.floor(Math.random() * ALPHANUMERIC_CHARS.length)]);
    }
    if (!/[A-Z]/.test(chars.join(''))) {
      chars[0] = LETTER_CHARS[Math.floor(Math.random() * LETTER_CHARS.length)];
    }
    if (!/[0-9]/.test(chars.join(''))) {
      chars[3] = DIGIT_CHARS[Math.floor(Math.random() * DIGIT_CHARS.length)];
    }
    const candidate = chars.join('');
    if (!used.has(candidate)) return candidate;
  }
  return deterministicAlphanumericMeetingId(`${Date.now()}-${Math.random()}`);
}

export const generateUniqueSixDigitMeetingId = generateUniqueMeetingId;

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
      familyUniqueId: String(item.familyUniqueId || '').trim() || undefined,
      uniqueId,
      nameOfParticipant: nameOfParticipant || uniqueId,
      fatherHusbandName: String(item.fatherHusbandName || '').trim(),
      gender: normalizeGender(item.gender),
      category: String(item.category || '').trim() || undefined,
      hamletTola: String(item.hamletTola || '').trim() || undefined,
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
