const DB_NAME = 'citylit-journal';
const STORE_NAME = 'photos';
const MAX_PHOTO_BYTES = 1_500_000;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open photo storage'));
  });
}

function makePhotoId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function resizedJpeg(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 24_000_000) throw new Error('Choose an image smaller than 24 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const maxDimension = 1800;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo could not be resized.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let quality = 0.82;
    let blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    while (blob && blob.size > MAX_PHOTO_BYTES && quality > 0.42) {
      quality -= 0.1;
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality)
      );
    }
    if (!blob) throw new Error('Photo could not be encoded.');
    if (blob.size > MAX_PHOTO_BYTES) throw new Error('Photo is too large to save after resizing.');
    return blob;
  } finally {
    bitmap.close();
  }
}

export async function saveJournalPhoto(file: File): Promise<{ id: string; blob: Blob }> {
  if (typeof indexedDB === 'undefined')
    throw new Error('Photo storage is not available in this browser.');
  const blob = await resizedJpeg(file);
  const id = makePhotoId();
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(blob, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Photo could not be saved.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Photo storage is full.'));
    });
    return { id, blob };
  } finally {
    db.close();
  }
}

export async function loadJournalPhoto(id: string): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openDatabase();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error('Photo could not be loaded.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteJournalPhoto(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Photo could not be removed.'));
    });
  } finally {
    db.close();
  }
}
