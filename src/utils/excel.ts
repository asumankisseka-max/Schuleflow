import type * as ExcelJS from 'exceljs';
import type {
  ClassPerformanceSummary,
  EducationLevel,
  ExamClass,
  MarkEntryItem,
  SchoolDatabase,
  SchoolSettings,
  StreamClass,
  StudentProfile,
  SubjectDefinition,
  UserRole,
} from '../types';
import { validateUgandanPhone } from './validation';

const MAX_SPREADSHEET_BYTES = 10 * 1024 * 1024;
const MAX_ROWS_PER_SHEET = 25000;

export interface ParsedSheetData {
  sheetName: string;
  rows: string[][];
}

export interface ParsedWorkbook {
  fileName: string;
  sheets: ParsedSheetData[];
}

export interface SubjectExcelMatchRow {
  rowNumber: number;
  admissionNo: string;
  studentName: string;
  matchedStudentId: string | null;
  matchedStudentName: string | null;
  status: 'matched' | 'unmatched' | 'duplicate' | 'invalid';
  reason?: string;
  entry: MarkEntryItem;
}

export interface SubjectExcelImportResult {
  totalRows: number;
  matchedCount: number;
  unmatchedCount: number;
  duplicateCount: number;
  invalidCount: number;
  rows: SubjectExcelMatchRow[];
}

export interface StudentDirectoryImportRow {
  rowNumber: number;
  admissionNo: string;
  fullName: string;
  gender: 'M' | 'F';
  dateOfBirth?: string;
  parentName?: string;
  parentContact?: string;
  phoneInvalid?: boolean;
  phoneError?: string;
  isDuplicate: boolean;
}

export interface StaffDirectoryImportRow {
  rowNumber: number;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  phone?: string;
  phoneInvalid?: boolean;
  phoneError?: string;
  assignedClassNames: string[];
  assignedClassIds: string[];
  isDuplicate: boolean;
}

async function loadExcelJS(): Promise<typeof ExcelJS> {
  const mod = (await import('exceljs')) as unknown as {
    default?: typeof ExcelJS;
    Workbook?: typeof ExcelJS.Workbook;
  };
  return (mod.Workbook ? mod : (mod.default ?? mod)) as typeof ExcelJS;
}

function extractCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText
        .map((part) => part.text ?? '')
        .join('')
        .trim();
    }
    if ('result' in value) {
      return extractCellText(value.result ?? null);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if ('error' in value) {
      return '';
    }
  }
  return String(value).trim();
}

function parseCsvText(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') {
        i++;
      }
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
        if (rows.length >= MAX_ROWS_PER_SHEET) break;
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0) && rows.length < MAX_ROWS_PER_SHEET) {
      rows.push(row);
    }
  }

  return rows;
}

async function saveExcelWorkbook(workbook: ExcelJS.Workbook, fileName: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function addRowsWithWidths(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  rows: Array<Array<string | number>>,
  columnWidths: number[]
) {
  const sheet = workbook.addWorksheet(sheetName);
  for (const row of rows) {
    sheet.addRow(row);
  }
  sheet.columns = columnWidths.map((width) => ({ width }));
  return sheet;
}

export async function parseExcelFile(file: File): Promise<ParsedWorkbook> {
  if (file.size > MAX_SPREADSHEET_BYTES) {
    throw new Error('Spreadsheet file exceeds 10 MB limit.');
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
    throw new Error(
      'Legacy binary .xls files are not supported. Save the file as .xlsx or .csv and retry.'
    );
  }

  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    const rows = parseCsvText(text);
    return {
      fileName: file.name,
      sheets: [{ sheetName: 'Sheet1', rows }],
    };
  }

  const buffer = await file.arrayBuffer();
  const Excel = await loadExcelJS();
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load(buffer);

  const sheets: ParsedSheetData[] = workbook.worksheets.map((worksheet) => {
    const rows: string[][] = [];
    const maxRow = Math.min(worksheet.rowCount, MAX_ROWS_PER_SHEET);
    for (let r = 1; r <= maxRow; r++) {
      const wsRow = worksheet.getRow(r);
      const colCount = wsRow.cellCount;
      const cells: string[] = [];
      for (let c = 1; c <= colCount; c++) {
        cells.push(extractCellText(wsRow.getCell(c).value));
      }
      if (cells.some((val) => val.length > 0)) {
        rows.push(cells);
      }
    }
    return {
      sheetName: worksheet.name || 'Sheet1',
      rows,
    };
  });

  return {
    fileName: file.name,
    sheets,
  };
}

