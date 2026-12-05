import { AutoSaveDraft } from '../types';

const STORAGE_KEY = 'cbt_autosave_drafts_v1';
export const AUTO_SAVE_EVENT = 'cbt-autosave-changed';

const emitChange = () => {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(AUTO_SAVE_EVENT));
    }
};

export const createAutoSaveId = (): string => {
    return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
};

export const getAutoSaveDrafts = (): AutoSaveDraft[] => {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } catch {
        return [];
    }
};

export const getAutoSaveDraftById = (id: string): AutoSaveDraft | undefined => {
    return getAutoSaveDrafts().find((d) => d.id === id);
};

export const saveAutoSaveDraft = (draft: AutoSaveDraft): void => {
    if (typeof window === 'undefined') return;

    const sanitizedDraft: AutoSaveDraft = {
        ...draft,
        sourceText: (draft.sourceText || '').slice(0, 25000),
        materialText: (draft.materialText || '').slice(0, 30000),
        updatedAt: Date.now(),
    };

    const existing = getAutoSaveDrafts().filter((d) => d.id !== sanitizedDraft.id);
    const updated = [sanitizedDraft, ...existing];

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        emitChange();
    } catch {
        // Fallback if localStorage quota is tight: keep only most recent drafts and trim materialText
        try {
            const compactDraft: AutoSaveDraft = {
                ...sanitizedDraft,
                materialText: sanitizedDraft.materialText.slice(0, 10000),
            };
            const trimmed = [compactDraft, ...existing.slice(0, 4)];
            localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
            emitChange();
        } catch (err) {
            console.warn('[AutoSave] Gagal menyimpan draft ke localStorage:', err);
        }
    }
};

export const deleteAutoSaveDraft = (id: string): void => {
    if (typeof window === 'undefined' || !id) return;
    try {
        const existing = getAutoSaveDrafts();
        const filtered = existing.filter((d) => d.id !== id);
        if (filtered.length !== existing.length) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
            emitChange();
        }
    } catch (err) {
        console.warn('[AutoSave] Gagal menghapus draft dari localStorage:', err);
    }
};

export const buildExamJsonString = (
    questions: any[],
    meta?: { subject?: string; duration?: string | number }
): string => {
    const storedSubject =
        typeof window !== 'undefined' ? localStorage.getItem('detectedSubjectName') || '' : '';
    const storedDuration =
        typeof window !== 'undefined' ? localStorage.getItem('detectedDuration') || '' : '';

    const resolvedSubject =
        (typeof meta?.subject === 'string' && meta.subject.trim()) ||
        storedSubject.trim() ||
        'Umum';

    let resolvedDuration = '';
    if (typeof meta?.duration === 'number' && meta.duration > 0) {
        resolvedDuration = `${meta.duration} Menit`;
    } else if (typeof meta?.duration === 'string' && meta.duration.trim()) {
        resolvedDuration = meta.duration.trim();
    } else if (storedDuration.trim()) {
        resolvedDuration = storedDuration.trim();
    } else {
        resolvedDuration = '60 Menit';
    }

    return JSON.stringify(
        {
            subject: resolvedSubject,
            duration: resolvedDuration,
            questions,
        },
        null,
        2
    );
};

export const copyTextToClipboard = async (text: string): Promise<boolean> => {
    if (typeof window === 'undefined' || !text) return false;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // Fallback to textarea execCommand below
    }
    try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return ok;
    } catch {
        return false;
    }
};
