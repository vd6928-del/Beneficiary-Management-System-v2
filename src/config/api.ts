/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DEFAULT_API_BASE_URL =
  'https://beneficiary-management-system-v2-git-33141225126.asia-southeast1.run.app';

const AISTUDIO_HOST_PATTERN =
  /^ais-(dev|pre)-[a-z0-9-]+(\.[a-z0-9-]+)+\.run\.app$/i;

function sanitizeOriginUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  // Handle accidental markdown link paste like "https://...](https://..."
  const stripped = rawUrl.trim().split(/[\s[\]()]+/).find((part) => /^https?:\/\//i.test(part));
  if (!stripped) return null;
  try {
    const parsed = new URL(stripped);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function resolveDefaultCloudRunHostname(): string {
  try {
    return new URL(DEFAULT_API_BASE_URL).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const explicitOrigin = sanitizeOriginUrl(rawUrl);

  if (typeof window !== 'undefined' && window.location?.origin) {
    const hostname = (window.location.hostname || '').toLowerCase();
    const port = window.location.port || '';
    const defaultCloudRunHost = resolveDefaultCloudRunHostname();
    const isLocalFullStack =
      (hostname === 'localhost' || hostname === '127.0.0.1') &&
      (port === '' || port === '3000' || port === '8080');

    if (
      AISTUDIO_HOST_PATTERN.test(hostname) ||
      isLocalFullStack ||
      (defaultCloudRunHost && hostname === defaultCloudRunHost)
    ) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }

  return explicitOrigin || DEFAULT_API_BASE_URL;
}

export const API_BASE_URL: string = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const API_ENDPOINTS = {
  health: '/api/health',
  systemVersion: '/api/system/version',
  systemEvents: '/api/system/events',
  ownerBumpSchemaVersion: '/api/owner/schema-version/bump',
  authSession: '/api/auth/session',
  authSync: '/api/auth/sync',
  authTouchLogin: '/api/auth/touch-login',
  authActivateOwnAdmin: '/api/auth/activate-own-admin',
  authActivateAssignedRole: '/api/auth/activate-assigned-role',
  authBackfillLegacy: '/api/auth/backfill-legacy',
  authLoginEvent: '/api/auth/login-event',
  authLoginFailure: '/api/auth/login-failure',

  ownerOverview: '/api/owner/overview',
  ownerUsers: '/api/owner/users',
  ownerUserStatus: (uid: string) => `/api/owner/users/${encodeURIComponent(uid)}/status`,
  ownerUserPasswordReset: (uid: string) =>
    `/api/owner/users/${encodeURIComponent(uid)}/password-reset`,
  ownerOrganizationStatus: (id: string) =>
    `/api/owner/organizations/${encodeURIComponent(id)}/status`,
  ownerLoginHistory: '/api/owner/login-history',
  uiConfig: '/api/ui-config',
  ownerUiConfig: '/api/owner/ui-config',
  ownerUiConfigReset: '/api/owner/ui-config/reset',

  users: '/api/users',
  userById: (uid: string) => `/api/users/${encodeURIComponent(uid)}`,
  userAccessControls: (uid: string) => `/api/users/${encodeURIComponent(uid)}/access-controls`,
  usersSyncProject: '/api/users/sync-project',
  usersRemoveProject: '/api/users/remove-project',

  invitations: '/api/invitations',
  invitationById: (id: string) => `/api/invitations/${encodeURIComponent(id)}`,

  auditLogs: '/api/audit-logs',

  organizations: '/api/organizations',
  organizationById: (id: string) => `/api/organizations/${encodeURIComponent(id)}`,

  offices: '/api/offices',
  officeById: (id: string) => `/api/offices/${encodeURIComponent(id)}`,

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

  orgOfficeLocations: '/api/org-office-locations',
  orgOfficeLocationsBatch: '/api/org-office-locations/batch',
  orgOfficeLocationById: (id: string) => `/api/org-office-locations/${encodeURIComponent(id)}`,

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
  financePoReceiveGrn: (id: string) =>
    `/api/finance/purchase-orders/${encodeURIComponent(id)}/receive-grn`,
  rainfallStationSetups: '/api/rainfall-station-setups',
  rainfallStationSetupById: (id: string) =>
    `/api/rainfall-station-setups/${encodeURIComponent(id)}`,
  seed: '/api/seed',

  beneficiaries: '/api/beneficiaries',
  beneficiaryFamilyBatch: '/api/beneficiaries/family-batch',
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
