/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef } from 'react';
import type {
  CellFlowMapping,
  DataFlowFormEntry,
  DataFlowSnapshot,
} from '../data/dataFlowCatalog';

interface DataFlowDiagramSvgProps {
  snapshot: DataFlowSnapshot;
  selectedFormKey: string; // 'ALL' or formKey
  onSelectForm?: (formKey: string) => void;
}

export interface RasterizedSvgImage {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

function truncateText(text: string, maxLen: number): string {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1)}…`;
}

function syncRuleColors(rule: CellFlowMapping['syncRule']): {
  stroke: string;
  badgeFill: string;
  badgeText: string;
  cardBorder: string;
} {
  switch (rule) {
    case 'Auto-Fetch':
      return {
        stroke: '#2563EB',
        badgeFill: '#DBEAFE',
        badgeText: '#1E40AF',
        cardBorder: '#93C5FD',
      };
    case 'Auto-Calculated':
      return {
        stroke: '#059669',
        badgeFill: '#D1FAE5',
        badgeText: '#065F46',
        cardBorder: '#6EE7B7',
      };
    case 'Auto-Generated PK':
      return {
        stroke: '#D97706',
        badgeFill: '#FEF3C7',
        badgeText: '#92400E',
        cardBorder: '#FCD34D',
      };
    case 'Locked Scope':
      return {
        stroke: '#475569',
        badgeFill: '#E2E8F0',
        badgeText: '#1E293B',
        cardBorder: '#94A3B8',
      };
    default:
      return {
        stroke: '#64748B',
        badgeFill: '#F1F5F9',
        badgeText: '#334155',
        cardBorder: '#CBD5E1',
      };
  }
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = (x2 - x1) * 0.45;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export async function rasterizeSvgElementToPng(
  svgElement: SVGSVGElement,
  targetWidth = 1400
): Promise<RasterizedSvgImage> {
  const viewBox = svgElement.viewBox?.baseVal;
  const srcWidth =
    (viewBox && viewBox.width > 0 ? viewBox.width : svgElement.clientWidth) || 1200;
  const srcHeight =
    (viewBox && viewBox.height > 0 ? viewBox.height : svgElement.clientHeight) || 720;

  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(srcWidth));
  clone.setAttribute('height', String(srcHeight));

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to render diagram SVG to image.'));
      image.src = blobUrl;
    });

    const scale = Math.min(2, Math.max(1, targetWidth / srcWidth));
    const outWidth = Math.round(srcWidth * scale);
    const outHeight = Math.round(srcHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outWidth, outHeight);
    ctx.drawImage(img, 0, 0, outWidth, outHeight);

    const dataUrl = canvas.toDataURL('image/png');
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode diagram PNG.'))),
        'image/png'
      );
    });
    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    return { dataUrl, bytes, width: outWidth, height: outHeight };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function AllFormsOverviewSvg({
  snapshot,
  onSelectForm,
  svgRef,
}: {
  snapshot: DataFlowSnapshot;
  onSelectForm?: (formKey: string) => void;
  svgRef: React.ForwardedRef<SVGSVGElement>;
}) {
  const colGroups = [
    {
      title: '1. Master & Geo Hierarchy',
      subtitle: 'Org · Office · Project · Location',
      color: '#1E40AF',
      bg: '#EFF6FF',
      border: '#93C5FD',
      forms: snapshot.forms.filter((f) => f.stage === 'master_hierarchy'),
    },
    {
      title: '2. Farmer & Land Core',
      subtitle: 'Family ID · Aadhaar · Khasra',
      color: '#0F766E',
      bg: '#F0FDFA',
      border: '#5EEAD4',
      forms: snapshot.forms.filter((f) => f.stage === 'core_entities'),
    },
    {
      title: '3. Field Forms & Surveys',
      subtitle: 'CRA · Watershed · Kharif/Rabi/Zaid',
      color: '#4338CA',
      bg: '#EEF2FF',
      border: '#A5B4FC',
      forms: snapshot.forms.filter(
        (f) => f.stage === 'operations_surveys' || f.stage === 'custom_forms'
      ),
    },
    {
      title: '4. Finance & Inventory Books',
      subtitle: 'Cost Centre · WO · PO · Godown',
      color: '#9A3412',
      bg: '#FFF7ED',
      border: '#FDBA74',
      forms: snapshot.forms.filter((f) => f.stage === 'finance_inventory'),
    },
    {
      title: '5. PostgreSQL, BI & Exports',
      subtitle: 'Live Sync · Audit · PDF / Word / XLS',
      color: '#334155',
      bg: '#F8FAFC',
      border: '#CBD5E1',
      forms: [] as DataFlowFormEntry[],
    },
  ];

  const sinkNodes = [
    {
      title: 'PostgreSQL Relational Tables',
      detail: `${snapshot.totals.totalTables} Live Tables · ${snapshot.totals.totalRecords} Rows`,
    },
    {
      title: 'Cross-Form Auto-Fetch Engine',
      detail: 'Beneficiary KYC · Khasra Area · Vendor · Cost Centre',
    },
    {
      title: 'Owner UI & Validation Guard',
      detail: `Config v${snapshot.uiConfigVersion} · ${snapshot.totals.activeValidationOverrides} Field Overrides`,
    },
    {
      title: 'Dashboard BI & Ledger Reports',
      detail: 'Fallow Area · Stock Closing · PO/WO Balances',
    },
    {
      title: 'Audit Trail & Doc Exports',
      detail: 'portal_audit_logs · Excel · PDF · Word (.docx)',
    },
  ];

  const width = 1280;
  const colWidth = 228;
  const colGap = 24;
  const startX = 22;
  const cardH = 44;
  const cardGap = 8;
  const maxNodes = Math.max(
    ...colGroups.map((g) => g.forms.length),
    sinkNodes.length
  );
  const height = Math.max(560, 118 + maxNodes * (cardH + cardGap) + 36);

  const getColX = (idx: number) => startX + idx * (colWidth + colGap);
  const getCardY = (idx: number) => 94 + idx * (cardH + cardGap);

  // Inter-column semantic pipeline connections
  const interEdges: Array<{
    fromCol: number;
    fromIdx: number;
    toCol: number;
    toIdx: number;
    color: string;
  }> = [
    // Org/Project -> Farmer/Land Core
    { fromCol: 0, fromIdx: 0, toCol: 1, toIdx: 0, color: '#2563EB' },
    { fromCol: 0, fromIdx: 1, toCol: 1, toIdx: 1, color: '#2563EB' },
    // Org/Project -> Operations & Finance
    { fromCol: 0, fromIdx: 0, toCol: 3, toIdx: 0, color: '#EA580C' },
    // Farmer/Land -> Surveys & Field forms
    { fromCol: 1, fromIdx: 0, toCol: 2, toIdx: 0, color: '#0D9488' },
    { fromCol: 1, fromIdx: 1, toCol: 2, toIdx: Math.min(12, Math.max(0, colGroups[2].forms.length - 2)), color: '#0D9488' },
    // Farmer -> Finance Beneficiary & Inventory Allocation
    { fromCol: 1, fromIdx: 0, toCol: 3, toIdx: Math.min(5, Math.max(0, colGroups[3].forms.length - 1)), color: '#0D9488' },
    // Operations -> PostgreSQL & BI
    { fromCol: 2, fromIdx: 0, toCol: 4, toIdx: 0, color: '#4F46E5' },
    { fromCol: 2, fromIdx: Math.min(13, Math.max(0, colGroups[2].forms.length - 1)), toCol: 4, toIdx: 3, color: '#4F46E5' },
    // Finance/Inventory -> PostgreSQL, Ledgers, Audit
    { fromCol: 3, fromIdx: Math.min(7, Math.max(0, colGroups[3].forms.length - 1)), toCol: 4, toIdx: 0, color: '#C2410C' },
    { fromCol: 3, fromIdx: Math.min(8, Math.max(0, colGroups[3].forms.length - 1)), toCol: 4, toIdx: 3, color: '#C2410C' },
    { fromCol: 3, fromIdx: Math.max(0, colGroups[3].forms.length - 1), toCol: 4, toIdx: 4, color: '#475569' },
  ];

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="All Forms Combined Portal Data Flow Diagram"
    >
      <defs>
        <marker
          id="flow-arrow-generic"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#475569" />
        </marker>
      </defs>

      <rect x="0" y="0" width={width} height={height} fill="#FFFFFF" rx="8" />

      {/* Connectors */}
      {interEdges.map((edge, i) => {
        const fromGroup = colGroups[edge.fromCol];
        const toGroup = colGroups[edge.toCol];
        if (!fromGroup || !toGroup) return null;
        if (edge.fromIdx >= fromGroup.forms.length) return null;
        if (edge.toCol < 4 && edge.toIdx >= toGroup.forms.length) return null;
        const x1 = getColX(edge.fromCol) + colWidth;
        const y1 = getCardY(edge.fromIdx) + cardH / 2;
        const x2 = getColX(edge.toCol);
        const y2 = getCardY(edge.toIdx) + cardH / 2;
        return (
          <path
            key={i}
            d={bezierPath(x1, y1, x2, y2)}
            fill="none"
            stroke={edge.color}
            strokeWidth="1.6"
            strokeOpacity="0.45"
            markerEnd="url(#flow-arrow-generic)"
          />
        );
      })}

      {/* Columns */}
      {colGroups.map((group, colIdx) => {
        const x = getColX(colIdx);
        return (
          <g key={group.title}>
            <rect
              x={x}
              y={14}
              width={colWidth}
              height={height - 28}
              rx={10}
              fill={group.bg}
              stroke={group.border}
              strokeWidth={1.2}
            />
            <text
              x={x + 12}
              y={38}
              fontSize="12"
              fontWeight="700"
              fill={group.color}
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {group.title}
            </text>
            <text
              x={x + 12}
              y={54}
              fontSize="10"
              fill="#475569"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {group.subtitle}
            </text>
            <line
              x1={x + 10}
              y1={66}
              x2={x + colWidth - 10}
              y2={66}
              stroke={group.border}
              strokeWidth={1}
            />

            {colIdx < 4
              ? group.forms.map((form, idx) => {
                  const y = getCardY(idx);
                  return (
                    <g
                      key={form.formKey}
                      onClick={() => onSelectForm?.(form.formKey)}
                      style={{ cursor: onSelectForm ? 'pointer' : 'default' }}
                    >
                      <rect
                        x={x + 10}
                        y={y}
                        width={colWidth - 20}
                        height={cardH}
                        rx={7}
                        fill="#FFFFFF"
                        stroke={form.isCustomForm ? '#7C3AED' : group.border}
                        strokeWidth={form.isCustomForm ? 1.5 : 1}
                      />
                      <text
                        x={x + 18}
                        y={y + 18}
                        fontSize="10.5"
                        fontWeight="600"
                        fill="#0F172A"
                        fontFamily="system-ui, -apple-system, sans-serif"
                      >
                        {truncateText(form.shortLabel, 24)}
                      </text>
                      <text
                        x={x + 18}
                        y={y + 33}
                        fontSize="9"
                        fill="#64748B"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {truncateText(form.primaryTable.split('/')[0].trim(), 22)} · {form.recordCount}
                      </text>
                    </g>
                  );
                })
              : sinkNodes.map((node, idx) => {
                  const y = getCardY(idx);
                  return (
                    <g key={node.title}>
                      <rect
                        x={x + 10}
                        y={y}
                        width={colWidth - 20}
                        height={cardH + 10}
                        rx={7}
                        fill="#FFFFFF"
                        stroke="#94A3B8"
                        strokeWidth={1.1}
                      />
                      <text
                        x={x + 18}
                        y={y + 20}
                        fontSize="10.5"
                        fontWeight="700"
                        fill="#0F172A"
                        fontFamily="system-ui, -apple-system, sans-serif"
                      >
                        {truncateText(node.title, 26)}
                      </text>
                      <text
                        x={x + 18}
                        y={y + 36}
                        fontSize="9"
                        fill="#475569"
                        fontFamily="system-ui, -apple-system, sans-serif"
                      >
                        {truncateText(node.detail, 28)}
                      </text>
                    </g>
                  );
                })}
          </g>
        );
      })}
    </svg>
  );
}

function SingleFormDetailSvg({
  form,
  svgRef,
}: {
  form: DataFlowFormEntry;
  svgRef: React.ForwardedRef<SVGSVGElement>;
}) {
  const width = 1240;
  const rowH = 52;
  const rowGap = 10;
  const topOffset = 88;
  const rows = form.cellMappings.slice(0, 26); // Keep SVG height legible; full matrix table follows below
  const height = Math.max(400, topOffset + rows.length * (rowH + rowGap) + 32);

  const cols = [
    { x: 20, w: 265, title: 'Source Origin (Table / Cell)', bg: '#EFF6FF', border: '#93C5FD', color: '#1E40AF' },
    { x: 325, w: 275, title: 'Form UI Field & Validation Rule', bg: '#F8FAFC', border: '#CBD5E1', color: '#0F172A' },
    { x: 640, w: 275, title: 'PostgreSQL Table & Column (Cell)', bg: '#ECFDF5', border: '#6EE7B7', color: '#065F46' },
    { x: 955, w: 265, title: 'Downstream Table / Report Target', bg: '#FFF7ED', border: '#FDBA74', color: '#9A3412' },
  ];

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label={`${form.label} Cell-to-Cell Data Flow Diagram`}
    >
      <defs>
        <marker
          id="cell-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#475569" />
        </marker>
      </defs>

      <rect x="0" y="0" width={width} height={height} fill="#FFFFFF" rx="8" />

      {/* Title Strip */}
      <text
        x="22"
        y="30"
        fontSize="14"
        fontWeight="700"
        fill="#0F172A"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {form.label} — Cell-to-Cell Data Flow ({form.primaryTable})
      </text>
      <text
        x="22"
        y="48"
        fontSize="10.5"
        fill="#475569"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {truncateText(form.summary, 130)}
      </text>

      {/* Column Backdrops */}
      {cols.map((c) => (
        <g key={c.title}>
          <rect
            x={c.x}
            y={60}
            width={c.w}
            height={height - 76}
            rx={8}
            fill={c.bg}
            stroke={c.border}
            strokeWidth={1}
          />
          <text
            x={c.x + 12}
            y={79}
            fontSize="11"
            fontWeight="700"
            fill={c.color}
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            {c.title}
          </text>
        </g>
      ))}

      {/* Rows + Connectors */}
      {rows.map((cell, idx) => {
        const y = topOffset + idx * (rowH + rowGap);
        const midY = y + rowH / 2;
        const theme = syncRuleColors(cell.syncRule);

        return (
          <g key={`${cell.formFieldKey}-${idx}`}>
            {/* Connectors */}
            <path
              d={bezierPath(cols[0].x + cols[0].w - 8, midY, cols[1].x + 8, midY)}
              fill="none"
              stroke={theme.stroke}
              strokeWidth="1.5"
              markerEnd="url(#cell-arrow)"
            />
            <path
              d={bezierPath(cols[1].x + cols[1].w - 8, midY, cols[2].x + 8, midY)}
              fill="none"
              stroke={theme.stroke}
              strokeWidth="1.5"
              markerEnd="url(#cell-arrow)"
            />
            <path
              d={bezierPath(cols[2].x + cols[2].w - 8, midY, cols[3].x + 8, midY)}
              fill="none"
              stroke={theme.stroke}
              strokeWidth="1.5"
              markerEnd="url(#cell-arrow)"
            />

            {/* Col 1: Source Origin */}
            <rect
              x={cols[0].x + 8}
              y={y}
              width={cols[0].w - 16}
              height={rowH}
              rx={6}
              fill="#FFFFFF"
              stroke={theme.cardBorder}
              strokeWidth={1}
            />
            <text
              x={cols[0].x + 16}
              y={y + 20}
              fontSize="10"
              fontWeight="600"
              fill="#1E3A8A"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {truncateText(cell.sourceOrigin, 34)}
            </text>
            <text
              x={cols[0].x + 16}
              y={y + 37}
              fontSize="9"
              fill={theme.badgeText}
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              Rule: {cell.syncRule}
            </text>

            {/* Col 2: Form UI Cell */}
            <rect
              x={cols[1].x + 8}
              y={y}
              width={cols[1].w - 16}
              height={rowH}
              rx={6}
              fill="#FFFFFF"
              stroke={cell.isDynamicOverride ? '#7C3AED' : theme.cardBorder}
              strokeWidth={cell.isDynamicOverride ? 1.6 : 1}
            />
            <text
              x={cols[1].x + 16}
              y={y + 20}
              fontSize="10.5"
              fontWeight="700"
              fill="#0F172A"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {truncateText(cell.formCellLabel, 33)}
            </text>
            <text
              x={cols[1].x + 16}
              y={y + 37}
              fontSize="9"
              fill={cell.isRequired ? '#B91C1C' : '#475569'}
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {cell.isRequired ? 'Required' : 'Optional'}
              {cell.isDynamicOverride ? ' · Owner Override' : ''} · {truncateText(cell.formFieldKey, 18)}
            </text>

            {/* Col 3: DB Table & Column */}
            <rect
              x={cols[2].x + 8}
              y={y}
              width={cols[2].w - 16}
              height={rowH}
              rx={6}
              fill="#FFFFFF"
              stroke="#6EE7B7"
              strokeWidth={1}
            />
            <text
              x={cols[2].x + 16}
              y={y + 20}
              fontSize="10"
              fontWeight="700"
              fill="#065F46"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {truncateText(cell.dbTable, 34)}
            </text>
            <text
              x={cols[2].x + 16}
              y={y + 37}
              fontSize="9.5"
              fill="#334155"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              col: {truncateText(cell.dbColumn, 32)}
            </text>

            {/* Col 4: Downstream Consumers */}
            <rect
              x={cols[3].x + 8}
              y={y}
              width={cols[3].w - 16}
              height={rowH}
              rx={6}
              fill="#FFFFFF"
              stroke="#FDBA74"
              strokeWidth={1}
            />
            <text
              x={cols[3].x + 16}
              y={y + 22}
              fontSize="10"
              fontWeight="600"
              fill="#7C2D12"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              {truncateText(cell.propagatesTo, 34)}
            </text>
            <text
              x={cols[3].x + 16}
              y={y + 38}
              fontSize="9"
              fill="#64748B"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              Auto-Synced to Ledger / BI / Export
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const DataFlowDiagramSvg = forwardRef<SVGSVGElement, DataFlowDiagramSvgProps>(
  function DataFlowDiagramSvg({ snapshot, selectedFormKey, onSelectForm }, ref) {
    if (selectedFormKey === 'ALL') {
      return (
        <AllFormsOverviewSvg
          snapshot={snapshot}
          onSelectForm={onSelectForm}
          svgRef={ref}
        />
      );
    }
    const form =
      snapshot.forms.find((f) => f.formKey === selectedFormKey) || snapshot.forms[0];
    if (!form) return null;
    return <SingleFormDetailSvg form={form} svgRef={ref} />;
  }
);

export default DataFlowDiagramSvg;
