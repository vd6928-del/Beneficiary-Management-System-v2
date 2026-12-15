/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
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
import { BarChart3, PieChart as PieChartIcon, TrendingUp } from 'lucide-react';
import type {
  DashboardGeoBarItem,
  DashboardModuleShareItem,
  DashboardTrendPoint,
} from '../types/myDashboard';

interface MyDashboardChartsProps {
  loading: boolean;
  compact?: boolean;
  showGeoChart: boolean;
  showTrendChart: boolean;
  showModuleShareChart: boolean;
  geographicBreakdown: DashboardGeoBarItem[];
  trendOverTime: DashboardTrendPoint[];
  moduleShare: DashboardModuleShareItem[];
  onDrillDownGeo: (item: DashboardGeoBarItem) => void;
  onDrillDownMonth: (monthKey: string) => void;
  onDrillDownModule: (moduleKey: string) => void;
}

const CHART_COLORS = [
  '#2563eb',
  '#0d9488',
  '#4f46e5',
  '#d97706',
  '#0f172a',
  '#0284c7',
  '#059669',
  '#7c3aed',
];

export default function MyDashboardCharts({
  loading,
  compact = false,
  showGeoChart,
  showTrendChart,
  showModuleShareChart,
  geographicBreakdown,
  trendOverTime,
  moduleShare,
  onDrillDownGeo,
  onDrillDownMonth,
  onDrillDownModule,
}: MyDashboardChartsProps) {
  const [geoChartMode, setGeoChartMode] = useState<'bar' | 'pie'>('bar');
  const [trendChartMode, setTrendChartMode] = useState<'line' | 'bar'>('line');

  if (!showGeoChart && !showTrendChart && !showModuleShareChart) {
    return null;
  }

  const chartHeightClass = compact ? 'h-56' : 'h-72';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {showGeoChart && (
        <div
          className={`${
            showModuleShareChart ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col`}
        >
          <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Geographic &amp; Scope Breakdown
              </h3>
              <p className="text-xs text-slate-700">
                Click any bar or slice to drill down directly into records for that{' '}
                {geographicBreakdown[0]?.filterType === 'block' ? 'Block' : 'Village'}.
              </p>
            </div>
            <div className="inline-flex items-center border border-[#c0d0f8] rounded-lg overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setGeoChartMode('bar')}
                className={`px-2.5 py-1 inline-flex items-center gap-1 font-medium transition ${
                  geoChartMode === 'bar'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Bar</span>
              </button>
              <button
                type="button"
                onClick={() => setGeoChartMode('pie')}
                className={`px-2.5 py-1 inline-flex items-center gap-1 font-medium transition ${
                  geoChartMode === 'pie'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <PieChartIcon className="w-3.5 h-3.5" />
                <span>Pie</span>
              </button>
            </div>
          </div>

          <div className="p-5 flex-1">
          {loading ? (
            <div className={`${chartHeightClass} bg-slate-100 rounded-lg`} />
          ) : geographicBreakdown.length === 0 ? (
            <div
              className={`${chartHeightClass} border border-dashed border-slate-200 rounded-lg flex items-center justify-center text-xs text-slate-500`}
            >
              No geographic activity recorded in current filter scope.
            </div>
          ) : geoChartMode === 'bar' ? (
            <div className={`${chartHeightClass} w-full text-xs`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={geographicBreakdown}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="beneficiaries"
                    name="Beneficiaries"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const payload = data?.payload as DashboardGeoBarItem | undefined;
                      if (payload) onDrillDownGeo(payload);
                    }}
                  />
                  <Bar
                    dataKey="submissions"
                    name="Form Entries"
                    fill="#0d9488"
                    radius={[4, 4, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const payload = data?.payload as DashboardGeoBarItem | undefined;
                      if (payload) onDrillDownGeo(payload);
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className={`${chartHeightClass} w-full text-xs`}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={geographicBreakdown.map((g) => ({
                      ...g,
                      total: g.beneficiaries + g.submissions,
                    }))}
                    dataKey="total"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    outerRadius={compact ? 72 : 90}
                    innerRadius={compact ? 36 : 46}
                    paddingAngle={2}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const payload = data?.payload as DashboardGeoBarItem | undefined;
                      if (payload) onDrillDownGeo(payload);
                    }}
                  >
                    {geographicBreakdown.map((entry, idx) => (
                      <Cell key={entry.label} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          </div>
        </div>
      )}

      {showModuleShareChart && (
        <div
          className={`${
            showGeoChart ? 'lg:col-span-5' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col`}
        >
          <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5">
            <h3 className="text-sm font-bold text-slate-900">Module Activity Share</h3>
            <p className="text-xs text-slate-700">
              Click any slice or row to explore records in Big Table.
            </p>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-center">
          {loading ? (
            <div className={`${chartHeightClass} bg-slate-100 rounded-lg`} />
          ) : moduleShare.length === 0 ? (
            <div
              className={`${chartHeightClass} border border-dashed border-slate-200 rounded-lg flex items-center justify-center text-xs text-slate-500`}
            >
              No module entries available in current scope.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={moduleShare.slice(0, 7)}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={72}
                      paddingAngle={2}
                      className="cursor-pointer"
                      onClick={(data: any) => {
                        const modKey = data?.payload?.moduleKey;
                        if (modKey) onDrillDownModule(String(modKey));
                      }}
                    >
                      {moduleShare.slice(0, 7).map((item, idx) => (
                        <Cell
                          key={item.moduleKey}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto pr-1">
                {moduleShare.slice(0, 8).map((item, idx) => (
                  <button
                    key={item.moduleKey}
                    type="button"
                    onClick={() => onDrillDownModule(item.moduleKey)}
                    className="w-full py-1.5 px-1.5 hover:bg-slate-50 rounded flex items-center justify-between gap-2 text-left transition"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="text-xs text-slate-700 truncate">{item.label}</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums font-bold text-slate-900 shrink-0">
                      {item.count.toLocaleString('en-IN')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {showTrendChart && (
        <div className="lg:col-span-12 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="bg-[#DCE5FC] border-b border-[#c0d0f8] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Trend Over Time (Monthly Entry &amp; Activity Velocity)
              </h3>
              <p className="text-xs text-slate-700">
                Track seasonal entry spikes or drops across months. Click a point or bar to drill into that month.
              </p>
            </div>
            <div className="inline-flex items-center border border-[#c0d0f8] rounded-lg overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setTrendChartMode('line')}
                className={`px-2.5 py-1 inline-flex items-center gap-1 font-medium transition ${
                  trendChartMode === 'line'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Line</span>
              </button>
              <button
                type="button"
                onClick={() => setTrendChartMode('bar')}
                className={`px-2.5 py-1 inline-flex items-center gap-1 font-medium transition ${
                  trendChartMode === 'bar'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Bar</span>
              </button>
            </div>
          </div>

          <div className="p-5">
          {loading ? (
            <div className={`${chartHeightClass} bg-slate-100 rounded-lg`} />
          ) : trendOverTime.length === 0 ? (
            <div
              className={`${chartHeightClass} border border-dashed border-slate-200 rounded-lg flex items-center justify-center text-xs text-slate-500`}
            >
              No dated entries found to render monthly trend.
            </div>
          ) : trendChartMode === 'line' ? (
            <div className={`${chartHeightClass} w-full text-xs`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trendOverTime}
                  margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                  onClick={(state: any) => {
                    const mk = state?.activePayload?.[0]?.payload?.monthKey;
                    if (mk) onDrillDownMonth(String(mk));
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="submissions"
                    name="Form Submissions"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="beneficiaries"
                    name="Beneficiaries"
                    stroke="#0d9488"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className={`${chartHeightClass} w-full text-xs`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={trendOverTime}
                  margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: '11px' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="submissions"
                    name="Form Submissions"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const mk = data?.payload?.monthKey;
                      if (mk) onDrillDownMonth(String(mk));
                    }}
                  />
                  <Bar
                    dataKey="beneficiaries"
                    name="Beneficiaries"
                    fill="#0d9488"
                    radius={[4, 4, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      const mk = data?.payload?.monthKey;
                      if (mk) onDrillDownMonth(String(mk));
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
