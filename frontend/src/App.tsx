import { useMemo, useState } from 'react';
import { compareFiles, exportReport } from './api';
import { ComparisonReport } from './types';

export function App() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xlsxFile, setXlsxFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [report, setReport] = useState<ComparisonReport | null>(null);

  const stats = useMemo(() => {
    if (!report) return null;
    const ok = report.comparisons.filter((c) => c.status.includes('✅')).length;
    const no = report.comparisons.filter((c) => c.status.includes('❌')).length;
    return { ok, no };
  }, [report]);

  const onCompare = async () => {
    if (!pdfFile || !xlsxFile) {
      setMessage('Selecione os arquivos PDF e XLSX.');
      return;
    }

    setLoading(true);
    setMessage('Processando arquivos...');

    try {
      const result = await compareFiles(pdfFile, xlsxFile);
      setReport(result);
      setMessage('Comparação concluída com sucesso.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Erro inesperado.');
    } finally {
      setLoading(false);
    }
  };

  const onExport = async () => {
    if (!report) return;
    try {
      await exportReport(report);
      setMessage('Relatório exportado com sucesso.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao exportar.');
    }
  };

  return (
    <main className="container">
      <section className="card">
        <h1>Comparador Jusbrasil (React + TypeScript)</h1>
        <p className="sub">Projeto modular com frontend React e backend TypeScript.</p>

        <div className="grid">
          <div>
            <label>PDF do Jusbrasil</label>
            <input type="file" accept="application/pdf" onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)} />
          </div>
          <div>
            <label>Planilha Excel (.xlsx)</label>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => setXlsxFile(e.target.files?.[0] ?? null)}
            />
          </div>
        </div>

        <div className="actions">
          <button onClick={onCompare} disabled={loading}>{loading ? 'Comparando...' : 'Comparar arquivos'}</button>
          <button onClick={onExport} disabled={!report}>Exportar relatório</button>
        </div>

        {message && <div className="msg">{message}</div>}
      </section>

      {report && stats && (
        <section className="card">
          <h2>Relatório</h2>
          <div className="stats">
            <div className="stat"><span>Titular</span><b>{report.titular}</b></div>
            <div className="stat"><span>Processos no PDF</span><b>{report.totalPdfProcesses}</b></div>
            <div className="stat"><span>Processos na planilha</span><b>{report.totalSpreadsheetProcesses}</b></div>
            <div className="stat"><span>Correspondentes</span><b>{stats.ok}</b></div>
            <div className="stat"><span>Não encontrados</span><b>{stats.no}</b></div>
          </div>

          <h3>Comparação por processo</h3>
          <table>
            <thead><tr><th>#</th><th>Processo (PDF)</th><th>Status</th><th>Linha Excel</th></tr></thead>
            <tbody>
              {report.comparisons.map((item, idx) => (
                <tr key={`${item.pdfTitle}-${idx}`}>
                  <td>{idx + 1}</td>
                  <td>{item.pdfTitle}</td>
                  <td>{item.status}</td>
                  <td>{item.rowInfo}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Planilha não encontrada no PDF</h3>
          <table>
            <thead><tr><th>Linha</th><th>Processo</th><th>Tribunal/Comarca</th></tr></thead>
            <tbody>
              {report.missingFromPdf.length === 0 ? (
                <tr><td colSpan={3}>Nenhuma pendência.</td></tr>
              ) : report.missingFromPdf.map((row) => (
                <tr key={row.rowNumber}>
                  <td>{row.rowNumber}</td>
                  <td>{row.processTitle}</td>
                  <td>{row.court}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
