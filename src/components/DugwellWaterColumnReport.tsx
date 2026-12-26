/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Link2,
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

const REPORT_PAGE_SIZE = 12;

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
  monthsByYear: Record<string, Record<number, MonthCellReading | null>>;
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
  const { getOptions } = usePortalConfig();
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [extendedYears, setExtendedYears] = useState<string[]>([]);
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
  const [currentPage, setCurrentPage] = useState(1);

  const configuredYears = getOptions('dugwell_hydrological_year', YEAR_OPTIONS);

  const yearOptions = useMemo(
    () =>
      normalizeYearDropdownOptions(
        [...configuredYears, ...dugwellLogs.map((r) => r.hydrologicalYear)],
        YEAR_OPTIONS
      ),
    [configuredYears, dugwellLogs]
  );

  // Ordered list of years to display when 1 or more years are selected/extended
  const activeReportYears = useMemo(() => {
    const set = new Set<string>();
    if (yearFilter) set.add(yearFilter);
    for (const yr of extendedYears) {
      if (yr) set.add(yr);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [yearFilter, extendedYears]);

  const availableExtendYears = useMemo(
    () => yearOptions.filter((y) => !activeReportYears.includes(y)),
    [yearOptions, activeReportYears]
  );

  const isMultiYearExtended = activeReportYears.length > 1;

  const handleAddExtendYear = (selectedYear: string) => {
    const clean = formatYearFY(selectedYear);
    if (!clean) return;
    setExtendedYears((prev) =>
      prev.includes(clean) ? prev : [...prev, clean].sort((a, b) => a.localeCompare(b))
    );
  };

  const handleRemoveExtendedYear = (yrToRemove: string) => {
    if (yearFilter === yrToRemove && extendedYears.length > 0) {
      // Promote first extended year or simply clear primary year filter
      setYearFilter('');
      return;
    }
    setExtendedYears((prev) => prev.filter((y) => y !== yrToRemove));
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
        ...extendedYears,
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
      extendedYears,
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
    setExtendedYears([]);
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
            monthsByYear: {},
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

      // Pass 2: Populate monthly Water Column [m] values (scoped to selected/extended Hydrological Years)
      if (activeReportYears.length > 0 && !activeReportYears.includes(recYearFY)) continue;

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
            monthsByYear: {},
          };
          rowMap.set(key, targetRow);
        }

        const cellReading: MonthCellReading = {
          waterColumnM: wcVal,
          depthToWaterMpM: m.depthToWaterMpM || '',
          waterLevelBglM: m.waterLevelBglM || '',
          wellStatus: m.wellStatus || '',
          observationDateTime: m.observationDateTime || '',
          waterQualityRemarks: m.waterQualityRemarks || '',
          hydrologicalYear: recYearFY,
        };

        targetRow.months[monthNum] = cellReading;
        if (recYearFY) {
          if (!targetRow.monthsByYear[recYearFY]) {
            targetRow.monthsByYear[recYearFY] = createEmptyMonths();
          }
          targetRow.monthsByYear[recYearFY][monthNum] = cellReading;
        }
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
    activeReportYears,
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
      if (isMultiYearExtended) {
        for (const yr of activeReportYears) {
          for (const def of HYDRO_YEAR_MONTHS) {
            const cell = r.monthsByYear[yr]?.[def.month] || null;
            if (cell) {
              presentCells += 1;
              allValues.push(cell.waterColumnM);
            } else {
              missingCells += 1;
            }
          }
        }
      } else {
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
    }

    const avgWaterColumn =
      allValues.length > 0
        ? (allValues.reduce((s, v) => s + v, 0) / allValues.length).toFixed(2)
        : null;

    return { totalWells, uniqueVillages, presentCells, missingCells, avgWaterColumn };
  }, [reportRows, isMultiYearExtended, activeReportYears]);

  // Pagination: 12 records per page
  const totalPages = Math.max(1, Math.ceil(reportRows.length / REPORT_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    search,
    yearFilter,
    extendedYears,
    ownershipFilter,
    orgFilter,
    projectFilter,
    stateFilter,
    districtFilter,
    tehsilFilter,
    blockFilter,
    clusterFilter,
    gpFilter,
    villageFilter,
  ]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * REPORT_PAGE_SIZE;
    return reportRows.slice(start, start + REPORT_PAGE_SIZE);
  }, [reportRows, safePage]);

  const paginationItems = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const items: Array<number | 'ellipsis'> = [1];
    if (safePage > 3) items.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let p = start; p <= end; p++) items.push(p);
    if (safePage < totalPages - 2) items.push('ellipsis');
    items.push(totalPages);
    return items;
  }, [totalPages, safePage]);

  const handleExportReportCSV = () => {
    const rows = reportRows.map((r, idx) => {
      const vals: number[] = [];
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
        'Hydrological Year Filter':
          activeReportYears.length > 0 ? activeReportYears.join(', ') : 'All Years',
      };
      if (isMultiYearExtended) {
        for (const yr of activeReportYears) {
          for (const def of HYDRO_YEAR_MONTHS) {
            const cell = r.monthsByYear[yr]?.[def.month] || null;
            if (cell !== null) vals.push(cell.waterColumnM);
            out[`${yr} ${def.short} (Water Column m)`] =
              cell !== null ? cell.waterColumnM.toFixed(2) : '';
          }
        }
      } else {
        for (const def of HYDRO_YEAR_MONTHS) {
          const cell = r.months[def.month];
          if (cell !== null) vals.push(cell.waterColumnM);
          out[`${def.short} (Water Column m)`] =
            cell !== null ? cell.waterColumnM.toFixed(2) : '';
        }
      }
      out['Months Present'] = vals.length;
      out['Avg. Water Column [m]'] =
        vals.length > 0
          ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(2)
          : '';
      return out;
    });
    const suffix =
      activeReportYears.length > 0
        ? `_${activeReportYears.map((y) => y.replace(/[^a-zA-Z0-9-]/g, '')).join('_')}`
        : '_AllYears';
    onExportCSV(rows, `Form12_Water_Column_Monthly_Report${suffix}`);
  };

  return (
    <div className="space-y-2.5">
      {/* Report Title Header */}
      <div className="px-3.5 py-2 rounded-lg bg-[#E1F3D8] border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-white border border-emerald-200 flex items-center justify-center shrink-0">
            <BarChart3 className="w-3.5 h-3.5 text-emerald-900" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              Water Column [m] — 12-Month Report
            </h3>
            <p className="text-[10px] text-slate-700 leading-tight">
              Village-wise &amp; well-wise monthly Water Column matrix (June to May hydrological year)
            </p>
          </div>
        </div>

        {canExportData && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportReportCSV}
              disabled={reportRows.length === 0}
              className="px-2.5 py-1 rounded-md bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden bg-white">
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
          <div key={item.label} className="px-3 py-1.5 flex items-baseline justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
              {item.label}
            </p>
            <p className={`text-sm font-bold font-mono tabular-nums shrink-0 ${item.cls}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Bar (Search + Hydro Year + Ownership + Cascading Project & Geography Selection) */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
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
                onChange={(e) => {
                  const next = e.target.value;
                  setYearFilter(next);
                  if (next) {
                    setExtendedYears((prev) => prev.filter((y) => y !== next));
                  }
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                title="Select primary Hydrological Year"
              >
                <option value="">All Hydro. Years ({yearOptions.length})</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <select
                data-ignore-dirty="true"
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleAddExtendYear(e.target.value);
                  }
                }}
                disabled={availableExtendYears.length === 0}
                title="Extend report by selecting additional hydrological year(s)"
                className="px-2.5 py-1.5 text-xs font-semibold bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer disabled:opacity-50"
              >
                <option value="">+ Extend Year (Select)</option>
                {availableExtendYears.map((y) => (
                  <option key={y} value={y}>
                    + {y}
                  </option>
                ))}
              </select>

              {activeReportYears.length > 0 &&
                extendedYears.length > 0 &&
                activeReportYears.map((yr) => (
                  <span
                    key={yr}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-100 text-emerald-950 border border-emerald-300 text-[11px] font-mono font-semibold"
                  >
                    <span>{yr}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveExtendedYear(yr)}
                      title={`Remove ${yr} from extended report`}
                      className="text-emerald-800 hover:text-rose-700 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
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
                    className="sticky left-0 z-30 bg-[#E1F3D8] py-2.5 px-2 text-center w-[44px] min-w-[44px] max-w-[44px] border-r border-emerald-200"
                  >
                    Sr.
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[44px] z-30 bg-[#E1F3D8] py-2.5 px-3 w-[150px] min-w-[150px] max-w-[150px] border-r border-emerald-200"
                  >
                    Village Name
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[194px] z-30 bg-[#E1F3D8] py-2.5 px-3 w-[190px] min-w-[190px] max-w-[190px] border-r border-emerald-300 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.12)]"
                  >
                    Well Code
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2.5 px-2.5 min-w-[100px] border-r border-emerald-200"
                  >
                    Ownership
                  </th>
                  {isMultiYearExtended ? (
                    activeReportYears.map((yr, yrIdx) => (
                      <th
                        key={yr}
                        colSpan={12}
                        className={`py-1.5 px-3 text-center bg-[#E1F3D8] border-b border-emerald-200 ${
                          yrIdx > 0 ? 'border-l-2 border-l-emerald-400' : ''
                        }`}
                      >
                        Water Column [m] — {yr}
                      </th>
                    ))
                  ) : (
                    <th
                      colSpan={12}
                      className="py-1.5 px-3 text-center bg-[#E1F3D8] border-b border-emerald-200"
                    >
                      Water Column [m] — Monthly Matrix (
                      {activeReportYears[0] || 'All Hydrological Years'})
                    </th>
                  )}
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
                  {(isMultiYearExtended ? activeReportYears : ['single']).map((yrKey, yrIdx) =>
                    HYDRO_YEAR_MONTHS.map((def, mIdx) => (
                      <th
                        key={`${yrKey}_${def.month}`}
                        title={
                          isMultiYearExtended
                            ? `${yrKey} · ${def.full} (${def.season})`
                            : `${def.full} (${def.season})`
                        }
                        className={`py-2 px-2 text-center min-w-[68px] border-r border-slate-200 last:border-r-0 ${
                          isMultiYearExtended && yrIdx > 0 && mIdx === 0
                            ? 'border-l-2 border-l-emerald-400'
                            : ''
                        }`}
                      >
                        <div>{def.short}</div>
                        <div className="text-[9px] font-normal normal-case text-slate-400">
                          {isMultiYearExtended
                            ? yrKey
                            : def.season
                                .replace('Post-Monsoon', 'Post')
                                .replace('Pre-Monsoon', 'Pre')}
                        </div>
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {paginatedRows.map((row, idx) => {
                  const rowNumber = (safePage - 1) * REPORT_PAGE_SIZE + idx + 1;
                  const vals = isMultiYearExtended
                    ? activeReportYears.flatMap((yr) =>
                        HYDRO_YEAR_MONTHS.map(
                          (def) => row.monthsByYear[yr]?.[def.month]?.waterColumnM
                        )
                      ).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
                    : HYDRO_YEAR_MONTHS.map(
                        (def) => row.months[def.month]?.waterColumnM
                      ).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
                  const totalPossibleMonths = isMultiYearExtended
                    ? activeReportYears.length * 12
                    : 12;
                  const avgVal =
                    vals.length > 0
                      ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(2)
                      : null;

                  return (
                    <tr key={row.rowKey} className="hover:brightness-[0.985] transition">
                      <td className="sticky left-0 z-20 py-2 px-2 text-center font-mono text-slate-500 w-[44px] min-w-[44px] max-w-[44px] border-r border-slate-200 bg-white">
                        {String(rowNumber).padStart(2, '0')}
                      </td>
                      <td className="sticky left-[44px] z-20 py-2 px-3 font-semibold text-slate-900 w-[150px] min-w-[150px] max-w-[150px] border-r border-slate-200 bg-white">
                        <div className="truncate" title={row.village}>
                          {row.village}
                        </div>
                        {row.projectName && (
                          <div
                            className="text-[10px] font-normal text-slate-400 truncate"
                            title={row.projectName}
                          >
                            {row.projectName}
                          </div>
                        )}
                      </td>
                      <td className="sticky left-[194px] z-20 py-2 px-3 font-mono font-bold text-slate-900 w-[190px] min-w-[190px] max-w-[190px] border-r border-slate-300 bg-white shadow-[2px_0_5px_-2px_rgba(15,23,42,0.12)]">
                        <div className="truncate" title={row.wellCode}>
                          {row.wellCode}
                        </div>
                        {row.ownerName && (
                          <div
                            className="text-[10px] font-sans font-normal text-slate-500 truncate"
                            title={row.ownerName}
                          >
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

                      {(isMultiYearExtended ? activeReportYears : ['single']).map((yrKey, yrIdx) =>
                        HYDRO_YEAR_MONTHS.map((def, mIdx) => {
                          const cell = isMultiYearExtended
                            ? row.monthsByYear[yrKey]?.[def.month] || null
                            : row.months[def.month];
                          const hasData = cell !== null;
                          const tooltip = hasData
                            ? [
                                `${row.village} · ${row.wellCode}`,
                                `${def.full} ${cell.hydrologicalYear || (isMultiYearExtended ? yrKey : '')}`.trim(),
                                `Water Column: ${cell.waterColumnM.toFixed(2)} m`,
                                cell.depthToWaterMpM
                                  ? `Depth MP (A): ${cell.depthToWaterMpM} m`
                                  : '',
                                cell.waterLevelBglM
                                  ? `Water Level bgl: ${cell.waterLevelBglM} m`
                                  : '',
                                cell.wellStatus ? `Status: ${cell.wellStatus}` : '',
                                cell.observationDateTime
                                  ? `Date: ${cell.observationDateTime.replace('T', ' ')}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join('\n')
                            : `${row.village} · ${row.wellCode} — No data for ${def.full}${
                                isMultiYearExtended ? ` (${yrKey})` : ''
                              }`;

                          return (
                            <td
                              key={`${yrKey}_${def.month}`}
                              title={tooltip}
                              className={`py-2 px-2 text-right font-mono tabular-nums border-r border-slate-200 whitespace-nowrap ${
                                isMultiYearExtended && yrIdx > 0 && mIdx === 0
                                  ? 'border-l-2 border-l-emerald-300'
                                  : ''
                              } ${
                                hasData
                                  ? 'bg-[#F4FAF1] font-semibold text-emerald-950'
                                  : 'bg-[#F0F8FF] text-slate-400 text-center'
                              }`}
                            >
                              {hasData ? cell.waterColumnM.toFixed(2) : '—'}
                            </td>
                          );
                        })
                      )}

                      <td className="py-2 px-2.5 text-center font-mono tabular-nums text-slate-700 bg-slate-50 border-l border-slate-200">
                        {vals.length}/{totalPossibleMonths}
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
        <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2.5">
          <span>
            <span className="font-semibold text-slate-800">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level &nbsp;|&nbsp; Water Column [m] = Total Depth from MP &minus; Depth to Water from MP (A)
          </span>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <span className="text-[10px] text-slate-500 font-medium">
              {reportRows.length === 0
                ? 'Showing 0 wells'
                : `Showing ${(safePage - 1) * REPORT_PAGE_SIZE + 1}–${Math.min(
                    safePage * REPORT_PAGE_SIZE,
                    reportRows.length
                  )} of ${reportRows.length} observation ${
                    reportRows.length === 1 ? 'well' : 'wells'
                  } (12/page)`}
            </span>

            {totalPages > 1 && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-0.5 transition cursor-pointer disabled:cursor-not-allowed"
                  title="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>

                {paginationItems.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`el_${idx}`} className="px-1.5 text-slate-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`min-w-[26px] h-6 px-1.5 rounded border text-[11px] font-mono font-semibold transition cursor-pointer ${
                        item === safePage
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-0.5 transition cursor-pointer disabled:cursor-not-allowed"
                  title="Next page"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DugwellWaterColumnReport;
