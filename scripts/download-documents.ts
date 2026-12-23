import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

interface SourceDocument {
  id: string;
  examId: string;
  role: 'exam' | 'criteria';
  title: string;
  year: number;
  phase: string;
  version: string;
  versionStatus: string;
  url: string;
  archiveKey: string;
  publisher: string;
}

interface SourceManifest {
  schemaVersion: number;
  archiveBaseUrl: string;
  documents: SourceDocument[];
}

interface LockEntry {
  id: string;
  url: string;
  archiveUrl?: string;
  resolvedUrl: string;
  fetchedAt: string;
  bytes: number;
  sha256: string;
  contentType: string;
  file: string;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'content/sources.json');
const cacheDir = path.join(root, 'content/cache/pdfs');
const lockPath = path.join(root, 'content/sources.lock.json');

function archiveUrl(base: string, key: string): string {
  return base + key.split('/').map(encodeURIComponent).join('/');
}

async function fetchPdf(url: string): Promise<Response | null> {
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(35_000),
      headers: { 'user-agent': 'Vinte-content-pipeline/0.1' },
    });
    if (!response.ok) {
      console.warn(`  ${response.status} from ${url}`);
      return null;
    }
    return response;
  } catch (error) {
    console.warn(`  failed ${url}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as SourceManifest;
  await mkdir(cacheDir, { recursive: true });

  let lock: Record<string, LockEntry> = {};
  try {
    lock = JSON.parse(await readFile(lockPath, 'utf8')) as Record<string, LockEntry>;
  } catch {
    // First download.
  }

  const skipExisting = process.argv.includes('--missing');
  let failures = 0;
  for (const doc of manifest.documents) {
    if (skipExisting && lock[doc.id]) {
      const cached = path.join(cacheDir, `${doc.id}.pdf`);
      const exists = await access(cached).then(() => true).catch(() => false);
      if (exists) {
        console.log(`Cached ${doc.id}`);
        continue;
      }
    }
    console.log(`Retrieving ${doc.id}`);
    const fallback = archiveUrl(manifest.archiveBaseUrl, doc.archiveKey);
    const response = (await fetchPdf(doc.url)) ?? (await fetchPdf(fallback));
    if (!response) {
      failures += 1;
      continue;
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    const magic = Buffer.from(bytes.subarray(0, 5)).toString('ascii');
    if (magic !== '%PDF-') {
      console.warn(`  ${doc.id} did not return a PDF (received ${magic})`);
      failures += 1;
      continue;
    }

    const file = path.join(cacheDir, `${doc.id}.pdf`);
    await writeFile(file, bytes);
    const resolvedUrl = response.url || doc.url;
    lock[doc.id] = {
      id: doc.id,
      url: doc.url,
      archiveUrl: fallback,
      resolvedUrl,
      fetchedAt: new Date().toISOString(),
      bytes: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      contentType: response.headers.get('content-type') ?? 'application/pdf',
      file: path.relative(root, file),
    };
    console.log(`  ${(bytes.byteLength / 1024).toFixed(0)} KiB, PDF verified`);
  }

  await writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  if (failures > 0) {
    console.error(`${failures} document(s) could not be retrieved.`);
    process.exitCode = 1;
  } else {
    console.log(`Retrieved and verified ${manifest.documents.length} documents.`);
  }
}

void main();
