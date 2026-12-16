/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { GitBranch, Layers, RotateCcw } from 'lucide-react';
import type {
  CostAllocationScope,
  CostAllocationSelection,
  CostCategoryRecord,
  CostCentreRecord,
} from '../types';

export const EMPTY_COST_ALLOCATION: CostAllocationSelection = {
  costCategoryId: '',
  costCategoryName: '',
  costCentreId: '',
  costCentreName: '',
};

interface CostAllocationFieldsProps {
  value: CostAllocationSelection;
  onChange: (next: CostAllocationSelection) => void;
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  organizationId?: string | null;
  projectId?: string | null;
  officeId?: string | null;
  moduleScope?: CostAllocationScope | CostAllocationScope[];
  disabled?: boolean;
  compact?: boolean;
  required?: boolean;
  title?: string;
  subtitle?: string;
  className?: string;
}

export default function CostAllocationFields({
  value,
  onChange,
  costCategories,
  costCentres,
  organizationId,
  projectId,
  officeId,
  moduleScope,
  disabled = false,
  compact = false,
  required = false,
  title,
  subtitle = 'Select Cost Category first to load linked Cost Centres for cost tracking & reporting.',
  className = '',
}: CostAllocationFieldsProps) {
  const effectiveTitle =
    title ||
    (required
      ? 'Cost Allocation (Cost Category & Cost Centre — Compulsory)'
      : 'Cost Allocation (Tally-Style Cost Category & Centre — Optional)');
  const cleanOrgId = String(organizationId || '').trim();
  const cleanProjectId = String(projectId || '').trim();
  const cleanOfficeId = String(officeId || '').trim();
  const allowedScopes = useMemo(
    () =>
      moduleScope
        ? Array.isArray(moduleScope)
          ? moduleScope
          : [moduleScope]
        : [],
    [moduleScope]
  );

  const matchesScopeContext = (rec: {
    organizationId?: string;
    projectId?: string;
    linkedProjectId?: string;
    locationScopeType?: string;
    officeId?: string;
  }) => {
    const recOrg = String(rec.organizationId || '').trim();
    if (cleanOrgId && recOrg && recOrg !== cleanOrgId) {
      return false;
    }
    const recProj = String(rec.linkedProjectId || rec.projectId || '').trim();
    if (
      cleanProjectId &&
      cleanProjectId !== 'ALL_PROJECTS' &&
      recProj &&
      recProj !== 'ALL_PROJECTS' &&
      recProj !== cleanProjectId
    ) {
      return false;
    }
    const recOffice = String(rec.officeId || '').trim();
    if (rec.locationScopeType === 'Office Level' && recOffice) {
      if (!cleanOfficeId || recOffice !== cleanOfficeId) {
        return false;
      }
    }
    return true;
  };

  const availableCategories = useMemo(() => {
    return costCategories
      .filter((cat) => {
        const isSelected = Boolean(value.costCategoryId && cat.id === value.costCategoryId);
        if (!isSelected && !matchesScopeContext(cat)) {
          return false;
        }
        if (
          !isSelected &&
          allowedScopes.length > 0 &&
          cat.allocationScope &&
          cat.allocationScope !== 'All Modules' &&
          !allowedScopes.includes(cat.allocationScope)
        ) {
          return false;
        }
        if (!isSelected && cat.status === 'Inactive') {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [costCategories, value.costCategoryId, cleanOrgId, cleanProjectId, cleanOfficeId, allowedScopes]);

  const availableCentres = useMemo(() => {
    if (!value.costCategoryId) return [];
    return costCentres
      .filter((centre) => {
        if (centre.costCategoryId !== value.costCategoryId) return false;
        const isSelected = Boolean(value.costCentreId && centre.id === value.costCentreId);
        if (!isSelected && !matchesScopeContext(centre)) {
          return false;
        }
        if (!isSelected && centre.status === 'Inactive') {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [costCentres, value.costCategoryId, value.costCentreId, cleanOrgId, cleanProjectId, cleanOfficeId]);

  const handleCategoryChange = (nextCategoryId: string) => {
    if (!nextCategoryId) {
      onChange(EMPTY_COST_ALLOCATION);
      return;
    }
    const matched = costCategories.find((c) => c.id === nextCategoryId);
    onChange({
      costCategoryId: nextCategoryId,
      costCategoryName: matched?.name || '',
      costCentreId: '',
      costCentreName: '',
    });
  };

  const handleCentreChange = (nextCentreId: string) => {
    if (!nextCentreId) {
      onChange({
        ...value,
        costCentreId: '',
        costCentreName: '',
      });
      return;
    }
    const matchedCentre = costCentres.find((c) => c.id === nextCentreId);
    const parentCategory = matchedCentre
      ? costCategories.find((cat) => cat.id === matchedCentre.costCategoryId)
      : null;
    onChange({
      costCategoryId:
        matchedCentre?.costCategoryId || value.costCategoryId || '',
      costCategoryName:
        parentCategory?.name ||
        matchedCentre?.costCategoryName ||
        value.costCategoryName ||
        '',
      costCentreId: nextCentreId,
      costCentreName: matchedCentre?.name || '',
    });
  };

  const hasSelection = Boolean(value.costCategoryId || value.costCentreId);

  return (
    <div
      className={`rounded-xl border border-indigo-200/80 bg-indigo-50/40 ${
        compact ? 'p-3' : 'p-4'
      } space-y-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
            <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>{effectiveTitle}</span>
          </div>
          {subtitle && (
            <p className="text-[11px] text-slate-600 mt-0.5">{subtitle}</p>
          )}
        </div>
        {hasSelection && !disabled && !required && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_COST_ALLOCATION)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-indigo-200 bg-white hover:bg-indigo-50 text-[11px] font-semibold text-indigo-700 transition"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Clear Allocation</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
            <Layers className="w-3 h-3 text-indigo-500" />
            <span>Cost Category</span>
            {required ? (
              <span className="text-red-500">*</span>
            ) : (
              <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
            )}
          </label>
          <select
            value={value.costCategoryId}
            disabled={disabled}
            required={required}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
          >
            <option value="">
              {required ? '-- Select Cost Category * --' : '-- Select Cost Category (Optional) --'}
            </option>
            {availableCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.code ? `${cat.code} — ${cat.name}` : cat.name}
                {cat.status === 'Inactive' ? ' (Inactive)' : ''}
              </option>
            ))}
            {value.costCategoryId &&
              !availableCategories.some((c) => c.id === value.costCategoryId) && (
                <option value={value.costCategoryId}>
                  {value.costCategoryName || value.costCategoryId} (Saved)
                </option>
              )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
            <GitBranch className="w-3 h-3 text-teal-600" />
            <span>Cost Centre</span>
            {required ? (
              <span className="text-red-500">*</span>
            ) : (
              <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
            )}
          </label>
          <select
            value={value.costCentreId}
            disabled={disabled || !value.costCategoryId}
            required={required}
            onChange={(e) => handleCentreChange(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-400"
          >
            <option value="">
              {!value.costCategoryId
                ? '-- Select Cost Category first --'
                : availableCentres.length === 0
                  ? '-- No Active Cost Centres under this Category --'
                  : required
                    ? '-- Select Cost Centre * --'
                    : '-- Select Cost Centre (Optional) --'}
            </option>
            {availableCentres.map((centre) => (
              <option key={centre.id} value={centre.id}>
                {centre.code ? `${centre.code} — ${centre.name}` : centre.name}
                {centre.centreType ? ` [${centre.centreType}]` : ''}
                {centre.status === 'Inactive' ? ' (Inactive)' : ''}
              </option>
            ))}
            {value.costCentreId &&
              !availableCentres.some((c) => c.id === value.costCentreId) && (
                <option value={value.costCentreId}>
                  {value.costCentreName || value.costCentreId} (Saved)
                </option>
              )}
          </select>
        </div>
      </div>

      {costCategories.length === 0 && (
        <p className="text-[11px] text-slate-500">
          No Cost Categories created yet. You can leave this blank or create them under{' '}
          <span className="font-semibold text-indigo-700">
            Finance Management → Cost Categories &amp; Centres
          </span>
          .
        </p>
      )}
    </div>
  );
}
