/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Beneficiary } from '../types';
import { sameGeo } from '../lib/geoHierarchy';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId';
import { AlertCircle, CheckCircle2, Search, UserCheck, X } from 'lucide-react';

interface BeneficiaryGeoFilter {
  organizationId?: string;
  projectId?: string;
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  gramPanchayat?: string;
  villageName?: string;
}

interface BeneficiarySearchSelectProps {
  beneficiaries: Beneficiary[];
  onSelect: (beneficiary: Beneficiary) => void;
  selectedUniqueId?: string;
  selectedName?: string;
  onClear?: () => void;
  geoFilter?: BeneficiaryGeoFilter;
  label?: string;
  required?: boolean;
}

export default function BeneficiarySearchSelect({
  beneficiaries,
  onSelect,
  selectedUniqueId,
  selectedName,
  onClear,
  geoFilter,
  label = 'Select Farmer / Beneficiary from Beneficiary Master',
  required = true,
}: BeneficiarySearchSelectProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const selectedBeneficiary = useMemo(() => {
    if (!selectedUniqueId && !selectedName) return null;
    if (selectedUniqueId) {
      const byId = beneficiaries.find(
        (b) => b.uniqueId.trim().toLowerCase() === selectedUniqueId.trim().toLowerCase()
      );
      if (byId) return byId;
    }
    if (selectedName) {
      return (
        beneficiaries.find(
          (b) => b.name.trim().toLowerCase() === selectedName.trim().toLowerCase()
        ) || null
      );
    }
    return null;
  }, [beneficiaries, selectedUniqueId, selectedName]);

  const geoScopedBeneficiaries = useMemo(() => {
    if (!geoFilter) return beneficiaries;
    return beneficiaries.filter((b) => {
      if (geoFilter.organizationId && b.organizationId && b.organizationId !== geoFilter.organizationId) {
        return false;
      }
      if (geoFilter.projectId && b.projectId && b.projectId !== geoFilter.projectId) {
        return false;
      }
      if (geoFilter.stateName && b.stateName && !sameGeo(b.stateName, geoFilter.stateName)) {
        return false;
      }
      if (geoFilter.districtName && b.districtName && !sameGeo(b.districtName, geoFilter.districtName)) {
        return false;
      }
      if (geoFilter.tehsilName && b.tehsilName && !sameGeo(b.tehsilName, geoFilter.tehsilName)) {
        return false;
      }
      if (geoFilter.blockName && b.blockName && !sameGeo(b.blockName, geoFilter.blockName)) {
        return false;
      }
      const bCluster = b.clusterName || b.cluster;
      if (geoFilter.clusterName && bCluster && !sameGeo(bCluster, geoFilter.clusterName)) {
        return false;
      }
      if (geoFilter.gramPanchayat && b.gramPanchayat && !sameGeo(b.gramPanchayat, geoFilter.gramPanchayat)) {
        return false;
      }
      if (geoFilter.villageName && !sameGeo(b.village || b.villageName, geoFilter.villageName)) {
        return false;
      }
      return true;
    });
  }, [beneficiaries, geoFilter]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = !q
      ? geoScopedBeneficiaries
      : geoScopedBeneficiaries.filter((b) => {
          const famId = resolveBeneficiaryFamilyUniqueId(b).toLowerCase();
          return (
            b.name.toLowerCase().includes(q) ||
            b.uniqueId.toLowerCase().includes(q) ||
            famId.includes(q) ||
            (b.memberUniqueId && b.memberUniqueId.toLowerCase().includes(q)) ||
            (b.relationWithHead && b.relationWithHead.toLowerCase().includes(q)) ||
            (b.fatherHusbandName && b.fatherHusbandName.toLowerCase().includes(q)) ||
            (b.category && b.category.toLowerCase().includes(q)) ||
            (b.mobileNo && b.mobileNo.includes(q)) ||
            (b.aadhaarNo && b.aadhaarNo.toLowerCase().includes(q)) ||
            (b.samagraId && b.samagraId.toLowerCase().includes(q)) ||
            b.village.toLowerCase().includes(q)
          );
        });
    return list.slice(0, 25);
  }, [geoScopedBeneficiaries, searchTerm]);

  const hasSelection = Boolean(selectedBeneficiary || (selectedUniqueId && selectedName));

  return (
    <div className="relative mb-5 p-4 bg-emerald-50/80 border border-emerald-200 rounded-xl">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
          <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            {label} {required && <span className="text-red-500">*</span>}
          </span>
        </label>
        <span className="text-[10px] font-semibold text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200">
          Master Catalog Only ({geoScopedBeneficiaries.length})
        </span>
      </div>

      <p className="text-[11px] text-emerald-800/80 mb-2.5">
        Farmer / Beneficiary must be strictly selected from the registered Beneficiary Master list.
      </p>

      {hasSelection && !isOpen ? (
        <div className="p-3 bg-white border border-emerald-300 rounded-lg flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm font-bold text-slate-900">
                {selectedBeneficiary?.name || selectedName}
              </span>
              <span className="text-[11px] font-mono font-bold bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded">
                ID #{selectedBeneficiary?.uniqueId || selectedUniqueId}
              </span>
              {selectedBeneficiary && resolveBeneficiaryFamilyUniqueId(selectedBeneficiary) && (
                <span className="text-[11px] font-mono font-semibold bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded">
                  Family: {resolveBeneficiaryFamilyUniqueId(selectedBeneficiary)}
                </span>
              )}
              {selectedBeneficiary && (selectedBeneficiary.isHeadOfFamily || selectedBeneficiary.relationWithHead) && (
                <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                  {selectedBeneficiary.isHeadOfFamily
                    ? 'Head of Family'
                    : selectedBeneficiary.relationWithHead}
                </span>
              )}
            </div>
            {selectedBeneficiary && (
              <p className="text-[11px] text-slate-500 mt-1">
                S/O or W/O: {selectedBeneficiary.fatherHusbandName || 'N/A'} · Village:{' '}
                <span className="font-semibold text-slate-700">
                  {selectedBeneficiary.village}
                </span>{' '}
                · Gender:{' '}
                <span className="font-semibold text-slate-700">
                  {selectedBeneficiary.gender || 'N/A'}
                </span>{' '}
                · Category:{' '}
                <span className="font-semibold text-slate-700">
                  {selectedBeneficiary.category || 'Not Set in Register'}
                </span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition"
            >
              Change
            </button>
            {onClear && (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setSearchTerm('');
                  setIsOpen(false);
                }}
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                title="Clear selection"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          {!isFocused && !searchTerm && (
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-500" />
          )}
          <input
            type="text"
            placeholder="Search by Member ID, Family ID, Beneficiary Name, Village, Mobile, or Aadhaar..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => {
              setIsFocused(true);
              setIsOpen(true);
            }}
            onBlur={() => setIsFocused(false)}
            className={`w-full pr-8 py-2 border border-emerald-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent placeholder:text-slate-400 ${
              !isFocused && !searchTerm ? 'pl-9' : 'pl-3'
            }`}
          />
          {isOpen && (
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
              title="Close dropdown"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {isOpen && (
        <div className="mt-1.5 max-h-60 overflow-y-auto bg-white border border-emerald-200 rounded-lg shadow-xl divide-y divide-slate-100">
          {filtered.length > 0 ? (
            filtered.map((b) => {
              const famId = resolveBeneficiaryFamilyUniqueId(b);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelect(b);
                    setSearchTerm('');
                    setIsOpen(false);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 transition-colors flex items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900">
                        #{b.uniqueId}
                      </span>
                      <span className="font-semibold text-gray-900 truncate">{b.name}</span>
                      {famId && (
                        <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                          Fam: {famId}
                        </span>
                      )}
                      {(b.isHeadOfFamily || b.relationWithHead) && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {b.isHeadOfFamily ? 'Head' : b.relationWithHead}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5 truncate">
                      Father/Husband: {b.fatherHusbandName || 'N/A'} · Village:{' '}
                      <span className="text-emerald-700 font-medium">{b.village}</span>
                      {b.category ? ` · ${b.category}` : ''}
                      {b.mobileNo ? ` · ${b.mobileNo}` : ''}
                    </div>
                  </div>
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 shrink-0">
                    {b.gender}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="px-4 py-4 text-xs text-slate-600 text-center space-y-1">
              <AlertCircle className="w-4 h-4 text-amber-500 mx-auto" />
              <p className="font-semibold">No matching Master Beneficiary found.</p>
              <p className="text-[11px] text-slate-500">
                Please register the farmer in <strong>Beneficiary Register</strong> first.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
