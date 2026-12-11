import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Question, NavStatus, UserData, StartData, CbtDraftState } from '../types';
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
import {
    createArchiveId,
    generateExamMemoryCode,
    getExamArchives,
    pickNextColorIndex,
    saveExamArchive,
    saveActiveCbtSession,
    clearActiveCbtSession,
} from '../services/archiveService';
import { buildExamJsonString, copyTextToClipboard } from '../utils/examJsonUtils';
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
    Upload,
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
    onExit?: () => void;
    onDesmosOpenChange?: (isOpen: boolean) => void;
    mode: 'freestyle';
    time: number;
    userData: UserData | null;
    startData?: Partial<StartData> | null;
}

const CbtScreen: React.FC<CbtScreenProps> = ({
    questions,
    onFinish,
    onExit,
    onDesmosOpenChange,
    mode,
    time,
    userData,
    startData,
}) => {
    const { language, t } = useLanguage();
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [userAnswers, setUserAnswers] = useState<(string | null)[]>([]);
    const [isSidenavOpen, setIsSidenavOpen] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
    const [isExitConfirmModalOpen, setIsExitConfirmModalOpen] = useState(false);
    const [isLatexModalOpen, setIsLatexModalOpen] = useState(false);
    const [subjectInput, setSubjectInput] = useState('');
    const [isPaused, setIsPaused] = useState(false);
    const [totalTime, setTotalTime] = useState<number>(0);
    const [timeSpent, setTimeSpent] = useState<number[]>([]);

    const handleFinishRef = useRef<() => void>(() => {});
    const currentIndexRef = useRef<number>(0);
    currentIndexRef.current = currentQuestionIndex;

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
        setDoubtAnswers((prev) => ({
            ...prev,
            [index]: !prev[index],
        }));
    };

    const handleToggleEliminateChoice = (qIndex: number, choiceIdx: number, choiceValue: string) => {
        setEliminatedChoices((prev) => {
            const qMap = { ...(prev[qIndex] || {}) };
            const nextEliminated = !qMap[choiceIdx];
            qMap[choiceIdx] = nextEliminated;
            if (nextEliminated && userAnswers[qIndex] === choiceValue) {
                setUserAnswers((ansPrev) => {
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
        setActiveHighlightTool((prev) => (prev === tool ? null : tool));
    };

    const [isDesmosOpen, setIsDesmosOpen] = useState<boolean>(
        () => Boolean(startData?.useDesmos && startData?.initialShowDesmos)
    );
    const desmosRef = useRef<HTMLDivElement>(null);
    const calculatorInst = useRef<any>(null);

    useEffect(() => {
        if (startData?.useDesmos && typeof startData?.initialShowDesmos === 'boolean') {
            setIsDesmosOpen(startData.initialShowDesmos);
        } else if (!startData?.useDesmos) {
            setIsDesmosOpen(false);
        }
    }, [startData?.useDesmos, startData?.initialShowDesmos]);

    useEffect(() => {
        onDesmosOpenChange?.(Boolean(startData?.useDesmos && isDesmosOpen));
    }, [isDesmosOpen, startData?.useDesmos, onDesmosOpenChange]);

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
            await exportQuestionsToLatexZip(
                questions,
                effectiveUserData,
                { ...startData, mode: startData?.mode || mode, language, userData: effectiveUserData },
                `Soal_Ujian.pdf`,
                customSubjectName
            );
        } catch (error: any) {
            console.error('Gagal mengunduh berkas LaTeX:', error);
            alert('Gagal mengekspor PDF: ' + (error.message || error));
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

    const activeReference = useMemo(() => {
        if (!questions || questions.length === 0) return null;
        const currentNo = currentQuestionIndex + 1;
        const refQuestion = questions.find(
            (q) =>
                q.referenceContent &&
                q.referenceIdFrom !== undefined &&
                q.referenceIdFrom !== null &&
                q.referenceIdTo !== undefined &&
                q.referenceIdTo !== null &&
                currentNo >= q.referenceIdFrom &&
                currentNo <= q.referenceIdTo
        );
        if (refQuestion) {
            return {
                content: refQuestion.referenceContent,
                type: refQuestion.referenceType || 'text',
                idFrom: refQuestion.referenceIdFrom,
                idTo: refQuestion.referenceIdTo,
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
        if (
            activeReference?.content &&
            (activeReference.type === 'diagram' || activeReference.type === 'image') &&
            hasTikzEnvironment(activeReference.content)
        ) {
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
                        setCompiledTikzMap((prev) => (prev[code] === png ? prev : { ...prev, [code]: png }));
                    } else {
                        setFailedTikzMap((prev) => (prev[code] ? prev : { ...prev, [code]: true }));
                    }
                })
                .catch(() => {
                    if (cancelled) return;
                    setFailedTikzMap((prev) => (prev[code] ? prev : { ...prev, [code]: true }));
                });
        });

        return () => {
            cancelled = true;
        };
    }, [currentTikzCode, effectiveDiagram, currentRefTikzCode, compiledTikzMap, failedTikzMap]);

    const isCurrentQuestionArabic = useMemo(() => {
        if (!currentQuestion) return false;
        const textToCheck = (currentQuestion.question || '') + (currentQuestion.choices?.join(' ') || '');
        const hasArabic = /[\u0600-\u06FF]/.test(textToCheck);
        const hasLatin = /[a-zA-Z]{3,}/.test(currentQuestion.question || '');
        if (hasArabic && hasLatin) return false;
        return hasArabic;
    }, [currentQuestion]);

    const handleFinish = useCallback(() => {
        onFinish(userAnswers, timeSpent);
    }, [onFinish, userAnswers, timeSpent]);

    useEffect(() => {
        handleFinishRef.current = handleFinish;
    }, [handleFinish]);

    useEffect(() => {
        if (!questions || questions.length === 0) return;

        const draft = startData?.initialDraft;
        const hasMatchingAnswers =
            draft && Array.isArray(draft.answers) && draft.answers.length === questions.length;
        const hasMatchingTimers =
            draft && Array.isArray(draft.timers) && draft.timers.length === questions.length;

        setUserAnswers(hasMatchingAnswers ? [...draft.answers] : Array(questions.length).fill(null));
        setTimeSpent(hasMatchingTimers ? [...draft.timers] : Array(questions.length).fill(0));
        setDoubtAnswers(draft?.doubtAnswers ? { ...draft.doubtAnswers } : {});
        setEliminatedChoices(draft?.eliminatedChoices ? { ...draft.eliminatedChoices } : {});
        setQuestionHighlights(draft?.questionHighlights ? { ...draft.questionHighlights } : {});

        const restoredIndex =
            typeof draft?.currentQuestionIndex === 'number' &&
            draft.currentQuestionIndex >= 0 &&
            draft.currentQuestionIndex < questions.length
                ? draft.currentQuestionIndex
                : 0;
        setCurrentQuestionIndex(restoredIndex);

        const restoredTime =
            typeof draft?.remainingSeconds === 'number' && draft.remainingSeconds > 0
                ? draft.remainingSeconds
                : time;
        setTotalTime(restoredTime);
    }, [questions, time, startData?.archiveId, startData?.initialDraft]);

    // Persist live CBT session in Chrome localStorage so reloading the exam subweb URL restores it
    const totalTimeRef = useRef<number>(totalTime);
    totalTimeRef.current = totalTime;

    useEffect(() => {
        if (!questions || questions.length === 0 || userAnswers.length !== questions.length) return;
        const resolvedSubject =
            (typeof startData?.detectedSubjectName === 'string' && startData.detectedSubjectName.trim()) ||
            'Soal Latihan';
        const resolvedDuration = startData?.customTime || (time > 0 ? Math.round(time / 60) : 60);
        const archiveId = startData?.archiveId || 'active';
        const memCode =
            startData?.memCode ||
            generateExamMemoryCode(questions, resolvedSubject, resolvedDuration, archiveId);

        saveActiveCbtSession({
            userData: userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
            mode: 'freestyle',
            customTime: resolvedDuration,
            useDesmos: Boolean(startData?.useDesmos),
            initialShowDesmos: Boolean(startData?.useDesmos && isDesmosOpen),
            language,
            detectedSubjectName: resolvedSubject,
            importedQuestions: questions,
            archiveId: startData?.archiveId,
            memCode,
            initialDraft: {
                answers: [...userAnswers],
                timers: [...timeSpent],
                remainingSeconds: totalTimeRef.current > 0 ? totalTimeRef.current : time,
                currentQuestionIndex,
                doubtAnswers: { ...doubtAnswers },
                eliminatedChoices: { ...eliminatedChoices },
                questionHighlights: { ...questionHighlights },
                updatedAt: Date.now(),
            },
        });
    }, [
        questions,
        userAnswers,
        timeSpent,
        currentQuestionIndex,
        doubtAnswers,
        eliminatedChoices,
        questionHighlights,
        isDesmosOpen,
        startData,
        time,
        userData,
        language,
    ]);

    const handleConfirmExit = useCallback(() => {
        const archiveId = startData?.archiveId || createArchiveId();
        const existingArchives = getExamArchives();
        const existingItem = existingArchives.find((item) => item.id === archiveId);

        const resolvedSubject =
            (typeof startData?.detectedSubjectName === 'string' && startData.detectedSubjectName.trim()) ||
            (typeof window !== 'undefined' ? localStorage.getItem('detectedSubjectName') || '' : '').trim() ||
            existingItem?.subject ||
            'Soal Latihan';

        const resolvedDurationMinutes =
            startData?.customTime ||
            existingItem?.durationMinutes ||
            (time > 0 ? Math.round(time / 60) : 60);

        const resolvedMemCode =
            existingItem?.memCode ||
            startData?.memCode ||
            generateExamMemoryCode(questions, resolvedSubject, resolvedDurationMinutes, archiveId);

        const hasAnyAnswer = userAnswers.some(
            (ans) => ans !== null && ans !== undefined && String(ans).trim() !== ''
        );

        const draftState: CbtDraftState = {
            answers: [...userAnswers],
            timers: [...timeSpent],
            remainingSeconds: totalTime,
            currentQuestionIndex,
            doubtAnswers: { ...doubtAnswers },
            eliminatedChoices: { ...eliminatedChoices },
            questionHighlights: { ...questionHighlights },
            updatedAt: Date.now(),
        };

        if (existingItem) {
            const wasAlreadyGraded =
                existingItem.finalScore !== null && existingItem.finalScore !== undefined;

            if (wasAlreadyGraded) {
                saveExamArchive({
                    ...existingItem,
                    memCode: resolvedMemCode,
                    draftState: existingItem.draftState || hasAnyAnswer ? draftState : undefined,
                });
            } else {
                saveExamArchive({
                    ...existingItem,
                    memCode: resolvedMemCode,
                    subject: resolvedSubject,
                    finalScore: null,
                    answers: [...userAnswers],
                    timers: [...timeSpent],
                    completedAt: Date.now(),
                    draftState,
                });
            }
        } else {
            saveExamArchive({
                id: archiveId,
                memCode: resolvedMemCode,
                subject: resolvedSubject,
                finalScore: null,
                questions,
                answers: [...userAnswers],
                timers: [...timeSpent],
                gradingResults: {},
                userData: userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
                durationMinutes: resolvedDurationMinutes,
                useDesmos: startData?.useDesmos || false,
                colorIndex: pickNextColorIndex(existingArchives),
                completedAt: Date.now(),
                draftState,
            });
        }

        clearActiveCbtSession();
        setIsExitConfirmModalOpen(false);
        setIsSidenavOpen(false);
        onExit?.();
    }, [
        startData,
        time,
        userAnswers,
        timeSpent,
        totalTime,
        currentQuestionIndex,
        doubtAnswers,
        eliminatedChoices,
        questionHighlights,
        questions,
        userData,
        onExit,
    ]);

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    useEffect(() => {
        if (isPaused) return;
        const timer = setInterval(() => {
            const activeIdx = currentIndexRef.current;
            setTotalTime((prev) => {
                if (prev <= 1) {
                    setTimeout(() => handleFinishRef.current(), 200);
                    return 0;
                }
                setTimeSpent((tPrev) => {
                    const tNext = [...tPrev];
                    tNext[activeIdx] = (tNext[activeIdx] || 0) + 1;
                    return tNext;
                });
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [isPaused]);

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

        event.target.value = '';
    };

    const isCanvasMode = useMemo(() => {
        if (!currentQuestion || currentQuestion.type !== 'essay') return false;

        if (typeof currentQuestion.requiresDrawing === 'boolean') {
            return currentQuestion.requiresDrawing;
        }

        const qText = currentQuestion.question.toLowerCase();
        const category = currentQuestion.category?.toLowerCase() || '';
        const isExactScience = ['matematika', 'math', 'mtk', 'fisika', 'physics', 'kimia', 'chemistry'].some((s) =>
            category.includes(s)
        );
        if (isExactScience && !qText.includes('jelaskan') && !qText.includes('sebutkan')) return true;

        return false;
    }, [currentQuestion]);

    if (!questions || questions.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen bg-[#EBEBD8] dark:bg-[#161A11] font-sans">
                <div className="w-14 h-14 border-4 border-[#637545] dark:border-[#7B8E5C] border-t-transparent rounded-full animate-spin mb-4" />
                <p className="text-[#455230] dark:text-[#D6DEC5] font-medium">Memuat soal, mohon tunggu...</p>
            </div>
        );
    }

    if (!currentQuestion) return null;

    const displayedTime = formatTime(totalTime);
    const isTimedOut = totalTime <= 0;

    const hasStimulus = !!(
        activeReference ||
        effectiveDiagram ||
        (currentTikzCode && !failedTikzMap[currentTikzCode]) ||
        (currentQuestion.latexTable && currentQuestion.latexTable !== 'null')
    );

    const renderStimulusTitle = () => {
        if (activeReference) {
            const rangeStr =
                activeReference.idFrom === activeReference.idTo
                    ? `${activeReference.idFrom}`
                    : `${activeReference.idFrom}-${activeReference.idTo}`;

            if (activeReference.type === 'table') {
                return (
                    <div className="flex items-center gap-2 text-[#455230] dark:text-[#D6DEC5] font-semibold text-sm">
                        <Table className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                        <span>Tabel untuk No. {rangeStr}</span>
                    </div>
                );
            }
            if (activeReference.type === 'diagram' || activeReference.type === 'image') {
                return (
                    <div className="flex items-center gap-2 text-[#455230] dark:text-[#D6DEC5] font-semibold text-sm">
                        <ImageIcon className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                        <span>Gambar untuk No. {rangeStr}</span>
                    </div>
                );
            }
            return (
                <div className="flex items-center gap-2 text-[#455230] dark:text-[#D6DEC5] font-semibold text-sm">
                    <FileSpreadsheet className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                    <span>Teks untuk No. {rangeStr}</span>
                </div>
            );
        }

        if (currentQuestion.latexTable && currentQuestion.latexTable !== 'null') {
            return (
                <div className="flex items-center gap-2 text-[#455230] dark:text-[#D6DEC5] font-semibold text-sm">
                    <Table className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                    <span>Tabel No. {currentQuestionIndex + 1}</span>
                </div>
            );
        }

        if (effectiveDiagram || (currentTikzCode && !failedTikzMap[currentTikzCode])) {
            return (
                <div className="flex items-center gap-2 text-[#455230] dark:text-[#D6DEC5] font-semibold text-sm">
                    <ImageIcon className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                    <span>Gambar No. {currentQuestionIndex + 1}</span>
                </div>
            );
        }

        return null;
    };

    const renderStimulusContent = () => {
        if (!hasStimulus) return null;

        return (
            <div className="bg-[#EBEBD8]/75 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[14px] p-4 sm:p-5 max-h-[42vh] overflow-y-auto flex flex-col gap-3.5">
                <div className="pb-2 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10">
                    {renderStimulusTitle()}
                </div>

                <div className="flex flex-col gap-4">
                    {activeReference && activeReference.content && (
                        <div className="w-full">
                            {activeReference.type === 'text' && (
                                <div className="prose dark:prose-invert max-w-[68ch] text-[#455230] dark:text-[#D6DEC5] font-serif leading-[1.75] text-sm sm:text-base">
                                    <MathJaxComponent
                                        content={activeReference.content}
                                        highlights={
                                            questionHighlights[`ref_${activeReference.idFrom}_${activeReference.idTo}`] ||
                                            EMPTY_HIGHLIGHTS
                                        }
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
                                            className="relative cursor-zoom-in hover:opacity-95 transition-opacity group flex justify-center bg-white p-3 rounded-xl border border-[#455230]/10"
                                            onClick={() => setIsModalOpen(true)}
                                        >
                                            {effectiveRefContent.startsWith('data:image') ||
                                            effectiveRefContent.startsWith('http') ? (
                                                <img
                                                    src={effectiveRefContent}
                                                    alt="Gambar Soal"
                                                    className="w-auto h-auto max-h-[250px] object-contain rounded-lg"
                                                />
                                            ) : (
                                                <div
                                                    dangerouslySetInnerHTML={{ __html: effectiveRefContent }}
                                                    className="w-full h-auto [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[250px] [&>svg]:mx-auto"
                                                />
                                            )}
                                            <div className="absolute bottom-2 right-2 bg-[#161A11]/90 text-[#D6DEC5] text-[11px] px-2.5 py-1 rounded-lg pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 font-medium">
                                                <ZoomIn className="w-3 h-3" /> Perbesar
                                            </div>
                                        </div>
                                    ) : currentRefTikzCode && !failedTikzMap[currentRefTikzCode] ? (
                                        <div className="w-full py-8 flex items-center justify-center bg-[#F4F4E6] dark:bg-[#252D1C] rounded-xl border border-[#455230]/10 dark:border-[#D6DEC5]/10">
                                            <div className="w-5 h-5 border-2 border-[#637545] dark:border-[#7B8E5C] border-t-transparent rounded-full animate-spin" />
                                        </div>
                                    ) : null}
                                </div>
                            )}
                        </div>
                    )}

                    {effectiveDiagram ? (
                        <div className="w-full flex justify-center">
                            <div
                                className="relative cursor-zoom-in hover:opacity-95 transition-opacity group flex justify-center bg-white p-3 rounded-xl border border-[#455230]/10"
                                onClick={() => setIsModalOpen(true)}
                            >
                                {effectiveDiagram.startsWith('data:image') || effectiveDiagram.startsWith('http') ? (
                                    <img
                                        src={effectiveDiagram}
                                        alt="Gambar Soal"
                                        className="w-auto h-auto max-h-[250px] object-contain rounded-lg"
                                    />
                                ) : (
                                    <div
                                        dangerouslySetInnerHTML={{ __html: effectiveDiagram }}
                                        className="w-full h-auto [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[250px] [&>svg]:mx-auto"
                                    />
                                )}
                                <div className="absolute bottom-2 right-2 bg-[#161A11]/90 text-[#D6DEC5] text-[11px] px-2.5 py-1 rounded-lg pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 font-medium">
                                    <ZoomIn className="w-3 h-3" /> {t.zoomDiagram}
                                </div>
                            </div>
                        </div>
                    ) : currentTikzCode && !failedTikzMap[currentTikzCode] ? (
                        <div className="w-full py-8 flex items-center justify-center bg-[#F4F4E6] dark:bg-[#252D1C] rounded-xl border border-[#455230]/10 dark:border-[#D6DEC5]/10">
                            <div className="w-5 h-5 border-2 border-[#637545] dark:border-[#7B8E5C] border-t-transparent rounded-full animate-spin" />
                        </div>
                    ) : null}

                    {currentQuestion.latexTable && currentQuestion.latexTable !== 'null' && (
                        <LatexTableRenderer latexCode={currentQuestion.latexTable} />
                    )}
                </div>
            </div>
        );
    };

    const progressPercent = questions.length > 0 ? ((currentQuestionIndex + 1) / questions.length) * 100 : 0;

    return (
        <div className="h-screen w-screen overflow-hidden bg-[#EBEBD8] dark:bg-[#161A11] text-[#455230] dark:text-[#D6DEC5] flex flex-col font-sans">
            {/* 1. CLEAN CBT WORKSPACE TOP BAR */}
            <header className="relative h-16 shrink-0 bg-[#EBEBD8]/92 dark:bg-[#161A11]/92 backdrop-blur-md border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 z-30 px-4 sm:px-6 flex justify-between items-center gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <button
                        onClick={() => setIsPaused(!isPaused)}
                        className="w-9 h-9 rounded-xl bg-[#F4F4E6] hover:bg-[#E5E7D3] dark:bg-[#252D1C] dark:hover:bg-[#7B8E5C]/25 border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#455230] dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
                        title={isPaused ? t.resumeExam : t.pauseExam}
                    >
                        {isPaused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4 fill-current" />}
                    </button>

                    <div
                        className={`h-9 px-3.5 rounded-xl border flex items-center gap-2 font-mono text-sm sm:text-base font-semibold tabular-nums shrink-0 ${
                            isTimedOut
                                ? 'bg-rose-100/90 border-rose-300/70 text-rose-800 dark:bg-rose-950/60 dark:border-rose-800/60 dark:text-rose-200'
                                : 'bg-[#F4F4E6] border-[#455230]/12 text-[#455230] dark:bg-[#252D1C] dark:border-[#D6DEC5]/12 dark:text-[#D6DEC5]'
                        }`}
                    >
                        <Clock className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                        <span>{displayedTime}</span>
                    </div>

                    <span className="hidden md:inline-block text-sm font-medium text-[#637545] dark:text-[#D6DEC5]/70 tabular-nums pl-1 truncate">
                        {t.questionCounter(currentQuestionIndex + 1, questions.length)}
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleCopyExamJson}
                        className="h-9 px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors duration-150 bg-[#F4F4E6] text-[#455230] hover:bg-[#E5E7D3] dark:bg-[#252D1C] dark:text-[#D6DEC5] dark:hover:bg-[#7B8E5C]/25 border border-[#455230]/12 dark:border-[#D6DEC5]/12 flex items-center gap-1.5 cursor-pointer"
                        title={language === 'en' ? 'Copy Exam JSON' : 'Salin JSON Soal'}
                    >
                        {isJsonCopied ? (
                            <>
                                <Check className="w-4 h-4 stroke-[1.8] text-[#637545] dark:text-[#7B8E5C]" />
                                <span className="hidden md:inline">{language === 'en' ? 'Copied' : 'Tersalin'}</span>
                                <span className="md:hidden">OK</span>
                            </>
                        ) : (
                            <>
                                <Copy className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                                <span className="hidden md:inline">{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                <span className="md:hidden">JSON</span>
                            </>
                        )}
                    </button>

                    <button
                        onClick={handleOpenLatexModal}
                        disabled={isDownloadingLatex}
                        className={`h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 flex items-center gap-1.5 cursor-pointer ${
                            isDownloadingLatex
                                ? 'bg-[#E5E7D3] text-[#9BA685] dark:bg-[#252D1C]/50 dark:text-[#D6DEC5]/45 cursor-not-allowed'
                                : 'bg-[#637545] text-[#EBEBD8] hover:bg-[#455230] dark:bg-[#7B8E5C] dark:text-[#161A11] dark:hover:bg-[#D6DEC5]'
                        }`}
                        title={t.exportLatex}
                    >
                        <FileCode className="w-4 h-4 stroke-[1.7]" />
                        <span className="hidden md:inline">
                            {isDownloadingLatex ? t.exportLatexProcessing : t.exportLatex}
                        </span>
                        <span className="md:hidden">LaTeX</span>
                    </button>

                    <LanguageToggle />

                    {startData?.useDesmos && (
                        <button
                            onClick={() => setIsDesmosOpen(!isDesmosOpen)}
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                                isDesmosOpen
                                    ? 'bg-[#455230] border-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:border-[#7B8E5C] dark:text-[#161A11]'
                                    : 'bg-[#F4F4E6] hover:bg-[#E5E7D3] border-[#455230]/12 text-[#455230] dark:bg-[#252D1C] dark:hover:bg-[#7B8E5C]/25 dark:border-[#D6DEC5]/12 dark:text-[#D6DEC5]'
                            }`}
                            title={t.desmosCalculatorTitle}
                        >
                            <LineChart className="w-4 h-4 stroke-[1.7]" />
                        </button>
                    )}

                    <button
                        onClick={() => setIsSidenavOpen(true)}
                        className="w-9 h-9 rounded-xl bg-[#F4F4E6] hover:bg-[#E5E7D3] dark:bg-[#252D1C] dark:hover:bg-[#7B8E5C]/25 border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#455230] dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer"
                        title={t.questionListTitle}
                    >
                        <Menu className="w-4 h-4 stroke-[1.7]" />
                    </button>
                </div>

                {/* Quiet 2px exam progress bar */}
                <div
                    className="absolute bottom-0 left-0 h-[2px] bg-[#637545] dark:bg-[#7B8E5C] transition-[width] duration-300 ease-out"
                    style={{ width: `${progressPercent}%` }}
                />
            </header>

            {/* Desmos Floating Overlay */}
            <div
                className={`fixed top-20 right-4 w-[550px] max-w-[90vw] h-[450px] max-h-[70vh] z-40 bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/15 dark:border-[#D6DEC5]/15 shadow-[0_18px_48px_rgba(22,26,17,0.24)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.5)] rounded-[20px] overflow-hidden flex-col resize-y min-h-[300px] ${
                    isDesmosOpen && startData?.useDesmos ? 'flex' : 'hidden'
                }`}
            >
                <div className="bg-[#E5E7D3] dark:bg-[#161A11]/75 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 px-4 py-3 flex justify-between items-center">
                    <span className="font-semibold text-sm text-[#455230] dark:text-[#D6DEC5]">
                        {t.desmosCalculatorTitle}
                    </span>
                    <button
                        onClick={() => setIsDesmosOpen(false)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-[#637545] hover:text-rose-700 hover:bg-[#F4F4E6]/60 dark:text-[#D6DEC5]/75 dark:hover:text-rose-300 dark:hover:bg-[#252D1C] transition-colors duration-150 cursor-pointer"
                    >
                        <X className="w-4 h-4 stroke-[1.8]" />
                    </button>
                </div>
                <div ref={desmosRef} className="w-full flex-grow"></div>
            </div>

            {/* 2. SPLIT HORIZONTAL CONTENT AREA */}
            <div className="flex-1 h-[calc(100vh-64px)] overflow-hidden p-4 sm:p-5 flex flex-col lg:flex-row gap-4 sm:gap-5">
                {/* LEFT PANEL: STIMULUS & QUESTION SHEET */}
                <div className="flex-1 h-full overflow-y-auto rounded-[20px] p-5 sm:p-7 flex flex-col gap-5 bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none">
                    <div className="flex flex-wrap justify-between items-center gap-3 pb-4 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 shrink-0">
                        <h2 className="text-lg font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                            {t.questionNumber(currentQuestionIndex + 1)}
                        </h2>
                        <div className="flex items-center gap-2">
                            <div
                                className="flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-[#EBEBD8]/80 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10"
                                title={language === 'en' ? 'Highlighter' : 'Stabilo'}
                            >
                                <Highlighter className="w-3.5 h-3.5 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C] mr-0.5 shrink-0" />
                                {([
                                    {
                                        color: 'yellow' as const,
                                        bg: 'bg-yellow-200',
                                        label: language === 'en' ? 'Light yellow' : 'Kuning muda',
                                    },
                                    {
                                        color: 'green' as const,
                                        bg: 'bg-green-200',
                                        label: language === 'en' ? 'Light green' : 'Hijau muda',
                                    },
                                    {
                                        color: 'blue' as const,
                                        bg: 'bg-sky-200',
                                        label: language === 'en' ? 'Light blue' : 'Biru muda',
                                    },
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
                                            className={`w-4 h-4 rounded-full transition-[transform,opacity] duration-150 cursor-pointer ${swatch.bg} ${
                                                isActive
                                                    ? 'ring-2 ring-[#455230] dark:ring-[#D6DEC5] scale-110'
                                                    : 'opacity-85 hover:opacity-100'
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
                                    className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                                        activeHighlightTool === 'erase'
                                            ? 'bg-rose-200 text-rose-800 dark:bg-rose-900/70 dark:text-rose-200'
                                            : 'text-[#637545] hover:text-[#455230] dark:text-[#D6DEC5]/75 dark:hover:text-[#D6DEC5]'
                                    }`}
                                >
                                    <Eraser className="w-3.5 h-3.5 stroke-[1.7]" />
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => handleToggleDoubt(currentQuestionIndex)}
                                className={`h-9 px-3.5 rounded-xl border flex items-center gap-1.5 cursor-pointer select-none text-xs sm:text-sm font-medium transition-colors duration-150 ${
                                    doubtAnswers[currentQuestionIndex]
                                        ? 'bg-amber-200/90 border-amber-400/70 text-[#161A11] dark:bg-amber-400/90 dark:border-amber-300 dark:text-[#161A11]'
                                        : 'bg-[#EBEBD8]/80 dark:bg-[#161A11]/55 border-[#455230]/10 dark:border-[#D6DEC5]/10 text-[#455230] dark:text-[#D6DEC5]/85 hover:bg-amber-100/70 dark:hover:bg-amber-900/30'
                                }`}
                            >
                                {doubtAnswers[currentQuestionIndex] ? (
                                    <CheckSquare className="w-4 h-4 stroke-[1.8] text-[#161A11] shrink-0" />
                                ) : (
                                    <Square className="w-4 h-4 stroke-[1.7] text-amber-600 dark:text-amber-400 shrink-0" />
                                )}
                                <span>{t.doubtFlag}</span>
                            </button>
                        </div>
                    </div>

                    <div key={`q-left-${currentQuestionIndex}`} className="flex flex-col gap-5 question-stage-enter">
                        {hasStimulus && renderStimulusContent()}

                        <div
                            className={`text-base sm:text-[17px] leading-[1.75] text-[#455230] dark:text-[#D6DEC5] font-serif max-w-[68ch] min-w-0 ${
                                isCurrentQuestionArabic ? 'text-right dir-rtl arabic-text ml-auto' : 'text-left'
                            }`}
                        >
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
                </div>

                {/* RIGHT PANEL: CHOICES & NAVIGATION CONTROL */}
                <div className="flex-1 h-full overflow-y-auto px-1 sm:px-2 flex flex-col justify-between gap-6">
                    <div key={`q-right-${currentQuestionIndex}`} className="flex flex-col gap-3 question-stage-enter">
                        {currentQuestion.type === 'multiple-choice' ? (
                            <div className="flex flex-col gap-2.5">
                                {currentQuestion.choices?.map((choice, i) => {
                                    const optionLetter = String.fromCharCode(65 + i);
                                    const isEliminated = !!eliminatedChoices[currentQuestionIndex]?.[i];
                                    const isSelected = userAnswers[currentQuestionIndex] === choice && !isEliminated;
                                    const displayChoice = choice
                                        .replace(
                                            /^\s*(?:\*\*|__)?(?:\\textbf\{)?(?:\([A-Ea-e]\)|[A-Ea-e][\.\)])(?:\})?(?:\*\*|__)?(?:\s+|(?=\$|\())/,
                                            ''
                                        )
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
                                                className={`group relative flex-1 min-w-0 flex items-center p-4 rounded-[16px] border transition-[background-color,border-color,opacity] duration-150 ${
                                                    isEliminated
                                                        ? 'bg-[#E5E7D3]/45 dark:bg-[#252D1C]/35 border-transparent opacity-45 cursor-not-allowed select-none'
                                                        : isSelected
                                                            ? 'bg-[#DDE3C7] dark:bg-[#7B8E5C]/25 border-[#455230]/35 dark:border-[#7B8E5C]/65 cursor-pointer'
                                                            : 'bg-[#F4F4E6] dark:bg-[#252D1C] border-[#455230]/10 dark:border-[#D6DEC5]/10 hover:bg-[#E7E9D6] dark:hover:bg-[#7B8E5C]/15 hover:border-[#455230]/20 dark:hover:border-[#D6DEC5]/20 cursor-pointer'
                                                }`}
                                            >
                                                <div className="flex items-center mr-3.5 shrink-0">
                                                    <div
                                                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-semibold text-sm tabular-nums transition-colors duration-150 ${
                                                            isEliminated
                                                                ? 'bg-[#E5E7D3] text-[#9BA685] dark:bg-[#161A11]/55 dark:text-[#D6DEC5]/40 line-through'
                                                                : isSelected
                                                                    ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                                                    : 'bg-[#E5E7D3] text-[#455230] dark:bg-[#161A11]/65 dark:text-[#D6DEC5] group-hover:bg-[#D8DFC0] dark:group-hover:bg-[#7B8E5C]/35'
                                                        }`}
                                                    >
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
                                                <div
                                                    className={`text-base text-[#455230] dark:text-[#D6DEC5] flex-1 min-w-0 leading-relaxed ${
                                                        isEliminated ? 'line-through opacity-60' : ''
                                                    } ${isCurrentQuestionArabic ? 'text-right dir-rtl arabic-text' : 'text-left'}`}
                                                >
                                                    <MathJaxComponent content={displayChoice || choice} />
                                                </div>
                                            </label>

                                            <button
                                                type="button"
                                                onClick={() => handleToggleEliminateChoice(currentQuestionIndex, i, choice)}
                                                title={
                                                    isEliminated
                                                        ? language === 'en'
                                                            ? 'Restore option'
                                                            : 'Batalkan eliminasi'
                                                        : language === 'en'
                                                            ? 'Eliminate option'
                                                            : 'Eliminasi pilihan'
                                                }
                                                aria-label={
                                                    isEliminated
                                                        ? language === 'en'
                                                            ? `Restore option ${optionLetter}`
                                                            : `Batalkan eliminasi pilihan ${optionLetter}`
                                                        : language === 'en'
                                                            ? `Eliminate option ${optionLetter}`
                                                            : `Eliminasi pilihan ${optionLetter}`
                                                }
                                                aria-pressed={isEliminated}
                                                className={`shrink-0 w-11 rounded-[16px] border flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                                                    isEliminated
                                                        ? 'bg-rose-100/90 border-rose-300/70 text-rose-700 hover:bg-rose-200 dark:bg-rose-950/60 dark:border-rose-800/60 dark:text-rose-300 dark:hover:bg-rose-900/70'
                                                        : 'bg-[#F4F4E6] border-[#455230]/10 text-[#637545] hover:text-[#455230] hover:bg-[#E5E7D3] dark:bg-[#252D1C] dark:border-[#D6DEC5]/10 dark:text-[#D6DEC5]/70 dark:hover:text-[#D6DEC5] dark:hover:bg-[#7B8E5C]/20'
                                                }`}
                                            >
                                                <span className="block w-5 h-0.5 rounded-full bg-current" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : isCanvasMode ? (
                            <div className="flex flex-col w-full">
                                <div className="flex items-center flex-wrap gap-2 mb-3">
                                    <div className="flex bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/12 dark:border-[#D6DEC5]/12 p-1 rounded-xl gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setCanvasTool('pen')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                                canvasTool === 'pen'
                                                    ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                                    : 'text-[#455230] hover:bg-[#E5E7D3] dark:text-[#D6DEC5]/80 dark:hover:bg-[#161A11]/50'
                                            }`}
                                        >
                                            <Pencil className="w-3.5 h-3.5 stroke-[1.7]" /> {t.canvasPen}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCanvasTool('eraser')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                                canvasTool === 'eraser'
                                                    ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                                    : 'text-[#455230] hover:bg-[#E5E7D3] dark:text-[#D6DEC5]/80 dark:hover:bg-[#161A11]/50'
                                            }`}
                                        >
                                            <Eraser className="w-3.5 h-3.5 stroke-[1.7]" /> {t.canvasEraser}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCanvasTool('hand')}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                                canvasTool === 'hand'
                                                    ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                                    : 'text-[#455230] hover:bg-[#E5E7D3] dark:text-[#D6DEC5]/80 dark:hover:bg-[#161A11]/50'
                                            }`}
                                        >
                                            <Hand className="w-3.5 h-3.5 stroke-[1.7]" /> {t.canvasHand}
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
                                                className="h-9 px-3.5 rounded-xl border border-[#455230]/12 dark:border-[#D6DEC5]/12 flex items-center gap-1.5 text-xs font-semibold bg-[#F4F4E6] hover:bg-[#E5E7D3] dark:bg-[#252D1C] dark:hover:bg-[#7B8E5C]/25 text-[#455230] dark:text-[#D6DEC5] transition-colors duration-150 disabled:opacity-50 cursor-pointer"
                                            >
                                                <Upload className="w-3.5 h-3.5 stroke-[1.7]" />
                                                <span>Upload Jawaban</span>
                                            </button>
                                        </>
                                    )}
                                </div>

                                <div className="w-full relative z-0">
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
                                    className={`w-full h-64 p-5 text-base leading-relaxed rounded-[16px] border border-[#455230]/12 dark:border-[#D6DEC5]/12 bg-[#F4F4E6] dark:bg-[#252D1C] text-[#455230] dark:text-[#D6DEC5] focus:border-[#637545] dark:focus:border-[#7B8E5C] focus:ring-2 focus:ring-[#637545]/20 dark:focus:ring-[#7B8E5C]/25 outline-none resize-y transition-colors duration-150 placeholder-[#637545]/50 dark:placeholder-[#D6DEC5]/45 ${
                                        isCurrentQuestionArabic ? 'text-right dir-rtl arabic-text' : ''
                                    }`}
                                    placeholder={
                                        isCurrentQuestionArabic
                                            ? 'اكتب إجابتك هنا...'
                                            : t.essayAnswerPlaceholder
                                    }
                                    value={userAnswers[currentQuestionIndex] || ''}
                                    onChange={(e) => handleAnswerChange(e.target.value)}
                                    disabled={isTimedOut}
                                />
                            </div>
                        )}
                    </div>

                    {/* BOTTOM NAVIGATION BUTTONS */}
                    <div className="mt-auto pt-4 border-t border-[#455230]/10 dark:border-[#D6DEC5]/10 flex items-center justify-between gap-4 shrink-0">
                        <button
                            onClick={() => setCurrentQuestionIndex((p) => Math.max(0, p - 1))}
                            disabled={currentQuestionIndex === 0}
                            className="h-11 px-5 bg-[#F4F4E6] hover:bg-[#E5E7D3] dark:bg-[#252D1C] dark:hover:bg-[#7B8E5C]/25 border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#455230] dark:text-[#D6DEC5] rounded-xl font-medium text-sm disabled:opacity-40 transition-colors duration-150 flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                        >
                            <ArrowLeft className="w-4 h-4 stroke-[1.7]" />
                            <span>{t.previousButton}</span>
                        </button>

                        {currentQuestionIndex === questions.length - 1 ? (
                            <button
                                onClick={() => setIsConfirmModalOpen(true)}
                                className="h-11 px-6 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] text-[#EBEBD8] dark:text-[#161A11] rounded-xl font-semibold text-sm transition-colors duration-150 flex items-center gap-2 cursor-pointer"
                            >
                                <Check className="w-4 h-4 stroke-[2]" />
                                <span>{t.finishExamButton}</span>
                            </button>
                        ) : (
                            <button
                                onClick={() =>
                                    setCurrentQuestionIndex((p) => Math.min(questions.length - 1, p + 1))
                                }
                                className="h-11 px-6 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] text-[#EBEBD8] dark:text-[#161A11] rounded-xl font-semibold text-sm transition-colors duration-150 flex items-center gap-2 cursor-pointer"
                            >
                                <span>{t.nextButton}</span>
                                <ArrowRight className="w-4 h-4 stroke-[1.7]" />
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <SideNav
                isOpen={isSidenavOpen}
                onClose={() => setIsSidenavOpen(false)}
                onExit={onExit ? () => setIsExitConfirmModalOpen(true) : undefined}
                questionCount={questions.length}
                navStatuses={questions.map((_, i) => {
                    if (doubtAnswers[i]) return NavStatus.Doubt;
                    if (i === currentQuestionIndex) return NavStatus.Current;
                    if (userAnswers[i]) return NavStatus.Answered;
                    return NavStatus.Default;
                })}
                onNavigate={(i) => {
                    setCurrentQuestionIndex(i);
                    setIsSidenavOpen(false);
                }}
            />

            {(effectiveDiagram ||
                (effectiveRefContent &&
                    activeReference &&
                    (activeReference.type === 'diagram' || activeReference.type === 'image'))) && (
                <ImageModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)}>
                    {(() => {
                        const contentToZoom = effectiveDiagram
                            ? effectiveDiagram
                            : effectiveRefContent || null;

                        if (!contentToZoom) return null;

                        return contentToZoom.startsWith('data:image') || contentToZoom.startsWith('http') ? (
                            <img
                                src={contentToZoom}
                                alt="Full Diagram"
                                className="w-auto h-auto max-w-full max-h-full object-contain rounded-xl"
                            />
                        ) : (
                            <div
                                dangerouslySetInnerHTML={{ __html: contentToZoom }}
                                className="w-full h-auto max-h-[80vh] overflow-auto flex justify-center [&>svg]:mx-auto [&>svg]:max-h-[75vh] [&>svg]:w-auto"
                            />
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

            {onExit && (
                <ConfirmationModal
                    isOpen={isExitConfirmModalOpen}
                    onClose={() => setIsExitConfirmModalOpen(false)}
                    onConfirm={handleConfirmExit}
                    title={t.exitConfirmTitle}
                    message={t.exitConfirmMessage}
                    confirmLabel={t.confirmExitButton}
                    isDestructive
                />
            )}

            {isLatexModalOpen && (
                <div className="fixed inset-0 bg-[#161A11]/65 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
                    <div className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/12 dark:border-[#D6DEC5]/12 rounded-[20px] shadow-[0_18px_48px_rgba(22,26,17,0.3)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.5)] max-w-md w-full p-6 space-y-5 view-stage-enter">
                        <div className="flex justify-between items-center">
                            <h3 className="text-lg font-semibold text-[#455230] dark:text-[#D6DEC5] flex items-center gap-2">
                                <FileCode className="w-5 h-5 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                                {t.latexModalTitle}
                            </h3>
                            <button
                                onClick={() => setIsLatexModalOpen(false)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#637545] hover:text-[#455230] hover:bg-[#E5E7D3] dark:text-[#D6DEC5]/75 dark:hover:text-[#D6DEC5] dark:hover:bg-[#161A11]/60 transition-colors duration-150 cursor-pointer"
                            >
                                <X className="w-4 h-4 stroke-[1.8]" />
                            </button>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-[#455230] dark:text-[#D6DEC5]/85 mb-2">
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
                                className="w-full h-11 px-4 rounded-xl border border-[#455230]/15 dark:border-[#D6DEC5]/15 bg-[#EBEBD8]/80 dark:bg-[#161A11]/70 text-[#455230] dark:text-[#D6DEC5] outline-none focus:border-[#637545] dark:focus:border-[#7B8E5C] focus:ring-2 focus:ring-[#637545]/20 dark:focus:ring-[#7B8E5C]/25 font-medium text-sm transition-colors duration-150"
                                autoFocus
                            />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                onClick={() => setIsLatexModalOpen(false)}
                                className="h-10 px-4 rounded-xl text-sm font-medium text-[#637545] dark:text-[#D6DEC5]/85 bg-[#E5E7D3] dark:bg-[#161A11]/65 hover:bg-[#D8DEC2] dark:hover:bg-[#161A11] transition-colors duration-150 cursor-pointer"
                            >
                                {t.cancelModalButton}
                            </button>
                            <button
                                onClick={() => handleConfirmLatexExport(subjectInput)}
                                className="h-10 px-5 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] text-[#EBEBD8] dark:text-[#161A11] rounded-xl text-sm font-semibold transition-colors duration-150 flex items-center gap-1.5 cursor-pointer"
                            >
                                <Check className="w-4 h-4 stroke-[2]" />
                                {t.latexConfirmButton}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {isPaused && (
                <div className="fixed inset-0 bg-[#161A11]/75 backdrop-blur-md z-50 flex items-center justify-center p-6 animate-fade-in">
                    <div className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/12 dark:border-[#D6DEC5]/12 rounded-[20px] max-w-md w-full p-8 text-center shadow-[0_18px_48px_rgba(22,26,17,0.32)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.5)] flex flex-col items-center">
                        <div className="w-14 h-14 bg-[#E5E7D3] dark:bg-[#161A11]/70 border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-2xl mb-5 flex items-center justify-center">
                            <Pause className="w-6 h-6 stroke-[1.7] text-[#455230] dark:text-[#7B8E5C]" />
                        </div>
                        <h2 className="text-2xl font-semibold text-[#455230] dark:text-[#D6DEC5] mb-2">
                            {t.examPausedTitle}
                        </h2>
                        <p className="text-[#637545] dark:text-[#D6DEC5]/75 mb-7 text-sm leading-relaxed">
                            {t.examPausedDesc}
                        </p>
                        <button
                            onClick={() => setIsPaused(false)}
                            className="h-11 px-7 bg-[#455230] hover:bg-[#637545] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] dark:text-[#161A11] rounded-xl font-semibold text-sm transition-colors duration-150 flex items-center gap-2 cursor-pointer"
                        >
                            <Play className="w-4 h-4 fill-current" />
                            <span>{t.examResumeAction}</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CbtScreen;
