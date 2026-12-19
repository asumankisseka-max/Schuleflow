import type { jsPDF } from 'jspdf';
import type {
  IdCardDesignConfig,
  ParentActivationSlip,
  PublicSchoolBranding,
  StudentIdCardRecord,
} from '../types';
import { generateQrCodeDataUrl } from './qrCode';
import { getContrastTextColor, mixHex, normalizeHexColor } from './schoolTheme';

export { generateQrCodeDataUrl };

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, '#1e3a8a').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

async function resolveImageDataUrl(src: string | null | undefined): Promise<string | null> {
  const clean = (src ?? '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:image/')) return clean;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 240;
        canvas.height = img.naturalHeight || 240;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = clean;
  });
}

function imgFmt(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

function drawContrastText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  bgHex: string,
  opts?: Parameters<jsPDF['text']>[3]
) {
  const contrast = getContrastTextColor(bgHex);
  const [r, g, b] = hexToRgb(contrast);
  doc.setTextColor(r, g, b);
  doc.text(text, x, y, opts);
}

export async function downloadStudentIdCardsPdf(params: {
  cards: StudentIdCardRecord[];
  design: IdCardDesignConfig;
  school: PublicSchoolBranding & { address?: string; phone?: string; academicYear?: string };
  fileName: string;
}): Promise<void> {
  const { cards, design, school, fileName } = params;
  if (cards.length === 0) return;

  const { jsPDF } = await import('jspdf');
  const isVertical = design.templateId === 'vertical_badge';
  const doc = new jsPDF({
    orientation: isVertical ? 'portrait' : 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const primary = normalizeHexColor(design.primaryColor, '#1e3a8a');
  const secondary = normalizeHexColor(design.secondaryColor, '#b45309');
  const accent = normalizeHexColor(design.accentColor, '#0f766e');
  const [pR, pG, pB] = hexToRgb(primary);
  const [sR, sG, sB] = hexToRgb(secondary);
  const [aR, aG, aB] = hexToRgb(accent);

  const logoData = await resolveImageDataUrl(design.logoUrl || school.logoUrl);

  // CR80 card dimensions (mm)
  const cardW = isVertical ? 54 : 85.6;
  const cardH = isVertical ? 85.6 : 54;
  const gapX = 10;
  const gapY = 10;
  const cols = isVertical ? 3 : 3;
  const rows = isVertical ? 3 : 3;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const startX = (pageW - (cols * cardW + (cols - 1) * gapX)) / 2;
  const startY = (pageH - (rows * cardH + (rows - 1) * gapY)) / 2;
  const perPage = cols * rows;

  for (let idx = 0; idx < cards.length; idx++) {
    if (idx > 0 && idx % perPage === 0) {
      doc.addPage();
    }
    const card = cards[idx];
    const slot = idx % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    const [photoData, qrData] = await Promise.all([
      design.showPhoto ? resolveImageDataUrl(card.photoDataUrl) : Promise.resolve(null),
      generateQrCodeDataUrl(card.qrUrl, '#0f172a'),
    ]);

    // Cut guide border
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);

    if (design.templateId === 'executive_dark') {
      const darkBg = mixHex(primary, '#020617', 0.45);
      const [dR, dG, dB] = hexToRgb(darkBg);
      doc.setFillColor(dR, dG, dB);
      doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

      doc.setFillColor(sR, sG, sB);
      doc.rect(x, y + 11.5, cardW, 1.4, 'F');

      if (logoData) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3, y + 2.2, 8, 8, 1.5, 1.5, 'F');
        doc.addImage(logoData, imgFmt(logoData), x + 3.5, y + 2.7, 7, 7);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      drawContrastText(doc, school.name.toUpperCase().slice(0, 34), x + 13, y + 6, darkBg);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(sR, sG, sB);
      doc.text(design.cardTitle.toUpperCase(), x + 13, y + 9.5);

      // Photo frame
      if (design.showPhoto) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3.5, y + 15.5, 19, 23, 1.5, 1.5, 'F');
        if (photoData) {
          doc.addImage(photoData, imgFmt(photoData), x + 4, y + 16, 18, 22);
        } else {
          doc.setFontSize(6);
          doc.setTextColor(100, 116, 139);
          doc.text('PHOTO', x + 13, y + 27, { align: 'center' });
        }
      }

      const infoX = design.showPhoto ? x + 25 : x + 4;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      drawContrastText(doc, card.fullName.slice(0, 24), infoX, y + 19.5, darkBg);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      let lineY = y + 24;
      if (design.showAdmissionNo) {
        drawContrastText(doc, `ADM: ${card.admissionNo}`, infoX, lineY, darkBg);
        lineY += 4.2;
      }
      const clsLine =
        design.showStream && card.stream ? `${card.className}` : card.gradeLevel || card.className;
      drawContrastText(doc, `CLASS: ${clsLine}`, infoX, lineY, darkBg);
      lineY += 4.2;
      if (design.showAcademicYear) {
        drawContrastText(doc, `YEAR: ${card.academicYear}`, infoX, lineY, darkBg);
      }

      // White QR inset box
      if (qrData) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + cardW - 21.5, y + 28.5, 18, 18, 1.2, 1.2, 'F');
        doc.addImage(qrData, 'PNG', x + cardW - 20.5, y + 29.5, 16, 16);
      }

      if (design.showValidityBanner) {
        doc.setFillColor(aR, aG, aB);
        doc.rect(x, y + cardH - 5.5, cardW, 5.5, 'F');
        doc.setFontSize(5.2);
        drawContrastText(
          doc,
          `SCAN QR TO VERIFY & ACCESS REPORTS · ${school.schoolCode}`,
          x + cardW / 2,
          y + cardH - 2,
          accent,
          { align: 'center' }
        );
      }
      continue;
    }

    if (isVertical) {
      // Vertical badge 54 x 85.6mm
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

      doc.setFillColor(pR, pG, pB);
      doc.roundedRect(x, y, cardW, 20, 2.5, 2.5, 'F');
      doc.rect(x, y + 10, cardW, 10, 'F');

      doc.setFillColor(sR, sG, sB);
      doc.rect(x, y + 19.2, cardW, 1.3, 'F');

      if (logoData) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + (cardW - 8) / 2, y + 2, 8, 8, 1.5, 1.5, 'F');
        doc.addImage(logoData, imgFmt(logoData), x + (cardW - 7) / 2, y + 2.5, 7, 7);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      drawContrastText(
        doc,
        school.name.toUpperCase().slice(0, 28),
        x + cardW / 2,
        y + 13.5,
        primary,
        {
          align: 'center',
        }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.2);
      drawContrastText(
        doc,
        design.cardTitle.toUpperCase().slice(0, 28),
        x + cardW / 2,
        y + 17.2,
        primary,
        {
          align: 'center',
        }
      );

      // Photo centered
      if (design.showPhoto) {
        doc.setDrawColor(pR, pG, pB);
        doc.setLineWidth(0.5);
        doc.roundedRect(x + 16, y + 22.5, 22, 25, 1.5, 1.5, 'S');
        if (photoData) {
          doc.addImage(photoData, imgFmt(photoData), x + 16.4, y + 22.9, 21.2, 24.2);
        }
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(card.fullName.slice(0, 26), x + cardW / 2, y + 52, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(51, 65, 85);
      if (design.showAdmissionNo) {
        doc.text(`ADM: ${card.admissionNo}`, x + cardW / 2, y + 56, { align: 'center' });
      }
      const clsLine =
        design.showStream && card.stream ? card.className : card.gradeLevel || card.className;
      doc.text(`CLASS: ${clsLine}`, x + cardW / 2, y + 59.5, { align: 'center' });
      if (design.showAcademicYear) {
        doc.text(`YEAR: ${card.academicYear}`, x + cardW / 2, y + 63, { align: 'center' });
      }

      if (qrData) {
        doc.addImage(qrData, 'PNG', x + (cardW - 15) / 2, y + 64.5, 15, 15);
      }

      if (design.showValidityBanner) {
        doc.setFillColor(aR, aG, aB);
        doc.rect(x, y + cardH - 5, cardW, 5, 'F');
        doc.setFontSize(4.8);
        drawContrastText(
          doc,
          `${school.schoolCode} · OFFICIAL STUDENT ID`,
          x + cardW / 2,
          y + cardH - 1.8,
          accent,
          {
            align: 'center',
          }
        );
      }
      continue;
    }

    // Horizontal white-base templates: classic_crest, modern_stripe, minimal_academic
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    if (design.templateId === 'modern_stripe') {
      // Left bold color stripe
      doc.setFillColor(pR, pG, pB);
      doc.rect(x, y, 7.5, cardH, 'F');
      doc.setFillColor(sR, sG, sB);
      doc.rect(x + 7.5, y, 1.5, cardH, 'F');

      if (logoData) {
        doc.addImage(logoData, imgFmt(logoData), x + 11.5, y + 3, 9, 9);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(pR, pG, pB);
      doc.text(school.name.toUpperCase().slice(0, 32), x + 22.5, y + 6.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.4);
      doc.setTextColor(aR, aG, aB);
      doc.text(design.cardTitle.toUpperCase(), x + 22.5, y + 10);
      doc.setDrawColor(226, 232, 240);
      doc.line(x + 11.5, y + 13.5, x + cardW - 3, y + 13.5);
    } else if (design.templateId === 'minimal_academic') {
      doc.setFillColor(pR, pG, pB);
      doc.rect(x, y, cardW, 2.5, 'F');
      doc.setFillColor(sR, sG, sB);
      doc.rect(x, y + 2.5, cardW, 0.9, 'F');
      if (logoData) {
        doc.addImage(logoData, imgFmt(logoData), x + 3.5, y + 5, 8.5, 8.5);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(school.name.toUpperCase().slice(0, 34), x + 13.5, y + 8.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.3);
      doc.setTextColor(pR, pG, pB);
      doc.text(design.cardTitle.toUpperCase(), x + 13.5, y + 11.8);
      doc.setDrawColor(226, 232, 240);
      doc.line(x + 3.5, y + 14.5, x + cardW - 3.5, y + 14.5);
    } else {
      // classic_crest
      doc.setFillColor(pR, pG, pB);
      doc.rect(x, y, cardW, 13, 'F');
      doc.setFillColor(sR, sG, sB);
      doc.rect(x, y + 13, cardW, 1.3, 'F');
      if (logoData) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3, y + 2, 9, 9, 1.5, 1.5, 'F');
        doc.addImage(logoData, imgFmt(logoData), x + 3.5, y + 2.5, 8, 8);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      drawContrastText(doc, school.name.toUpperCase().slice(0, 34), x + 14, y + 6.3, primary);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.4);
      drawContrastText(
        doc,
        `${design.cardTitle.toUpperCase()}${design.mottoLine ? ` · ${design.mottoLine.slice(0, 26)}` : ''}`,
        x + 14,
        y + 10.2,
        primary
      );
    }

    const contentOffset = design.templateId === 'modern_stripe' ? 11.5 : 3.8;

    if (design.showPhoto) {
      doc.setDrawColor(pR, pG, pB);
      doc.setLineWidth(0.35);
      doc.roundedRect(x + contentOffset, y + 16.5, 18.5, 22, 1.2, 1.2, 'S');
      if (photoData) {
        doc.addImage(photoData, imgFmt(photoData), x + contentOffset + 0.4, y + 16.9, 17.7, 21.2);
      } else {
        doc.setFontSize(5.5);
        doc.setTextColor(148, 163, 184);
        doc.text('PHOTO', x + contentOffset + 9.25, y + 28, { align: 'center' });
      }
    }

    const textX = design.showPhoto ? x + contentOffset + 21 : x + contentOffset;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(card.fullName.slice(0, 24), textX, y + 20.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);
    let ty = y + 25;
    if (design.showAdmissionNo) {
      doc.text(`ADM NO: ${card.admissionNo}`, textX, ty);
      ty += 4.3;
    }
    const clsText =
      design.showStream && card.stream ? card.className : card.gradeLevel || card.className;
    doc.text(`CLASS: ${clsText}`, textX, ty);
    ty += 4.3;
    if (design.showAcademicYear) {
      doc.text(`YEAR: ${card.academicYear}`, textX, ty);
      ty += 4.3;
    }
    doc.setTextColor(aR, aG, aB);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.text('VALID STUDENT PASS', textX, Math.min(ty, y + 43));

    if (qrData) {
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x + cardW - 21, y + 27.5, 17.5, 17.5, 1, 1, 'S');
      doc.addImage(qrData, 'PNG', x + cardW - 20.2, y + 28.3, 16, 16);
    }

    if (design.showValidityBanner) {
      doc.setFillColor(aR, aG, aB);
      doc.rect(
        design.templateId === 'modern_stripe' ? x + 9 : x,
        y + cardH - 5.2,
        design.templateId === 'modern_stripe' ? cardW - 9 : cardW,
        5.2,
        'F'
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      drawContrastText(
        doc,
        `SCAN QR CODE TO VERIFY STUDENT & ACCESS REPORTS · ${school.schoolCode}`,
        x + (design.templateId === 'modern_stripe' ? 9 + (cardW - 9) / 2 : cardW / 2),
        y + cardH - 1.8,
        accent,
        { align: 'center' }
      );
    }
  }

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export async function downloadParentActivationSlipPdf(
  slip: ParentActivationSlip,
  primaryHex = '#1e3a8a'
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const primary = normalizeHexColor(primaryHex, '#1e3a8a');
  const [pR, pG, pB] = hexToRgb(primary);

  doc.setFillColor(pR, pG, pB);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  drawContrastText(doc, slip.schoolName.toUpperCase(), 16, 13, primary);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  drawContrastText(
    doc,
    'PARENT PORTAL ACCOUNT ACTIVATION INSTRUCTIONS (OFFLINE / ZERO-SMS)',
    16,
    21,
    primary
  );

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Prepared for: ${slip.fullName}`, 16, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Telephone: ${slip.phone}`, 16, 46);
  doc.text(
    `Activation Code Expires: ${new Date(slip.expiresAt).toLocaleDateString('en-UG', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })}`,
    16,
    52
  );

  // Credential box
  doc.setDrawColor(pR, pG, pB);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(16, 60, 178, 44, 2, 2, 'FD');

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('1. School Code:', 22, 70);
  doc.text('2. Parent Username:', 22, 81);
  doc.text('3. One-Time Activation Code:', 22, 92);

  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(slip.schoolCode, 82, 70);
  doc.text(slip.username, 82, 81);
  doc.setTextColor(pR, pG, pB);
  doc.text(slip.activationCode, 82, 92);

  // Linked children
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Linked Student(s):', 16, 118);
  let y = 126;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  for (const child of slip.linkedChildren) {
    doc.text(
      `• ${child.fullName} — Adm: ${child.admissionNo} (${child.className}) [${child.relationship}]`,
      20,
      y
    );
    y += 6.5;
  }

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('How to Activate Your Parent Portal Account:', 16, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const steps = [
    `1. Open the SchuleFlow portal on your phone or computer (${slip.portalUrl || window.location.origin}).`,
    '2. Tap "Activate Parent Account" on the sign-in page.',
    '3. Enter the School Code, Parent Username, and One-Time Activation Code above.',
    '4. Choose your own private password (minimum 8 characters with letters & numbers).',
    '5. Once activated, sign in anytime or scan your child’s Student ID QR / Report Card QR to read published reports.',
  ];
  for (const step of steps) {
    const lines = doc.splitTextToSize(step, 176);
    doc.text(lines, 18, y);
    y += lines.length * 5.2 + 2;
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Keep this slip confidential. This activation code works once and expires automatically after 14 days.',
    16,
    275
  );

  doc.save(`Parent_Activation_${slip.username}.pdf`);
}
