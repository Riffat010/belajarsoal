import React, { useState, useCallback, ChangeEvent, FormEvent, useEffect, useRef } from 'react';
import { StartData, Quote, AutoSaveDraft, Question } from '../types';
import { generateMotivationalQuote, svgToPngBase64 } from '../services/geminiService';
import CustomSelect from './CustomSelect';
import { useLanguage, LanguageToggle } from '../contexts/LanguageContext';
import { Lightbulb, Pencil, AlertCircle, Lock, ShieldCheck, History, X, FileText, MessageSquareText, Play, FileJson, Copy, Check } from 'lucide-react';
import SecurityScannerModal from './SecurityScannerModal';
import { isSessionActive, getRemainingSessionSeconds } from '../services/securityService';
import { getAutoSaveDrafts, AUTO_SAVE_EVENT, buildExamJsonString, copyTextToClipboard } from '../services/autoSaveService';
import { autoFormatMathInText, preprocessLatexForMathJax } from '../utils/mathUtils';
import { compileTikzToPngDataUrl, extractEmbeddedTikz, hasTikzEnvironment } from '../services/latexExportService';

interface StartScreenProps {
    onStart: (data: StartData) => void;
}


const StartScreen: React.FC<StartScreenProps> = ({ onStart }) => {
    const { language, t } = useLanguage();

    const [level, setLevel] = useState('SMA / SMK / MA');

    const [mode, setMode] = useState<'ielts' | 'freestyle' | null>(null);
    const [engine, setEngine] = useState<'nvidia' | 'gemini'>('gemini');
    const [syllabusFile, setSyllabusFile] = useState<File | null>(null);
    const [materialFiles, setMaterialFiles] = useState<File[]>([]);
    const [prompt, setPrompt] = useState('');
    const [customTime] = useState<number>(60);
    const [keterangan, setKeterangan] = useState('');
    const [useDesmos, setUseDesmos] = useState(false);
    
    const syllabusInputRef = useRef<HTMLInputElement>(null);
    const materialInputRef = useRef<HTMLInputElement>(null);
    
    const [quote, setQuote] = useState<Quote | null>(null);
    const [isQuoteLoading, setIsQuoteLoading] = useState(true);

    const isKeteranganRequired = prompt.trim() !== '';

    useEffect(() => {
        const fetchQuote = async () => {
            setIsQuoteLoading(true);
            try {
                const fetchedQuote = await generateMotivationalQuote(language);
                setQuote(fetchedQuote);
            } catch (e) {
                console.error("Failed to fetch quote", e);
                setQuote(language === 'en' ? {
                    text: "Education is the most powerful weapon which you can use to change the world.",
                    author: "Nelson Mandela"
                } : {
                    text: "Pendidikan adalah senjata paling ampuh yang bisa kamu gunakan untuk mengubah dunia.",
                    author: "Nelson Mandela"
                });
            } finally {
                setIsQuoteLoading(false);
            }
        };
        fetchQuote();
    }, [language]);
    
    const handleSyllabusUpload = useCallback((event: ChangeEvent<HTMLInputElement>) => {
        setPrompt('');
        setKeterangan('');

        const file = event.target.files?.[0];
        setSyllabusFile(file || null);
    }, []);

    const handleMaterialUpload = useCallback((event: ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files;
        if (!files || files.length === 0) return;

        setMaterialFiles(prev => {
            const newList = [...prev];
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const exists = newList.some(f => f.name === file.name && f.size === file.size);
                if (!exists && newList.length < 9) {
                    newList.push(file);
                }
            }
            return newList;
        });

        setTimeout(() => {
            if (materialInputRef.current) {
                materialInputRef.current.value = '';
            }
        }, 100);
    }, [materialInputRef]);

    const handlePromptChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
        setPrompt(event.target.value);
    };

    const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
    const [pendingAction, setPendingAction] = useState<'exam' | 'pdf' | null>(null);
    const [remainingSessionSec, setRemainingSessionSec] = useState<number>(() => getRemainingSessionSeconds());
    const [isAutoSaveModalOpen, setIsAutoSaveModalOpen] = useState(false);
    const [autoSaveDrafts, setAutoSaveDrafts] = useState<AutoSaveDraft[]>(() => getAutoSaveDrafts());
    const [isJsonInputModalOpen, setIsJsonInputModalOpen] = useState(false);
    const [jsonInputText, setJsonInputText] = useState('');
    const [jsonInputError, setJsonInputError] = useState<string | null>(null);
    const [isImportingJson, setIsImportingJson] = useState(false);
    const [copiedDraftId, setCopiedDraftId] = useState<string | null>(null);

    useEffect(() => {
        const updateSessionTimer = () => {
            setRemainingSessionSec(getRemainingSessionSeconds());
        };
        const updateDrafts = () => {
            setAutoSaveDrafts(getAutoSaveDrafts());
        };
        const timer = setInterval(updateSessionTimer, 1000);
        window.addEventListener('cbt-security-session-changed', updateSessionTimer);
        window.addEventListener(AUTO_SAVE_EVENT, updateDrafts);
        window.addEventListener('storage', updateDrafts);
        return () => {
            clearInterval(timer);
            window.removeEventListener('cbt-security-session-changed', updateSessionTimer);
            window.removeEventListener(AUTO_SAVE_EVENT, updateDrafts);
            window.removeEventListener('storage', updateDrafts);
        };
    }, []);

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
            // Repair common single-escaped LaTeX commands inside JSON strings
            let repaired = cleaned
                .replace(/(?<!\\)\\(nabla|neg|neq|ni|notin|nu|nexists|nrightarrow|nleftarrow|nleftrightarrow|node|nodes|north|null|numbers)(?![a-zA-Z])/g, '\\\\$1')
                .replace(/(?<!\\)\\([^"\\/nu])/g, '\\\\$1');
            return JSON.parse(repaired);
        }
    };

    const handleImportJsonToCbt = async () => {
        setJsonInputError(null);
        const trimmed = jsonInputText.trim();
        if (!trimmed) {
            setJsonInputError(language === 'en' ? 'Please paste a valid JSON payload.' : 'Harap masukkan format JSON terlebih dahulu.');
            return;
        }

        let parsed: any;
        try {
            parsed = parseRawJsonFlexible(trimmed);
        } catch (err: any) {
            setJsonInputError(
                language === 'en'
                    ? `Invalid JSON format: ${err?.message || 'Unable to parse JSON.'}`
                    : `Format JSON tidak valid: ${err?.message || 'Gagal membaca JSON.'}`
            );
            return;
        }

        const rawQuestions: any[] = Array.isArray(parsed)
            ? parsed
            : (parsed && Array.isArray(parsed.questions) ? parsed.questions : []);

        if (rawQuestions.length === 0) {
            setJsonInputError(
                language === 'en'
                    ? 'JSON must contain a non-empty "questions" array (or be an array of questions).'
                    : 'JSON harus berisi array "questions" yang tidak kosong (atau berupa array daftar soal).'
            );
            return;
        }

        setIsImportingJson(true);
        try {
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
                let tikzCode = typeof item.tikzCode === 'string' && item.tikzCode.trim() && item.tikzCode.trim() !== 'null'
                    ? item.tikzCode.trim()
                    : null;

                // If TikZ was mistakenly placed inside "diagram", promote it to tikzCode before sanitization
                if (!tikzCode && typeof item.diagram === 'string' && hasTikzEnvironment(item.diagram)) {
                    tikzCode = item.diagram.trim();
                }

                // If TikZ is embedded inside the question text, extract it so it gets compiled and rendered cleanly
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
                    } catch (svgErr) {
                        console.warn('Gagal mengonversi SVG diagram ke PNG, menggunakan SVG langsung:', svgErr);
                    }
                } else if (!diagramData && tikzCode && hasTikzEnvironment(tikzCode)) {
                    try {
                        const compiledPng = await compileTikzToPngDataUrl(tikzCode, svgToPngBase64);
                        if (compiledPng) {
                            diagramData = compiledPng;
                            graphicMode = 'tikz';
                        }
                    } catch (tikzErr) {
                        console.warn('Gagal mengompilasi tikzCode dari JSON input:', tikzErr);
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
                            if (compiledRef) {
                                refContent = compiledRef;
                            }
                        } catch (tikzRefErr) {
                            console.warn('Gagal mengompilasi TikZ rujukan dari JSON input:', tikzRefErr);
                        }
                    } else {
                        refContent = sanitizeDiagramValue(refContent);
                        if (refContent && refContent.trim().startsWith('<svg')) {
                            try {
                                refContent = await svgToPngBase64(refContent);
                            } catch (svgErr) {
                                console.warn('Gagal mengonversi SVG rujukan ke PNG, menggunakan SVG langsung:', svgErr);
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
                    rawCorrectAnswer !== undefined
                        ? preprocessLatexForMathJax(rawCorrectAnswer)
                        : undefined;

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
                    explanation: typeof item.explanation === 'string' ? autoFormatMathInText(preprocessLatexForMathJax(item.explanation)) : '',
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

            if (compiledQuestions.length === 0) {
                setJsonInputError(
                    language === 'en'
                        ? 'No valid questions found. Each item must include a "question" text.'
                        : 'Tidak ditemukan butir soal yang valid. Setiap objek soal wajib memiliki field "question".'
                );
                return;
            }

            const detectedSubject = !Array.isArray(parsed) && typeof parsed?.subject === 'string' && parsed.subject.trim()
                ? parsed.subject.trim()
                : undefined;

            let parsedMinutes = 60;
            if (!Array.isArray(parsed) && parsed?.duration) {
                const durMatch = String(parsed.duration).match(/(\d+)/);
                if (durMatch) {
                    const mins = parseInt(durMatch[1], 10);
                    if (mins > 0 && mins <= 600) parsedMinutes = mins;
                }
            }

            setIsJsonInputModalOpen(false);
            setJsonInputText('');
            setJsonInputError(null);

            onStart({
                userData: { name: 'Siswa', level: level || 'SMA / SMK / MA' },
                mode: 'freestyle',
                customTime: parsedMinutes,
                engine,
                useDesmos,
                language,
                detectedSubjectName: detectedSubject,
                importedQuestions: compiledQuestions,
            });
        } finally {
            setIsImportingJson(false);
        }
    };

    const handleResumeDraft = (draft: AutoSaveDraft) => {
        setIsAutoSaveModalOpen(false);
        onStart({
            userData: draft.userData || { name: 'Siswa', level: level || 'SMA / SMK / MA' },
            mode: 'freestyle',
            prompt: draft.sourceType === 'prompt' ? draft.title : undefined,
            keterangan: draft.keterangan || undefined,
            customTime: draft.customTime,
            exportFormat: draft.exportFormat,
            engine: draft.engine || 'gemini',
            useDesmos: draft.useDesmos || false,
            language: draft.language || language,
            detectedSubjectName: draft.detectedSubject && draft.detectedSubject !== 'Umum' ? draft.detectedSubject : undefined,
            resumeDraft: draft,
        });
    };

    const triggerProtectedAction = (action: 'exam' | 'pdf') => {
        if (mode === 'freestyle' && !syllabusFile && prompt.trim() === '') {
            alert(t.validPromptOrFileRequired || "Harap masukkan perintah atau unggah silabus.");
            return;
        }
        if (isKeteranganRequired && keterangan.trim() === '') {
             alert(t.notesRequiredAlert);
             return;
        }

        // Jika sesi keamanan 3 menit aktif dan valid, langsung jalankan tanpa memindai lagi
        if (isSessionActive()) {
            runStart(action === 'pdf' ? 'pdf' : undefined);
            return;
        }

        setPendingAction(action);
        setIsSecurityModalOpen(true);
    };

    const handleSecuritySuccess = () => {
        setIsSecurityModalOpen(false);
        setRemainingSessionSec(getRemainingSessionSeconds());
        const actionToRun = pendingAction;
        setPendingAction(null);
        runStart(actionToRun === 'pdf' ? 'pdf' : undefined);
    };

    const runStart = (exportFormat?: 'pdf') => {
        if (mode !== null) {
            onStart({ 
                userData: { name: 'Siswa', level: level || 'SMA / SMK / MA' },
                mode,
                syllabusFile: mode === 'freestyle' ? (syllabusFile || undefined) : undefined,
                materialFile: mode === 'freestyle' ? (materialFiles[0] || undefined) : undefined,
                materialFiles: mode === 'freestyle' ? materialFiles : undefined,
                prompt: mode === 'freestyle' ? prompt : undefined,
                customTime: mode === 'freestyle' ? customTime : undefined,
                keterangan: mode === 'freestyle' ? keterangan : undefined,
                exportFormat: exportFormat,
                engine: engine,
                useDesmos: mode === 'freestyle' ? useDesmos : false,
                language: language,
            });
        }
    };

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        triggerProtectedAction('exam');
    };
    
    const handleExportPdfOnly = () => {
        triggerProtectedAction('pdf');
    };

    const isStartDisabled = mode === null || (mode === 'freestyle' && !syllabusFile && prompt.trim() === '');

    return (
        <div className="relative p-6 sm:p-10 max-w-2xl mx-auto w-full no-copy bg-white dark:bg-slate-800 rounded-2xl shadow-xl">
            {/* Top Left Auto Save & Input JSON Buttons */}
            <div className="absolute top-4 left-4 sm:top-6 sm:left-6 z-20 flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => {
                        setAutoSaveDrafts(getAutoSaveDrafts());
                        setIsAutoSaveModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 shadow-sm hover:shadow hover:border-blue-400 dark:hover:border-blue-500 transition-all font-semibold text-xs text-slate-700 dark:text-slate-200 select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    title={language === 'en' ? 'Auto Save History' : 'Lanjutkan Auto Save'}
                >
                    <History className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Auto Save</span>
                    {autoSaveDrafts.length > 0 && (
                        <span className="ml-0.5 inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                            {autoSaveDrafts.length}
                        </span>
                    )}
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setJsonInputError(null);
                        setIsJsonInputModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 shadow-sm hover:shadow hover:border-blue-400 dark:hover:border-blue-500 transition-all font-semibold text-xs text-slate-700 dark:text-slate-200 select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    title={language === 'en' ? 'Input Exam JSON' : 'Input JSON Soal'}
                >
                    <FileJson className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Input</span>
                </button>
            </div>

            {/* Top Right Language Switcher */}
            <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20">
                <LanguageToggle />
            </div>

            <div className="text-center pt-10 sm:pt-0">
                <h1 className="text-3xl sm:text-4xl font-bold text-black dark:text-white mb-2">{t.appTitle}</h1>
                <p className="text-slate-500 dark:text-slate-400 mb-4 font-sans">{t.appSubtitle}</p>
                 {isQuoteLoading ? (
                    <div className="mb-8 animate-fade-in flex items-center justify-center" style={{minHeight: '8rem'}}>
                        <div className="h-6 w-6 animate-spin rounded-full border-2 border-solid border-slate-300 dark:border-slate-500 border-t-blue-500"></div>
                    </div>
                 ) : quote && (
                    <div className="mb-8 animate-fade-in" style={{minHeight: '8rem'}}>
                        <blockquote className="text-lg italic text-black dark:text-slate-200 font-serif">
                            "{quote.text}"
                        </blockquote>
                        <cite className="block text-right text-sm text-slate-500 dark:text-slate-400 mt-2 font-sans">- {quote.author}</cite>
                        {quote.sources && quote.sources.length > 0 && (
                            <div className="mt-4 text-left text-xs text-slate-400 dark:text-slate-500 font-sans">
                                <p className="font-semibold">{t.quoteSourcesLabel}</p>
                                <ul className="list-disc list-inside">
                                    {quote.sources.map((source, index) => (
                                        <li key={index} className="truncate">
                                            <a href={source.uri} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                                {source.title || source.uri}
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-6 font-sans">
                <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">{t.examModeLabel}</label>
                    <div className="relative flex w-full bg-slate-100 dark:bg-slate-700 rounded-lg p-1">
                        {mode !== null && (
                            <div className={`absolute top-1 left-1 h-[calc(100%-0.5rem)] w-1/2 bg-white dark:bg-slate-900 rounded-md shadow-md transition-transform duration-300 ease-in-out ${mode === 'freestyle' ? 'translate-x-full' : 'translate-x-0'}`}></div>
                        )}
                        <button type="button" onClick={() => setMode('ielts')} className={`relative z-10 w-1/2 py-2 text-sm font-semibold rounded-md transition-colors ${mode === 'ielts' ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 font-normal'}`}>
                            {t.modeIelts}
                        </button>
                        <button type="button" onClick={() => setMode('freestyle')} className={`relative z-10 w-1/2 py-2 text-sm font-semibold rounded-md transition-colors ${mode === 'freestyle' ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 font-normal'}`}>
                            {t.modeFreestyle}
                        </button>
                    </div>
                </div>

                {mode !== null && (
                    <div className="space-y-2 animate-fade-in">
                        <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300">{t.engineLabel}</label>
                        <div className="relative flex w-full bg-slate-100 dark:bg-slate-700 rounded-lg p-1">
                            <div className={`absolute top-1 left-1 h-[calc(100%-0.5rem)] w-1/2 bg-white dark:bg-slate-900 rounded-md shadow-md transition-transform duration-300 ease-in-out ${engine === 'gemini' ? 'translate-x-full' : 'translate-x-0'}`}></div>
                            <button type="button" onClick={() => setEngine('nvidia')} className={`relative z-10 w-1/2 py-2 text-sm font-semibold rounded-md transition-colors ${engine === 'nvidia' ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 font-normal'}`}>
                                {t.engineDeepseek}
                            </button>
                            <button type="button" onClick={() => setEngine('gemini')} className={`relative z-10 w-1/2 py-2 text-sm font-semibold rounded-md transition-colors ${engine === 'gemini' ? 'text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 font-normal'}`}>
                                {t.enginePrimary}
                            </button>
                        </div>
                    </div>
                )}

                {mode === 'freestyle' && (
                    <div className="space-y-6 animate-fade-in p-5 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div>
                             <label htmlFor="prompt-input" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">{t.promptOrSyllabusLabel}</label>
                             <textarea 
                                id="prompt-input" 
                                value={prompt} 
                                onChange={handlePromptChange} 
                                placeholder={t.promptPlaceholder}
                                className="w-full px-4 py-3 bg-white dark:bg-slate-700/50 border-2 border-slate-200 dark:border-slate-600 rounded-lg placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors disabled:opacity-50"
                                rows={2}
                                required={mode === 'freestyle' && !syllabusFile}
                                disabled={!!syllabusFile}
                             />
                        </div>

                         <div className="text-center text-sm font-semibold text-slate-400">{t.orDivider}</div>
                        <div>
                            <input type="file" id="syllabus-upload" ref={syllabusInputRef} onChange={handleSyllabusUpload} accept="application/pdf,.pdf,.md,text/markdown,text/x-markdown" disabled={!!prompt} className="hidden" />
                            <label 
                                htmlFor={!prompt ? "syllabus-upload" : undefined}
                                className={`flex items-center justify-center w-full px-4 py-3 border-2 border-dashed rounded-lg transition-colors ${!!prompt ? 'opacity-50 cursor-not-allowed border-slate-200 dark:border-slate-700 bg-slate-100/50 dark:bg-slate-800/10' : 'border-slate-300 dark:border-slate-600 hover:border-blue-500 hover:bg-slate-100 dark:hover:bg-slate-700/50 cursor-pointer'}`}
                            >
                                <svg className="w-6 h-6 text-slate-400 mr-2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M12 15l-4-4m0 0l4-4m-4 4h12" /></svg>
                                <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">{syllabusFile ? syllabusFile.name : t.uploadSyllabusButton}</span>
                            </label>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed flex items-start gap-1">
                                <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                                <span>{t.syllabusTooltip}</span>
                            </p>
                        </div>
                        
                        <div>
                           <label htmlFor="keterangan" className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                                {t.notesLabel} {isKeteranganRequired ? <span className="text-red-500">{t.notesRequiredBadge}</span> : t.notesOptionalBadge}
                            </label>
                            <textarea 
                                id="keterangan" 
                                value={keterangan} 
                                onChange={e => setKeterangan(e.target.value)} 
                                placeholder={t.notesPlaceholder}
                                className="w-full px-4 py-3 bg-white dark:bg-slate-700/50 border-2 border-slate-200 dark:border-slate-600 rounded-lg placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                                rows={2}
                                required={isKeteranganRequired}
                            />
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-start gap-1">
                                <Pencil className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                                <span>{t.notesTooltip}</span>
                            </p>
                        </div>

                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300">
                                    {t.materialFilesLabel}
                                </label>
                                <span className="text-xs font-bold bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full text-slate-600 dark:text-slate-300">
                                    {materialFiles.length} / 9 File
                                </span>
                            </div>
                            <input 
                                type="file" 
                                id="material-upload" 
                                ref={materialInputRef} 
                                onChange={handleMaterialUpload} 
                                accept="application/pdf,.pdf,.md,text/markdown,text/x-markdown" 
                                multiple
                                className="hidden" 
                            />
                            <div className="flex flex-col space-y-3">
                                {materialFiles.length < 9 ? (
                                    <label 
                                        htmlFor="material-upload"
                                        className="flex items-center justify-center py-2.5 px-4 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-lg cursor-pointer hover:border-blue-500 hover:bg-slate-100 dark:hover:bg-slate-700/50 transition-colors text-center w-full"
                                    >
                                        <svg className="w-5 h-5 text-slate-400 mr-2 inline animate-pulse" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
                                        <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                                             {t.materialFilesUploadButton}
                                        </span>
                                    </label>
                                ) : (
                                    <div className="flex items-center justify-center py-2.5 px-4 border-2 border-dashed border-red-300 dark:border-red-800 rounded-lg bg-red-50 dark:bg-red-950/20 text-center w-full">
                                        <span className="text-sm font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                                            <AlertCircle className="w-4 h-4" /> {t.materialFilesMaxLimit}
                                        </span>
                                    </div>
                                )}

                                {materialFiles.length > 0 && (
                                    <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-slate-50 dark:bg-slate-800/20 border border-slate-200 dark:border-slate-700 rounded-lg">
                                        {materialFiles.map((f, idx) => (
                                            <div key={idx} className="flex items-center justify-between py-1.5 px-3 bg-white dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 shadow-sm">
                                                <div className="flex items-center space-x-2 truncate pr-2">
                                                    <span className="font-bold text-blue-600 dark:text-blue-400">#{idx + 1}</span>
                                                    <span className="truncate font-medium">{f.name}</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setMaterialFiles(prev => prev.filter((_, i) => i !== idx))}
                                                    className="text-red-500 hover:text-red-700 font-bold px-1.5 py-0.5 rounded hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                        
                        <div className="flex items-center mt-4">
                            <input
                                type="checkbox"
                                id="use-desmos"
                                checked={useDesmos}
                                onChange={(e) => setUseDesmos(e.target.checked)}
                                className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600 cursor-pointer"
                            />
                            <label htmlFor="use-desmos" className="ml-2 text-sm font-medium text-gray-900 dark:text-gray-300 cursor-pointer">
                                {t.desmosCheckbox}
                            </label>
                        </div>
                    </div>
                )}
                
                <hr className="dark:border-slate-700"/>

                <div className="space-y-2">
                    <label htmlFor="user-level" className="block text-sm font-semibold text-gray-700 dark:text-gray-300">{t.educationLevelLabel}</label>
                    <CustomSelect 
                        options={t.educationLevels}
                        value={level}
                        onChange={setLevel}
                        placeholder={t.selectLevelPlaceholder}
                    />
                </div>
                <div className="mt-6">
                    {mode === 'freestyle' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <button 
                                type="submit" 
                                disabled={isStartDisabled} 
                                className="w-full flex items-center justify-center gap-2 py-4 px-4 border border-transparent rounded-lg shadow-sm text-lg font-bold text-white bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-700 hover:to-cyan-600 disabled:from-slate-400 disabled:to-slate-400 dark:disabled:from-slate-600 dark:disabled:to-slate-600 disabled:cursor-not-allowed focus:outline-none transition-all transform hover:scale-[1.01]"
                            >
                                {remainingSessionSec > 0 ? (
                                    <ShieldCheck className="w-5 h-5 text-emerald-200" />
                                ) : (
                                    <Lock className="w-5 h-5 opacity-80" />
                                )}
                                <span>{t.startExamButton}</span>
                            </button>
                            <button 
                                type="button" 
                                onClick={handleExportPdfOnly}
                                disabled={isStartDisabled} 
                                className="w-full flex justify-center items-center gap-2 py-4 px-4 border-2 border-indigo-500 rounded-lg shadow-sm text-lg font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-700 disabled:border-slate-300 dark:disabled:border-slate-700 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:bg-transparent disabled:cursor-not-allowed focus:outline-none transition-all transform hover:scale-[1.01]"
                            >
                                {remainingSessionSec > 0 ? (
                                    <ShieldCheck className="w-5 h-5 text-emerald-500" />
                                ) : (
                                    <Lock className="w-5 h-5 opacity-80 text-indigo-400" />
                                )}
                                <svg className="w-5 h-5 hidden lg:block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                <span>{t.exportPdfButton}</span>
                            </button>
                        </div>
                    ) : (
                        <button type="submit" disabled={isStartDisabled} className="w-full flex items-center justify-center gap-2 py-4 px-4 border border-transparent rounded-lg shadow-sm text-lg font-bold text-white bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-700 hover:to-cyan-600 disabled:from-slate-400 disabled:to-slate-400 dark:disabled:from-slate-600 dark:disabled:to-slate-600 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all transform hover:scale-[1.02]">
                            {remainingSessionSec > 0 ? (
                                <ShieldCheck className="w-5 h-5 text-emerald-200" />
                            ) : (
                                <Lock className="w-5 h-5 opacity-80" />
                            )}
                            <span>{t.startExamButton}</span>
                        </button>
                    )}
                </div>
            </form>

            {/* MODAL VERIFIKASI KEAMANAN BARCODE DATA MATRIX */}
            <SecurityScannerModal 
                isOpen={isSecurityModalOpen}
                onClose={() => {
                    setIsSecurityModalOpen(false);
                    setPendingAction(null);
                }}
                onSuccess={handleSecuritySuccess}
            />

            {/* POPUP AUTO SAVE TENGAH LAYAR */}
            {isAutoSaveModalOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in"
                    onClick={() => setIsAutoSaveModalOpen(false)}
                >
                    <div
                        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-w-lg w-full max-h-[80vh] flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-700">
                            <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                                <span>{language === 'en' ? 'Auto Save Progress' : 'Auto Save Pembuatan Soal'}</span>
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsAutoSaveModalOpen(false)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                                aria-label="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-3">
                            {autoSaveDrafts.length === 0 ? (
                                <p className="text-sm text-center text-slate-500 dark:text-slate-400 py-8">
                                    {language === 'en'
                                        ? 'No unfinished question generations saved.'
                                        : 'Belum ada progres pembuatan soal yang tersimpan.'}
                                </p>
                            ) : (
                                autoSaveDrafts.map((draft) => (
                                    <div
                                        key={draft.id}
                                        className="p-4 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-blue-400 dark:hover:border-blue-500 transition-all flex flex-col gap-3"
                                    >
                                        <div className="flex items-start gap-2.5">
                                            {draft.sourceType === 'file' ? (
                                                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                            ) : (
                                                <MessageSquareText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <div className="text-sm font-bold text-slate-800 dark:text-slate-100 break-words line-clamp-2">
                                                    {draft.title}
                                                </div>
                                                {draft.keterangan && draft.keterangan.trim() !== '' && (
                                                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 break-words whitespace-pre-wrap">
                                                        {draft.keterangan}
                                                    </p>
                                                )}
                                                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-2">
                                                    Batch {draft.completedBatchIndices.length}/{draft.totalBatches} • {draft.exportFormat === 'pdf' ? (language === 'en' ? 'PDF Export' : 'Ekspor PDF') : 'CBT'}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex justify-end gap-2">
                                            {Array.isArray(draft.rawQuestions) && draft.rawQuestions.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const jsonStr = buildExamJsonString(draft.rawQuestions, {
                                                            subject: draft.detectedSubject,
                                                            duration: draft.detectedDuration || draft.customTime,
                                                        });
                                                        const copied = await copyTextToClipboard(jsonStr);
                                                        if (copied) {
                                                            setCopiedDraftId(draft.id);
                                                            setTimeout(() => setCopiedDraftId((prev) => (prev === draft.id ? null : prev)), 2000);
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold shadow-sm transition-colors cursor-pointer"
                                                >
                                                    {copiedDraftId === draft.id ? (
                                                        <>
                                                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                                            <span>{language === 'en' ? 'Copied!' : 'Tersalin!'}</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                                            <span>{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                                        </>
                                                    )}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleResumeDraft(draft)}
                                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                                            >
                                                <Play className="w-3.5 h-3.5 fill-current" />
                                                <span>{language === 'en' ? 'Continue' : 'Lanjutkan'}</span>
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}
            {/* POPUP INPUT JSON TENGAH LAYAR */}
            {isJsonInputModalOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in"
                    onClick={() => !isImportingJson && setIsJsonInputModalOpen(false)}
                >
                    <div
                        className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-700">
                            <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                <FileJson className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                                <span>{language === 'en' ? 'Input Exam JSON' : 'Input JSON Soal'}</span>
                            </h3>
                            <button
                                type="button"
                                disabled={isImportingJson}
                                onClick={() => setIsJsonInputModalOpen(false)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                                aria-label="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-3">
                            <label htmlFor="json-input-textarea" className="block text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                                {language === 'en'
                                    ? 'Paste exam JSON (multiple-choice / essay):'
                                    : 'Tempel format JSON soal (pilihan ganda / esai):'}
                            </label>
                            <textarea
                                id="json-input-textarea"
                                value={jsonInputText}
                                onChange={(e) => {
                                    setJsonInputText(e.target.value);
                                    if (jsonInputError) setJsonInputError(null);
                                }}
                                placeholder={`{\n  "subject": "Fisika",\n  "duration": "60 Menit",\n  "questions": [\n    {\n      "id": 1,\n      "type": "multiple-choice",\n      "question": "...",\n      "choices": ["A. ...", "B. ...", "C. ...", "D. ...", "E. ..."],\n      "correctAnswer": "A",\n      "explanation": "..."\n    }\n  ]\n}`}
                                rows={11}
                                spellCheck={false}
                                disabled={isImportingJson}
                                className="w-full px-3.5 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors disabled:opacity-50"
                            />
                            {jsonInputError && (
                                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-medium text-red-600 dark:text-red-300 flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span>{jsonInputError}</span>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40">
                            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                                <input
                                    type="checkbox"
                                    checked={useDesmos}
                                    disabled={isImportingJson}
                                    onChange={(e) => setUseDesmos(e.target.checked)}
                                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                                />
                                <span>Desmos</span>
                            </label>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={isImportingJson}
                                    onClick={() => setIsJsonInputModalOpen(false)}
                                    className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                                >
                                    {t.cancelButton}
                                </button>
                                <button
                                    type="button"
                                    disabled={isImportingJson || !jsonInputText.trim()}
                                    onClick={handleImportJsonToCbt}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 dark:disabled:bg-slate-600 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                                >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>
                                        {isImportingJson
                                            ? (language === 'en' ? 'Processing...' : 'Memproses...')
                                            : (language === 'en' ? 'Open in CBT' : 'Masuk ke CBT')}
                                    </span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default StartScreen;