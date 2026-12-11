import { ExamArchiveItem, Question, StartData } from '../types';

const ARCHIVE_STORAGE_KEY = 'belajarsoal_exam_archives_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'belajarsoal_active_session_v1';
export const ARCHIVE_EVENT = 'belajarsoal:archive-updated';

export type DashboardTab = 'arsip' | 'buku' | 'input';

export type ParsedSubwebRoute =
    | { kind: 'dashboard'; tab: DashboardTab }
    | {
          kind: 'cbt' | 'results';
          subjectSlug: string;
          durationMinutes: number;
          memCode: string;
          showDesmos: boolean;
      };

export interface ArchiveCardPalette {
    gradientBottom: string;
    gradientMid: string;
    shadowLight: string;
    shadowDark: string;
    accentBorder: string;
}

export const ARCHIVE_CARD_PALETTES: ArchiveCardPalette[] = [
    {
        // Deep Royal Blue -> Soft Sky
        gradientBottom: 'rgba(59, 130, 246, 0.34)',
        gradientMid: 'rgba(96, 165, 250, 0.14)',
        shadowLight: '0 14px 28px -10px rgba(59, 130, 246, 0.32)',
        shadowDark: '0 14px 30px -10px rgba(37, 99, 235, 0.45)',
        accentBorder: 'rgba(96, 165, 250, 0.32)',
    },
    {
        // Emerald / Forest Green
        gradientBottom: 'rgba(42, 131, 95, 0.36)',
        gradientMid: 'rgba(139, 187, 146, 0.16)',
        shadowLight: '0 14px 28px -10px rgba(42, 131, 95, 0.32)',
        shadowDark: '0 14px 30px -10px rgba(42, 131, 95, 0.48)',
        accentBorder: 'rgba(139, 187, 146, 0.35)',
    },
    {
        // Warm Amber / Ochre
        gradientBottom: 'rgba(217, 119, 6, 0.32)',
        gradientMid: 'rgba(245, 158, 11, 0.13)',
        shadowLight: '0 14px 28px -10px rgba(217, 119, 6, 0.30)',
        shadowDark: '0 14px 30px -10px rgba(217, 119, 6, 0.42)',
        accentBorder: 'rgba(245, 158, 11, 0.32)',
    },
    {
        // Soft Rose / Coral
        gradientBottom: 'rgba(225, 29, 72, 0.28)',
        gradientMid: 'rgba(251, 113, 133, 0.12)',
        shadowLight: '0 14px 28px -10px rgba(225, 29, 72, 0.28)',
        shadowDark: '0 14px 30px -10px rgba(225, 29, 72, 0.42)',
        accentBorder: 'rgba(251, 113, 133, 0.30)',
    },
    {
        // Teal / Cyan
        gradientBottom: 'rgba(13, 148, 136, 0.33)',
        gradientMid: 'rgba(45, 212, 191, 0.13)',
        shadowLight: '0 14px 28px -10px rgba(13, 148, 136, 0.30)',
        shadowDark: '0 14px 30px -10px rgba(20, 184, 166, 0.44)',
        accentBorder: 'rgba(45, 212, 191, 0.32)',
    },
    {
        // Olive Sage
        gradientBottom: 'rgba(99, 117, 69, 0.36)',
        gradientMid: 'rgba(155, 166, 133, 0.16)',
        shadowLight: '0 14px 28px -10px rgba(99, 117, 69, 0.32)',
        shadowDark: '0 14px 30px -10px rgba(139, 187, 146, 0.36)',
        accentBorder: 'rgba(155, 166, 133, 0.38)',
    },
];

