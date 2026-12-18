/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Database,
  FileDown,
  FileText,
  GitBranch,
  HelpCircle,
  Layers,
  RefreshCw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useUiConfig } from '../contexts/UiConfigContext';
import { apiRequestJson, subscribePortalTopic } from '../services/apiClient';
import {
  buildLiveDataFlowSnapshot,
  type DataFlowAuditEntry,
  type DataFlowFormEntry,
} from '../data/dataFlowCatalog';
import type { CustomForm } from '../types';
import type { AllDomainData } from '../utils/analytics';
import DataFlowDiagramSvg from './DataFlowDiagramSvg';
import {
  exportDataFlowToPdf,
  exportDataFlowToWord,
} from '../utils/exportDataFlowDoc';

interface PortalHelpDataFlowModalProps {
  isOpen: boolean;
  onClose: () => void;
  domainData: AllDomainData;
  tempForms: CustomForm[];
  activeTab: string;
  activeTempFormId: string | null;
  activeCraSelection?: { theme: string; formKey: string } | null;
}

type HelpViewTab = 'diagram' | 'matrix' | 'changes';

function resolveCurrentFormKey(
  activeTab: string,
  activeTempFormId: string | null,
  activeCraSelection?: { theme: string; formKey: string } | null
): string | null {
  if (activeTab === 'tempForms' && activeTempFormId) {
    return `custom:${activeTempFormId}`;
  }
  if (activeTab === 'cra' && activeCraSelection?.formKey) {
    return `cra:${activeCraSelection.formKey}`;
  }
  if (activeTab && activeTab !== 'dashboard' && activeTab !== 'ownerPanel') {
    return activeTab;
  }
  return null;
}

