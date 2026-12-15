/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  Columns3,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  queryMyDashboardExplorer,
  saveMyDashboardConfig,
  deleteMyDashboardConfig,
} from '../services/myDashboardApi';
import type {
  DashboardSavedConfig,
  DashboardScopeFilters,
  ExplorerAggregationOp,
  ExplorerColumnDef,
  ExplorerMetricSpec,
  ExplorerResponse,
  SavedReportTemplatePayload,
} from '../types/myDashboard';

interface MyDashboardExplorerProps {
  filters: DashboardScopeFilters;
  initialDataset?: string;
  initialGroupBy?: string;
  compact?: boolean;
  canExportData: boolean;
  canPublishWorkspaceTemplates: boolean;
  savedTemplates: DashboardSavedConfig[];
  onTemplatesChanged: () => void;
  onOpenModuleTab: (tabId: string) => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const GROUP_BY_OPTIONS = [
  { value: '', label: 'None (Flat Big Table)' },
  { value: 'costCategoryName', label: 'Cost Category' },
  { value: 'costCentreName', label: 'Cost Centre' },
  { value: 'village', label: 'Village' },
  { value: 'blockName', label: 'Block' },
  { value: 'districtName', label: 'District' },
  { value: 'projectName', label: 'Project' },
  { value: 'organizationName', label: 'Organization' },
  { value: 'moduleLabel', label: 'Module / Form' },
  { value: 'category', label: 'Category / Theme' },
  { value: 'status', label: 'Status' },
  { value: 'month', label: 'Month (YYYY-MM)' },
];

function isCurrencyMetric(m: ExplorerMetricSpec): boolean {
  if (m.op === 'COUNT' || m.op === 'DISTINCT_COUNT') return false;
  return /(amount|profit|expense|budget|funding|contribution)/i.test(m.field);
}

const AGG_OPS: Array<{ value: ExplorerAggregationOp; label: string }> = [
  { value: 'COUNT', label: 'COUNT' },
  { value: 'SUM', label: 'SUM' },
  { value: 'AVG', label: 'AVG' },
  { value: 'DISTINCT_COUNT', label: 'DISTINCT COUNT' },
];

const PIVOT_COLORS = ['#2563eb', '#0d9488', '#4f46e5', '#d97706', '#0f172a', '#0284c7'];

const SENSITIVE_EXPORT_FIELD_RE =
  /(samagra|aadhaar|mobile|phone|account|ifsc|gstin|pan|pin\s*code|pincode|unique\s*id|khasra|voucher|receipt|station|village\s*code|meeting\s*id|grant\s*code|budget\s*code|tsas|cert\s*no)/i;

function isSensitiveExportColumn(col: ExplorerColumnDef): boolean {
  return (
    col.type === 'sensitive_id' ||
    SENSITIVE_EXPORT_FIELD_RE.test(col.key) ||
    SENSITIVE_EXPORT_FIELD_RE.test(col.label)
  );
}

function formatCellValue(val: unknown, col: ExplorerColumnDef): string {
  if (val === undefined || val === null) return '—';
  const trimmed = String(val).trim();
  if (trimmed === '') return '—';
  if (col.type === 'sensitive_id') {
    return trimmed;
  }
  if (col.type === 'currency') {
    const n = Number(trimmed);
    return Number.isFinite(n) ? `₹${Math.round(n).toLocaleString('en-IN')}` : trimmed;
  }
  if (col.type === 'number') {
    const n = Number(trimmed);
    return Number.isFinite(n)
      ? n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
      : trimmed;
  }
  return trimmed;
}

/**
 * Protects numeric/ID strings (Samagra, Aadhaar, PAN, Bank Account, Mobile, PIN, Unique ID)
 * with leading zeros intact and prevents spreadsheet formula injection on CSV/Excel export.
 */
function sanitizeForCsvCell(raw: unknown, forceText = false): string {
  if (raw === undefined || raw === null) return '""';
  let str = String(raw).replace(/\r?\n/g, ' ').trim();
  if (str === '' || str === '—') return '""';
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const looksLikeProtectedNumericId =
    /^\d{10,}$/.test(str) || /^0\d+$/.test(str);
  if (forceText || looksLikeProtectedNumericId) {
    return `"=""${str.replace(/"/g, '""')}"""`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export default function MyDashboardExplorer({
  filters,
  initialDataset = '',
  initialGroupBy = '',
  compact = false,
  canExportData,
  canPublishWorkspaceTemplates,
  savedTemplates,
  onTemplatesChanged,
  onOpenModuleTab,
  onNotify,
}: MyDashboardExplorerProps) {
  const [dataset, setDataset] = useState<string>(initialDataset);
  const [groupBy, setGroupBy] = useState<string>(initialGroupBy);
  const [metrics, setMetrics] = useState<ExplorerMetricSpec[]>([
    { field: 'id', op: 'COUNT', label: 'Records' },
    { field: 'areaHa', op: 'SUM', label: 'Total Area (Ha)' },
    { field: 'amountRs', op: 'SUM', label: 'Total Amount (₹)' },
  ]);
  const [chartType, setChartType] = useState<'bar' | 'line' | 'pie' | 'table_only'>('bar');
  const [sortBy, setSortBy] = useState<string>('recordDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(compact ? 25 : 30);

  const [data, setData] = useState<ExplorerResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [visibleColumns, setVisibleColumns] = useState<string[]>([]);
  const [columnPickerOpen, setColumnPickerOpen] = useState<boolean>(false);

  // Add Aggregation control state
  const [newMetricField, setNewMetricField] = useState<string>('areaHa');
  const [newMetricOp, setNewMetricOp] = useState<ExplorerAggregationOp>('SUM');

  // Template Save Panel state
  const [saveModalOpen, setSaveModalOpen] = useState<boolean>(false);
  const [templateName, setTemplateName] = useState<string>('');
  const [templateDesc, setTemplateDesc] = useState<string>('');
  const [templateVisibility, setTemplateVisibility] = useState<'private' | 'workspace'>('private');
  const [savingTemplate, setSavingTemplate] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  useEffect(() => {
    if (initialDataset && initialDataset !== 'all_forms') {
      setDataset(initialDataset);
      setVisibleColumns([]);
      setPage(1);
    }
  }, [initialDataset]);

  useEffect(() => {
    setGroupBy(initialGroupBy);
  }, [initialGroupBy]);

  const loadExplorer = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await queryMyDashboardExplorer({
        dataset,
        filters,
        groupBy,
        metrics,
        sortBy,
        sortDir,
        page,
        pageSize,
      });
      setData(res);
      setVisibleColumns((prev) => {
        const availableKeys = new Set(res.columns.map((c) => c.key));
        const kept = prev.filter((k) => availableKeys.has(k));
        if (kept.length > 0) return kept;
        return res.columns.filter((c) => c.defaultVisible !== false).map((c) => c.key);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to query explorer dataset.');
    } finally {
      setLoading(false);
    }
  }, [dataset, filters, groupBy, metrics, sortBy, sortDir, page, pageSize]);

  useEffect(() => {
    void loadExplorer();
  }, [loadExplorer]);

  const activeColumns = useMemo(() => {
    if (!data) return [];
    const visSet = new Set(visibleColumns);
    const filtered = data.columns.filter((c) => visSet.has(c.key));
    return filtered.length > 0 ? filtered : data.columns.slice(0, 8);
  }, [data, visibleColumns]);

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSort = (key: string) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  const handleAddMetric = () => {
    const colLabel =
      data?.columns.find((c) => c.key === newMetricField)?.label || newMetricField;
    const label = `${newMetricOp} ${colLabel}`;
    if (
      metrics.some((m) => m.field === newMetricField && m.op === newMetricOp)
    ) {
      return;
    }
    setMetrics((prev) => [...prev, { field: newMetricField, op: newMetricOp, label }]);
  };

  const handleRemoveMetric = (idx: number) => {
    setMetrics((prev) => prev.filter((_, i) => i !== idx));
  };

  const applySavedTemplate = (tpl: DashboardSavedConfig) => {
    const p = tpl.payload as Partial<SavedReportTemplatePayload>;
    if (p.dataset && p.dataset !== 'all_forms') setDataset(p.dataset);
    if (Array.isArray(p.visibleColumns) && p.visibleColumns.length > 0) {
      setVisibleColumns(p.visibleColumns);
    }
    if (p.groupBy !== undefined) setGroupBy(p.groupBy);
    if (Array.isArray(p.metrics) && p.metrics.length > 0) setMetrics(p.metrics);
    if (p.chartType) setChartType(p.chartType);
    if (p.sortBy) setSortBy(p.sortBy);
    if (p.sortDir) setSortDir(p.sortDir);
    setPage(1);
    onNotify('success', `Applied report template "${tpl.name}".`);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateName.trim()) {
      onNotify('error', 'Please enter a template name.');
      return;
    }
    setSavingTemplate(true);
    try {
      const effectiveDataset = dataset || data?.dataset || '';
      const payload: SavedReportTemplatePayload = {
        dataset: effectiveDataset,
        visibleColumns,
        filters,
        groupBy,
        metrics,
        chartType,
        sortBy,
        sortDir,
      };
      await saveMyDashboardConfig({
        scopeType: 'report_template',
        visibility: templateVisibility,
        name: templateName.trim(),
        description: templateDesc.trim(),
        payload: payload as unknown as Record<string, unknown>,
      });
      setSaveModalOpen(false);
      setTemplateName('');
      setTemplateDesc('');
      onTemplatesChanged();
      onNotify('success', 'Custom report template saved to Cloud Database.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save report template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string, name: string) => {
    try {
      await deleteMyDashboardConfig(id);
      onTemplatesChanged();
      onNotify('success', `Deleted report template "${name}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete template.');
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    if (!canExportData) {
      onNotify('error', 'CSV/Excel export is disabled for your role.');
      return;
    }
    setExporting(true);
    try {
      const effectiveDataset = dataset || data?.dataset || '';
      const res = await queryMyDashboardExplorer({
        dataset: effectiveDataset,
        filters,
        groupBy,
        metrics,
        sortBy,
        sortDir,
        exportAll: true,
      });

      const exportPivot = Boolean(groupBy && res.groupedRows.length > 0);
      const groupLabel = GROUP_BY_OPTIONS.find((o) => o.value === groupBy)?.label || groupBy;
      const stamp = new Date().toISOString().slice(0, 10);
      const fileSlug = `${effectiveDataset || 'report'}${exportPivot ? `_grouped_by_${groupBy}` : ''}_${stamp}`;

      if (format === 'csv') {
        const lines: string[] = [];
        if (exportPivot) {
          const metricHeaders = metrics.map((m) => m.label || `${m.op} ${m.field}`);
          lines.push(
            [sanitizeForCsvCell(groupLabel), sanitizeForCsvCell('Record Count'), ...metricHeaders.map((h) => sanitizeForCsvCell(h))].join(',')
          );
          for (const g of res.groupedRows) {
            lines.push(
              [
                sanitizeForCsvCell(g._groupKey, true),
                sanitizeForCsvCell(g._count ?? 0),
                ...metrics.map((m) => sanitizeForCsvCell(g[`${m.op}:${m.field}`] ?? 0)),
              ].join(',')
            );
          }
        } else {
          const cols = res.columns.filter((c) => visibleColumns.includes(c.key));
          const exportCols = cols.length > 0 ? cols : res.columns.filter((c) => c.defaultVisible !== false);
          const finalExportCols = exportCols.length > 0 ? exportCols : res.columns.slice(0, 8);
          lines.push(finalExportCols.map((c) => sanitizeForCsvCell(c.label)).join(','));
          for (const row of res.rows) {
            lines.push(
              finalExportCols
                .map((c) =>
                  sanitizeForCsvCell(
                    row[c.key] ?? '',
                    isSensitiveExportColumn(c)
                  )
                )
                .join(',')
            );
          }
        }
        const csvContent = `\uFEFF${lines.join('\r\n')}`;
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fileSlug}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        onNotify('success', `Exported ${fileSlug}.csv safely.`);
      } else {
        // Safe Excel export where sensitive_id and long numbers stay explicitly String ('s')
        const aoa: Array<Array<XLSX.CellObject>> = [];
        if (exportPivot) {
          const headers = [
            groupLabel,
            'Record Count',
            ...metrics.map((m) => m.label || `${m.op} ${m.field}`),
          ];
          aoa.push(headers.map((h) => ({ t: 's', v: String(h) })));
          for (const g of res.groupedRows) {
            aoa.push([
              { t: 's', v: String(g._groupKey ?? '') },
              { t: 'n', v: Number(g._count ?? 0) },
              ...metrics.map((m) => ({
                t: 'n',
                v: Number(g[`${m.op}:${m.field}`] ?? 0),
              })),
            ]);
          }
        } else {
          const cols = res.columns.filter((c) => visibleColumns.includes(c.key));
          const exportCols = cols.length > 0 ? cols : res.columns.filter((c) => c.defaultVisible !== false);
          const finalExportCols = exportCols.length > 0 ? exportCols : res.columns.slice(0, 8);
          aoa.push(finalExportCols.map((c) => ({ t: 's', v: c.label })));
          for (const row of res.rows) {
            aoa.push(
              finalExportCols.map((c) => {
                const raw = row[c.key];
                const strVal = raw === undefined || raw === null ? '' : String(raw).trim();
                if (strVal === '' || strVal === '—') {
                  return { t: 's', v: '' };
                }
                if (
                  isSensitiveExportColumn(c) ||
                  /^\d{10,}$/.test(strVal) ||
                  /^0\d+$/.test(strVal)
                ) {
                  return { t: 's', v: strVal, z: '@' };
                }
                if (c.type === 'number' || c.type === 'currency') {
                  const num = Number(strVal);
                  if (Number.isFinite(num)) return { t: 'n', v: num };
                }
                return { t: 's', v: strVal };
              })
            );
          }
        }
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Report');
        XLSX.writeFile(wb, `${fileSlug}.xlsx`);
        onNotify('success', `Exported ${fileSlug}.xlsx with text-safe IDs.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.totalCount / pageSize)) : 1;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header & Controls */}
      <div className="px-5 py-4 border-b border-[#c0d0f8] bg-[#DCE5FC] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Big Table Explorer &amp; Custom Report Builder
          </h3>
          <p className="text-xs text-slate-700">
            Pivot-style grouping, dynamic column picker, aggregations (SUM, COUNT, AVG, DISTINCT COUNT), saved JSON templates, and safe ID export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadExplorer()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setColumnPickerOpen((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Columns ({activeColumns.length})</span>
            </button>

            {columnPickerOpen && data && (
              <div className="absolute right-0 mt-1.5 z-30 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
                  <span>Show / Hide Columns</span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setVisibleColumns(data.columns.map((c) => c.key))}
                      className="text-blue-600 hover:underline"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleColumns(
                          data.columns.filter((c) => c.defaultVisible !== false).map((c) => c.key)
                        )
                      }
                      className="text-slate-600 hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
                  {data.columns.map((col) => (
                    <label
                      key={col.key}
                      className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-50 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={visibleColumns.includes(col.key)}
                        onChange={() => toggleColumn(col.key)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="truncate flex-1">{col.label}</span>
                      {col.type === 'sensitive_id' && (
                        <span className="text-[10px] font-mono text-slate-400">TEXT</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSaveModalOpen((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-800 inline-flex items-center gap-1.5 transition"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Report Template</span>
          </button>

          {canExportData && (
            <>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport('csv')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport('xlsx')}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel (.xlsx)</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Saved Templates Strip */}
      {savedTemplates.length > 0 && (
        <div className="px-5 py-2.5 bg-[#DCE5FC] border-b border-[#c0d0f8] flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5 mr-1">
            <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
            <span>Saved Templates:</span>
          </span>
          {savedTemplates.map((tpl) => (
            <div
              key={tpl.id}
              className="inline-flex items-center border border-slate-200 bg-white rounded-lg overflow-hidden"
            >
              <button
                type="button"
                onClick={() => applySavedTemplate(tpl)}
                className="px-2.5 py-1 hover:bg-slate-50 text-slate-800 font-medium transition"
                title={tpl.description || `${tpl.visibility === 'workspace' ? 'Shared Workspace' : 'Personal'} template`}
              >
                {tpl.name}
                <span className="text-[10px] text-slate-400 ml-1.5">
                  · {tpl.visibility === 'workspace' ? 'Shared' : 'Personal'}
                </span>
              </button>
              {(tpl.visibility === 'private' || canPublishWorkspaceTemplates) && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTemplate(tpl.id, tpl.name)}
                  className="px-1.5 py-1 border-l border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                  title="Delete saved template"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Save Report Template Drawer */}
      {saveModalOpen && (
        <form
          onSubmit={handleSaveTemplate}
          className="px-5 py-4 bg-blue-50/50 border-b border-blue-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Template Name *
            </label>
            <input
              type="text"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="e.g. Block-wise CRA Area & Spend"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Description (Optional)
            </label>
            <input
              type="text"
              value={templateDesc}
              onChange={(e) => setTemplateDesc(e.target.value)}
              placeholder="Tracks selected columns, grouping & filters"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Visibility
            </label>
            <select
              value={templateVisibility}
              onChange={(e) => setTemplateVisibility(e.target.value as 'private' | 'workspace')}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="private">My Private Template</option>
              {canPublishWorkspaceTemplates && (
                <option value="workspace">Shared Workspace</option>
              )}
            </select>
          </div>
          <div className="md:col-span-2 flex items-center gap-2">
            <button
              type="submit"
              disabled={savingTemplate}
              className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
            >
              {savingTemplate ? 'Saving...' : 'Save JSON'}
            </button>
            <button
              type="button"
              onClick={() => setSaveModalOpen(false)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Pivot / Dataset / Aggregation Configuration Strip */}
      <div className="px-5 py-3.5 border-b border-[#c0d0f8] bg-[#DCE5FC] space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Dataset / Form
            </label>
            <select
              value={dataset || data?.dataset || ''}
              onChange={(e) => {
                setDataset(e.target.value);
                setVisibleColumns([]);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-900"
            >
              {(data?.availableDatasets && data.availableDatasets.length > 0
                ? data.availableDatasets
                : [
                    {
                      key: dataset || '',
                      label: loading ? 'Loading modules...' : 'No permitted modules available',
                      category: 'Module',
                    },
                  ]
              ).map((ds) => (
                <option key={ds.key || 'loading'} value={ds.key}>
                  {ds.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Group By (Pivot Dimension)
            </label>
            <select
              value={groupBy}
              onChange={(e) => {
                setGroupBy(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium text-slate-900"
            >
              {GROUP_BY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Add Aggregation Metric
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={newMetricOp}
                onChange={(e) => setNewMetricOp(e.target.value as ExplorerAggregationOp)}
                className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              >
                {AGG_OPS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
              <select
                value={newMetricField}
                onChange={(e) => setNewMetricField(e.target.value)}
                className="flex-1 min-w-0 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {(data?.columns || []).map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
                <option value="id">Record ID</option>
              </select>
              <button
                type="button"
                onClick={handleAddMetric}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                title="Add Aggregation"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Pivot Chart View
            </label>
            <select
              value={chartType}
              onChange={(e) => setChartType(e.target.value as any)}
              disabled={!groupBy}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg disabled:opacity-50"
            >
              <option value="bar">Bar Chart + Table</option>
              <option value="line">Line Chart + Table</option>
              <option value="pie">Pie Chart + Table</option>
              <option value="table_only">Pivot Table Only</option>
            </select>
          </div>
        </div>

        {/* Active Aggregation Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-500 font-semibold inline-flex items-center gap-1">
              <Layers className="w-3.5 h-3.5" />
              <span>Aggregations:</span>
            </span>
            {metrics.map((m, idx) => {
              const val = data?.summaryTotals[`${m.op}:${m.field}`] ?? 0;
              return (
                <span
                  key={`${m.op}-${m.field}`}
                  className="inline-flex items-center gap-1.5 text-slate-800 border-b border-slate-300 pb-0.5"
                >
                  <span className="text-[11px] text-slate-500">
                    {m.op}({m.field}):
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {isCurrencyMetric(m)
                      ? `₹${Math.round(val).toLocaleString('en-IN')}`
                      : val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                  {metrics.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMetric(idx)}
                      className="text-slate-400 hover:text-rose-600 text-[10px] ml-0.5"
                      title="Remove aggregation"
                    >
                      ×
                    </button>
                  )}
                </span>
              );
            })}
          </div>
          <div className="font-mono tabular-nums text-slate-600">
            Matched Rows: <strong className="text-slate-900">{(data?.totalCount ?? 0).toLocaleString('en-IN')}</strong>
          </div>
        </div>
      </div>

      {error && (
        <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Pivot Grouped Summary Section */}
      {groupBy && data && (
        <div className="p-5 border-b border-slate-200 space-y-4">
          {chartType !== 'table_only' && data.groupedRows.length > 0 && (
            <div className="h-60 w-full text-xs">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === 'bar' ? (
                  <BarChart data={data.groupedRows.slice(0, 15)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="_groupKey" stroke="#64748b" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="_count" name="Record Count" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    {metrics
                      .filter((m) => m.op !== 'COUNT')
                      .slice(0, 1)
                      .map((m) => (
                        <Bar
                          key={`${m.op}:${m.field}`}
                          dataKey={`${m.op}:${m.field}`}
                          name={m.label || `${m.op}(${m.field})`}
                          fill="#0d9488"
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                  </BarChart>
                ) : chartType === 'line' ? (
                  <LineChart data={data.groupedRows.slice(0, 15)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="_groupKey" stroke="#64748b" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line
                      type="monotone"
                      dataKey="_count"
                      name="Record Count"
                      stroke="#2563eb"
                      strokeWidth={2}
                    />
                  </LineChart>
                ) : (
                  <PieChart>
                    <Pie
                      data={data.groupedRows.slice(0, 8)}
                      dataKey="_count"
                      nameKey="_groupKey"
                      cx="50%"
                      cy="50%"
                      outerRadius={84}
                      innerRadius={42}
                    >
                      {data.groupedRows.slice(0, 8).map((row, idx) => (
                        <Cell
                          key={String(row._groupKey)}
                          fill={PIVOT_COLORS[idx % PIVOT_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                )}
              </ResponsiveContainer>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">
                    {GROUP_BY_OPTIONS.find((o) => o.value === groupBy)?.label || groupBy}
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold">Row Count</th>
                  {metrics.map((m) => (
                    <th key={`${m.op}:${m.field}`} className="px-4 py-2.5 text-right font-semibold">
                      {m.label || `${m.op}(${m.field})`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.groupedRows.length === 0 ? (
                  <tr>
                    <td colSpan={2 + metrics.length} className="px-4 py-6 text-center text-slate-500">
                      No grouped rows matched active filters.
                    </td>
                  </tr>
                ) : (
                  data.groupedRows.map((gr) => (
                    <tr key={String(gr._groupKey)} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {String(gr._groupKey)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {Number(gr._count || 0).toLocaleString('en-IN')}
                      </td>
                      {metrics.map((m) => {
                        const v = Number(gr[`${m.op}:${m.field}`] || 0);
                        return (
                          <td
                            key={`${m.op}:${m.field}`}
                            className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700"
                          >
                            {isCurrencyMetric(m)
                              ? `₹${Math.round(v).toLocaleString('en-IN')}`
                              : v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Flat Big Table Records */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              {activeColumns.map((col) => (
                <th
                  key={col.key}
                  className={`px-3.5 ${compact ? 'py-2' : 'py-2.5'} ${
                    col.type === 'number' || col.type === 'currency' ? 'text-right' : 'text-left'
                  } font-semibold whitespace-nowrap`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(col.key)}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>{col.label}</span>
                    <ArrowDownUp className="w-3 h-3 text-slate-400" />
                  </button>
                </th>
              ))}
              <th className={`px-3.5 ${compact ? 'py-2' : 'py-2.5'} text-right font-semibold whitespace-nowrap`}>
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !data ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx}>
                  <td colSpan={activeColumns.length + 1} className="px-4 py-3">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : !data || data.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={activeColumns.length + 1}
                  className="px-4 py-10 text-center text-slate-500"
                >
                  No authorized records matched the active filters. Adjust filters or select another dataset.
                </td>
              </tr>
            ) : (
              data.rows.map((row, idx) => (
                <tr key={`${String(row.id || idx)}-${idx}`} className="hover:bg-slate-50/80">
                  {activeColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3.5 ${compact ? 'py-2' : 'py-2.5'} whitespace-nowrap ${
                        col.type === 'number' || col.type === 'currency'
                          ? 'text-right font-mono tabular-nums text-slate-900'
                          : col.type === 'sensitive_id' || col.type === 'date'
                            ? 'font-mono tabular-nums text-slate-700'
                            : 'text-slate-800'
                      }`}
                    >
                      {formatCellValue(row[col.key], col)}
                    </td>
                  ))}
                  <td className={`px-3.5 ${compact ? 'py-2' : 'py-2.5'} text-right whitespace-nowrap`}>
                    {row.tabId ? (
                      <button
                        type="button"
                        onClick={() => onOpenModuleTab(String(row.tabId))}
                        className="text-blue-600 hover:text-blue-800 font-semibold"
                      >
                        Open →
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {data && data.totalCount > 0 && (
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="font-mono tabular-nums">
            Showing {((page - 1) * pageSize + 1).toLocaleString('en-IN')}–
            {Math.min(page * pageSize, data.totalCount).toLocaleString('en-IN')} of{' '}
            {data.totalCount.toLocaleString('en-IN')} records
          </div>
          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-mono"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 border border-slate-300 bg-white rounded disabled:opacity-40 hover:bg-slate-100 font-medium"
            >
              Prev
            </button>
            <span className="font-mono tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 border border-slate-300 bg-white rounded disabled:opacity-40 hover:bg-slate-100 font-medium"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
