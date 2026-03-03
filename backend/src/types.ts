export type ProcessEntry = {
  title: string;
  court: string;
};

export type SpreadsheetRow = {
  rowNumber: number;
  processTitle: string;
  court: string;
};

export type ComparisonItem = {
  pdfTitle: string;
  status: '✅ Correspondente' | '❌ Não encontrado na planilha';
  rowInfo: string;
  matchedRow: SpreadsheetRow | null;
};

export type ComparisonReport = {
  titular: string;
  totalPdfProcesses: number;
  totalSpreadsheetProcesses: number;
  rowsFilteredByTitular: number;
  comparisons: ComparisonItem[];
  missingFromPdf: SpreadsheetRow[];
};
