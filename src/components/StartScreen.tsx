import React, { useState, useEffect, useRef, ChangeEvent } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
    StartData,
    Question,
    ExamArchiveItem,
    BookDocument,
} from '../types';
import { svgToPngBase64 } from '../services/geminiService';
import {
    getExamArchives,
    deleteExamArchive,
    ARCHIVE_EVENT,
    ARCHIVE_CARD_PALETTES,
    DashboardTab,
} from '../services/archiveService';
import {
    getAllBooks,
    saveBookFile,
    deleteBook,
} from '../services/bookStorageService';
import { autoFormatMathInText, preprocessLatexForMathJax } from '../utils/mathUtils';
import {
    compileTikzToPngDataUrl,
    extractEmbeddedTikz,
    hasTikzEnvironment,
} from '../services/latexExportService';
import {
    FileJson,
    BookOpen,
    Folder,
    Play,
    BarChart3,
    Trash2,
    AlertCircle,
    Upload,
    ArrowLeft,
} from 'lucide-react';
import ConfirmationModal from './ConfirmationModal';

interface StartScreenProps {
    onStart: (data: StartData) => void;
    onViewArchiveResult: (archive: ExamArchiveItem) => void;
    activeView?: DashboardTab;
    onViewChange?: (view: DashboardTab) => void;
}

type DashboardView = DashboardTab;

const compileMarkdownSafely = (markdown: string): string => {
    const mathBlocks: string[] = [];
    const codeBlocks: string[] = [];

    let protectedText = markdown.replace(/```[\s\S]*?```/g, (match) => {
        const idx = codeBlocks.length;
        codeBlocks.push(match);
        return `@@CODE_BLOCK_${idx}@@`;
    });

    protectedText = protectedText.replace(
        /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g,
        (match) => {
            const idx = mathBlocks.length;
            const escapedMath = match
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            mathBlocks.push(escapedMath);
            return `@@MATH_BLOCK_${idx}@@`;
        }
    );

    protectedText = protectedText.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, idxStr) => {
        return codeBlocks[Number(idxStr)] || '';
    });

    const rawHtml = marked.parse(protectedText, {
        gfm: true,
        breaks: true,
        async: false,
    }) as string;

    const restoredHtml = rawHtml.replace(/@@MATH_BLOCK_(\d+)@@/g, (_, idxStr) => {
        return mathBlocks[Number(idxStr)] || '';
    });

    return DOMPurify.sanitize(restoredHtml, {
        USE_PROFILES: { html: true },
    });
};

type PendingDeleteTarget =
    | { kind: 'archive'; id: string; label: string }
    | { kind: 'book'; id: string; label: string }
    | null;

