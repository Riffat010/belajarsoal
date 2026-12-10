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
