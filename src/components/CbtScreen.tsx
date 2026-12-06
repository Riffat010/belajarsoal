import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Question, NavStatus, UserData, StartData } from '../types';
import SideNav from './SideNav';
import ImageModal from './ImageModal';
import MathJaxComponent, {
    EMPTY_HIGHLIGHTS,
    HighlightColor,
    HighlightTool,
    QuestionHighlights,
} from './MathJaxComponent';
import ConfirmationModal from './ConfirmationModal';
import CanvasAnswer from './CanvasAnswer';
import LatexTableRenderer from './LatexTableRenderer';
import { exportQuestionsToLatexZip, compileTikzToPngDataUrl, extractEmbeddedTikz, hasTikzEnvironment } from '../services/latexExportService';
import { svgToPngBase64 } from '../services/geminiService';
import { buildExamJsonString, copyTextToClipboard } from '../services/autoSaveService';
import { 
    Play, 
    Pause, 
    FileCode, 
    LineChart, 
    Pencil, 
    Eraser, 
    Hand, 
    Highlighter,
    Check, 
    Copy,
    ArrowLeft, 
    ArrowRight, 
    CheckSquare, 
    Square, 
    Menu, 
    X, 
    ZoomIn,
    FileSpreadsheet,
    Clock,
    ImageIcon,
    Table,
    Upload
} from 'lucide-react';
import { useLanguage, LanguageToggle } from '../contexts/LanguageContext';

declare global {
    interface Window {
        Desmos: any;
    }
}

interface CbtScreenProps {
    questions: Question[];
    onFinish: (answers: (string | null)[], timers: number[]) => void;
    mode: 'ielts' | 'freestyle';
    time: number;
    userData: UserData | null;
    startData?: Partial<StartData> | null;
}