const StartScreen: React.FC<StartScreenProps> = ({
    onStart,
    onViewArchiveResult,
    activeView: controlledView,
    onViewChange,
}) => {
    const [internalView, setInternalView] = useState<DashboardView>(controlledView ?? 'arsip');
    const activeView = controlledView ?? internalView;
    const setActiveView = (nextView: DashboardView) => {
        setInternalView(nextView);
        onViewChange?.(nextView);
    };
    const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget>(null);

    const [isDark, setIsDark] = useState<boolean>(() =>
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    );

    // JSON Input dashboard state
    const [jsonInputText, setJsonInputText] = useState('');
    const [jsonInputError, setJsonInputError] = useState<string | null>(null);
    const [isImportingJson, setIsImportingJson] = useState(false);
    const [useDesmos, setUseDesmos] = useState(false);

    // Arsip BelajarSoal state (localStorage)
    const [archives, setArchives] = useState<ExamArchiveItem[]>(() => getExamArchives());

    // Area Buku state (IndexedDB)
    const [books, setBooks] = useState<BookDocument[]>([]);
    const [openedBookId, setOpenedBookId] = useState<string | null>(null);
    const [bookError, setBookError] = useState<string | null>(null);
    const [isLoadingBooks, setIsLoadingBooks] = useState<boolean>(true);
    const [pdfObjectUrl, setPdfObjectUrl] = useState<string | null>(null);
    const bookFileInputRef = useRef<HTMLInputElement>(null);
    const markdownContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const updateArchives = () => setArchives(getExamArchives());

        const observer = new MutationObserver(() => {
            setIsDark(document.documentElement.classList.contains('dark'));
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

        window.addEventListener(ARCHIVE_EVENT, updateArchives);
        window.addEventListener('storage', updateArchives);

        return () => {
            observer.disconnect();
            window.removeEventListener(ARCHIVE_EVENT, updateArchives);
            window.removeEventListener('storage', updateArchives);
        };
    }, []);

    // Load books from IndexedDB on mount
    useEffect(() => {
        let cancelled = false;
        setIsLoadingBooks(true);
        getAllBooks()
            .then((loaded) => {
                if (cancelled) return;
                setBooks(loaded);
            })
            .catch((err) => {
                if (!cancelled) {
                    setBookError(err?.message || 'Gagal memuat buku dari penyimpanan lokal.');
                }
            })
            .finally(() => {
                if (!cancelled) setIsLoadingBooks(false);
            });

        return () => {
            cancelled = true;
        };
    }, []);

    const openedBook = openedBookId ? books.find((b) => b.id === openedBookId) || null : null;

    // Create/revoke Blob URL for Chrome native PDF viewer
    useEffect(() => {
        if (!openedBook || openedBook.type !== 'pdf' || !openedBook.data) {
            setPdfObjectUrl(null);
            return;
        }
        const blob = new Blob([openedBook.data], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        setPdfObjectUrl(url);
        return () => {
            URL.revokeObjectURL(url);
        };
    }, [openedBook]);

    const compiledMarkdownHtml =
        openedBook && openedBook.type === 'md'
            ? compileMarkdownSafely(
                  openedBook.textContent ??
                      (openedBook.data ? new TextDecoder('utf-8').decode(openedBook.data) : '')
              )
            : '';

    useEffect(() => {
        if (activeView !== 'buku' || !openedBook || openedBook.type !== 'md') return;
        const container = markdownContainerRef.current;
        if (!container) return;
        const mjx = (window as any).MathJax;
        if (mjx && typeof mjx.typesetPromise === 'function') {
            mjx.typesetClear?.([container]);
            mjx.typesetPromise([container]).catch(() => {});
        }
    }, [activeView, openedBook, compiledMarkdownHtml]);

    const handleBookUpload = async (e: ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        setBookError(null);

        try {
            for (let i = 0; i < files.length; i++) {
                await saveBookFile(files[i]);
            }
            const refreshed = await getAllBooks();
            setBooks(refreshed);
            setOpenedBookId(null);
        } catch (err: any) {
            setBookError(err?.message || 'Gagal mengunggah file buku.');
        } finally {
            if (bookFileInputRef.current) {
                bookFileInputRef.current.value = '';
            }
        }
    };

    const handleDeleteBook = async (id: string) => {
        setBookError(null);
        try {
            await deleteBook(id);
            const refreshed = await getAllBooks();
            setBooks(refreshed);
            if (openedBookId === id) {
                setOpenedBookId(null);
            }
        } catch (err: any) {
            setBookError(err?.message || 'Gagal menghapus file buku.');
        }
    };

    const sanitizeDiagramValue = (val: unknown): string | null => {
        if (typeof val !== 'string') return null;
        const trimmed = val.trim();
        if (!trimmed || trimmed === 'null') return null;
        if (/^(data:image\/|https?:\/\/)/i.test(trimmed)) {
            return trimmed;
        }
        if (trimmed.includes('<svg')) {
            return trimmed
                .replace(/<script[\s\S]*?<\/script>/gi, '')
                .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
                .replace(/javascript:/gi, '');
        }
        return null;
    };

    const parseRawJsonFlexible = (rawText: string): any => {
        let cleaned = rawText.trim();
        const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
        if (fenceMatch) {
            cleaned = fenceMatch[1].trim();
        }
        try {
            return JSON.parse(cleaned);
        } catch {
            const repaired = cleaned
                .replace(
                    /(?<!\\)\\(nabla|neg|neq|ni|notin|nu|nexists|nrightarrow|nleftarrow|nleftrightarrow|node|nodes|north|null|numbers)(?![a-zA-Z])/g,
                    '\\\\$1'
                )
                .replace(/(?<!\\)\\([^"\\/nu])/g, '\\\\$1');
            return JSON.parse(repaired);
        }
    };

    const compileRawQuestions = async (rawQuestions: any[]): Promise<Question[]> => {
        const compiledQuestions: Question[] = [];

        for (let i = 0; i < rawQuestions.length; i++) {
            const item = rawQuestions[i];
            if (!item || typeof item !== 'object' || typeof item.question !== 'string' || !item.question.trim()) {
                continue;
            }

            const isMultipleChoice =
                item.type === 'multiple-choice' ||
                (item.type !== 'essay' && Array.isArray(item.choices) && item.choices.length > 0);
            const resolvedType: 'multiple-choice' | 'essay' = isMultipleChoice ? 'multiple-choice' : 'essay';

            const resolvedChoices =
                resolvedType === 'multiple-choice' && Array.isArray(item.choices)
                    ? item.choices.map((c: any) => autoFormatMathInText(preprocessLatexForMathJax(String(c ?? ''))))
                    : undefined;

            let rawQuestionText = preprocessLatexForMathJax(item.question);
            let tikzCode =
                typeof item.tikzCode === 'string' && item.tikzCode.trim() && item.tikzCode.trim() !== 'null'
                    ? item.tikzCode.trim()
                    : null;

            if (!tikzCode && typeof item.diagram === 'string' && hasTikzEnvironment(item.diagram)) {
                tikzCode = item.diagram.trim();
            }

            if (!tikzCode && hasTikzEnvironment(rawQuestionText)) {
                const extracted = extractEmbeddedTikz(rawQuestionText);
                if (extracted.tikzCode) {
                    tikzCode = extracted.tikzCode;
                    rawQuestionText = extracted.cleanedText || rawQuestionText;
                }
            }

            let diagramData = sanitizeDiagramValue(item.diagram);
            let graphicMode: 'svg' | 'tikz' | null = diagramData ? 'svg' : null;

            if (diagramData && diagramData.trim().startsWith('<svg')) {
                try {
                    diagramData = await svgToPngBase64(diagramData);
                } catch {
                    // keep raw svg
                }
            } else if (!diagramData && tikzCode && hasTikzEnvironment(tikzCode)) {
                try {
                    const compiledPng = await compileTikzToPngDataUrl(tikzCode, svgToPngBase64);
                    if (compiledPng) {
                        diagramData = compiledPng;
                        graphicMode = 'tikz';
                    }
                } catch {
                    // keep tikzCode for CBT retry
                }
            }

            let refContent: string | null =
                typeof item.referenceContent === 'string' && item.referenceContent.trim() && item.referenceContent !== 'null'
                    ? item.referenceContent
                    : null;

            if (refContent && (item.referenceType === 'diagram' || item.referenceType === 'image')) {
                if (hasTikzEnvironment(refContent)) {
                    try {
                        const compiledRef = await compileTikzToPngDataUrl(refContent, svgToPngBase64);
                        if (compiledRef) refContent = compiledRef;
                    } catch {
                        // ignore
                    }
                } else {
                    refContent = sanitizeDiagramValue(refContent);
                    if (refContent && refContent.trim().startsWith('<svg')) {
                        try {
                            refContent = await svgToPngBase64(refContent);
                        } catch {
                            // keep raw svg
                        }
                    }
                }
            }

            if (refContent && item.referenceType !== 'diagram' && item.referenceType !== 'image') {
                refContent = preprocessLatexForMathJax(refContent);
            }

            const rawCorrectAnswer =
                item.correctAnswer !== undefined && item.correctAnswer !== null
                    ? String(item.correctAnswer).trim()
                    : undefined;
            const preprocessedCorrectAnswer =
                rawCorrectAnswer !== undefined ? preprocessLatexForMathJax(rawCorrectAnswer) : undefined;

            const preprocessedLatexTable =
                typeof item.latexTable === 'string' && item.latexTable.trim() && item.latexTable !== 'null'
                    ? preprocessLatexForMathJax(item.latexTable.trim())
                    : null;

            compiledQuestions.push({
                id: typeof item.id === 'number' ? item.id : compiledQuestions.length + 1,
                category: typeof item.category === 'string' ? item.category : 'Umum',
                type: resolvedType,
                diagram: diagramData,
                tikzCode,
                graphicMode,
                imagePrompt: typeof item.imagePrompt === 'string' ? item.imagePrompt : undefined,
                requiresDrawing: item.requiresDrawing === true,
                question: autoFormatMathInText(rawQuestionText),
                choices: resolvedChoices,
                correctAnswer: preprocessedCorrectAnswer,
                explanation:
                    typeof item.explanation === 'string'
                        ? autoFormatMathInText(preprocessLatexForMathJax(item.explanation))
                        : '',
                cognitiveLevel: typeof item.cognitiveLevel === 'string' ? item.cognitiveLevel : 'Unspecified',
                indicator: typeof item.indicator === 'string' ? item.indicator : `Indikator Soal #${i + 1}`,
                latexTable: preprocessedLatexTable,
                referenceIdFrom: typeof item.referenceIdFrom === 'number' ? item.referenceIdFrom : null,
                referenceIdTo: typeof item.referenceIdTo === 'number' ? item.referenceIdTo : null,
                referenceType: item.referenceType || null,
                referenceContent: refContent,
                referenceTitle: typeof item.referenceTitle === 'string' ? item.referenceTitle : null,
            });
        }

        return compiledQuestions;
    };

    const handleImportJsonToCbt = async () => {
        setJsonInputError(null);
        const trimmed = jsonInputText.trim();
        if (!trimmed) {
            setJsonInputError('Harap masukkan format JSON terlebih dahulu.');
            return;
        }

        let parsed: any;
        try {
            parsed = parseRawJsonFlexible(trimmed);
        } catch (err: any) {
            setJsonInputError(`Format JSON tidak valid: ${err?.message || 'Gagal membaca JSON.'}`);
            return;
        }

        const rawQuestions: any[] = Array.isArray(parsed)
            ? parsed
            : parsed && Array.isArray(parsed.questions)
                ? parsed.questions
                : [];

        if (rawQuestions.length === 0) {
            setJsonInputError('JSON harus berisi array "questions" yang tidak kosong (atau berupa array daftar soal).');
            return;
        }

        setIsImportingJson(true);
        try {
            const compiledQuestions = await compileRawQuestions(rawQuestions);
            if (compiledQuestions.length === 0) {
                setJsonInputError('Tidak ditemukan butir soal yang valid. Setiap objek soal wajib memiliki field "question".');
                return;
            }

            const detectedSubject =
                !Array.isArray(parsed) && typeof parsed?.subject === 'string' && parsed.subject.trim()
                    ? parsed.subject.trim()
                    : 'Soal Latihan';

            let parsedMinutes = 60;
            if (!Array.isArray(parsed) && parsed?.duration) {
                const durMatch = String(parsed.duration).match(/(\d+)/);
                if (durMatch) {
                    const mins = parseInt(durMatch[1], 10);
                    if (mins > 0 && mins <= 600) parsedMinutes = mins;
                }
            }

            setJsonInputText('');
            setJsonInputError(null);

            onStart({
                userData: { name: 'Siswa', level: 'SMA / SMK / MA' },
                mode: 'freestyle',
                customTime: parsedMinutes,
                useDesmos,
                language: 'id',
                detectedSubjectName: detectedSubject,
                importedQuestions: compiledQuestions,
            });
        } finally {
            setIsImportingJson(false);
        }
    };

    const handleRetakeArchive = (archive: ExamArchiveItem) => {
        const isUngraded = archive.finalScore === null || archive.finalScore === undefined;
        const fallbackDraft = isUngraded
            ? {
                  answers: [...(archive.answers || [])],
                  timers: [...(archive.timers || [])],
                  updatedAt: archive.completedAt || Date.now(),
              }
            : null;

        onStart({
            userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
            mode: 'freestyle',
            customTime: archive.durationMinutes || 60,
            useDesmos: archive.useDesmos || false,
            language: 'id',
            detectedSubjectName: archive.subject,
            importedQuestions: archive.questions,
            archiveId: archive.id,
            memCode: archive.memCode,
            initialDraft: archive.draftState || fallbackDraft,
        });
    };

    const handleDeleteArchive = (id: string) => {
        deleteExamArchive(id);
        setArchives(getExamArchives());
    };

    const handleConfirmPendingDelete = async () => {
        if (!pendingDelete) return;
        const target = pendingDelete;
        setPendingDelete(null);
        if (target.kind === 'archive') {
            handleDeleteArchive(target.id);
        } else {
            await handleDeleteBook(target.id);
        }
    };

    const navItems: {
        id: DashboardView;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
    }[] = [
        { id: 'input', label: 'Input', icon: FileJson },
        { id: 'buku', label: 'Area Buku', icon: BookOpen },
        { id: 'arsip', label: 'Arsip BelajarSoal', icon: Folder },
    ];

    return (
        <div className="min-h-screen w-full flex bg-[#EBEBD8] dark:bg-[#161A11] text-[#455230] dark:text-[#D6DEC5] font-times transition-colors duration-200">
            {/* Slim Navigation Rail: Icon-Only at rest, Swipe-Right Label Reveal on Hover */}
            <aside className="sticky top-0 h-screen w-[72px] sm:w-[80px] shrink-0 z-30 flex flex-col items-center py-6 gap-6 bg-[#E1E3CB] dark:bg-[#252D1C] border-r border-[#455230]/10 dark:border-[#D6DEC5]/10 overflow-visible select-none">
                <img
                    src="/assets/OtakPNG.png"
                    alt="Belajar Soal"
                    className="w-10 h-10 object-contain select-none shrink-0 intro-logo-fade-in"
                    referrerPolicy="no-referrer"
                />

                <div className="w-8 h-px bg-[#455230]/12 dark:bg-[#D6DEC5]/12 shrink-0" aria-hidden="true" />

                <nav className="flex flex-col items-center gap-3 w-full px-3" aria-label="Menu Utama">
                    {navItems.map((item, idx) => {
                        const Icon = item.icon;
                        const isActive = activeView === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                style={{ animationDelay: `${120 + idx * 75}ms` }}
                                onClick={() => {
                                    if (item.id === 'input') {
                                        setJsonInputError(null);
                                    }
                                    if (item.id === 'buku') {
                                        setOpenedBookId(null);
                                    }
                                    setActiveView(item.id);
                                }}
                                aria-label={item.label}
                                aria-current={isActive ? 'page' : undefined}
                                className={`sidebar-rail-btn intro-swipe-utd group relative w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C] ${
                                    isActive
                                        ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                        : 'text-[#455230]/80 dark:text-[#D6DEC5]/75 hover:bg-[#637545]/15 hover:text-[#455230] dark:hover:bg-[#7B8E5C]/20 dark:hover:text-[#D6DEC5]'
                                }`}
                            >
                                <Icon className="w-[18px] h-[18px] stroke-[1.7] shrink-0 relative z-20" />
                                <span className="sidebar-swipe-label absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 h-9 px-3.5 rounded-xl flex items-center whitespace-nowrap font-sans font-medium text-xs tracking-normal bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11] border border-[#455230]/15 dark:border-[#D6DEC5]/15 shadow-sm z-40">
                                    {item.label}
                                </span>
                            </button>
                        );
                    })}
                </nav>
            </aside>

            {/* Main Dashboard Workspace */}
            <main className="flex-1 min-w-0 flex flex-col px-6 sm:px-10 lg:px-12 py-7 sm:py-9 font-times">
                <div className="w-full max-w-[1360px] mx-auto flex-1 flex flex-col min-h-0">
                    {/* Editorial Brand Header */}
                    <header className="flex items-end justify-between gap-4 pb-6 mb-8 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10">
                        <h1 className="font-great-vibes text-5xl sm:text-[56px] leading-none text-[#455230] dark:text-[#D6DEC5] tracking-normal select-none intro-swipe-ltr">
                            Belajar Soal
                        </h1>
                    </header>

                    {/* 1. INPUT JSON DASHBOARD */}
                    {activeView === 'input' && (
                        <section
                            key="panel-input"
                            className="flex-1 flex flex-col max-w-4xl w-full dashboard-panel-enter"
                            aria-label="Input JSON Soal"
                        >
                            <div className="rounded-[20px] bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none p-6 sm:p-8 flex flex-col gap-6">
                                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10">
                                    <h2 className="text-2xl font-bold text-[#455230] dark:text-[#D6DEC5] leading-tight">
                                        Input JSON Soal
                                    </h2>

                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={useDesmos}
                                        disabled={isImportingJson}
                                        style={{ animationDelay: '160ms' }}
                                        onClick={() => setUseDesmos((prev) => !prev)}
                                        className={`intro-swipe-utd inline-flex items-center gap-3 h-10 px-4 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C] ${
                                            useDesmos
                                                ? 'bg-[#637545] text-[#EBEBD8] border-[#637545] dark:bg-[#7B8E5C] dark:text-[#161A11] dark:border-[#7B8E5C]'
                                                : 'bg-[#E5E7D3]/70 text-[#455230] border-[#455230]/12 hover:bg-[#E5E7D3] dark:bg-[#161A11]/65 dark:text-[#D6DEC5]/85 dark:border-[#D6DEC5]/12 dark:hover:bg-[#161A11]'
                                        }`}
                                    >
                                        <span>Desmos</span>
                                        <span
                                            className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors duration-150 ${
                                                useDesmos
                                                    ? 'bg-[#EBEBD8]/30 dark:bg-[#161A11]/25 justify-end'
                                                    : 'bg-[#9BA685]/45 dark:bg-[#252D1C] justify-start'
                                            }`}
                                        >
                                            <span className="w-3.5 h-3.5 rounded-full bg-current" />
                                        </span>
                                    </button>
                                </div>

                                <div className="flex flex-col gap-2.5">
                                    <label
                                        htmlFor="json-input-textarea"
                                        className="text-[15px] font-medium text-[#637545] dark:text-[#D6DEC5]/80"
                                    >
                                        Tempel format JSON soal (pilihan ganda atau esai)
                                    </label>
                                    <textarea
                                        id="json-input-textarea"
                                        value={jsonInputText}
                                        onChange={(e) => {
                                            setJsonInputText(e.target.value);
                                            if (jsonInputError) setJsonInputError(null);
                                        }}
                                        placeholder={`{\n  "subject": "Fisika",\n  "duration": "60 Menit",\n  "questions": [\n    {\n      "id": 1,\n      "type": "multiple-choice",\n      "question": "...",\n      "choices": ["A. ...", "B. ...", "C. ...", "D. ...", "E. ..."],\n      "correctAnswer": "A",\n      "explanation": "..."\n    }\n  ]\n}`}
                                        rows={13}
                                        spellCheck={false}
                                        disabled={isImportingJson}
                                        className="w-full px-4 py-3.5 rounded-[14px] border border-[#455230]/12 dark:border-[#D6DEC5]/12 bg-[#EBEBD8]/75 dark:bg-[#161A11]/75 text-[#455230] dark:text-[#D6DEC5] placeholder-[#637545]/50 dark:placeholder-[#D6DEC5]/35 font-times text-sm sm:text-[15px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#637545]/45 dark:focus:ring-[#7B8E5C]/55 focus:border-transparent transition-colors duration-150 disabled:opacity-50"
                                    />

                                    {jsonInputError && (
                                        <div
                                            role="alert"
                                            className="px-4 py-3 rounded-xl bg-rose-100/80 dark:bg-rose-950/50 border border-rose-300/60 dark:border-rose-800/50 text-sm font-medium text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
                                        >
                                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                            <span>{jsonInputError}</span>
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center justify-end pt-4 border-t border-[#455230]/10 dark:border-[#D6DEC5]/10">
                                    <button
                                        type="button"
                                        disabled={isImportingJson || !jsonInputText.trim()}
                                        style={{ animationDelay: '220ms' }}
                                        onClick={handleImportJsonToCbt}
                                        className="intro-swipe-utd inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#455230] hover:bg-[#637545] disabled:bg-[#9BA685]/45 dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] dark:hover:text-[#161A11] dark:disabled:bg-[#161A11]/60 dark:disabled:text-[#D6DEC5]/35 text-[#EBEBD8] dark:text-[#161A11] text-sm font-bold transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C]"
                                    >
                                        <Play className="w-4 h-4 fill-current" />
                                        <span>{isImportingJson ? 'Memproses...' : 'Masuk ke CBT'}</span>
                                    </button>
                                </div>
                            </div>
                        </section>
                    )}

                    {/* 2. AREA BUKU DASHBOARD (IndexedDB Cards -> Click Card to Open PDF / Compiled MD) */}
                    {activeView === 'buku' && (
                        <section
                            key={`panel-buku-${openedBook ? openedBook.id : 'list'}`}
                            className="flex-1 flex flex-col gap-6 min-h-0 dashboard-panel-enter"
                            aria-label="Area Buku"
                        >
                            {!openedBook && (
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <div className="flex items-baseline gap-3">
                                        <h2 className="text-2xl font-bold text-[#455230] dark:text-[#D6DEC5]">
                                            Area Buku
                                        </h2>
                                        {books.length > 0 && (
                                            <span className="text-sm text-[#637545] dark:text-[#D6DEC5]/65 tabular-nums">
                                                {books.length} dokumen
                                            </span>
                                        )}
                                    </div>
                                    <div>
                                        <input
                                            ref={bookFileInputRef}
                                            type="file"
                                            accept=".pdf,application/pdf,.md,.markdown,text/markdown,text/x-markdown"
                                            multiple
                                            onChange={handleBookUpload}
                                            className="hidden"
                                            id="area-buku-upload"
                                        />
                                        <label
                                            htmlFor="area-buku-upload"
                                            style={{ animationDelay: '160ms' }}
                                            className="intro-swipe-utd inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] dark:hover:text-[#161A11] text-[#EBEBD8] dark:text-[#161A11] text-sm font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                                        >
                                            <Upload className="w-4 h-4 stroke-[1.75]" />
                                            <span>Upload PDF / MD</span>
                                        </label>
                                    </div>
                                </div>
                            )}

                            {bookError && (
                                <div
                                    role="alert"
                                    className="px-4 py-3 rounded-xl bg-rose-100/80 dark:bg-rose-950/50 border border-rose-300/60 dark:border-rose-800/50 text-sm font-medium text-rose-800 dark:text-rose-200 flex items-center gap-2.5"
                                >
                                    <AlertCircle className="w-4 h-4 shrink-0" />
                                    <span>{bookError}</span>
                                </div>
                            )}

                            {isLoadingBooks ? (
                                <div className="flex-1 flex items-center justify-center py-20">
                                    <div className="w-7 h-7 border-2 border-[#9BA685] border-t-[#455230] dark:border-[#252D1C] dark:border-t-[#7B8E5C] rounded-full animate-spin" />
                                </div>
                            ) : openedBook ? (
                                <div className="flex-1 rounded-[20px] bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 shadow-[0_2px_16px_rgba(69,82,48,0.05)] dark:shadow-none overflow-hidden flex flex-col min-h-[75vh]">
                                    <div className="px-5 py-3.5 bg-[#E5E7D3]/65 dark:bg-[#161A11]/55 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <button
                                                type="button"
                                                onClick={() => setOpenedBookId(null)}
                                                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#F4F4E6] hover:bg-[#E1E3CB] dark:bg-[#252D1C] dark:hover:bg-[#7B8E5C] dark:hover:text-[#161A11] border border-[#455230]/10 dark:border-[#D6DEC5]/12 text-[#455230] dark:text-[#D6DEC5] text-xs font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                                            >
                                                <ArrowLeft className="w-4 h-4 stroke-[1.75]" />
                                                <span>Kembali</span>
                                            </button>
                                            <span className="text-base font-bold text-[#455230] dark:text-[#D6DEC5] truncate">
                                                {openedBook.name}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-3 shrink-0">
                                            <span className="text-xs font-semibold text-[#637545] dark:text-[#D6DEC5]/70">
                                                {openedBook.type === 'pdf' ? 'PDF' : 'Markdown'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPendingDelete({
                                                        kind: 'book',
                                                        id: openedBook.id,
                                                        label: openedBook.name,
                                                    })
                                                }
                                                title="Hapus"
                                                aria-label={`Hapus ${openedBook.name}`}
                                                className="w-9 h-9 rounded-xl bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/12 hover:bg-rose-600 hover:border-rose-600 hover:text-white dark:hover:bg-rose-500 dark:hover:border-rose-500 text-[#455230] dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer"
                                            >
                                                <Trash2 className="w-4 h-4 stroke-[1.75]" />
                                            </button>
                                        </div>
                                    </div>

                                    {openedBook.type === 'pdf' && pdfObjectUrl ? (
                                        <iframe
                                            key={openedBook.id}
                                            src={pdfObjectUrl}
                                            title={openedBook.name}
                                            className="w-full flex-1 min-h-[72vh] border-0 bg-white"
                                        />
                                    ) : (
                                        <div className="flex-1 overflow-y-auto px-6 py-8 sm:px-12 sm:py-10 max-h-[75vh]">
                                            <div
                                                ref={markdownContainerRef}
                                                className="md-compiled max-w-[68ch] mx-auto break-words"
                                                dangerouslySetInnerHTML={{ __html: compiledMarkdownHtml }}
                                            />
                                        </div>
                                    )}
                                </div>
                            ) : books.length === 0 ? (
                                <div className="flex-1 flex flex-col items-center justify-center py-24 rounded-[20px] border border-dashed border-[#455230]/18 dark:border-[#D6DEC5]/16 bg-[#F4F4E6]/50 dark:bg-[#252D1C]/40 text-center px-6">
                                    <BookOpen className="w-10 h-10 stroke-[1.4] text-[#637545]/70 dark:text-[#7B8E5C] mb-3" />
                                    <p className="text-base font-medium text-[#455230] dark:text-[#D6DEC5]">
                                        Belum ada buku tersimpan
                                    </p>
                                    <p className="mt-1 text-sm text-[#637545] dark:text-[#D6DEC5]/65">
                                        Unggah berkas PDF atau Markdown untuk membacanya langsung di sini.
                                    </p>
                                </div>
                            ) : (
                                <div
                                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
                                    style={{ direction: 'rtl' }}
                                >
                                    {books.map((book, idx) => {
                                        const palette =
                                            ARCHIVE_CARD_PALETTES[idx % ARCHIVE_CARD_PALETTES.length];
                                        return (
                                            <button
                                                key={book.id}
                                                type="button"
                                                onClick={() => setOpenedBookId(book.id)}
                                                style={{
                                                    direction: 'ltr',
                                                    boxShadow: isDark ? palette.shadowDark : palette.shadowLight,
                                                    borderColor: palette.accentBorder,
                                                }}
                                                className="group relative overflow-hidden text-left rounded-[18px] border bg-[#F4F4E6] dark:bg-[#252D1C] min-h-[184px] p-6 flex flex-col justify-between transition-[transform,border-color,background-color] duration-150 hover:-translate-y-0.5 hover:bg-[#F7F7EC] dark:hover:bg-[#2A3320] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C]"
                                            >
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none absolute inset-0"
                                                    style={{
                                                        background: `linear-gradient(to top, ${palette.gradientBottom} 0%, ${palette.gradientMid} 24%, rgba(255, 255, 255, 0) 48%)`,
                                                    }}
                                                />

                                                <div className="relative z-10 min-w-0">
                                                    <h3
                                                        className="text-[19px] font-bold text-[#455230] dark:text-[#D6DEC5] leading-snug line-clamp-3 break-words"
                                                        title={book.name}
                                                    >
                                                        {book.name}
                                                    </h3>
                                                </div>

                                                <div className="relative z-10 pt-4 mt-5 border-t border-[#455230]/8 dark:border-[#D6DEC5]/10 flex items-center justify-between">
                                                    <span className="text-xs font-semibold text-[#637545] dark:text-[#7B8E5C]">
                                                        {book.type === 'pdf' ? 'PDF' : 'Markdown'}
                                                    </span>
                                                    <BookOpen className="w-4 h-4 stroke-[1.6] text-[#637545]/75 dark:text-[#D6DEC5]/60 group-hover:text-[#455230] dark:group-hover:text-[#D6DEC5] transition-colors duration-150" />
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    )}

                    {/* 3. ARSIP BELAJARSOAL DASHBOARD */}
                    {activeView === 'arsip' && (
                        <section
                            key="panel-arsip"
                            className="flex-1 flex flex-col gap-6 dashboard-panel-enter"
                            aria-label="Arsip BelajarSoal"
                        >
                            <div className="flex items-baseline justify-between gap-4">
                                <div className="flex items-baseline gap-3">
                                    <h2 className="text-2xl font-bold text-[#455230] dark:text-[#D6DEC5]">
                                        Arsip BelajarSoal
                                    </h2>
                                    {archives.length > 0 && (
                                        <span className="text-sm text-[#637545] dark:text-[#D6DEC5]/65 tabular-nums">
                                            {archives.length} paket soal
                                        </span>
                                    )}
                                </div>
                            </div>

                            {archives.length === 0 ? (
                                <div className="flex-1 flex flex-col items-center justify-center py-24 text-center rounded-[20px] border border-dashed border-[#455230]/18 dark:border-[#D6DEC5]/16 bg-[#F4F4E6]/50 dark:bg-[#252D1C]/40 px-6">
                                    <Folder className="w-10 h-10 stroke-[1.4] text-[#637545]/70 dark:text-[#7B8E5C] mb-3" />
                                    <p className="text-base font-medium text-[#455230] dark:text-[#D6DEC5]">
                                        Arsip BelajarSoal masih kosong
                                    </p>
                                    <p className="mt-1 text-sm text-[#637545] dark:text-[#D6DEC5]/65">
                                        Paket soal yang pernah dikerjakan atau disimpan akan tampil di sini.
                                    </p>
                                </div>
                            ) : (
                                <div
                                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
                                    style={{ direction: 'rtl' }}
                                >
                                    {archives.map((item, idx) => {
                                        const palette =
                                            ARCHIVE_CARD_PALETTES[
                                                (typeof item.colorIndex === 'number'
                                                    ? item.colorIndex
                                                    : idx) % ARCHIVE_CARD_PALETTES.length
                                            ];
                                        const isUngraded =
                                            item.finalScore === null || item.finalScore === undefined;
                                        const savedDraftAnswers =
                                            item.draftState?.answers ?? item.answers ?? [];
                                        const answeredCount = item.questions.reduce((acc, _q, qIdx) => {
                                            const val = savedDraftAnswers[qIdx];
                                            return (
                                                acc +
                                                (val !== null &&
                                                val !== undefined &&
                                                String(val).trim() !== ''
                                                    ? 1
                                                    : 0)
                                            );
                                        }, 0);
                                        const remainingCount = Math.max(
                                            0,
                                            item.questions.length - answeredCount
                                        );

                                        return (
                                            <article
                                                key={item.id}
                                                style={{
                                                    direction: 'ltr',
                                                    boxShadow: isDark ? palette.shadowDark : palette.shadowLight,
                                                    borderColor: palette.accentBorder,
                                                }}
                                                className="relative overflow-hidden rounded-[18px] border bg-[#F4F4E6] dark:bg-[#252D1C] min-h-[192px] p-6 flex flex-col justify-between transition-[transform,border-color] duration-150 hover:-translate-y-0.5"
                                            >
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none absolute inset-0"
                                                    style={{
                                                        background: `linear-gradient(to top, ${palette.gradientBottom} 0%, ${palette.gradientMid} 24%, rgba(255, 255, 255, 0) 48%)`,
                                                    }}
                                                />

                                                <div className="relative z-10 min-w-0">
                                                    <h3
                                                        className="text-[19px] font-bold text-[#455230] dark:text-[#D6DEC5] leading-snug line-clamp-2 break-words"
                                                        title={item.subject}
                                                    >
                                                        {item.subject}
                                                    </h3>
                                                    <p className="mt-2 text-sm font-medium tabular-nums text-[#637545] dark:text-[#D6DEC5]/80">
                                                        {isUngraded
                                                            ? `Sisa ${remainingCount} soal belum dikerjakan`
                                                            : `Nilai ${item.finalScore}`}
                                                    </p>
                                                </div>

                                                <div className="relative z-10 flex items-center justify-between gap-3 pt-4 mt-5 border-t border-[#455230]/8 dark:border-[#D6DEC5]/10">
                                                    <span className="text-xs font-medium text-[#637545]/85 dark:text-[#D6DEC5]/60 tabular-nums whitespace-nowrap">
                                                        {item.questions.length} soal
                                                    </span>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            style={{ animationDelay: `${140 + Math.min(idx, 7) * 40}ms` }}
                                                            onClick={() => handleRetakeArchive(item)}
                                                            title={isUngraded ? 'Lanjutkan Mengerjakan' : 'Kerjakan Ulang'}
                                                            aria-label={`${isUngraded ? 'Lanjutkan' : 'Kerjakan ulang'} ${item.subject}`}
                                                            className="intro-swipe-utd w-9 h-9 rounded-xl bg-[#EBEBD8] dark:bg-[#161A11]/80 border border-[#455230]/10 dark:border-[#D6DEC5]/12 hover:bg-[#455230] hover:border-[#455230] hover:text-[#EBEBD8] dark:hover:bg-[#7B8E5C] dark:hover:border-[#7B8E5C] dark:hover:text-[#161A11] text-[#455230] dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C]"
                                                        >
                                                            <Play className="w-4 h-4 fill-current" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isUngraded}
                                                            style={{ animationDelay: `${190 + Math.min(idx, 7) * 40}ms` }}
                                                            onClick={() => onViewArchiveResult(item)}
                                                            title={isUngraded ? 'Belum dinilai' : 'Lihat Hasil'}
                                                            aria-label={`Lihat hasil ${item.subject}`}
                                                            className="intro-swipe-utd w-9 h-9 rounded-xl bg-[#EBEBD8] dark:bg-[#161A11]/80 border border-[#455230]/10 dark:border-[#D6DEC5]/12 hover:bg-[#637545] hover:border-[#637545] hover:text-[#EBEBD8] dark:hover:bg-[#D6DEC5] dark:hover:border-[#D6DEC5] dark:hover:text-[#161A11] text-[#455230] dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#EBEBD8] disabled:hover:border-[#455230]/10 disabled:hover:text-[#455230] dark:disabled:hover:bg-[#161A11]/80 dark:disabled:hover:border-[#D6DEC5]/12 dark:disabled:hover:text-[#D6DEC5] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C]"
                                                        >
                                                            <BarChart3 className="w-4 h-4 stroke-[1.75]" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            style={{ animationDelay: `${240 + Math.min(idx, 7) * 40}ms` }}
                                                            onClick={() =>
                                                                setPendingDelete({
                                                                    kind: 'archive',
                                                                    id: item.id,
                                                                    label: item.subject,
                                                                })
                                                            }
                                                            title="Hapus"
                                                            aria-label={`Hapus ${item.subject}`}
                                                            className="intro-swipe-utd w-9 h-9 rounded-xl bg-[#EBEBD8] dark:bg-[#161A11]/80 border border-[#455230]/10 dark:border-[#D6DEC5]/12 hover:bg-rose-600 hover:border-rose-600 hover:text-white dark:hover:bg-rose-500 dark:hover:border-rose-500 text-[#455230] dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                                        >
                                                            <Trash2 className="w-4 h-4 stroke-[1.75]" />
                                                        </button>
                                                    </div>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    )}
                </div>
            </main>

            <ConfirmationModal
                isOpen={pendingDelete !== null}
                onClose={() => setPendingDelete(null)}
                onConfirm={handleConfirmPendingDelete}
                title={pendingDelete?.kind === 'book' ? 'Hapus Buku?' : 'Hapus Arsip?'}
                message={
                    pendingDelete
                        ? `Apakah Anda yakin ingin menghapus "${pendingDelete.label}"? Tindakan ini tidak dapat dibatalkan.`
                        : ''
                }
                cancelLabel="Batal"
                confirmLabel="Hapus"
                isDestructive
            />
        </div>
    );
};

export default StartScreen;