function findHeaderRow(rows: string[][]): number {
  let bestIndex = 0;
  let bestScore = -1;
  const maxScan = Math.min(rows.length, 8);
  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    const nonEmpty = row.filter((c) => c.length > 0);
    if (nonEmpty.length < 2) continue;
    let score = nonEmpty.length;
    const joined = nonEmpty.join(' ').toLowerCase();
    if (/(adm|reg|id|roll)/.test(joined)) score += 6;
    if (/(name|student|pupil|learner)/.test(joined)) score += 5;
    if (/(u1|u2|u3|aoi|classwork|eot|exam|mark|score)/.test(joined)) score += 5;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = r;
    }
  }
  return bestIndex;
}

export function matchSubjectExcelRows(
  rows: string[][],
  classStudents: StudentProfile[],
  level: EducationLevel,
  subjectMaxMarks: number,
  settings: SchoolSettings
): SubjectExcelImportResult {
  const headerIdx = findHeaderRow(rows);
  const header = (rows[headerIdx] ?? []).map((h) => h.toLowerCase());

  const findCol = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));
  const admCol = findCol(/(adm|student\s*id|reg|roll|no\.?)/);
  const nameCol = findCol(/(student\s*name|full\s*name|name|learner)/);
  const u1Col = findCol(/(^u1\b|\bu1\b|classwork|aoi\s*1|aoi)/);
  const u2Col = findCol(/(^u2\b|\bu2\b|aoi\s*2)/);
  const u3Col = findCol(/(^u3\b|\bu3\b|aoi\s*3)/);
  const eotCol = findCol(/(eot|end\s*of\s*term|exam|summative)/);
  const markCol = findCol(/(mark|score|exam|total)/);
  const obsCol = findCol(/(observation|competenc|remark|comment)/);

  const studentByAdm = new Map<string, StudentProfile>();
  classStudents.forEach((s) => {
    studentByAdm.set(s.admissionNo.trim().toLowerCase(), s);
  });

  const seenAdms = new Set<string>();
  const parsedRows: SubjectExcelMatchRow[] = [];
  const cbc = settings.cbcConfig;

  const dataRows = rows.slice(headerIdx + 1);
  dataRows.forEach((row, idx) => {
    const rawAdm = (admCol >= 0 ? row[admCol] : (row[0] ?? '')).trim();
    const rawName = (nameCol >= 0 ? row[nameCol] : (row[1] ?? '')).trim();
    if (!rawAdm && !rawName) return;
    if (/^(class\s*average|average|mean|total|summary)$/i.test(rawName)) return;

    const admKey = rawAdm.toLowerCase();
    const matchedStudent = admKey ? (studentByAdm.get(admKey) ?? null) : null;

    const entry: MarkEntryItem = {};
    let invalidReason: string | undefined;

    if (level === 'olevel') {
      const u1 = u1Col >= 0 ? (row[u1Col] ?? '').trim() : '';
      const u2 = u2Col >= 0 ? (row[u2Col] ?? '').trim() : '';
      const u3 = u3Col >= 0 ? (row[u3Col] ?? '').trim() : '';
      const eot =
        eotCol >= 0 ? (row[eotCol] ?? '').trim() : markCol >= 0 ? (row[markCol] ?? '').trim() : '';
      const obs = obsCol >= 0 ? (row[obsCol] ?? '').trim() : '';
      entry.u1 = u1;
      entry.u2 = u2;
      entry.u3 = u3;
      entry.eot = eot;
      if (obs) entry.competencyObservation = obs;

      for (const [label, val, max] of [
        ['U1', u1, cbc.aoiMaxMark],
        ['U2', u2, cbc.aoiMaxMark],
        ['U3', u3, cbc.aoiMaxMark],
        ['EoT', eot, cbc.eotMaxMark],
      ] as const) {
        if (!val) continue;
        const num = Number(val);
        if (!Number.isFinite(num) || num < 0 || num > max) {
          invalidReason = `${label} value "${val}" is outside valid range 0–${max}.`;
          break;
        }
      }
    } else {
      const mCol = markCol >= 0 ? markCol : 2;
      const markVal = (row[mCol] ?? '').trim();
      entry.mark = markVal;
      if (markVal) {
        const num = Number(markVal);
        if (!Number.isFinite(num) || num < 0 || num > subjectMaxMarks) {
          invalidReason = `Mark "${markVal}" is outside valid range 0–${subjectMaxMarks}.`;
        }
      }
    }

    let status: SubjectExcelMatchRow['status'] = 'matched';
    let reason: string | undefined;

    if (!rawAdm || !matchedStudent) {
      status = 'unmatched';
      reason = rawAdm
        ? `Admission No "${rawAdm}" does not match any active student in this class.`
        : 'Missing Admission No.';
    } else if (seenAdms.has(admKey)) {
      status = 'duplicate';
      reason = `Duplicate Admission No "${rawAdm}" in uploaded sheet.`;
    } else if (invalidReason) {
      status = 'invalid';
      reason = invalidReason;
    }

    if (admKey) seenAdms.add(admKey);

    parsedRows.push({
      rowNumber: headerIdx + idx + 2,
      admissionNo: rawAdm,
      studentName: rawName || matchedStudent?.fullName || 'Unknown',
      matchedStudentId: matchedStudent?.id ?? null,
      matchedStudentName: matchedStudent?.fullName ?? null,
      status,
      reason,
      entry,
    });
  });

  return {
    totalRows: parsedRows.length,
    matchedCount: parsedRows.filter((r) => r.status === 'matched').length,
    unmatchedCount: parsedRows.filter((r) => r.status === 'unmatched').length,
    duplicateCount: parsedRows.filter((r) => r.status === 'duplicate').length,
    invalidCount: parsedRows.filter((r) => r.status === 'invalid').length,
    rows: parsedRows,
  };
}

