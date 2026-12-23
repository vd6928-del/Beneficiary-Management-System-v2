/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  Activity,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FolderKanban,
  Globe2,
  History,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  fetchOwnerLoginHistoryAndAudit,
  fetchOwnerOverview,
  fetchOwnerUsers,
  triggerOwnerPasswordReset,
  updateOwnerOrganizationStatus,
  updateOwnerUserStatus,
  type OwnerGeoStateNode,
  type OwnerLogsResponse,
  type OwnerOrganizationSummary,
  type OwnerOverviewResponse,
  type OwnerUsersResponse,
} from '../services/ownerApi';
import OwnerDynamicUiControlPanel from './OwnerDynamicUiControlPanel';

interface OwnerPanelProps {
  currentUserEmail: string;
  onExportCSV?: (rows: Record<string, any>[], filename: string) => void;
}

type OwnerSubTab = 'organizations' | 'users' | 'logs' | 'uiControls';
type OrgViewMode = 'table' | 'tree';
type LogSubView = 'login_history' | 'audit_trail';

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function GeoHierarchyTree({ tree }: { tree: OwnerGeoStateNode[] }) {
  if (!tree || tree.length === 0) {
    return (
      <div className="text-xs text-slate-500 py-3">
        No geographic hierarchy entries recorded under this organization yet.
      </div>
    );
  }

  return (
    <div className="space-y-2 text-xs">
      {tree.map((stateNode) => (
        <div
          key={stateNode.name}
          className="border border-slate-200 rounded-lg bg-white overflow-hidden"
        >
          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 font-semibold text-slate-800 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>State: {stateNode.name}</span>
          </div>
          <div className="p-3 space-y-2">
            {stateNode.districts.map((dist) => (
              <div key={dist.name} className="pl-2 border-l-2 border-blue-200 space-y-1.5">
                <div className="font-semibold text-slate-800">
                  District: <span className="text-blue-900">{dist.name}</span>
                </div>
                {dist.blocks.map((blk) => (
                  <div key={blk.name} className="pl-3 border-l border-slate-200 space-y-1">
                    <div className="text-slate-700 font-medium">
                      Block: <span className="font-semibold text-slate-900">{blk.name}</span>
                    </div>
                    <div className="pl-3 space-y-1">
                      {blk.clusters.map((cl) => (
                        <div key={cl.name} className="space-y-0.5">
                          <div className="text-[11px] text-slate-600 font-medium">
                            Cluster: <span className="text-slate-800">{cl.name}</span>
                          </div>
                          <div className="pl-3 space-y-0.5">
                            {cl.gramPanchayats.map((gp) => (
                              <div
                                key={gp.name}
                                className="text-[11px] text-slate-600 flex flex-wrap items-baseline gap-1.5"
                              >
                                <span className="font-medium text-slate-700">GP {gp.name}:</span>
                                {gp.villages.length > 0 ? (
                                  <span className="text-slate-600">
                                    {gp.villages.map((v) => v.name).join(', ')}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">No villages listed</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function OwnerPanel({ currentUserEmail, onExportCSV }: OwnerPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState<OwnerSubTab>('organizations');

  // Overview state
  const [overview, setOverview] = useState<OwnerOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [orgSearch, setOrgSearch] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [orgViewMode, setOrgViewMode] = useState<OrgViewMode>('table');
  const [expandedOrgIds, setExpandedOrgIds] = useState<Record<string, boolean>>({});
  const [orgActionBusyId, setOrgActionBusyId] = useState<string | null>(null);

  // Users directory state
  const [usersData, setUsersData] = useState<OwnerUsersResponse | null>(null);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userOrgFilter, setUserOrgFilter] = useState('ALL');
  const [userRoleFilter, setUserRoleFilter] = useState('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [userActionBusyUid, setUserActionBusyUid] = useState<string | null>(null);

  // Password reset dialog state (never displays or stores any password)
  const [resetResultModal, setResetResultModal] = useState<{
    email: string;
    mode: 'link' | 'email_sent';
    link?: string;
    copied?: boolean;
  } | null>(null);

  // Login history & audit state
  const [logsData, setLogsData] = useState<OwnerLogsResponse | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logSubView, setLogSubView] = useState<LogSubView>('login_history');
  const [logSearch, setLogSearch] = useState('');
  const [logOrgFilter, setLogOrgFilter] = useState('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<'ALL' | 'Success' | 'Failed'>('ALL');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');

  // Status banner
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchOwnerOverview();
      setOverview(data);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to load Platform Owner overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchOwnerUsers({
        search: userSearch,
        organizationId: userOrgFilter,
        role: userRoleFilter,
        status: userStatusFilter,
      });
      setUsersData(data);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to load registered admins & users.');
    } finally {
      setUsersLoading(false);
    }
  }, [userSearch, userOrgFilter, userRoleFilter, userStatusFilter]);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchOwnerLoginHistoryAndAudit({
        search: logSearch,
        organizationId: logOrgFilter,
        status: logStatusFilter,
        dateFrom: logDateFrom,
        dateTo: logDateTo,
        limit: 250,
      });
      setLogsData(data);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to load login history and audit logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [logSearch, logOrgFilter, logStatusFilter, logDateFrom, logDateTo]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeSubTab === 'users') {
      void loadUsers();
    }
  }, [activeSubTab, loadUsers]);

  useEffect(() => {
    if (activeSubTab === 'logs') {
      void loadLogs();
    }
  }, [activeSubTab, loadLogs]);

  const filteredOrgs = useMemo<OwnerOrganizationSummary[]>(() => {
    const list = overview?.organizations || [];
    const q = orgSearch.trim().toLowerCase();
    return list.filter((org) => {
      if (orgStatusFilter === 'Active' && org.status !== 'Active') return false;
      if (orgStatusFilter === 'Inactive' && org.status === 'Active') return false;
      if (!q) return true;
      const hay = [
        org.name,
        org.code,
        org.ownerName,
        org.ownerEmail,
        org.stateName,
        org.districtName,
        ...org.projects.map((p) => `${p.name} ${p.code}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [overview, orgSearch, orgStatusFilter]);

  const handleToggleOrgStatus = async (org: OwnerOrganizationSummary) => {
    const nextStatus: 'Active' | 'Inactive' = org.status === 'Active' ? 'Inactive' : 'Active';
    setOrgActionBusyId(org.id);
    setErrorBanner(null);
    try {
      await updateOwnerOrganizationStatus(org.id, nextStatus);
      showToast(`Organization "${org.name}" is now ${nextStatus}.`);
      await loadOverview();
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to update organization status.');
    } finally {
      setOrgActionBusyId(null);
    }
  };

  const handleToggleUserStatus = async (uid: string, displayName: string, currentlyActive: boolean) => {
    setUserActionBusyUid(uid);
    setErrorBanner(null);
    try {
      const nextActive = !currentlyActive;
      await updateOwnerUserStatus(uid, nextActive);
      showToast(`Account "${displayName}" has been ${nextActive ? 'activated' : 'deactivated'}.`);
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Failed to update user account status.');
    } finally {
      setUserActionBusyUid(null);
    }
  };

  const handlePasswordReset = async (uid: string, email: string) => {
    setUserActionBusyUid(uid);
    setErrorBanner(null);
    try {
      const res = await triggerOwnerPasswordReset(uid);
      if (res.deliveryMode === 'admin_link' && res.resetLink) {
        setResetResultModal({
          email: res.email,
          mode: 'link',
          link: res.resetLink,
          copied: false,
        });
      } else {
        await sendPasswordResetEmail(auth, res.email || email);
        setResetResultModal({
          email: res.email || email,
          mode: 'email_sent',
        });
      }
      showToast(`Password reset initiated for ${res.email || email}.`);
    } catch (err: any) {
      setErrorBanner(
        err?.message ||
          'Unable to generate password reset email. Verify the account uses Email/Password sign-in.'
      );
    } finally {
      setUserActionBusyUid(null);
    }
  };

  const handleRefreshAll = () => {
    void loadOverview();
    if (activeSubTab === 'users') void loadUsers();
    if (activeSubTab === 'logs') void loadLogs();
  };

  const handleExportCurrentLogs = () => {
    if (!onExportCSV || !logsData) return;
    if (logSubView === 'login_history') {
      const rows = logsData.loginHistory.map((item) => ({
        'User Name': item.displayName,
        'Email ID': item.email,
        Role: item.role,
        Organization: item.organizationName,
        'Login Date & Time': formatDateTime(item.createdAt),
        Status: item.status,
        'Auth Method': item.authMethod,
        'Failure Reason': item.failureReason || '',
        'Device / Browser': item.deviceSummary,
        'IP Address': item.ipAddress || '',
      }));
      onExportCSV(rows, 'Owner_Platform_Login_History');
    } else {
      const rows = logsData.auditLogs.map((item) => ({
        'Date & Time': formatDateTime(item.createdAt),
        'Actor Name': item.actorName,
        'Actor Email': item.actorEmail,
        'Actor Role': item.actorRole,
        Organization: item.organizationName,
        Action: item.action,
        Resource: item.resourceType,
        Village: item.village || '',
        Summary: item.summary,
      }));
      onExportCSV(rows, 'Owner_Platform_Audit_Logs');
    }
  };

  const summary = overview?.summary;

  return (
    <div className="space-y-6">
      {/* Top Executive Header (#DCE5FC consistent with portal headers) */}
      <div className="bg-[#DCE5FC] border border-[#c0d0f8] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-white border border-[#c0d0f8] text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
            <Shield className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold tracking-wider uppercase">
                SUPER_ADMIN
              </span>
              <span className="text-xs font-semibold text-slate-700 truncate">
                Platform Owner Console · {currentUserEmail}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
              Owner Panel
            </h1>
            <p className="text-xs text-slate-700 mt-0.5 max-w-3xl">
              Cross-organization structure, geographic hierarchy coverage, registered admins &amp; users governance, login history, and immutable audit trail. Sensitive identifiers are masked by default and passwords are never stored or shown.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={overviewLoading || usersLoading || logsLoading}
            className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-[#c0d0f8] text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition shadow-xs disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                overviewLoading || usersLoading || logsLoading ? 'animate-spin' : ''
              }`}
            />
            <span>Refresh Console</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {errorBanner && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-500 hover:text-rose-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {toastMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-600 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Platform-Wide Summary KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Organizations</span>
            <Building2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary ? summary.totalOrganizations : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary
              ? `${summary.activeOrganizations} active · ${summary.inactiveOrganizations} inactive`
              : 'Loading...'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Active Projects</span>
            <FolderKanban className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary ? summary.totalProjects : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Across all organizations</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Admins &amp; Users</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary ? summary.totalUsers : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary
              ? `${summary.totalAdmins} admins · ${summary.activeUsers} active · ${summary.inactiveUsers} suspended`
              : 'Loading...'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Total Records</span>
            <Layers className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary ? summary.totalRecords.toLocaleString('en-IN') : '—'}
          </div>
          <div className="text-[11px] text-slate-500">All forms, surveys &amp; ledgers</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Geo Coverage</span>
            <Globe2 className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary ? summary.geoCoverage.villages : '—'}
            <span className="text-xs font-normal text-slate-500 ml-1">villages</span>
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {summary
              ? `${summary.geoCoverage.states} St · ${summary.geoCoverage.districts} Dist · ${summary.geoCoverage.blocks} Blk · ${summary.geoCoverage.clusters} Cl · ${summary.geoCoverage.gramPanchayats} GP`
              : 'Loading...'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Logins (24h)</span>
            <Activity className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {summary ? summary.logins24hSuccess + summary.logins24hFailed : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary
              ? `${summary.logins24hSuccess} success · ${summary.logins24hFailed} failed`
              : 'Loading...'}
          </div>
        </div>
      </div>

      {/* Section Switcher Bar */}
      <div className="bg-[#DCE5FC] border border-[#c0d0f8] rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" className="inline-flex flex-wrap items-center gap-1 bg-white/80 p-1 rounded-lg border border-[#c0d0f8]">
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'organizations'}
            onClick={() => setActiveSubTab('organizations')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 transition ${
              activeSubTab === 'organizations'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Organizations &amp; Structure</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'users'}
            onClick={() => setActiveSubTab('users')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 transition ${
              activeSubTab === 'users'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Registered Admins &amp; Users</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'logs'}
            onClick={() => setActiveSubTab('logs')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 transition ${
              activeSubTab === 'logs'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Login History &amp; Audit Log</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'uiControls'}
            onClick={() => setActiveSubTab('uiControls')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 transition ${
              activeSubTab === 'uiControls'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>UI &amp; Form Controls</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 px-2">
          <Lock className="w-3.5 h-3.5 text-blue-700" />
          <span>Server-Verified SUPER_ADMIN Isolation · PII Masked</span>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: ORGANIZATIONS & STRUCTURE                                      */}
      {/* ===================================================================== */}
      {activeSubTab === 'organizations' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Organizations, Projects &amp; Geographic Hierarchy Coverage
              </h2>
              <p className="text-xs text-slate-700">
                Inspect every onboarded organization, its projects, State → District → Block → Cluster → GP → Village coverage, user counts, and saved records.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={orgSearch}
                    onChange={(e) => setOrgSearch(e.target.value)}
                    placeholder="Search org, code, project..."
                    className="pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 w-52 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>

              <select
                value={orgStatusFilter}
                onChange={(e) => setOrgStatusFilter(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
              >
                <option value="ALL">All Status</option>
                <option value="Active">Active Only</option>
                <option value="Inactive">Suspended / Inactive</option>
              </select>

              <div className="inline-flex border border-[#c0d0f8] rounded-lg overflow-hidden bg-white text-xs">
                <button
                  type="button"
                  onClick={() => setOrgViewMode('table')}
                  className={`px-2.5 py-1.5 font-semibold inline-flex items-center gap-1 ${
                    orgViewMode === 'table'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrgViewMode('tree')}
                  className={`px-2.5 py-1.5 font-semibold inline-flex items-center gap-1 ${
                    orgViewMode === 'tree'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5" />
                  <span>Tree View</span>
                </button>
              </div>
            </div>
          </div>

          {overviewLoading ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Loading platform organizations &amp; geographic coverage...
            </div>
          ) : filteredOrgs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No registered organizations match the current filter.
            </div>
          ) : orgViewMode === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <th className="py-2.5 px-4 font-semibold w-8" />
                    <th className="py-2.5 px-3 font-semibold min-w-[200px]">Organization</th>
                    <th className="py-2.5 px-3 font-semibold">Owner Admin</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Projects</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[210px]">
                      Geo Coverage (St/Dist/Blk/Cl/GP/Vil)
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">Users / Admins</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Saved Records</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrgs.map((org) => {
                    const isExpanded = Boolean(expandedOrgIds[org.id]);
                    const isActiveOrg = org.status === 'Active';
                    return (
                      <React.Fragment key={org.id}>
                        <tr className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrgIds((prev) => ({ ...prev, [org.id]: !prev[org.id] }))
                              }
                              className="p-1 rounded hover:bg-slate-200/70 text-slate-600"
                              title="Expand projects & geographic hierarchy"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{org.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {org.code} · {org.stateName}, {org.districtName}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-800">
                              {org.ownerName || org.contactPerson || '—'}
                            </div>
                            <div className="text-[11px] text-slate-500">{org.ownerEmail || '—'}</div>
                            {org.contactPhoneMasked && (
                              <div className="text-[10px] font-mono text-slate-400">
                                {org.contactPhoneMasked}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-slate-900">
                            {org.projectsCount}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-slate-700">
                            {org.geoCounts.states} St · {org.geoCounts.districts} Dist ·{' '}
                            {org.geoCounts.blocks} Blk · {org.geoCounts.clusters} Cl ·{' '}
                            {org.geoCounts.gramPanchayats} GP ·{' '}
                            <strong className="text-blue-700">{org.geoCounts.villages} Vil</strong>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div className="font-bold text-slate-900">{org.usersCount} users</div>
                            <div className="text-[11px] text-slate-500">
                              {org.adminsCount} admin · {org.activeUsersCount} active
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div className="font-bold text-slate-900">
                              {org.totalRecordsCount.toLocaleString('en-IN')}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {org.recordsBreakdown.beneficiaries} ben ·{' '}
                              {org.recordsBreakdown.predefinedForms + org.recordsBreakdown.surveys} forms
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                isActiveOrg
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-50 text-rose-800 border-rose-200'
                              }`}
                            >
                              {isActiveOrg ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              {org.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={orgActionBusyId === org.id}
                              onClick={() => void handleToggleOrgStatus(org)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition disabled:opacity-50 ${
                                isActiveOrg
                                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {isActiveOrg ? 'Suspend' : 'Activate'}
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={9} className="px-6 py-4 border-t border-slate-200">
                              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                {/* Left: Projects & Record Breakdown */}
                                <div className="lg:col-span-6 space-y-3">
                                  <div className="text-xs font-bold text-slate-900">
                                    Projects ({org.projects.length}) &amp; Record Breakdown
                                  </div>
                                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                                      <div className="text-slate-500">Beneficiaries</div>
                                      <div className="font-bold text-slate-900">
                                        {org.recordsBreakdown.beneficiaries}
                                      </div>
                                    </div>
                                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                                      <div className="text-slate-500">Land Records</div>
                                      <div className="font-bold text-slate-900">
                                        {org.recordsBreakdown.landRecords}
                                      </div>
                                    </div>
                                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                                      <div className="text-slate-500">Pre-defined Forms</div>
                                      <div className="font-bold text-slate-900">
                                        {org.recordsBreakdown.predefinedForms}
                                      </div>
                                    </div>
                                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                                      <div className="text-slate-500">Surveys</div>
                                      <div className="font-bold text-slate-900">
                                        {org.recordsBreakdown.surveys}
                                      </div>
                                    </div>
                                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                                      <div className="text-slate-500">Custom Forms</div>
                                      <div className="font-bold text-slate-900">
                                        {org.recordsBreakdown.customForms}
                                      </div>
                                    </div>
                                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                                      <div className="text-slate-500">Finance &amp; Stock</div>
                                      <div className="font-bold text-slate-900">
                                        {org.recordsBreakdown.financeInventory}
                                      </div>
                                    </div>
                                  </div>

                                  {org.projects.length === 0 ? (
                                    <div className="text-xs text-slate-500 py-2">
                                      No projects created under this organization yet.
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {org.projects.map((p) => (
                                        <div
                                          key={p.id}
                                          className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                        >
                                          <div className="min-w-0">
                                            <div className="font-semibold text-slate-900 truncate">
                                              {p.name}{' '}
                                              <span className="text-[11px] font-mono text-slate-500">
                                                ({p.code})
                                              </span>
                                            </div>
                                            <div className="text-[11px] text-slate-500 truncate">
                                              {p.stateName} · {p.districtName}
                                              {p.blockName ? ` · ${p.blockName}` : ''}
                                            </div>
                                          </div>
                                          <div className="text-right shrink-0 text-[11px] font-mono text-slate-700">
                                            <div>{p.geoCounts.villages} villages</div>
                                            <div className="text-[10px] text-slate-500">{p.status}</div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Right: Geographic Hierarchy Tree */}
                                <div className="lg:col-span-6 space-y-2">
                                  <div className="text-xs font-bold text-slate-900">
                                    Geographic Hierarchy Tree (State → District → Block → Cluster → GP → Village)
                                  </div>
                                  <div className="max-h-72 overflow-y-auto pr-1">
                                    <GeoHierarchyTree tree={org.geoTree} />
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Full Tree View Mode */
            <div className="p-5 space-y-4">
              {filteredOrgs.map((org) => (
                <div
                  key={org.id}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40"
                >
                  <div className="px-4 py-3 bg-[#DCE5FC]/60 border-b border-[#c0d0f8] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {org.name}{' '}
                        <span className="font-mono text-xs font-normal text-slate-600">
                          ({org.code})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700">
                        {org.projectsCount} Projects · {org.usersCount} Users ({org.adminsCount} Admins) ·{' '}
                        {org.totalRecordsCount.toLocaleString('en-IN')} Records · {org.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={orgActionBusyId === org.id}
                      onClick={() => void handleToggleOrgStatus(org)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {org.status === 'Active' ? 'Suspend Org' : 'Activate Org'}
                    </button>
                  </div>
                  <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-5 space-y-2">
                      <div className="text-xs font-bold text-slate-800">
                        Projects ({org.projects.length})
                      </div>
                      {org.projects.length === 0 ? (
                        <div className="text-xs text-slate-500">No projects configured.</div>
                      ) : (
                        org.projects.map((p) => (
                          <div
                            key={p.id}
                            className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                          >
                            <div className="font-semibold text-slate-900">
                              {p.name} <span className="font-mono text-slate-500">({p.code})</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {p.geoCounts.blocks} Blocks · {p.geoCounts.clusters} Clusters ·{' '}
                              {p.geoCounts.gramPanchayats} GPs · {p.geoCounts.villages} Villages
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="lg:col-span-7 space-y-2">
                      <div className="text-xs font-bold text-slate-800">
                        Geographic Hierarchy Coverage
                      </div>
                      <div className="max-h-72 overflow-y-auto pr-1">
                        <GeoHierarchyTree tree={org.geoTree} />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: REGISTERED ADMINS & USERS DIRECTORY                            */}
      {/* ===================================================================== */}
      {activeSubTab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Registered Admins &amp; Users Directory (All Organizations)
                </h2>
                <p className="text-xs text-slate-700">
                  Manage account status and initiate password resets across all organizations. Passwords are never stored or displayed.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-800 font-semibold">
                {usersData
                  ? `${usersData.users.length} shown of ${usersData.totalCount} total accounts`
                  : 'Loading...'}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-4 flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search by full name, email, org, state..."
                    className="w-full pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <select
                  value={userOrgFilter}
                  onChange={(e) => setUserOrgFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="ALL">All Organizations</option>
                  {(usersData?.organizations || overview?.organizations || []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                  <option value="__unassigned__">Direct / Unassigned Workspace</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="ALL">All Roles</option>
                  <option value="SUPER_ADMIN">Platform Owner (SUPER_ADMIN)</option>
                  <option value="admin">Organization Admin (L4)</option>
                  <option value="state_incharge">State Incharge (L3)</option>
                  <option value="project_manager">Project Manager (L2)</option>
                  <option value="team_member">Team Member / Cluster Coord. (L2.1)</option>
                  <option value="field_worker">Field Worker / Animator (L1)</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="ALL">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive / Suspended</option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                  <th className="py-2.5 px-4 font-semibold min-w-[180px]">Full Name</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[200px]">Registered Email ID</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[170px]">Organization</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[150px]">Role</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Created Date</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Last Login</th>
                  <th className="py-2.5 px-4 font-semibold text-right min-w-[210px]">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersLoading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Loading registered accounts...
                    </td>
                  </tr>
                ) : !usersData || usersData.users.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No accounts match the selected filters.
                    </td>
                  </tr>
                ) : (
                  usersData.users.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{u.displayName}</div>
                        <div className="text-[11px] text-slate-500">
                          {[u.stateName, u.districtName].filter(Boolean).join(', ') || '—'}
                          {u.mobileNoMasked ? ` · ${u.mobileNoMasked}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-800">{u.email}</td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{u.organizationName}</div>
                        {u.organizationNames.length > 1 && (
                          <div className="text-[10px] text-slate-500">
                            +{u.organizationNames.length - 1} more org(s)
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {u.isPlatformOwner ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            SUPER_ADMIN
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-semibold">
                            {u.roleLabel}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            u.isActive
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {u.isActive ? (
                            <UserCheck className="w-3 h-3" />
                          ) : (
                            <UserX className="w-3 h-3" />
                          )}
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[11px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateOnly(u.createdAt)}
                      </td>
                      <td className="py-3 px-3 text-[11px] font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={userActionBusyUid === u.uid}
                            onClick={() => void handlePasswordReset(u.uid, u.email)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
                            title="Send password reset link (passwords are never viewed)"
                          >
                            <KeyRound className="w-3 h-3 text-blue-600" />
                            <span>Reset Link</span>
                          </button>

                          {!u.isPlatformOwner ? (
                            <button
                              type="button"
                              disabled={userActionBusyUid === u.uid}
                              onClick={() =>
                                void handleToggleUserStatus(u.uid, u.displayName, u.isActive)
                              }
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition disabled:opacity-50 ${
                                u.isActive
                                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          ) : (
                            <span className="px-2 py-1 text-[10px] font-semibold text-slate-400">
                              Protected
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: LOGIN HISTORY & AUDIT LOG                                      */}
      {/* ===================================================================== */}
      {activeSubTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Login History &amp; Platform Audit Logs
                </h2>
                <p className="text-xs text-slate-700">
                  Track sign-in timestamps, success/failed attempts, browser/device metadata, and cross-organization administrative audit events.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex border border-[#c0d0f8] rounded-lg overflow-hidden bg-white text-xs">
                  <button
                    type="button"
                    onClick={() => setLogSubView('login_history')}
                    className={`px-3 py-1.5 font-semibold ${
                      logSubView === 'login_history'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Login History ({logsData?.loginHistory.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogSubView('audit_trail')}
                    className={`px-3 py-1.5 font-semibold ${
                      logSubView === 'audit_trail'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Audit Trail ({logsData?.auditLogs.length ?? 0})
                  </button>
                </div>

                {onExportCSV && (
                  <button
                    type="button"
                    onClick={handleExportCurrentLogs}
                    disabled={!logsData}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
              </div>
            </div>

            {/* Filter Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-3 flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search user, email, device, action..."
                    className="w-full pl-3 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <select
                  value={logOrgFilter}
                  onChange={(e) => setLogOrgFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="ALL">All Organizations</option>
                  {(logsData?.organizations || overview?.organizations || []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  value={logStatusFilter}
                  onChange={(e) => setLogStatusFilter(e.target.value as any)}
                  disabled={logSubView !== 'login_history'}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 disabled:opacity-50"
                >
                  <option value="ALL">All Status</option>
                  <option value="Success">Success</option>
                  <option value="Failed">Failed</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <input
                  type="date"
                  value={logDateFrom}
                  onChange={(e) => setLogDateFrom(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  title="From Date"
                />
              </div>

              <div className="lg:col-span-2 flex items-center gap-1.5">
                <input
                  type="date"
                  value={logDateTo}
                  onChange={(e) => setLogDateTo(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  title="To Date"
                />
                {(logSearch || logOrgFilter !== 'ALL' || logStatusFilter !== 'ALL' || logDateFrom || logDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogSearch('');
                      setLogOrgFilter('ALL');
                      setLogStatusFilter('ALL');
                      setLogDateFrom('');
                      setLogDateTo('');
                    }}
                    className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-600 hover:text-slate-900 shrink-0"
                    title="Clear filters"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {logSubView === 'login_history' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Login Date &amp; Time</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[160px]">User Name</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[190px]">Email ID</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[150px]">Organization</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[190px]">Browser / Device Info</th>
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">IP / Method</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logsLoading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        Loading login history...
                      </td>
                    </tr>
                  ) : !logsData || logsData.loginHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No login events recorded in the selected date range and filters yet.
                      </td>
                    </tr>
                  ) : (
                    logsData.loginHistory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-700 whitespace-nowrap">
                          {formatDateTime(item.createdAt)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{item.displayName}</div>
                          {item.role && (
                            <div className="text-[10px] text-slate-500 uppercase">{item.role}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-800">
                          {item.email}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{item.organizationName}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                              item.status === 'Success'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                            }`}
                          >
                            {item.status === 'Success' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            {item.status}
                          </span>
                          {item.failureReason && (
                            <div className="text-[10px] text-rose-600 mt-0.5 max-w-[200px] truncate">
                              {item.failureReason}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{item.deviceSummary}</td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          <div>{item.ipAddress || '—'}</div>
                          <div className="text-[10px] text-slate-400 uppercase">
                            {item.authMethod}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                    <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Date &amp; Time</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[180px]">Actor</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[150px]">Organization</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[160px]">Action &amp; Resource</th>
                    <th className="py-2.5 px-4 font-semibold min-w-[280px]">
                      Audit Summary (PII Masked)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logsLoading ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Loading platform audit trail...
                      </td>
                    </tr>
                  ) : !logsData || logsData.auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No audit log events match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    logsData.auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-700 whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{log.actorName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {log.actorEmail} · {log.actorRole}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{log.organizationName}</td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-800">
                            {log.action}
                          </span>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {log.resourceType}
                            {log.village ? ` · ${log.village}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: DYNAMIC UI & FORM CONTROL PANEL                                */}
      {/* ===================================================================== */}
      {activeSubTab === 'uiControls' && (
        <OwnerDynamicUiControlPanel currentUserEmail={currentUserEmail} />
      )}

      {/* Password Reset Link / Confirmation Modal */}
      {resetResultModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-lg w-full overflow-hidden">
            <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <KeyRound className="w-4 h-4 text-blue-700" />
                <span>Password Reset Initiated</span>
              </div>
              <button
                type="button"
                onClick={() => setResetResultModal(null)}
                className="text-slate-600 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-700">
              {resetResultModal.mode === 'link' && resetResultModal.link ? (
                <>
                  <p>
                    A secure, single-use Firebase password reset link has been generated for{' '}
                    <strong className="text-slate-900">{resetResultModal.email}</strong>. Share this
                    link privately with the user so they can set a new password directly.
                  </p>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 font-mono text-[11px] break-all text-slate-800">
                    {resetResultModal.link}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(resetResultModal.link || '');
                        setResetResultModal((prev) => (prev ? { ...prev, copied: true } : prev));
                      }}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5"
                    >
                      {resetResultModal.copied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied Link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Reset Link</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetResultModal(null)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold"
                    >
                      Close
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    An official password reset email has been dispatched to{' '}
                    <strong className="text-slate-900">{resetResultModal.email}</strong> via Firebase
                    Authentication. No plaintext passwords are stored or exposed.
                  </p>
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setResetResultModal(null)}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                    >
                      Done
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
