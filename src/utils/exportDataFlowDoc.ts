/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { DataFlowFormEntry, DataFlowSnapshot } from '../data/dataFlowCatalog';
import {
  rasterizeSvgElementToPng,
  type RasterizedSvgImage,
} from '../components/DataFlowDiagramSvg';

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeFileSlug(input: string): string {
  return (
    String(input || 'portal')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'portal'
  );
}

function resolveFormsForExport(
  snapshot: DataFlowSnapshot,
  selectedFormKey: string
): { isAll: boolean; forms: DataFlowFormEntry[]; title: string } {
  if (selectedFormKey === 'ALL') {
    return {
      isAll: true,
      forms: snapshot.forms,
      title: 'Complete Portal Data Flow & Schema Architecture (All Forms)',
    };
  }
  const match = snapshot.forms.find((f) => f.formKey === selectedFormKey);
  if (!match) {
    return {
      isAll: true,
      forms: snapshot.forms,
      title: 'Complete Portal Data Flow & Schema Architecture (All Forms)',
    };
  }
  return {
    isAll: false,
    forms: [match],
    title: `${match.label} — Table & Cell Data Flow Specification`,
  };
}

export async function exportDataFlowToPdf(
  snapshot: DataFlowSnapshot,
  selectedFormKey: string,
  svgElement?: SVGSVGElement | null
): Promise<void> {
  const { isAll, forms, title } = resolveFormsForExport(snapshot, selectedFormKey);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(title, margin, 28);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Generated: ${new Date(snapshot.generatedAt).toLocaleString('en-IN')}  |  UI Control v${snapshot.uiConfigVersion}  |  Forms: ${forms.length}  |  DB Tables: ${snapshot.totals.totalTables}`,
    margin,
    47
  );

  let cursorY = 82;

  // Diagram Image
  if (svgElement) {
    try {
      const png: RasterizedSvgImage = await rasterizeSvgElementToPng(svgElement, 1600);
      const maxImgW = pageWidth - margin * 2;
      const maxImgH = pageHeight - cursorY - 42;
      const ratio = png.height / Math.max(1, png.width);
      let drawW = maxImgW;
      let drawH = drawW * ratio;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH / Math.max(0.01, ratio);
      }

      doc.setTextColor(30, 41, 59);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('Visual Data Flow Diagram', margin, cursorY);
      cursorY += 10;

      doc.addImage(png.dataUrl, 'PNG', margin, cursorY, drawW, drawH);
      doc.addPage();
      cursorY = 36;
    } catch {
      // Fallback to tabular documentation if SVG rasterization fails
    }
  }

  // Table-to-Table Matrix
  const edges = isAll
    ? snapshot.allEdges
    : forms.flatMap((f) => f.tableEdges);

  if (edges.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('1. Table-to-Table & Cross-Cell Sync Relationships', margin, cursorY);

    autoTable(doc, {
      startY: cursorY + 10,
      margin: { left: margin, right: margin },
      styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
      head: [['Source Table', 'Source Cells', 'Target Table', 'Target Cells', 'Data Flow Rule', 'Trigger']],
      body: edges.map((e) => [
        e.fromTable,
        e.fromCell,
        e.toTable,
        e.toCell,
        e.relationLabel,
        e.trigger,
      ]),
    });

    const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 40;
    cursorY = lastY + 22;
  }

  // Per-Form Cell-to-Cell Mapping Tables
  forms.forEach((form, index) => {
    if (cursorY > pageHeight - 130) {
      doc.addPage();
      cursorY = 36;
    }

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `${edges.length > 0 ? index + 2 : index + 1}. ${form.label}  [${form.primaryTable} · ${form.recordCount} rows]`,
      margin,
      cursorY
    );
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(form.summary, margin, cursorY + 13, { maxWidth: pageWidth - margin * 2 });

    autoTable(doc, {
      startY: cursorY + 24,
      margin: { left: margin, right: margin },
      styles: { fontSize: 7.5, cellPadding: 3.5, overflow: 'linebreak' },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
      head: [
        [
          'Form Cell / Field',
          'Source Origin (Table.Cell)',
          'DB Table',
          'DB Column (Cell)',
          'Propagates To',
          'Sync Rule',
          'Required',
        ],
      ],
      body: form.cellMappings.map((c) => [
        c.formCellLabel,
        c.sourceOrigin,
        c.dbTable,
        c.dbColumn,
        c.propagatesTo,
        c.syncRule,
        `${c.isRequired ? 'Required' : 'Optional'}${c.isDynamicOverride ? ' (Owner Override)' : ''}`,
      ]),
    });

    const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 60;
    cursorY = lastY + 20;
  });

  // Live Website Changes
  if (snapshot.liveChanges.length > 0) {
    if (cursorY > pageHeight - 130) {
      doc.addPage();
      cursorY = 36;
    }
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Live Website Changes & Configuration Sync Log', margin, cursorY);

    autoTable(doc, {
      startY: cursorY + 10,
      margin: { left: margin, right: margin },
      styles: { fontSize: 7.5, cellPadding: 3.5, overflow: 'linebreak' },
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
      head: [['Timestamp', 'Category', 'Change Title', 'Details', 'Actor']],
      body: snapshot.liveChanges.slice(0, 25).map((ch) => [
        ch.timestamp ? new Date(ch.timestamp).toLocaleString('en-IN') : '—',
        ch.category,
        ch.title,
        ch.detail,
        ch.actor || 'System',
      ]),
    });
  }

  const slug = isAll ? 'all_forms' : sanitizeFileSlug(forms[0]?.shortLabel || selectedFormKey);
  doc.save(`portal_data_flow_${slug}.pdf`);
}

function makeBorderedCell(
  text: string,
  options: { header?: boolean; bold?: boolean; widthPct?: number } = {}
): TableCell {
  const { header = false, bold = false, widthPct } = options;
  return new TableCell({
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: header
      ? { type: ShadingType.CLEAR, color: 'auto', fill: '1E3A8A' }
      : undefined,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    },
    children: [
      new Paragraph({
        spacing: { before: 40, after: 40 },
        children: [
          new TextRun({
            text: text || '—',
            bold: header || bold,
            color: header ? 'FFFFFF' : '0F172A',
            size: header ? 18 : 17,
          }),
        ],
      }),
    ],
  });
}

export async function exportDataFlowToWord(
  snapshot: DataFlowSnapshot,
  selectedFormKey: string,
  svgElement?: SVGSVGElement | null
): Promise<void> {
  const { isAll, forms, title } = resolveFormsForExport(snapshot, selectedFormKey);
  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 120 },
      children: [new TextRun({ text: title, bold: true, color: '0F172A' })],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `Generated: ${new Date(snapshot.generatedAt).toLocaleString('en-IN')}  |  UI Config v${snapshot.uiConfigVersion}  |  Forms Covered: ${forms.length}  |  PostgreSQL Tables: ${snapshot.totals.totalTables}  |  Cell Mappings: ${snapshot.totals.totalCellMappings}`,
          color: '475569',
          size: 19,
        }),
      ],
    })
  );

  // Diagram Image inside Word document
  if (svgElement) {
    try {
      const png = await rasterizeSvgElementToPng(svgElement, 1400);
      const targetW = 620;
      const targetH = Math.max(180, Math.round((png.height / Math.max(1, png.width)) * targetW));
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 120, after: 100 },
          children: [new TextRun({ text: 'Visual Data Flow Diagram', bold: true })],
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new ImageRun({
              type: 'png',
              data: png.bytes,
              transformation: {
                width: targetW,
                height: targetH,
              },
            }),
          ],
        })
      );
    } catch {
      // Skip diagram image if canvas conversion unavailable
    }
  }

  // Table-to-Table Matrix
  const edges = isAll
    ? snapshot.allEdges
    : forms.flatMap((f) => f.tableEdges);

  if (edges.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 180, after: 100 },
        children: [
          new TextRun({
            text: 'Table-to-Table & Cross-Cell Sync Relationships',
            bold: true,
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeBorderedCell('Source Table', { header: true, widthPct: 16 }),
              makeBorderedCell('Source Cells', { header: true, widthPct: 20 }),
              makeBorderedCell('Target Table', { header: true, widthPct: 16 }),
              makeBorderedCell('Target Cells', { header: true, widthPct: 20 }),
              makeBorderedCell('Data Flow Rule', { header: true, widthPct: 16 }),
              makeBorderedCell('Trigger', { header: true, widthPct: 12 }),
            ],
          }),
          ...edges.map(
            (e) =>
              new TableRow({
                children: [
                  makeBorderedCell(e.fromTable, { bold: true }),
                  makeBorderedCell(e.fromCell),
                  makeBorderedCell(e.toTable, { bold: true }),
                  makeBorderedCell(e.toCell),
                  makeBorderedCell(e.relationLabel),
                  makeBorderedCell(e.trigger),
                ],
              })
          ),
        ],
      })
    );
  }

  // Cell-to-Cell Mapping Tables per form
  forms.forEach((form) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 60 },
        children: [
          new TextRun({
            text: `${form.label} (${form.primaryTable} · ${form.recordCount} rows)`,
            bold: true,
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: `${form.summary}  ${form.isHiddenForUsers ? '[Hidden for Non-Owners]' : ''} ${form.isDisabledForUsers ? `[Locked: ${form.disabledMessage || 'Disabled'}]` : ''}`,
            color: '475569',
            size: 18,
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeBorderedCell('Form Cell / Field', { header: true, widthPct: 17 }),
              makeBorderedCell('Source Origin (Table.Cell)', { header: true, widthPct: 20 }),
              makeBorderedCell('DB Table', { header: true, widthPct: 14 }),
              makeBorderedCell('DB Column (Cell)', { header: true, widthPct: 18 }),
              makeBorderedCell('Propagates To', { header: true, widthPct: 15 }),
              makeBorderedCell('Sync Rule', { header: true, widthPct: 8 }),
              makeBorderedCell('Required', { header: true, widthPct: 8 }),
            ],
          }),
          ...form.cellMappings.map(
            (c) =>
              new TableRow({
                children: [
                  makeBorderedCell(c.formCellLabel, { bold: true }),
                  makeBorderedCell(c.sourceOrigin),
                  makeBorderedCell(c.dbTable),
                  makeBorderedCell(c.dbColumn),
                  makeBorderedCell(c.propagatesTo),
                  makeBorderedCell(c.syncRule),
                  makeBorderedCell(
                    `${c.isRequired ? 'Required' : 'Optional'}${c.isDynamicOverride ? ' (Override)' : ''}`
                  ),
                ],
              })
          ),
        ],
      })
    );
  });

  // Live Website Changes
  if (snapshot.liveChanges.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 100 },
        children: [
          new TextRun({
            text: 'Live Website Changes & Configuration Sync Log',
            bold: true,
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeBorderedCell('Timestamp', { header: true, widthPct: 18 }),
              makeBorderedCell('Category', { header: true, widthPct: 15 }),
              makeBorderedCell('Change Title', { header: true, widthPct: 25 }),
              makeBorderedCell('Details', { header: true, widthPct: 28 }),
              makeBorderedCell('Actor', { header: true, widthPct: 14 }),
            ],
          }),
          ...snapshot.liveChanges.slice(0, 25).map(
            (ch) =>
              new TableRow({
                children: [
                  makeBorderedCell(
                    ch.timestamp ? new Date(ch.timestamp).toLocaleString('en-IN') : '—'
                  ),
                  makeBorderedCell(ch.category),
                  makeBorderedCell(ch.title, { bold: true }),
                  makeBorderedCell(ch.detail),
                  makeBorderedCell(ch.actor || 'System'),
                ],
              })
          ),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const slug = isAll ? 'all_forms' : sanitizeFileSlug(forms[0]?.shortLabel || selectedFormKey);
  triggerFileDownload(blob, `portal_data_flow_${slug}.docx`);
}