export async function downloadSubjectMarksheetTemplate(
  streamClass: StreamClass,
  subject: SubjectDefinition,
  students: StudentProfile[],
  existingEntries: Record<string, MarkEntryItem>,
  settings: SchoolSettings,
  includeExistingMarks: boolean
): Promise<void> {
  const activeStudents = students.filter((s) => s.status === 'active');
  const isOlevel = streamClass.level === 'olevel';
  const cbc = settings.cbcConfig;

  const headers = isOlevel
    ? cbc.aoiInputMode === 'single_aoi'
      ? [
          'Admission No',
          'Student Name',
          `Classwork AoI (/${cbc.aoiMaxMark})`,
          `EoT Exam (/${cbc.eotMaxMark})`,
          'Competency Observation',
        ]
      : [
          'Admission No',
          'Student Name',
          `U1 (/${cbc.aoiMaxMark})`,
          `U2 (/${cbc.aoiMaxMark})`,
          `U3 (/${cbc.aoiMaxMark})`,
          `EoT Exam (/${cbc.eotMaxMark})`,
          'Competency Observation',
        ]
    : ['Admission No', 'Student Name', `Exam Mark (/${subject.maxMarks})`];

  const rows = activeStudents.map((stu) => {
    const entry = existingEntries[stu.id];
    if (isOlevel) {
      if (cbc.aoiInputMode === 'single_aoi') {
        return [
          stu.admissionNo,
          stu.fullName,
          includeExistingMarks ? (entry?.u1 ?? '') : '',
          includeExistingMarks ? (entry?.eot ?? '') : '',
          includeExistingMarks ? (entry?.competencyObservation ?? '') : '',
        ];
      }
      return [
        stu.admissionNo,
        stu.fullName,
        includeExistingMarks ? (entry?.u1 ?? '') : '',
        includeExistingMarks ? (entry?.u2 ?? '') : '',
        includeExistingMarks ? (entry?.u3 ?? '') : '',
        includeExistingMarks ? (entry?.eot ?? '') : '',
        includeExistingMarks ? (entry?.competencyObservation ?? '') : '',
      ];
    }
    return [stu.admissionNo, stu.fullName, includeExistingMarks ? (entry?.mark ?? '') : ''];
  });

  const wsData: Array<Array<string | number>> = [
    [`${settings.schoolName} — Subject Marksheet Template`],
    [
      `Class: ${streamClass.name} | Subject: ${subject.name} (${subject.code}) | Level: ${
        isOlevel ? "O'Level CBC" : "A'Level"
      }`,
    ],
    headers,
    ...rows,
  ];

  const Excel = await loadExcelJS();
  const wb = new Excel.Workbook();
  addRowsWithWidths(wb, 'Subject Marksheet', wsData, [
    16,
    24,
    ...(isOlevel ? [12, 12, 12, 14, 32] : [18]),
  ]);

  const safeName = `${streamClass.name}_${subject.code}`.replace(/[^a-zA-Z0-9]+/g, '_');
  await saveExcelWorkbook(
    wb,
    `${safeName}_${includeExistingMarks ? 'Current_Marks' : 'Blank_Template'}.xlsx`
  );
}

