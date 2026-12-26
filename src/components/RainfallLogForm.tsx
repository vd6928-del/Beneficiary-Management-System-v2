/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type Form11RainfallRecord,
  type RainfallDayEntry,
  type RainfallStationSetupRecord,
  type VillageType,
} from '../types';
import { generateId } from '../utils';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
import RecordDetailModal from './RecordDetailModal';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  deleteRainfallStationSetup,
  fetchRainfallStationSetups,
  saveRainfallStationSetup,
  updateRainfallStationSetup,
  type SaveRainfallStationSetupPayload,
} from '../services/rainfallStationsApi';
import { subscribePortalTopic } from '../services/apiClient';
import {
  DropdownManagerButton,
  EMPTY_PROJECT_GEO,
  MONTH_OPTIONS,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  YEAR_OPTIONS,
  deriveYearMonthFromDate,
  formatMonthYearFY,
  formatYearFY,
  normalizeYearDropdownOptions,
  type ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  ArrowLeft,
  Calculator,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Download,
  Edit2,
  Eye,
  Info,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';

interface RainfallLogFormProps {
  rainfallLogs: Form11RainfallRecord[];
  onAdd: (r: Form11RainfallRecord) => void;
  onUpdate: (r: Form11RainfallRecord) => void;
  onDelete: (id: string) => void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form11RainfallRecord | null;
  onClearExternalEdit?: () => void;
}

type EntryMode = 'daily' | 'monthly' | 'yearly';

const DEFAULT_WEATHER_REMARKS = [
  'Clear / No Rain',
  'Trace / Light Drizzle',
  'Light Rain',
  'Moderate Rain',
  'Heavy Rain',
  'Very Heavy Rain',
  'Thunderstorm & Rain',
  'Hail / Strong Wind',
  'Gauge Overflow',
];

const CALENDAR_YEARS = YEAR_OPTIONS;

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function to24HourValue(raw: string): string {
  const clean = raw.trim();
  const match12 = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let h = Number(match12[1]);
    const m = Number(match12[2]);
    const period = match12[3].toUpperCase();
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 1 || h > 12 || m < 0 || m > 59) {
      return '';
    }
    if (period === 'AM' && h === 12) h = 0;
    if (period === 'PM' && h !== 12) h += 12;
    return `${pad2(h)}:${pad2(m)}`;
  }
  const match24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = Number(match24[1]);
    const m = Number(match24[2]);
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
      return '';
    }
    return `${pad2(h)}:${pad2(m)}`;
  }
  return '';
}

