import { randomUUID } from 'node:crypto';
import { chromium, type Browser } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { getProject } from './projects';
import { paginateForTemplate } from './initial-data';

// ---------- Job registry (in-memory) ----------
// Stash on `globalThis` so dev-server HMR doesn't wipe in-flight jobs.

export type JobStatus = 'running' | 'done' | 'error';

export type Job = {
  id: string;
  projectId: string;
  format: 'png' | 'pdf';
  slideIndexes: number[];
  slideLabels: string[];
  status: JobStatus;
  total: number;
  built: number;
  currentLabel: string;
  error?: string;
  file?: { bytes: Uint8Array; filename: string; mime: string };
  startedAt: number;
  finishedAt?: number;
};

declare global {
  // eslint-disable-next-line no-var
  var __exportJobs: Map<string, Job> | undefined;
  // eslint-disable-next-line no-var
  var __exportBrowser: Browser | null | undefined;
}

const jobs: Map<string, Job> = globalThis.__exportJobs ?? new Map();
globalThis.__exportJobs = jobs;

// Evict finished jobs after ~10 minutes to bound memory.
const JOB_TTL_MS = 10 * 60 * 1000;
function evictExpired() {
  const now = Date.now();
  for (const [id, j] of jobs) {
    if (j.finishedAt && now - j.finishedAt > JOB_TTL_MS) jobs.delete(id);
  }
}

async function getBrowser(): Promise<Browser> {
  if (globalThis.__exportBrowser && globalThis.__exportBrowser.isConnected()) {
    return globalThis.__exportBrowser;
  }
  globalThis.__exportBrowser = await chromium.launch({ headless: true });
  return globalThis.__exportBrowser!;
}

export function getJob(id: string): Job | undefined {
  evictExpired();
  return jobs.get(id);
}

export function dropJob(id: string) {
  jobs.delete(id);
}

export type StartJobInput = {
  projectId: string;
  format: 'png' | 'pdf';
  slides?: number[] | 'all';
  /** Absolute base URL the headless browser should hit. */
  baseUrl: string;
};

export function startExportJob(input: StartJobInput): { jobId: string; job: Job } | { error: string } {
  evictExpired();
  const project = getProject(input.projectId);
  if (!project) return { error: 'project not found' };
  const slides = paginateForTemplate(project.state.template, project.state.games);
  const all = slides.map((_, i) => i);
  const indexes =
    input.slides === 'all' || !input.slides
      ? all
      : input.slides.filter((i) => Number.isInteger(i) && i >= 0 && i < slides.length);
  if (indexes.length === 0) return { error: 'no slides selected' };

  const labels = indexes.map((i) => {
    const s = slides[i];
    if (s.kind === 'title') return `Title · ${s.categoryName}`;
    if (s.kind === 'market-title') return `${s.variant === 'part' ? 'Part' : 'Trend'} · ${s.title}`;
    return s.games.map((g) => `#${g.index} ${g.title}`).join(' · ');
  });

  const id = randomUUID();
  const job: Job = {
    id,
    projectId: input.projectId,
    format: input.format,
    slideIndexes: indexes,
    slideLabels: labels,
    status: 'running',
    total: indexes.length,
    built: 0,
    currentLabel: labels[0] ?? '',
    startedAt: Date.now(),
  };
  jobs.set(id, job);

  // Kick off the async work. Errors land in job.error.
  void runJob(job, input.baseUrl, project.name);

  return { jobId: id, job };
}

async function runJob(job: Job, baseUrl: string, projectName: string): Promise<void> {
  try {
    const browser = await getBrowser();
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const pngs: Uint8Array[] = [];

    try {
      for (let i = 0; i < job.slideIndexes.length; i++) {
        // Reflect the slide we're about to render before we start waiting.
        job.currentLabel = job.slideLabels[i] ?? '';
        const slideIdx = job.slideIndexes[i];
        const url = `${baseUrl}/projects/${job.projectId}/slide/${slideIdx}`;
        await page.goto(url, { waitUntil: 'networkidle', timeout: 45_000 });
        await page
          .waitForFunction(
            () => Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0),
            null,
            { timeout: 20_000 },
          )
          .catch(() => null);
        await page.waitForTimeout(200);
        const buf = await page.screenshot({
          type: 'png',
          clip: { x: 0, y: 0, width: 1920, height: 1080 },
        });
        pngs.push(buf);
        job.built = i + 1;
      }
    } finally {
      await page.close();
      await context.close();
    }

    const filenameBase = sanitizeFilename(projectName || 'report');

    if (job.format === 'png') {
      if (pngs.length === 1) {
        job.file = {
          bytes: pngs[0],
          filename: `${filenameBase}-slide-${job.slideIndexes[0] + 1}.png`,
          mime: 'image/png',
        };
      } else {
        const zip = await makeZip(
          pngs.map((png, idx) => ({
            name: `${filenameBase}-slide-${job.slideIndexes[idx] + 1}.png`,
            data: png,
          })),
        );
        job.file = { bytes: zip, filename: `${filenameBase}-slides.zip`, mime: 'application/zip' };
      }
    } else {
      const pdf = await PDFDocument.create();
      for (const png of pngs) {
        const img = await pdf.embedPng(png);
        const p = pdf.addPage([1920, 1080]);
        p.drawImage(img, { x: 0, y: 0, width: 1920, height: 1080 });
      }
      const bytes = await pdf.save();
      job.file = { bytes, filename: `${filenameBase}.pdf`, mime: 'application/pdf' };
    }
    job.status = 'done';
    job.finishedAt = Date.now();
  } catch (err) {
    job.status = 'error';
    job.error = err instanceof Error ? err.message : String(err);
    job.finishedAt = Date.now();
  }
}

function sanitizeFilename(s: string): string {
  return s.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, '-').slice(0, 64) || 'report';
}

// ---------- minimal store-only ZIP ----------

export async function makeZip(files: { name: string; data: Uint8Array }[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const crc = crc32(f.data);
    const size = f.data.length;
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);
    chunks.push(lfh);
    chunks.push(f.data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);

    offset += lfh.length + f.data.length;
  }
  const centralSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) {
    out.set(c, p);
    p += c.length;
  }
  for (const c of central) {
    out.set(c, p);
    p += c.length;
  }
  out.set(eocd, p);
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
