/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Download,
  Filter,
  Link2,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import type {
  DugwellBaselineRow,
  DugwellMeasurementRow,
  Form12DugwellRecord,
} from '../types';
import {
  formatYearFY,
  normalizeYearDropdownOptions,
  YEAR_OPTIONS,
} from './FormFieldControls';

const REPORT_CUSTOM_YEARS_STORAGE_KEY = 'form12_report_custom_years_v1';

function loadSavedReportCustomYears(): string[] {
  try {
    const raw = localStorage.getItem(REPORT_CUSTOM_YEARS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((x) => formatYearFY(String(x || ''))).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

interface DugwellWaterColumnReportProps {
  dugwellLogs: Form12DugwellRecord[];
  currentGeo?: {
    orgName: string;
    projectName: string;
    stateName: string;
    districtName: string;
    tehsilName: string;
    blockName: string;
    clusterName: string;
    gramPanchayat: string;
    villageName: string;
    hydrologicalYear?: string;
  };
  canExportData?: boolean;
  onExportCSV: (rows: Record<string, unknown>[], filename: string) => void;
}

interface ReportMonthDef {
  month: number;
  short: string;
  full: string;
  season: string;
}

// All 12 months in Hydrological Year order (June -> May)
const HYDRO_YEAR_MONTHS: ReportMonthDef[] = [
  { month: 6, short: 'Jun', full: 'June', season: 'Monsoon' },
  { month: 7, short: 'Jul', full: 'July', season: 'Monsoon' },
  { month: 8, short: 'Aug', full: 'August', season: 'Monsoon' },
  { month: 9, short: 'Sep', full: 'September', season: 'Monsoon' },
  { month: 10, short: 'Oct', full: 'October', season: 'Post-Monsoon' },
  { month: 11, short: 'Nov', full: 'November', season: 'Post-Monsoon' },
  { month: 12, short: 'Dec', full: 'December', season: 'Winter' },
  { month: 1, short: 'Jan', full: 'January', season: 'Winter' },
  { month: 2, short: 'Feb', full: 'February', season: 'Winter' },
  { month: 3, short: 'Mar', full: 'March', season: 'Pre-Monsoon' },
  { month: 4, short: 'Apr', full: 'April', season: 'Pre-Monsoon' },
  { month: 5, short: 'May', full: 'May', season: 'Pre-Monsoon' },
];

interface MonthCellReading {
  waterColumnM: number;
  depthToWaterMpM: string;
  waterLevelBglM: string;
  wellStatus: string;
  observationDateTime: string;
  waterQualityRemarks: string;
  hydrologicalYear: string;
}

interface ReportWellRow {
  rowKey: string;
  organizationName: string;
  projectName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  village: string;
  wellCode: string;
  ownership: '' | 'Community' | 'Individual';
  ownerName: string;
  totalDepthFromMpM: number | null;
  months: Record<number, MonthCellReading | null>;
}

function normToken(v: string | undefined | null): string {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchOpt(a: string | undefined | null, filterVal: string): boolean {
  return !filterVal || normToken(a) === normToken(filterVal);
}

function dedupeSorted(values: string[]): string[] {
  const map = new Map<string, string>();
  for (const raw of values) {
    const clean = (raw || '').trim();
    if (!clean) continue;
    const k = normToken(clean);
    if (!map.has(k)) map.set(k, clean);
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

function parseNum(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function getMonthFromDateTime(dateTimeStr: string | undefined): number | null {
  if (!dateTimeStr || dateTimeStr.length < 7) return null;
  const parts = dateTimeStr.slice(0, 10).split('-');
  if (parts.length < 2) return null;
  const m = Number(parts[1]);
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m : null;
}

function normalizeOwnership(
  raw: string | undefined | null,
  ownerName?: string
): '' | 'Community' | 'Individual' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'community') return 'Community';
  if (s === 'individual') return 'Individual';
  if (String(ownerName || '').trim().toLowerCase() === 'community') return 'Community';
  return '';
}

function resolveWaterColumnValue(
  row: DugwellMeasurementRow,
  totalDepthFromMpM: number | null
): number | null {
  const explicit = parseNum(row.waterColumnM);
  if (explicit !== null) return Number(explicit.toFixed(2));
  const depthA = parseNum(row.depthToWaterMpM);
  if (depthA !== null && totalDepthFromMpM !== null) {
    return Number(Math.max(0, totalDepthFromMpM - depthA).toFixed(2));
  }
  return null;
}

function hasBaselineWellIdentity(w: DugwellBaselineRow): boolean {
  return Boolean(
    w.wellCode?.trim() ||
      w.ownerName?.trim() ||
      w.gpsCoordinates?.trim() ||
      w.totalDepthFromMpM?.trim()
  );
}

export const DugwellWaterColumnReport: React.FC<DugwellWaterColumnReportProps> = ({
  dugwellLogs,
  currentGeo,
  canExportData,
  onExportCSV,
}) => {
  const { getOptions, addDropdownOption, canManageDropdowns } = usePortalConfig();
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [customReportYears, setCustomReportYears] = useState<string[]>(() =>
    loadSavedReportCustomYears()
  );
  const [addingYear, setAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');
  const [yearAddError, setYearAddError] = useState<string | null>(null);
  const [savingYear, setSavingYear] = useState(false);
  const [ownershipFilter, setOwnershipFilter] = useState<'' | 'Community' | 'Individual'>('');
  const [orgFilter, setOrgFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [tehsilFilter, setTehsilFilter] = useState('');
  const [blockFilter, setBlockFilter] = useState('');
  const [clusterFilter, setClusterFilter] = useState('');
  const [gpFilter, setGpFilter] = useState('');
  const [villageFilter, setVillageFilter] = useState('');
  const [showGeoFilters, setShowGeoFilters] = useState(true);

  const configuredYears = getOptions('dugwell_hydrological_year', YEAR_OPTIONS);

  const yearOptions = useMemo(
    () =>
      normalizeYearDropdownOptions(
        [
          ...configuredYears,
          ...customReportYears,
          ...dugwellLogs.map((r) => r.hydrologicalYear),
        ],
        YEAR_OPTIONS
      ),
    [configuredYears, customReportYears, dugwellLogs]
  );

  const handleAddReportYear = async () => {
    const formatted = formatYearFY(newYearInput);
    const match = formatted.match(/^(\d{4})-(\d{2})$/);
    if (!match) {
      setYearAddError('Enter a valid year like 2019-20 or 2026');
      return;
    }
    const startYear = Number(match[1]);
    const endTwo = Number(match[2]);
    if (
      startYear < 1950 ||
      startYear > 2100 ||
      (startYear + 1) % 100 !== endTwo
    ) {
      setYearAddError(
        `Use consecutive hydrological year format (e.g. ${startYear}-${String(startYear + 1).slice(-2)})`
      );
      return;
    }

    setYearAddError(null);
    if (yearOptions.includes(formatted)) {
      setYearFilter(formatted);
      setNewYearInput('');
      setAddingYear(false);
      return;
    }

    setSavingYear(true);
    try {
      const nextCustom = Array.from(new Set([...customReportYears, formatted]));
      setCustomReportYears(nextCustom);
      try {
        localStorage.setItem(
          REPORT_CUSTOM_YEARS_STORAGE_KEY,
          JSON.stringify(nextCustom)
        );
      } catch {
        // Ignore storage quota errors
      }
      if (canManageDropdowns) {
        await addDropdownOption('dugwell_hydrological_year', formatted);
      }
      setYearFilter(formatted);
      setNewYearInput('');
      setAddingYear(false);
    } finally {
      setSavingYear(false);
    }
  };

  // Cascading Project & Geography Filter Options derived from all saved Form 12 records
  const geoOptions = useMemo(() => {
    const orgs = dedupeSorted(dugwellLogs.map((r) => r.organizationName || ''));
    const afterOrg = dugwellLogs.filter((r) => matchOpt(r.organizationName, orgFilter));

    const projects = dedupeSorted(afterOrg.map((r) => r.projectName || ''));
    const afterProject = afterOrg.filter((r) => matchOpt(r.projectName, projectFilter));

    const states = dedupeSorted(afterProject.map((r) => r.stateName || ''));
    const afterState = afterProject.filter((r) => matchOpt(r.stateName, stateFilter));

    const districts = dedupeSorted(afterState.map((r) => r.districtName || ''));
    const afterDistrict = afterState.filter((r) => matchOpt(r.districtName, districtFilter));

    const tehsils = dedupeSorted(afterDistrict.map((r) => r.tehsilName || ''));
    const afterTehsil = afterDistrict.filter((r) => matchOpt(r.tehsilName, tehsilFilter));

    const blocks = dedupeSorted(afterTehsil.map((r) => r.blockName || ''));
    const afterBlock = afterTehsil.filter((r) => matchOpt(r.blockName, blockFilter));

    const clusters = dedupeSorted(afterBlock.map((r) => r.cluster || r.clusterName || ''));
    const afterCluster = afterBlock.filter((r) =>
      matchOpt(r.cluster || r.clusterName, clusterFilter)
    );

    const gps = dedupeSorted(afterCluster.map((r) => r.gramPanchayat || ''));
    const afterGp = afterCluster.filter((r) => matchOpt(r.gramPanchayat, gpFilter));

    const villages = dedupeSorted(afterGp.map((r) => r.village || r.villageName || ''));

    return {
      orgs,
      projects,
      states,
      districts,
      tehsils,
      blocks,
      clusters,
      gps,
      villages,
    };
  }, [
    dugwellLogs,
    orgFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gpFilter,
  ]);

  const activeFilterCount = useMemo(
    () =>
      [
        orgFilter,
        projectFilter,
        stateFilter,
        districtFilter,
        tehsilFilter,
        blockFilter,
        clusterFilter,
        gpFilter,
        villageFilter,
        yearFilter,
        ownershipFilter,
        search.trim(),
      ].filter(Boolean).length,
    [
      orgFilter,
      projectFilter,
      stateFilter,
      districtFilter,
      tehsilFilter,
      blockFilter,
      clusterFilter,
      gpFilter,
      villageFilter,
      yearFilter,
      ownershipFilter,
      search,
    ]
  );

  const clearAllFilters = () => {
    setOrgFilter('');
    setProjectFilter('');
    setStateFilter('');
    setDistrictFilter('');
    setTehsilFilter('');
    setBlockFilter('');
    setClusterFilter('');
    setGpFilter('');
    setVillageFilter('');
    setYearFilter('');
    setOwnershipFilter('');
    setSearch('');
  };

  const matchCurrentForm = () => {
    if (!currentGeo) return;
    setOrgFilter(currentGeo.orgName || '');
    setProjectFilter(currentGeo.projectName || '');
    setStateFilter(currentGeo.stateName || '');
    setDistrictFilter(currentGeo.districtName || '');
    setTehsilFilter(currentGeo.tehsilName || '');
    setBlockFilter(currentGeo.blockName || '');
    setClusterFilter(currentGeo.clusterName || '');
    setGpFilter(currentGeo.gramPanchayat || '');
    setVillageFilter(currentGeo.villageName || '');
    if (currentGeo.hydrologicalYear) {
      setYearFilter(formatYearFY(currentGeo.hydrologicalYear));
    }
  };

  // Build aggregated 12-month Water Column [m] matrix
  const reportRows = useMemo(() => {
    const geoMatchedRecords = dugwellLogs.filter(
      (rec) =>
        matchOpt(rec.organizationName, orgFilter) &&
        matchOpt(rec.projectName, projectFilter) &&
        matchOpt(rec.stateName, stateFilter) &&
        matchOpt(rec.districtName, districtFilter) &&
        matchOpt(rec.tehsilName, tehsilFilter) &&
        matchOpt(rec.blockName, blockFilter) &&
        matchOpt(rec.cluster || rec.clusterName, clusterFilter) &&
        matchOpt(rec.gramPanchayat, gpFilter) &&
        matchOpt(rec.village || rec.villageName, villageFilter)
    );

    const rowMap = new Map<string, ReportWellRow>();

    // Sort oldest -> newest so latest monthly reading wins cleanly if duplicates exist in older data
    const sortedRecords = [...geoMatchedRecords].sort((a, b) =>
      String(a.createdAt || a.entryDate || '').localeCompare(
        String(b.createdAt || b.entryDate || '')
      )
    );

    const createEmptyMonths = (): Record<number, MonthCellReading | null> => {
      const m: Record<number, MonthCellReading | null> = {};
      for (const def of HYDRO_YEAR_MONTHS) m[def.month] = null;
      return m;
    };

    for (const rec of sortedRecords) {
      const village = (rec.village || rec.villageName || '').trim();
      const villageNorm = normToken(village);
      if (!villageNorm) continue;

      const recYearFY = formatYearFY(rec.hydrologicalYear);
      const baselineWells = rec.dugwellData?.baselineWells || [];
      const wellMetaByCode = new Map<string, DugwellBaselineRow>();

      // Pass 1: Register all known baseline wells for this geography
      for (const w of baselineWells) {
        if (!hasBaselineWellIdentity(w)) continue;
        const code = (w.wellCode || '').trim();
        const codeNorm = code.toUpperCase();
        if (!codeNorm) continue;
        wellMetaByCode.set(codeNorm, w);
        const ownership = normalizeOwnership(w.ownership, w.ownerName);
        const key = `${villageNorm}|${codeNorm}|${normToken(ownership)}`;
        const depth = parseNum(w.totalDepthFromMpM);

        if (!rowMap.has(key)) {
          rowMap.set(key, {
            rowKey: key,
            organizationName: rec.organizationName || '',
            projectName: rec.projectName || '',
            stateName: rec.stateName || '',
            districtName: rec.districtName || '',
            tehsilName: rec.tehsilName || '',
            blockName: rec.blockName || '',
            clusterName: rec.cluster || rec.clusterName || '',
            gramPanchayat: rec.gramPanchayat || '',
            village,
            wellCode: code,
            ownership,
            ownerName: (w.ownerName || '').trim(),
            totalDepthFromMpM: depth,
            months: createEmptyMonths(),
          });
        } else {
          const existing = rowMap.get(key)!;
          if (!existing.ownerName && w.ownerName?.trim()) existing.ownerName = w.ownerName.trim();
          if (existing.totalDepthFromMpM === null && depth !== null) {
            existing.totalDepthFromMpM = depth;
          }
          if (!existing.projectName && rec.projectName) existing.projectName = rec.projectName;
          if (!existing.organizationName && rec.organizationName) {
            existing.organizationName = rec.organizationName;
          }
        }
      }

      // Pass 2: Populate monthly Water Column [m] values (scoped to Hydrological Year filter)
      if (yearFilter && recYearFY !== yearFilter) continue;

      const logs = rec.dugwellData?.measurementLogs || [];
      for (const m of logs) {
        const code = (m.wellCode || '').trim();
        const codeNorm = code.toUpperCase();
        if (!codeNorm) continue;

        const monthNum = getMonthFromDateTime(m.observationDateTime);
        if (!monthNum) continue;

        const matchedWell = wellMetaByCode.get(codeNorm);
        const ownership = normalizeOwnership(matchedWell?.ownership, matchedWell?.ownerName);
        const key = `${villageNorm}|${codeNorm}|${normToken(ownership)}`;

        // Also attach to an existing row with same village + wellCode if ownership was blank in one record
        let targetRow = rowMap.get(key);
        if (!targetRow) {
          for (const candidate of rowMap.values()) {
            if (
              normToken(candidate.village) === villageNorm &&
              candidate.wellCode.toUpperCase() === codeNorm &&
              (!candidate.ownership || !ownership || candidate.ownership === ownership)
            ) {
              targetRow = candidate;
              if (!targetRow.ownership && ownership) targetRow.ownership = ownership;
              break;
            }
          }
        }

        const totalDepth =
          parseNum(matchedWell?.totalDepthFromMpM) ?? targetRow?.totalDepthFromMpM ?? null;
        const wcVal = resolveWaterColumnValue(m, totalDepth);
        if (wcVal === null) continue;

        if (!targetRow) {
          targetRow = {
            rowKey: key,
            organizationName: rec.organizationName || '',
            projectName: rec.projectName || '',
            stateName: rec.stateName || '',
            districtName: rec.districtName || '',
            tehsilName: rec.tehsilName || '',
            blockName: rec.blockName || '',
            clusterName: rec.cluster || rec.clusterName || '',
            gramPanchayat: rec.gramPanchayat || '',
            village,
            wellCode: code,
            ownership,
            ownerName: (matchedWell?.ownerName || '').trim(),
            totalDepthFromMpM: totalDepth,
            months: createEmptyMonths(),
          };
          rowMap.set(key, targetRow);
        }

        targetRow.months[monthNum] = {
          waterColumnM: wcVal,
          depthToWaterMpM: m.depthToWaterMpM || '',
          waterLevelBglM: m.waterLevelBglM || '',
          wellStatus: m.wellStatus || '',
          observationDateTime: m.observationDateTime || '',
          waterQualityRemarks: m.waterQualityRemarks || '',
          hydrologicalYear: recYearFY,
        };
      }
    }

    const q = search.trim().toLowerCase();
    return Array.from(rowMap.values())
      .filter((row) => {
        if (ownershipFilter && row.ownership !== ownershipFilter) return false;
        if (!q) return true;
        return (
          row.village.toLowerCase().includes(q) ||
          row.wellCode.toLowerCase().includes(q) ||
          row.ownership.toLowerCase().includes(q) ||
          row.ownerName.toLowerCase().includes(q) ||
          row.projectName.toLowerCase().includes(q) ||
          row.gramPanchayat.toLowerCase().includes(q) ||
          row.districtName.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          a.village.localeCompare(b.village) || a.wellCode.localeCompare(b.wellCode)
      );
  }, [
    dugwellLogs,
    orgFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gpFilter,
    villageFilter,
    yearFilter,
    ownershipFilter,
    search,
  ]);

  const kpis = useMemo(() => {
    const totalWells = reportRows.length;
    const uniqueVillages = new Set(reportRows.map((r) => normToken(r.village))).size;
    let presentCells = 0;
    let missingCells = 0;
    const allValues: number[] = [];

    for (const r of reportRows) {
      for (const def of HYDRO_YEAR_MONTHS) {
        const cell = r.months[def.month];
        if (cell) {
          presentCells += 1;
          allValues.push(cell.waterColumnM);
        } else {
          missingCells += 1;
        }
      }
    }

    const avgWaterColumn =
      allValues.length > 0
        ? (allValues.reduce((s, v) => s + v, 0) / allValues.length).toFixed(2)
        : null;

    return { totalWells, uniqueVillages, presentCells, missingCells, avgWaterColumn };
  }, [reportRows]);

  const handleExportReportCSV = () => {
    const rows = reportRows.map((r, idx) => {
      const vals = HYDRO_YEAR_MONTHS.map((def) => r.months[def.month]?.waterColumnM).filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v)
      );
      const out: Record<string, unknown> = {
        'Sr. No': idx + 1,
        Organization: r.organizationName,
        Project: r.projectName,
        State: r.stateName,
        District: r.districtName,
        Tehsil: r.tehsilName,
        Block: r.blockName,
        Cluster: r.clusterName,
        'Gram Panchayat': r.gramPanchayat,
        'Village Name': r.village,
        'Well Code': r.wellCode,
        Ownership: r.ownership || 'Unspecified',
        'Owner Name': r.ownerName,
        'Hydrological Year Filter': yearFilter || 'All Years',
      };
      for (const def of HYDRO_YEAR_MONTHS) {
        out[`${def.short} (Water Column m)`] =
          r.months[def.month] !== null ? r.months[def.month]!.waterColumnM.toFixed(2) : '';
      }
      out['Months Present'] = vals.length;
      out['Avg. Water Column [m]'] =
        vals.length > 0
          ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(2)
          : '';
      return out;
    });
    const suffix = yearFilter ? `_${yearFilter.replace(/[^a-zA-Z0-9-]/g, '')}` : '_AllYears';
    onExportCSV(rows, `Form12_Water_Column_Monthly_Report${suffix}`);
  };

  return (
    <div className="space-y-4">
      {/* Report Title Header */}
      <div className="px-4 py-3 rounded-xl bg-[#E1F3D8] border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white border border-emerald-200 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4 text-emerald-900" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Water Column [m] — 12-Month Report
            </h3>
            <p className="text-[11px] text-slate-700">
              Village-wise &amp; well-wise monthly Water Column matrix (June to May hydrological year)
            </p>
          </div>
        </div>

        {canExportData && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleExportReportCSV}
              disabled={reportRows.length === 0}
              className="px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden bg-white">
        {[
          { label: 'Total Wells', value: String(kpis.totalWells), cls: 'text-slate-900' },
          { label: 'Villages', value: String(kpis.uniqueVillages), cls: 'text-slate-800' },
          { label: 'Months With Data', value: String(kpis.presentCells), cls: 'text-emerald-800' },
          { label: 'Months Missing', value: String(kpis.missingCells), cls: 'text-sky-700' },
          {
            label: 'Avg. Water Column',
            value: kpis.avgWaterColumn !== null ? `${kpis.avgWaterColumn} m` : '—',
            cls: 'text-emerald-700',
          },
        ].map((item) => (
          <div key={item.label} className="px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {item.label}
            </p>
            <p className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${item.cls}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Bar (Search + Hydro Year + Ownership + Cascading Project & Geography Selection) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div className="flex-1 min-w-[200px] max-w-xs flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                data-ignore-dirty="true"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search village, well code, owner..."
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="inline-flex flex-wrap items-center gap-1.5">
              <select
                data-ignore-dirty="true"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="">All Hydro. Years ({yearOptions.length})</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              {!addingYear ? (
                <button
                  type="button"
                  onClick={() => {
                    setAddingYear(true);
                    setYearAddError(null);
                  }}
                  title="Add another hydrological year option to the report"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Year</span>
                </button>
              ) : (
                <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-emerald-300 rounded-lg p-1 shadow-2xs">
                  <input
                    type="text"
                    data-ignore-dirty="true"
                    value={newYearInput}
                    onChange={(e) => {
                      setNewYearInput(e.target.value);
                      if (yearAddError) setYearAddError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddReportYear();
                      } else if (e.key === 'Escape') {
                        setAddingYear(false);
                        setYearAddError(null);
                      }
                    }}
                    placeholder="e.g. 2019-20"
                    className="w-28 px-2 py-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-emerald-600"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={savingYear || !newYearInput.trim()}
                    onClick={() => void handleAddReportYear()}
                    className="px-2 py-1 rounded bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                    title="Add year to dropdown"
                  >
                    <Check className="w-3 h-3" />
                    <span>{savingYear ? 'Adding...' : 'Add'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingYear(false);
                      setNewYearInput('');
                      setYearAddError(null);
                    }}
                    className="p-1 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                    title="Cancel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <select
              data-ignore-dirty="true"
              value={ownershipFilter}
              onChange={(e) =>
                setOwnershipFilter(e.target.value as '' | 'Community' | 'Individual')
              }
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="">All Ownership</option>
              <option value="Community">Community</option>
              <option value="Individual">Individual</option>
            </select>

            <button
              type="button"
              onClick={() => setShowGeoFilters((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                showGeoFilters
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                Project &amp; Geography Filters
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>

            {currentGeo &&
              (currentGeo.orgName || currentGeo.projectName || currentGeo.villageName) && (
                <button
                  type="button"
                  onClick={matchCurrentForm}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 transition cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Match Current Form</span>
                </button>
              )}

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        </div>

        {yearAddError && (
          <p className="text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1">
            {yearAddError}
          </p>
        )}

        {showGeoFilters && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2 pt-2 border-t border-slate-200/80">
            {[
              {
                label: 'Organization',
                value: orgFilter,
                options: geoOptions.orgs,
                onChange: (val: string) => {
                  setOrgFilter(val);
                  setProjectFilter('');
                  setStateFilter('');
                  setDistrictFilter('');
                  setTehsilFilter('');
                  setBlockFilter('');
                  setClusterFilter('');
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'Project',
                value: projectFilter,
                options: geoOptions.projects,
                onChange: (val: string) => {
                  setProjectFilter(val);
                  setStateFilter('');
                  setDistrictFilter('');
                  setTehsilFilter('');
                  setBlockFilter('');
                  setClusterFilter('');
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'State',
                value: stateFilter,
                options: geoOptions.states,
                onChange: (val: string) => {
                  setStateFilter(val);
                  setDistrictFilter('');
                  setTehsilFilter('');
                  setBlockFilter('');
                  setClusterFilter('');
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'District',
                value: districtFilter,
                options: geoOptions.districts,
                onChange: (val: string) => {
                  setDistrictFilter(val);
                  setTehsilFilter('');
                  setBlockFilter('');
                  setClusterFilter('');
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'Tehsil',
                value: tehsilFilter,
                options: geoOptions.tehsils,
                onChange: (val: string) => {
                  setTehsilFilter(val);
                  setBlockFilter('');
                  setClusterFilter('');
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'Block',
                value: blockFilter,
                options: geoOptions.blocks,
                onChange: (val: string) => {
                  setBlockFilter(val);
                  setClusterFilter('');
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'Cluster',
                value: clusterFilter,
                options: geoOptions.clusters,
                onChange: (val: string) => {
                  setClusterFilter(val);
                  setGpFilter('');
                  setVillageFilter('');
                },
              },
              {
                label: 'Gram Panchayat',
                value: gpFilter,
                options: geoOptions.gps,
                onChange: (val: string) => {
                  setGpFilter(val);
                  setVillageFilter('');
                },
              },
              {
                label: 'Village',
                value: villageFilter,
                options: geoOptions.villages,
                onChange: (val: string) => setVillageFilter(val),
              },
            ].map((f) => (
              <div key={f.label} className="min-w-0">
                <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5 truncate">
                  {f.label}
                </label>
                <select
                  data-ignore-dirty="true"
                  value={f.value}
                  onChange={(e) => f.onChange(e.target.value)}
                  className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600 truncate"
                >
                  <option value="">All ({f.options.length})</option>
                  {f.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 12-Month Water Column [m] Matrix Table */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="overflow-x-auto">
          {reportRows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <BarChart3 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                No dugwell records match the selected Project &amp; Geography filters
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try clearing filters or save Observation Dugwell Baseline Inventory and Water Level Measurement Log records first.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[1440px]">
              <thead>
                <tr className="bg-[#E1F3D8] text-emerald-950 text-[10px] font-bold uppercase tracking-wider border-b border-emerald-200">
                  <th
                    rowSpan={2}
                    className="py-2.5 px-2.5 text-center w-11 border-r border-emerald-200"
                  >
                    Sr.
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-3 min-w-[140px] border-r border-emerald-200"
                  >
                    Village Name
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-3 min-w-[190px] border-r border-emerald-200"
                  >
                    Well Code
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-2.5 min-w-[100px] border-r border-emerald-200"
                  >
                    Ownership
                  </th>
                  <th
                    colSpan={12}
                    className="py-1.5 px-3 text-center bg-[#E1F3D8] border-b border-emerald-200"
                  >
                    Water Column [m] — Monthly Matrix ({yearFilter || 'All Hydrological Years'})
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-2.5 text-center min-w-[72px] border-l border-emerald-200"
                  >
                    Months
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-2.5 text-right min-w-[82px] border-l border-emerald-200"
                  >
                    Avg [m]
                  </th>
                </tr>
                <tr className="bg-emerald-50 text-slate-700 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200">
                  {HYDRO_YEAR_MONTHS.map((def) => (
                    <th
                      key={def.month}
                      title={`${def.full} (${def.season})`}
                      className="py-2 px-2 text-center min-w-[68px] border-r border-slate-200 last:border-r-0"
                    >
                      <div>{def.short}</div>
                      <div className="text-[9px] font-normal normal-case text-slate-400">
                        {def.season.replace('Post-Monsoon', 'Post').replace('Pre-Monsoon', 'Pre')}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {reportRows.map((row, idx) => {
                  const vals = HYDRO_YEAR_MONTHS.map(
                    (def) => row.months[def.month]?.waterColumnM
                  ).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
                  const avgVal =
                    vals.length > 0
                      ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(2)
                      : null;

                  return (
                    <tr key={row.rowKey} className="hover:brightness-[0.985] transition">
                      <td className="py-2 px-2.5 text-center font-mono text-slate-500 border-r border-slate-200 bg-white">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-900 border-r border-slate-200 bg-white">
                        <div>{row.village}</div>
                        {row.projectName && (
                          <div className="text-[10px] font-normal text-slate-400 truncate max-w-[150px]">
                            {row.projectName}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-slate-900 border-r border-slate-200 bg-white whitespace-nowrap">
                        <div>{row.wellCode}</div>
                        {row.ownerName && (
                          <div className="text-[10px] font-sans font-normal text-slate-500 truncate max-w-[200px]">
                            {row.ownerName}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5 border-r border-slate-200 bg-white">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            row.ownership === 'Community'
                              ? 'bg-sky-50 text-sky-800 border border-sky-200'
                              : row.ownership === 'Individual'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'text-slate-500'
                          }`}
                        >
                          {row.ownership || '—'}
                        </span>
                      </td>

                      {HYDRO_YEAR_MONTHS.map((def) => {
                        const cell = row.months[def.month];
                        const hasData = cell !== null;
                        const tooltip = hasData
                          ? [
                              `${row.village} · ${row.wellCode}`,
                              `${def.full} ${cell.hydrologicalYear || ''}`.trim(),
                              `Water Column: ${cell.waterColumnM.toFixed(2)} m`,
                              cell.depthToWaterMpM ? `Depth MP (A): ${cell.depthToWaterMpM} m` : '',
                              cell.waterLevelBglM ? `Water Level bgl: ${cell.waterLevelBglM} m` : '',
                              cell.wellStatus ? `Status: ${cell.wellStatus}` : '',
                              cell.observationDateTime
                                ? `Date: ${cell.observationDateTime.replace('T', ' ')}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join('\n')
                          : `${row.village} · ${row.wellCode} — No data for ${def.full}`;

                        return (
                          <td
                            key={def.month}
                            title={tooltip}
                            className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-200 whitespace-nowrap ${
                              hasData
                                ? 'bg-[#F4FAF1] font-semibold text-emerald-950'
                                : 'bg-[#F0F8FF] text-slate-400 text-center'
                            }`}
                          >
                            {hasData ? cell.waterColumnM.toFixed(2) : '—'}
                          </td>
                        );
                      })}

                      <td className="py-2 px-2.5 text-center font-mono tabular-nums text-slate-700 bg-slate-50 border-l border-slate-200">
                        {vals.length}/12
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-emerald-800 bg-slate-50 border-l border-slate-200">
                        {avgVal !== null ? avgVal : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            <span className="font-semibold text-slate-800">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level &nbsp;|&nbsp; Water Column [m] = Total Depth from MP &minus; Depth to Water from MP (A)
          </span>
          <span className="text-[10px] text-slate-500">
            Showing {reportRows.length} observation {reportRows.length === 1 ? 'well' : 'wells'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default DugwellWaterColumnReport;