function to12HourLabel(time24: string): string {
  const match = time24.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return time24;
  const h24 = Number(match[1]);
  const m = match[2];
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${pad2(h12)}:${m} ${period}`;
}

function computeDurationLabel(start24: string, end24: string): string {
  const sm = start24.match(/^(\d{2}):(\d{2})$/);
  const em = end24.match(/^(\d{2}):(\d{2})$/);
  if (!sm || !em) return '';
  const startMin = Number(sm[1]) * 60 + Number(sm[2]);
  const endMin = Number(em[1]) * 60 + Number(em[2]);
  const diff = endMin >= startMin ? endMin - startMin : endMin + 24 * 60 - startMin;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function parseRainDurationRange(raw: string | undefined | null): {
  start: string;
  end: string;
  durationLabel: string;
  isCustomLegacy: boolean;
} {
  const text = String(raw ?? '').trim();
  if (!text) return { start: '', end: '', durationLabel: '', isCustomLegacy: false };

  // Strip trailing parenthetical duration like "(1h 45m)"
  const withoutParen = text.replace(/\([^)]*\)\s*$/, '').trim();

  // Partial start only: "02:15 PM –"
  const startOnlyMatch = withoutParen.match(/^(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\s*[–\-—]$/i);
  if (startOnlyMatch) {
    const start = to24HourValue(startOnlyMatch[1]);
    if (start) return { start, end: '', durationLabel: '', isCustomLegacy: false };
  }

  // Partial end only: "– 04:00 PM"
  const endOnlyMatch = withoutParen.match(/^[–\-—]\s*(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)$/i);
  if (endOnlyMatch) {
    const end = to24HourValue(endOnlyMatch[1]);
    if (end) return { start: '', end, durationLabel: '', isCustomLegacy: false };
  }

  // Full range: "02:15 PM – 04:00 PM" or "14:15 - 16:00" or "06:00 AM to 07:30 AM"
  const rangeMatch = withoutParen.match(
    /^(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\s*(?:[–\-—]|to)\s*(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)$/i
  );
  if (rangeMatch) {
    const start = to24HourValue(rangeMatch[1]);
    const end = to24HourValue(rangeMatch[2]);
    if (start && end) {
      return {
        start,
        end,
        durationLabel: computeDurationLabel(start, end),
        isCustomLegacy: false,
      };
    }
  }

  return { start: '', end: '', durationLabel: text, isCustomLegacy: true };
}

function formatRainDurationRange(start24: string, end24: string): string {
  const s = start24.trim();
  const e = end24.trim();
  if (s && e) {
    return `${to12HourLabel(s)} – ${to12HourLabel(e)} (${computeDurationLabel(s, e)})`;
  }
  if (s) return `${to12HourLabel(s)} –`;
  if (e) return `– ${to12HourLabel(e)}`;
  return '';
}

function getCalendarYearForMonth(yearStr: string, monthNum: number): number {
  const clean = String(yearStr || '').trim();
  const fyMatch = clean.match(/^(\d{4})\s*-\s*(\d{2})$/);
  if (fyMatch) {
    const start = Number(fyMatch[1]);
    return monthNum >= 4 ? start : start + 1;
  }
  const n = Number(clean.slice(0, 4));
  return Number.isFinite(n) && n > 1900 ? n : new Date().getFullYear();
}

function getDaysInMonth(year: number, monthNumber: number): number {
  if (!Number.isFinite(year) || !Number.isFinite(monthNumber) || monthNumber < 1 || monthNumber > 12) {
    return 31;
  }
  return new Date(year, monthNumber, 0).getDate();
}

function parseRainfallValue(raw: string | undefined | null): {
  isEmpty: boolean;
  isTrace: boolean;
  numeric: number;
  isRainyDay: boolean;
  isDryOrTrace: boolean;
} {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) {
    return { isEmpty: true, isTrace: false, numeric: 0, isRainyDay: false, isDryOrTrace: false };
  }
  const lower = cleaned.toLowerCase();
  if (lower === 'tr' || lower === 'trace') {
    return { isEmpty: false, isTrace: true, numeric: 0, isRainyDay: false, isDryOrTrace: true };
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { isEmpty: true, isTrace: false, numeric: 0, isRainyDay: false, isDryOrTrace: false };
  }
  return {
    isEmpty: false,
    isTrace: false,
    numeric: parsed,
    isRainyDay: parsed >= 2.5,
    isDryOrTrace: parsed < 0.1,
  };
}

function isDayEntryFilled(entry?: RainfallDayEntry | null): boolean {
  if (!entry) return false;
  return (
    String(entry.rainfallMm ?? '').trim() !== '' ||
    String(entry.duration ?? '').trim() !== '' ||
    String(entry.remarks ?? '').trim() !== ''
  );
}

function formatSavedDaySummary(entry?: RainfallDayEntry | null): string {
  if (!entry) return '—';
  const parts: string[] = [];
  const mm = String(entry.rainfallMm ?? '').trim();
  const dur = String(entry.duration ?? '').trim();
  const rem = String(entry.remarks ?? '').trim();
  if (mm !== '') parts.push(`Rainfall: ${mm} mm`);
  if (dur !== '') parts.push(dur);
  if (rem !== '') parts.push(rem);
  return parts.length > 0 ? parts.join(' · ') : 'Saved entry';
}

function createEmptyMonthEntries(daysCount: number): Record<string, RainfallDayEntry> {
  const map: Record<string, RainfallDayEntry> = {};
  for (let d = 1; d <= daysCount; d++) {
    const key = pad2(d);
    map[key] = {
      day: d,
      observationTime: '08:30 AM',
      rainfallMm: '',
      duration: '',
      remarks: '',
    };
  }
  return map;
}

function normalizeEntriesForMonth(
  existing: Record<string, RainfallDayEntry> | undefined,
  daysCount: number
): Record<string, RainfallDayEntry> {
  const base = createEmptyMonthEntries(daysCount);
  if (!existing || typeof existing !== 'object') return base;
  for (let d = 1; d <= daysCount; d++) {
    const key = pad2(d);
    const found = existing[key] || existing[String(d)];
    if (found) {
      base[key] = {
        day: d,
        observationTime: found.observationTime || '08:30 AM',
        rainfallMm: found.rainfallMm ?? '',
        duration: found.duration ?? '',
        remarks: found.remarks ?? '',
      };
    }
  }
  return base;
}

interface ComputedMonthStats {
  totalRainfallMm: number;
  totalRainyDays: number;
  totalDryDays: number;
  recordedDaysCount: number;
  highest24HrRainfallMm: number;
  highest24HrDate: string;
  departureFromNormalPct: number | null;
  cumulativeByDay: Record<string, number>;
}

function computeMonthStats(
  entries: Record<string, RainfallDayEntry>,
  daysCount: number,
  year: string,
  monthName: string,
  normalRainfallInput: string | number | null | undefined
): ComputedMonthStats {
  let runningTotal = 0;
  let totalRainyDays = 0;
  let totalDryDays = 0;
  let recordedDaysCount = 0;
  let highest24HrRainfallMm = 0;
  let highest24HrDate = '';
  const cumulativeByDay: Record<string, number> = {};
  const shortMonth = monthName.slice(0, 3);

  for (let d = 1; d <= daysCount; d++) {
    const key = pad2(d);
    const entry = entries[key];
    const parsed = parseRainfallValue(entry?.rainfallMm);
    if (!parsed.isEmpty) {
      recordedDaysCount += 1;
      if (parsed.isRainyDay) totalRainyDays += 1;
      if (parsed.isDryOrTrace) totalDryDays += 1;
      runningTotal = Number((runningTotal + parsed.numeric).toFixed(2));
      if (parsed.numeric > highest24HrRainfallMm) {
        highest24HrRainfallMm = Number(parsed.numeric.toFixed(2));
        highest24HrDate = `${key} ${shortMonth} ${year}`;
      }
    }
    cumulativeByDay[key] = runningTotal;
  }

  const normalStr = String(normalRainfallInput ?? '').trim();
  const normalVal = normalStr !== '' ? Number(normalStr) : NaN;
  const departureFromNormalPct =
    Number.isFinite(normalVal) && normalVal > 0
      ? Number((((runningTotal - normalVal) / normalVal) * 100).toFixed(1))
      : null;

  return {
    totalRainfallMm: runningTotal,
    totalRainyDays,
    totalDryDays,
    recordedDaysCount,
    highest24HrRainfallMm,
    highest24HrDate,
    departureFromNormalPct,
    cumulativeByDay,
  };
}

function formatMonthDateShort(year: string, monthNumber: number, day: number): string {
  const mName = MONTH_OPTIONS[monthNumber - 1] || '';
  return `${pad2(day)} ${mName.slice(0, 3)} ${year}`;
}

export default function RainfallLogForm({
  rainfallLogs,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord,
  onClearExternalEdit,
}: RainfallLogFormProps) {
  const {
    allVillages,
    projectLocations,
    activeOrganizationId,
    activeOrganization,
    activeProjectId,
    activeProject,
  } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const villageList = useMemo(() => {
    const set = new Set<string>(allVillages);
    rainfallLogs.forEach((r) => {
      if (r.village?.trim()) set.add(r.village.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allVillages, rainfallLogs]);

  const today = useMemo(() => new Date(), []);
  const defaultYear =
    deriveYearMonthFromDate(today.toISOString().slice(0, 10)).fyYear ||
    YEAR_OPTIONS[0];
  const defaultMonthNum = today.getMonth() + 1;
  const defaultDay = today.getDate();

  // Primary selectors (Village + Year + Month + Entry Mode)
  const [village, setVillage] = useState<VillageType>('');
  const [year, setYear] = useState<string>(defaultYear);
  const [monthNumber, setMonthNumber] = useState<number>(defaultMonthNum);
  const [selectedDay, setSelectedDay] = useState<number>(defaultDay);
  const [entryMode, setEntryMode] = useState<EntryMode>('daily');

  // Station & Observer metadata (Section 1)
  const [projectGeo, setProjectGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [villageCode, setVillageCode] = useState<string>('');
  const [gramPanchayat, setGramPanchayat] = useState<string>('');
  const [cluster, setCluster] = useState<string>('');
  const [stationId, setStationId] = useState<string>('');
  const [gaugeType, setGaugeType] = useState<'Manual / Ordinary' | 'Automatic (AWS)'>(
    'Manual / Ordinary'
  );
  const [gpsCoordinates, setGpsCoordinates] = useState<string>('');
  const [observerName, setObserverName] = useState<string>('');
  const [observerMobile, setObserverMobile] = useState<string>('');

  // Section 2 daily entries
  const [entries, setEntries] = useState<Record<string, RainfallDayEntry>>(() =>
    createEmptyMonthEntries(getDaysInMonth(today.getFullYear(), defaultMonthNum))
  );

  // Section 3 monthly summary & verification
  const [normalRainfallMm, setNormalRainfallMm] = useState<string>('');
  const [observerSignatureDate, setObserverSignatureDate] = useState<string>('');
  const [verifiedByDate, setVerifiedByDate] = useState<string>('');

  // UI states
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [showStationSetupPage, setShowStationSetupPage] = useState<boolean>(false);
  const [showRulesHint, setShowRulesHint] = useState<boolean>(false);
  const [showAnnualCalculator, setShowAnnualCalculator] = useState<boolean>(false);
  const [annualNormalOverride, setAnnualNormalOverride] = useState<string>('');
  const [yearlyShowOnlyWithData, setYearlyShowOnlyWithData] = useState<boolean>(false);
  const [collapsedYearMonths, setCollapsedYearMonths] = useState<Record<number, boolean>>({});
  const { showToast } = useToast();

  // One-time Station & Observer Setup (persisted in Cloud SQL PostgreSQL backend)
  const [stationSetupRecords, setStationSetupRecords] = useState<RainfallStationSetupRecord[]>([]);
  const [loadingStations, setLoadingStations] = useState<boolean>(false);
  const [savingSetup, setSavingSetup] = useState<boolean>(false);
  const [editingSetupId, setEditingSetupId] = useState<string | null>(null);
  const [setupSearch, setSetupSearch] = useState<string>('');
  const [pendingDeleteSetup, setPendingDeleteSetup] = useState<RainfallStationSetupRecord | null>(
    null
  );
  const [pendingEditSetup, setPendingEditSetup] = useState<RainfallStationSetupRecord | null>(null);
  const [pendingDeleteRegister, setPendingDeleteRegister] = useState<Form11RainfallRecord | null>(
    null
  );
  const [pendingSheetAction, setPendingSheetAction] = useState<{
    tone: 'danger' | 'warning';
    title: string;
    itemLabel: string;
    itemSublabel?: string;
    warningMessage: string;
    confirmButtonLabel: string;
    execute: () => void | Promise<void>;
  } | null>(null);
  const [unlockedSavedDays, setUnlockedSavedDays] = useState<Record<string, boolean>>({});
  const [pendingAutoUnlockDay, setPendingAutoUnlockDay] = useState<string | null>(null);
  const [standardObservationTime, setStandardObservationTime] = useState<string>('08:30 AM IST');

  const [setupGeo, setSetupGeo] = useState<ProjectGeoSelection>(EMPTY_PROJECT_GEO);
  const [setupVillageCode, setSetupVillageCode] = useState<string>('');
  const [setupStationId, setSetupStationId] = useState<string>('');
  const [setupGaugeType, setSetupGaugeType] = useState<'Manual / Ordinary' | 'Automatic (AWS)'>(
    'Manual / Ordinary'
  );
  const [setupGps, setSetupGps] = useState<string>('');
  const [setupObserverName, setSetupObserverName] = useState<string>('');
  const [setupObserverMobile, setSetupObserverMobile] = useState<string>('');
  const [setupObsTime, setSetupObsTime] = useState<string>('08:30 AM IST');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [capturingSetupGps, setCapturingSetupGps] = useState<boolean>(false);

  const loadStationSetupsFromBackend = useCallback(async () => {
    setLoadingStations(true);
    try {
      const records = await fetchRainfallStationSetups();
      setStationSetupRecords(records);
    } catch (err: any) {
      setSetupError(err?.message || 'Unable to load saved rain gauge station setups.');
    } finally {
      setLoadingStations(false);
    }
  }, []);

  useEffect(() => {
    void loadStationSetupsFromBackend();
    const unsub = subscribePortalTopic('records', () => {
      void loadStationSetupsFromBackend();
    });
    return () => {
      unsub();
    };
  }, [loadStationSetupsFromBackend]);

  // Scope backend station setups to active Organization / Project filter
  const scopedStationRecords = useMemo(() => {
    return stationSetupRecords.filter((rec) => {
      if (
        activeOrganizationId &&
        activeOrganizationId !== 'ALL' &&
        (rec.organizationId || '').trim() !== activeOrganizationId
      ) {
        return false;
      }
      if (
        activeProjectId &&
        activeProjectId !== 'ALL' &&
        (rec.projectId || '').trim() !== activeProjectId
      ) {
        return false;
      }
      return true;
    });
  }, [stationSetupRecords, activeOrganizationId, activeProjectId]);

  const stationSetups = useMemo<Record<string, RainfallStationSetupRecord>>(() => {
    const map: Record<string, RainfallStationSetupRecord> = {};
    scopedStationRecords.forEach((rec) => {
      const key = (rec.village || '').trim().toLowerCase();
      if (!key) return;
      if (!map[key]) {
        map[key] = rec;
      }
    });
    return map;
  }, [scopedStationRecords]);

  const activeStationSetup = useMemo(() => {
    const key = village.trim().toLowerCase();
    if (!key) return null;
    if (projectGeo.projectId) {
      const exactProjMatch = scopedStationRecords.find(
        (r) =>
          (r.village || '').trim().toLowerCase() === key &&
          (r.projectId || '').trim() === projectGeo.projectId.trim()
      );
      if (exactProjMatch) return exactProjMatch;
    }
    return stationSetups[key] || null;
  }, [village, projectGeo.projectId, scopedStationRecords, stationSetups]);

  const savedStationsList = useMemo<RainfallStationSetupRecord[]>(() => {
    const q = setupSearch.trim().toLowerCase();
    return [...scopedStationRecords]
      .filter((s) => {
        if (!q) return true;
        return [
          s.village,
          s.villageCode,
          s.stationId,
          s.observerName,
          s.observerMobile,
          s.gaugeType,
          s.gramPanchayat,
          s.cluster,
          s.projectName,
          s.organizationName,
        ]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(q));
      })
      .sort((a, b) => (a.village || '').localeCompare(b.village || ''));
  }, [scopedStationRecords, setupSearch]);

  const seedSetupFormFromRecord = (seed: RainfallStationSetupRecord) => {
    setEditingSetupId(seed.id);
    setSetupGeo(
      resolveGeoSelection({
        organizationId: seed.organizationId || '',
        organizationName: seed.organizationName || '',
        projectId: seed.projectId || '',
        projectName: seed.projectName || '',
        stateName: seed.stateName || '',
        districtName: seed.districtName || '',
        tehsilName: seed.tehsilName || '',
        blockName: seed.blockName || '',
        clusterName: seed.clusterName || seed.cluster || '',
        gramPanchayat: seed.gramPanchayat || '',
        villageName: seed.villageName || seed.village || '',
      })
    );
    setSetupVillageCode(seed.villageCode || '');
    setSetupStationId(seed.stationId || '');
    setSetupGaugeType(seed.gaugeType || 'Manual / Ordinary');
    setSetupGps(seed.gpsCoordinates || '');
    setSetupObserverName(seed.observerName || '');
    setSetupObserverMobile(seed.observerMobile || '');
    setSetupObsTime(seed.standardObservationTime || '08:30 AM IST');
    setSetupError(null);
  };

  const resetSetupFormToNew = () => {
    setEditingSetupId(null);
    setSetupGeo(
      resolveGeoSelection({
        organizationId:
          activeOrganizationId && activeOrganizationId !== 'ALL' ? activeOrganization?.id || '' : '',
        organizationName:
          activeOrganizationId && activeOrganizationId !== 'ALL' ? activeOrganization?.name || '' : '',
        projectId: activeProjectId && activeProjectId !== 'ALL' ? activeProject?.id || '' : '',
        projectName: activeProjectId && activeProjectId !== 'ALL' ? activeProject?.name || '' : '',
        stateName: '',
        districtName: '',
        tehsilName: '',
        blockName: '',
        clusterName: '',
        gramPanchayat: '',
        villageName: '',
      })
    );
    setSetupVillageCode('');
    setSetupStationId('');
    setSetupGaugeType('Manual / Ordinary');
    setSetupGps('');
    setSetupObserverName('');
    setSetupObserverMobile('');
    setSetupObsTime('08:30 AM IST');
    setSetupError(null);
  };

  const openStationSetupPage = (seed?: RainfallStationSetupRecord) => {
    setSetupError(null);
    if (seed) {
      seedSetupFormFromRecord(seed);
    } else if (activeStationSetup) {
      seedSetupFormFromRecord(activeStationSetup);
    } else {
      setEditingSetupId(null);
      setSetupGeo(
        resolveGeoSelection({
          ...projectGeo,
          organizationId:
            projectGeo.organizationId ||
            (activeOrganizationId && activeOrganizationId !== 'ALL'
              ? activeOrganization?.id || ''
              : ''),
          organizationName:
            projectGeo.organizationName ||
            (activeOrganizationId && activeOrganizationId !== 'ALL'
              ? activeOrganization?.name || ''
              : ''),
          projectId:
            projectGeo.projectId ||
            (activeProjectId && activeProjectId !== 'ALL' ? activeProject?.id || '' : ''),
          projectName:
            projectGeo.projectName ||
            (activeProjectId && activeProjectId !== 'ALL' ? activeProject?.name || '' : ''),
          villageName: projectGeo.villageName || village || '',
          gramPanchayat: projectGeo.gramPanchayat || gramPanchayat || '',
          clusterName: projectGeo.clusterName || cluster || '',
        })
      );
      setSetupVillageCode(villageCode || '');
      setSetupStationId(stationId || '');
      setSetupGaugeType(gaugeType || 'Manual / Ordinary');
      setSetupGps(gpsCoordinates || '');
      setSetupObserverName(observerName || '');
      setSetupObserverMobile(observerMobile || '');
      setSetupObsTime(standardObservationTime || '08:30 AM IST');
    }
    setShowAnnualCalculator(false);
    setShowRulesHint(false);
    setShowStationSetupPage(true);
    onShowEntryForm?.();
  };

  const handleCaptureSetupGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSetupError('Geolocation is not supported in this browser.');
      return;
    }
    setCapturingSetupGps(true);
    setSetupError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setSetupGps(`${lat}, ${lng}`);
        setCapturingSetupGps(false);
      },
      () => {
        setSetupError(
          'Unable to fetch GPS location. Please allow location permission or enter manually.'
        );
        setCapturingSetupGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const applySavedStationRecordToForm = (saved: RainfallStationSetupRecord) => {
    const resolved = resolveGeoSelection({
      organizationId: saved.organizationId || '',
      organizationName: saved.organizationName || '',
      projectId: saved.projectId || '',
      projectName: saved.projectName || '',
      stateName: saved.stateName || '',
      districtName: saved.districtName || '',
      tehsilName: saved.tehsilName || '',
      blockName: saved.blockName || '',
      clusterName: saved.clusterName || saved.cluster || '',
      gramPanchayat: saved.gramPanchayat || '',
      villageName: saved.villageName || saved.village || '',
    });
    setProjectGeo(resolved);
    setVillage(saved.village);
    if (resolved.gramPanchayat || saved.gramPanchayat) {
      setGramPanchayat(resolved.gramPanchayat || saved.gramPanchayat || '');
    }
    if (resolved.clusterName || saved.cluster) {
      setCluster(resolved.clusterName || saved.cluster || '');
    }
    setVillageCode(saved.villageCode || '');
    setStationId(saved.stationId || '');
    setGaugeType(saved.gaugeType || 'Manual / Ordinary');
    setGpsCoordinates(saved.gpsCoordinates || '');
    setObserverName(saved.observerName || '');
    setObserverMobile(saved.observerMobile || '');
    setStandardObservationTime(saved.standardObservationTime || '08:30 AM IST');
  };

  const handleSaveStationSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveOrgId = (
      setupGeo.organizationId ||
      (activeOrganizationId && activeOrganizationId !== 'ALL' ? activeOrganization?.id || '' : '')
    ).trim();
    const effectiveOrgName = (
      setupGeo.organizationName ||
      (activeOrganizationId && activeOrganizationId !== 'ALL' ? activeOrganization?.name || '' : '')
    ).trim();
    const effectiveProjId = (
      setupGeo.projectId ||
      (activeProjectId && activeProjectId !== 'ALL' ? activeProject?.id || '' : '')
    ).trim();
    const effectiveProjName = (
      setupGeo.projectName ||
      (activeProjectId && activeProjectId !== 'ALL' ? activeProject?.name || '' : '')
    ).trim();

    const missing: string[] = [];
    if (!effectiveOrgId) missing.push('Organization');
    if (!effectiveProjId) missing.push('Project Name');
    if (!setupGeo.stateName.trim()) missing.push('State');
    if (!setupGeo.districtName.trim()) missing.push('District');
    if (!setupGeo.tehsilName.trim()) missing.push('Tehsil');
    if (!setupGeo.blockName.trim()) missing.push('Block');
    if (!setupGeo.clusterName.trim()) missing.push('Cluster');
    if (!setupGeo.gramPanchayat.trim()) missing.push('Gram Panchayat');
    if (!setupGeo.villageName.trim()) missing.push('Village');
    if (missing.length > 0) {
      setSetupError(`Please select all required Project & Geography fields: ${missing.join(', ')}.`);
      return;
    }
    if (!setupStationId.trim()) {
      setSetupError('Please enter Rain Gauge Station ID.');
      return;
    }
    if (!setupGaugeType.trim()) {
      setSetupError('Please select Gauge Type.');
      return;
    }
    if (!setupObserverName.trim()) {
      setSetupError('Please enter Observer / Facilitator Name.');
      return;
    }

    const payload: SaveRainfallStationSetupPayload = {
      organizationId: effectiveOrgId,
      organizationName: effectiveOrgName,
      projectId: effectiveProjId,
      projectName: effectiveProjName,
      stateName: setupGeo.stateName.trim(),
      districtName: setupGeo.districtName.trim(),
      tehsilName: setupGeo.tehsilName.trim(),
      blockName: setupGeo.blockName.trim(),
      clusterName: setupGeo.clusterName.trim(),
      gramPanchayat: setupGeo.gramPanchayat.trim(),
      village: setupGeo.villageName.trim(),
      villageCode: setupVillageCode.trim(),
      stationId: setupStationId.trim(),
      gaugeType: setupGaugeType,
      gpsCoordinates: setupGps.trim(),
      observerName: setupObserverName.trim(),
      observerMobile: setupObserverMobile.trim(),
      standardObservationTime: setupObsTime.trim() || '08:30 AM IST',
    };

    setSavingSetup(true);
    setSetupError(null);
    try {
      let savedRecord: RainfallStationSetupRecord;
      let wasUpdated = false;
      if (editingSetupId) {
        savedRecord = await updateRainfallStationSetup(editingSetupId, payload);
        wasUpdated = true;
      } else {
        const res = await saveRainfallStationSetup(payload);
        savedRecord = res.record;
        wasUpdated = res.updated;
      }

      setStationSetupRecords((prev) => {
        const filtered = prev.filter((r) => r.id !== savedRecord.id);
        return [savedRecord, ...filtered];
      });
      setEditingSetupId(savedRecord.id);

      // Apply immediately to active form if it matches (or no village selected yet)
      const targetKey = savedRecord.village.trim().toLowerCase();
      if (!village.trim() || village.trim().toLowerCase() === targetKey) {
        applySavedStationRecordToForm(savedRecord);
      }

      showToast(
        'success',
        wasUpdated
          ? `Station & observer setup updated for ${savedRecord.village}.`
          : `One-time station & observer setup saved for ${savedRecord.village}.`
      );
    } catch (err: any) {
      const msg = err?.message || 'Unable to save station & observer setup.';
      setSetupError(msg);
      showToast('error', msg);
    } finally {
      setSavingSetup(false);
    }
  };

  const handleApplySavedStation = (saved: RainfallStationSetupRecord) => {
    applySavedStationRecordToForm(saved);
    setShowStationSetupPage(false);
    showToast('success', `Applied station setup for ${saved.village}.`);
  };

  const handleConfirmDeleteStationSetup = async () => {
    if (!pendingDeleteSetup) return;
    const target = pendingDeleteSetup;
    const deleted = await deleteRainfallStationSetup(target.id);
    if (!deleted) {
      throw new Error('Station setup record could not be found or deleted.');
    }
    setStationSetupRecords((prev) => prev.filter((r) => r.id !== target.id));
    if (editingSetupId === target.id) {
      resetSetupFormToNew();
    }
    setPendingDeleteSetup(null);
    showToast('success', `Removed saved station setup for ${target.village}.`);
  };

  // Summary table controls
  const [tableSearch, setTableSearch] = useState<string>('');
  const [tableYearFilter, setTableYearFilter] = useState<string>('ALL');
  const [tableVillageFilter, setTableVillageFilter] = useState<string>('ALL');
  const [viewingRecord, setViewingRecord] = useState<Form11RainfallRecord | null>(null);

  const monthName = MONTH_OPTIONS[monthNumber - 1] || 'January';
  const activeCalendarYear = useMemo(
    () => getCalendarYearForMonth(year, monthNumber),
    [year, monthNumber]
  );
  const daysInMonth = useMemo(
    () => getDaysInMonth(activeCalendarYear, monthNumber),
    [activeCalendarYear, monthNumber]
  );
  const selectedDayKey = pad2(Math.min(selectedDay, daysInMonth));
  const selectedDateInputValue = `${activeCalendarYear}-${pad2(monthNumber)}-${selectedDayKey}`;

  // Look up existing Firestore record for (village, year, monthNumber)
  const matchedMonthlyRecord = useMemo(() => {
    const vNorm = village.trim().toLowerCase();
    if (!vNorm) return null;
    const targetFy = formatYearFY(year);
    return (
      rainfallLogs.find(
        (r) =>
          r.village.trim().toLowerCase() === vNorm &&
          formatYearFY(r.year) === targetFy &&
          (r.monthNumber === monthNumber ||
            r.month.trim().toLowerCase() === monthName.toLowerCase())
      ) || null
    );
  }, [rainfallLogs, village, year, monthNumber, monthName]);

  // Helper: load a record (or blank sheet for the selected Village+Year+Month) into the editor
  const hydrateSheetForSelection = (
    targetVillage: string,
    targetYear: string,
    targetMonthNum: number,
    explicitRecord?: Form11RainfallRecord | null
  ) => {
    const targetMonthName = MONTH_OPTIONS[targetMonthNum - 1] || 'January';
    const dCount = getDaysInMonth(
      getCalendarYearForMonth(targetYear, targetMonthNum),
      targetMonthNum
    );
    const vNorm = targetVillage.trim().toLowerCase();
    const targetFy = formatYearFY(targetYear);

    const record =
      explicitRecord !== undefined
        ? explicitRecord
        : rainfallLogs.find(
            (r) =>
              r.village.trim().toLowerCase() === vNorm &&
              formatYearFY(r.year) === targetFy &&
              (r.monthNumber === targetMonthNum ||
                r.month.trim().toLowerCase() === targetMonthName.toLowerCase())
          ) || null;

    if (record) {
      setEditingRecordId(record.id);
      setVillageCode(record.villageCode || '');
      setGramPanchayat(record.gramPanchayat || '');
      setCluster(record.cluster || record.clusterName || '');
      setStationId(record.stationId || '');
      setGaugeType(record.gaugeType || 'Manual / Ordinary');
      setGpsCoordinates(record.gpsCoordinates || '');
      setObserverName(record.observerName || '');
      setObserverMobile(record.observerMobile || '');
      setNormalRainfallMm(
        record.normalRainfallMm !== undefined && record.normalRainfallMm !== null
          ? String(record.normalRainfallMm)
          : ''
      );
      setObserverSignatureDate(record.observerSignatureDate || '');
      setVerifiedByDate(record.verifiedByDate || '');
      setStandardObservationTime(record.standardObservationTime || '08:30 AM IST');
      setEntries(normalizeEntriesForMonth(record.rainfallData?.entries, dCount));
      const resolvedGeo = resolveGeoSelection({
        organizationId: record.organizationId || '',
        organizationName: record.organizationName || '',
        projectId: record.projectId || '',
        projectName: record.projectName || '',
        stateName: record.stateName || '',
        districtName: record.districtName || '',
        tehsilName: record.tehsilName || '',
        blockName: record.blockName || '',
        clusterName: record.clusterName || record.cluster || '',
        gramPanchayat: record.gramPanchayat || '',
        villageName: record.villageName || record.village || '',
      });
      setProjectGeo(resolvedGeo);
      if (resolvedGeo.gramPanchayat && !record.gramPanchayat) {
        setGramPanchayat(resolvedGeo.gramPanchayat);
      }
      if (resolvedGeo.clusterName && !record.cluster && !record.clusterName) {
        setCluster(resolvedGeo.clusterName);
      }
    } else if (!vNorm) {
      setEditingRecordId(null);
      setVillageCode('');
      setStationId('');
      setGaugeType('Manual / Ordinary');
      setGpsCoordinates('');
      setObserverName('');
      setObserverMobile('');
      setStandardObservationTime('08:30 AM IST');
      setNormalRainfallMm('');
      setObserverSignatureDate('');
      setVerifiedByDate('');
      setEntries(createEmptyMonthEntries(dCount));
    } else {
      // Fresh sheet for this village + month; prioritize backend one-time station setup, then another month record or projectLocations
      setEditingRecordId(null);
      const savedSetup =
        (projectGeo.projectId
          ? scopedStationRecords.find(
              (r) =>
                (r.village || '').trim().toLowerCase() === vNorm &&
                (r.projectId || '').trim() === projectGeo.projectId.trim()
            )
          : undefined) || stationSetups[vNorm];
      const anyVillageRecord = rainfallLogs.find(
        (r) => r.village.trim().toLowerCase() === vNorm
      );
      const mappedLoc = projectLocations.find(
        (l) => l.village.trim().toLowerCase() === vNorm
      );

      setVillageCode(savedSetup?.villageCode || anyVillageRecord?.villageCode || '');
      setStationId(savedSetup?.stationId || anyVillageRecord?.stationId || '');
      setGaugeType(savedSetup?.gaugeType || anyVillageRecord?.gaugeType || 'Manual / Ordinary');
      setGpsCoordinates(savedSetup?.gpsCoordinates || anyVillageRecord?.gpsCoordinates || '');
      setObserverName(savedSetup?.observerName || anyVillageRecord?.observerName || '');
      setObserverMobile(savedSetup?.observerMobile || anyVillageRecord?.observerMobile || '');
      setStandardObservationTime(
        savedSetup?.standardObservationTime ||
          anyVillageRecord?.standardObservationTime ||
          '08:30 AM IST'
      );
      setNormalRainfallMm('');
      setObserverSignatureDate('');
      setVerifiedByDate('');
      setEntries(createEmptyMonthEntries(dCount));
      setProjectGeo((prev) => {
        const nextGeo =
          prev.villageName.trim().toLowerCase() === vNorm
            ? prev
            : resolveGeoSelection({
                organizationId:
                  prev.organizationId ||
                  savedSetup?.organizationId ||
                  anyVillageRecord?.organizationId ||
                  '',
                organizationName:
                  prev.organizationName ||
                  savedSetup?.organizationName ||
                  anyVillageRecord?.organizationName ||
                  '',
                projectId:
                  prev.projectId ||
                  savedSetup?.projectId ||
                  mappedLoc?.projectId ||
                  anyVillageRecord?.projectId ||
                  '',
                projectName:
                  prev.projectName ||
                  savedSetup?.projectName ||
                  anyVillageRecord?.projectName ||
                  '',
                stateName:
                  prev.stateName ||
                  savedSetup?.stateName ||
                  anyVillageRecord?.stateName ||
                  '',
                districtName:
                  prev.districtName ||
                  savedSetup?.districtName ||
                  mappedLoc?.districtName ||
                  anyVillageRecord?.districtName ||
                  '',
                tehsilName:
                  savedSetup?.tehsilName ||
                  mappedLoc?.tehsil ||
                  anyVillageRecord?.tehsilName ||
                  prev.tehsilName,
                blockName:
                  savedSetup?.blockName ||
                  mappedLoc?.block ||
                  anyVillageRecord?.blockName ||
                  prev.blockName,
                clusterName:
                  savedSetup?.clusterName ||
                  savedSetup?.cluster ||
                  mappedLoc?.cluster ||
                  anyVillageRecord?.cluster ||
                  prev.clusterName,
                gramPanchayat:
                  savedSetup?.gramPanchayat ||
                  anyVillageRecord?.gramPanchayat ||
                  mappedLoc?.gramPanchayat ||
                  '',
                villageName: targetVillage,
              });
        setGramPanchayat(
          savedSetup?.gramPanchayat ||
            anyVillageRecord?.gramPanchayat ||
            mappedLoc?.gramPanchayat ||
            nextGeo.gramPanchayat ||
            ''
        );
        setCluster(
          savedSetup?.clusterName ||
            savedSetup?.cluster ||
            anyVillageRecord?.cluster ||
            mappedLoc?.cluster ||
            nextGeo.clusterName ||
            ''
        );
        return nextGeo;
      });
    }
  };

  // Automatically open the selected village's sheet whenever Village, Year, Month, or matched backend record changes
  useEffect(() => {
    hydrateSheetForSelection(village, year, monthNumber, matchedMonthlyRecord);
    // Clamp selectedDay to valid daysInMonth
    setSelectedDay((prev) =>
      Math.min(prev, getDaysInMonth(getCalendarYearForMonth(year, monthNumber), monthNumber))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [village, year, monthNumber, matchedMonthlyRecord?.id, matchedMonthlyRecord?.updatedAt]);

  // Re-lock saved rows whenever the active village, year, month, or record changes
  useEffect(() => {
    if (pendingAutoUnlockDay) {
      setUnlockedSavedDays({ [pendingAutoUnlockDay]: true });
      setPendingAutoUnlockDay(null);
      return;
    }
    setUnlockedSavedDays({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [village, year, monthNumber, matchedMonthlyRecord?.id]);

  // Auto-populate Section 1 when backend station setup loads for the currently selected village
  useEffect(() => {
    if (!matchedMonthlyRecord && activeStationSetup) {
      setVillageCode((prev) => prev || activeStationSetup.villageCode || '');
      setStationId((prev) => prev || activeStationSetup.stationId || '');
      setGaugeType(activeStationSetup.gaugeType || 'Manual / Ordinary');
      setGpsCoordinates((prev) => prev || activeStationSetup.gpsCoordinates || '');
      setObserverName((prev) => prev || activeStationSetup.observerName || '');
      setObserverMobile((prev) => prev || activeStationSetup.observerMobile || '');
      setStandardObservationTime(
        activeStationSetup.standardObservationTime || '08:30 AM IST'
      );
    }
  }, [matchedMonthlyRecord, activeStationSetup]);

  // Handle external edit trigger from All Forms Table Explorer
  useEffect(() => {
    if (!externalEditRecord) return;
    const normalizedEditYear = formatYearFY(externalEditRecord.year) || defaultYear;
    setVillage(externalEditRecord.village);
    setYear(normalizedEditYear);
    setMonthNumber(externalEditRecord.monthNumber || 1);
    setEntryMode('monthly');
    hydrateSheetForSelection(
      externalEditRecord.village,
      normalizedEditYear,
      externalEditRecord.monthNumber || 1,
      externalEditRecord
    );
    onShowEntryForm?.();
    onClearExternalEdit?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);


  // Live computed monthly statistics
  const monthStats = useMemo(
    () => computeMonthStats(entries, daysInMonth, year, monthName, normalRainfallMm),
    [entries, daysInMonth, year, monthName, normalRainfallMm]
  );

  // Selected single day's entry
  const currentDayEntry: RainfallDayEntry = entries[selectedDayKey] || {
    day: Math.min(selectedDay, daysInMonth),
    observationTime: '08:30 AM',
    rainfallMm: '',
    duration: '',
    remarks: '',
  };

  const currentDayParsed = useMemo(
    () => parseRainfallValue(currentDayEntry.rainfallMm),
    [currentDayEntry.rainfallMm]
  );

  const savedDayEntry = matchedMonthlyRecord?.rainfallData?.entries?.[selectedDayKey];
  const isSelectedDaySaved = isDayEntryFilled(savedDayEntry);
  const isSelectedDayUnlocked = Boolean(unlockedSavedDays[selectedDayKey]);
  const isSelectedDayLocked = isSelectedDaySaved && !isSelectedDayUnlocked;

  // All 12 months for the selected Village & Year (used by Full Year View & Annual Calculator)
  const yearlyMonthsData = useMemo(() => {
    const vNorm = village.trim().toLowerCase();
    const targetFy = formatYearFY(year);
    const recordsForVillageYear = rainfallLogs.filter(
      (r) =>
        r.village.trim().toLowerCase() === vNorm &&
        formatYearFY(r.year) === targetFy
    );

    return MONTH_OPTIONS.map((mName, idx) => {
      const mNum = idx + 1;
      const dCount = getDaysInMonth(getCalendarYearForMonth(year, mNum), mNum);
      const savedRec =
        recordsForVillageYear.find(
          (r) => r.monthNumber === mNum || r.month.trim().toLowerCase() === mName.toLowerCase()
        ) || null;

      // For the currently active month, reflect live form entries if user is editing
      const isCurrentMonth = mNum === monthNumber;
      const effectiveEntries = isCurrentMonth
        ? entries
        : normalizeEntriesForMonth(savedRec?.rainfallData?.entries, dCount);
      const effectiveNormal = isCurrentMonth ? normalRainfallMm : savedRec?.normalRainfallMm;
      const stats = computeMonthStats(effectiveEntries, dCount, year, mName, effectiveNormal);

      return {
        monthNumber: mNum,
        monthName: mName,
        daysCount: dCount,
        record: savedRec,
        entries: effectiveEntries,
        normalRainfallMm:
          effectiveNormal !== undefined && effectiveNormal !== null && String(effectiveNormal) !== ''
            ? Number(effectiveNormal)
            : null,
        stats,
        hasData: Boolean(savedRec) || stats.recordedDaysCount > 0,
      };
    });
  }, [rainfallLogs, village, year, monthNumber, entries, normalRainfallMm]);

  // Annual Total Rainfall calculations across all 12 months
  const annualSummary = useMemo(() => {
    let totalRainfallMm = 0;
    let totalRainyDays = 0;
    let totalDryDays = 0;
    let totalRecordedDays = 0;
    let monthsWithData = 0;
    let highest24HrMm = 0;
    let highest24HrDate = '—';
    let wettestMonthName = '—';
    let wettestMonthMm = 0;
    let monsoonMm = 0; // June (6) – September (9)
    let nonMonsoonMm = 0;
    let sumMonthlyNormal = 0;
    let monthsWithNormal = 0;

    yearlyMonthsData.forEach((m) => {
      totalRainfallMm = Number((totalRainfallMm + m.stats.totalRainfallMm).toFixed(2));
      totalRainyDays += m.stats.totalRainyDays;
      totalDryDays += m.stats.totalDryDays;
      totalRecordedDays += m.stats.recordedDaysCount;
      if (m.hasData) monthsWithData += 1;

      if (m.stats.highest24HrRainfallMm > highest24HrMm) {
        highest24HrMm = m.stats.highest24HrRainfallMm;
        highest24HrDate = m.stats.highest24HrDate || '—';
      }
      if (m.stats.totalRainfallMm > wettestMonthMm) {
        wettestMonthMm = m.stats.totalRainfallMm;
        wettestMonthName = m.monthName;
      }
      if (m.monthNumber >= 6 && m.monthNumber <= 9) {
        monsoonMm = Number((monsoonMm + m.stats.totalRainfallMm).toFixed(2));
      } else {
        nonMonsoonMm = Number((nonMonsoonMm + m.stats.totalRainfallMm).toFixed(2));
      }
      if (m.normalRainfallMm !== null && Number.isFinite(m.normalRainfallMm)) {
        sumMonthlyNormal = Number((sumMonthlyNormal + m.normalRainfallMm).toFixed(2));
        monthsWithNormal += 1;
      }
    });

    const overrideNum =
      annualNormalOverride.trim() !== '' && Number.isFinite(Number(annualNormalOverride))
        ? Number(annualNormalOverride)
        : null;
    const effectiveAnnualNormal =
      overrideNum !== null && overrideNum > 0
        ? overrideNum
        : monthsWithNormal > 0 && sumMonthlyNormal > 0
          ? sumMonthlyNormal
          : null;

    const departurePct =
      effectiveAnnualNormal !== null && effectiveAnnualNormal > 0
        ? Number((((totalRainfallMm - effectiveAnnualNormal) / effectiveAnnualNormal) * 100).toFixed(1))
        : null;

    const monsoonSharePct =
      totalRainfallMm > 0 ? Number(((monsoonMm / totalRainfallMm) * 100).toFixed(1)) : 0;

    return {
      totalRainfallMm,
      totalRainyDays,
      totalDryDays,
      totalRecordedDays,
      monthsWithData,
      highest24HrMm,
      highest24HrDate,
      wettestMonthName,
      wettestMonthMm,
      monsoonMm,
      nonMonsoonMm,
      monsoonSharePct,
      effectiveAnnualNormal,
      departurePct,
    };
  }, [yearlyMonthsData, annualNormalOverride]);

  const handleDatePickerChange = (isoDate: string) => {
    if (!isoDate || isoDate.length < 10) return;
    const [yStr, mStr, dStr] = isoDate.split('-');
    const yNum = Number(yStr);
    const mNum = Number(mStr);
    const dNum = Number(dStr);
    if (!Number.isFinite(yNum) || !Number.isFinite(mNum) || !Number.isFinite(dNum)) return;
    const derived = deriveYearMonthFromDate(isoDate);
    setYear(derived.fyYear || formatYearFY(yNum));
    setMonthNumber(Math.min(12, Math.max(1, mNum)));
    setSelectedDay(Math.min(getDaysInMonth(yNum, mNum), Math.max(1, dNum)));
  };

  const updateDayField = (
    dayKey: string,
    field: keyof Omit<RainfallDayEntry, 'day'>,
    value: string
  ) => {
    setEntries((prev) => {
      const existing = prev[dayKey] || {
        day: Number(dayKey),
        observationTime: '08:30 AM',
        rainfallMm: '',
        duration: '',
        remarks: '',
      };
      return {
        ...prev,
        [dayKey]: {
          ...existing,
          [field]: value,
        },
      };
    });
  };

  const buildPayloadFromEntries = (
    targetEntries: Record<string, RainfallDayEntry>,
    entryDateValue: string
  ): Form11RainfallRecord => {
    const stats = computeMonthStats(
      targetEntries,
      daysInMonth,
      year,
      monthName,
      normalRainfallMm
    );
    const parsedNormal =
      normalRainfallMm.trim() !== '' && Number.isFinite(Number(normalRainfallMm))
        ? Number(normalRainfallMm)
        : null;

    // Only persist days that have any data entered (keeps Firestore docs compact and clean)
    const compactEntries: Record<string, RainfallDayEntry> = {};
    for (let d = 1; d <= daysInMonth; d++) {
      const k = pad2(d);
      const item = targetEntries[k];
      if (
        item &&
        (item.rainfallMm.trim() !== '' ||
          item.duration.trim() !== '' ||
          item.remarks.trim() !== '')
      ) {
        compactEntries[k] = {
          day: d,
          observationTime: item.observationTime.trim() || '08:30 AM',
          rainfallMm: item.rainfallMm.trim(),
          duration: item.duration.trim(),
          remarks: item.remarks.trim(),
        };
      }
    }

    return {
      id: editingRecordId || matchedMonthlyRecord?.id || generateId(),
      village,
      villageCode: villageCode.trim(),
      gramPanchayat: gramPanchayat.trim(),
      cluster: cluster.trim() || projectGeo.clusterName.trim(),
      stationId: stationId.trim(),
      gaugeType,
      gpsCoordinates: gpsCoordinates.trim(),
      year,
      month: monthName,
      monthNumber,
      monthYear: `${monthName} ${year}`,
      observerName: observerName.trim(),
      observerMobile: observerMobile.trim(),
      standardObservationTime: standardObservationTime.trim() || '08:30 AM IST',
      totalMonthlyRainfallMm: stats.totalRainfallMm,
      normalRainfallMm: parsedNormal,
      totalRainyDays: stats.totalRainyDays,
      totalDryDays: stats.totalDryDays,
      highest24HrRainfallMm: stats.highest24HrRainfallMm,
      highest24HrDate: stats.highest24HrDate,
      departureFromNormalPct: stats.departureFromNormalPct,
      observerSignatureDate: observerSignatureDate.trim(),
      verifiedByDate: verifiedByDate.trim(),
      rainfallData: { entries: compactEntries },
      organizationId: projectGeo.organizationId || undefined,
      organizationName: projectGeo.organizationName || undefined,
      projectId: projectGeo.projectId || undefined,
      projectName: projectGeo.projectName || undefined,
      stateName: projectGeo.stateName || '',
      districtName: projectGeo.districtName || '',
      tehsilName: projectGeo.tehsilName || undefined,
      blockName: projectGeo.blockName || '',
      clusterName: cluster.trim() || projectGeo.clusterName.trim() || undefined,
      villageName: village,
      entryDate: entryDateValue,
      createdAt: matchedMonthlyRecord?.createdAt || new Date().toISOString(),
    };
  };

  const validateProjectGeoSelection = (): boolean => {
    const effectiveOrgId = (
      projectGeo.organizationId ||
      (activeOrganizationId !== 'ALL' ? activeOrganization?.id || '' : '')
    ).trim();
    const effectiveProjId = (
      projectGeo.projectId ||
      (activeProjectId !== 'ALL' ? activeProject?.id || '' : '')
    ).trim();

    const missing: string[] = [];
    if (!effectiveOrgId) missing.push('Organization');
    if (!effectiveProjId) missing.push('Project Name');
    if (!projectGeo.stateName.trim()) missing.push('State');
    if (!projectGeo.districtName.trim()) missing.push('District');
    if (!projectGeo.tehsilName.trim()) missing.push('Tehsil');
    if (!projectGeo.blockName.trim()) missing.push('Block');
    if (!(projectGeo.clusterName.trim() || cluster.trim())) missing.push('Cluster');
    if (!(projectGeo.gramPanchayat.trim() || gramPanchayat.trim()))
      missing.push('Gram Panchayat');
    if (!(projectGeo.villageName.trim() || village.trim())) missing.push('Village');

    if (missing.length > 0) {
      showToast(
        'error',
        `Please select all required Project & Geography fields: ${missing.join(', ')}.`
      );
      return false;
    }
    return true;
  };

  const validateStationAndObserver = (): boolean => {
    const missing: string[] = [];
    if (!stationId.trim() || !gaugeType?.trim()) missing.push('Station / Gauge');
    if (!observerName.trim()) missing.push('Observer');
    if (missing.length > 0) {
      showToast(
        'error',
        `Please complete required fields in Station & Observer Setup before saving: ${missing.join(', ')}.`
      );
      return false;
    }
    return true;
  };

  const lockDayKey = (dayKey: string) => {
    setUnlockedSavedDays((prev) => {
      if (!prev[dayKey]) return prev;
      const next = { ...prev };
      delete next[dayKey];
      return next;
    });
  };

  const requestUnlockSavedDay = (
    dayKey: string,
    targetMonthName: string,
    savedEntry: RainfallDayEntry | undefined,
    onUnlocked?: () => void
  ) => {
    setPendingSheetAction({
      tone: 'warning',
      title: 'Unlock Saved Daily Record',
      itemLabel: `${village} — ${dayKey} ${targetMonthName} ${year}`,
      itemSublabel: formatSavedDaySummary(savedEntry),
      warningMessage:
        'This daily rainfall record is already saved. Solve the arithmetic CAPTCHA to unlock it for editing and prevent accidental changes.',
      confirmButtonLabel: 'Unlock to Edit',
      execute: () => {
        if (onUnlocked) {
          onUnlocked();
        } else {
          setUnlockedSavedDays((prev) => ({ ...prev, [dayKey]: true }));
        }
      },
    });
  };

  const cancelUnlockSavedDay = (dayKey: string) => {
    const saved = matchedMonthlyRecord?.rainfallData?.entries?.[dayKey];
    if (saved) {
      setEntries((prev) => ({
        ...prev,
        [dayKey]: {
          day: Number(dayKey),
          observationTime: saved.observationTime || '08:30 AM',
          rainfallMm: saved.rainfallMm ?? '',
          duration: saved.duration ?? '',
          remarks: saved.remarks ?? '',
        },
      }));
    }
    lockDayKey(dayKey);
  };

  const saveSingleDayByKey = (dayKey: string, reLockAfterSave = true) => {
    if (!validateProjectGeoSelection()) return;
    if (!validateStationAndObserver()) return;
    const rowEntry = entries[dayKey] || {
      day: Number(dayKey),
      observationTime: '08:30 AM',
      rainfallMm: '',
      duration: '',
      remarks: '',
    };
    const baseEntries = matchedMonthlyRecord
      ? normalizeEntriesForMonth(matchedMonthlyRecord.rainfallData?.entries, daysInMonth)
      : createEmptyMonthEntries(daysInMonth);

    const mergedEntries: Record<string, RainfallDayEntry> = {
      ...baseEntries,
      [dayKey]: {
        day: Number(dayKey),
        observationTime: rowEntry.observationTime.trim() || '08:30 AM',
        rainfallMm: rowEntry.rainfallMm.trim(),
        duration: rowEntry.duration.trim(),
        remarks: rowEntry.remarks.trim(),
      },
    };
    const entryDateVal = `${activeCalendarYear}-${pad2(monthNumber)}-${dayKey}`;
    const payload = buildPayloadFromEntries(mergedEntries, entryDateVal);
    if (matchedMonthlyRecord || editingRecordId) {
      onUpdate({ ...payload, id: matchedMonthlyRecord?.id || editingRecordId || payload.id });
    } else {
      onAdd(payload);
    }
    if (reLockAfterSave) {
      lockDayKey(dayKey);
    }
  };

  // Save ONLY the selected date's entry (merges cleanly into existing monthly document if present)
  const handleSaveSingleDay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateProjectGeoSelection()) return;
    if (!validateStationAndObserver()) return;

    if (matchedMonthlyRecord && isSelectedDaySaved && isSelectedDayLocked) {
      requestUnlockSavedDay(selectedDayKey, monthName, savedDayEntry);
      return;
    }

    saveSingleDayByKey(selectedDayKey, true);
  };

  // Delete a specific saved day from any monthly register record (protected by arithmetic CAPTCHA)
  const requestDeleteSavedDayForMonth = (
    record: Form11RainfallRecord,
    targetMonthName: string,
    targetDaysCount: number,
    targetMonthNum: number,
    dayKey: string,
    savedEntry: RainfallDayEntry | undefined
  ) => {
    if (!isDayEntryFilled(savedEntry)) return;
    setPendingSheetAction({
      tone: 'danger',
      title: 'Delete Saved Daily Record',
      itemLabel: `${record.village} — ${dayKey} ${targetMonthName} ${formatYearFY(record.year)}`,
      itemSublabel: formatSavedDaySummary(savedEntry),
      warningMessage:
        'Deleting this saved daily record will permanently remove its rainfall observation from the monthly register. If this is the only saved day in the month, the entire monthly register will be removed.',
      confirmButtonLabel: 'Delete Record',
      execute: async () => {
        const baseEntries = normalizeEntriesForMonth(
          record.rainfallData?.entries,
          targetDaysCount
        );
        const updatedEntries: Record<string, RainfallDayEntry> = {
          ...baseEntries,
          [dayKey]: {
            day: Number(dayKey),
            observationTime: '08:30 AM',
            rainfallMm: '',
            duration: '',
            remarks: '',
          },
        };
        const hasAnyRemainingData = Object.values(updatedEntries).some((ent) =>
          isDayEntryFilled(ent)
        );
        if (!hasAnyRemainingData) {
          await Promise.resolve(onDelete(record.id));
        } else {
          const stats = computeMonthStats(
            updatedEntries,
            targetDaysCount,
            formatYearFY(record.year),
            targetMonthName,
            record.normalRainfallMm
          );
          const compactEntries: Record<string, RainfallDayEntry> = {};
          for (let d = 1; d <= targetDaysCount; d++) {
            const k = pad2(d);
            const item = updatedEntries[k];
            if (isDayEntryFilled(item)) {
              compactEntries[k] = {
                day: d,
                observationTime: item.observationTime.trim() || '08:30 AM',
                rainfallMm: item.rainfallMm.trim(),
                duration: item.duration.trim(),
                remarks: item.remarks.trim(),
              };
            }
          }
          const updatedRecord: Form11RainfallRecord = {
            ...record,
            totalMonthlyRainfallMm: stats.totalRainfallMm,
            totalRainyDays: stats.totalRainyDays,
            totalDryDays: stats.totalDryDays,
            highest24HrRainfallMm: stats.highest24HrRainfallMm,
            highest24HrDate: stats.highest24HrDate,
            departureFromNormalPct: stats.departureFromNormalPct,
            rainfallData: { entries: compactEntries },
            entryDate:
              record.entryDate ||
              `${getCalendarYearForMonth(record.year, targetMonthNum)}-${pad2(targetMonthNum)}-01`,
          };
          await Promise.resolve(onUpdate(updatedRecord));
        }
        if (matchedMonthlyRecord?.id === record.id) {
          setEntries(updatedEntries);
          lockDayKey(dayKey);
        }
      },
    });
  };

  // Delete ONLY the selected day's saved entry from the monthly register (protected by CAPTCHA)
  const requestDeleteSavedDay = () => {
    if (!matchedMonthlyRecord || !isSelectedDaySaved) return;
    requestDeleteSavedDayForMonth(
      matchedMonthlyRecord,
      monthName,
      daysInMonth,
      monthNumber,
      selectedDayKey,
      savedDayEntry
    );
  };

  const requestClearSelectedDay = () => {
    const clearFields = () => {
      updateDayField(selectedDayKey, 'rainfallMm', '');
      updateDayField(selectedDayKey, 'duration', '');
      updateDayField(selectedDayKey, 'remarks', '');
    };
    if (isSelectedDaySaved) {
      setPendingSheetAction({
        tone: 'danger',
        title: 'Clear Saved Date Fields',
        itemLabel: `${village} — ${selectedDayKey} ${monthName} ${year}`,
        itemSublabel: formatSavedDaySummary(savedDayEntry),
        warningMessage:
          'This date already has saved rainfall data. Solve the CAPTCHA before clearing these fields.',
        confirmButtonLabel: 'Clear Fields',
        execute: () => {
          setUnlockedSavedDays((prev) => ({ ...prev, [selectedDayKey]: true }));
          clearFields();
        },
      });
      return;
    }
    clearFields();
  };

  const modifiedSavedDayKeys = useMemo(() => {
    if (!matchedMonthlyRecord) return [] as string[];
    const savedMap = matchedMonthlyRecord.rainfallData?.entries || {};
    const modified: string[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const k = pad2(d);
      const saved = savedMap[k];
      if (!isDayEntryFilled(saved)) continue;
      const current = entries[k];
      const sameTime =
        (current?.observationTime || '08:30 AM').trim() ===
        (saved?.observationTime || '08:30 AM').trim();
      const sameMm = (current?.rainfallMm || '').trim() === (saved?.rainfallMm || '').trim();
      const sameDur = (current?.duration || '').trim() === (saved?.duration || '').trim();
      const sameRem = (current?.remarks || '').trim() === (saved?.remarks || '').trim();
      if (!sameTime || !sameMm || !sameDur || !sameRem) {
        modified.push(k);
      }
    }
    return modified;
  }, [matchedMonthlyRecord, entries, daysInMonth]);

  const hasUnapprovedSavedDayEdits = useMemo(
    () => modifiedSavedDayKeys.some((k) => !unlockedSavedDays[k]),
    [modifiedSavedDayKeys, unlockedSavedDays]
  );

  // Save the entire month's register
  const handleSaveFullMonth = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateProjectGeoSelection()) return;
    if (!validateStationAndObserver()) return;

    const payload = buildPayloadFromEntries(
      entries,
      `${activeCalendarYear}-${pad2(monthNumber)}-01`
    );
    const executeSave = () => {
      if (matchedMonthlyRecord || editingRecordId) {
        onUpdate({ ...payload, id: matchedMonthlyRecord?.id || editingRecordId || payload.id });
      } else {
        onAdd(payload);
      }
      setUnlockedSavedDays({});
    };

    if (matchedMonthlyRecord && hasUnapprovedSavedDayEdits) {
      setPendingSheetAction({
        tone: 'warning',
        title: 'Update Saved Monthly Register',
        itemLabel: `${village} — ${monthName} ${year}`,
        itemSublabel: `Station ${stationId || matchedMonthlyRecord.stationId || '—'} · Previous: ${Number(
          matchedMonthlyRecord.totalMonthlyRainfallMm || 0
        ).toFixed(2)} mm → New: ${monthStats.totalRainfallMm.toFixed(2)} mm`,
        warningMessage:
          'You are overwriting already saved daily records in this monthly register. Solve the CAPTCHA to prevent accidental edits or cleared days.',
        confirmButtonLabel: 'Confirm Update',
        execute: executeSave,
      });
      return;
    }

    executeSave();
  };

  const handleFillDryDaysZero = () => {
    setEntries((prev) => {
      const next = { ...prev };
      for (let d = 1; d <= daysInMonth; d++) {
        const k = pad2(d);
        const savedEntry = matchedMonthlyRecord?.rainfallData?.entries?.[k];
        if (isDayEntryFilled(savedEntry) && !unlockedSavedDays[k]) {
          continue;
        }
        if (!next[k] || next[k].rainfallMm.trim() === '') {
          next[k] = {
            day: d,
            observationTime: next[k]?.observationTime || '08:30 AM',
            rainfallMm: '0.0',
            duration: next[k]?.duration || '',
            remarks: next[k]?.remarks || '',
          };
        }
      }
      return next;
    });
  };

  const handleClearMonthEntries = () => {
    if (matchedMonthlyRecord) {
      setPendingSheetAction({
        tone: 'danger',
        title: 'Reset Saved Monthly Register',
        itemLabel: `${village} — ${monthName} ${year}`,
        itemSublabel: `Saved Total: ${Number(
          matchedMonthlyRecord.totalMonthlyRainfallMm || 0
        ).toFixed(2)} mm · ${matchedMonthlyRecord.totalRainyDays} Rainy Days`,
        warningMessage:
          'Resetting will clear all daily entries in the editor for this saved monthly register. Solve the CAPTCHA to prevent accidental loss.',
        confirmButtonLabel: 'Reset Month Fields',
        execute: () => {
          setEntries(createEmptyMonthEntries(daysInMonth));
          setUnlockedSavedDays({});
        },
      });
      return;
    }
    setEntries(createEmptyMonthEntries(daysInMonth));
    setUnlockedSavedDays({});
  };

  // CSV Exports
  const sanitizeCsvFilePart = (val: string) =>
    String(val || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'All';

  const buildDateWiseRowsForMonth = (opts: {
    targetVillage: string;
    targetYear: string;
    targetMonthNum: number;
    targetMonthName: string;
    targetDaysCount: number;
    monthEntries: Record<string, RainfallDayEntry>;
    cumulativeByDay: Record<string, number>;
    runningAnnualStart?: number;
    includeAnnualCumulative?: boolean;
    meta: {
      organizationName?: string;
      projectName?: string;
      stateName?: string;
      districtName?: string;
      tehsilName?: string;
      blockName?: string;
      clusterName?: string;
      gramPanchayat?: string;
      villageCode?: string;
      stationId?: string;
      gaugeType?: string;
      observerName?: string;
    };
  }) => {
    const calYear = getCalendarYearForMonth(opts.targetYear, opts.targetMonthNum);
    let annualRunning = opts.runningAnnualStart ?? 0;
    const rows: Record<string, any>[] = [];

    for (let d = 1; d <= opts.targetDaysCount; d++) {
      const k = pad2(d);
      const item = opts.monthEntries[k];
      const parsed = parseRainfallValue(item?.rainfallMm);
      if (!parsed.isEmpty) {
        annualRunning = Number((annualRunning + parsed.numeric).toFixed(2));
      }
      const row: Record<string, any> = {
        Date: `${calYear}-${pad2(opts.targetMonthNum)}-${k}`,
        DisplayDate: formatMonthDateShort(opts.targetYear, opts.targetMonthNum, d),
        Day: k,
        Month: opts.targetMonthName,
        Year: formatYearFY(opts.targetYear),
        Organization: opts.meta.organizationName || '',
        Project: opts.meta.projectName || '',
        State: opts.meta.stateName || '',
        District: opts.meta.districtName || '',
        Tehsil: opts.meta.tehsilName || '',
        Block: opts.meta.blockName || '',
        Cluster: opts.meta.clusterName || '',
        GramPanchayat: opts.meta.gramPanchayat || '',
        Village: opts.targetVillage,
        VillageCode: opts.meta.villageCode || '',
        StationID: opts.meta.stationId || '',
        GaugeType: opts.meta.gaugeType || '',
        ObservationTime: item?.observationTime || '08:30 AM',
        RainfallMm: item?.rainfallMm || '',
        RainyDay: parsed.isEmpty ? '' : parsed.isRainyDay ? 'Y' : 'N',
        CumulativeMonthlyMm: (opts.cumulativeByDay[k] ?? 0).toFixed(2),
      };
      if (opts.includeAnnualCumulative) {
        row.CumulativeAnnualMm = annualRunning.toFixed(2);
      }
      row.Duration = item?.duration || '';
      row.Remarks = item?.remarks || '';
      row.Observer = opts.meta.observerName || '';
      rows.push(row);
    }

    return { rows, annualRunning };
  };

  const handleExportCurrentMonthCSV = () => {
    if (!village.trim()) {
      showToast('error', 'Please select a village first to export the month date-wise CSV.');
      return;
    }
    const { rows } = buildDateWiseRowsForMonth({
      targetVillage: village,
      targetYear: year,
      targetMonthNum: monthNumber,
      targetMonthName: monthName,
      targetDaysCount: daysInMonth,
      monthEntries: entries,
      cumulativeByDay: monthStats.cumulativeByDay,
      meta: {
        organizationName: projectGeo.organizationName,
        projectName: projectGeo.projectName,
        stateName: projectGeo.stateName,
        districtName: projectGeo.districtName,
        tehsilName: projectGeo.tehsilName,
        blockName: projectGeo.blockName,
        clusterName: cluster || projectGeo.clusterName,
        gramPanchayat,
        villageCode,
        stationId,
        gaugeType,
        observerName,
      },
    });
    rows.push({
      Date: 'MONTH TOTAL',
      DisplayDate: `${monthName} ${formatYearFY(year)}`,
      Day: `${monthStats.recordedDaysCount}/${daysInMonth}`,
      Month: monthName,
      Year: formatYearFY(year),
      Organization: projectGeo.organizationName || '',
      Project: projectGeo.projectName || '',
      State: projectGeo.stateName || '',
      District: projectGeo.districtName || '',
      Tehsil: projectGeo.tehsilName || '',
      Block: projectGeo.blockName || '',
      Cluster: cluster || projectGeo.clusterName || '',
      GramPanchayat: gramPanchayat || '',
      Village: village,
      VillageCode: villageCode || '',
      StationID: stationId || '',
      GaugeType: gaugeType || '',
      ObservationTime: '',
      RainfallMm: monthStats.totalRainfallMm.toFixed(2),
      RainyDay: `${monthStats.totalRainyDays} Y`,
      CumulativeMonthlyMm: monthStats.totalRainfallMm.toFixed(2),
      Duration: '',
      Remarks: `Dry/Tr Days: ${monthStats.totalDryDays} | Highest 24-Hr: ${monthStats.highest24HrRainfallMm.toFixed(2)} mm${monthStats.highest24HrDate ? ` (${monthStats.highest24HrDate})` : ''}`,
      Observer: observerName || '',
    });
    onExportCSV(
      rows,
      `Form11_DateWise_Month_Rainfall_${sanitizeCsvFilePart(village)}_${monthName}_${sanitizeCsvFilePart(formatYearFY(year))}`
    );
  };

  const handleExportFullYearDateWiseCSV = () => {
    if (!village.trim()) {
      showToast('error', 'Please select a village first to export the full year date-wise CSV.');
      return;
    }
    const targetFy = formatYearFY(year);
    const orderedMonths = [...yearlyMonthsData].sort((a, b) => {
      const aSort = getCalendarYearForMonth(targetFy, a.monthNumber) * 100 + a.monthNumber;
      const bSort = getCalendarYearForMonth(targetFy, b.monthNumber) * 100 + b.monthNumber;
      return aSort - bSort;
    });

    const allRows: Record<string, any>[] = [];
    let annualRunning = 0;

    orderedMonths.forEach((m) => {
      const rec = m.record;
      const res = buildDateWiseRowsForMonth({
        targetVillage: village,
        targetYear: targetFy,
        targetMonthNum: m.monthNumber,
        targetMonthName: m.monthName,
        targetDaysCount: m.daysCount,
        monthEntries: m.entries,
        cumulativeByDay: m.stats.cumulativeByDay,
        runningAnnualStart: annualRunning,
        includeAnnualCumulative: true,
        meta: {
          organizationName: rec?.organizationName || projectGeo.organizationName,
          projectName: rec?.projectName || projectGeo.projectName,
          stateName: rec?.stateName || projectGeo.stateName,
          districtName: rec?.districtName || projectGeo.districtName,
          tehsilName: rec?.tehsilName || projectGeo.tehsilName,
          blockName: rec?.blockName || projectGeo.blockName,
          clusterName: rec?.clusterName || rec?.cluster || cluster || projectGeo.clusterName,
          gramPanchayat: rec?.gramPanchayat || gramPanchayat,
          villageCode: rec?.villageCode || villageCode,
          stationId: rec?.stationId || stationId,
          gaugeType: rec?.gaugeType || gaugeType,
          observerName: rec?.observerName || observerName,
        },
      });
      allRows.push(...res.rows);
      annualRunning = res.annualRunning;
    });

    allRows.push({
      Date: 'ANNUAL TOTAL',
      DisplayDate: `Full Year ${targetFy}`,
      Day: `${annualSummary.totalRecordedDays} days`,
      Month: 'ALL 12 MONTHS',
      Year: targetFy,
      Organization: projectGeo.organizationName || '',
      Project: projectGeo.projectName || '',
      State: projectGeo.stateName || '',
      District: projectGeo.districtName || '',
      Tehsil: projectGeo.tehsilName || '',
      Block: projectGeo.blockName || '',
      Cluster: cluster || projectGeo.clusterName || '',
      GramPanchayat: gramPanchayat || '',
      Village: village,
      VillageCode: villageCode || '',
      StationID: stationId || '',
      GaugeType: gaugeType || '',
      ObservationTime: '',
      RainfallMm: annualSummary.totalRainfallMm.toFixed(2),
      RainyDay: `${annualSummary.totalRainyDays} Y`,
      CumulativeMonthlyMm: '',
      CumulativeAnnualMm: annualSummary.totalRainfallMm.toFixed(2),
      Duration: '',
      Remarks: `Dry/Tr Days: ${annualSummary.totalDryDays} | Monsoon: ${annualSummary.monsoonMm.toFixed(2)} mm | Highest 24-Hr: ${annualSummary.highest24HrMm.toFixed(2)} mm (${annualSummary.highest24HrDate})`,
      Observer: observerName || '',
    });

    onExportCSV(
      allRows,
      `Form11_DateWise_FullYear_Rainfall_${sanitizeCsvFilePart(village)}_${sanitizeCsvFilePart(targetFy)}`
    );
  };

  const handleExportSavedRecordDateWiseCSV = (rec: Form11RainfallRecord) => {
    const recFy = formatYearFY(rec.year);
    const mNum = rec.monthNumber || Math.max(1, MONTH_OPTIONS.indexOf(rec.month) + 1);
    const mName = MONTH_OPTIONS[mNum - 1] || rec.month || 'January';
    const dCount = getDaysInMonth(getCalendarYearForMonth(recFy, mNum), mNum);
    const normalizedEntries = normalizeEntriesForMonth(rec.rainfallData?.entries, dCount);
    const stats = computeMonthStats(normalizedEntries, dCount, recFy, mName, rec.normalRainfallMm);

    const { rows } = buildDateWiseRowsForMonth({
      targetVillage: rec.village,
      targetYear: recFy,
      targetMonthNum: mNum,
      targetMonthName: mName,
      targetDaysCount: dCount,
      monthEntries: normalizedEntries,
      cumulativeByDay: stats.cumulativeByDay,
      meta: {
        organizationName: rec.organizationName,
        projectName: rec.projectName,
        stateName: rec.stateName,
        districtName: rec.districtName,
        tehsilName: rec.tehsilName,
        blockName: rec.blockName,
        clusterName: rec.clusterName || rec.cluster,
        gramPanchayat: rec.gramPanchayat,
        villageCode: rec.villageCode,
        stationId: rec.stationId,
        gaugeType: rec.gaugeType,
        observerName: rec.observerName,
      },
    });
    rows.push({
      Date: 'MONTH TOTAL',
      DisplayDate: `${mName} ${recFy}`,
      Day: `${stats.recordedDaysCount}/${dCount}`,
      Month: mName,
      Year: recFy,
      Organization: rec.organizationName || '',
      Project: rec.projectName || '',
      State: rec.stateName || '',
      District: rec.districtName || '',
      Tehsil: rec.tehsilName || '',
      Block: rec.blockName || '',
      Cluster: rec.clusterName || rec.cluster || '',
      GramPanchayat: rec.gramPanchayat || '',
      Village: rec.village,
      VillageCode: rec.villageCode || '',
      StationID: rec.stationId || '',
      GaugeType: rec.gaugeType || '',
      ObservationTime: '',
      RainfallMm: stats.totalRainfallMm.toFixed(2),
      RainyDay: `${stats.totalRainyDays} Y`,
      CumulativeMonthlyMm: stats.totalRainfallMm.toFixed(2),
      Duration: '',
      Remarks: `Dry/Tr Days: ${stats.totalDryDays} | Highest 24-Hr: ${stats.highest24HrRainfallMm.toFixed(2)} mm${stats.highest24HrDate ? ` (${stats.highest24HrDate})` : ''}`,
      Observer: rec.observerName || '',
    });

    onExportCSV(
      rows,
      `Form11_DateWise_Month_Rainfall_${sanitizeCsvFilePart(rec.village)}_${mName}_${sanitizeCsvFilePart(recFy)}`
    );
  };

  const handleExportFilteredRegistersDateWiseCSV = () => {
    if (filteredSavedRecords.length === 0) return;
    const sorted = [...filteredSavedRecords].sort((a, b) => {
      const vCmp = a.village.localeCompare(b.village);
      if (vCmp !== 0) return vCmp;
      const aM = a.monthNumber || 1;
      const bM = b.monthNumber || 1;
      const aCal = getCalendarYearForMonth(formatYearFY(a.year), aM) * 100 + aM;
      const bCal = getCalendarYearForMonth(formatYearFY(b.year), bM) * 100 + bM;
      return aCal - bCal;
    });

    const allRows: Record<string, any>[] = [];
    sorted.forEach((rec) => {
      const recFy = formatYearFY(rec.year);
      const mNum = rec.monthNumber || Math.max(1, MONTH_OPTIONS.indexOf(rec.month) + 1);
      const mName = MONTH_OPTIONS[mNum - 1] || rec.month || 'January';
      const dCount = getDaysInMonth(getCalendarYearForMonth(recFy, mNum), mNum);
      const normalizedEntries = normalizeEntriesForMonth(rec.rainfallData?.entries, dCount);
      const stats = computeMonthStats(normalizedEntries, dCount, recFy, mName, rec.normalRainfallMm);

      const { rows } = buildDateWiseRowsForMonth({
        targetVillage: rec.village,
        targetYear: recFy,
        targetMonthNum: mNum,
        targetMonthName: mName,
        targetDaysCount: dCount,
        monthEntries: normalizedEntries,
        cumulativeByDay: stats.cumulativeByDay,
        meta: {
          organizationName: rec.organizationName,
          projectName: rec.projectName,
          stateName: rec.stateName,
          districtName: rec.districtName,
          tehsilName: rec.tehsilName,
          blockName: rec.blockName,
          clusterName: rec.clusterName || rec.cluster,
          gramPanchayat: rec.gramPanchayat,
          villageCode: rec.villageCode,
          stationId: rec.stationId,
          gaugeType: rec.gaugeType,
          observerName: rec.observerName,
        },
      });
      allRows.push(...rows);
    });

    const villagePart =
      tableVillageFilter !== 'ALL' ? sanitizeCsvFilePart(tableVillageFilter) : 'AllVillages';
    const yearPart = tableYearFilter !== 'ALL' ? sanitizeCsvFilePart(tableYearFilter) : 'AllYears';
    onExportCSV(allRows, `Form11_DateWise_Rainfall_${villagePart}_${yearPart}`);
  };

  const handleExportAnnualCSV = () => {
    const rows = yearlyMonthsData.map((m) => ({
      Village: village,
      Year: year,
      Month: m.monthName,
      RecordedDays: m.stats.recordedDaysCount,
      TotalMonthlyRainfallMm: m.stats.totalRainfallMm.toFixed(2),
      NormalRainfallMm: m.normalRainfallMm !== null ? m.normalRainfallMm.toFixed(2) : '',
      DeparturePct:
        m.stats.departureFromNormalPct !== null ? `${m.stats.departureFromNormalPct}%` : '',
      RainyDays: m.stats.totalRainyDays,
      DryOrTraceDays: m.stats.totalDryDays,
      Highest24HrRainfallMm: m.stats.highest24HrRainfallMm.toFixed(2),
      Highest24HrDate: m.stats.highest24HrDate || '—',
      StationID: m.record?.stationId || stationId || '',
      Observer: m.record?.observerName || observerName || '',
    }));
    rows.push({
      Village: village,
      Year: year,
      Month: 'ANNUAL TOTAL',
      RecordedDays: annualSummary.totalRecordedDays,
      TotalMonthlyRainfallMm: annualSummary.totalRainfallMm.toFixed(2),
      NormalRainfallMm:
        annualSummary.effectiveAnnualNormal !== null
          ? annualSummary.effectiveAnnualNormal.toFixed(2)
          : '',
      DeparturePct:
        annualSummary.departurePct !== null ? `${annualSummary.departurePct}%` : '',
      RainyDays: annualSummary.totalRainyDays,
      DryOrTraceDays: annualSummary.totalDryDays,
      Highest24HrRainfallMm: annualSummary.highest24HrMm.toFixed(2),
      Highest24HrDate: annualSummary.highest24HrDate,
      StationID: stationId || '',
      Observer: observerName || '',
    });
    onExportCSV(rows, `Form11_Annual_Summary_Rainfall_${sanitizeCsvFilePart(village)}_${sanitizeCsvFilePart(year)}`);
  };

  // Saved records summary table filtering
  const availableTableYears = useMemo(() => {
    return normalizeYearDropdownOptions(
      rainfallLogs.map((r) => r.year),
      CALENDAR_YEARS
    );
  }, [rainfallLogs]);

  const filteredSavedRecords = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return rainfallLogs
      .filter((r) => {
        if (tableYearFilter !== 'ALL' && formatYearFY(r.year) !== tableYearFilter) return false;
        if (
          tableVillageFilter !== 'ALL' &&
          r.village.trim().toLowerCase() !== tableVillageFilter.trim().toLowerCase()
        ) {
          return false;
        }
        if (!q) return true;
        return (
          r.village.toLowerCase().includes(q) ||
          r.monthYear.toLowerCase().includes(q) ||
          formatMonthYearFY(r.monthYear, r.month, r.year).toLowerCase().includes(q) ||
          (r.stationId || '').toLowerCase().includes(q) ||
          (r.observerName || '').toLowerCase().includes(q) ||
          (r.cluster || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ay = Number(String(a.year || '').slice(0, 4)) || 0;
        const by = Number(String(b.year || '').slice(0, 4)) || 0;
        const yDiff = by - ay;
        if (yDiff !== 0) return yDiff;
        const mDiff = (b.monthNumber || 0) - (a.monthNumber || 0);
        if (mDiff !== 0) return mDiff;
        return a.village.localeCompare(b.village);
      });
  }, [rainfallLogs, tableSearch, tableYearFilter, tableVillageFilter]);

  const openMonthForEdit = (targetMonthNumber: number, mode: EntryMode = 'monthly') => {
    setMonthNumber(targetMonthNumber);
    setEntryMode(mode);
    onShowEntryForm?.();
  };

  const toggleYearMonthCollapse = (mNum: number) => {
    setCollapsedYearMonths((prev) => ({ ...prev, [mNum]: !prev[mNum] }));
  };

  const setAllYearMonthsCollapsed = (collapsed: boolean) => {
    const next: Record<number, boolean> = {};
    for (let m = 1; m <= 12; m++) {
      next[m] = collapsed;
    }
    setCollapsedYearMonths(next);
  };

  const activeHeaderButton:
    | 'daily'
    | 'monthly'
    | 'yearly'
    | 'stationSetup'
    | 'calculator'
    | 'rules' = showStationSetupPage
    ? 'stationSetup'
    : showAnnualCalculator
      ? 'calculator'
      : showRulesHint
        ? 'rules'
        : entryMode;

  const selectHeaderMode = (mode: EntryMode) => {
    setShowStationSetupPage(false);
    setShowAnnualCalculator(false);
    setShowRulesHint(false);
    setEntryMode(mode);
  };

  return (
    <div className="space-y-6">
      {/* Main Form Workspace */}
      {hideEntryForm ? (
        <div className="bg-white rounded-xl border border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700">
              <CloudRain className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Form 11: Daily Rainfall Measurement &amp; Rain Gauge Log Sheet
              </h3>
              <p className="text-xs text-slate-500">
                Entry form is hidden. Showing saved monthly rainfall registers below.
              </p>
            </div>
          </div>
          {onShowEntryForm && (
            <button
              type="button"
              onClick={onShowEntryForm}
              className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg transition"
            >
              Show Rainfall Entry Form
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          {/* IMD Sheet Title Header */}
          <div className="px-6 py-3.5 bg-[#E1F3D8] text-slate-900 border-b border-emerald-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-emerald-700/10 border border-emerald-700/20 flex items-center justify-center text-emerald-800 shrink-0 mt-0.5">
                  <CloudRain className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold tracking-tight text-slate-900">
                    DAILY RAINFALL MEASUREMENT &amp; RAIN GAUGE LOG SHEET
                  </h2>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Standard IMD / Watershed &amp; Agriculture Monitoring Format · Observation Time:{' '}
                    {standardObservationTime || '08:30 AM IST'} Daily
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <DropdownManagerButton
                  formTitle="Form 11: Daily Rainfall Log Sheet"
                  fields={[
                    { fieldKey: 'rainfall_weather_remarks', label: 'Weather Intensity & Field Remarks' },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (showStationSetupPage) {
                      setShowStationSetupPage(false);
                    } else {
                      openStationSetupPage();
                    }
                  }}
                  aria-pressed={activeHeaderButton === 'stationSetup'}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition border ${
                    activeHeaderButton === 'stationSetup'
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-white/80 hover:bg-white text-slate-800 border-emerald-300'
                  }`}
                >
                  <Settings2
                    className={`w-3.5 h-3.5 ${activeHeaderButton === 'stationSetup' ? 'text-white' : 'text-emerald-700'}`}
                  />
                  <span>Station &amp; Observer Setup</span>
                  {activeStationSetup && (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${activeHeaderButton === 'stationSetup' ? 'text-emerald-100' : 'text-emerald-600'}`}
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showRulesHint) {
                      setShowRulesHint(false);
                    } else {
                      setShowStationSetupPage(false);
                      setShowAnnualCalculator(false);
                      setShowRulesHint(true);
                    }
                  }}
                  aria-pressed={activeHeaderButton === 'rules'}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition border ${
                    activeHeaderButton === 'rules'
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-white/80 hover:bg-white text-slate-800 border-emerald-300'
                  }`}
                >
                  <Info
                    className={`w-3.5 h-3.5 ${activeHeaderButton === 'rules' ? 'text-white' : 'text-emerald-700'}`}
                  />
                  <span>IMD Rules</span>
                </button>
              </div>
            </div>

            {/* 3-Way Mode Switcher in Header */}
            <div className="pt-2 border-t border-emerald-700/15 flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex flex-wrap items-center p-1 bg-white/65 border border-emerald-300/80 rounded-lg gap-1"
                role="tablist"
                aria-label="Rainfall entry and view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeHeaderButton === 'daily'}
                  onClick={() => selectHeaderMode('daily')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    activeHeaderButton === 'daily'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
                  }`}
                >
                  <Calendar
                    className={`w-3.5 h-3.5 ${activeHeaderButton === 'daily' ? 'text-white' : 'text-emerald-700'}`}
                  />
                  <span>Daily Entry (Selected Date)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeHeaderButton === 'monthly'}
                  onClick={() => selectHeaderMode('monthly')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    activeHeaderButton === 'monthly'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
                  }`}
                >
                  <CalendarDays
                    className={`w-3.5 h-3.5 ${activeHeaderButton === 'monthly' ? 'text-white' : 'text-emerald-700'}`}
                  />
                  <span>Full Month Sheet (Day 01–{daysInMonth})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeHeaderButton === 'yearly'}
                  onClick={() => selectHeaderMode('yearly')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    activeHeaderButton === 'yearly'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
                  }`}
                >
                  <Layers
                    className={`w-3.5 h-3.5 ${activeHeaderButton === 'yearly' ? 'text-white' : 'text-emerald-700'}`}
                  />
                  <span>Full Year View (All 12 Months)</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (showAnnualCalculator) {
                    setShowAnnualCalculator(false);
                  } else {
                    setShowStationSetupPage(false);
                    setShowRulesHint(false);
                    setShowAnnualCalculator(true);
                  }
                }}
                aria-pressed={activeHeaderButton === 'calculator'}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition border shrink-0 ${
                  activeHeaderButton === 'calculator'
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-white/80 hover:bg-white text-slate-800 border-emerald-300'
                }`}
              >
                <Calculator
                  className={`w-3.5 h-3.5 ${activeHeaderButton === 'calculator' ? 'text-white' : 'text-emerald-700'}`}
                />
                <span>Annual Total Rainfall Calculator ({year})</span>
              </button>
            </div>
          </div>

          {/* IMD Measurement Guidelines Drawer */}
          {showRulesHint && (
            <div className="px-6 py-3 bg-sky-50 border-b border-sky-200 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <p className="font-bold text-sky-900">IMD Standard Measurement Rules:</p>
                <p>
                  1. Record rainfall at <span className="font-semibold">08:30 AM IST</span> for the
                  preceding 24 hours. &nbsp;|&nbsp; 2. Enter{' '}
                  <span className="font-mono font-bold">0.0</span> if no rain. &nbsp;|&nbsp; 3.
                  Enter <span className="font-mono font-bold">Tr</span> (Trace) if{' '}
                  <span className="font-mono">&lt; 0.1 mm</span>. &nbsp;|&nbsp; 4. Rainy Day is{' '}
                  <span className="font-mono font-bold">&gt;= 2.5 mm</span> (auto-marked Y/N).
                  &nbsp;|&nbsp; 5. Empty measuring cylinder/collector after recording.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesHint(false)}
                className="p-1 text-sky-700 hover:text-sky-950 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* In-Page One-Time Station & Observer Setup View */}
          {showStationSetupPage ? (
            <div className="p-5 sm:p-6 space-y-5 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowStationSetupPage(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Rainfall Log</span>
                </button>
                {editingSetupId && (
                  <button
                    type="button"
                    onClick={resetSetupFormToNew}
                    className="px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add New Village Station</span>
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveStationSetup} className="space-y-4">
                <ProjectGeoLinkSelector
                  value={setupGeo}
                  onChange={(next) => {
                    setSetupGeo(next);
                    setSetupError(null);
                    const nextVillageKey = (next.villageName || '').trim().toLowerCase();
                    const nextProjId = (next.projectId || '').trim();
                    if (nextVillageKey) {
                      const existing =
                        scopedStationRecords.find(
                          (r) =>
                            (r.village || '').trim().toLowerCase() === nextVillageKey &&
                            (!nextProjId || (r.projectId || '').trim() === nextProjId)
                        ) || null;
                      if (existing) {
                        setEditingSetupId(existing.id);
                        setSetupVillageCode(existing.villageCode || '');
                        setSetupStationId(existing.stationId || '');
                        setSetupGaugeType(existing.gaugeType || 'Manual / Ordinary');
                        setSetupGps(existing.gpsCoordinates || '');
                        setSetupObserverName(existing.observerName || '');
                        setSetupObserverMobile(existing.observerMobile || '');
                        setSetupObsTime(existing.standardObservationTime || '08:30 AM IST');
                      } else if (editingSetupId) {
                        setEditingSetupId(null);
                      }
                    }
                  }}
                  compact
                  requiredFields={{
                    organizationId: true,
                    projectId: true,
                    stateName: true,
                    districtName: true,
                    tehsilName: true,
                    blockName: true,
                    clusterName: true,
                    gramPanchayat: true,
                    villageName: true,
                  }}
                />

                <div className="pt-2 border-t border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">
                    One-Time Setup: Rain Gauge Station &amp; Observer Details
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Save once per village — securely stored in the database and auto-populated in
                    Section 1 for all future daily &amp; monthly rainfall logs.
                  </p>
                </div>

                {setupError && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                    {setupError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Village Code
                    </label>
                    <input
                      type="text"
                      value={setupVillageCode}
                      onChange={(e) => setSetupVillageCode(e.target.value)}
                      placeholder="e.g. VLG-01"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Rain Gauge Station ID <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={setupStationId}
                      onChange={(e) => {
                        setSetupStationId(e.target.value);
                        if (setupError) setSetupError(null);
                      }}
                      placeholder="e.g. RG-MND-04"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Gauge Type <span className="text-red-500">*</span>
                    </label>
                    <select
                      required
                      value={setupGaugeType}
                      onChange={(e) =>
                        setSetupGaugeType(
                          e.target.value === 'Automatic (AWS)'
                            ? 'Automatic (AWS)'
                            : 'Manual / Ordinary'
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="Manual / Ordinary">Manual / Ordinary</option>
                      <option value="Automatic (AWS)">Automatic (AWS)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Standard Observation Time
                    </label>
                    <div className="relative flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={setupObsTime}
                        onChange={(e) => setSetupObsTime(e.target.value)}
                        placeholder="08:30 AM IST"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-2 xl:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      GPS Coordinates (Lat / Long)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={setupGps}
                        onChange={(e) => setSetupGps(e.target.value)}
                        placeholder="e.g. 22.5986, 80.3714"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={handleCaptureSetupGps}
                        disabled={capturingSetupGps}
                        title="Capture current GPS coordinates"
                        className="px-3 py-2 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 text-xs font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>{capturingSetupGps ? 'Locating...' : 'Capture GPS'}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Observer / Facilitator Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={setupObserverName}
                      onChange={(e) => {
                        setSetupObserverName(e.target.value);
                        if (setupError) setSetupError(null);
                      }}
                      placeholder="Full name"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Observer Mobile No.
                    </label>
                    <input
                      type="tel"
                      value={setupObserverMobile}
                      onChange={(e) => setSetupObserverMobile(e.target.value)}
                      placeholder="10-digit mobile"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStationSetupPage(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                  >
                    Back to Rainfall Log
                  </button>
                  <button
                    type="submit"
                    disabled={savingSetup}
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    {savingSetup ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {savingSetup
                        ? 'Saving...'
                        : editingSetupId
                          ? 'Update Station Setup'
                          : 'Save One-Time Setup'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Saved Village Station Setups (Backend PostgreSQL) */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Configured Village Stations ({savedStationsList.length})
                  </h4>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={setupSearch}
                        onChange={(e) => setSetupSearch(e.target.value)}
                        placeholder="Search village, station ID, observer..."
                        className="w-56 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadStationSetupsFromBackend()}
                      disabled={loadingStations}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
                      title="Refresh saved stations from server"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${loadingStations ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {loadingStations && savedStationsList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 rounded-xl border border-slate-200 bg-slate-50/50 inline-flex w-full items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                    <span>Loading saved rain gauge stations...</span>
                  </div>
                ) : savedStationsList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
                    {setupSearch.trim()
                      ? 'No saved rain gauge stations match your search.'
                      : 'No rain gauge stations saved yet. Select a village above and save its station details once.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-3 font-bold">Village &amp; Location</th>
                          <th className="py-2.5 px-3 font-bold">Project</th>
                          <th className="py-2.5 px-3 font-bold">Code / Station ID</th>
                          <th className="py-2.5 px-3 font-bold">Gauge Type</th>
                          <th className="py-2.5 px-3 font-bold">GPS / Time</th>
                          <th className="py-2.5 px-3 font-bold">Observer &amp; Mobile</th>
                          <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {savedStationsList.map((s) => (
                          <tr
                            key={s.id}
                            className={`hover:bg-slate-50 ${
                              editingSetupId === s.id ? 'bg-sky-50/50' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{s.village}</div>
                              <div className="text-[11px] text-slate-500">
                                {[s.gramPanchayat, s.clusterName || s.cluster, s.blockName]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              <div className="font-medium truncate max-w-[160px]" title={s.projectName}>
                                {s.projectName || '—'}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate max-w-[160px]">
                                {s.organizationName || ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {[s.villageCode, s.stationId].filter(Boolean).join(' · ') || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                              {s.gaugeType}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                              <div>{s.gpsCoordinates || '—'}</div>
                              <div className="text-[10px] text-slate-400">
                                {s.standardObservationTime || '08:30 AM IST'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              <span className="font-medium">{s.observerName || '—'}</span>
                              {s.observerMobile ? (
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {s.observerMobile}
                                </div>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleApplySavedStation(s)}
                                  className="px-2.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold"
                                >
                                  Use
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingEditSetup(s)}
                                  className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded inline-flex items-center gap-0.5"
                                  title="Edit station setup (Arithmetic CAPTCHA protected)"
                                  aria-label={`Edit station setup for ${s.village}`}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteSetup(s)}
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                                  title="Delete station setup (Arithmetic CAPTCHA protected)"
                                  aria-label={`Delete station setup for ${s.village}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
          <>
          {/* Primary Controls Bar: 9-Level Location Selector (opens selected village directly), Year, Month, Active Sheet */}
          <div className="p-5 bg-slate-50 border-b border-slate-200 space-y-4">
            <ProjectGeoLinkSelector
              value={projectGeo}
              onChange={(next) => {
                setProjectGeo(next);
                setCluster(next.clusterName || '');
                setGramPanchayat(next.gramPanchayat || '');
                setVillage(next.villageName || '');
              }}
              compact
              requiredFields={{
                organizationId: true,
                projectId: true,
                stateName: true,
                districtName: true,
                tehsilName: true,
                blockName: true,
                clusterName: true,
                gramPanchayat: true,
                villageName: true,
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              {/* Year Selector */}
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Year <span className="text-red-500">*</span>
                </label>
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {availableTableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {/* Month Selector (active for Daily & Full Month modes) */}
              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Month {entryMode === 'yearly' && <span className="text-slate-400">(All 12 Shown)</span>}
                </label>
                <select
                  value={monthNumber}
                  onChange={(e) => setMonthNumber(Number(e.target.value))}
                  disabled={entryMode === 'yearly'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {MONTH_OPTIONS.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {pad2(idx + 1)} — {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* Active Record Context Indicator */}
              <div className="md:col-span-5 flex flex-col justify-end">
                <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                      Active Village Sheet
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span>
                        {village} · {entryMode === 'yearly' ? `Full Year ${year}` : `${monthName} ${year}`}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                      matchedMonthlyRecord
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {entryMode === 'yearly'
                      ? `${annualSummary.monthsWithData}/12 Mo`
                      : matchedMonthlyRecord
                        ? 'Saved'
                        : 'New Sheet'}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Monthly & Annual Total Bar + Date-Wise CSV Exports */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCurrentMonthCSV}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 font-semibold inline-flex items-center gap-1.5 transition"
                  title={`Export date-wise daily rainfall CSV for ${monthName} ${year}`}
                >
                  <Download className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Full Month Date-Wise CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportFullYearDateWiseCSV}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white border border-emerald-700 font-semibold inline-flex items-center gap-1.5 transition"
                  title={`Export date-wise daily rainfall CSV for all 12 months of ${year}`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Full Year Date-Wise CSV</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 flex items-center gap-2">
                  <span className="text-slate-500">
                    {monthName.slice(0, 3)} {year} Total:
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {monthStats.totalRainfallMm.toFixed(1)} mm
                  </span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 flex items-center gap-2">
                  <span className="text-sky-800 font-medium">Year {year} Total:</span>
                  <span className="font-mono tabular-nums font-bold text-sky-900">
                    {annualSummary.totalRainfallMm.toFixed(1)} mm
                  </span>
                </div>
              </div>
            </div>
          </div>


          {/* Annual Rainfall Calculator & Summary Panel (Toggleable from top bar or always shown when clicked) */}
          {showAnnualCalculator && (
            <div className="p-6 bg-slate-50/70 border-b border-slate-200 space-y-5">
              <div className="px-5 py-3.5 rounded-xl bg-[#E1F3D8] border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-emerald-700" />
                    <span>
                      Annual Total Rainfall Calculator — {village} ({year})
                    </span>
                  </h3>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Auto-calculated sum of all 12 monthly rainfall sheets (January–December {year})
                    for {village}.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportFullYearDateWiseCSV}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                    title="Export every date of the year with daily rainfall (CSV)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Full Year Date-Wise CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAnnualCSV}
                    className="px-3 py-1.5 bg-white/85 hover:bg-white text-slate-800 border border-emerald-300 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                    title="Export monthly summary rows for the year (CSV)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Year Summary CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAnnualCalculator(false)}
                    className="p-1.5 text-slate-700 hover:text-slate-950 rounded-lg hover:bg-white/70 border border-emerald-300/70"
                    title="Close Annual Calculator"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Annual KPI Grid */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white rounded-lg border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Total Annual Rain</div>
                  <div className="text-xl font-bold text-sky-700 font-mono tabular-nums mt-1">
                    {annualSummary.totalRainfallMm.toFixed(1)}
                    <span className="text-xs font-semibold text-slate-500 ml-1">mm</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    {annualSummary.monthsWithData}/12 months logged
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Annual Rainy Days</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {annualSummary.totalRainyDays}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Days &gt;= 2.5 mm</div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Dry / Trace Days</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {annualSummary.totalDryDays}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    Out of {annualSummary.totalRecordedDays} logged
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Highest 24-Hr Rain</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {annualSummary.highest24HrMm.toFixed(1)}
                    <span className="text-xs font-semibold text-slate-500 ml-1">mm</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {annualSummary.highest24HrDate}
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Monsoon (Jun–Sep)</div>
                  <div className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
                    {annualSummary.monsoonMm.toFixed(1)}
                    <span className="text-xs font-semibold text-slate-500 ml-1">mm</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                    {annualSummary.monsoonSharePct}% of year · Wettest: {annualSummary.wettestMonthName}
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Departure vs Normal</div>
                  <div
                    className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                      annualSummary.departurePct === null
                        ? 'text-slate-400'
                        : annualSummary.departurePct >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {annualSummary.departurePct !== null
                      ? `${annualSummary.departurePct > 0 ? '+' : ''}${annualSummary.departurePct}%`
                      : '—'}
                  </div>
                  <div className="mt-1">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={annualNormalOverride}
                      onChange={(e) => setAnnualNormalOverride(e.target.value)}
                      placeholder={
                        annualSummary.effectiveAnnualNormal !== null
                          ? `Normal: ${annualSummary.effectiveAnnualNormal} mm`
                          : 'Set Annual Normal (mm)'
                      }
                      className="w-full px-2 py-0.5 text-[11px] font-mono border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500"
                    />
                  </div>
                </div>
              </div>

              {/* 12-Month Breakdown Table */}
              <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <th className="px-3 py-2 text-left font-semibold">Month</th>
                      <th className="px-3 py-2 text-right font-semibold">Days Logged</th>
                      <th className="px-3 py-2 text-right font-semibold">Total Rain (mm)</th>
                      <th className="px-3 py-2 text-right font-semibold">Rainy Days</th>
                      <th className="px-3 py-2 text-right font-semibold">Dry / Tr Days</th>
                      <th className="px-3 py-2 text-right font-semibold">Highest 24-Hr (mm)</th>
                      <th className="px-3 py-2 text-left font-semibold">Peak Date</th>
                      <th className="px-3 py-2 text-right font-semibold">Normal (mm)</th>
                      <th className="px-3 py-2 text-right font-semibold">Departure (%)</th>
                      <th className="px-3 py-2 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {yearlyMonthsData.map((m) => (
                      <tr
                        key={m.monthNumber}
                        className={m.hasData ? 'hover:bg-slate-50' : 'text-slate-400 bg-slate-50/40'}
                      >
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {pad2(m.monthNumber)} · {m.monthName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {m.stats.recordedDaysCount}/{m.daysCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900">
                          {m.stats.totalRainfallMm.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {m.stats.totalRainyDays}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {m.stats.totalDryDays}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {m.stats.highest24HrRainfallMm.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {m.stats.highest24HrDate || '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {m.normalRainfallMm !== null ? m.normalRainfallMm.toFixed(1) : '—'}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${
                            m.stats.departureFromNormalPct === null
                              ? 'text-slate-400'
                              : m.stats.departureFromNormalPct >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {m.stats.departureFromNormalPct !== null
                            ? `${m.stats.departureFromNormalPct > 0 ? '+' : ''}${m.stats.departureFromNormalPct}%`
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => openMonthForEdit(m.monthNumber, 'monthly')}
                            className="text-sky-700 hover:text-sky-900 font-semibold hover:underline"
                          >
                            {m.hasData ? 'Open' : 'Fill'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-900 text-white font-bold">
                      <td className="px-3 py-2.5">ANNUAL TOTAL ({year})</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {annualSummary.totalRecordedDays}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-300">
                        {annualSummary.totalRainfallMm.toFixed(2)} mm
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {annualSummary.totalRainyDays}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {annualSummary.totalDryDays}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {annualSummary.highest24HrMm.toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">{annualSummary.highest24HrDate}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {annualSummary.effectiveAnnualNormal !== null
                          ? annualSummary.effectiveAnnualNormal.toFixed(1)
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {annualSummary.departurePct !== null
                          ? `${annualSummary.departurePct > 0 ? '+' : ''}${annualSummary.departurePct}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* MODE 1 & MODE 2: Section 1 (Station & Observer Details) + Entry Area */}
          {entryMode !== 'yearly' && (
            <div className="p-6 space-y-6">
              {/* Compact One-Time Section 1 Summary Strip */}
              <div
                className={`rounded-xl border px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                  stationId.trim() && gaugeType?.trim() && observerName.trim()
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : 'border-rose-200 bg-rose-50/60'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Section 1: Rain Gauge Station &amp; Observer Details
                    </span>
                    {activeStationSetup && stationId.trim() && observerName.trim() ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        One-Time Setup Saved
                      </span>
                    ) : stationId.trim() && observerName.trim() ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold">
                        From Existing Log
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                        Required Setup Pending
                      </span>
                    )}
                  </div>

                  {stationId || observerName || villageCode || gpsCoordinates || observerMobile ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                      <span>
                        <span className="text-slate-500">Code:</span>{' '}
                        <span className="font-mono font-semibold">{villageCode || '—'}</span>
                      </span>
                      <span>
                        <span className="text-slate-500">
                          Station / Gauge <span className="text-red-500 font-bold">*</span>:
                        </span>{' '}
                        <span
                          className={`font-mono font-semibold ${
                            !stationId.trim() ? 'text-rose-600' : ''
                          }`}
                        >
                          {stationId.trim() || 'Required'}
                        </span>
                        <span className="text-slate-500 ml-1">({gaugeType})</span>
                      </span>
                      <span>
                        <span className="text-slate-500">GPS:</span>{' '}
                        <span className="font-mono">{gpsCoordinates || '—'}</span>
                      </span>
                      <span>
                        <span className="text-slate-500">
                          Observer <span className="text-red-500 font-bold">*</span>:
                        </span>{' '}
                        <span
                          className={`font-semibold ${
                            !observerName.trim() ? 'text-rose-600' : ''
                          }`}
                        >
                          {observerName.trim() || 'Required'}
                        </span>
                        {observerMobile ? (
                          <span className="font-mono text-slate-600"> ({observerMobile})</span>
                        ) : null}
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-rose-800">
                      <span className="font-semibold">
                        Station / Gauge <span className="text-red-600">*</span>
                      </span>{' '}
                      and{' '}
                      <span className="font-semibold">
                        Observer <span className="text-red-600">*</span>
                      </span>{' '}
                      are required. Complete the one-time setup for{' '}
                      <span className="font-semibold">{village || 'each village'}</span> — it will
                      auto-fill for all future daily &amp; monthly rainfall logs.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openStationSetupPage()}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 self-start lg:self-auto transition"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>{activeStationSetup ? 'Edit Setup' : 'Open Station Setup'}</span>
                </button>
              </div>

              {/* MODE 1: DAILY SINGLE-DATE ENTRY */}
              {entryMode === 'daily' && (
                <form onSubmit={handleSaveSingleDay} className="space-y-5">
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="px-5 py-3.5 bg-[#E1F3D8] border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Daily Observation Entry — Selected Date Only
                        </h3>
                        <p className="text-xs text-slate-700 mt-0.5">
                          Select a date to fill or update rainfall data only for that date in{' '}
                          <span className="font-semibold text-slate-900">{village}</span> without
                          changing other days of {monthName} {year}.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-800">Select Date:</label>
                        <input
                          type="date"
                          value={selectedDateInputValue}
                          onChange={(e) => handleDatePickerChange(e.target.value)}
                          className="px-3 py-1.5 border border-emerald-300 rounded-lg text-sm font-mono font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    </div>

                    <div className="p-5 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div>
                          <div className="text-xs font-semibold text-slate-500">
                            Recording Observation For
                          </div>
                          <div className="text-lg font-bold text-slate-900 mt-0.5">
                            Day {selectedDayKey} ·{' '}
                            {formatMonthDateShort(year, monthNumber, Number(selectedDayKey))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-right">
                            <div className="text-[10px] font-semibold text-slate-500 uppercase">
                              Rainy Day (&gt;= 2.5 mm)
                            </div>
                            <div
                              className={`text-sm font-bold mt-0.5 ${
                                currentDayParsed.isEmpty
                                  ? 'text-slate-400'
                                  : currentDayParsed.isRainyDay
                                    ? 'text-sky-700'
                                    : 'text-slate-700'
                              }`}
                            >
                              {currentDayParsed.isEmpty
                                ? 'Not Entered'
                                : currentDayParsed.isRainyDay
                                  ? 'YES (Y)'
                                  : 'NO (N)'}
                            </div>
                          </div>

                          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-right">
                            <div className="text-[10px] font-semibold text-slate-500 uppercase">
                              Cumulative Through Day {selectedDayKey}
                            </div>
                            <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                              {(monthStats.cumulativeByDay[selectedDayKey] ?? 0).toFixed(2)} mm
                            </div>
                          </div>
                        </div>
                      </div>

                      {isSelectedDaySaved && (
                        <div
                          className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                            isSelectedDayLocked
                              ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                              : 'bg-sky-50/80 border-sky-200 text-sky-900'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isSelectedDayLocked ? (
                              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : (
                              <Edit2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            )}
                            <span className="font-semibold">
                              {isSelectedDayLocked
                                ? `Saved record locked (${formatSavedDaySummary(savedDayEntry)}) — click Edit to unlock via CAPTCHA.`
                                : `Editing unlocked for Day ${selectedDayKey}. Click Update Day to save or Cancel to re-lock.`}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSelectedDayLocked ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    requestUnlockSavedDay(selectedDayKey, monthName, savedDayEntry)
                                  }
                                  className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
                                  title="Unlock saved record for editing (Arithmetic CAPTCHA protected)"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>Edit</span>
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                                <button
                                  type="button"
                                  onClick={requestDeleteSavedDay}
                                  className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
                                  title="Delete saved daily record (Arithmetic CAPTCHA protected)"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => cancelUnlockSavedDay(selectedDayKey)}
                                className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[11px] font-semibold inline-flex items-center gap-1 transition"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Cancel &amp; Lock</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        <div className="md:col-span-3">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Observation Time
                          </label>
                          <input
                            type="text"
                            value={currentDayEntry.observationTime}
                            onChange={(e) =>
                              updateDayField(selectedDayKey, 'observationTime', e.target.value)
                            }
                            disabled={isSelectedDayLocked}
                            placeholder="08:30 AM"
                            className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                              isSelectedDayLocked ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                            }`}
                          />
                        </div>

                        <div className="md:col-span-4">
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-semibold text-slate-700">
                              Rainfall (in mm) <span className="text-red-500">*</span>
                            </label>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSelectedDayLocked}
                                onClick={() => updateDayField(selectedDayKey, 'rainfallMm', '0.0')}
                                className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 rounded border border-slate-200"
                              >
                                0.0 (No Rain)
                              </button>
                              <button
                                type="button"
                                disabled={isSelectedDayLocked}
                                onClick={() => updateDayField(selectedDayKey, 'rainfallMm', 'Tr')}
                                className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-sky-50 hover:bg-sky-100 disabled:opacity-50 disabled:cursor-not-allowed text-sky-700 rounded border border-sky-200"
                              >
                                Tr (&lt;0.1mm)
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={currentDayEntry.rainfallMm}
                            onChange={(e) =>
                              updateDayField(selectedDayKey, 'rainfallMm', e.target.value)
                            }
                            disabled={isSelectedDayLocked}
                            placeholder="e.g. 0.0, 14.5 or Tr"
                            className={`w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                              isSelectedDayLocked
                                ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                : 'bg-white text-slate-900'
                            }`}
                            required={!isSelectedDayLocked}
                          />
                        </div>

                        <div className="md:col-span-5">
                          {(() => {
                            const parsedDur = parseRainDurationRange(currentDayEntry.duration);
                            const isOvernight =
                              Boolean(parsedDur.start && parsedDur.end) &&
                              parsedDur.end < parsedDur.start;
                            return (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="block text-xs font-semibold text-slate-700">
                                    Rain Start – End Time / Duration
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    {parsedDur.durationLabel && !parsedDur.isCustomLegacy && (
                                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-sky-50 text-sky-700 border border-sky-200">
                                        {parsedDur.durationLabel}
                                        {isOvernight ? ' (overnight)' : ''}
                                      </span>
                                    )}
                                    {(currentDayEntry.duration || '').trim() !== '' &&
                                      !isSelectedDayLocked && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateDayField(selectedDayKey, 'duration', '')
                                          }
                                          className="text-[10px] font-semibold text-slate-500 hover:text-rose-600"
                                          title="Clear rain start/end time"
                                        >
                                          Clear
                                        </button>
                                      )}
                                  </div>
                                </div>
                                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                                  <div className="relative">
                                    <span className="sr-only">Rain Start Time</span>
                                    <input
                                      type="time"
                                      aria-label="Rain Start Time"
                                      disabled={isSelectedDayLocked}
                                      value={parsedDur.start}
                                      onChange={(e) =>
                                        updateDayField(
                                          selectedDayKey,
                                          'duration',
                                          formatRainDurationRange(e.target.value, parsedDur.end)
                                        )
                                      }
                                      className={`w-full px-2.5 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                                        isSelectedDayLocked
                                          ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                          : 'bg-white'
                                      }`}
                                    />
                                  </div>
                                  <span className="text-slate-400 font-bold text-xs">–</span>
                                  <div className="relative">
                                    <span className="sr-only">Rain End Time</span>
                                    <input
                                      type="time"
                                      aria-label="Rain End Time"
                                      disabled={isSelectedDayLocked}
                                      value={parsedDur.end}
                                      onChange={(e) =>
                                        updateDayField(
                                          selectedDayKey,
                                          'duration',
                                          formatRainDurationRange(parsedDur.start, e.target.value)
                                        )
                                      }
                                      className={`w-full px-2.5 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                                        isSelectedDayLocked
                                          ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                          : 'bg-white'
                                      }`}
                                    />
                                  </div>
                                </div>
                                {parsedDur.isCustomLegacy && (
                                  <p className="text-[11px] text-slate-500">
                                    Saved value:{' '}
                                    <span className="font-mono font-medium text-slate-700">
                                      {parsedDur.durationLabel}
                                    </span>{' '}
                                    (select Start &amp; End times to replace)
                                  </p>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        <div className={`md:col-span-5 ${isSelectedDayLocked ? 'opacity-60 pointer-events-none' : ''}`}>
                          <ManagedDropdown
                            fieldKey="rainfall_weather_remarks"
                            label="Quick Weather Intensity Preset"
                            value={
                              DEFAULT_WEATHER_REMARKS.includes(currentDayEntry.remarks)
                                ? currentDayEntry.remarks
                                : ''
                            }
                            onChange={(val) => {
                              if (val && !isSelectedDayLocked) {
                                updateDayField(selectedDayKey, 'remarks', val);
                              }
                            }}
                            defaultOptions={DEFAULT_WEATHER_REMARKS}
                            placeholder="-- Select Weather Intensity --"
                            accentRingClass="focus:ring-sky-500"
                          />
                        </div>

                        <div className="md:col-span-7">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Weather Intensity &amp; Field Remarks (Drizzle / Heavy / Hail / Overflow)
                          </label>
                          <input
                            type="text"
                            disabled={isSelectedDayLocked}
                            value={currentDayEntry.remarks}
                            onChange={(e) =>
                              updateDayField(selectedDayKey, 'remarks', e.target.value)
                            }
                            placeholder="Enter field weather observations or remarks..."
                            className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                              isSelectedDayLocked
                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                : 'bg-white'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setEntryMode('monthly')}
                          className="text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline"
                        >
                          Switch to Full Month Sheet ({monthName} {year}) &rarr;
                        </button>
                        <div className="flex flex-wrap items-center gap-2">
                          {isSelectedDaySaved && (
                            <button
                              type="button"
                              onClick={requestDeleteSavedDay}
                              className="px-3.5 py-2 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                              title="Delete saved daily entry (Arithmetic CAPTCHA protected)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Day {selectedDayKey}</span>
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          )}
                          {isSelectedDayLocked ? (
                            <button
                              type="button"
                              onClick={() =>
                                requestUnlockSavedDay(selectedDayKey, monthName, savedDayEntry)
                              }
                              className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                              title="Unlock saved day for editing (Arithmetic CAPTCHA protected)"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>
                                Edit Day {selectedDayKey} ({monthName.slice(0, 3)} {year})
                              </span>
                              <CaptchaLockIndicator size="sm" />
                            </button>
                          ) : (
                            <>
                              {isSelectedDaySaved && (
                                <button
                                  type="button"
                                  onClick={() => cancelUnlockSavedDay(selectedDayKey)}
                                  className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={requestClearSelectedDay}
                                className="px-3.5 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                                title={
                                  isSelectedDaySaved
                                    ? 'Clear saved date fields (Arithmetic CAPTCHA protected)'
                                    : 'Clear date fields'
                                }
                              >
                                <span>Clear Date</span>
                                {isSelectedDaySaved && <CaptchaLockIndicator size="xs" />}
                              </button>
                              <button
                                type="submit"
                                className="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                                title={
                                  isSelectedDaySaved
                                    ? 'Save updated day observation'
                                    : 'Save daily observation'
                                }
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>
                                  {isSelectedDaySaved ? 'Update' : 'Save'} Day {selectedDayKey} (
                                  {monthName.slice(0, 3)} {year})
                                </span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Quick Calendar Strip of All Days in This Month */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-bold text-slate-800">
                        {village} — {monthName} {year} Daily Status (Click any date to fill or edit)
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {monthStats.recordedDaysCount}/{daysInMonth} days recorded ·{' '}
                        {monthStats.totalRainfallMm.toFixed(1)} mm total
                      </span>
                    </div>
                    <div className="grid grid-cols-7 sm:grid-cols-11 gap-1.5">
                      {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                        const k = pad2(d);
                        const ent = entries[k];
                        const p = parseRainfallValue(ent?.rainfallMm);
                        const savedEnt = matchedMonthlyRecord?.rainfallData?.entries?.[k];
                        const isSavedDay = isDayEntryFilled(savedEnt);
                        const isSelected = d === Number(selectedDayKey);
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setSelectedDay(d)}
                            title={
                              isSavedDay
                                ? `Saved: ${formatSavedDaySummary(savedEnt)} (click to view/unlock)`
                                : 'No saved entry yet'
                            }
                            className={`p-1.5 rounded-lg border text-center transition ${
                              isSelected
                                ? 'bg-slate-900 text-white border-slate-900'
                                : p.isRainyDay
                                  ? 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
                                  : !p.isEmpty || isSavedDay
                                    ? 'bg-emerald-50/70 text-emerald-900 border-emerald-200 hover:bg-emerald-100/70'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="text-[10px] font-bold font-mono inline-flex items-center justify-center gap-0.5">
                              <span>{k}</span>
                              {isSavedDay && (
                                <Lock
                                  className={`w-2.5 h-2.5 ${
                                    isSelected ? 'text-amber-300' : 'text-amber-600'
                                  }`}
                                />
                              )}
                            </div>
                            <div
                              className={`text-[10px] font-mono tabular-nums truncate ${
                                isSelected ? 'text-sky-300' : 'text-slate-500'
                              }`}
                            >
                              {p.isEmpty
                                ? isSavedDay
                                  ? 'Log'
                                  : '—'
                                : p.isTrace
                                  ? 'Tr'
                                  : `${p.numeric}`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </form>
              )}

              {/* MODE 2: FULL MONTH SHEET (DAY 01 – 28/29/30/31) */}
              {entryMode === 'monthly' && (
                <form onSubmit={handleSaveFullMonth} className="space-y-6">
                  {/* Section 2: Daily Rainfall Observation Register */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-[#E1F3D8] border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                          Section 2: Daily Rainfall Observation Register — {village} ({monthName}{' '}
                          {year})
                        </h3>
                        <p className="text-[11px] text-slate-700 mt-0.5">
                          Enter numeric mm (e.g. 0.0, 12.4) or Tr for Trace (&lt;0.1 mm). Rainy Day
                          (Y/N) and Cumulative Monthly (mm) calculate automatically.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleFillDryDaysZero}
                          className="px-2.5 py-1.5 bg-white/85 hover:bg-white text-slate-800 border border-emerald-300 rounded-lg text-xs font-semibold transition"
                        >
                          Fill Empty Days as 0.0
                        </button>
                        <button
                          type="button"
                          onClick={handleClearMonthEntries}
                          className="px-2.5 py-1.5 bg-white/85 hover:bg-rose-50 text-rose-700 border border-emerald-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                          title={
                            matchedMonthlyRecord
                              ? 'Reset saved month fields (Arithmetic CAPTCHA protected)'
                              : 'Reset month fields'
                          }
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset Month</span>
                          {matchedMonthlyRecord && <CaptchaLockIndicator size="xs" />}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportCurrentMonthCSV}
                          className="px-2.5 py-1.5 bg-white/85 hover:bg-white text-slate-800 border border-emerald-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                          title={`Export date-wise daily rainfall CSV for ${monthName} ${year}`}
                        >
                          <Download className="w-3 h-3" />
                          <span>Month Date-Wise CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleExportFullYearDateWiseCSV}
                          className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white border border-emerald-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition"
                          title={`Export date-wise daily rainfall CSV for full year ${year}`}
                        >
                          <Download className="w-3 h-3" />
                          <span>Full Year Date-Wise CSV</span>
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                            <th className="px-3 py-2.5 text-left font-bold w-24">Date (Day)</th>
                            <th className="px-2.5 py-2.5 text-left font-bold w-28">
                              Observation Time
                            </th>
                            <th className="px-2.5 py-2.5 text-left font-bold w-32">
                              Rainfall (in mm)
                            </th>
                            <th className="px-2.5 py-2.5 text-center font-bold w-28">
                              Rainy Day? (&gt;= 2.5 mm)
                            </th>
                            <th className="px-3 py-2.5 text-right font-bold w-32">
                              Cumulative Monthly (mm)
                            </th>
                            <th className="px-2.5 py-2.5 text-left font-bold min-w-[235px] w-60">
                              Rain Start – End Time / Duration
                            </th>
                            <th className="px-2.5 py-2.5 text-left font-bold">
                              Weather Intensity &amp; Field Remarks
                            </th>
                            <th className="px-2.5 py-2.5 text-center font-bold w-28 whitespace-nowrap">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                            const key = pad2(d);
                            const row = entries[key] || {
                              day: d,
                              observationTime: '08:30 AM',
                              rainfallMm: '',
                              duration: '',
                              remarks: '',
                            };
                            const savedEntry = matchedMonthlyRecord?.rainfallData?.entries?.[key];
                            const isSavedFilled = isDayEntryFilled(savedEntry);
                            const isRowUnlocked = Boolean(unlockedSavedDays[key]);
                            const isRowLocked = isSavedFilled && !isRowUnlocked;
                            const hasDraftData = !isSavedFilled && isDayEntryFilled(row);
                            const parsed = parseRainfallValue(row.rainfallMm);
                            const cumulative = monthStats.cumulativeByDay[key] ?? 0;

                            return (
                              <tr
                                key={key}
                                className={
                                  isSavedFilled && isRowUnlocked
                                    ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                    : parsed.isRainyDay
                                      ? 'bg-sky-50/40 hover:bg-sky-50/80'
                                      : isSavedFilled
                                        ? 'bg-emerald-50/25 hover:bg-emerald-50/50'
                                        : 'hover:bg-slate-50/70'
                                }
                              >
                                <td className="px-3 py-1.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <span>{key}</span>
                                    <span className="font-sans font-normal text-slate-400">
                                      {monthName.slice(0, 3)}
                                    </span>
                                    {isRowLocked && (
                                      <span title="Saved record locked — click Edit to unlock via CAPTCHA">
                                        <Lock className="w-3 h-3 text-amber-600" />
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-2 py-1">
                                  <input
                                    type="text"
                                    disabled={isRowLocked}
                                    value={row.observationTime}
                                    onChange={(e) =>
                                      updateDayField(key, 'observationTime', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 border border-slate-200 rounded font-mono text-xs focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                                      isRowLocked
                                        ? 'bg-slate-100/90 text-slate-600 cursor-not-allowed'
                                        : 'bg-white'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1">
                                  <input
                                    type="text"
                                    disabled={isRowLocked}
                                    value={row.rainfallMm}
                                    onChange={(e) =>
                                      updateDayField(key, 'rainfallMm', e.target.value)
                                    }
                                    placeholder="0.0 / Tr"
                                    className={`w-full px-2 py-1 border border-slate-300 rounded font-mono font-semibold text-xs focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                                      isRowLocked
                                        ? 'bg-slate-100/90 text-slate-700 cursor-not-allowed'
                                        : 'bg-white text-slate-900'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1 text-center font-mono font-bold">
                                  {parsed.isEmpty ? (
                                    <span className="text-slate-300">—</span>
                                  ) : parsed.isRainyDay ? (
                                    <span className="text-sky-700">Y</span>
                                  ) : (
                                    <span className="text-slate-500">N</span>
                                  )}
                                </td>
                                <td className="px-3 py-1.5 text-right font-mono tabular-nums font-semibold text-slate-800">
                                  {cumulative.toFixed(2)}
                                </td>
                                <td className="px-2 py-1 min-w-[235px]">
                                  {(() => {
                                    const parsedDur = parseRainDurationRange(row.duration);
                                    return (
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-1">
                                          <input
                                            type="time"
                                            disabled={isRowLocked}
                                            aria-label={`Day ${key} rain start time`}
                                            value={parsedDur.start}
                                            onChange={(e) =>
                                              updateDayField(
                                                key,
                                                'duration',
                                                formatRainDurationRange(
                                                  e.target.value,
                                                  parsedDur.end
                                                )
                                              )
                                            }
                                            className={`w-[102px] px-1.5 py-1 border border-slate-200 rounded font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                                              isRowLocked
                                                ? 'bg-slate-100/90 text-slate-600 cursor-not-allowed'
                                                : 'bg-white'
                                            }`}
                                          />
                                          <span className="text-slate-400 text-[11px] font-bold">
                                            –
                                          </span>
                                          <input
                                            type="time"
                                            disabled={isRowLocked}
                                            aria-label={`Day ${key} rain end time`}
                                            value={parsedDur.end}
                                            onChange={(e) =>
                                              updateDayField(
                                                key,
                                                'duration',
                                                formatRainDurationRange(
                                                  parsedDur.start,
                                                  e.target.value
                                                )
                                              )
                                            }
                                            className={`w-[102px] px-1.5 py-1 border border-slate-200 rounded font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                                              isRowLocked
                                                ? 'bg-slate-100/90 text-slate-600 cursor-not-allowed'
                                                : 'bg-white'
                                            }`}
                                          />
                                          {(row.duration || '').trim() !== '' && !isRowLocked && (
                                            <button
                                              type="button"
                                              onClick={() => updateDayField(key, 'duration', '')}
                                              className="p-0.5 text-slate-400 hover:text-rose-600 rounded shrink-0"
                                              title="Clear time range"
                                              aria-label={`Clear Day ${key} rain time`}
                                            >
                                              <X className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                        {parsedDur.durationLabel && (
                                          <div className="text-[10px] font-mono text-sky-700 leading-tight pl-0.5">
                                            {parsedDur.isCustomLegacy
                                              ? `Saved: ${parsedDur.durationLabel}`
                                              : `Duration: ${parsedDur.durationLabel}${
                                                  parsedDur.start &&
                                                  parsedDur.end &&
                                                  parsedDur.end < parsedDur.start
                                                    ? ' (overnight)'
                                                    : ''
                                                }`}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td className="px-2 py-1">
                                  <input
                                    type="text"
                                    disabled={isRowLocked}
                                    value={row.remarks}
                                    onChange={(e) =>
                                      updateDayField(key, 'remarks', e.target.value)
                                    }
                                    placeholder="Drizzle / Heavy / Hail / Overflow"
                                    className={`w-full px-2 py-1 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                                      isRowLocked
                                        ? 'bg-slate-100/90 text-slate-600 cursor-not-allowed'
                                        : 'bg-white'
                                    }`}
                                  />
                                </td>
                                <td className="px-2 py-1 text-center whitespace-nowrap">
                                  {isSavedFilled && isRowLocked ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          requestUnlockSavedDay(key, monthName, savedEntry)
                                        }
                                        className="px-1.5 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700 inline-flex items-center gap-0.5 transition"
                                        title={`Edit Day ${key} record (Arithmetic CAPTCHA protected)`}
                                        aria-label={`Edit saved record for ${key} ${monthName}`}
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                        <CaptchaLockIndicator size="xs" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!matchedMonthlyRecord) return;
                                          requestDeleteSavedDayForMonth(
                                            matchedMonthlyRecord,
                                            monthName,
                                            daysInMonth,
                                            monthNumber,
                                            key,
                                            savedEntry
                                          );
                                        }}
                                        className="px-1.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-0.5 transition"
                                        title={`Delete Day ${key} record (Arithmetic CAPTCHA protected)`}
                                        aria-label={`Delete saved record for ${key} ${monthName}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <CaptchaLockIndicator size="xs" />
                                      </button>
                                    </div>
                                  ) : isSavedFilled && isRowUnlocked ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => saveSingleDayByKey(key, true)}
                                        className="p-1 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition"
                                        title={`Save Day ${key} changes and re-lock`}
                                        aria-label={`Save changes for ${key} ${monthName}`}
                                      >
                                        <Save className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => cancelUnlockSavedDay(key)}
                                        className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition"
                                        title={`Cancel changes and re-lock Day ${key}`}
                                        aria-label={`Cancel edit for ${key} ${monthName}`}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!matchedMonthlyRecord) return;
                                          requestDeleteSavedDayForMonth(
                                            matchedMonthlyRecord,
                                            monthName,
                                            daysInMonth,
                                            monthNumber,
                                            key,
                                            savedEntry
                                          );
                                        }}
                                        className="px-1 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-0.5 transition"
                                        title={`Delete Day ${key} record (Arithmetic CAPTCHA protected)`}
                                        aria-label={`Delete saved record for ${key} ${monthName}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <CaptchaLockIndicator size="xs" />
                                      </button>
                                    </div>
                                  ) : hasDraftData ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateDayField(key, 'rainfallMm', '');
                                        updateDayField(key, 'duration', '');
                                        updateDayField(key, 'remarks', '');
                                      }}
                                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                      title={`Clear unsaved draft for Day ${key}`}
                                      aria-label={`Clear unsaved draft for ${key} ${monthName}`}
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-900 text-white font-bold">
                            <td colSpan={2} className="px-3 py-2.5">
                              TOTAL ({monthName} {year})
                            </td>
                            <td className="px-2.5 py-2.5 font-mono tabular-nums text-sky-300">
                              {monthStats.totalRainfallMm.toFixed(2)} mm
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono tabular-nums">
                              {monthStats.totalRainyDays} Y
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-sky-300">
                              {monthStats.totalRainfallMm.toFixed(2)} mm
                            </td>
                            <td colSpan={3} className="px-3 py-2.5 text-slate-300 font-medium">
                              Monthly Summary Verified ({monthStats.recordedDaysCount}/{daysInMonth}{' '}
                              days recorded)
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Section 3: Monthly Summary & Verification */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Section 3: Monthly Summary &amp; Verification
                      </h3>
                    </div>

                    <div className="p-4 bg-white space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Total Monthly Rainfall (mm)
                          </div>
                          <div className="text-lg font-bold font-mono tabular-nums text-sky-700 mt-0.5">
                            {monthStats.totalRainfallMm.toFixed(2)} mm
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-white border border-slate-200">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Normal / Long-Period Avg. Rainfall (mm)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={normalRainfallMm}
                            onChange={(e) => setNormalRainfallMm(e.target.value)}
                            placeholder="Enter normal mm (optional)"
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Departure from Normal (%)
                          </div>
                          <div
                            className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                              monthStats.departureFromNormalPct === null
                                ? 'text-slate-400'
                                : monthStats.departureFromNormalPct >= 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {monthStats.departureFromNormalPct !== null
                              ? `${monthStats.departureFromNormalPct > 0 ? '+' : ''}${monthStats.departureFromNormalPct}%`
                              : '—'}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Total Rainy Days (&gt;= 2.5 mm)
                          </div>
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                            {monthStats.totalRainyDays}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Total Dry Days (0.0 mm or Trace)
                          </div>
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                            {monthStats.totalDryDays}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Highest 24-Hr Rainfall (mm) &amp; Date
                          </div>
                          <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-1">
                            {monthStats.highest24HrRainfallMm.toFixed(2)} mm{' '}
                            <span className="font-sans font-normal text-slate-500">
                              ({monthStats.highest24HrDate || 'No rain logged'})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Observer Signature &amp; Date
                          </label>
                          <input
                            type="text"
                            value={observerSignatureDate}
                            onChange={(e) => setObserverSignatureDate(e.target.value)}
                            placeholder="Observer name & verification date"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Verified By (Block / MIS Officer) &amp; Date
                          </label>
                          <input
                            type="text"
                            value={verifiedByDate}
                            onChange={(e) => setVerifiedByDate(e.target.value)}
                            placeholder="Block / MIS Officer name & date"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Save Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="text-xs text-slate-500">
                      Saving writes directly to Cloud Database under{' '}
                      <span className="font-semibold text-slate-700">
                        {village} · {monthName} {year}
                      </span>
                      .
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {matchedMonthlyRecord && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRegister(matchedMonthlyRecord)}
                          className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 transition"
                          title="Delete saved monthly register (Arithmetic CAPTCHA protected)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete {monthName} {year} Register</span>
                          <CaptchaLockIndicator size="xs" />
                        </button>
                      )}
                      <button
                        type="submit"
                        className="px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 transition"
                        title={
                          hasUnapprovedSavedDayEdits
                            ? 'Overwrite saved daily records (Arithmetic CAPTCHA protected)'
                            : matchedMonthlyRecord
                              ? 'Save new entries / updates to monthly register'
                              : 'Save monthly register'
                        }
                      >
                        <Save className="w-4 h-4" />
                        <span>
                          {matchedMonthlyRecord
                            ? `Update ${monthName} ${year} Register`
                            : `Save ${monthName} ${year} Register`}
                        </span>
                        {hasUnapprovedSavedDayEdits && <CaptchaLockIndicator size="sm" />}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* MODE 3: FULL YEAR STACKED MONTHLY VIEW (ALL 12 MONTHS ONE BELOW ANOTHER) */}
          {entryMode === 'yearly' && (
            <div className="p-6 space-y-5">
              {/* Full-Year View Header & Annual Total Strip */}
              <div className="rounded-xl bg-[#E1F3D8] text-slate-900 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Full-Year Stacked Monthly Registers (Jan – Dec {year})
                  </div>
                  <h3 className="text-lg font-bold mt-0.5 text-slate-900">
                    {village} — All 12 Months Rainfall Forms ({year})
                  </h3>
                  <p className="text-xs text-slate-700 mt-1">
                    Annual Total:{' '}
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {annualSummary.totalRainfallMm.toFixed(2)} mm
                    </span>{' '}
                    · Rainy Days:{' '}
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {annualSummary.totalRainyDays}
                    </span>{' '}
                    · Dry/Tr Days:{' '}
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {annualSummary.totalDryDays}
                    </span>{' '}
                    · Peak 24-Hr:{' '}
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {annualSummary.highest24HrMm.toFixed(1)} mm ({annualSummary.highest24HrDate})
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setYearlyShowOnlyWithData((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      yearlyShowOnlyWithData
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white/85 hover:bg-white text-slate-800 border-emerald-300'
                    }`}
                  >
                    {yearlyShowOnlyWithData ? 'Showing Filled Months' : 'All 12 Months'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllYearMonthsCollapsed(false)}
                    className="px-2.5 py-1.5 bg-white/85 hover:bg-white text-slate-800 border border-emerald-300 rounded-lg text-xs font-semibold transition"
                  >
                    Expand All
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllYearMonthsCollapsed(true)}
                    className="px-2.5 py-1.5 bg-white/85 hover:bg-white text-slate-800 border border-emerald-300 rounded-lg text-xs font-semibold transition"
                  >
                    Collapse All
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFullYearDateWiseCSV}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white border border-emerald-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    title="Export date-wise daily rainfall CSV for all 12 months"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Full Year Date-Wise CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAnnualCSV}
                    className="px-2.5 py-1.5 bg-white/85 hover:bg-white text-slate-800 border border-emerald-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    title="Export monthly summary CSV for the year"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Year Summary CSV</span>
                  </button>
                </div>
              </div>

              {/* 12 Monthly Forms Stacked Vertically One Below Another */}
              <div className="space-y-4">
                {yearlyMonthsData
                  .filter((m) => (!yearlyShowOnlyWithData ? true : m.hasData))
                  .map((m) => {
                    const isCollapsed = Boolean(collapsedYearMonths[m.monthNumber]);
                    return (
                      <div
                        key={m.monthNumber}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                      >
                        {/* Month Form Header */}
                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleYearMonthCollapse(m.monthNumber)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-600"
                              title={isCollapsed ? 'Expand month form' : 'Collapse month form'}
                            >
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronUp className="w-4 h-4" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-slate-900">
                                {pad2(m.monthNumber)}. {m.monthName} {year} — {village}
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                {m.record?.stationId
                                  ? `Station: ${m.record.stationId} · `
                                  : ''}
                                {m.record?.observerName
                                  ? `Observer: ${m.record.observerName} · `
                                  : ''}
                                {m.stats.recordedDaysCount}/{m.daysCount} days recorded
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                              <span className="font-bold text-sky-700">
                                {m.stats.totalRainfallMm.toFixed(2)} mm
                              </span>
                              <span className="text-slate-500">
                                {m.stats.totalRainyDays} Rainy
                              </span>
                              <span className="text-slate-500">{m.stats.totalDryDays} Dry</span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openMonthForEdit(m.monthNumber, 'daily')}
                                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded text-[11px] font-semibold transition"
                              >
                                Daily Entry
                              </button>
                              <button
                                type="button"
                                onClick={() => openMonthForEdit(m.monthNumber, 'monthly')}
                                className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded text-[11px] font-semibold transition"
                              >
                                {m.hasData ? 'Edit Month' : 'Fill Month'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Stacked Full Daily Register Table for This Month */}
                        {!isCollapsed && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-slate-100/80 text-slate-600 border-b border-slate-200">
                                  <th className="px-3 py-2 text-left font-semibold w-24">Date</th>
                                  <th className="px-2.5 py-2 text-left font-semibold w-24">Time</th>
                                  <th className="px-2.5 py-2 text-right font-semibold w-28">
                                    Rainfall (mm)
                                  </th>
                                  <th className="px-2.5 py-2 text-center font-semibold w-24">
                                    Rainy Day
                                  </th>
                                  <th className="px-3 py-2 text-right font-semibold w-28">
                                    Cumulative (mm)
                                  </th>
                                  <th className="px-2.5 py-2 text-left font-semibold w-40">
                                    Start – End / Duration
                                  </th>
                                  <th className="px-2.5 py-2 text-left font-semibold">
                                    Weather Intensity &amp; Field Remarks
                                  </th>
                                  <th className="px-2.5 py-2 text-center font-semibold w-24">
                                    Actions
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {Array.from({ length: m.daysCount }, (_, i) => i + 1).map((d) => {
                                  const k = pad2(d);
                                  const ent = m.entries[k];
                                  const savedYearEnt = m.record?.rainfallData?.entries?.[k];
                                  const isSavedFilledRow = Boolean(
                                    m.record && isDayEntryFilled(savedYearEnt)
                                  );
                                  const p = parseRainfallValue(ent?.rainfallMm);
                                  const cum = m.stats.cumulativeByDay[k] ?? 0;
                                  return (
                                    <tr
                                      key={k}
                                      className={
                                        p.isRainyDay
                                          ? 'bg-sky-50/40'
                                          : isSavedFilledRow
                                            ? 'bg-emerald-50/25'
                                            : undefined
                                      }
                                    >
                                      <td className="px-3 py-1 font-mono text-slate-700 whitespace-nowrap">
                                        {k} {m.monthName.slice(0, 3)}
                                      </td>
                                      <td className="px-2.5 py-1 font-mono text-slate-500">
                                        {ent?.observationTime || '08:30 AM'}
                                      </td>
                                      <td className="px-2.5 py-1 text-right font-mono tabular-nums font-semibold text-slate-900">
                                        {p.isEmpty ? '—' : ent.rainfallMm}
                                      </td>
                                      <td className="px-2.5 py-1 text-center font-mono font-bold">
                                        {p.isEmpty ? (
                                          <span className="text-slate-300">—</span>
                                        ) : p.isRainyDay ? (
                                          <span className="text-sky-700">Y</span>
                                        ) : (
                                          <span className="text-slate-400">N</span>
                                        )}
                                      </td>
                                      <td className="px-3 py-1 text-right font-mono tabular-nums text-slate-700">
                                        {cum.toFixed(2)}
                                      </td>
                                      <td className="px-2.5 py-1 text-slate-600">
                                        {ent?.duration || '—'}
                                      </td>
                                      <td className="px-2.5 py-1 text-slate-600">
                                        {ent?.remarks || '—'}
                                      </td>
                                      <td className="px-2 py-1 text-center whitespace-nowrap">
                                        {isSavedFilledRow ? (
                                          <div className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                requestUnlockSavedDay(
                                                  k,
                                                  m.monthName,
                                                  savedYearEnt,
                                                  () => {
                                                    setPendingAutoUnlockDay(k);
                                                    setMonthNumber(m.monthNumber);
                                                    setSelectedDay(d);
                                                    setEntryMode('daily');
                                                    onShowEntryForm?.();
                                                  }
                                                )
                                              }
                                              className="px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700 inline-flex items-center gap-0.5 transition"
                                              title={`Edit ${k} ${m.monthName} (Arithmetic CAPTCHA protected)`}
                                              aria-label={`Edit saved record for ${k} ${m.monthName}`}
                                            >
                                              <Edit2 className="w-3 h-3" />
                                              <CaptchaLockIndicator size="xs" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (!m.record) return;
                                                requestDeleteSavedDayForMonth(
                                                  m.record,
                                                  m.monthName,
                                                  m.daysCount,
                                                  m.monthNumber,
                                                  k,
                                                  savedYearEnt
                                                );
                                              }}
                                              className="px-1.5 py-0.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-0.5 transition"
                                              title={`Delete ${k} ${m.monthName} (Arithmetic CAPTCHA protected)`}
                                              aria-label={`Delete saved record for ${k} ${m.monthName}`}
                                            >
                                              <Trash2 className="w-3 h-3" />
                                              <CaptchaLockIndicator size="xs" />
                                            </button>
                                          </div>
                                        ) : (
                                          <span className="text-slate-300">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                              <tfoot>
                                <tr className="bg-slate-100 font-bold text-slate-800 border-t border-slate-200">
                                  <td colSpan={2} className="px-3 py-2">
                                    MONTH TOTAL ({m.monthName} {year})
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-sky-800">
                                    {m.stats.totalRainfallMm.toFixed(2)} mm
                                  </td>
                                  <td className="px-2.5 py-2 text-center font-mono tabular-nums">
                                    {m.stats.totalRainyDays} Y
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                                    {m.stats.totalRainfallMm.toFixed(2)} mm
                                  </td>
                                  <td colSpan={3} className="px-2.5 py-2 font-normal text-slate-600">
                                    Highest 24-Hr:{' '}
                                    <span className="font-mono font-semibold text-slate-900">
                                      {m.stats.highest24HrRainfallMm.toFixed(2)} mm
                                    </span>{' '}
                                    {m.stats.highest24HrDate ? `(${m.stats.highest24HrDate})` : ''}
                                    {m.stats.departureFromNormalPct !== null
                                      ? ` · Departure: ${
                                          m.stats.departureFromNormalPct > 0 ? '+' : ''
                                        }${m.stats.departureFromNormalPct}%`
                                      : ''}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}

                {yearlyShowOnlyWithData &&
                  yearlyMonthsData.every((m) => !m.hasData) && (
                    <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                      No monthly rainfall data saved yet for{' '}
                      <span className="font-semibold text-slate-700">
                        {village} ({year})
                      </span>
                      . Switch to &ldquo;All 12 Months&rdquo; or use Daily / Full Month Entry to
                      record observations.
                    </div>
                  )}
              </div>
            </div>
          )}
          </>
          )}
        </div>
      )}

      {/* Saved Monthly Rainfall Registers Summary Table */}
      {!hideSummaryTable && !showStationSetupPage && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Saved Monthly Rainfall Registers ({filteredSavedRecords.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any village register to view full daily readings, edit, or export CSV.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="Search village, station, observer..."
                    className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <select
                value={tableVillageFilter}
                onChange={(e) => setTableVillageFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-medium text-slate-700"
              >
                <option value="ALL">All Villages</option>
                {villageList.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              <select
                value={tableYearFilter}
                onChange={(e) => setTableYearFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-medium text-slate-700"
              >
                <option value="ALL">All Years</option>
                {availableTableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportFilteredRegistersDateWiseCSV}
                disabled={filteredSavedRecords.length === 0}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                title="Export date-wise daily rainfall CSV for all filtered saved registers"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Date-Wise CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onExportCSV(
                    filteredSavedRecords.map((r) => ({
                      Village: r.village,
                      VillageCode: r.villageCode,
                      GramPanchayat: r.gramPanchayat,
                      Cluster: r.cluster,
                      StationID: r.stationId,
                      GaugeType: r.gaugeType,
                      Year: formatYearFY(r.year),
                      Month: r.month,
                      TotalMonthlyRainfallMm: r.totalMonthlyRainfallMm,
                      NormalRainfallMm: r.normalRainfallMm ?? '',
                      DeparturePct: r.departureFromNormalPct ?? '',
                      TotalRainyDays: r.totalRainyDays,
                      TotalDryDays: r.totalDryDays,
                      Highest24HrRainfallMm: r.highest24HrRainfallMm,
                      Highest24HrDate: r.highest24HrDate,
                      Observer: r.observerName,
                      Mobile: r.observerMobile,
                    })),
                    'Form11_Monthly_Summary_Rainfall_Registers'
                  )
                }
                disabled={filteredSavedRecords.length === 0}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition"
                title="Export monthly summary rows CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Summary CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="px-4 py-2.5 text-left font-semibold">Month &amp; Year</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Village</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Station / Gauge</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Observer</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Total Rain (mm)</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Rainy Days</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Dry / Tr Days</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Peak 24-Hr (mm)</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSavedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                      No monthly rainfall registers saved yet for the selected filter.
                    </td>
                  </tr>
                ) : (
                  filteredSavedRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                        {formatMonthYearFY(rec.monthYear, rec.month, rec.year)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{rec.village}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <span className="font-mono">{rec.stationId || '—'}</span>
                        <span className="text-slate-400 ml-1.5">({rec.gaugeType})</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{rec.observerName || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-sky-700">
                        {Number(rec.totalMonthlyRainfallMm || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {rec.totalRainyDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {rec.totalDryDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {Number(rec.highest24HrRainfallMm || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                            title="View full record"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportSavedRecordDateWiseCSV(rec)}
                            className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded"
                            title={`Export date-wise CSV for ${rec.village} (${formatMonthYearFY(rec.monthYear, rec.month, rec.year)})`}
                            aria-label={`Export date-wise CSV for ${rec.village} ${formatMonthYearFY(rec.monthYear, rec.month, rec.year)}`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVillage(rec.village);
                              setYear(formatYearFY(rec.year) || defaultYear);
                              setMonthNumber(rec.monthNumber || 1);
                              setEntryMode('monthly');
                              onShowEntryForm?.();
                            }}
                            className="p-1.5 text-sky-600 hover:text-sky-800 hover:bg-sky-50 rounded"
                            title="Open & Edit monthly register"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteRegister(rec)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                            title="Delete register (Arithmetic CAPTCHA protected)"
                            aria-label={`Delete monthly rainfall register for ${rec.village} ${formatMonthYearFY(rec.monthYear, rec.month, rec.year)}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <CaptchaLockIndicator size="xs" />
                          </button>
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

      {/* View Detail Modal */}
      <RecordDetailModal
        isOpen={Boolean(viewingRecord)}
        onClose={() => setViewingRecord(null)}
        title={
          viewingRecord
            ? `Form 11: Daily Rainfall Log — ${viewingRecord.village} (${formatMonthYearFY(viewingRecord.monthYear, viewingRecord.month, viewingRecord.year)})`
            : ''
        }
        subtitle={
          viewingRecord
            ? `Station ${viewingRecord.stationId || '—'} · Total ${Number(
                viewingRecord.totalMonthlyRainfallMm || 0
              ).toFixed(2)} mm · ${viewingRecord.totalRainyDays} Rainy Days`
            : ''
        }
        record={viewingRecord}
        onEdit={
          viewingRecord
            ? () => {
                const rec = viewingRecord;
                setViewingRecord(null);
                setVillage(rec.village);
                setYear(formatYearFY(rec.year) || defaultYear);
                setMonthNumber(rec.monthNumber || 1);
                setEntryMode('monthly');
                onShowEntryForm?.();
              }
            : undefined
        }
      />

      {/* Arithmetic CAPTCHA Delete Protection for Station & Observer Setup */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(pendingDeleteSetup)}
        title="Delete Rain Gauge Station Setup"
        itemLabel={
          pendingDeleteSetup
            ? `${pendingDeleteSetup.village} — Station ${pendingDeleteSetup.stationId}`
            : ''
        }
        itemSublabel={
          pendingDeleteSetup
            ? `Observer: ${pendingDeleteSetup.observerName}${
                pendingDeleteSetup.projectName ? ` · Project: ${pendingDeleteSetup.projectName}` : ''
              }`
            : undefined
        }
        warningMessage="Deleting this one-time station setup will stop auto-filling Section 1 for future sheets in this village. Existing saved monthly rainfall logs will remain unaffected."
        confirmButtonLabel="Delete Station Setup"
        onConfirm={handleConfirmDeleteStationSetup}
        onCancel={() => setPendingDeleteSetup(null)}
      />

      {/* Arithmetic CAPTCHA Delete Protection for Saved Monthly Rainfall Register */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(pendingDeleteRegister)}
        title="Delete Monthly Rainfall Register"
        itemLabel={
          pendingDeleteRegister
            ? `${pendingDeleteRegister.village} — ${formatMonthYearFY(
                pendingDeleteRegister.monthYear,
                pendingDeleteRegister.month,
                pendingDeleteRegister.year
              )}`
            : ''
        }
        itemSublabel={
          pendingDeleteRegister
            ? `Station ${pendingDeleteRegister.stationId || '—'} · ${Number(
                pendingDeleteRegister.totalMonthlyRainfallMm || 0
              ).toFixed(2)} mm · ${pendingDeleteRegister.totalRainyDays} Rainy Days`
            : undefined
        }
        warningMessage="Deleting this monthly rainfall register will permanently remove all daily observations saved for this village and month."
        confirmButtonLabel="Delete Register"
        onConfirm={async () => {
          if (!pendingDeleteRegister) return;
          const targetId = pendingDeleteRegister.id;
          setPendingDeleteRegister(null);
          await Promise.resolve(onDelete(targetId));
        }}
        onCancel={() => setPendingDeleteRegister(null)}
      />
      {/* Arithmetic CAPTCHA Edit Protection for Station & Observer Setup */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(pendingEditSetup)}
        tone="warning"
        title="Edit Rain Gauge Station Setup"
        itemLabel={
          pendingEditSetup
            ? `${pendingEditSetup.village} — Station ${pendingEditSetup.stationId}`
            : ''
        }
        itemSublabel={
          pendingEditSetup
            ? `Observer: ${pendingEditSetup.observerName}${
                pendingEditSetup.projectName ? ` · Project: ${pendingEditSetup.projectName}` : ''
              }`
            : undefined
        }
        warningMessage="Modifying this one-time station setup will update the auto-filled Section 1 details for future rainfall sheets in this village."
        confirmButtonLabel="Proceed to Edit"
        onConfirm={() => {
          if (!pendingEditSetup) return;
          const target = pendingEditSetup;
          setPendingEditSetup(null);
          seedSetupFormFromRecord(target);
        }}
        onCancel={() => setPendingEditSetup(null)}
      />

      {/* Arithmetic CAPTCHA Protection for Daily Entry & Full Month Sheet Edit / Clear / Delete */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(pendingSheetAction)}
        tone={pendingSheetAction?.tone || 'danger'}
        title={pendingSheetAction?.title || 'Confirm Action'}
        itemLabel={pendingSheetAction?.itemLabel || ''}
        itemSublabel={pendingSheetAction?.itemSublabel}
        warningMessage={pendingSheetAction?.warningMessage}
        confirmButtonLabel={pendingSheetAction?.confirmButtonLabel || 'Confirm'}
        onConfirm={async () => {
          if (!pendingSheetAction) return;
          const action = pendingSheetAction;
          setPendingSheetAction(null);
          await Promise.resolve(action.execute());
        }}
        onCancel={() => setPendingSheetAction(null)}
      />
    </div>
  );
}
