import pdf from 'pdf-parse';
import * as XLSX from 'xlsx';
import { ComparisonReport, ProcessEntry, SpreadsheetRow } from './types.js';

const ABBREVIATIONS: Record<string, string> = {
  'gab': 'gabinete',
  'des': 'desembargador',
  'dr': 'doutor',
  'sr': 'senhor',
  'sra': 'senhora',
  'ltda': 'limitada',
  'cia': 'companhia',
  'adv': 'advogado',
  'advs': 'advogados',
  'com': 'comercio'
};

const normalize = (value = ''): string => {
  const base = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return base
    .split(' ')
    .map((token) => ABBREVIATIONS[token] ?? token)
    .join(' ')
    .trim();
};

const tokenOverlap = (a: string, b: string): number => {
  const ta = new Set(normalize(a).split(' ').filter(Boolean));
  const tb = new Set(normalize(b).split(' ').filter(Boolean));
  if (!ta.size || !tb.size) return 0;

  let common = 0;
  for (const t of ta) if (tb.has(t)) common += 1;
  return common / Math.max(ta.size, tb.size);
};

const flexMatch = (a: string, b: string): boolean => {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  return tokenOverlap(na, nb) >= 0.65;
};

const extractTitular = (lines: string[]): string => {
  const cpfRegex = /(cpf\s*[:\-]?)?\d{3}\.?\d{3}\.?\d{3}\-?\d{2}/i;

  for (let i = 0; i < lines.length; i += 1) {
    if (cpfRegex.test(lines[i]) || normalize(lines[i]) === 'cpf') {
      for (let j = i - 1; j >= Math.max(0, i - 8); j -= 1) {
        const candidate = lines[j];
        if (candidate && /[a-z]/i.test(candidate) && !cpfRegex.test(candidate)) {
          return candidate;
        }
      }
    }
  }
  return '';
};

const extractProcesses = (lines: string[]): ProcessEntry[] => {
  const processes: ProcessEntry[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const txt = lines[i];
    if (/\s[xX]\s/.test(txt) || /\sversus\s/i.test(txt)) {
      const next = lines[i + 1] ?? '';
      const after = lines[i + 2] ?? '';
      let court = '';
      if (/[·•]/.test(next) || /\b(TRT|TJ|TRF|STJ|STF|vara|comarca)\b/i.test(next)) court = next;
      else if (/[·•]/.test(after) || /\b(TRT|TJ|TRF|STJ|STF|vara|comarca)\b/i.test(after)) court = after;
      processes.push({ title: txt, court });
    }
  }

  const unique: ProcessEntry[] = [];
  const seen = new Set<string>();
  for (const process of processes) {
    const key = `${normalize(process.title)}|${normalize(process.court)}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(process);
    }
  }
  return unique;
};

export const extractPdfData = async (buffer: Buffer) => {
  const parsed = await pdf(buffer);
  const lines = parsed.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    titular: extractTitular(lines),
    processes: extractProcesses(lines)
  };
};

export const extractExcelData = (buffer: Buffer): SpreadsheetRow[] => {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as Array<Array<string>>;

  return rows
    .map((row, idx) => ({
      rowNumber: idx + 1,
      processTitle: String(row[1] ?? '').trim(),
      court: String(row[3] ?? '').trim()
    }))
    .filter((row) => row.processTitle || row.court);
};

export const compareData = (
  pdfData: Awaited<ReturnType<typeof extractPdfData>>,
  excelRows: SpreadsheetRow[]
): ComparisonReport => {
  const titularNorm = normalize(pdfData.titular);
  const candidateRows = excelRows.filter(
    (row) => titularNorm && (normalize(row.processTitle).includes(titularNorm) || normalize(row.court).includes(titularNorm))
  );

  const baseRows = candidateRows.length ? candidateRows : excelRows;

  const comparisons = pdfData.processes.map((proc) => {
    let best: { row: SpreadsheetRow; titleMatch: boolean; score: number } | null = null;

    for (const row of baseRows) {
      const titleMatch = flexMatch(proc.title, row.processTitle);
      const score = titleMatch ? tokenOverlap(proc.title, row.processTitle) + 1 : 0;
      if (!best || score > best.score) best = { row, titleMatch, score };
      if (titleMatch && score > 1.9) break;
    }

    if (best?.titleMatch) {
      return {
        pdfTitle: proc.title,
        status: '✅ Correspondente' as const,
        matchedRow: best.row,
        rowInfo: `Linha ${best.row.rowNumber}`
      };
    }

    return {
      pdfTitle: proc.title,
      status: '❌ Não encontrado na planilha' as const,
      matchedRow: null,
      rowInfo: '-'
    };
  });

  const missingFromPdf = baseRows.filter(
    (row) => !pdfData.processes.some((proc) => flexMatch(proc.title, row.processTitle))
  );

  return {
    titular: pdfData.titular || '(não identificado)',
    totalPdfProcesses: pdfData.processes.length,
    totalSpreadsheetProcesses: baseRows.length,
    rowsFilteredByTitular: candidateRows.length,
    comparisons,
    missingFromPdf
  };
};

export const exportReport = (report: ComparisonReport): Buffer => {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['Campo', 'Valor'],
    ['Titular (PDF)', report.titular],
    ['Processos no PDF', report.totalPdfProcesses],
    ['Processos na planilha (escopo)', report.totalSpreadsheetProcesses],
    ['Linhas filtradas por titular', report.rowsFilteredByTitular]
  ];

  const comparisonRows = [['Processo PDF', 'Status', 'Linha Excel', 'Processo Excel', 'Tribunal Excel']];
  report.comparisons.forEach((c) => {
    comparisonRows.push([
      c.pdfTitle,
      c.status,
      c.matchedRow?.rowNumber ?? '',
      c.matchedRow?.processTitle ?? '',
      c.matchedRow?.court ?? ''
    ]);
  });

  const missingRows = [['Linha Excel', 'Processo Excel (B)', 'Tribunal/Comarca (D)']];
  report.missingFromPdf.forEach((m) => missingRows.push([m.rowNumber, m.processTitle, m.court]));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Resumo');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(comparisonRows), 'Comparacao');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(missingRows), 'NaoEncontradosPDF');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
};
