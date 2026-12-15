import type { MediaAsset, ProjectDocument, StyleTemplate } from '../types/editor';

const DB_NAME = 'touch-cut-db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA = 'media';
const STORE_BLOBS = 'blobs';
const STORE_TEMPLATES = 'style_templates';
const ACTIVE_PROJECT_KEY = 'touch_cut_active_project_id';
const TEMPLATES_FALLBACK_KEY = 'touch_cut_style_templates_fallback_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const store = db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_TEMPLATES)) {
        const store = db.createObjectStore(STORE_TEMPLATES, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveProjectToDb(project: ProjectDocument): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put({ ...project, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listProjectsFromDb(): Promise<ProjectDocument[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const items = (req.result as ProjectDocument[]) || [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getProjectFromDb(id: string): Promise<ProjectDocument | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve((req.result as ProjectDocument) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveMediaAssetToDb(asset: MediaAsset, blob?: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const stores = blob ? [STORE_MEDIA, STORE_BLOBS] : [STORE_MEDIA];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(STORE_MEDIA).put(asset);
    if (blob) {
      tx.objectStore(STORE_BLOBS).put(blob, asset.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listMediaAssetsFromDb(): Promise<MediaAsset[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const req = tx.objectStore(STORE_MEDIA).getAll();
    req.onsuccess = () => {
      const items = (req.result as MediaAsset[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getMediaBlobFromDb(id: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_BLOBS).get(id);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteMediaAssetFromDb(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_MEDIA, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(id);
    tx.objectStore(STORE_BLOBS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listStyleTemplatesFromDb(): Promise<StyleTemplate[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TEMPLATES, 'readonly');
      const req = tx.objectStore(STORE_TEMPLATES).getAll();
      req.onsuccess = () => {
        const items = (req.result as StyleTemplate[]) || [];
        items.sort((a, b) => {
          if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        });
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(TEMPLATES_FALLBACK_KEY);
      return raw ? (JSON.parse(raw) as StyleTemplate[]) : [];
    } catch {
      return [];
    }
  }
}

export async function saveStyleTemplateToDb(template: StyleTemplate): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
      tx.objectStore(STORE_TEMPLATES).put({ ...template, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const list = await listStyleTemplatesFromDb();
    const next = [template, ...list.filter((t) => t.id !== template.id)];
    localStorage.setItem(TEMPLATES_FALLBACK_KEY, JSON.stringify(next));
  }
}

export async function deleteStyleTemplateFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
      tx.objectStore(STORE_TEMPLATES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const list = await listStyleTemplatesFromDb();
    const next = list.filter((t) => t.id !== id);
    localStorage.setItem(TEMPLATES_FALLBACK_KEY, JSON.stringify(next));
  }
}

export async function setDefaultStyleTemplateInDb(templateId: string | null): Promise<StyleTemplate[]> {
  const existing = await listStyleTemplatesFromDb();
  const updated = existing.map((t) => ({
    ...t,
    isDefault: templateId ? t.id === templateId : false,
    updatedAt: Date.now(),
  }));
  for (const tpl of updated) {
    await saveStyleTemplateToDb(tpl);
  }
  return updated.sort((a, b) => {
    if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // ignore storage quota errors
  }
}

export function clearActiveProjectId(): void {
  try {
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface WorkspaceStorageUsage {
  projectsCount: number;
  projectsBytes: number;
  mediaCount: number;
  mediaBytes: number;
  totalBytes: number;
}

export async function measureLocalWorkspaceUsage(): Promise<WorkspaceStorageUsage> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], 'readonly');
      const projReq = tx.objectStore(STORE_PROJECTS).getAll();
      let projectsCount = 0;
      let projectsBytes = 0;
      let mediaCount = 0;
      let mediaBytes = 0;

      projReq.onsuccess = () => {
        const list = (projReq.result as ProjectDocument[]) || [];
        projectsCount = list.length;
        try {
          const json = JSON.stringify(list);
          projectsBytes = typeof Blob !== 'undefined' ? new Blob([json]).size : json.length;
        } catch {
          projectsBytes = 0;
        }
      };

      const blobReq = tx.objectStore(STORE_BLOBS).openCursor();
      blobReq.onsuccess = () => {
        const cursor = blobReq.result;
        if (cursor) {
          const val = cursor.value as Blob | undefined;
          if (val && typeof val.size === 'number') {
            mediaCount += 1;
            mediaBytes += val.size;
          }
          cursor.continue();
        }
      };

      tx.oncomplete = () =>
        resolve({
          projectsCount,
          projectsBytes,
          mediaCount,
          mediaBytes,
          totalBytes: projectsBytes + mediaBytes,
        });
      tx.onerror = () =>
        resolve({
          projectsCount,
          projectsBytes,
          mediaCount,
          mediaBytes,
          totalBytes: projectsBytes + mediaBytes,
        });
    });
  } catch {
    return {
      projectsCount: 0,
      projectsBytes: 0,
      mediaCount: 0,
      mediaBytes: 0,
      totalBytes: 0,
    };
  }
}
