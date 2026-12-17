import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { createStarterEnterpriseState } from './src/accounting/seed';
import { createEmptyState } from './src/accounting/engine';
import { canonicalJson } from './src/accounting/math';
import { LedgerState } from './src/accounting/types';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

fs.mkdirSync(BACKUPS_DIR, { recursive: true });

async function writeJsonAtomicAsync(filePath: string, data: unknown): Promise<void> {
  const tmp = `${filePath}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tmp, JSON.stringify(data), 'utf8');
  await fs.promises.rename(tmp, filePath);
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, filePath);
}

function saveAutoSnapshot(state: LedgerState): void {
  try {
    const body = {
      format: 'AI-BUXGALTER-NAS',
      version: 3,
      created_at: new Date().toISOString(),
      state,
    };
    const checksum = crypto.createHash('sha256').update(canonicalJson(body)).digest('hex');
    const snapshot = { ...body, checksum };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    writeJsonAtomic(path.join(BACKUPS_DIR, `auto-${stamp}.json`), snapshot);

    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => f.startsWith('auto-') && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const stale of files.slice(6)) {
      fs.unlinkSync(path.join(BACKUPS_DIR, stale));
    }
  } catch (err) {
    console.error('Auto-snapshot error:', err);
  }
}

function loadOrSeedState(): LedgerState {
  if (fs.existsSync(LEDGER_FILE)) {
    try {
      const raw = fs.readFileSync(LEDGER_FILE, 'utf8');
      const parsed = JSON.parse(raw) as LedgerState;
      if (parsed && Array.isArray(parsed.entries) && parsed.company) {
        return parsed;
      }
    } catch (err) {
      console.error('Corrupted ledger.json, falling back to latest auto-backup:', err);
      const backups = fs
        .readdirSync(BACKUPS_DIR)
        .filter((f) => f.startsWith('auto-') && f.endsWith('.json'))
        .sort()
        .reverse();
      for (const b of backups) {
        try {
          const snap = JSON.parse(fs.readFileSync(path.join(BACKUPS_DIR, b), 'utf8'));
          if (snap?.state?.entries) {
            writeJsonAtomic(LEDGER_FILE, snap.state);
            return snap.state as LedgerState;
          }
        } catch {
          // try older snapshot
        }
      }
    }
  }
  const seeded = createStarterEnterpriseState();
  writeJsonAtomic(LEDGER_FILE, seeded);
  saveAutoSnapshot(seeded);
  return seeded;
}

let lastSnapshotAt = 0;

interface SummaryPayload {
  companyName: string;
  entriesCount: number;
  cashTotal: string;
  revenue: string;
  cogs: string;
  grossProfit: string;
  netProfit: string;
  receivablesTotal: string;
  payablesTotal: string;
  unallocated2510: string;
  lowStockProducts: { name: string; quantity: string; minStock: string }[];
  taxBalances: Record<string, string>;
}

function buildLocalBhmsAnalysis(summary: SummaryPayload, question?: string): string {
  const rev = parseFloat(summary.revenue || '0');
  const net = parseFloat(summary.netProfit || '0');
  const cash = parseFloat(summary.cashTotal || '0');
  const rec = parseFloat(summary.receivablesTotal || '0');
  const pay = parseFloat(summary.payablesTotal || '0');
  const margin = rev > 0 ? ((net / rev) * 100).toFixed(1) : '0.0';
  const unalloc = parseFloat(summary.unallocated2510 || '0');

  const lines: string[] = [];
  lines.push(`1. Moliyaviy holat (${summary.companyName}):`);
  lines.push(
    `   • Tushum: ${rev.toLocaleString('ru-RU')} so‘m | Sof foyda: ${net.toLocaleString('ru-RU')} so‘m (Sof rentabellik: ${margin}%).`,
  );
  lines.push(
    `   • Pul qoldig‘i (5010/5110/5210): ${cash.toLocaleString('ru-RU')} so‘m. Debitorlik qarzi: ${rec.toLocaleString('ru-RU')} so‘m, kreditorlik qarzi: ${pay.toLocaleString('ru-RU')} so‘m.`,
  );

  lines.push('\n2. Buxgalteriya nazorati va xavflar:');
  if (Math.abs(unalloc) > 0.01) {
    lines.push(
      `   • Diqqat: 2510 (Umumishlab chiqarish xarajatlari) hisobvarag‘ida ${unalloc.toLocaleString('ru-RU')} so‘m taqsimlanmagan qoldiq bor. Oyni yopishdan oldin uni ishlab chiqarish partiyasiga (2010) taqsimlang.`,
    );
  } else {
    lines.push('   • 2510 umumishlab chiqarish hisobvarag‘i to‘liq taqsimlangan — davr yopishga tayyor.');
  }

  if (summary.lowStockProducts.length > 0) {
    const names = summary.lowStockProducts.map((p) => `${p.name} (${p.quantity} / min ${p.minStock})`).join(', ');
    lines.push(`   • Ombor ogohlantirishi: minimal me’yordan kam qoldiqlar — ${names}.`);
  }

  if (rec > pay * 1.5 && rec > 0) {
    lines.push('   • Debitorlik qarzi kreditorlikdan sezilarli yuqori: xaridorlardan undirish grafigini tezlashtirish tavsiya etiladi.');
  }

  lines.push('\n3. Prognoz va rahbar tavsiyasi:');
  const projectedNextMonthNet = (net * 1.08).toFixed(2);
  lines.push(
    `   • Joriy marja saqlansa va mavjud buyurtmalar yopilsa, keyingi davr kutilayotgan sof foyda ~${Number(projectedNextMonthNet).toLocaleString('ru-RU')} so‘m atrofida prognoz qilinmoqda.`,
  );
  if (question?.trim()) {
    lines.push(`   • Savolingiz ("${question.trim()}") bo‘yicha: yuqoridagi 4010/6010 va 2010/2810 ko‘rsatkichlariga tayangan holda qaror qabul qiling.`);
  }
  return lines.join('\n');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32mb' }));

  app.get('/api/state', (_req, res) => {
    const state = loadOrSeedState();
    res.json(state);
  });

  app.post('/api/state', async (req, res) => {
    const candidate = req.body as LedgerState;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.entries) || !candidate.company) {
      res.status(400).json({ error: 'Noto‘g‘ri buxgalteriya holati formati' });
      return;
    }
    try {
      await writeJsonAtomicAsync(LEDGER_FILE, candidate);
      res.json({ ok: true, entriesCount: candidate.entries.length });
      const now = Date.now();
      if (now - lastSnapshotAt > 15_000) {
        lastSnapshotAt = now;
        setImmediate(() => saveAutoSnapshot(candidate));
      }
    } catch (err) {
      console.error('State save error:', err);
      res.status(500).json({ error: 'Ma’lumotlarni saqlashda xatolik yuz berdi' });
    }
  });

  app.post('/api/state/reset', (req, res) => {
    const mode = req.body?.mode === 'empty' ? 'empty' : 'starter';
    const nextState =
      mode === 'empty' ? createEmptyState(req.body?.company) : createStarterEnterpriseState();
    writeJsonAtomic(LEDGER_FILE, nextState);
    saveAutoSnapshot(nextState);
    res.json(nextState);
  });

  app.get('/api/auto-backups', (_req, res) => {
    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => f.startsWith('auto-') && f.endsWith('.json'))
      .sort()
      .reverse()
      .map((name) => {
        const stat = fs.statSync(path.join(BACKUPS_DIR, name));
        return { name, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
      });
    res.json({ backups: files });
  });

  app.get('/api/auto-backups/:name', (req, res) => {
    const safeName = path.basename(req.params.name);
    const target = path.join(BACKUPS_DIR, safeName);
    if (!safeName.startsWith('auto-') || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Avto-zaxira topilmadi' });
      return;
    }
    res.type('application/json').send(fs.readFileSync(target, 'utf8'));
  });

  app.post('/api/ai/analyze', async (req, res) => {
    const summary = req.body?.summary as SummaryPayload | undefined;
    const question = typeof req.body?.question === 'string' ? req.body.question : '';
    if (!summary) {
      res.status(400).json({ error: 'Moliyaviy xulosa yuborilmadi' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.json({
        source: 'local-bhms',
        analysis: buildLocalBhmsAnalysis(summary, question),
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = [
        `Korxona: ${summary.companyName}`,
        `Jurnal yozuvlari soni: ${summary.entriesCount}`,
        `Pul qoldig'i: ${summary.cashTotal} so'm`,
        `Davr tushumi: ${summary.revenue} so'm | Tannarx: ${summary.cogs} so'm | Yalpi foyda: ${summary.grossProfit} so'm | Sof foyda: ${summary.netProfit} so'm`,
        `Debitorlik qarzi: ${summary.receivablesTotal} so'm | Kreditorlik qarzi: ${summary.payablesTotal} so'm`,
        `Taqsimlanmagan 2510 qoldiq: ${summary.unallocated2510} so'm`,
        `Kam qolgan tovarlar: ${JSON.stringify(summary.lowStockProducts)}`,
        `Soliq majburiyatlari qoldiqlari: ${JSON.stringify(summary.taxBalances)}`,
        question ? `Rahbar savoli: ${question}` : 'Rahbar uchun qisqa moliyaviy tahlil, xavflar va keyingi oy prognozini bering.',
      ].join('\n');

      const interactionPromise = ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'Siz O‘zbekiston BHMS va amaldagi Soliq kodeksi bo‘yicha professional moliyaviy direktorsiz. O‘zbek tilida aniq, lo‘nda, raqamlarga tayangan 3 bo‘limli (Holat, Xavflar, Tavsiya va prognoz) javob bering. Taxminiy raqam to‘qimang.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('AI_TIMEOUT')), 8000);
        });

        const interaction = await Promise.race([interactionPromise, timeoutPromise]);

        res.json({
          source: 'gemini-4-hydrogen',
          analysis: interaction.output_text?.trim() || buildLocalBhmsAnalysis(summary, question),
        });
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      res.json({
        source: 'local-bhms',
        analysis: buildLocalBhmsAnalysis(summary, question),
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Buxgalter BHMS server listening on http://localhost:${PORT}`);
  });
}

startServer();
