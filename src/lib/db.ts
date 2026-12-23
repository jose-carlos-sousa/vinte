import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ExamPack, QuickItem } from '../../shared/types';
import type { ProgressState } from './progress-model';

interface VinteDB extends DBSchema {
  packs: { key: string; value: ExamPack };
  quick: { key: string; value: QuickItem };
  progress: { key: string; value: ProgressState };
}

let database: Promise<IDBPDatabase<VinteDB>> | null = null;

function db(): Promise<IDBPDatabase<VinteDB>> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable.'));
  database ??= openDB<VinteDB>('vinte', 1, {
    upgrade(instance) {
      if (!instance.objectStoreNames.contains('packs')) instance.createObjectStore('packs');
      if (!instance.objectStoreNames.contains('quick')) instance.createObjectStore('quick');
      if (!instance.objectStoreNames.contains('progress')) instance.createObjectStore('progress');
    },
  });
  return database;
}

export async function savePack(pack: ExamPack): Promise<void> {
  const instance = await db();
  await instance.put('packs', pack, pack.id);
}

export async function getSavedPack(id: string): Promise<ExamPack | null> {
  try {
    return (await (await db()).get('packs', id)) ?? null;
  } catch {
    return null;
  }
}

export async function getSavedPacks(): Promise<ExamPack[]> {
  try {
    return await (await db()).getAll('packs');
  } catch {
    return [];
  }
}

export async function deleteSavedPack(id: string): Promise<void> {
  await (await db()).delete('packs', id);
}

export async function saveQuickPack(items: QuickItem[]): Promise<void> {
  const instance = await db();
  const transaction = instance.transaction('quick', 'readwrite');
  await transaction.store.clear();
  for (const item of items) await transaction.store.put(item, item.id);
  await transaction.done;
}

export async function getQuickPack(): Promise<QuickItem[]> {
  try {
    return await (await db()).getAll('quick');
  } catch {
    return [];
  }
}

export async function hasQuickPack(): Promise<boolean> {
  try {
    return (await (await db()).count('quick')) > 0;
  } catch {
    return false;
  }
}

export async function readProgress(): Promise<ProgressState | null> {
  try {
    return (await (await db()).get('progress', 'main')) ?? null;
  } catch {
    return null;
  }
}

export async function writeProgress(state: ProgressState): Promise<void> {
  try {
    await (await db()).put('progress', state, 'main');
  } catch {
    // Private browsing or unavailable IndexedDB: progress remains in memory for this session.
  }
}