export function parseStudentDirectoryExcel(
  rows: string[][],
  existingAdmissions: Set<string>
): StudentDirectoryImportRow[] {
  const headerIdx = findHeaderRow(rows);
  const header = (rows[headerIdx] ?? []).map((h) => h.toLowerCase());
  const findCol = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));

  const admCol = findCol(/(adm|id|reg|no)/);
  const nameCol = findCol(/(name|student|learner|pupil)/);
  const genderCol = findCol(/(gender|sex)/);
  const dobCol = findCol(/(dob|birth)/);
  const parentNameCol = findCol(/(parent|guardian)/);
  const contactCol = findCol(/(contact|phone|tel|mobile)/);

  const seen = new Set<string>();
  const parsed: StudentDirectoryImportRow[] = [];

  rows.slice(headerIdx + 1).forEach((row, idx) => {
    const adm = (admCol >= 0 ? row[admCol] : (row[0] ?? '')).trim();
    const fullName = (nameCol >= 0 ? row[nameCol] : (row[1] ?? '')).trim();
    if (!adm && !fullName) return;

    const rawGender = (genderCol >= 0 ? row[genderCol] : '').trim().toUpperCase();
    const gender: 'M' | 'F' = rawGender.startsWith('F') ? 'F' : 'M';
    const key = adm.toLowerCase();
    const isDuplicate = Boolean(key && (existingAdmissions.has(key) || seen.has(key)));
    if (key) seen.add(key);

    const rawContact = contactCol >= 0 ? (row[contactCol] ?? '').trim() : '';
    const phoneCheck = validateUgandanPhone(rawContact, false);

    parsed.push({
      rowNumber: headerIdx + idx + 2,
      admissionNo: adm,
      fullName,
      gender,
      dateOfBirth: dobCol >= 0 ? (row[dobCol] ?? '').trim() : undefined,
      parentName: parentNameCol >= 0 ? (row[parentNameCol] ?? '').trim() : undefined,
      parentContact:
        phoneCheck.valid && phoneCheck.normalized ? phoneCheck.normalized : rawContact || undefined,
      phoneInvalid: rawContact.length > 0 && !phoneCheck.valid,
      phoneError: phoneCheck.error,
      isDuplicate,
    });
  });

  return parsed;
}

export async function downloadStudentImportTemplate(schoolName: string): Promise<void> {
  const wsData: Array<Array<string | number>> = [
    [
      `${schoolName} — Student Directory Import Template (Leave Admission No blank to auto-generate)`,
    ],
    [
      'Admission No (Optional)',
      'Full Name',
      'Gender (M/F)',
      'Date of Birth (YYYY-MM-DD)',
      'Parent/Guardian Name',
      'Parent Contact (+256/07...)',
    ],
    ['', 'Kiggundu Esther', 'F', '2011-04-12', 'Mr. Moses Kiggundu', '0772100220'],
  ];

  const Excel = await loadExcelJS();
  const wb = new Excel.Workbook();
  addRowsWithWidths(wb, 'Students', wsData, [24, 24, 12, 22, 24, 24]);
  await saveExcelWorkbook(wb, 'SchuleFlow_Student_Import_Template.xlsx');
}

function normalizeStaffRole(raw: string): UserRole {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (s.includes('class')) return 'class_teacher';
  if (s.includes('bursar') || s.includes('account') || s.includes('finance')) return 'bursar';
  if (s.includes('dos') || s.includes('director')) return 'dos';
  if (s.includes('head')) return 'headteacher';
  if (s.includes('admin')) return 'school_admin';
  return 'teacher';
}