const CbtScreen: React.FC<CbtScreenProps> = ({ questions, onFinish, mode, time, userData, startData }) => {
    const { language, t } = useLanguage();
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [userAnswers, setUserAnswers] = useState<(string | null)[]>([]);
    const [isSidenavOpen, setIsSidenavOpen] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
    const [isLatexModalOpen, setIsLatexModalOpen] = useState(false);
    const [subjectInput, setSubjectInput] = useState('');
    const [isPaused, setIsPaused] = useState(false);
    const [questionTimers, setQuestionTimers] = useState<number[]>([]);
    const [totalTime, setTotalTime] = useState<number>(0);
    const [timeSpent, setTimeSpent] = useState<number[]>([]);
    
    // Stable refs to prevent ticker interval reset on state updates
    const handleFinishRef = useRef<() => void>(() => {});
    const currentIndexRef = useRef<number>(0);

    currentIndexRef.current = currentQuestionIndex;
    
    // Canvas tool state: Pen, Eraser, dan Hand (untuk scroll)
    const [canvasTool, setCanvasTool] = useState<'pen' | 'eraser' | 'hand'>('pen');
    const answerImageInputRef = useRef<HTMLInputElement>(null);
    const [isDownloadingLatex, setIsDownloadingLatex] = useState(false);
    const [isJsonCopied, setIsJsonCopied] = useState(false);
    const [doubtAnswers, setDoubtAnswers] = useState<{ [key: number]: boolean }>({});
    const [compiledTikzMap, setCompiledTikzMap] = useState<Record<string, string>>({});
    const [failedTikzMap, setFailedTikzMap] = useState<Record<string, boolean>>({});
    const [activeHighlightTool, setActiveHighlightTool] = useState<HighlightTool>(null);
    const [questionHighlights, setQuestionHighlights] = useState<Record<string, QuestionHighlights>>({});
    const [eliminatedChoices, setEliminatedChoices] = useState<Record<number, Record<number, boolean>>>({});
    const questionSelectionRef = useRef<((tool: HighlightColor | 'erase') => boolean) | null>(null);
    const referenceSelectionRef = useRef<((tool: HighlightColor | 'erase') => boolean) | null>(null);

    const handleToggleDoubt = (index: number) => {
        setDoubtAnswers(prev => ({
            ...prev,
            [index]: !prev[index]
        }));
    };

    const handleToggleEliminateChoice = (qIndex: number, choiceIdx: number, choiceValue: string) => {
        setEliminatedChoices(prev => {
            const qMap = { ...(prev[qIndex] || {}) };
            const nextEliminated = !qMap[choiceIdx];
            qMap[choiceIdx] = nextEliminated;
            if (nextEliminated && userAnswers[qIndex] === choiceValue) {
                setUserAnswers(ansPrev => {
                    const nextAns = [...ansPrev];
                    nextAns[qIndex] = null;
                    return nextAns;
                });
            }
            return { ...prev, [qIndex]: qMap };
        });
    };

    const handleStabiloButtonClick = (tool: HighlightColor | 'erase') => {
        const appliedToQ = questionSelectionRef.current?.(tool) ?? false;
        const appliedToRef = referenceSelectionRef.current?.(tool) ?? false;
        if (appliedToQ || appliedToRef) {
            setActiveHighlightTool(tool);
            return;
        }
        setActiveHighlightTool(prev => (prev === tool ? null : tool));
    };
    
    // Desmos state
    const [isDesmosOpen, setIsDesmosOpen] = useState(false);
    const desmosRef = useRef<HTMLDivElement>(null);
    const calculatorInst = useRef<any>(null);

    useEffect(() => {
        if (isDesmosOpen && desmosRef.current && window.Desmos && !calculatorInst.current) {
            calculatorInst.current = window.Desmos.GraphingCalculator(desmosRef.current, {
                keypad: true,
                expressions: true,
                settingsMenu: true,
                zoomButtons: true,
                expressionsTopbar: true,
                border: false,
            });
        }
    }, [isDesmosOpen]);

    const handleOpenLatexModal = () => {
        setSubjectInput(startData?.detectedSubjectName || '');
        setIsLatexModalOpen(true);
    };

    const handleConfirmLatexExport = async (customSubjectName: string) => {
        setIsLatexModalOpen(false);
        setIsDownloadingLatex(true);
        try {
            const effectiveUserData: UserData = userData || { name: 'Siswa', level: 'SMA / SMK / MA' };
            await exportQuestionsToLatexZip(questions, effectiveUserData, { ...startData, mode: startData?.mode || mode, language, userData: effectiveUserData }, `Soal_Ujian.pdf`, customSubjectName);
        } catch (error: any) {
            console.error("Gagal mengunduh berkas LaTeX:", error);
            alert("Gagal mengekspor PDF: " + (error.message || error));
        } finally {
            setIsDownloadingLatex(false);
        }
    };

    const handleCopyExamJson = async () => {
        const jsonStr = buildExamJsonString(questions, {
            subject: startData?.detectedSubjectName,
            duration: startData?.customTime || (time > 0 ? Math.round(time / 60) : 60),
        });
        const copied = await copyTextToClipboard(jsonStr);
        if (copied) {
            setIsJsonCopied(true);
            setTimeout(() => setIsJsonCopied(false), 2000);
        }
    };

    const currentQuestion = useMemo(() => {
        if (!questions || questions.length === 0) return null;
        return questions[currentQuestionIndex];
    }, [questions, currentQuestionIndex]);

    // --- AUTOMATIC TIKZ COMPILATION FOR CURRENT QUESTION & REFERENCE ---
    const activeReference = useMemo(() => {
        if (!questions || questions.length === 0) return null;
        const currentNo = currentQuestionIndex + 1;
        const refQuestion = questions.find(q =>
            q.referenceContent &&
            q.referenceIdFrom !== undefined && q.referenceIdFrom !== null &&
            q.referenceIdTo !== undefined && q.referenceIdTo !== null &&
            currentNo >= q.referenceIdFrom &&
            currentNo <= q.referenceIdTo
        );
        if (refQuestion) {
            return {
                content: refQuestion.referenceContent,
                type: refQuestion.referenceType || 'text',
                idFrom: refQuestion.referenceIdFrom,
                idTo: refQuestion.referenceIdTo
            };
        }
        return null;
    }, [questions, currentQuestionIndex]);

    const currentTikzCode = useMemo(() => {
        if (!currentQuestion) return null;
        if (currentQuestion.tikzCode && hasTikzEnvironment(currentQuestion.tikzCode)) {
            return currentQuestion.tikzCode;
        }
        if (currentQuestion.diagram && hasTikzEnvironment(currentQuestion.diagram)) {
            return currentQuestion.diagram;
        }
        if (currentQuestion.question && hasTikzEnvironment(currentQuestion.question)) {
            return extractEmbeddedTikz(currentQuestion.question).tikzCode;
        }
        return null;
    }, [currentQuestion]);

    const currentRefTikzCode = useMemo(() => {
        if (activeReference?.content && (activeReference.type === 'diagram' || activeReference.type === 'image') && hasTikzEnvironment(activeReference.content)) {
            return activeReference.content;
        }
        return null;
    }, [activeReference]);

    const effectiveDiagram = useMemo(() => {
        if (!currentQuestion) return null;
        if (currentQuestion.diagram && currentQuestion.diagram !== 'null' && !hasTikzEnvironment(currentQuestion.diagram)) {
            return currentQuestion.diagram;
        }
        if (currentTikzCode && compiledTikzMap[currentTikzCode]) {
            return compiledTikzMap[currentTikzCode];
        }
        return null;
    }, [currentQuestion, currentTikzCode, compiledTikzMap]);

    const effectiveRefContent = useMemo(() => {
        if (!activeReference?.content) return null;
        if (currentRefTikzCode) {
            return compiledTikzMap[currentRefTikzCode] || null;
        }
        return activeReference.content;
    }, [activeReference, currentRefTikzCode, compiledTikzMap]);

    useEffect(() => {
        let cancelled = false;
        const targets: string[] = [];
        if (currentTikzCode && !effectiveDiagram && !compiledTikzMap[currentTikzCode] && !failedTikzMap[currentTikzCode]) {
            targets.push(currentTikzCode);
        }
        if (currentRefTikzCode && !compiledTikzMap[currentRefTikzCode] && !failedTikzMap[currentRefTikzCode]) {
            targets.push(currentRefTikzCode);
        }
        if (targets.length === 0) return;

        targets.forEach((code) => {
            compileTikzToPngDataUrl(code, svgToPngBase64)
                .then((png) => {
                    if (cancelled) return;
                    if (png) {
                        setCompiledTikzMap(prev => (prev[code] === png ? prev : { ...prev, [code]: png }));
                    } else {
                        setFailedTikzMap(prev => (prev[code] ? prev : { ...prev, [code]: true }));
                    }
                })
                .catch(() => {
                    if (cancelled) return;
                    setFailedTikzMap(prev => (prev[code] ? prev : { ...prev, [code]: true }));
                });
        });

        return () => {
            cancelled = true;
        };
    }, [currentTikzCode, effectiveDiagram, currentRefTikzCode, compiledTikzMap, failedTikzMap]);

    // --- ARABIC DETECTION ---
    const isCurrentQuestionArabic = useMemo(() => {
        if (!currentQuestion) return false;
        const textToCheck = (currentQuestion.question || "") + (currentQuestion.choices?.join(" ") || "");
        
        const hasArabic = /[\u0600-\u06FF]/.test(textToCheck);
        const hasLatin = /[a-zA-Z]{3,}/.test(currentQuestion.question || "");

        if (hasArabic && hasLatin) {
            return false;
        }

        return hasArabic;
    }, [currentQuestion]);

    const handleFinish = useCallback(() => {
        onFinish(userAnswers, timeSpent);
    }, [onFinish, userAnswers, timeSpent]);

    useEffect(() => {
        handleFinishRef.current = handleFinish;
    }, [handleFinish]);

    useEffect(() => {
        if (questions && questions.length > 0) {
            setUserAnswers(prev => {
                if (prev.length === questions.length) return prev;
                return Array(questions.length).fill(null);
            });
            setTimeSpent(Array(questions.length).fill(0));
            setEliminatedChoices({});
            setQuestionHighlights({});
            if (mode === 'freestyle') {
                setTotalTime(time);
                setQuestionTimers([]);
            } else {
                setQuestionTimers(Array(questions.length).fill(time));
                setTotalTime(0);
            }
        }
    }, [questions, mode, time]);

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    useEffect(() => {
        if (isPaused) return;
        const timer = setInterval(() => {
            const activeIdx = currentIndexRef.current;
            if (mode === 'ielts') {
                setQuestionTimers(prev => {
                    const next = [...prev];
                    if (next[activeIdx] > 0) {
                        next[activeIdx]--;
                        setTimeSpent(tPrev => {
                            const tNext = [...tPrev];
                            tNext[activeIdx] = (tNext[activeIdx] || 0) + 1;
                            return tNext;
                        });
                    }
                    return next;
                });
            } else {
                setTotalTime(prev => {
                    if (prev <= 1) {
                        setTimeout(() => handleFinishRef.current(), 200);
                        return 0;
                    }
                    setTimeSpent(tPrev => {
                        const tNext = [...tPrev];
                        tNext[activeIdx] = (tNext[activeIdx] || 0) + 1;
                        return tNext;
                    });
                    return prev - 1;
                });
            }
        }, 1000);
        return () => clearInterval(timer);
    }, [isPaused, mode]);

    const handleAnswerChange = (val: string) => {
        const newAnswers = [...userAnswers];
        newAnswers[currentQuestionIndex] = val;
        setUserAnswers(newAnswers);
    };

    const handleAnswerImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const targetIndex = currentQuestionIndex;
        const reader = new FileReader();
        reader.onload = () => {
            const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!rawDataUrl) return;

            const saveAnswer = (dataUrl: string) => {
                setUserAnswers((prev) => {
                    const next = [...prev];
                    next[targetIndex] = dataUrl;
                    return next;
                });
            };

            // Normalize browser-decodable image formats to crisp JPEG (max 2000px) on white background,
            // while preserving raw data URL fallback for formats like HEIC/HEIF decoded server-side by Gemini.
            const img = new Image();
            img.onload = () => {
                try {
                    const maxDim = 2000;
                    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
                    const w = Math.max(1, Math.round(img.width * scale));
                    const h = Math.max(1, Math.round(img.height * scale));
                    const offscreen = document.createElement('canvas');
                    offscreen.width = w;
                    offscreen.height = h;
                    const ctx = offscreen.getContext('2d');
                    if (ctx) {
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);
                        saveAnswer(offscreen.toDataURL('image/jpeg', 0.92));
                        return;
                    }
                } catch {
                    // Fallback to raw data URL
                }
                saveAnswer(rawDataUrl);
            };
            img.onerror = () => {
                // Ensure data URL has an image/* MIME prefix for formats where browser leaves type empty
                if (rawDataUrl.startsWith('data:image/')) {
                    saveAnswer(rawDataUrl);
                } else {
                    const ext = (file.name.split('.').pop() || '').toLowerCase();
                    const extMimeMap: Record<string, string> = {
                        heic: 'image/heic',
                        heif: 'image/heif',
                        webp: 'image/webp',
                        png: 'image/png',
                        gif: 'image/gif',
                        bmp: 'image/bmp',
                        avif: 'image/avif',
                        svg: 'image/svg+xml',
                    };
                    const inferredMime = extMimeMap[ext] || 'image/jpeg';
                    const base64Part = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
                    saveAnswer(`data:${inferredMime};base64,${base64Part}`);
                }
            };
            img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);

        // Allow selecting the same file again
        event.target.value = '';
    };

    const isCanvasMode = useMemo(() => {
        if (mode !== 'freestyle' || !currentQuestion || currentQuestion.type !== 'essay') return false;

        if (typeof currentQuestion.requiresDrawing === 'boolean') {
            return currentQuestion.requiresDrawing;
        }

        const qText = currentQuestion.question.toLowerCase();
        const category = currentQuestion.category?.toLowerCase() || '';
        const isExactScience = ['matematika', 'math', 'mtk', 'fisika', 'physics', 'kimia', 'chemistry'].some(s => category.includes(s));
        if (isExactScience && !qText.includes('jelaskan') && !qText.includes('sebutkan')) return true;
        
        return false;
    }, [mode, currentQuestion]);

    if (!questions || questions.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-900 font-sans">
                <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
                <p className="text-gray-600 dark:text-gray-300 font-medium">Memuat soal, mohon tunggu...</p>
            </div>
        );
    }

    if (!currentQuestion) return null;

    const displayedTime = mode === 'ielts' ? formatTime(questionTimers[currentQuestionIndex] || 0) : formatTime(totalTime);
    const isTimedOut = (mode === 'ielts' && (questionTimers[currentQuestionIndex] || 0) <= 0) || (mode === 'freestyle' && totalTime <= 0);

    const hasStimulus = !!(
        activeReference ||
        effectiveDiagram ||
        (currentTikzCode && !failedTikzMap[currentTikzCode]) ||
        (currentQuestion.latexTable && currentQuestion.latexTable !== 'null')
    );

    const renderStimulusTitle = () => {
        if (activeReference) {
            const rangeStr = activeReference.idFrom === activeReference.idTo 
                ? `${activeReference.idFrom}` 
                : `${activeReference.idFrom}-${activeReference.idTo}`;

            if (activeReference.type === 'table') {
                return (
                    <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-bold text-sm">
                        <Table className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Tabel untuk No. {rangeStr}</span>
                    </div>
                );
            }
            if (activeReference.type === 'diagram' || activeReference.type === 'image') {
                return (
                    <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-bold text-sm">
                        <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Gambar untuk No. {rangeStr}</span>
                    </div>
                );
            }
            return (
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-bold text-sm">
                    <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Teks untuk No. {rangeStr}</span>
                </div>
            );
        }

        if (currentQuestion.latexTable && currentQuestion.latexTable !== 'null') {
            return (
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-bold text-sm">
                    <Table className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Tabel No. {currentQuestionIndex + 1}</span>
                </div>
            );
        }

        if (effectiveDiagram || (currentTikzCode && !failedTikzMap[currentTikzCode])) {
            return (
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-bold text-sm">
                    <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Gambar No. {currentQuestionIndex + 1}</span>
                </div>
            );
        }

        return null;
    };

    const renderStimulusContent = () => {
        if (!hasStimulus) return null;

        return (
            <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700 p-4 max-h-[42vh] overflow-y-auto shadow-inner flex flex-col gap-3">
                <div className="pb-2 border-b border-slate-200 dark:border-slate-700/80">
                    {renderStimulusTitle()}
                </div>

                <div className="flex flex-col gap-4">
                    {/* 1. Shared Wacana / Reference */}
                    {activeReference && activeReference.content && (
                        <div className="w-full">
                            {activeReference.type === 'text' && (
                                <div className="prose dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 font-serif leading-relaxed text-sm sm:text-base">
                                    <MathJaxComponent
                                        content={activeReference.content}
                                        highlights={questionHighlights[`ref_${activeReference.idFrom}_${activeReference.idTo}`] || EMPTY_HIGHLIGHTS}
                                        activeHighlightTool={activeHighlightTool}
                                        onHighlightsChange={(next) =>
                                            setQuestionHighlights((prev) => ({
                                                ...prev,
                                                [`ref_${activeReference.idFrom}_${activeReference.idTo}`]: next,
                                            }))
                                        }
                                        applySelectionRef={referenceSelectionRef}
                                    />
                                </div>
                            )}
                            {activeReference.type === 'table' && (
                                <LatexTableRenderer latexCode={activeReference.content} />
                            )}
                            {(activeReference.type === 'diagram' || activeReference.type === 'image') && (
                                <div className="flex flex-col items-center">
                                    {effectiveRefContent ? (
                                        <div 
                                            className="relative cursor-zoom-in hover:opacity-95 transition-opacity group flex justify-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700"
                                            onClick={() => setIsModalOpen(true)}
                                        >
                                            {effectiveRefContent.startsWith('data:image') || effectiveRefContent.startsWith('http') ? (
                                                <img 
                                                    src={effectiveRefContent} 
                                                    alt="Gambar Soal" 
                                                    className="w-auto h-auto max-h-[250px] object-contain rounded"
                                                />
                                            ) : (
                                                <div 
                                                    dangerouslySetInnerHTML={{ __html: effectiveRefContent }} 
                                                    className="w-full h-auto [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[250px] [&>svg]:mx-auto" 
                                                />
                                            )}
                                            <div className="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[10px] px-2 py-0.5 rounded pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 font-medium">
                                                <ZoomIn className="w-3 h-3" /> Perbesar
                                            </div>
                                        </div>
                                    ) : currentRefTikzCode && !failedTikzMap[currentRefTikzCode] ? (
                                        <div className="w-full py-8 flex items-center justify-center bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700">
                                            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                                        </div>
                                    ) : null}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 2. Question Diagram (SVG/Image or Compiled TikZ) */}
                    {effectiveDiagram ? (
                        <div className="w-full flex justify-center">
                            <div 
                                className="relative cursor-zoom-in hover:opacity-95 transition-opacity group flex justify-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700"
                                onClick={() => setIsModalOpen(true)}
                            >
                                {effectiveDiagram.startsWith('data:image') || effectiveDiagram.startsWith('http') ? (
                                    <img 
                                        src={effectiveDiagram} 
                                        alt="Gambar Soal" 
                                        className="w-auto h-auto max-h-[250px] object-contain rounded"
                                    />
                                ) : (
                                    <div 
                                        dangerouslySetInnerHTML={{ __html: effectiveDiagram }} 
                                        className="w-full h-auto [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[250px] [&>svg]:mx-auto" 
                                    />
                                )}
                                <div className="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[10px] px-2 py-0.5 rounded pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 font-medium">
                                    <ZoomIn className="w-3 h-3" /> {t.zoomDiagram}
                                </div>
                            </div>
                        </div>
                    ) : currentTikzCode && !failedTikzMap[currentTikzCode] ? (
                        <div className="w-full py-8 flex items-center justify-center bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700">
                            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                        </div>
                    ) : null}

                    {/* 3. Question LaTeX Table */}
                    {currentQuestion.latexTable && currentQuestion.latexTable !== 'null' && (
                        <LatexTableRenderer latexCode={currentQuestion.latexTable} />
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="h-screen w-screen overflow-hidden bg-slate-100 dark:bg-slate-900 flex flex-col font-sans">
            {/* 1. HEADER (FIXED TOP 64PX) */}
            <header className="h-16 shrink-0 bg-white dark:bg-slate-800 shadow-sm z-30 px-4 sm:px-6 flex justify-between items-center border-b border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-3">
                    <button 
                        onClick={() => setIsPaused(!isPaused)} 
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition-colors"
                        title={isPaused ? t.resumeExam : t.pauseExam}
                    >
                        {isPaused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5 fill-current" />}
                    </button>
                    <div className={`flex items-center gap-1.5 font-mono text-base sm:text-lg font-bold px-3 py-1 rounded-xl border ${isTimedOut ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800' : 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-slate-700 dark:text-blue-300 dark:border-slate-600'}`}>
                        <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{displayedTime}</span>
                    </div>
                </div>
                
                <div className="flex items-center gap-2 sm:gap-3">
                    {/* COPY JSON BUTTON */}
                    <button
                        type="button"
                        onClick={handleCopyExamJson}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 shadow-sm border bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-blue-400 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-600 cursor-pointer"
                        title={language === 'en' ? 'Copy Exam JSON' : 'Salin JSON Soal'}
                    >
                        {isJsonCopied ? (
                            <>
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                <span className="hidden md:inline">{language === 'en' ? 'Copied!' : 'Tersalin!'}</span>
                                <span className="md:hidden">OK</span>
                            </>
                        ) : (
                            <>
                                <Copy className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                <span className="hidden md:inline">{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                <span className="md:hidden">JSON</span>
                            </>
                        )}
                    </button>

                    {/* EXPORT LATEX BUTTON */}
                    <button 
                        onClick={handleOpenLatexModal}
                        disabled={isDownloadingLatex}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 shadow-sm border
                        ${isDownloadingLatex
                            ? 'bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-500 cursor-not-allowed'
                            : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700 hover:border-emerald-700 dark:bg-emerald-600 dark:border-emerald-500 dark:hover:bg-emerald-500'
                        }`}
                        title={t.exportLatex}
                    >
                        <FileCode className="w-4 h-4 text-white" />
                        <span className="hidden md:inline">
                            {isDownloadingLatex ? t.exportLatexProcessing : t.exportLatex}
                        </span>
                        <span className="md:hidden">LaTeX</span>
                    </button>

                    <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-semibold hidden lg:block ml-1">
                        {t.questionCounter(currentQuestionIndex + 1, questions.length)}
                    </span>

                    {/* TOP-RIGHT LANGUAGE TOGGLE */}
                    <LanguageToggle />

                    {startData?.useDesmos && (
                        <button 
                            onClick={() => setIsDesmosOpen(!isDesmosOpen)} 
                            className={`p-2 rounded-xl transition-colors border ${isDesmosOpen ? 'bg-blue-100 text-blue-700 dark:bg-slate-600 dark:text-blue-300 border-blue-300 dark:border-slate-500' : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'}`}
                            title={t.desmosCalculatorTitle}
                        >
                            <LineChart className="w-5 h-5" />
                        </button>
                    )}

                    <button 
                        onClick={() => setIsSidenavOpen(true)} 
                        className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-white transition-colors border border-slate-200 dark:border-slate-600"
                        title={t.questionListTitle}
                    >
                        <Menu className="w-5 h-5" />
                    </button>
                </div>
            </header>

            {/* Desmos Floating Overlay */}
            <div className={`fixed top-20 right-4 w-[550px] max-w-[90vw] h-[450px] max-h-[70vh] z-40 bg-white dark:bg-slate-800 shadow-2xl rounded-2xl border border-slate-300 dark:border-slate-600 overflow-hidden flex-col resize-y min-h-[300px] ${isDesmosOpen && startData?.useDesmos ? 'flex' : 'hidden'}`}>
                <div className="bg-slate-100 dark:bg-slate-700 px-4 py-2.5 flex justify-between items-center border-b border-slate-200 dark:border-slate-600">
                    <span className="font-bold text-sm text-slate-800 dark:text-slate-100">{t.desmosCalculatorTitle}</span>
                    <button onClick={() => setIsDesmosOpen(false)} className="text-slate-500 hover:text-red-500 dark:text-slate-400 dark:hover:text-red-400 transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <div ref={desmosRef} className="w-full flex-grow"></div>
            </div>

            {/* 2. SPLIT HORIZONTAL CONTENT AREA (ANTISCROLL FULL HEIGHT CONTAINER) */}
            <div className="flex-1 h-[calc(100vh-64px)] overflow-hidden flex flex-col lg:flex-row">
                
                {/* LEFT PANEL: STIMULUS & QUESTION TEXT */}
                <div className="flex-1 h-full overflow-y-auto p-5 sm:p-6 lg:border-r border-slate-200 dark:border-slate-700 flex flex-col gap-5 bg-white dark:bg-slate-800">
                    
                    {/* LEFT PANEL TOP BAR: QUESTION NUMBER, STABILO & RAGU-RAGU BUTTON */}
                    <div className="flex flex-wrap justify-between items-center gap-2 pb-3 border-b border-slate-150 dark:border-slate-700 shrink-0">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                            {t.questionNumber(currentQuestionIndex + 1)}
                        </h2>
                        <div className="flex items-center gap-2">
                            <div
                                className="flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-700/70 border border-slate-200 dark:border-slate-600"
                                title={language === 'en' ? 'Highlighter' : 'Stabilo'}
                            >
                                <Highlighter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 mr-0.5 shrink-0" />
                                {([
                                    { color: 'yellow' as const, bg: 'bg-yellow-200', border: 'border-yellow-400', label: language === 'en' ? 'Light yellow' : 'Kuning muda' },
                                    { color: 'green' as const, bg: 'bg-green-200', border: 'border-green-400', label: language === 'en' ? 'Light green' : 'Hijau muda' },
                                    { color: 'blue' as const, bg: 'bg-sky-200', border: 'border-sky-400', label: language === 'en' ? 'Light blue' : 'Biru muda' },
                                ]).map((swatch) => {
                                    const isActive = activeHighlightTool === swatch.color;
                                    return (
                                        <button
                                            key={swatch.color}
                                            type="button"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => handleStabiloButtonClick(swatch.color)}
                                            aria-label={swatch.label}
                                            aria-pressed={isActive}
                                            title={swatch.label}
                                            className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${swatch.bg} ${swatch.border} ${
                                                isActive
                                                    ? 'ring-2 ring-slate-900 dark:ring-white scale-110'
                                                    : 'hover:scale-105 opacity-90 hover:opacity-100'
                                            }`}
                                        />
                                    );
                                })}
                                <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => handleStabiloButtonClick('erase')}
                                    aria-label={language === 'en' ? 'Erase highlight' : 'Hapus stabilo'}
                                    aria-pressed={activeHighlightTool === 'erase'}
                                    title={language === 'en' ? 'Erase highlight' : 'Hapus stabilo'}
                                    className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                        activeHighlightTool === 'erase'
                                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white'
                                    }`}
                                >
                                    <Eraser className="w-3.5 h-3.5" />
                                </button>
                            </div>
                            <button 
                                type="button"
                                onClick={() => handleToggleDoubt(currentQuestionIndex)}
                                className={`flex items-center gap-1.5 cursor-pointer select-none px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-sm border ${
                                    doubtAnswers[currentQuestionIndex]
                                        ? 'bg-amber-400 border-amber-500 text-slate-900 shadow-amber-200/50 dark:shadow-none'
                                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                                }`}
                            >
                                {doubtAnswers[currentQuestionIndex] ? (
                                    <CheckSquare className="w-4 h-4 text-slate-900 shrink-0" />
                                ) : (
                                    <Square className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                )}
                                <span>{t.doubtFlag}</span>
                            </button>
                        </div>
                    </div>

                    {/* GAMBAR 1 STIMULUS AREA (IF EXISTS) */}
                    {hasStimulus && renderStimulusContent()}

                    {/* QUESTION TEXT */}
                    <div className={`text-base sm:text-lg leading-relaxed text-slate-900 dark:text-slate-100 font-serif min-w-0 ${isCurrentQuestionArabic ? 'text-right dir-rtl arabic-text' : 'text-left'}`}>
                        <MathJaxComponent
                            content={currentQuestion.question}
                            highlights={questionHighlights[`q_${currentQuestionIndex}`] || EMPTY_HIGHLIGHTS}
                            activeHighlightTool={activeHighlightTool}
                            onHighlightsChange={(next) =>
                                setQuestionHighlights((prev) => ({
                                    ...prev,
                                    [`q_${currentQuestionIndex}`]: next,
                                }))
                            }
                            applySelectionRef={questionSelectionRef}
                        />
                    </div>
                </div>

                {/* RIGHT PANEL: CHOICES & NAVIGATION CONTROL */}
                <div className="flex-1 h-full overflow-y-auto p-5 sm:p-6 flex flex-col justify-between gap-6 bg-slate-50/70 dark:bg-slate-900">
                    
                    {/* CHOICES / ANSWER AREA */}
                    <div className="flex flex-col gap-3">
                        {currentQuestion.type === 'multiple-choice' ? (
                            <div className="flex flex-col gap-3">
                                {currentQuestion.choices?.map((choice, i) => {
                                    const optionLetter = String.fromCharCode(65 + i); // A, B, C, D, E
                                    const isEliminated = !!eliminatedChoices[currentQuestionIndex]?.[i];
                                    const isSelected = userAnswers[currentQuestionIndex] === choice && !isEliminated;
                                    const displayChoice = choice
                                        .replace(/^\s*(?:\*\*|__)?(?:\\textbf\{)?(?:\([A-Ea-e]\)|[A-Ea-e][\.\)])(?:\})?(?:\*\*|__)?(?:\s+|(?=\$|\())/, '')
                                        .trim();

                                    return (
                                        <div key={i} className="flex items-stretch gap-2">
                                            <label
                                                onClick={(e) => {
                                                    if (isEliminated || isTimedOut) {
                                                        e.preventDefault();
                                                    }
                                                }}
                                                aria-disabled={isEliminated || isTimedOut}
                                                className={`group relative flex-1 min-w-0 flex items-center p-3.5 sm:p-4 rounded-xl border-2 transition-all duration-200 ${
                                                    isEliminated
                                                        ? 'bg-slate-100/80 border-slate-200 dark:bg-slate-800/40 dark:border-slate-700/60 opacity-45 cursor-not-allowed select-none'
                                                        : isSelected 
                                                            ? 'bg-blue-50 border-blue-600 dark:bg-blue-950/40 dark:border-blue-500 shadow-sm cursor-pointer' 
                                                            : 'bg-white border-slate-200 dark:bg-slate-800 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer'
                                                }`}
                                            >
                                                <div className="flex items-center mr-3.5 shrink-0">
                                                    <div className={`w-7 h-7 rounded-full border-2 flex items-center justify-center font-bold text-xs sm:text-sm transition-colors ${
                                                        isEliminated
                                                            ? 'border-slate-300 bg-slate-200 text-slate-400 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-500 line-through'
                                                            : isSelected 
                                                                ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500' 
                                                                : 'border-slate-300 bg-transparent text-slate-600 dark:text-slate-300 group-hover:border-blue-500'
                                                    }`}>
                                                        {optionLetter}
                                                    </div>
                                                    <input 
                                                        type="radio" 
                                                        name={`q-${currentQuestionIndex}`} 
                                                        value={choice} 
                                                        checked={isSelected} 
                                                        onChange={(e) => {
                                                            if (!isEliminated) handleAnswerChange(e.target.value);
                                                        }} 
                                                        className="hidden" 
                                                        disabled={isTimedOut || isEliminated} 
                                                    />
                                                </div>
                                                <div className={`text-base text-slate-800 dark:text-slate-200 flex-1 min-w-0 ${isEliminated ? 'line-through text-slate-400 dark:text-slate-500' : ''} ${isCurrentQuestionArabic ? 'text-right dir-rtl arabic-text' : 'text-left'}`}>
                                                    <MathJaxComponent content={displayChoice || choice} />
                                                </div>
                                            </label>

                                            <button
                                                type="button"
                                                onClick={() => handleToggleEliminateChoice(currentQuestionIndex, i, choice)}
                                                title={
                                                    isEliminated
                                                        ? (language === 'en' ? 'Restore option' : 'Batalkan eliminasi')
                                                        : (language === 'en' ? 'Eliminate option' : 'Eliminasi pilihan')
                                                }
                                                aria-label={
                                                    isEliminated
                                                        ? (language === 'en' ? `Restore option ${optionLetter}` : `Batalkan eliminasi pilihan ${optionLetter}`)
                                                        : (language === 'en' ? `Eliminate option ${optionLetter}` : `Eliminasi pilihan ${optionLetter}`)
                                                }
                                                aria-pressed={isEliminated}
                                                className={`shrink-0 px-2.5 sm:px-3 rounded-xl border-2 flex items-center justify-center transition-all cursor-pointer ${
                                                    isEliminated
                                                        ? 'bg-rose-50 border-rose-300 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:border-rose-700 dark:text-rose-400 dark:hover:bg-rose-900/50'
                                                        : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700 hover:border-slate-300 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:border-slate-600'
                                                }`}
                                            >
                                                <span className="block w-6 sm:w-7 h-0.5 rounded-full bg-current" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : isCanvasMode ? (
                            <div className="flex flex-col w-full">
                                <div className="flex items-center flex-wrap gap-2 mb-3">
                                    <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl gap-1 border border-slate-200 dark:border-slate-700">
                                        <button 
                                            type="button"
                                            onClick={() => setCanvasTool('pen')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                                canvasTool === 'pen' 
                                                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-sm' 
                                                : 'text-slate-600 hover:text-slate-800 dark:text-slate-300'
                                            }`}
                                        >
                                            <Pencil className="w-3.5 h-3.5" /> {t.canvasPen}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={() => setCanvasTool('eraser')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                                canvasTool === 'eraser' 
                                                ? 'bg-white dark:bg-slate-700 text-rose-600 dark:text-rose-300 shadow-sm' 
                                                : 'text-slate-600 hover:text-slate-800 dark:text-slate-300'
                                            }`}
                                        >
                                            <Eraser className="w-3.5 h-3.5" /> {t.canvasEraser}
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={() => setCanvasTool('hand')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                                canvasTool === 'hand' 
                                                ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-purple-300 shadow-sm' 
                                                : 'text-slate-600 hover:text-slate-800 dark:text-slate-300'
                                            }`}
                                        >
                                            <Hand className="w-3.5 h-3.5" /> {t.canvasHand}
                                        </button>
                                    </div>
                                    {currentQuestion.requiresDrawing === true && (
                                        <>
                                            <input
                                                ref={answerImageInputRef}
                                                type="file"
                                                accept="image/*"
                                                onChange={handleAnswerImageUpload}
                                                disabled={isTimedOut}
                                                className="hidden"
                                            />
                                            <button
                                                type="button"
                                                disabled={isTimedOut}
                                                onClick={() => answerImageInputRef.current?.click()}
                                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-300 border border-slate-200 dark:border-slate-700 transition-all disabled:opacity-50"
                                            >
                                                <Upload className="w-3.5 h-3.5" />
                                                <span>Upload Jawaban</span>
                                            </button>
                                        </>
                                    )}
                                </div>

                                <div className="w-full relative z-0 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-800">
                                    <CanvasAnswer 
                                        key={currentQuestion.id} 
                                        initialData={userAnswers[currentQuestionIndex]} 
                                        onChange={handleAnswerChange} 
                                        activeTool={canvasTool}
                                    />
                                </div>
                            </div>
                        ) : (
                            <div className="relative">
                                <textarea 
                                    className={`w-full h-60 p-4 text-base leading-relaxed border-2 border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 outline-none resize-y transition-all placeholder-slate-400 ${isCurrentQuestionArabic ? 'text-right dir-rtl arabic-text' : ''}`} 
                                    placeholder={isCurrentQuestionArabic ? "اكتب إجابتك هنا..." : t.essayAnswerPlaceholder}
                                    value={userAnswers[currentQuestionIndex] || ''} 
                                    onChange={(e) => handleAnswerChange(e.target.value)} 
                                    disabled={isTimedOut} 
                                />
                            </div>
                        )}
                    </div>

                    {/* BOTTOM NAVIGATION BUTTONS (RIGHT PANEL) */}
                    <div className="mt-auto pt-4 flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 shrink-0">
                        <button 
                            onClick={() => setCurrentQuestionIndex(p => Math.max(0, p - 1))} 
                            disabled={currentQuestionIndex === 0} 
                            className="py-2.5 px-5 bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl font-bold disabled:opacity-40 transition-colors shadow-sm border border-slate-200 dark:border-slate-700 flex items-center gap-2"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span>{t.previousButton}</span>
                        </button>

                        {currentQuestionIndex === questions.length - 1 ? (
                            <button 
                                onClick={() => setIsConfirmModalOpen(true)} 
                                className="py-2.5 px-5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-md transition-all flex items-center gap-2"
                            >
                                <Check className="w-4 h-4" />
                                <span>{t.finishExamButton}</span>
                            </button>
                        ) : (
                            <button 
                                onClick={() => setCurrentQuestionIndex(p => Math.min(questions.length - 1, p + 1))} 
                                className="py-2.5 px-5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-md transition-colors flex items-center gap-2"
                            >
                                <span>{t.nextButton}</span>
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        )}
                    </div>

                </div>

            </div>

            {/* Modals & Overlays */}
            <SideNav 
                isOpen={isSidenavOpen} 
                onClose={() => setIsSidenavOpen(false)} 
                questionCount={questions.length} 
                navStatuses={questions.map((_, i) => {
                    if (doubtAnswers[i]) return NavStatus.Doubt;
                    if (i === currentQuestionIndex) return NavStatus.Current;
                    if (userAnswers[i]) return NavStatus.Answered;
                    return NavStatus.Default;
                })} 
                onNavigate={(i) => { setCurrentQuestionIndex(i); setIsSidenavOpen(false); }} 
            />
            
            {/* Image Modal Handling */}
            {(effectiveDiagram || (effectiveRefContent && activeReference && (activeReference.type === 'diagram' || activeReference.type === 'image'))) && (
                <ImageModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)}>
                    {(() => {
                        const contentToZoom = effectiveDiagram
                            ? effectiveDiagram
                            : (effectiveRefContent || null);

                        if (!contentToZoom) return null;

                        return contentToZoom.startsWith('data:image') || contentToZoom.startsWith('http') ? (
                             <img src={contentToZoom} alt="Full Diagram" className="w-auto h-auto max-w-full max-h-full object-contain rounded-lg" />
                        ) : (
                            <div dangerouslySetInnerHTML={{ __html: contentToZoom }} className="w-full h-auto max-h-[80vh] overflow-auto flex justify-center [&>svg]:mx-auto [&>svg]:max-h-[75vh] [&>svg]:w-auto" />
                        );
                    })()}
                </ImageModal>
            )}

            <ConfirmationModal 
                isOpen={isConfirmModalOpen} 
                onClose={() => setIsConfirmModalOpen(false)} 
                onConfirm={handleFinish} 
                title={t.finishConfirmTitle} 
                message={t.finishConfirmMessage} 
            />

            {/* LATEX SUBJECT MODAL */}
            {isLatexModalOpen && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-6 space-y-4">
                        <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-700 pb-3">
                            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                <FileCode className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                                {t.latexModalTitle}
                            </h3>
                            <button onClick={() => setIsLatexModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div>
                            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                                {t.latexSubjectLabel}
                            </label>
                            <input 
                                type="text" 
                                value={subjectInput}
                                onChange={(e) => setSubjectInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleConfirmLatexExport(subjectInput);
                                }}
                                placeholder={t.latexSubjectPlaceholder}
                                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-sm transition-all"
                                autoFocus
                            />
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <button
                                onClick={() => setIsLatexModalOpen(false)}
                                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                            >
                                {t.cancelModalButton}
                            </button>
                            <button
                                onClick={() => handleConfirmLatexExport(subjectInput)}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors shadow-sm flex items-center gap-1.5"
                            >
                                <Check className="w-4 h-4" />
                                {t.latexConfirmButton}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* PAUSE OVERLAY */}
            {isPaused && (
                <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center flex-col animate-fade-in text-white p-6 text-center">
                    <div className="p-5 bg-slate-800 rounded-full mb-6 border border-slate-700 shadow-2xl">
                        <Pause className="w-12 h-12 text-blue-400" />
                    </div>
                    <h2 className="text-3xl font-bold mb-2">{t.examPausedTitle}</h2>
                    <p className="text-slate-300 max-w-md mb-8 text-sm">{t.examPausedDesc}</p>
                    <button 
                        onClick={() => setIsPaused(false)} 
                        className="px-8 py-3.5 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl font-bold text-base transition-all shadow-xl flex items-center gap-2"
                    >
                        <Play className="w-5 h-5 fill-current" />
                        <span>{t.examResumeAction}</span>
                    </button>
                </div>
            )}
        </div>
    );
};

export default CbtScreen;
