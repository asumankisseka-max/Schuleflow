import type { SchoolTenant, SubscriptionInvoice, SuperAdminContact } from '../types';

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function formatUgx(amount: number): string {
  return `UGX ${Math.round(amount).toLocaleString()}`;
}

export async function downloadSubscriptionInvoicePdf(
  invoice: SubscriptionInvoice,
  school?: Pick<
    SchoolTenant,
    'name' | 'schoolCode' | 'address' | 'phone' | 'email' | 'ministryRegNo'
  > | null,
  fallbackContact?: SuperAdminContact | null
): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const contact =
    (fallbackContact?.configured ? fallbackContact : null) ??
    invoice.superAdminContact ??
    fallbackContact ??
    null;

  // Header band
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('SCHULEFLOW PLATFORM INVOICE', 14, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `${clean(invoice.invoiceNumber || invoice.id)}  |  Status: ${
      invoice.status === 'paid'
        ? 'PAID'
        : invoice.status === 'overdue'
          ? 'OVERDUE'
          : invoice.status === 'draft'
            ? 'DRAFT'
            : 'ISSUED (AWAITING PAYMENT)'
    }`,
    14,
    21
  );

  // Billed To & Invoice Metadata
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('BILLED TO:', 14, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const schoolName = clean(school?.name || invoice.schoolName || 'Registered School');
  const schoolCode = clean(school?.schoolCode || invoice.schoolCode);
  doc.text(`${schoolName}${schoolCode ? ` (${schoolCode})` : ''}`, 14, 44);
  if (school?.ministryRegNo) doc.text(`MoES Reg: ${clean(school.ministryRegNo)}`, 14, 49);
  if (school?.address) doc.text(clean(school.address), 14, 54);
  if (school?.email || school?.phone) {
    doc.text(`${clean(school?.email)}  ${school?.phone ? `| ${clean(school.phone)}` : ''}`, 14, 59);
  }

  // Right column: Invoice metadata
  doc.setFont('helvetica', 'bold');
  doc.text('INVOICE SUMMARY:', 125, 38);
  doc.setFont('helvetica', 'normal');
  doc.text(`Title: ${clean(invoice.title || `${invoice.termName} Subscription`)}`, 125, 44);
  doc.text(`Term / Year: ${clean(invoice.termName)} (${clean(invoice.academicYear)})`, 125, 49);
  doc.text(`Issued Date: ${clean(invoice.issuedAt) || 'Draft'}`, 125, 54);
  doc.text(`Due Date: ${clean(invoice.dueDate) || 'Upon receipt'}`, 125, 59);
  if (invoice.paidAt) {
    doc.text(`Paid Date: ${clean(invoice.paidAt)}`, 125, 64);
  }

  const lineItems =
    invoice.lineItems && invoice.lineItems.length > 0
      ? invoice.lineItems
      : [
          {
            description: `${clean(invoice.title || invoice.termName)} (${invoice.activeStudentsCount} active students)`,
            quantity: Math.max(1, invoice.activeStudentsCount || 1),
            unitPriceUgx: invoice.unitFeeUgx || invoice.totalAmountUgx,
            amountUgx: invoice.totalAmountUgx,
          },
        ];

  autoTable(doc, {
    startY: 70,
    head: [['#', 'Description', 'Qty', 'Unit Fee', 'Amount']],
    body: lineItems.map((item, idx) => [
      String(idx + 1),
      clean(item.description),
      String(item.quantity),
      formatUgx(item.unitPriceUgx),
      formatUgx(item.amountUgx),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 3, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      2: { cellWidth: 18, halign: 'right' },
      3: { cellWidth: 34, halign: 'right' },
      4: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
  });

  const afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;
  let y = afterTableY + 8;

  // Total box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(120, y, pageWidth - 134, 14, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 58, 138);
  doc.text('TOTAL DUE:', 124, y + 9);
  doc.text(formatUgx(invoice.totalAmountUgx), pageWidth - 18, y + 9, { align: 'right' });

  y += 22;

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Invoice Notes:', 14, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const wrappedNotes = doc.splitTextToSize(clean(invoice.notes), pageWidth - 28);
    doc.text(wrappedNotes, 14, y);
    y += wrappedNotes.length * 4.5 + 6;
  }

  // Super Admin Contact Box
  if (contact) {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    const metaLines: string[] = [
      `Contact: ${clean(contact.name)}${contact.title ? ` (${clean(contact.title)})` : ''}${contact.organization ? ` - ${clean(contact.organization)}` : ''}`,
      `${contact.phone ? `Phone: ${clean(contact.phone)}` : 'Phone: N/A'}${contact.alternatePhone ? `  |  Alt: ${clean(contact.alternatePhone)}` : ''}${contact.whatsapp ? `  |  WhatsApp: ${clean(contact.whatsapp)}` : ''}`,
      `Email: ${clean(contact.email)}${contact.officeHours ? `  |  Hours: ${clean(contact.officeHours)}` : ''}`,
    ];
    if (contact.address || contact.website) {
      metaLines.push(
        [
          contact.address ? `Address: ${clean(contact.address)}` : '',
          contact.website ? `Web: ${clean(contact.website)}` : '',
        ]
          .filter(Boolean)
          .join('  |  ')
      );
    }
    const instructionLines = contact.paymentInstructions
      ? doc.splitTextToSize(
          `Payment Instructions: ${clean(contact.paymentInstructions)}`,
          pageWidth - 36
        )
      : [];
    const boxHeight = 14 + metaLines.length * 5 + instructionLines.length * 4.5 + 4;
    doc.roundedRect(14, y, pageWidth - 28, boxHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 58, 138);
    doc.text('PLATFORM SUPER ADMIN CONTACT & PAYMENT SUPPORT', 18, y + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    let lineY = y + 13;
    for (const line of metaLines) {
      doc.text(line, 18, lineY);
      lineY += 5;
    }

    if (instructionLines.length > 0) {
      doc.text(instructionLines, 18, lineY + 1);
    }
  }

  const safeFileName = (invoice.invoiceNumber || invoice.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeFileName}.pdf`);
}
