import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

interface SourceDocument {
  id: string;
  role: 'exam' | 'criteria';
  title: string;
}

interface SourceManifest {
  documents: SourceDocument[];
}

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName?: string;
  hasEOL?: boolean;
}

interface ExtractedPage {
  page: number;
  width: number;
  height: number;
  textItems: PdfTextItem[];
  imageBase64?: string;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'content/sources.json');
const cacheDir = path.join(root, 'content/cache/pdfs');
const rawDir = path.join(root, 'content/raw');
const pagesDir = path.join(rawDir, 'pages');

const pdfjsDir = path.join(root, 'node_modules/pdfjs-dist/build');

const extractionHtml = `<!doctype html>
<html><head><meta charset="utf-8"></head><body>
<script type="module">
import * as pdfjsLib from '/pdfjs/pdf.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.mjs';

window.extractPdf = async (url, renderImages) => {
  const loadingTask = pdfjsLib.getDocument({ url });
  const pdf = await loadingTask.promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const textItems = [];

    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const transform = pdfjsLib.Util.transform(viewport.transform, item.transform);
      textItems.push({
        str: item.str,
        x: Number(transform[4].toFixed(2)),
        y: Number(transform[5].toFixed(2)),
        width: Number((item.width ?? 0).toFixed(2)),
        height: Number((item.height ?? Math.abs(transform[3]) ?? 0).toFixed(2)),
        fontName: item.fontName,
        hasEOL: item.hasEOL,
      });
    }

    let imageBase64;
    if (renderImages) {
      const scale = 1.8;
      const renderViewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(renderViewport.width);
      canvas.height = Math.ceil(renderViewport.height);
      const context = canvas.getContext('2d', { alpha: false });
      await page.render({ canvas, canvasContext: context, viewport: renderViewport }).promise;
      imageBase64 = canvas.toDataURL('image/webp', 0.9);
      canvas.width = 0;
      canvas.height = 0;
    }

    pages.push({
      page: pageNumber,
      width: Number(viewport.width.toFixed(2)),
      height: Number(viewport.height.toFixed(2)),
      textItems,
      imageBase64,
    });
  }

  await loadingTask.destroy();
  return pages;
};
</script>
</body></html>`;

function layoutText(pages: ExtractedPage[]): string {
  return pages
    .map((page) => {
      const lines: Array<{ y: number; items: PdfTextItem[] }> = [];
      for (const item of [...page.textItems].sort((a, b) => a.y - b.y || a.x - b.x)) {
        const line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 4);
        if (line) line.items.push(item);
        else lines.push({ y: item.y, items: [item] });
      }

      const content = lines
        .map((line) => {
          const items = line.items.sort((a, b) => a.x - b.x);
          let output = '';
          let previousEnd = 0;
          for (const item of items) {
            const gap = item.x - previousEnd;
            if (output && gap > Math.max(6, item.height * 0.28)) output += ' ';
            output += item.str;
            previousEnd = item.x + item.width;
          }
          return output.trim();
        })
        .filter(Boolean)
        .join('\n');

      return `\n--- Page ${page.page} ---\n${content}\n`;
    })
    .join('\n');
}

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as SourceManifest;
  const includeImages = process.argv.includes('--images');
  const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
  const only = onlyArg?.slice('--only='.length).split(',').filter(Boolean);

  await mkdir(rawDir, { recursive: true });
  if (includeImages) await mkdir(pagesDir, { recursive: true });

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (url.pathname === '/favicon.ico') {
        response.writeHead(204);
        response.end();
        return;
      }
      if (url.pathname === '/extract.html') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(extractionHtml);
        return;
      }
      if (url.pathname === '/pdfjs/pdf.mjs' || url.pathname === '/pdfjs/pdf.worker.mjs') {
        const filename = path.basename(url.pathname);
        const bytes = await readFile(path.join(pdfjsDir, filename));
        response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
        response.end(bytes);
        return;
      }
      if (url.pathname.startsWith('/pdf/')) {
        const id = path.basename(url.pathname, '.pdf');
        if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid document id.');
        const bytes = await readFile(path.join(cacheDir, `${id}.pdf`));
        response.writeHead(200, { 'content-type': 'application/pdf' });
        response.end(bytes);
        return;
      }
      response.writeHead(404);
      response.end('Not found');
    } catch (error) {
      response.writeHead(500, { 'content-type': 'text/plain' });
      response.end(error instanceof Error ? error.message : String(error));
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not bind extraction server.');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const page = await browser.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') console.warn(`[pdf.js] ${message.text()}`);
    });
    await page.goto(`${baseUrl}/extract.html`, { waitUntil: 'networkidle' });

    for (const doc of manifest.documents) {
      if (only && !only.includes(doc.id)) continue;
      console.log(`Extracting ${doc.id} with PDF.js`);
      const pages = (await page.evaluate(
        async ({ url, renderImages }) => {
          const extractor = (window as unknown as {
            extractPdf: (url: string, renderImages: boolean) => Promise<ExtractedPage[]>;
          }).extractPdf;
          return extractor(url, renderImages);
        },
        { url: `${baseUrl}/pdf/${doc.id}.pdf`, renderImages: includeImages },
      )) as ExtractedPage[];

      let charCount = 0;
      for (const extractedPage of pages) {
        charCount += extractedPage.textItems.reduce((sum, item) => sum + item.str.length, 0);
        if (includeImages && extractedPage.imageBase64) {
          const docPagesDir = path.join(pagesDir, doc.id);
          await mkdir(docPagesDir, { recursive: true });
          const base64 = extractedPage.imageBase64.replace(/^data:image\/webp;base64,/, '');
          await writeFile(
            path.join(docPagesDir, `page-${extractedPage.page}.webp`),
            Buffer.from(base64, 'base64'),
          );
        }
        delete extractedPage.imageBase64;
      }

      await writeFile(
        path.join(rawDir, `${doc.id}.json`),
        `${JSON.stringify({ id: doc.id, title: doc.title, extractedWith: 'pdfjs-dist', pages }, null, 2)}\n`,
      );
      await writeFile(path.join(rawDir, `${doc.id}.layout.txt`), layoutText(pages));
      console.log(`  ${pages.length} pages, ${charCount} characters`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

void main();