export const createArchiveId = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `arsip_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
};

export const generateExamMemoryCode = (
    questions: Question[],
    subject: string,
    durationMinutes: number,
    idSeed?: string
): string => {
    const fingerprint = JSON.stringify({
        idSeed: idSeed || '',
        subject: (subject || '').trim(),
        durationMinutes: durationMinutes || 60,
        count: questions.length,
        items: questions.map((q) => ({
            id: q.id,
            type: q.type,
            q: (q.question || '').slice(0, 120),
            c: (q.choices || []).length,
        })),
    });

    const seeds = [0x811c9dc5, 0x9e3779b1, 0x85ebca6b, 0xc2b2ae35];
    const hashes = seeds.map((initSeed, passIdx) => {
        let h = initSeed >>> 0;
        for (let i = 0; i < fingerprint.length; i++) {
            h ^= fingerprint.charCodeAt(i) + passIdx * 31;
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        h ^= h >>> 16;
        h = Math.imul(h, 0x85ebca6b) >>> 0;
        h ^= h >>> 13;
        return h.toString(16).padStart(8, '0');
    });

    return hashes.join('');
};

export const slugifySubjectForUrl = (subject: string): string => {
    const cleaned = (subject || 'Soal Latihan')
        .trim()
        .replace(/[\/?#:%\\]+/g, ' ')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return cleaned || 'Soal-Latihan';
};

export const buildDashboardPath = (tab: DashboardTab): string => {
    switch (tab) {
        case 'buku':
            return '/areabuku';
        case 'input':
            return '/input';
        case 'arsip':
        default:
            return '/arsip';
    }
};

export const buildExamSubwebUrl = (opts: {
    subject: string;
    durationMinutes: number;
    memCode: string;
    showDesmos?: boolean;
    isResult?: boolean;
}): string => {
    const slug = encodeURIComponent(slugifySubjectForUrl(opts.subject));
    const mins = Math.max(1, Math.round(opts.durationMinutes || 60));
    const basePath = `/${slug}-${mins}:${opts.memCode}`;

    if (opts.isResult) {
        return opts.showDesmos ? `${basePath}?result&showDesmos=true` : `${basePath}?result`;
    }
    return opts.showDesmos ? `${basePath}?showDesmos=true` : basePath;
};

export const parseSubwebRoute = (pathname: string, search: string): ParsedSubwebRoute => {
    const normalizedPath = (pathname || '/').replace(/\/+$/, '') || '/';
    const lowerPath = normalizedPath.toLowerCase();

    if (lowerPath === '/areabuku') {
        return { kind: 'dashboard', tab: 'buku' };
    }
    if (lowerPath === '/input') {
        return { kind: 'dashboard', tab: 'input' };
    }
    if (lowerPath === '/arsip' || lowerPath === '/') {
        return { kind: 'dashboard', tab: 'arsip' };
    }

    if (!lowerPath.startsWith('/assets/') && !lowerPath.startsWith('/api/')) {
        let decodedPath = normalizedPath;
        try {
            decodedPath = decodeURIComponent(normalizedPath);
        } catch {
            decodedPath = normalizedPath;
        }

        const match = decodedPath.match(/^\/(.+)-(\d+):([a-f0-9]{16,64})$/i);
        if (match) {
            const params = new URLSearchParams(search || '');
            const isResult = params.has('result');
            const showDesmos = params.get('showDesmos') === 'true';
            return {
                kind: isResult ? 'results' : 'cbt',
                subjectSlug: match[1],
                durationMinutes: Number(match[2]) || 60,
                memCode: match[3].toLowerCase(),
                showDesmos,
            };
        }
    }

    return { kind: 'dashboard', tab: 'arsip' };
};

export const getExamArchives = (): ExamArchiveItem[] => {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(ARCHIVE_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter(
                (item): item is ExamArchiveItem =>
                    !!item &&
                    typeof item === 'object' &&
                    typeof item.id === 'string' &&
                    Array.isArray(item.questions)
            )
            .map((item) => ({
                ...item,
                memCode:
                    item.memCode ||
                    generateExamMemoryCode(
                        item.questions,
                        item.subject || 'Soal Latihan',
                        item.durationMinutes || 60,
                        item.id
                    ),
            }));
    } catch {
        return [];
    }
};

export const findArchiveByMemCode = (memCode: string): ExamArchiveItem | null => {
    if (!memCode) return null;
    const normalized = memCode.toLowerCase();
    const archives = getExamArchives();
    return archives.find((item) => (item.memCode || '').toLowerCase() === normalized) || null;
};

export const saveActiveCbtSession = (session: StartData & { memCode: string }): void => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
        // Ignore quota errors on transient session cache
    }
};

export const getActiveCbtSession = (): (StartData & { memCode: string }) | null => {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
            !parsed ||
            typeof parsed !== 'object' ||
            typeof parsed.memCode !== 'string' ||
            !Array.isArray(parsed.importedQuestions)
        ) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
};

export const clearActiveCbtSession = (): void => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    } catch {
        // Ignore
    }
};

export const pickNextColorIndex = (existing: ExamArchiveItem[]): number => {
    if (!existing || existing.length === 0) return 0;
    const usedLast = existing[0]?.colorIndex ?? -1;
    return (usedLast + 1) % ARCHIVE_CARD_PALETTES.length;
};

const writeArchives = (items: ExamArchiveItem[]): void => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(items));
    } catch {
        // Fallback if localStorage quota is tight: omit large embedded image data URLs in answers
        const compact = items.map((entry) => ({
            ...entry,
            answers: (entry.answers || []).map((ans) =>
                typeof ans === 'string' && ans.startsWith('data:image') && ans.length > 50000
                    ? null
                    : ans
            ),
            draftState: entry.draftState
                ? {
                      ...entry.draftState,
                      answers: (entry.draftState.answers || []).map((ans) =>
                          typeof ans === 'string' && ans.startsWith('data:image') && ans.length > 50000
                              ? null
                              : ans
                      ),
                  }
                : undefined,
        }));
        try {
            window.localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(compact));
        } catch {
            // Keep most recent items if still exceeding quota
            if (compact.length > 1) {
                window.localStorage.setItem(
                    ARCHIVE_STORAGE_KEY,
                    JSON.stringify(compact.slice(0, Math.max(1, compact.length - 1)))
                );
            }
        }
    }
    window.dispatchEvent(new Event(ARCHIVE_EVENT));
};

export const saveExamArchive = (item: ExamArchiveItem): void => {
    const existing = getExamArchives();
    const filtered = existing.filter((x) => x.id !== item.id);
    const updated = [item, ...filtered];
    writeArchives(updated);
};

export const deleteExamArchive = (id: string): void => {
    const existing = getExamArchives();
    const updated = existing.filter((x) => x.id !== id);
    writeArchives(updated);
};
