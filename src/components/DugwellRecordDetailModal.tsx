/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Database, Droplet, Edit2, MapPin, X } from 'lucide-react';
import type {
  DugwellBaselineRow,
  DugwellMeasurementRow,
  Form12DugwellRecord,
} from '../types';
import { formatYearFY } from './FormFieldControls';
import CaptchaLockIndicator from './CaptchaLockIndicator';

interface DugwellRecordDetailModalProps {
  record: Form12DugwellRecord | null;
  isBaselineOnly: boolean;
  onClose: () => void;
  canEdit: boolean;
  onEdit?: () => void;
}

const LINING_LABELS: Record<string, string> = {
  P: 'Pucca / Lined (P)',
  K: 'Kuchha / Unlined (K)',
  R: 'Ring Well (R)',
};

const PUMPING_LABELS: Record<string, string> = {
  E: 'Electric (E)',
  D: 'Diesel (D)',
  S: 'Solar (S)',
  M: 'Manual / None (M)',
};

const MONTH_NAMES = [
  '',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getMonthFromDateTime(dateTimeStr: string | undefined): number | null {
  if (!dateTimeStr || dateTimeStr.length < 7) return null;
  const parts = dateTimeStr.slice(0, 10).split('-');
  if (parts.length < 2) return null;
  const m = Number(parts[1]);
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m : null;
}

function getSeasonLabel(month: number | null): string {
  if (!month) return '—';
  if (month === 3 || month === 4 || month === 5) return 'Pre-Monsoon';
  if (month >= 6 && month <= 9) return 'Monsoon';
  if (month === 10 || month === 11) return 'Post-Monsoon';
  return 'Winter';
}

function hasBaselineWellData(w: DugwellBaselineRow): boolean {
  return Boolean(
    w.wellCode?.trim() ||
      w.ownerName?.trim() ||
      w.gpsCoordinates?.trim() ||
      w.yearOfConst?.trim() ||
      w.wellDiameterM?.trim() ||
      w.parapetHeightM?.trim() ||
      w.totalDepthFromMpM?.trim() ||
      w.liningType ||
      w.pumpingMode
  );
}

function hasMeasurementData(m: DugwellMeasurementRow): boolean {
  return Boolean(
    m.observationDateTime?.trim() ||
      m.depthToWaterMpM?.trim() ||
      m.waterLevelBglM?.trim() ||
      m.waterColumnM?.trim() ||
      m.wellStatus?.trim() ||
      m.waterQualityRemarks?.trim()
  );
}

export const DugwellRecordDetailModal: React.FC<DugwellRecordDetailModalProps> = ({
  record,
  isBaselineOnly,
  onClose,
  canEdit,
  onEdit,
}) => {
  const [activeTab, setActiveTab] = useState<'baseline' | 'measurements'>(
    isBaselineOnly ? 'baseline' : 'measurements'
  );

  useEffect(() => {
    setActiveTab(isBaselineOnly ? 'baseline' : 'measurements');
  }, [record?.id, isBaselineOnly]);

  const baselineWells = useMemo(
    () => (record?.dugwellData?.baselineWells || []).filter(hasBaselineWellData),
    [record]
  );

  const wellLookup = useMemo(() => {
    const map = new Map<string, DugwellBaselineRow>();
    for (const w of record?.dugwellData?.baselineWells || []) {
      const code = (w.wellCode || '').trim().toUpperCase();
      if (code) map.set(code, w);
    }
    return map;
  }, [record]);

  const measurementRows = useMemo(
    () => (record?.dugwellData?.measurementLogs || []).filter(hasMeasurementData),
    [record]
  );

  if (!record) return null;

  const yearLabel = formatYearFY(record.hydrologicalYear);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-7xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-emerald-950 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-mono uppercase tracking-widest text-emerald-300">
              Form 12 · Detailed Tabular View
            </p>
            <h3 className="text-base sm:text-lg font-bold truncate mt-0.5">
              {isBaselineOnly
                ? 'Observation Dugwell Baseline Inventory'
                : 'Dugwell Water Level Measurement Log'}
            </h3>
            <p className="text-xs text-emerald-200/90 mt-0.5 truncate">
              {record.village}
              {record.villageCode ? ` (${record.villageCode})` : ''}
              {record.projectName ? ` · ${record.projectName}` : ''}
              {yearLabel ? ` · ${yearLabel}` : ' · Static Baseline Parameters'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition cursor-pointer"
                title="Edit saved record (CAPTCHA protected)"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit</span>
                <CaptchaLockIndicator size="xs" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detailed view"
              className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Project & Geography Details Strip */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-2">
              <MapPin className="w-3.5 h-3.5 text-emerald-700" />
              <span>Project &amp; Geography Hierarchy</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-2 text-xs">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Organization</span>
                <span className="font-semibold text-slate-800">{record.organizationName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Project</span>
                <span className="font-semibold text-slate-800">{record.projectName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">State</span>
                <span className="font-semibold text-slate-800">{record.stateName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">District</span>
                <span className="font-semibold text-slate-800">{record.districtName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Tehsil</span>
                <span className="font-semibold text-slate-800">{record.tehsilName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Block</span>
                <span className="font-semibold text-slate-800">{record.blockName || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Cluster</span>
                <span className="font-semibold text-slate-800">
                  {record.cluster || record.clusterName || '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Gram Panchayat</span>
                <span className="font-semibold text-slate-800">{record.gramPanchayat || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Village</span>
                <span className="font-semibold text-slate-900">
                  {record.village}
                  {record.villageCode ? ` (${record.villageCode})` : ''}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Watershed</span>
                <span className="font-semibold text-slate-800">{record.watershedName || '—'}</span>
              </div>
            </div>
            {!isBaselineOnly && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs mt-3 pt-2.5 border-t border-slate-200">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Hydrological Year</span>
                  <span className="font-mono font-bold text-slate-900">{yearLabel || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Frequency</span>
                  <span className="font-semibold text-slate-800">{record.monitoringFrequency || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Facilitator / Observer</span>
                  <span className="font-semibold text-slate-800">{record.observerName || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Saved Date</span>
                  <span className="font-mono text-slate-700">
                    {record.entryDate || (record.createdAt ? record.createdAt.slice(0, 10) : '—')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* KPI Strip for Measurement Logs */}
          {!isBaselineOnly && (
            <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
              {[
                { label: 'Wells Linked', value: String(baselineWells.length || record.totalObservationWells), cls: 'text-slate-900' },
                { label: 'Readings Logged', value: String(measurementRows.length || record.totalMeasurementsLogged), cls: 'text-blue-700' },
                {
                  label: 'Pre-Monsoon Avg (m bgl)',
                  value: record.preMonsoonAvgBglM !== null && record.preMonsoonAvgBglM !== undefined ? record.preMonsoonAvgBglM.toFixed(2) : '—',
                  cls: 'text-amber-700',
                },
                {
                  label: 'Post-Monsoon Avg (m bgl)',
                  value: record.postMonsoonAvgBglM !== null && record.postMonsoonAvgBglM !== undefined ? record.postMonsoonAvgBglM.toFixed(2) : '—',
                  cls: 'text-emerald-700',
                },
                {
                  label: 'Net Seasonal Rise (m)',
                  value:
                    record.netSeasonalRiseM !== null && record.netSeasonalRiseM !== undefined
                      ? `${record.netSeasonalRiseM >= 0 ? '+' : ''}${record.netSeasonalRiseM.toFixed(2)}`
                      : '—',
                  cls:
                    record.netSeasonalRiseM !== null && record.netSeasonalRiseM !== undefined && record.netSeasonalRiseM < 0
                      ? 'text-rose-700'
                      : 'text-emerald-700',
                },
              ].map((m) => (
                <div key={m.label} className="px-3.5 py-2.5 bg-white">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{m.label}</p>
                  <p className={`text-base font-bold font-mono tabular-nums mt-0.5 ${m.cls}`}>{m.value}</p>
                </div>
              ))}
            </div>
          )}

          {/* Tab switcher when viewing a measurement log that also holds linked baseline wells */}
          {!isBaselineOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('measurements')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                  activeTab === 'measurements'
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Droplet className="w-3.5 h-3.5" />
                <span>Water Level Measurement Log ({measurementRows.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('baseline')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                  activeTab === 'baseline'
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Linked Baseline Wells ({baselineWells.length})</span>
              </button>
            </div>
          )}

          {/* Detailed Baseline Inventory Table */}
          {(isBaselineOnly || activeTab === 'baseline') && (
            <div className="space-y-2">
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse min-w-[1180px]">
                  <thead>
                    <tr className="bg-emerald-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                      <th className="py-2.5 px-2.5 w-12 text-center">Sr.</th>
                      <th className="py-2.5 px-3 min-w-[200px]">Well Code</th>
                      <th className="py-2.5 px-3">Ownership</th>
                      <th className="py-2.5 px-3 min-w-[220px]">Owner Name &amp; Father/Husband</th>
                      <th className="py-2.5 px-3 min-w-[170px]">GPS (Lat / Long)</th>
                      <th className="py-2.5 px-2.5 text-center">Year</th>
                      <th className="py-2.5 px-2.5 text-right">Dia. (m)</th>
                      <th className="py-2.5 px-2.5 text-right">Parapet (agl, m)</th>
                      <th className="py-2.5 px-2.5 text-right">Total Depth MP (m)</th>
                      <th className="py-2.5 px-3">Lining (L)</th>
                      <th className="py-2.5 px-3">Pumping (P)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs bg-white">
                    {baselineWells.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-8 text-center text-slate-500">
                          No observation well static parameters recorded in this entry.
                        </td>
                      </tr>
                    ) : (
                      baselineWells.map((w, idx) => (
                        <tr key={w.wellCode || idx} className="hover:bg-slate-50">
                          <td className="py-2.5 px-2.5 text-center font-mono text-slate-500">
                            {String(idx + 1).padStart(2, '0')}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {w.wellCode || '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                w.ownership === 'Community'
                                  ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                  : w.ownership === 'Individual'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'text-slate-500'
                              }`}
                            >
                              {w.ownership || '—'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 font-medium">
                            {w.ownerName || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {w.gpsCoordinates || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono text-slate-700">
                            {w.yearOfConst || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-800">
                            {w.wellDiameterM || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-800">
                            {w.parapetHeightM || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800">
                            {w.totalDepthFromMpM || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {LINING_LABELS[w.liningType] || w.liningType || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {PUMPING_LABELS[w.pumpingMode] || w.pumpingMode || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-600 px-1">
                <span className="font-semibold text-slate-800">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level
              </p>
            </div>
          )}

          {/* Detailed Water Level Measurement Log Table */}
          {!isBaselineOnly && activeTab === 'measurements' && (
            <div className="space-y-2">
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse min-w-[1220px]">
                  <thead>
                    <tr className="bg-sky-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                      <th className="py-2.5 px-2.5 w-12 text-center">Sr.</th>
                      <th className="py-2.5 px-3 min-w-[190px]">Well Code</th>
                      <th className="py-2.5 px-3">Ownership</th>
                      <th className="py-2.5 px-3 min-w-[160px]">Owner Name</th>
                      <th className="py-2.5 px-3">Month / Season</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Obs. Date &amp; Time</th>
                      <th className="py-2.5 px-2.5 text-right">Depth MP (A) [m]</th>
                      <th className="py-2.5 px-2.5 text-right">Parapet (B) [m]</th>
                      <th className="py-2.5 px-2.5 text-right">Water Level bgl (A−B) [m]</th>
                      <th className="py-2.5 px-2.5 text-right">Water Column [m]</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 min-w-[180px]">Water Quality / Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs bg-white">
                    {measurementRows.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-8 text-center text-slate-500">
                          No water level readings recorded in this monitoring sheet.
                        </td>
                      </tr>
                    ) : (
                      measurementRows.map((m, idx) => {
                        const matched = wellLookup.get((m.wellCode || '').trim().toUpperCase());
                        const monthNum = getMonthFromDateTime(m.observationDateTime);
                        return (
                          <tr key={`${m.wellCode}_${idx}`} className="hover:bg-slate-50">
                            <td className="py-2.5 px-2.5 text-center font-mono text-slate-500">
                              {String(idx + 1).padStart(2, '0')}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {m.wellCode || '—'}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                  matched?.ownership === 'Community'
                                    ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                    : matched?.ownership === 'Individual'
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : 'text-slate-500'
                                }`}
                              >
                                {matched?.ownership || '—'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-800">
                              {matched?.ownerName || '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="font-semibold text-slate-800">
                                {monthNum ? MONTH_NAMES[monthNum] : '—'}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {getSeasonLabel(monthNum)}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              {m.observationDateTime ? m.observationDateTime.replace('T', ' ') : '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-800">
                              {m.depthToWaterMpM || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                              {m.parapetHeightM || matched?.parapetHeightM || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-blue-800">
                              {m.waterLevelBglM || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-800">
                              {m.waterColumnM || '—'}
                            </td>
                            <td className="py-2.5 px-3">
                              {m.wellStatus ? (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                    m.wellStatus === 'Dry' || m.wellStatus === 'Silted'
                                      ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                      : m.wellStatus === 'Pumping'
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  }`}
                                >
                                  {m.wellStatus}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">
                              {m.waterQualityRemarks || '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-600 px-1">
                <span className="font-semibold text-slate-800">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level
              </p>
            </div>
          )}

          {/* Signatures */}
          {!isBaselineOnly && (record.observerSignature || record.verifiedBy) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                  Observer Signature / Name
                </span>
                <span className="font-semibold text-slate-800">{record.observerSignature || '—'}</span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                  Verified By
                </span>
                <span className="font-semibold text-slate-800">{record.verifiedBy || '—'}</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default DugwellRecordDetailModal;