export function parseStaffDirectoryExcel(
  rows: string[][],
  existingEmails: Set<string>,
  classes: StreamClass[]
): StaffDirectoryImportRow[] {
  const headerIdx = findHeaderRow(rows);
  const header = (rows[headerIdx] ?? []).map((h) => h.toLowerCase());
  const findCol = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));

  const nameCol = findCol(/(full\s*name|staff\s*name|teacher|name)/);
  const emailCol = findCol(/(email|e-mail)/);
  const userCol = findCol(/(username|user\s*id|handle)/);
  const roleCol = findCol(/(role|position|title)/);
  const phoneCol = findCol(/(phone|contact|tel|mobile|whatsapp)/);
  const classCol = findCol(/(class|stream|homeroom)/);

  const classByName = new Map(classes.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const seenEmails = new Set<string>();
  const parsed: StaffDirectoryImportRow[] = [];

  rows.slice(headerIdx + 1).forEach((row, idx) => {
    const name = (nameCol >= 0 ? row[nameCol] : (row[0] ?? '')).trim();
    const email = (emailCol >= 0 ? row[emailCol] : (row[1] ?? '')).trim().toLowerCase();
    if (!name && !email) return;

    const rawUser = (userCol >= 0 ? row[userCol] : '').trim().toLowerCase();
    const username = rawUser || email.split('@')[0] || `staff${idx + 1}`;
    const role = normalizeStaffRole(roleCol >= 0 ? (row[roleCol] ?? '') : 'teacher');
    const rawPhone = (phoneCol >= 0 ? row[phoneCol] : '').trim();
    const phoneCheck = validateUgandanPhone(rawPhone, false);

    const rawClasses = (classCol >= 0 ? row[classCol] : '')
      .split(/[,;|]/)
      .map((c) => c.trim())
      .filter(Boolean);
    const assignedClassIds = rawClasses
      .map((cname) => classByName.get(cname.toLowerCase()))
      .filter((id): id is string => Boolean(id));

    const isDuplicate = !email || existingEmails.has(email) || seenEmails.has(email);
    if (email) seenEmails.add(email);

    parsed.push({
      rowNumber: headerIdx + idx + 2,
      name,
      email,
      username,
      role,
      phone:
        phoneCheck.valid && phoneCheck.normalized ? phoneCheck.normalized : rawPhone || undefined,
      phoneInvalid: rawPhone.length > 0 && !phoneCheck.valid,
      phoneError: phoneCheck.error,
      assignedClassNames: rawClasses,
      assignedClassIds,
      isDuplicate,
    });
  });

  return parsed;
}

export async function downloadStaffImportTemplate(
  schoolName: string,
  classes: StreamClass[]
): Promise<void> {
  const sampleClass = classes[0]?.name ?? 'S.1 East';
  const wsData: Array<Array<string | number>> = [
    [`${schoolName} — Bulk Teachers & Staff Import Template`],
    [
      'Full Name',
      'Email',
      'Username',
      'Role (class_teacher / teacher / dos / bursar / headteacher / school_admin)',
      'Phone (+256/07...)',
      'Assigned Classes',
    ],
    [
      'Ms. Grace Namono',
      'gnamono@school.ac.ug',
      'gnamono',
      'class_teacher',
      '0772410885',
      sampleClass,
    ],
    ['Mr. Peter Okello', 'pokello@school.ac.ug', 'pokello', 'bursar', '+256701884210', ''],
  ];

  const Excel = await loadExcelJS();
  const wb = new Excel.Workbook();
  addRowsWithWidths(wb, 'Staff_Teachers', wsData, [24, 26, 16, 36, 20, 22]);
  await saveExcelWorkbook(wb, 'SchuleFlow_Staff_Import_Template.xlsx');
}

