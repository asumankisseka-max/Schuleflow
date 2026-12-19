import { DEFAULT_REPORT_CARD_LAYOUT } from '../data/sampleData';
import type {
  ClassPerformanceSummary,
  ExamClass,
  ReportCardAccent,
  ReportCardLayoutConfig,
  SchoolSettings,
  StudentCalculatedResult,
} from '../types';
import { isNcdc2026ActiveForExam, normalizeALevelNcdcConfig } from './alevelNcdc';
import { getGradingScaleForLevel, getReportCardVisibleAssessments } from './calculations';
import {
  DEFAULT_UNIFORM_PRIMARY,
  DEFAULT_UNIFORM_SECONDARY,
  normalizeHexColor,
} from './schoolTheme';

const ACCENT_RGB: Record<Exclude<ReportCardAccent, 'school'>, [number, number, number]> = {
  navy: [30, 58, 138],
  emerald: [6, 95, 70],
  burgundy: [136, 19, 55],
  indigo: [55, 48, 163],
  slate: [15, 23, 42],
};

function hexToRgbTuple(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = normalizeHexColor(hex, '');
  if (!clean) return fallback;
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

function sanitizePdfText(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/\s+/g, ' ').trim();
}

async function loadImageAsDataUrl(src: string | undefined): Promise<string | null> {
  const clean = (src ?? '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:image/')) {
    return clean;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 5000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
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

function getImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp')) {
    return 'WEBP';
  }
  return 'PNG';
}

