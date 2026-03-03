import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { compareData, exportReport, extractExcelData, extractPdfData } from './compare.js';
import { ComparisonReport } from './types.js';

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/compare', upload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'xlsx', maxCount: 1 }]), async (req, res) => {
  try {
    const files = req.files as { [field: string]: Express.Multer.File[] };
    const pdfFile = files?.pdf?.[0];
    const xlsxFile = files?.xlsx?.[0];

    if (!pdfFile || !xlsxFile) {
      return res.status(400).json({ error: 'Envie os arquivos PDF e XLSX.' });
    }

    const [pdfData, excelRows] = await Promise.all([
      extractPdfData(pdfFile.buffer),
      Promise.resolve(extractExcelData(xlsxFile.buffer))
    ]);

    const report = compareData(pdfData, excelRows);
    return res.json(report);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Erro ao processar os arquivos.' });
  }
});

app.post('/api/export', (req, res) => {
  try {
    const report = req.body as ComparisonReport;
    const file = exportReport(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="relatorio-divergencias-jusbrasil.xlsx"');
    res.send(file);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao exportar relatório.' });
  }
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`Backend rodando em http://localhost:${port}`);
});