export async function exportClassResultsWorkbook(
  examClass: ExamClass,
  summary: ClassPerformanceSummary,
  settings: SchoolSettings
): Promise<void> {
  const Excel = await loadExcelJS();
  const wb = new Excel.Workbook();
  const isOlevel = examClass.level === 'olevel';
  const hasNcdc =
    !isOlevel &&
    summary.studentResults.some(
      (s) => s.avgSubjectWeight !== null && s.avgSubjectWeight !== undefined
    );

  const studentHeaders = [
    'Rank',
    'Admission No',
    'Student Name',
    'Gender',
    ...(isOlevel ? [] : ['Combination']),
    ...examClass.subjects.map((s) => {
      const subUsesNcdc =
        hasNcdc &&
        summary.studentResults.some((sr) => sr.subjectResults[s.id]?.gradingMode === 'ncdc_2026');
      if (isOlevel) return `${s.name} (100%)`;
      return subUsesNcdc ? `${s.name} (Avg Wt /5)` : `${s.name} (/${s.maxMarks})`;
    }),
    'Average (%)',
    ...(hasNcdc ? ['Avg Subject Weight'] : []),
    'Grade',
    ...(isOlevel ? [] : ['Total Points', 'Principal Passes']),
    'Standing',
    'Class Teacher Remark',
  ];

  const sortedStudents = [...summary.studentResults].sort((a, b) => a.rank - b.rank);
  const studentRows = sortedStudents.map((sr) => [
    sr.rank,
    sr.admissionNo,
    sr.name,
    sr.gender,
    ...(isOlevel ? [] : [sr.combinationCode ?? '—']),
    ...examClass.subjects.map((s) => {
      const cell = sr.subjectResults[s.id];
      if (cell?.exempted) return 'EX';
      if (cell?.missed) return 'ABS';
      if (
        cell?.gradingMode === 'ncdc_2026' &&
        cell.avgConstructWeight !== null &&
        cell.avgConstructWeight !== undefined
      ) {
        return Number(cell.avgConstructWeight.toFixed(1));
      }
      return cell?.numericValue !== null && cell?.numericValue !== undefined
        ? cell.numericValue
        : '—';
    }),
    sr.percentage,
    ...(hasNcdc
      ? [
          sr.avgSubjectWeight !== null && sr.avgSubjectWeight !== undefined
            ? Number(sr.avgSubjectWeight.toFixed(1))
            : '—',
        ]
      : []),
    sr.grade,
    ...(isOlevel ? [] : [sr.totalPoints, sr.principalPassesCount]),
    sr.status,
    sr.teacherRemark,
  ]);

  addRowsWithWidths(
    wb,
    'Student Results',
    [
      [`${settings.schoolName} — ${settings.termName} (${settings.academicYear})`],
      [
        `${examClass.className} · ${isOlevel ? "O'Level CBC" : hasNcdc ? "A'Level NCDC 2026" : "A'Level"} · ${examClass.examTitle} · Class Teacher: ${examClass.classTeacher}`,
      ],
      [],
      studentHeaders,
      ...studentRows,
    ],
    [
      7,
      15,
      24,
      8,
      ...(isOlevel ? [] : [12]),
      ...examClass.subjects.map(() => 18),
      14,
      ...(hasNcdc ? [18] : []),
      8,
      ...(isOlevel ? [] : [12, 14]),
      15,
      44,
    ]
  );

  const summaryRows: Array<Array<string | number>> = [
    [`${settings.schoolName} — Class Performance Summary`],
    [
      `Class: ${examClass.className} (${isOlevel ? "O'Level CBC" : hasNcdc ? "A'Level NCDC 2026" : "A'Level"})`,
      `Exam: ${examClass.examTitle}`,
      `Date: ${examClass.examDate}`,
    ],
    [],
    ['Overall Metric', 'Value'],
    ['Total Students', summary.studentResults.length],
    ['Class Mean (%)', summary.classMeanPercent],
    ['Class Median (%)', summary.classMedianPercent],
    ['Pass Rate (%)', summary.passRate],
    ['Students Passed', summary.passedCount],
    ['Students Needing Support', summary.needsSupportCount],
    [
      'Top Student',
      summary.highestStudent
        ? `${summary.highestStudent.name} (${
            isOlevel
              ? `${summary.highestStudent.percentage}%`
              : summary.highestStudent.avgSubjectWeight !== null &&
                  summary.highestStudent.avgSubjectWeight !== undefined
                ? `Avg Wt ${summary.highestStudent.avgSubjectWeight.toFixed(1)} (${summary.highestStudent.grade})`
                : `${summary.highestStudent.totalPoints} pts`
          })`
        : '—',
    ],
    [],
    [
      'Subject',
      'Code',
      'Category',
      'Max Marks',
      'Pass Mark',
      'Mean',
      'Mean (%)',
      'Median',
      'Highest',
      'Lowest',
      'Pass Rate (%)',
      'Std Dev',
    ],
    ...summary.subjectSummaries.map((sub) => [
      sub.name,
      sub.code,
      sub.category,
      sub.maxMarks,
      sub.passMark,
      sub.mean,
      sub.meanPercent,
      sub.median,
      sub.highest,
      sub.lowest,
      sub.passRate,
      sub.stdDev,
    ]),
    [],
    ['Grade', 'Descriptor', 'Student Count', 'Class Share (%)'],
    ...summary.gradeDistribution.map((g) => [g.grade, g.label, g.count, g.percent]),
  ];

  addRowsWithWidths(
    wb,
    'Class Summary',
    summaryRows,
    [24, 10, 12, 12, 12, 10, 10, 10, 10, 10, 14, 10]
  );

  if (hasNcdc) {
    const constructSheetRows: Array<Array<string | number>> = [];
    for (const sr of sortedStudents) {
      for (const sub of examClass.subjects) {
        const cell = sr.subjectResults[sub.id];
        if (!cell?.constructResults?.length) continue;
        for (const c of cell.constructResults) {
          constructSheetRows.push([
            sr.admissionNo,
            sr.name,
            sub.name,
            sub.code,
            cell.grade,
            cell.avgConstructWeight ?? '',
            `${c.code}: ${c.title}`,
            c.paper ?? '—',
            c.totalBases,
            c.totalScore,
            c.maxScore,
            c.levelName,
            c.weight,
            c.descriptor,
          ]);
        }
      }
    }

    if (constructSheetRows.length > 0) {
      addRowsWithWidths(
        wb,
        'NCDC Constructs',
        [
          [
            `${settings.schoolName} — NCDC 2026 A-Level Construct Breakdown (${examClass.className})`,
          ],
          [`Exam: ${examClass.examTitle} · Topic assessments (AOI) excluded from final grade`],
          [],
          [
            'Admission No',
            'Student Name',
            'Subject',
            'Code',
            'Subject Grade',
            'Subject Avg Wt',
            'Construct',
            'Paper',
            'Bases (N)',
            'Raw Score',
            'Max Score',
            'Level',
            'Weight',
            'Guideline Descriptor',
          ],
          ...constructSheetRows,
        ],
        [15, 24, 20, 10, 14, 14, 28, 20, 10, 12, 12, 14, 10, 52]
      );
    }
  }

  const safeFile = `${examClass.className}_${examClass.examTitle}`
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  await saveExcelWorkbook(wb, `${safeFile}_Results_Summary.xlsx`);
}