export default function PortalHelpDataFlowModal({
  isOpen,
  onClose,
  domainData,
  tempForms,
  activeTab,
  activeTempFormId,
  activeCraSelection,
}: PortalHelpDataFlowModalProps) {
  const { uiConfig } = useUiConfig();
  const {
    organizations,
    offices,
    scopedProjects,
    projectLocations,
    locationDirectory,
    orgOfficeLocations,
  } = usePortalConfig();

  const [selectedFormKey, setSelectedFormKey] = useState<string>('ALL');
  const [viewTab, setViewTab] = useState<HelpViewTab>('diagram');
  const [searchQuery, setSearchQuery] = useState('');
  const [auditLogs, setAuditLogs] = useState<DataFlowAuditEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [exportingKind, setExportingKind] = useState<'pdf' | 'word' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() => new Date().toISOString());

  const svgRef = useRef<SVGSVGElement | null>(null);

  const loadRecentAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await apiRequestJson<{ logs?: DataFlowAuditEntry[] }>('/api/audit-logs?limit=40');
      setAuditLogs(Array.isArray(res?.logs) ? res.logs : []);
      setLastSyncedAt(new Date().toISOString());
    } catch {
      // Keep previous logs if offline or restricted
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  // Load & subscribe to real-time portal changes while open
  useEffect(() => {
    if (!isOpen) return;
    void loadRecentAuditLogs();

    const topics = [
      'audit_logs',
      'ui_config',
      'custom_forms',
      'custom_form_submissions',
      'records',
      'organizations',
      'projects',
      'project_locations',
      'offices',
      'location_directory',
      'org_office_locations',
    ] as const;

    const unsubscribers = topics.map((topic) =>
      subscribePortalTopic(topic, () => {
        setLastSyncedAt(new Date().toISOString());
        void loadRecentAuditLogs();
      })
    );

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);

    return () => {
      unsubscribers.forEach((u) => u());
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, loadRecentAuditLogs, onClose]);

  const snapshot = useMemo(
    () =>
      buildLiveDataFlowSnapshot({
        uiConfig,
        tempForms,
        domainData,
        organizations,
        offices,
        projects: scopedProjects,
        projectLocations,
        locationDirectory,
        orgOfficeLocations,
        recentAuditLogs: auditLogs,
      }),
    [
      uiConfig,
      tempForms,
      domainData,
      organizations,
      offices,
      scopedProjects,
      projectLocations,
      locationDirectory,
      orgOfficeLocations,
      auditLogs,
    ]
  );

  // Sync timestamp whenever any live context changes
  useEffect(() => {
    if (isOpen) {
      setLastSyncedAt(new Date().toISOString());
    }
  }, [isOpen, uiConfig, tempForms, domainData, organizations, scopedProjects, offices]);

  const currentOpenFormKey = resolveCurrentFormKey(
    activeTab,
    activeTempFormId,
    activeCraSelection
  );
  const currentOpenFormMatch = useMemo(
    () => snapshot.forms.find((f) => f.formKey === currentOpenFormKey) || null,
    [snapshot.forms, currentOpenFormKey]
  );

  const selectedForm: DataFlowFormEntry | null = useMemo(() => {
    if (selectedFormKey === 'ALL') return null;
    return snapshot.forms.find((f) => f.formKey === selectedFormKey) || null;
  }, [snapshot.forms, selectedFormKey]);

  const groupedForms = useMemo(() => {
    const map = new Map<string, DataFlowFormEntry[]>();
    snapshot.forms.forEach((f) => {
      const list = map.get(f.categoryLabel) || [];
      list.push(f);
      map.set(f.categoryLabel, list);
    });
    return Array.from(map.entries());
  }, [snapshot.forms]);

  const filteredFormsForMatrix = useMemo(() => {
    const base = selectedForm ? [selectedForm] : snapshot.forms;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base
      .map((form) => {
        const formMatches =
          form.label.toLowerCase().includes(q) ||
          form.primaryTable.toLowerCase().includes(q) ||
          form.summary.toLowerCase().includes(q);
        if (formMatches) return form;
        const matchingCells = form.cellMappings.filter(
          (c) =>
            c.formCellLabel.toLowerCase().includes(q) ||
            c.formFieldKey.toLowerCase().includes(q) ||
            c.sourceOrigin.toLowerCase().includes(q) ||
            c.dbTable.toLowerCase().includes(q) ||
            c.dbColumn.toLowerCase().includes(q) ||
            c.propagatesTo.toLowerCase().includes(q)
        );
        if (matchingCells.length === 0) return null;
        return { ...form, cellMappings: matchingCells };
      })
      .filter((x): x is DataFlowFormEntry => Boolean(x));
  }, [selectedForm, snapshot.forms, searchQuery]);

  const visibleTableEdges = useMemo(() => {
    const edges = selectedForm ? selectedForm.tableEdges : snapshot.allEdges;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return edges;
    return edges.filter(
      (e) =>
        e.fromTable.toLowerCase().includes(q) ||
        e.fromCell.toLowerCase().includes(q) ||
        e.toTable.toLowerCase().includes(q) ||
        e.toCell.toLowerCase().includes(q) ||
        e.relationLabel.toLowerCase().includes(q)
    );
  }, [selectedForm, snapshot.allEdges, searchQuery]);

  const handleExport = async (kind: 'pdf' | 'word', forceAll = false) => {
    setExportError(null);
    setExportingKind(kind);
    try {
      const targetKey = forceAll ? 'ALL' : selectedFormKey;
      const svgEl = forceAll && selectedFormKey !== 'ALL' ? null : svgRef.current;
      if (kind === 'pdf') {
        await exportDataFlowToPdf(snapshot, targetKey, svgEl);
      } else {
        await exportDataFlowToWord(snapshot, targetKey, svgEl);
      }
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : `Failed to generate ${kind.toUpperCase()} document.`
      );
    } finally {
      setExportingKind(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="System Data Flow Help & Documentation"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1340px] h-[92vh] bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <HelpCircle className="w-5 h-5 text-blue-400 shrink-0" />
              <h2 className="text-base font-bold tracking-tight truncate">
                Portal Help &amp; Live Data Flow Architecture
              </h2>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2 font-mono tabular-nums">
              <span>{snapshot.totals.totalForms} Forms</span>
              <span aria-hidden="true">·</span>
              <span>{snapshot.totals.totalTables} PostgreSQL Tables</span>
              <span aria-hidden="true">·</span>
              <span>{snapshot.totals.totalCellMappings} Cell-to-Cell Mappings</span>
              <span aria-hidden="true">·</span>
              <span>UI Rules v{snapshot.uiConfigVersion}</span>
              <span aria-hidden="true">·</span>
              <span>Synced {new Date(lastSyncedAt).toLocaleTimeString('en-IN')}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExport('pdf', false)}
              disabled={exportingKind !== null}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Download current view (All Forms or Selected Form) as PDF"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{exportingKind === 'pdf' ? 'Generating PDF…' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExport('word', false)}
              disabled={exportingKind !== null}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Download current view (All Forms or Selected Form) as Word (.docx)"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingKind === 'word' ? 'Generating Word…' : 'Download Word (.docx)'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
              aria-label="Close Help Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scope & Filter Control Strip */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedFormKey('ALL')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedFormKey === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Forms Combined
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedFormKey === 'ALL') {
                    setSelectedFormKey(
                      currentOpenFormMatch?.formKey || snapshot.forms[0]?.formKey || 'ALL'
                    );
                  }
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedFormKey !== 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Individual Form
              </button>
            </div>

            <select
              value={selectedFormKey}
              onChange={(e) => setSelectedFormKey(e.target.value)}
              aria-label="Select Form Scope"
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-[340px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Forms Combined ({snapshot.forms.length} Forms)</option>
              {groupedForms.map(([categoryLabel, items]) => (
                <optgroup key={categoryLabel} label={categoryLabel}>
                  {items.map((item) => (
                    <option key={item.formKey} value={item.formKey}>
                      {item.label} [{item.primaryTable.split('/')[0].trim()}]
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {currentOpenFormMatch && selectedFormKey !== currentOpenFormMatch.formKey && (
              <button
                type="button"
                onClick={() => setSelectedFormKey(currentOpenFormMatch.formKey)}
                className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Inspect Open Form: {currentOpenFormMatch.shortLabel}
              </button>
            )}

            {selectedFormKey !== 'ALL' && (
              <div className="hidden xl:flex items-center gap-1.5 pl-2 border-l border-slate-200">
                <button
                  type="button"
                  onClick={() => void handleExport('pdf', true)}
                  disabled={exportingKind !== null}
                  className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
                >
                  Full All-Forms PDF
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void handleExport('word', true)}
                  disabled={exportingKind !== null}
                  className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
                >
                  Full All-Forms Word
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewTab('diagram')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewTab === 'diagram'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Flow Diagram</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab('matrix')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewTab === 'matrix'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Table &amp; Cell Matrix</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab('changes')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewTab === 'changes'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Live Changes ({snapshot.liveChanges.length})</span>
              </button>
            </div>
          </div>
        </div>

        {exportError && (
          <div className="px-5 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 font-medium">
            {exportError}
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5 bg-white">
          {/* Selected Form Context Header */}
          {selectedForm ? (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 font-medium">
                  <span>{selectedForm.categoryLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700">{selectedForm.primaryTable}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-800 font-semibold">
                    {selectedForm.recordCount} stored row(s)
                  </span>
                  {selectedForm.isHiddenForUsers && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-semibold">Hidden from Non-Owners</span>
                    </>
                  )}
                  {selectedForm.isDisabledForUsers && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-rose-700 font-semibold">
                        Locked ({selectedForm.disabledMessage || 'Disabled'})
                      </span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900">{selectedForm.label}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{selectedForm.summary}</p>
              </div>
              <div className="text-xs text-slate-600 space-y-1 shrink-0 max-w-md">
                <div>
                  <span className="font-semibold text-slate-800">Upstream Sources: </span>
                  <span className="font-mono text-[11px]">
                    {selectedForm.upstreamTables.join(', ') || 'None'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-800">Downstream Targets: </span>
                  <span className="font-mono text-[11px]">
                    {selectedForm.downstreamTables.join(', ') || 'None'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Unified System Data Flow — Click any Form node inside the diagram to inspect Cell-to-Cell mappings
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Shows live end-to-end flow from Organizations, Offices &amp; Location Directory through Beneficiary/Land Masters, Field &amp; Finance Forms, Custom Forms, PostgreSQL tables, and BI/Exports.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700 flex items-center gap-3 shrink-0">
                <span>Custom Forms: {snapshot.totals.customFormsCount}</span>
                <span aria-hidden="true">·</span>
                <span>Owner Overrides: {snapshot.totals.activeValidationOverrides}</span>
                <span aria-hidden="true">·</span>
                <span>Cross-Table Links: {snapshot.totals.totalTableEdges}</span>
              </div>
            </div>
          )}

          {/* Tab 1: Flow Diagram */}
          {viewTab === 'diagram' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white p-3 overflow-x-auto">
                <div className="min-w-[960px]">
                  <DataFlowDiagramSvg
                    ref={svgRef}
                    snapshot={snapshot}
                    selectedFormKey={selectedFormKey}
                    onSelectForm={(key) => setSelectedFormKey(key)}
                  />
                </div>
              </div>

              {/* Table-to-Table Sync Edges underneath Diagram */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <Database className="w-4 h-4 text-blue-600" />
                    <span>
                      Table-to-Table &amp; Cell-to-Cell Triggers ({visibleTableEdges.length})
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Included automatically in PDF &amp; Word exports
                  </span>
                </div>
                {visibleTableEdges.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-slate-500">
                    This module stores standalone normalized records inside {selectedForm?.primaryTable || 'its table'} scoped by Organization, Project, and Village/Office.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                          <th className="py-2 px-3">Source Table</th>
                          <th className="py-2 px-3">Source Cells</th>
                          <th className="py-2 px-3 w-8"></th>
                          <th className="py-2 px-3">Target Table</th>
                          <th className="py-2 px-3">Target Cells</th>
                          <th className="py-2 px-3">Flow Rule &amp; Trigger</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleTableEdges.map((edge, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-mono font-semibold text-blue-900 align-top">
                              {edge.fromTable}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-700 align-top">
                              {edge.fromCell}
                            </td>
                            <td className="py-2 px-1 text-slate-400 align-top">
                              <ArrowRight className="w-3.5 h-3.5 mt-0.5" />
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-emerald-900 align-top">
                              {edge.toTable}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-700 align-top">
                              {edge.toCell}
                            </td>
                            <td className="py-2 px-3 align-top">
                              <div className="font-semibold text-slate-800">{edge.relationLabel}</div>
                              <div className="text-[11px] text-slate-500">Trigger: {edge.trigger}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Detailed Table & Cell Matrix */}
          {viewTab === 'matrix' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[260px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by form, PostgreSQL table, column/cell, or target..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  Showing {filteredFormsForMatrix.length} form(s)
                </span>
              </div>

              {filteredFormsForMatrix.length === 0 ? (
                <div className="p-8 text-center border border-slate-200 rounded-xl text-xs text-slate-500">
                  No table or cell mappings match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                filteredFormsForMatrix.map((form) => (
                  <div
                    key={form.formKey}
                    className="rounded-xl border border-slate-200 overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-bold text-slate-900">{form.label}</span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-mono text-emerald-800 font-semibold">
                          {form.primaryTable}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {form.recordCount} row(s)
                        </span>
                      </div>
                      {selectedFormKey === 'ALL' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFormKey(form.formKey);
                            setViewTab('diagram');
                          }}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
                        >
                          View Form Diagram →
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-white border-b border-slate-200 text-slate-500 font-semibold">
                            <th className="py-2 px-3">Form Cell / Field</th>
                            <th className="py-2 px-3">Source Origin (Table.Cell)</th>
                            <th className="py-2 px-3">DB Table</th>
                            <th className="py-2 px-3">DB Column (Cell)</th>
                            <th className="py-2 px-3">Propagates To</th>
                            <th className="py-2 px-3">Sync &amp; Rule</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {form.cellMappings.map((cell, cIdx) => (
                            <tr key={`${cell.formFieldKey}-${cIdx}`} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-semibold text-slate-900 align-top">
                                {cell.formCellLabel}
                                <div className="text-[10px] font-mono text-slate-400">
                                  {cell.formFieldKey}
                                </div>
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-blue-900 align-top">
                                {cell.sourceOrigin}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-emerald-900 font-semibold align-top">
                                {cell.dbTable}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-700 align-top">
                                {cell.dbColumn}
                              </td>
                              <td className="py-2 px-3 text-slate-700 align-top">
                                {cell.propagatesTo}
                              </td>
                              <td className="py-2 px-3 align-top whitespace-nowrap">
                                <div className="font-semibold text-slate-800">{cell.syncRule}</div>
                                <div
                                  className={`text-[11px] ${
                                    cell.isRequired ? 'text-rose-700 font-semibold' : 'text-slate-500'
                                  }`}
                                >
                                  {cell.isRequired ? 'Required' : 'Optional'}
                                  {cell.isDynamicOverride ? ' (Owner Override)' : ''}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 3: Live Changes & Sync Log */}
          {viewTab === 'changes' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Real-Time Website Changes &amp; Schema Sync Feed
                  </h4>
                  <p className="text-xs text-slate-600">
                    Automatically captures Owner Panel validation/visibility updates, newly created or edited Custom Forms, Master Hierarchy changes, and database submissions as soon as they occur.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadRecentAuditLogs()}
                  disabled={loadingLogs}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
                  <span>Refresh Live Feed</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Change Event</th>
                      <th className="py-2 px-3">Data / Schema Impact</th>
                      <th className="py-2 px-3">Updated By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshot.liveChanges.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          No recent audit or configuration changes recorded yet.
                        </td>
                      </tr>
                    ) : (
                      snapshot.liveChanges.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap align-top">
                            {item.timestamp
                              ? new Date(item.timestamp).toLocaleString('en-IN')
                              : 'Live'}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap align-top">
                            {item.category}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 align-top">
                            {item.title}
                          </td>
                          <td className="py-2 px-3 text-slate-600 align-top">{item.detail}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600 align-top">
                            {item.actor || 'System'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
