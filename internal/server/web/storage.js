'use strict';

const storageKey = 'grundriss.project.v1';
let project;
let storageMessage = '';
let lastSaved = null, storageConflict = false;
let storageQueue = Promise.resolve(), storageLockDb;
try {
  lastSaved = localStorage.getItem(storageKey);
  const saved = migrateProject(JSON.parse(lastSaved));
  project = saved ? validateProject(saved, saved) : emptyProject();
} catch {
  project = emptyProject();
  storageMessage = 'Gespeicherter Entwurf war nicht verfügbar.';
}
// A read/write IndexedDB transaction serializes writes on HTTP origins
// without Web Locks. The project stays in localStorage.
async function withStorageLock(write) {
  if (globalThis.navigator?.locks) {
    await navigator.locks.request(storageKey, write);
    return;
  }
  if (!globalThis.indexedDB) { write(); return; }
  storageLockDb ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('grundriss-storage-lock', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('lock');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await storageLockDb;
  await new Promise((resolve, reject) => {
    const transaction = db.transaction('lock', 'readwrite');
    transaction.objectStore('lock').get(storageKey).onsuccess = () => {
      try { write(); } catch (error) { reject(error); }
    };
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}
function save() {
  const snapshot = JSON.stringify(project);
  const state = $('save-state');
  const write = () => {
    const stored = localStorage.getItem(storageKey);
    if (stored !== lastSaved && stored !== snapshot) {
      state.textContent = 'Speicherkonflikt';
      state.dataset.issue = 'true';
      if (!storageConflict) {
        toast(
          'Ein anderer Tab hat gespeichert. Exportiere diesen Entwurf ' +
            'als JSON, bevor du die Seite neu lädst.',
        );
      }
      storageConflict = true;
      return;
    }
    if (stored !== snapshot) localStorage.setItem(storageKey, snapshot);
    lastSaved = snapshot;
    storageConflict = false;
    state.textContent = 'Lokal gespeichert';
    delete state.dataset.issue;
  };
  storageQueue = storageQueue.then(() => withStorageLock(write)).catch(
    () => {
      state.textContent = 'Nur im Arbeitsspeicher';
      state.dataset.issue = 'true';
    },
  );
}