export async function exportFullSchoolExcelArchive(
  db: SchoolDatabase,
  schoolCode?: string
): Promise<void> {
  const Excel = await loadExcelJS();
  const wb = new Excel.Workbook();
  const classMap = new Map(db.classes.map((c) => [c.id, c]));
  const comboMap = new Map(db.combinations.map((c) => [c.id, c]));
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const examMap = new Map(db.exams.map((e) => [e.id, e]));
  const subjectMap = new Map(db.subjects.map((s) => [s.id, s]));

  addRowsWithWidths(
    wb,
    'School_Profile',
    [
      ['SchuleFlow School Data Archive'],
      ['Generated At', new Date().toISOString()],
      ['School Code', schoolCode ?? '—'],
      ['School Name', db.settings.schoolName],
      ['Academic Year', db.settings.academicYear],
      ['Current Term', db.settings.termName],
      ['Headteacher', db.settings.principalName],
      ['Director of Studies', db.settings.dosName],
      ['School Email', db.settings.schoolEmail],
      ['Curriculum Scope', db.settings.curriculumScope ?? 'olevel_alevel'],
      ['Total Students', db.students.length],
      ['Total Staff', db.users.length],
      ['Total Marksheets', db.marksheets.length],
    ],
    [24, 42]
  );

  addRowsWithWidths(
    wb,
    'Students',
    [
      [
        'Student ID',
        'Admission No',
        'Full Name',
        'Gender',
        'Date of Birth',
        'Class',
        'Level',
        'Combination',
        'Status',
        'Parent / Guardian',
        'Parent Contact',
      ],
      ...db.students.map((s) => {
        const cls = classMap.get(s.classId);
        const combo = s.combinationId ? comboMap.get(s.combinationId) : undefined;
        return [
          s.studentId || s.admissionNo,
          s.admissionNo,
          s.fullName,
          s.gender,
          s.dateOfBirth || '',
          cls?.name || s.classId,
          cls?.level === 'alevel' ? "A'Level" : "O'Level",
          combo?.code || '',
          s.status,
          s.parentName || '',
          s.parentContact || '',
        ];
      }),
    ],
    [16, 16, 24, 8, 14, 16, 10, 12, 12, 22, 16]
  );

  addRowsWithWidths(
    wb,
    'Classes',
    [
      [
        'Class Name',
        'Grade Level',
        'Stream',
        'Level',
        'Class Teacher',
        'Subjects Count',
        'Archived',
      ],
      ...db.classes.map((c) => [
        c.name,
        c.gradeLevel,
        c.stream || '',
        c.level === 'alevel' ? "A'Level" : "O'Level",
        userMap.get(c.classTeacherId)?.name || 'Unassigned',
        c.subjectIds.length,
        c.archived ? 'Yes' : 'No',
      ]),
    ],
    [18, 12, 14, 10, 24, 15, 10]
  );

  addRowsWithWidths(
    wb,
    'Subjects',
    [
      ['Code', 'Subject Name', 'Level', 'Category', 'Max Marks', 'Pass Mark', 'Archived'],
      ...db.subjects.map((sub) => [
        sub.code,
        sub.name,
        sub.level === 'alevel' ? "A'Level" : "O'Level",
        sub.category,
        sub.maxMarks,
        sub.passMark,
        sub.archived ? 'Yes' : 'No',
      ]),
    ],
    [12, 28, 10, 14, 12, 12, 10]
  );

  addRowsWithWidths(
    wb,
    'Staff_Directory',
    [
      ['Staff ID', 'Full Name', 'Email', 'Username', 'Role', 'Status', 'Phone', 'Last Login'],
      ...db.users.map((u) => [
        u.staffId || '—',
        u.name,
        u.email,
        u.username,
        u.role,
        u.active ? 'Active' : 'Deactivated',
        u.phone || '',
        u.lastLogin || '',
      ]),
    ],
    [16, 24, 26, 16, 16, 12, 16, 22]
  );

  addRowsWithWidths(
    wb,
    'Examinations',
    [
      [
        'Exam Name',
        'Type',
        'Term',
        'Academic Year',
        'Exam Date',
        'Submission Deadline',
        'Locked',
        'Published',
        'Archived',
      ],
      ...db.exams.map((ex) => [
        ex.name,
        ex.examType,
        ex.term,
        ex.academicYear,
        ex.examDate,
        ex.submissionDeadline,
        ex.locked ? 'Yes' : 'No',
        ex.published ? 'Yes' : 'No',
        ex.archived ? 'Yes' : 'No',
      ]),
    ],
    [26, 14, 12, 14, 14, 18, 10, 10, 10]
  );

  addRowsWithWidths(
    wb,
    'Marksheets_Summary',
    [
      [
        'Exam',
        'Class',
        'Subject',
        'Teacher',
        'Status',
        'Entries Count',
        'Version',
        'Last Modified',
      ],
      ...db.marksheets.map((ms) => [
        examMap.get(ms.examId)?.name || ms.examId,
        classMap.get(ms.classId)?.name || ms.classId,
        subjectMap.get(ms.subjectId)?.name || ms.subjectId,
        userMap.get(ms.teacherId)?.name || ms.teacherId || '—',
        ms.status,
        Object.keys(ms.entries || {}).length,
        ms.version ?? 1,
        ms.lastModified,
      ]),
    ],
    [24, 16, 22, 22, 12, 14, 10, 22]
  );

  const safePrefix = (schoolCode || db.settings.schoolName || 'SchuleFlow')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  await saveExcelWorkbook(
    wb,
    `${safePrefix}_Full_Archive_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}