export async function downloadReportCardsPdf(params: {
  students: StudentCalculatedResult[];
  examClass: ExamClass;
  summary: ClassPerformanceSummary;
  settings: SchoolSettings;
  fileName: string;
  qrDataUrlMap?: Record<string, string>;
}): Promise<void> {
  const { students, examClass, summary, settings, fileName, qrDataUrlMap = {} } = params;
  if (students.length === 0) return;

  const layout: ReportCardLayoutConfig = {
    ...DEFAULT_REPORT_CARD_LAYOUT,
    ...(settings.reportLayout ?? {}),
  };

  const useSchool = layout.useSchoolColors === true || layout.accentColor === 'school';
  const schoolPrimaryRgb = hexToRgbTuple(
    settings.uniformPrimaryColor ?? DEFAULT_UNIFORM_PRIMARY,
    ACCENT_RGB.navy
  );
  const secondaryRgb = hexToRgbTuple(
    settings.uniformSecondaryColor ?? DEFAULT_UNIFORM_SECONDARY,
    [180, 83, 9]
  );
  const accentRgb: [number, number, number] = useSchool
    ? schoolPrimaryRgb
    : (ACCENT_RGB[layout.accentColor === 'school' ? 'navy' : layout.accentColor] ??
      schoolPrimaryRgb);

  const softAccentRgb: [number, number, number] = [
    Math.round(accentRgb[0] * 0.06 + 255 * 0.94),
    Math.round(accentRgb[1] * 0.06 + 255 * 0.94),
    Math.round(accentRgb[2] * 0.06 + 255 * 0.94),
  ];

  const isOlevel = examClass.level === 'olevel';
  const cbc = settings.cbcConfig;
  const aPolicy = settings.alevelPolicy;
  const ncdcConfig = normalizeALevelNcdcConfig(aPolicy);
  const ncdcMaxWeight = Math.max(1, ...ncdcConfig.levelBands.map((b) => b.weight));
  const scale = getGradingScaleForLevel(examClass.level, settings);
  const showGradePoints = layout.showGradePoints !== false;
  const showQr = layout.showQrCode !== false;

  const fontBump = layout.fontSizeScale === 'sm' ? -0.4 : layout.fontSizeScale === 'lg' ? 0.5 : 0;
  const densityMultiplier =
    layout.tableDensity === 'compact' ? 0.8 : layout.tableDensity === 'spacious' ? 1.28 : 1;

  const subjectCount = examClass.subjects.length;
  // Adaptive table padding so small subject counts fill the A4 page gracefully and large subject counts never spill onto page 2
  const baseTablePad =
    subjectCount >= 13 ? 1.15 : subjectCount >= 10 ? 1.55 : subjectCount >= 7 ? 2.1 : 2.75;
  const resolvedTablePad = Math.max(
    1.05,
    Math.min(3.4, Number((baseTablePad * densityMultiplier).toFixed(2)))
  );
  const resolvedTableFont = Math.max(
    6.7,
    Math.min(8.5, (subjectCount >= 13 ? 7.0 : 7.6) + fontBump)
  );

  const subjectMeanPctMap = new Map(
    summary.subjectSummaries.map((s) => [s.subjectId, s.meanPercent])
  );
  const subjectMeanMap = new Map(summary.subjectSummaries.map((s) => [s.subjectId, s.mean]));

  const logoSrc =
    layout.crestType === 'custom'
      ? (layout.customLogoDataUrl ?? settings.badgeDataUrl)
      : settings.badgeDataUrl;
  const resolvedLogo = layout.crestType === 'none' ? null : await loadImageAsDataUrl(logoSrc);

  const studentPhotoMap = new Map<string, string | null>();
  if (layout.showStudentPhoto) {
    await Promise.all(
      students.map(async (stu) => {
        if (!stu.photoDataUrl) {
          studentPhotoMap.set(stu.studentId, null);
          return;
        }
        const resolved = await loadImageAsDataUrl(stu.photoDataUrl);
        studentPhotoMap.set(stu.studentId, resolved);
      })
    );
  }

  const [{ jsPDF }, autoTableMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  for (let idx = 0; idx < students.length; idx++) {
    const stu = students[idx];
    if (idx > 0) doc.addPage('a4', 'portrait');

    // Subtle full-page border frame + optional watermark seal
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.rect(margin - 2, 8, contentWidth + 4, pageHeight - 16);

    if (layout.showWatermarkSeal) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(26);
      doc.setTextColor(241, 245, 249);
      doc.text(
        sanitizePdfText(settings.schoolName).toUpperCase().slice(0, 34),
        pageWidth / 2,
        165,
        {
          align: 'center',
          angle: 28,
        }
      );
    }

    let y = 11;
    const isModern = layout.style === 'modern';

    const stuHasNcdc =
      !isOlevel &&
      (examClass.subjects.some((s) => stu.subjectResults[s.id]?.gradingMode === 'ncdc_2026') ||
        (stu.assessedCount === 0 && isNcdc2026ActiveForExam(examClass.examDate, aPolicy)));

    // 1. Header Banner / Letterhead
    if (isModern) {
      doc.setFillColor(...accentRgb);
      doc.roundedRect(margin, y, contentWidth, 24, 1.5, 1.5, 'F');
      doc.setFillColor(...secondaryRgb);
      doc.rect(margin, y + 23.2, contentWidth, 1.0, 'F');

      if (resolvedLogo) {
        try {
          doc.setFillColor(255, 255, 255);
          doc.roundedRect(margin + 3, y + 3, 17.5, 17.5, 1, 1, 'F');
          doc.addImage(resolvedLogo, getImageFormat(resolvedLogo), margin + 3.8, y + 3.8, 16, 16);
        } catch {
          // Ignore malformed logo image
        }
      }

      const textStartX = resolvedLogo ? margin + 23 : margin + 4;
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13 + fontBump * 0.5);
      doc.text(sanitizePdfText(settings.schoolName), textStartX, y + 7.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      if (layout.schoolMotto) {
        doc.text(sanitizePdfText(layout.schoolMotto), textStartX, y + 12.8);
      }
      if (layout.schoolContact) {
        doc.text(sanitizePdfText(layout.schoolContact), textStartX, y + 17.8);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(
        sanitizePdfText(layout.reportTitle || 'Official Terminal Academic Report'),
        pageWidth - margin - 4,
        y + 7.5,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.text(
        `${isOlevel ? "O'Level CBC Report" : stuHasNcdc ? "A'Level NCDC Report" : "A'Level UACE Report"} · ${settings.academicYear}`,
        pageWidth - margin - 4,
        y + 12.8,
        { align: 'right' }
      );
      doc.text(sanitizePdfText(examClass.examTitle), pageWidth - margin - 4, y + 17.8, {
        align: 'right',
      });

      y += 28;
    } else {
      if (resolvedLogo) {
        try {
          doc.addImage(resolvedLogo, getImageFormat(resolvedLogo), margin, y, 16, 16);
        } catch {
          // Ignore malformed logo
        }
      }

      const textStartX = resolvedLogo ? margin + 19 : margin;
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14 + fontBump * 0.5);
      doc.text(sanitizePdfText(settings.schoolName), textStartX, y + 5.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      if (layout.schoolMotto) {
        doc.text(sanitizePdfText(layout.schoolMotto), textStartX, y + 10.3);
      }
      doc.text(
        sanitizePdfText(
          `${examClass.examTitle}${layout.schoolContact ? ` · ${layout.schoolContact}` : ''}`
        ),
        textStartX,
        y + 14.8
      );

      doc.setTextColor(...accentRgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(
        sanitizePdfText(layout.reportTitle || 'Official Terminal Academic Report'),
        pageWidth - margin,
        y + 5.5,
        { align: 'right' }
      );
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.text(
        isOlevel
          ? "Lower Secondary · O'Level CBC"
          : stuHasNcdc
            ? "Upper Secondary · A'Level NCDC"
            : "Upper Secondary · A'Level UACE",
        pageWidth - margin,
        y + 10.3,
        { align: 'right' }
      );
      doc.text(`Exam Date: ${examClass.examDate}`, pageWidth - margin, y + 14.8, {
        align: 'right',
      });

      y += 18.2;
      doc.setDrawColor(...accentRgb);
      doc.setLineWidth(0.75);
      doc.line(margin, y, pageWidth - margin, y);
      doc.setDrawColor(...secondaryRgb);
      doc.setLineWidth(0.35);
      doc.line(margin, y + 1.0, pageWidth - margin, y + 1.0);
      y += 4.5;
    }

    // 2. Student Metadata Row + Optional Passport Photo
    const photoData = studentPhotoMap.get(stu.studentId) ?? null;
    const hasPhotoSlot = layout.showStudentPhoto;
    const metaWidth = hasPhotoSlot ? contentWidth - 24 : contentWidth;
    const colW = metaWidth / 4;

    doc.setFontSize(7.5 + fontBump * 0.3);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.text('Student Name', margin, y + 3);
    doc.text('Admission No.', margin + colW, y + 3);
    doc.text('Class & Teacher', margin + colW * 2, y + 3);
    doc.text(layout.showClassPosition ? 'Class Position' : 'Standing', margin + colW * 3, y + 3);

    doc.setFontSize(9.4 + fontBump * 0.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(sanitizePdfText(stu.name).slice(0, 26), margin, y + 8);
    doc.text(sanitizePdfText(stu.admissionNo), margin + colW, y + 8);
    doc.setFont('helvetica', 'normal');
    doc.text(sanitizePdfText(examClass.className), margin + colW * 2, y + 8);
    doc.setFont('helvetica', 'bold');
    doc.text(
      layout.showClassPosition ? `#${stu.rank} of ${summary.studentResults.length}` : stu.status,
      margin + colW * 3,
      y + 8
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text(`Gender: ${stu.gender}`, margin, y + 12.5);
    if (!isOlevel && stu.combinationCode) {
      doc.text(`Comb: ${stu.combinationCode}`, margin + colW, y + 12.5);
    }
    doc.text(sanitizePdfText(examClass.classTeacher).slice(0, 26), margin + colW * 2, y + 12.5);

    if (hasPhotoSlot) {
      const px = pageWidth - margin - 20;
      const py = y - 0.5;
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.rect(px, py, 20, 21);
      if (photoData) {
        try {
          doc.addImage(photoData, getImageFormat(photoData), px + 0.5, py + 0.5, 19, 20);
        } catch {
          doc.setFontSize(6.5);
          doc.text('Photo', px + 10, py + 11, { align: 'center' });
        }
      } else {
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text('Passport', px + 10, py + 9.5, { align: 'center' });
        doc.text('Photo', px + 10, py + 13, { align: 'center' });
      }
      y += 22.5;
    } else {
      y += 15.5;
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, y, pageWidth - margin, y);
    y += 3.5;

    // 3. Subject Results Table
    if (isOlevel) {
      const vis = getReportCardVisibleAssessments(examClass.subjects, stu, 'olevel', cbc);
      const assessHeaders: string[] = [];
      if (cbc.aoiInputMode === 'single_aoi') {
        if (vis.showU1) assessHeaders.push('Classwork');
      } else {
        if (vis.showU1) assessHeaders.push('U1');
        if (vis.showU2) assessHeaders.push('U2');
        if (vis.showU3) assessHeaders.push('U3');
      }
      if (vis.showAoiSummary) assessHeaders.push(`AoI (${cbc.formativeWeight}%)`);
      if (vis.showEot) assessHeaders.push(`EoT (${cbc.summativeWeight}%)`);

      const headCols = [
        'Subject',
        ...(layout.showSubjectTeacher ? ['Teacher'] : []),
        ...assessHeaders,
        'Total',
        'ID',
        ...(layout.showClassAverage ? ['Avg'] : []),
        ...(layout.showSubjectRank ? ['Pos'] : []),
        'Grade',
        'Descriptor',
      ];

      const bodyRows = examClass.subjects.map((sub) => {
        const cell = stu.subjectResults[sub.id];
        const avgPct = subjectMeanPctMap.get(sub.id) ?? 0;
        const subTitle = layout.showSubjectCode ? `${sub.name} (${sub.code})` : sub.name;
        const aoiCells: string[] = [];
        if (cbc.aoiInputMode === 'single_aoi') {
          if (vis.showU1) {
            aoiCells.push(cell?.u1 !== null && cell?.u1 !== undefined ? cell.u1.toFixed(1) : '—');
          }
        } else {
          if (vis.showU1) {
            aoiCells.push(cell?.u1 !== null && cell?.u1 !== undefined ? cell.u1.toFixed(1) : '—');
          }
          if (vis.showU2) {
            aoiCells.push(cell?.u2 !== null && cell?.u2 !== undefined ? cell.u2.toFixed(1) : '—');
          }
          if (vis.showU3) {
            aoiCells.push(cell?.u3 !== null && cell?.u3 !== undefined ? cell.u3.toFixed(1) : '—');
          }
        }
        if (vis.showAoiSummary) {
          aoiCells.push(
            cell?.aoiScore20 !== null && cell?.aoiScore20 !== undefined
              ? cell.aoiScore20.toFixed(1)
              : '—'
          );
        }
        if (vis.showEot) {
          aoiCells.push(
            cell?.eotScore80 !== null && cell?.eotScore80 !== undefined
              ? cell.eotScore80.toFixed(1)
              : '—'
          );
        }

        const totalDisplay = cell?.exempted
          ? 'EX'
          : cell?.missed
            ? 'ABS'
            : cell?.percentage !== null && cell?.percentage !== undefined
              ? `${cell.percentage.toFixed(1)}%`
              : '—';

        return [
          subTitle,
          ...(layout.showSubjectTeacher ? [sub.teacher || '—'] : []),
          ...aoiCells,
          totalDisplay,
          cell?.identifier ?? '—',
          ...(layout.showClassAverage ? [`${avgPct.toFixed(1)}%`] : []),
          ...(layout.showSubjectRank ? [cell?.subjectRank ? `#${cell.subjectRank}` : '—'] : []),
          cell?.grade ?? '—',
          cell?.gradeLabel ?? '—',
        ];
      });

      const footAssessPlaceholders = assessHeaders.map((_, i) =>
        i === assessHeaders.length - 1 ? `Mean (${stu.assessedCount})` : ''
      );

      const footRow = [
        'Overall CBC Standing',
        ...(layout.showSubjectTeacher ? [''] : []),
        ...footAssessPlaceholders,
        `${stu.percentage.toFixed(1)}%`,
        '',
        ...(layout.showClassAverage ? [`${summary.classMeanPercent.toFixed(1)}%`] : []),
        ...(layout.showSubjectRank ? [layout.showClassPosition ? `#${stu.rank}` : '—'] : []),
        stu.grade,
        stu.gradeLabel,
      ];

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [headCols],
        body: bodyRows,
        foot: [footRow],
        theme: 'grid',
        styles: {
          fontSize: resolvedTableFont,
          cellPadding: resolvedTablePad,
          textColor: [30, 41, 59],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: accentRgb,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: resolvedTableFont,
        },
        footStyles: {
          fillColor: softAccentRgb,
          textColor: [15, 23, 42],
          fontStyle: 'bold',
        },
      });
      y =
        ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
          y + 40) + 5;
    } else {
      const principalSubjects = examClass.subjects.filter((s) => s.category !== 'subsidiary');
      const subsidiarySubjects = examClass.subjects.filter((s) => s.category === 'subsidiary');

      const buildALevelRows = (
        list: typeof examClass.subjects,
        vis: ReturnType<typeof getReportCardVisibleAssessments>
      ) =>
        list.map((sub) => {
          const cell = stu.subjectResults[sub.id];
          const classMean = subjectMeanMap.get(sub.id) ?? 0;
          const subTitle = layout.showSubjectCode ? `${sub.name} (${sub.code})` : sub.name;
          const assessCells: string[] = [];
          if (vis.showU1) {
            assessCells.push(
              cell?.u1 !== null && cell?.u1 !== undefined ? cell.u1.toFixed(1) : '—'
            );
          }
          if (vis.showU2) {
            assessCells.push(
              cell?.u2 !== null && cell?.u2 !== undefined ? cell.u2.toFixed(1) : '—'
            );
          }
          if (vis.showU3) {
            assessCells.push(
              cell?.u3 !== null && cell?.u3 !== undefined ? cell.u3.toFixed(1) : '—'
            );
          }
          if (vis.showEot) {
            assessCells.push(
              cell?.exempted
                ? 'EX'
                : cell?.missed
                  ? 'ABS'
                  : cell?.gradingMode === 'ncdc_2026' &&
                      cell?.avgConstructWeight !== null &&
                      cell?.avgConstructWeight !== undefined
                    ? cell.avgConstructWeight.toFixed(1)
                    : cell?.numericValue !== null && cell?.numericValue !== undefined
                      ? String(cell.numericValue)
                      : '—'
            );
          }

          return [
            subTitle,
            ...(layout.showSubjectTeacher ? [sub.teacher || '—'] : []),
            ...assessCells,
            ...(layout.showClassAverage ? [classMean.toFixed(1)] : []),
            ...(layout.showSubjectRank ? [cell?.subjectRank ? `#${cell.subjectRank}` : '—'] : []),
            cell?.grade ?? '—',
            ...(showGradePoints
              ? [
                  cell?.numericValue !== null && cell?.numericValue !== undefined
                    ? String(cell.points)
                    : '—',
                ]
              : []),
            cell?.gradeLabel ?? '—',
          ];
        });

      const principalVis = getReportCardVisibleAssessments(principalSubjects, stu, 'alevel', cbc);
      const aHead = [
        'Principal Subject',
        ...(layout.showSubjectTeacher ? ['Teacher'] : []),
        ...(principalVis.showU1 ? [stuHasNcdc ? 'U1 (AOI)' : 'U1'] : []),
        ...(principalVis.showU2 ? [stuHasNcdc ? 'U2 (AOI)' : 'U2'] : []),
        ...(principalVis.showU3 ? [stuHasNcdc ? 'U3 (AOI)' : 'U3'] : []),
        ...(principalVis.showEot ? [stuHasNcdc ? `Avg Wt (/${ncdcMaxWeight})` : 'Mark (100)'] : []),
        ...(layout.showClassAverage ? ['Class Avg'] : []),
        ...(layout.showSubjectRank ? ['Pos'] : []),
        'Grade',
        ...(showGradePoints ? ['Points'] : []),
        'Descriptor',
      ];

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [aHead],
        body: buildALevelRows(principalSubjects, principalVis),
        theme: 'grid',
        styles: {
          fontSize: resolvedTableFont + 0.2,
          cellPadding: Math.min(3.5, resolvedTablePad + 0.35),
          textColor: [30, 41, 59],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: accentRgb,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
      });
      y =
        ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
          y + 35) + 4;

      if (subsidiarySubjects.length > 0) {
        const subVis = getReportCardVisibleAssessments(subsidiarySubjects, stu, 'alevel', cbc);
        const subHead = [
          'Subsidiary Paper',
          ...(layout.showSubjectTeacher ? ['Teacher'] : []),
          ...(subVis.showU1 ? [stuHasNcdc ? 'U1 (AOI)' : 'U1'] : []),
          ...(subVis.showU2 ? [stuHasNcdc ? 'U2 (AOI)' : 'U2'] : []),
          ...(subVis.showU3 ? [stuHasNcdc ? 'U3 (AOI)' : 'U3'] : []),
          ...(subVis.showEot ? [stuHasNcdc ? `Avg Wt (/${ncdcMaxWeight})` : 'Mark (100)'] : []),
          ...(layout.showClassAverage ? ['Class Avg'] : []),
          ...(layout.showSubjectRank ? ['Pos'] : []),
          'Grade',
          ...(showGradePoints ? ['Points'] : []),
          'Standing',
        ];
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [subHead],
          body: buildALevelRows(subsidiarySubjects, subVis),
          theme: 'grid',
          styles: {
            fontSize: resolvedTableFont + 0.2,
            cellPadding: Math.min(3.4, resolvedTablePad + 0.25),
            textColor: [30, 41, 59],
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
          },
          headStyles: {
            fillColor: [71, 85, 105],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
        });
        y =
          ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
            y + 20) + 4;
      }

      const constructBodyRows: string[][] = [];
      for (const sub of examClass.subjects) {
        const cell = stu.subjectResults[sub.id];
        if (!cell?.constructResults || cell.constructResults.length === 0) continue;
        for (const c of cell.constructResults) {
          constructBodyRows.push([
            `${sub.name} (${cell.grade})`,
            `${c.code}: ${c.title}`,
            c.paper ?? '—',
            `${c.totalScore}/${c.maxScore} (N=${c.totalBases})`,
            `${c.levelName} (Wt ${c.weight})`,
            sanitizePdfText(c.descriptor),
          ]);
        }
      }

      if (constructBodyRows.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.3);
        doc.setTextColor(71, 85, 105);
        doc.text('CONSTRUCT ATTAINMENT & NCDC SUBJECT GUIDELINE DESCRIPTORS', margin, y + 1.5);
        y += 3;

        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [
            ['Subject', 'Construct', 'Paper', 'Score (N)', 'Level (Wt)', 'Guideline Descriptor'],
          ],
          body: constructBodyRows,
          theme: 'grid',
          styles: {
            fontSize: Math.max(6.1, resolvedTableFont - 0.8),
            cellPadding: 1.15,
            textColor: [30, 41, 59],
            lineColor: [203, 213, 225],
            lineWidth: 0.2,
          },
          columnStyles: {
            0: { cellWidth: 28 },
            1: { cellWidth: 34 },
            2: { cellWidth: 24 },
            3: { cellWidth: 22, halign: 'right' },
            4: { cellWidth: 24 },
            5: { cellWidth: 'auto' },
          },
          headStyles: {
            fillColor: softAccentRgb,
            textColor: [15, 23, 42],
            fontStyle: 'bold',
          },
        });
        y =
          ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
            y + 24) + 4;
      }
    }

    // Anchor summary + remarks + grading key smoothly so full page height is utilized nicely before signatures at y = 256
    const bottomFooterAnchorY = 250;
    const summaryHeight = layout.showOverallSummaryStrip ? 16 : 0;
    const remarksHeight = layout.showDosComment ? 33 : 20;
    const datesHeight =
      layout.showNextTermDate && (layout.nextTermDate || layout.nextTermClosingDate) ? 9.5 : 0;
    const keyHeight = layout.showGradingKey ? 8 : 0;
    const totalLowerHeight = summaryHeight + remarksHeight + datesHeight + keyHeight + 6;
    if (y > bottomFooterAnchorY - totalLowerHeight + 6) {
      doc.addPage('a4', 'portrait');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.rect(margin - 2, 8, contentWidth + 4, pageHeight - 16);
      y = 14;
    } else {
      y = Math.max(y, Math.min(bottomFooterAnchorY - totalLowerHeight, y + 18));
    }

    // 4. Overall Result Summary Strip
    if (layout.showOverallSummaryStrip) {
      doc.setFillColor(...softAccentRgb);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, contentWidth, 14, 1, 1, 'FD');

      const sCol = contentWidth / 4;
      const maxUacePts =
        aPolicy.maxPrincipalsCount * 6 +
        (aPolicy.includeSubsidiaryPoints ? aPolicy.maxSubsidiariesCount : 0);
      const stuHasWeight =
        stuHasNcdc && stu.avgSubjectWeight !== null && stu.avgSubjectWeight !== undefined;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        isOlevel
          ? 'Overall CBC Grade'
          : stuHasWeight
            ? 'Overall NCDC Standing'
            : 'Total UACE Points',
        margin + 3,
        y + 4.5
      );
      doc.text(
        isOlevel ? 'Term Average (%)' : stuHasWeight ? 'Avg Subject Weight' : 'Principal Passes',
        margin + sCol + 3,
        y + 4.5
      );
      doc.text('Subjects Passed', margin + sCol * 2 + 3, y + 4.5);
      doc.text('Academic Standing', margin + sCol * 3 + 3, y + 4.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 23, 42);
      doc.text(
        isOlevel
          ? `${stu.grade} · ${stu.gradeLabel}`
          : stuHasWeight
            ? `Grade ${stu.grade} · ${stu.gradeLabel}`
            : `${stu.totalPoints} / ${maxUacePts} pts`,
        margin + 3,
        y + 10.5
      );
      doc.text(
        isOlevel
          ? `${stu.percentage.toFixed(1)}%`
          : stuHasWeight
            ? `${stu.avgSubjectWeight!.toFixed(1)} / ${ncdcMaxWeight.toFixed(1)}`
            : `${stu.principalPassesCount}P + ${stu.subsidiaryPassesCount}S`,
        margin + sCol + 3,
        y + 10.5
      );
      doc.text(
        `${Math.max(0, stu.assessedCount - stu.failedSubjects.length)} / ${stu.subjectCount}`,
        margin + sCol * 2 + 3,
        y + 10.5
      );
      doc.text(stu.status, margin + sCol * 3 + 3, y + 10.5);

      y += 17.5;
    }

    // 5. Remarks Section
    const halfW = (contentWidth - 4) / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text("Class Teacher's Remark", margin, y);
    doc.text("Headteacher's Remark", margin + halfW + 4, y);
    y += 2;

    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, halfW, 13.5, 1, 1, 'FD');
    doc.roundedRect(margin + halfW + 4, y, halfW, 13.5, 1, 1, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    const teacherLines = doc.splitTextToSize(sanitizePdfText(stu.teacherRemark), halfW - 4);
    const headLines = doc.splitTextToSize(sanitizePdfText(stu.headTeacherRemark), halfW - 4);
    doc.text(teacherLines.slice(0, 3), margin + 2, y + 4.3);
    doc.text(headLines.slice(0, 3), margin + halfW + 6, y + 4.3);
    y += 16.5;

    if (layout.showDosComment) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      doc.text('Director of Studies (DOS) Comment', margin, y);
      y += 2;
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, y, contentWidth, 9, 1, 1, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(30, 41, 59);
      const dosLines = doc.splitTextToSize(sanitizePdfText(stu.dosRemark), contentWidth - 4);
      doc.text(dosLines.slice(0, 2), margin + 2, y + 4.2);
      y += 12;
    }

    // 6. Next Term Dates
    if (layout.showNextTermDate && (layout.nextTermDate || layout.nextTermClosingDate)) {
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, y, contentWidth, 7.2, 1, 1, 'FD');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      if (layout.nextTermClosingDate) {
        doc.text(`Term Closed On: ${layout.nextTermClosingDate}`, margin + 3, y + 4.8);
      }
      if (layout.nextTermDate) {
        doc.text(`Next Term Begins On: ${layout.nextTermDate}`, pageWidth - margin - 3, y + 4.8, {
          align: 'right',
        });
      }
      y += 9.8;
    }

    // 7. Grading Scale Key
    if (layout.showGradingKey) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(100, 116, 139);
      if (stuHasNcdc) {
        const ncdcGradesStr = [...ncdcConfig.gradeRanges]
          .sort((a, b) => b.minAvgWeight - a.minAvgWeight)
          .map(
            (r) =>
              `${r.grade} (${r.minAvgWeight.toFixed(1)}-${r.maxAvgWeight.toFixed(1)} ${r.label})`
          )
          .join('  |  ');
        const levelsStr = [...ncdcConfig.levelBands]
          .sort((a, b) => a.weight - b.weight)
          .map((b) => `${b.name}=${b.weight}`)
          .join(', ');
        const keyLines = doc.splitTextToSize(
          `A'Level NCDC 2026 Key (Avg Construct Wt): ${ncdcGradesStr}  |  Levels: ${levelsStr}  |  AOI report-only (excluded from final grade)`,
          contentWidth
        );
        doc.text(keyLines.slice(0, 2), margin, y + 2);
      } else {
        const sortedScale = [...scale]
          .sort((a, b) => b.minPercentage - a.minPercentage)
          .map(
            (b) =>
              `${b.grade} (${b.minPercentage}%+${!isOlevel && showGradePoints ? ` · ${b.gpa}pt` : ''})`
          )
          .join('  |  ');
        const keyLines = doc.splitTextToSize(
          `${isOlevel ? "O'Level CBC Key:" : "A'Level Principal Key:"} ${sortedScale}`,
          contentWidth
        );
        doc.text(keyLines.slice(0, 2), margin, y + 2);
      }
    }

    // 8. Signatures, Stamp & Verification QR Footer anchored neatly on bottom of A4 sheet
    const qrDataUrl = showQr ? (qrDataUrlMap[stu.studentId] ?? '') : '';
    const rightReserve = (layout.showSchoolStampBox ? 35 : 0) + (qrDataUrl ? 26 : 0);
    const sigSpan = contentWidth - rightReserve - (rightReserve > 0 ? 4 : 0);
    const sigW = sigSpan / 2;
    const sigY = 266;

    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);

    // Left signature
    doc.line(margin, sigY, margin + sigW - 5, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(sanitizePdfText(examClass.classTeacher), margin, sigY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(layout.leftSignatureLabel), margin, sigY + 7.5);

    // Right signature
    const x2 = margin + sigW;
    doc.line(x2, sigY, x2 + sigW - 5, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(sanitizePdfText(settings.principalName), x2, sigY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(layout.rightSignatureLabel), x2, sigY + 7.5);

    let rightCursorX = pageWidth - margin;

    // QR Code Verification Box
    if (qrDataUrl) {
      const qrSize = 21;
      const qrX = rightCursorX - qrSize;
      const qrY = sigY - 14;
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(qrX - 1.5, qrY - 1, qrSize + 3, qrSize + 8, 1, 1, 'FD');
      try {
        doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
      } catch {
        // Ignore malformed QR image
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.7);
      doc.setTextColor(...accentRgb);
      doc.text('SCAN TO VERIFY', qrX + qrSize / 2, qrY + qrSize + 3, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.2);
      doc.setTextColor(100, 116, 139);
      doc.text('Genuine Report Card', qrX + qrSize / 2, qrY + qrSize + 5.6, { align: 'center' });
      rightCursorX = qrX - 5;
    }

    // Official School Stamp Box
    if (layout.showSchoolStampBox) {
      const stampW = 32;
      const stampX = rightCursorX - stampW;
      doc.setDrawColor(148, 163, 184);
      doc.roundedRect(stampX, sigY - 10, stampW, 17, 1, 1);
      doc.setFontSize(6.8);
      doc.setTextColor(148, 163, 184);
      doc.text('Official School', stampX + stampW / 2, sigY - 3, { align: 'center' });
      doc.text('Stamp', stampX + stampW / 2, sigY + 0.8, { align: 'center' });
    }

    if (layout.footerNote) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(sanitizePdfText(layout.footerNote), pageWidth / 2, 285.5, { align: 'center' });
    }
  }

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}
