import { ComparisonReport } from './types';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export async function compareFiles(pdf: File, xlsx: File): Promise<ComparisonReport> {
  const form = new FormData();
  form.append('pdf', pdf);
  form.append('xlsx', xlsx);

  const response = await fetch(`${API_URL}/api/compare`, {
    method: 'POST',
    body: form
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Falha na comparação');
  }

  return response.json();
}

export async function exportReport(report: ComparisonReport): Promise<void> {
  const response = await fetch(`${API_URL}/api/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report)
  });

  if (!response.ok) throw new Error('Falha ao exportar relatório');

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'relatorio-divergencias-jusbrasil.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}
