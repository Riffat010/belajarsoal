import { BookDocument } from '../types';

const DB_NAME = 'belajarsoal_area_buku_db';
const DB_VERSION = 1;
const STORE_NAME = 'books';

const openBookDatabase = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || !window.indexedDB) {
            reject(new Error('IndexedDB tidak tersedia pada browser ini.'));
            return;
        }
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
            reject(request.error || new Error('Gagal membuka penyimpanan Area Buku.'));
    });
};

const createBookId = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `book_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
};

export const getAllBooks = async (): Promise<BookDocument[]> => {
    const db = await openBookDatabase();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.getAll();
        request.onsuccess = () => {
            const list = Array.isArray(request.result) ? (request.result as BookDocument[]) : [];
            list.sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
            resolve(list);
        };
        request.onerror = () =>
            reject(request.error || new Error('Gagal membaca daftar buku dari IndexedDB.'));
    });
};

export const saveBookFile = async (file: File): Promise<BookDocument> => {
    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isMd =
        lowerName.endsWith('.md') ||
        lowerName.endsWith('.markdown') ||
        file.type === 'text/markdown' ||
        file.type === 'text/x-markdown';

    if (!isPdf && !isMd) {
        throw new Error(`Format file "${file.name}" tidak didukung. Gunakan file PDF atau Markdown (.md).`);
    }

    const data = await file.arrayBuffer();
    const textContent = isMd ? new TextDecoder('utf-8').decode(data) : undefined;

    const doc: BookDocument = {
        id: createBookId(),
        name: file.name,
        type: isPdf ? 'pdf' : 'md',
        size: file.size,
        mimeType: file.type || (isPdf ? 'application/pdf' : 'text/markdown'),
        data,
        textContent,
        uploadedAt: Date.now(),
    };

    const db = await openBookDatabase();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.put(doc);
        request.onsuccess = () => resolve(doc);
        request.onerror = () =>
            reject(request.error || new Error(`Gagal menyimpan file "${file.name}".`));
    });
};

export const deleteBook = async (id: string): Promise<void> => {
    const db = await openBookDatabase();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () =>
            reject(request.error || new Error('Gagal menghapus buku dari IndexedDB.'));
    });
};
