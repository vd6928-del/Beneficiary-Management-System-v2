/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DEFAULT_API_BASE_URL =
  'https://beneficiary-management-system-v2-git-33141225126.asia-southeast1.run.app';

const SAME_ORIGIN_HOST_PATTERN =
  /^(localhost|127\.0\.0\.1|ais-(dev|pre)-[a-z0-9-]+(\.[a-z0-9-]+)+\.run\.app)$/i;

function resolveDefaultCloudRunHostname(): string {
  try {
    return new URL(DEFAULT_API_BASE_URL).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const explicit = (rawUrl || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(explicit)) {
    return explicit;
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    const hostname = (window.location.hostname || '').toLowerCase();
    const defaultCloudRunHost = resolveDefaultCloudRunHostname();
    if (
      SAME_ORIGIN_HOST_PATTERN.test(hostname) ||
      (defaultCloudRunHost && hostname === defaultCloudRunHost)
    ) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }

  return DEFAULT_API_BASE_URL;
}

export const API_BASE_URL: string = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const API_ENDPOINTS = {
  health: '/api/health',
  authSession: '/api/auth/session',
  authSync: '/api/auth/sync',
  authTouchLogin: '/api/auth/touch-login',
  authActivateOwnAdmin: '/api/auth/activate-own-admin',
  authActivateAssignedRole: '/api/auth/activate-assigned-role',
  authBackfillLegacy: '/api/auth/backfill-legacy',

  users: '/api/users',
  userById: (uid: string) => `/api/users/${encodeURIComponent(uid)}`,
  usersSyncProject: '/api/users/sync-project',
  usersRemoveProject: '/api/users/remove-project',

  invitations: '/api/invitations',
  invitationById: (id: string) => `/api/invitations/${encodeURIComponent(id)}`,

  auditLogs: '/api/audit-logs',

  organizations: '/api/organizations',
  organizationById: (id: string) => `/api/organizations/${encodeURIComponent(id)}`,

  projects: '/api/projects',
  projectsBundle: '/api/projects/bundle',
  projectById: (id: string) => `/api/projects/${encodeURIComponent(id)}`,
  projectsSyncUserTeams: '/api/projects/sync-user-teams',
  projectLocations: (projectId: string) =>
    `/api/projects/${encodeURIComponent(projectId)}/locations`,
  projectLocationsBatch: (projectId: string) =>
    `/api/projects/${encodeURIComponent(projectId)}/locations/batch`,
  projectLocationById: (projectId: string, locationId: string) =>
    `/api/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(locationId)}`,
  projectTeam: (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/team`,
  projectTeamMemberById: (projectId: string, memberId: string) =>
    `/api/projects/${encodeURIComponent(projectId)}/team/${encodeURIComponent(memberId)}`,

  locationDirectory: '/api/location-directory',
  locationDirectoryBatch: '/api/location-directory/batch',
  locationDirectoryById: (id: string) => `/api/location-directory/${encodeURIComponent(id)}`,

  dropdownOptions: '/api/dropdown-options',
  dropdownOptionById: (id: string) => `/api/dropdown-options/${encodeURIComponent(id)}`,

  customForms: '/api/custom-forms',
  customFormById: (id: string) => `/api/custom-forms/${encodeURIComponent(id)}`,
  customFormArchive: (id: string) => `/api/custom-forms/${encodeURIComponent(id)}/archive`,
  customFormRestore: (id: string) => `/api/custom-forms/${encodeURIComponent(id)}/restore`,
  customFormSubmissions: (id: string) => `/api/custom-forms/${encodeURIComponent(id)}/submissions`,
  customFormSubmissionsBulk: (id: string) =>
    `/api/custom-forms/${encodeURIComponent(id)}/submissions/bulk`,
  customFormSubmissionById: (id: string, subId: string) =>
    `/api/custom-forms/${encodeURIComponent(id)}/submissions/${encodeURIComponent(subId)}`,

  records: '/api/records',
  recordsByModule: (mod: string) => `/api/records/${encodeURIComponent(mod)}`,
  recordById: (mod: string, id: string) =>
    `/api/records/${encodeURIComponent(mod)}/${encodeURIComponent(id)}`,
  seed: '/api/seed',

  beneficiaries: '/api/beneficiaries',
  beneficiaryById: (id: string) => `/api/beneficiaries/${encodeURIComponent(id)}`,
  beneficiaryDocuments: (beneficiaryId: string) =>
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents`,
  beneficiaryDocumentById: (beneficiaryId: string, docId: string) =>
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents/${encodeURIComponent(docId)}`,
  beneficiaryDocumentDownload: (beneficiaryId: string, docId: string) =>
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents/${encodeURIComponent(docId)}/download`,
} as const;

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}
