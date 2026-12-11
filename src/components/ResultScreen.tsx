import React, { useState, useEffect, useMemo, useRef } from 'react';
import { UserData, Question, QuestionResult, ExamArchiveItem } from '../types';
import MathJaxComponent from './MathJaxComponent';
import LatexTableRenderer from './LatexTableRenderer';
import { gradeHandwrittenAnswer, gradeEssayAnswer, svgToPngBase64 } from '../services/geminiService';
import { compileTikzToPngDataUrl, extractEmbeddedTikz, hasTikzEnvironment } from '../services/latexExportService';
import { buildExamJsonString, copyTextToClipboard } from '../utils/examJsonUtils';
import {
    createArchiveId,
    generateExamMemoryCode,
    getExamArchives,
    pickNextColorIndex,
    saveExamArchive,
} from '../services/archiveService';
import {
    CheckCircle2,
    XCircle,
    Clock,
    HelpCircle,
    Search,
    Award,
    BookOpen,
    ChevronDown,
    ChevronUp,
    RefreshCw,
    User,
    ArrowRight,
    TrendingUp,
    AlertTriangle,
    Eye,
    EyeOff,
    Check,
    Copy,
    Home,
} from 'lucide-react';
import { useLanguage, LanguageToggle } from '../contexts/LanguageContext';

interface ResultScreenProps {
    userData: UserData;
    questions: Question[];
    answers: (string | null)[];
    timers?: number[];
    error: string | null;
    onRetake: () => void;
    mode: 'freestyle';
    subjectName?: string;
    durationMinutes?: number;
    useDesmos?: boolean;
    archiveId?: string;
    memCode?: string;
    savedArchive?: ExamArchiveItem | null;
}

const ResultScreen: React.FC<ResultScreenProps> = ({
    userData,
    questions,
    answers,
    timers = [],
    onRetake,
    subjectName,
    durationMinutes = 60,
    useDesmos = false,
    archiveId,
    memCode,
    savedArchive = null,
}) => {
    const { language, t } = useLanguage();
    const [finalScore, setFinalScore] = useState<number | null>(
        savedArchive ? savedArchive.finalScore : null
    );
    const [gradingResults, setGradingResults] = useState<Record<number, QuestionResult>>(
        savedArchive ? savedArchive.gradingResults : {}
    );

    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState<'all' | 'correct' | 'incorrect'>('all');
    const [isJsonCopied, setIsJsonCopied] = useState(false);
    const [expandedExplanations, setExpandedExplanations] = useState<Record<number, boolean>>(() => {
        if (!savedArchive) return {};
        const exp: Record<number, boolean> = {};
        Object.entries(savedArchive.gradingResults || {}).forEach(([idxStr, res]) => {
            if (res && !res.isCorrect) exp[Number(idxStr)] = true;
        });
        return exp;
    });
    const [compiledTikzMap, setCompiledTikzMap] = useState<Record<string, string>>({});

    const resolvedArchiveIdRef = useRef<string>(
        savedArchive?.id || archiveId || createArchiveId()
    );
    const hasSavedArchiveRef = useRef<boolean>(!!savedArchive);

    useEffect(() => {
        let cancelled = false;
        const codesToCompile = new Set<string>();
        for (const q of questions) {
            const hasNonTikzDiagram = !!(
                q.diagram &&
                q.diagram !== 'null' &&
                !hasTikzEnvironment(q.diagram)
            );
            if (!hasNonTikzDiagram) {
                if (q.tikzCode && hasTikzEnvironment(q.tikzCode)) {
                    codesToCompile.add(q.tikzCode);
                } else if (q.diagram && hasTikzEnvironment(q.diagram)) {
                    codesToCompile.add(q.diagram);
                } else if (q.question && hasTikzEnvironment(q.question)) {
                    const ext = extractEmbeddedTikz(q.question).tikzCode;
                    if (ext) codesToCompile.add(ext);
                }
            }
            if (
                q.referenceContent &&
                (q.referenceType === 'diagram' || q.referenceType === 'image') &&
                hasTikzEnvironment(q.referenceContent)
            ) {
                codesToCompile.add(q.referenceContent);
            }
        }

        codesToCompile.forEach((code) => {
            compileTikzToPngDataUrl(code, svgToPngBase64)
                .then((png) => {
                    if (!cancelled && png) {
                        setCompiledTikzMap((prev) =>
                            prev[code] === png ? prev : { ...prev, [code]: png }
                        );
                    }
                })
                .catch(() => {});
        });

        return () => {
            cancelled = true;
        };
    }, [questions]);

    const loadingCount = Object.values(gradingResults).filter((r) => r.status === 'loading').length;

    // Initial grading (skipped when viewing a pre-saved archive item)
    useEffect(() => {
        if (savedArchive) {
            setGradingResults(savedArchive.gradingResults);
            setFinalScore(savedArchive.finalScore);
            return;
        }

        const initialResults: Record<number, QuestionResult> = {};

        questions.forEach((q, i) => {
            const ans = answers[i];

            if (q.type === 'multiple-choice') {
                const correctText = q.correctAnswer?.trim() || '';
                let isCorrect = ans === q.correctAnswer;

                if (!isCorrect && q.choices) {
                    const chosenIdx = q.choices.indexOf(ans || '');
                    if (chosenIdx !== -1) {
                        const letterUpper = String.fromCharCode(65 + chosenIdx);
                        const letterLower = String.fromCharCode(97 + chosenIdx);
                        if (
                            correctText === letterUpper ||
                            correctText === letterLower ||
                            correctText === String(chosenIdx)
                        ) {
                            isCorrect = true;
                        }
                    }
                    const correctIdxByLetter = ['A', 'B', 'C', 'D', 'E'].indexOf(
                        correctText.toUpperCase()
                    );
                    if (correctIdxByLetter !== -1 && q.choices[correctIdxByLetter] === ans) {
                        isCorrect = true;
                    }
                    const correctIdxByLetterLower = ['a', 'b', 'c', 'd', 'e'].indexOf(
                        correctText.toLowerCase()
                    );
                    if (correctIdxByLetterLower !== -1 && q.choices[correctIdxByLetterLower] === ans) {
                        isCorrect = true;
                    }
                }

                let displayCorrectAnswer = correctText;
                if (q.choices) {
                    const idx = ['A', 'B', 'C', 'D', 'E'].indexOf(correctText.toUpperCase());
                    if (idx !== -1 && q.choices[idx]) {
                        displayCorrectAnswer = `${String.fromCharCode(97 + idx)}. ${q.choices[idx]}`;
                    } else {
                        const idxLower = ['a', 'b', 'c', 'd', 'e'].indexOf(correctText.toLowerCase());
                        if (idxLower !== -1 && q.choices[idxLower]) {
                            displayCorrectAnswer = `${String.fromCharCode(97 + idxLower)}. ${
                                q.choices[idxLower]
                            }`;
                        } else {
                            const idxNum = parseInt(correctText, 10);
                            if (!isNaN(idxNum) && q.choices[idxNum]) {
                                displayCorrectAnswer = `${String.fromCharCode(97 + idxNum)}. ${
                                    q.choices[idxNum]
                                }`;
                            }
                        }
                    }
                }

                initialResults[i] = {
                    score: isCorrect ? 100 : 0,
                    isCorrect,
                    feedback: isCorrect ? 'Jawaban Tepat.' : 'Jawaban Kurang Tepat.',
                    mistakeAnalysis: isCorrect
                        ? ''
                        : `Anda memilih opsi yang belum tepat. Jawaban yang benar adalah: ${displayCorrectAnswer}.`,
                    status: 'done',
                };
            } else {
                if (!ans || ans.trim() === '') {
                    initialResults[i] = {
                        score: 0,
                        isCorrect: false,
                        feedback: 'Tidak ada jawaban.',
                        mistakeAnalysis: 'Anda tidak memberikan jawaban untuk soal esai/gambar ini.',
                        status: 'done',
                    };
                } else {
                    initialResults[i] = {
                        score: 0,
                        isCorrect: false,
                        feedback: '',
                        mistakeAnalysis: '',
                        status: 'loading',
                    };
                }
            }
        });

        setGradingResults(initialResults);

        questions.forEach((q, i) => {
            if (q.type !== 'multiple-choice') {
                const ans = answers[i];
                if (ans && ans.trim() !== '') {
                    const isImage = ans.startsWith('data:image');
                    const gradingPromise = isImage
                        ? gradeHandwrittenAnswer(
                              ans,
                              q.question,
                              q.explanation || '',
                              language,
                              q.correctAnswer
                          )
                        : gradeEssayAnswer(
                              ans,
                              q.question,
                              q.explanation || '',
                              language,
                              q.correctAnswer
                          );

                    gradingPromise
                        .then((result) => {
                            setGradingResults((prev) => {
                                const nextState = {
                                    ...prev,
                                    [i]: {
                                        score: result.score,
                                        isCorrect: result.isCorrect,
                                        feedback: result.feedback,
                                        mistakeAnalysis: result.mistakeAnalysis,
                                        status: 'done' as const,
                                    },
                                };
                                if (!result.isCorrect) {
                                    setExpandedExplanations((prevExp) => ({
                                        ...prevExp,
                                        [i]: true,
                                    }));
                                }
                                return nextState;
                            });
                        })
                        .catch(() => {
                            setGradingResults((prev) => ({
                                ...prev,
                                [i]: {
                                    score: 0,
                                    isCorrect: false,
                                    feedback: 'Gagal menilai.',
                                    mistakeAnalysis: 'Gagal terhubung dengan layanan penilaian Gemini.',
                                    status: 'error',
                                },
                            }));
                        });
                }
            } else {
                const defaultResult = initialResults[i];
                if (defaultResult && !defaultResult.isCorrect) {
                    setExpandedExplanations((prevExp) => ({ ...prevExp, [i]: true }));
                }
            }
        });
    }, [questions, answers, savedArchive, language]);

    // Calculate Final Score
    useEffect(() => {
        if (savedArchive) return;
        const resultsArray = Object.values(gradingResults);
        let totalScore = 0;
        resultsArray.forEach((r) => {
            totalScore += r.score;
        });

        if (questions.length > 0 && resultsArray.length === questions.length) {
            setFinalScore(Math.round(totalScore / questions.length));
        }
    }, [gradingResults, questions.length, savedArchive]);

    // Auto-save completed exam to Arsip BelajarSoal in localStorage once all grading completes
    useEffect(() => {
        if (hasSavedArchiveRef.current || savedArchive) return;
        if (questions.length === 0 || finalScore === null) return;
        const resultsArray = Object.values(gradingResults);
        if (resultsArray.length !== questions.length) return;
        if (resultsArray.some((r) => r.status === 'loading')) return;

        hasSavedArchiveRef.current = true;
        const resolvedSubject =
            (typeof subjectName === 'string' && subjectName.trim()) ||
            (typeof window !== 'undefined' ? localStorage.getItem('detectedSubjectName') || '' : '').trim() ||
            'Soal Latihan';

        const existing = getExamArchives();
        const existingItem = existing.find((x) => x.id === resolvedArchiveIdRef.current);
        const resolvedMemCode =
            existingItem?.memCode ||
            memCode ||
            generateExamMemoryCode(
                questions,
                resolvedSubject,
                durationMinutes,
                resolvedArchiveIdRef.current
            );
        saveExamArchive({
            id: resolvedArchiveIdRef.current,
            memCode: resolvedMemCode,
            subject: resolvedSubject,
            finalScore,
            questions,
            answers,
            timers,
            gradingResults,
            userData,
            durationMinutes,
            useDesmos,
            colorIndex: existingItem ? existingItem.colorIndex : pickNextColorIndex(existing),
            completedAt: Date.now(),
            draftState: undefined,
        });
    }, [
        gradingResults,
        finalScore,
        questions,
        answers,
        timers,
        userData,
        subjectName,
        durationMinutes,
        useDesmos,
        savedArchive,
    ]);

    const statsSummary = useMemo(() => {
        const total = questions.length;
        let correct = 0;
        let incorrect = 0;
        let unanswered = 0;

        questions.forEach((_, i) => {
            const ans = answers[i];
            const result = gradingResults[i];

            if (!ans || ans.trim() === '') {
                unanswered++;
            }

            if (result && result.status === 'done') {
                if (result.isCorrect) {
                    correct++;
                } else {
                    incorrect++;
                }
            }
        });

        const totalSeconds = timers.reduce((acc, curr) => acc + (curr || 0), 0);
        const formatTime = (secs: number) => {
            if (secs <= 0) return '0d';
            const hours = Math.floor(secs / 3600);
            const mins = Math.floor((secs % 3600) / 60);
            const remainingSecs = secs % 60;

            if (hours > 0) return `${hours}j ${mins}m ${remainingSecs}d`;
            if (mins > 0) return `${mins}m ${remainingSecs}d`;
            return `${remainingSecs} detik`;
        };

        const avgSecondsPerQ = total > 0 ? Math.round(totalSeconds / total) : 0;

        return {
            total,
            correct,
            incorrect,
            unanswered,
            totalDurationText: formatTime(totalSeconds),
            avgPaceText: avgSecondsPerQ > 0 ? `${avgSecondsPerQ} d/soal` : '0d/soal',
            accuracyRate: total > 0 ? Math.round((correct / total) * 100) : 0,
        };
    }, [questions, answers, gradingResults, timers]);

    const categoryStats = useMemo(() => {
        const categories: Record<string, { total: number; correct: number; totalScore: number }> = {};

        questions.forEach((q, i) => {
            const categoryName = q.category || 'Umum';
            const result = gradingResults[i];
            const isFinished = result && result.status === 'done';
            const isCorrect = result?.isCorrect || false;
            const score = result?.score || 0;

            if (!categories[categoryName]) {
                categories[categoryName] = { total: 0, correct: 0, totalScore: 0 };
            }

            categories[categoryName].total++;
            if (isFinished) {
                if (isCorrect) categories[categoryName].correct++;
                categories[categoryName].totalScore += score;
            }
        });

        return Object.entries(categories).map(([name, data]) => ({
            name,
            total: data.total,
            correct: data.correct,
            avgScore: data.total > 0 ? Math.round(data.totalScore / data.total) : 0,
        }));
    }, [questions, gradingResults]);

    const evaluationProfile = useMemo(() => {
        const score = finalScore !== null ? finalScore : 0;
        const isEn = language === 'en';
        if (score >= 85) {
            return {
                badge: isEn ? 'Excellent (A)' : 'Sangat Baik (A)',
                description: isEn
                    ? 'Your grasp of the subject material is comprehensive and consistent across concepts.'
                    : 'Penguasaan materi Anda sangat mantap dan mendalam, baik pada konsep eksakta maupun analisis teori.',
                textColor: 'text-[#455230] dark:text-[#D6DEC5]',
                ringStroke: 'stroke-[#637545] dark:stroke-[#7B8E5C]',
            };
        } else if (score >= 70) {
            return {
                badge: isEn ? 'Good (B)' : 'Baik (B)',
                description: isEn
                    ? 'Your subject mastery is above average, with a few details worth sharpening.'
                    : 'Penguasaan materi Anda berada di atas rata-rata. Masih terdapat beberapa detail pengerjaan yang dapat ditajamkan kembali.',
                textColor: 'text-[#455230] dark:text-[#D6DEC5]',
                ringStroke: 'stroke-[#637545] dark:stroke-[#7B8E5C]',
            };
        } else if (score >= 55) {
            return {
                badge: isEn ? 'Satisfactory (C)' : 'Cukup Baik (C)',
                description: isEn
                    ? 'Adequate foundational understanding. Review the detailed explanations below.'
                    : 'Pemahaman dasar cukup memadai. Masih ada beberapa miskonsepsi maupun ketidaktelitian hitungan yang perlu ditinjau pada pembahasan di bawah.',
                textColor: 'text-amber-800 dark:text-amber-300',
                ringStroke: 'stroke-amber-600 dark:stroke-amber-400',
            };
        } else {
            return {
                badge: isEn ? 'Needs Practice (D)' : 'Perlu Latihan Ekstra (D)',
                description: isEn
                    ? 'Core subject concepts require further focused attention. Review the breakdown below.'
                    : 'Konsep dasar materi masih memerlukan perhatian lebih dalam. Pelajari kembali pembahasan lengkap pada setiap butir soal di bawah.',
                textColor: 'text-rose-700 dark:text-rose-300',
                ringStroke: 'stroke-rose-600 dark:stroke-rose-400',
            };
        }
    }, [finalScore, language]);

    const filteredQuestions = useMemo(() => {
        return questions
            .map((q, originalIndex) => ({ q, originalIndex }))
            .filter(({ q, originalIndex }) => {
                const result = gradingResults[originalIndex];
                const isCorrect = result?.isCorrect;

                if (activeFilter === 'correct') {
                    if (!result || result.status !== 'done' || !isCorrect) return false;
                }
                if (activeFilter === 'incorrect') {
                    if (result && result.status === 'done' && isCorrect) return false;
                }

                if (searchQuery.trim() !== '') {
                    const query = searchQuery.toLowerCase();
                    const questionText = q.question.toLowerCase();
                    const indicatorText = (q.indicator || '').toLowerCase();
                    const categoryText = (q.category || '').toLowerCase();
                    const choiceText = (q.choices || []).join(' ').toLowerCase();
                    return (
                        questionText.includes(query) ||
                        indicatorText.includes(query) ||
                        categoryText.includes(query) ||
                        choiceText.includes(query)
                    );
                }

                return true;
            });
    }, [questions, gradingResults, activeFilter, searchQuery]);

    const toggleExplanation = (index: number) => {
        setExpandedExplanations((prev) => ({
            ...prev,
            [index]: !prev[index],
        }));
    };

    const toggleAllExplanations = (open: boolean) => {
        const nextState: Record<number, boolean> = {};
        questions.forEach((_, i) => {
            nextState[i] = open;
        });
        setExpandedExplanations(nextState);
    };

    // SVG circular ring math
    const ringRadius = 64;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const clampedScore = finalScore !== null ? Math.max(0, Math.min(100, finalScore)) : 0;
    const ringOffset = ringCircumference - (clampedScore / 100) * ringCircumference;

    return (
        <div className="min-h-screen bg-[#EBEBD8] dark:bg-[#161A11] text-[#455230] dark:text-[#D6DEC5] py-8 sm:py-10 px-4 md:px-8 font-sans">
            <div className="max-w-5xl mx-auto">
                {/* 1. Header & Identity Summary */}
                <header className="mb-7 pb-5 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/70 mb-1.5">
                            <span>{t.reportBadge}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                                {t.completedOn(
                                    new Date(savedArchive?.completedAt || Date.now()).toLocaleDateString(
                                        language === 'en' ? 'en-US' : 'id-ID',
                                        { day: 'numeric', month: 'long', year: 'numeric' }
                                    )
                                )}
                            </span>
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight">
                            {subjectName ? `${t.resultTitle} · ${subjectName}` : t.resultTitle}
                        </h1>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <LanguageToggle />
                        <button
                            type="button"
                            onClick={async () => {
                                const jsonStr = buildExamJsonString(questions, {
                                    subject: subjectName,
                                    duration: durationMinutes,
                                });
                                const copied = await copyTextToClipboard(jsonStr);
                                if (copied) {
                                    setIsJsonCopied(true);
                                    setTimeout(() => setIsJsonCopied(false), 2000);
                                }
                            }}
                            className="h-9 px-3.5 rounded-xl bg-[#F4F4E6] dark:bg-[#252D1C] hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/25 border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#455230] dark:text-[#D6DEC5] font-medium text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                            title={language === 'en' ? 'Copy Exam JSON' : 'Salin JSON Soal'}
                        >
                            {isJsonCopied ? (
                                <>
                                    <Check className="w-4 h-4 stroke-[1.8] text-[#637545] dark:text-[#7B8E5C]" />
                                    <span>{language === 'en' ? 'Copied' : 'Tersalin'}</span>
                                </>
                            ) : (
                                <>
                                    <Copy className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                                    <span>{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                </>
                            )}
                        </button>
                        <button
                            onClick={onRetake}
                            className="h-9 px-4 rounded-xl bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] text-[#EBEBD8] dark:text-[#161A11] font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                        >
                            <Home className="w-4 h-4 stroke-[1.7]" />
                            <span>Beranda</span>
                        </button>
                    </div>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
                    {/* 2. Primary Score Card (Focal Moment) */}
                    <section className="lg:col-span-5 bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[20px] shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none p-6 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center gap-3.5 pb-4 mb-5 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10">
                                {userData.photo ? (
                                    <img
                                        src={userData.photo}
                                        alt={userData.name || 'Siswa'}
                                        className="w-11 h-11 rounded-xl object-cover border border-[#455230]/10 dark:border-[#D6DEC5]/10"
                                    />
                                ) : (
                                    <div className="w-11 h-11 rounded-xl bg-[#E5E7D3] dark:bg-[#161A11]/70 border border-[#455230]/10 dark:border-[#D6DEC5]/10 flex items-center justify-center text-[#455230] dark:text-[#7B8E5C]">
                                        <User className="w-5 h-5 stroke-[1.7]" />
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <h3 className="font-semibold text-base text-[#455230] dark:text-[#D6DEC5] leading-snug truncate">
                                        {userData.name || 'Siswa'}
                                    </h3>
                                    <p className="text-xs text-[#637545] dark:text-[#D6DEC5]/70 font-medium mt-0.5 truncate">
                                        {userData.level}
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-col items-center py-2">
                                <div className="relative w-40 h-40 flex items-center justify-center">
                                    <svg
                                        className="w-full h-full -rotate-90"
                                        viewBox="0 0 152 152"
                                        aria-hidden="true"
                                    >
                                        <circle
                                            cx="76"
                                            cy="76"
                                            r={ringRadius}
                                            fill="none"
                                            strokeWidth="7"
                                            className="stroke-[#E5E7D3] dark:stroke-[#161A11]/80"
                                        />
                                        {finalScore !== null && (
                                            <circle
                                                cx="76"
                                                cy="76"
                                                r={ringRadius}
                                                fill="none"
                                                strokeWidth="7"
                                                strokeLinecap="round"
                                                strokeDasharray={ringCircumference}
                                                strokeDashoffset={ringOffset}
                                                className={`${evaluationProfile.ringStroke} transition-[stroke-dashoffset] duration-700 ease-out`}
                                            />
                                        )}
                                    </svg>
                                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                                        {finalScore !== null ? (
                                            <>
                                                <span
                                                    className={`text-5xl font-semibold tracking-tight tabular-nums leading-none ${evaluationProfile.textColor}`}
                                                >
                                                    {finalScore}
                                                </span>
                                                <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/70 mt-1.5">
                                                    {loadingCount > 0 ? t.calculatingScore : t.finalScoreLabel}
                                                </span>
                                            </>
                                        ) : (
                                            <div className="flex flex-col items-center gap-1.5">
                                                <RefreshCw className="w-5 h-5 animate-spin text-[#637545] dark:text-[#7B8E5C]" />
                                                <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/80">
                                                    {t.calculatingScore}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="mt-4 flex items-center gap-1.5 text-sm font-semibold">
                                    <Award className={`w-4 h-4 stroke-[1.7] ${evaluationProfile.textColor}`} />
                                    <span className={evaluationProfile.textColor}>{evaluationProfile.badge}</span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-4 border-t border-[#455230]/10 dark:border-[#D6DEC5]/10">
                            <p className="text-xs sm:text-[13px] text-[#637545] dark:text-[#D6DEC5]/75 leading-relaxed">
                                {evaluationProfile.description}
                            </p>
                        </div>
                    </section>

                    {/* 3. Grouped Stats Panel */}
                    <section className="lg:col-span-7 bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[20px] shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none overflow-hidden grid grid-cols-2 sm:grid-cols-3 divide-x divide-y divide-[#455230]/10 dark:divide-[#D6DEC5]/10">
                        <div className="p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75">
                                    Akurasi soal
                                </span>
                                <TrendingUp className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <div className="text-2xl font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.accuracyRate}%
                                </div>
                                <p className="text-xs text-[#637545]/85 dark:text-[#D6DEC5]/60 mt-1">
                                    Ketepatan jawaban
                                </p>
                            </div>
                        </div>

                        <div className="p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75">
                                    Durasi ujian
                                </span>
                                <Clock className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <div className="text-2xl font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.totalDurationText}
                                </div>
                                <p className="text-xs text-[#637545]/85 dark:text-[#D6DEC5]/60 mt-1">
                                    Total waktu pengerjaan
                                </p>
                            </div>
                        </div>

                        <div className="p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75">
                                    Rata-rata waktu
                                </span>
                                <RefreshCw className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <div className="text-2xl font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.avgPaceText}
                                </div>
                                <p className="text-xs text-[#637545]/85 dark:text-[#D6DEC5]/60 mt-1">
                                    Kecepatan per soal
                                </p>
                            </div>
                        </div>

                        <div className="p-5 flex flex-col justify-between gap-4 bg-[#E1E3CB]/45 dark:bg-[#7B8E5C]/10">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[#455230] dark:text-[#D6DEC5]">
                                    Benar
                                </span>
                                <CheckCircle2 className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <div className="text-2xl font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.correct}
                                    <span className="text-sm font-medium text-[#637545] dark:text-[#D6DEC5]/65 ml-1">
                                        /{statsSummary.total}
                                    </span>
                                </div>
                                <p className="text-xs text-[#637545] dark:text-[#D6DEC5]/65 mt-1">
                                    Sesuai kunci jawaban
                                </p>
                            </div>
                        </div>

                        <div className="p-5 flex flex-col justify-between gap-4 bg-rose-100/40 dark:bg-rose-950/20">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-rose-800 dark:text-rose-300">
                                    Salah
                                </span>
                                <XCircle className="w-4 h-4 stroke-[1.7] text-rose-600 dark:text-rose-400" />
                            </div>
                            <div>
                                <div className="text-2xl font-semibold text-rose-700 dark:text-rose-300 tracking-tight tabular-nums">
                                    {statsSummary.incorrect}
                                    <span className="text-sm font-medium opacity-70 ml-1">
                                        /{statsSummary.total}
                                    </span>
                                </div>
                                <p className="text-xs text-rose-700/80 dark:text-rose-300/70 mt-1">
                                    Perlu tinjauan ulang
                                </p>
                            </div>
                        </div>

                        <div className="p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75">
                                    Dilewati
                                </span>
                                <HelpCircle className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <div className="text-2xl font-semibold text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.unanswered}
                                    <span className="text-sm font-medium text-[#637545] dark:text-[#D6DEC5]/65 ml-1">
                                        /{statsSummary.total}
                                    </span>
                                </div>
                                <p className="text-xs text-[#637545]/85 dark:text-[#D6DEC5]/60 mt-1">
                                    Soal tidak diisi
                                </p>
                            </div>
                        </div>
                    </section>
                </div>

                {/* 4. Category Performance Breakdown */}
                {categoryStats.length > 0 && (
                    <section className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[20px] p-6 mb-6 shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none">
                        <div className="flex items-center gap-2 pb-4 mb-5 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10">
                            <BookOpen className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                            <h3 className="font-semibold text-base text-[#455230] dark:text-[#D6DEC5]">
                                Analisis skor per bidang uji
                            </h3>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
                            {categoryStats.map((cat, idx) => {
                                const percentage = cat.avgScore;
                                let barColor = 'bg-rose-500';
                                if (percentage >= 80) barColor = 'bg-[#637545] dark:bg-[#7B8E5C]';
                                else if (percentage >= 60) barColor = 'bg-amber-500';

                                return (
                                    <div key={idx} className="flex flex-col">
                                        <div className="flex justify-between items-baseline gap-3 mb-2">
                                            <span className="text-sm font-medium text-[#455230] dark:text-[#D6DEC5] truncate">
                                                {cat.name}
                                            </span>
                                            <span className="text-xs font-mono font-medium text-[#637545] dark:text-[#D6DEC5]/75 tabular-nums shrink-0">
                                                {cat.avgScore}/100 ({cat.correct}/{cat.total})
                                            </span>
                                        </div>
                                        <div className="w-full h-2 bg-[#E5E7D3] dark:bg-[#161A11]/75 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full ${barColor} rounded-full transition-[width] duration-500 ease-out`}
                                                style={{ width: `${percentage}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* 5. Filter Controls, Search Box & Explanations Toggles */}
                <div className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[20px] p-4 mb-6 shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EBEBD8]/80 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10">
                        <button
                            onClick={() => setActiveFilter('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
                                activeFilter === 'all'
                                    ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                    : 'text-[#455230] hover:bg-[#E5E7D3] dark:text-[#D6DEC5]/80 dark:hover:bg-[#252D1C]'
                            }`}
                        >
                            Semua ({questions.length})
                        </button>
                        <button
                            onClick={() => setActiveFilter('correct')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
                                activeFilter === 'correct'
                                    ? 'bg-[#637545] text-[#EBEBD8] dark:bg-[#D6DEC5] dark:text-[#161A11]'
                                    : 'text-[#455230] hover:bg-[#E5E7D3] dark:text-[#D6DEC5]/80 dark:hover:bg-[#252D1C]'
                            }`}
                        >
                            Benar ({statsSummary.correct})
                        </button>
                        <button
                            onClick={() => setActiveFilter('incorrect')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
                                activeFilter === 'incorrect'
                                    ? 'bg-rose-600 text-white'
                                    : 'text-rose-700 hover:bg-rose-100/70 dark:text-rose-300 dark:hover:bg-rose-950/50'
                            }`}
                        >
                            Salah / Tinjau ({statsSummary.incorrect + statsSummary.unanswered})
                        </button>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full lg:w-auto">
                        <div className="relative w-full sm:w-60">
                            <Search className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                placeholder="Cari soal atau indikator..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full h-9 text-xs pl-9 pr-3.5 rounded-xl bg-[#EBEBD8]/80 dark:bg-[#161A11]/65 border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#455230] dark:text-[#D6DEC5] placeholder-[#637545]/60 dark:placeholder-[#D6DEC5]/45 focus:outline-none focus:border-[#637545] dark:focus:border-[#7B8E5C] transition-colors duration-150"
                            />
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
                            <button
                                onClick={() => toggleAllExplanations(true)}
                                title="Buka semua pembahasan soal"
                                className="h-9 px-3 bg-[#EBEBD8]/80 dark:bg-[#161A11]/65 border border-[#455230]/10 dark:border-[#D6DEC5]/10 text-[#455230] dark:text-[#D6DEC5]/85 rounded-xl text-xs font-medium hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/25 flex items-center gap-1.5 flex-1 sm:flex-initial justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer"
                            >
                                <Eye className="w-3.5 h-3.5 stroke-[1.7]" /> Buka semua
                            </button>
                            <button
                                onClick={() => toggleAllExplanations(false)}
                                title="Sembunyikan semua pembahasan"
                                className="h-9 px-3 bg-[#EBEBD8]/80 dark:bg-[#161A11]/65 border border-[#455230]/10 dark:border-[#D6DEC5]/10 text-[#455230] dark:text-[#D6DEC5]/85 rounded-xl text-xs font-medium hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/25 flex items-center gap-1.5 flex-1 sm:flex-initial justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer"
                            >
                                <EyeOff className="w-3.5 h-3.5 stroke-[1.7]" /> Tutup semua
                            </button>
                        </div>
                    </div>
                </div>

                {/* 6. Question Breakdown Cards List */}
                <div className="space-y-4">
                    {filteredQuestions.length > 0 ? (
                        filteredQuestions.map(({ q, originalIndex }) => {
                            const ans = answers[originalIndex];
                            const result = gradingResults[originalIndex];
                            const isImage = ans?.startsWith('data:image');
                            const isMcq = q.type === 'multiple-choice';
                            const isCorrect = result?.isCorrect;
                            const score = result?.score || 0;
                            const isExpanded = !!expandedExplanations[originalIndex];

                            return (
                                <article
                                    key={originalIndex}
                                    className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[20px] shadow-[0_2px_14px_rgba(69,82,48,0.04)] dark:shadow-none overflow-hidden"
                                >
                                    <div className="px-5 sm:px-6 py-4 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#E5E7D3] dark:bg-[#161A11]/70 border border-[#455230]/10 dark:border-[#D6DEC5]/10 text-[#455230] dark:text-[#D6DEC5] font-semibold text-xs tabular-nums">
                                                {originalIndex + 1}
                                            </span>

                                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75">
                                                {q.category && <span>{q.category}</span>}
                                                {q.category && q.cognitiveLevel && <span aria-hidden="true">·</span>}
                                                {q.cognitiveLevel && <span>{q.cognitiveLevel}</span>}
                                                {(q.category || q.cognitiveLevel) && <span aria-hidden="true">·</span>}
                                                <span>{isMcq ? 'Pilihan Ganda' : 'Esai'}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-3 text-xs sm:text-sm">
                                            {result?.status === 'loading' ? (
                                                <span className="font-medium text-xs text-[#637545] dark:text-[#D6DEC5]/80 flex items-center gap-1.5">
                                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Menilai jawaban...
                                                </span>
                                            ) : (
                                                <>
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                                                            isCorrect
                                                                ? 'text-[#455230] dark:text-[#7B8E5C]'
                                                                : 'text-rose-700 dark:text-rose-300'
                                                        }`}
                                                    >
                                                        {isCorrect ? (
                                                            <CheckCircle2 className="w-4 h-4 stroke-[1.8]" />
                                                        ) : (
                                                            <XCircle className="w-4 h-4 stroke-[1.8]" />
                                                        )}
                                                        {isCorrect ? 'Benar' : 'Perlu revisi'}
                                                    </span>
                                                    <span aria-hidden="true" className="text-[#455230]/25 dark:text-[#D6DEC5]/25">
                                                        ·
                                                    </span>
                                                    <span
                                                        className={`font-mono text-sm font-semibold tabular-nums ${
                                                            score >= 70
                                                                ? 'text-[#455230] dark:text-[#D6DEC5]'
                                                                : 'text-rose-700 dark:text-rose-300'
                                                        }`}
                                                    >
                                                        {score}/100
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="px-5 sm:px-6 pt-5 pb-2">
                                        {(() => {
                                            const currentNo = originalIndex + 1;
                                            const qActiveRef = questions.find(
                                                (refQ) =>
                                                    refQ.referenceContent &&
                                                    refQ.referenceIdFrom !== undefined &&
                                                    refQ.referenceIdFrom !== null &&
                                                    refQ.referenceIdTo !== undefined &&
                                                    refQ.referenceIdTo !== null &&
                                                    currentNo >= refQ.referenceIdFrom &&
                                                    currentNo <= refQ.referenceIdTo
                                            );

                                            if (!qActiveRef) return null;

                                            const refType = qActiveRef.referenceType || 'text';
                                            const refTitle =
                                                qActiveRef.referenceTitle ||
                                                `Wacana / Stimulus Soal ${qActiveRef.referenceIdFrom}-${qActiveRef.referenceIdTo}`;

                                            return (
                                                <div className="mb-4 bg-[#EBEBD8]/75 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[14px] p-4 sm:p-5">
                                                    <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 text-xs font-semibold text-[#637545] dark:text-[#D6DEC5]/80">
                                                        <span>{refTitle}</span>
                                                        <span className="tabular-nums">
                                                            No. {qActiveRef.referenceIdFrom}-{qActiveRef.referenceIdTo}
                                                        </span>
                                                    </div>

                                                    {refType === 'text' && (
                                                        <div className="prose dark:prose-invert max-w-[70ch] text-[#455230] dark:text-[#D6DEC5] font-serif leading-[1.7] text-sm">
                                                            <MathJaxComponent content={qActiveRef.referenceContent!} />
                                                        </div>
                                                    )}

                                                    {refType === 'table' && (
                                                        <LatexTableRenderer latexCode={qActiveRef.referenceContent!} />
                                                    )}

                                                    {(refType === 'diagram' || refType === 'image') &&
                                                        (() => {
                                                            const rawRef = qActiveRef.referenceContent!;
                                                            const resolvedRef = hasTikzEnvironment(rawRef)
                                                                ? compiledTikzMap[rawRef] || null
                                                                : rawRef;
                                                            if (!resolvedRef) return null;
                                                            return (
                                                                <div className="flex justify-center bg-white p-3 rounded-xl border border-[#455230]/10">
                                                                    {resolvedRef.startsWith('data:image') ||
                                                                    resolvedRef.startsWith('http') ? (
                                                                        <img
                                                                            src={resolvedRef}
                                                                            alt={refTitle}
                                                                            className="max-h-64 w-auto object-contain rounded-lg"
                                                                        />
                                                                    ) : (
                                                                        <div
                                                                            dangerouslySetInnerHTML={{
                                                                                __html: resolvedRef,
                                                                            }}
                                                                            className="w-full h-auto max-h-64 [&>svg]:max-h-64 [&>svg]:mx-auto"
                                                                        />
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                </div>
                                            );
                                        })()}

                                        {q.indicator && (
                                            <div className="text-xs font-medium text-[#637545] dark:text-[#7B8E5C] mb-2">
                                                Indikator: {q.indicator}
                                            </div>
                                        )}

                                        <div className="text-[#455230] dark:text-[#D6DEC5] text-[15px] sm:text-base leading-[1.7] font-serif max-w-[70ch]">
                                            <MathJaxComponent content={q.question} />
                                        </div>

                                        {(() => {
                                            const qTikz =
                                                q.tikzCode && hasTikzEnvironment(q.tikzCode)
                                                    ? q.tikzCode
                                                    : q.diagram && hasTikzEnvironment(q.diagram)
                                                      ? q.diagram
                                                      : q.question && hasTikzEnvironment(q.question)
                                                        ? extractEmbeddedTikz(q.question).tikzCode
                                                        : null;
                                            const resolvedDiagram =
                                                q.diagram && q.diagram !== 'null' && !hasTikzEnvironment(q.diagram)
                                                    ? q.diagram
                                                    : qTikz
                                                      ? compiledTikzMap[qTikz]
                                                      : null;
                                            if (!resolvedDiagram) return null;
                                            return (
                                                <div className="mt-4 p-3 bg-white rounded-xl border border-[#455230]/10 inline-flex justify-center w-full">
                                                    <img
                                                        src={resolvedDiagram}
                                                        alt={`Diagram untuk Soal ${originalIndex + 1}`}
                                                        className="max-h-80 w-auto object-contain mx-auto rounded-lg"
                                                        referrerPolicy="no-referrer"
                                                    />
                                                </div>
                                            );
                                        })()}

                                        {q.latexTable && q.latexTable !== 'null' && (
                                            <div className="mt-4 p-3 bg-[#EBEBD8]/65 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10 rounded-[14px]">
                                                <LatexTableRenderer latexCode={q.latexTable} />
                                            </div>
                                        )}
                                    </div>

                                    <div className="px-5 sm:px-6 pb-5">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
                                            <div className="bg-[#EBEBD8]/75 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10 p-4 rounded-[14px] flex flex-col justify-between">
                                                <div>
                                                    <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/70 block mb-2">
                                                        Jawaban Anda
                                                    </span>
                                                    {isImage ? (
                                                        <div className="p-2 bg-white rounded-lg border border-[#455230]/10 max-w-full overflow-hidden flex items-center justify-center">
                                                            <img
                                                                src={ans || ''}
                                                                alt="Jawaban Tulis Tangan"
                                                                className="max-w-full max-h-56 object-contain rounded"
                                                            />
                                                        </div>
                                                    ) : (
                                                        <div
                                                            className={`font-medium text-sm leading-relaxed ${
                                                                isCorrect
                                                                    ? 'text-[#455230] dark:text-[#D6DEC5]'
                                                                    : 'text-rose-700 dark:text-rose-300'
                                                            }`}
                                                        >
                                                            <MathJaxComponent
                                                                content={ans || 'Tidak ada jawaban yang diisi.'}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {(!isCorrect || !isMcq) && (
                                                <div className="bg-[#E5E7D3]/75 dark:bg-[#161A11]/70 border border-[#455230]/10 dark:border-[#D6DEC5]/10 p-4 rounded-[14px] flex flex-col justify-between">
                                                    <div>
                                                        <span className="text-xs font-medium text-[#455230] dark:text-[#7B8E5C] block mb-2">
                                                            {isMcq ? 'Kunci jawaban tepat' : 'Poin utama penilaian'}
                                                        </span>
                                                        <div className="font-medium text-sm leading-relaxed text-[#455230] dark:text-[#D6DEC5]">
                                                            <MathJaxComponent
                                                                content={(() => {
                                                                    const rawKey = q.correctAnswer || '';
                                                                    if (q.choices) {
                                                                        const idx = ['A', 'B', 'C', 'D', 'E'].indexOf(
                                                                            rawKey.toUpperCase()
                                                                        );
                                                                        if (idx !== -1 && q.choices[idx]) {
                                                                            return `${String.fromCharCode(
                                                                                97 + idx
                                                                            )}. ${q.choices[idx]}`;
                                                                        }
                                                                        const idxLower = ['a', 'b', 'c', 'd', 'e'].indexOf(
                                                                            rawKey.toLowerCase()
                                                                        );
                                                                        if (idxLower !== -1 && q.choices[idxLower]) {
                                                                            return `${String.fromCharCode(
                                                                                97 + idxLower
                                                                            )}. ${q.choices[idxLower]}`;
                                                                        }
                                                                        const idxNum = parseInt(rawKey, 10);
                                                                        if (!isNaN(idxNum) && q.choices[idxNum]) {
                                                                            return `${String.fromCharCode(
                                                                                97 + idxNum
                                                                            )}. ${q.choices[idxNum]}`;
                                                                        }
                                                                    }
                                                                    return rawKey || 'Tinjau pembahasan detail.';
                                                                })()}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {result?.status === 'done' && (
                                        <div className="px-5 sm:px-6 pb-5">
                                            {!isCorrect ? (
                                                <div className="p-4 rounded-[14px] bg-rose-100/55 dark:bg-rose-950/30 border border-rose-300/50 dark:border-rose-800/40">
                                                    <div className="flex items-center gap-2 mb-1.5">
                                                        <AlertTriangle className="w-4 h-4 stroke-[1.7] text-rose-600 dark:text-rose-400" />
                                                        <h4 className="font-semibold text-xs text-rose-800 dark:text-rose-300">
                                                            Analisis koreksi
                                                        </h4>
                                                    </div>
                                                    <div className="text-xs sm:text-[13px] text-[#455230] dark:text-[#D6DEC5] leading-relaxed min-w-0">
                                                        <MathJaxComponent
                                                            content={
                                                                result.mistakeAnalysis ||
                                                                'Jawaban Anda belum cocok sepenuhnya dengan indikator pengerjaan soal.'
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            ) : (
                                                !isMcq &&
                                                result.feedback && (
                                                    <div className="p-4 rounded-[14px] bg-[#E5E7D3]/65 dark:bg-[#161A11]/55 border border-[#455230]/10 dark:border-[#D6DEC5]/10">
                                                        <div className="flex items-center gap-2 mb-1.5">
                                                            <CheckCircle2 className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C]" />
                                                            <h4 className="font-semibold text-xs text-[#455230] dark:text-[#D6DEC5]">
                                                                Catatan penilaian
                                                            </h4>
                                                        </div>
                                                        <div className="text-xs sm:text-[13px] text-[#455230] dark:text-[#D6DEC5] leading-relaxed min-w-0">
                                                            <MathJaxComponent content={result.feedback} />
                                                        </div>
                                                    </div>
                                                )
                                            )}
                                        </div>
                                    )}

                                    <div className="border-t border-[#455230]/10 dark:border-[#D6DEC5]/10 bg-[#EBEBD8]/40 dark:bg-[#161A11]/35">
                                        <button
                                            onClick={() => toggleExplanation(originalIndex)}
                                            className="w-full px-5 sm:px-6 py-3.5 flex items-center justify-between text-[#455230] hover:bg-[#E5E7D3]/65 dark:text-[#D6DEC5] dark:hover:bg-[#161A11]/55 transition-colors duration-150 focus:outline-none cursor-pointer"
                                        >
                                            <span className="text-xs font-semibold flex items-center gap-2">
                                                <BookOpen className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C] shrink-0" />
                                                Pembahasan terperinci
                                            </span>
                                            {isExpanded ? (
                                                <ChevronUp className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C] shrink-0" />
                                            ) : (
                                                <ChevronDown className="w-4 h-4 stroke-[1.7] text-[#637545] dark:text-[#7B8E5C] shrink-0" />
                                            )}
                                        </button>

                                        {isExpanded && (
                                            <div className="px-5 sm:px-6 pb-6 pt-2 animate-fade-in">
                                                <div className="text-sm sm:text-[15px] text-[#455230] dark:text-[#D6DEC5] leading-[1.75] prose dark:prose-invert max-w-[70ch] break-words min-w-0 font-serif">
                                                    <MathJaxComponent
                                                        content={
                                                            q.explanation || 'Pembahasan tidak tersedia.'
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </article>
                            );
                        })
                    ) : (
                        <div className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-dashed border-[#455230]/20 dark:border-[#D6DEC5]/20 py-14 px-6 rounded-[20px] text-center">
                            <HelpCircle className="w-10 h-10 stroke-[1.5] text-[#9BA685] dark:text-[#7B8E5C] mx-auto mb-3" />
                            <h4 className="font-semibold text-[#455230] dark:text-[#D6DEC5] text-base mb-1">
                                Soal tidak ditemukan
                            </h4>
                            <p className="text-sm text-[#637545] dark:text-[#D6DEC5]/75 max-w-sm mx-auto">
                                Tidak ada butir soal yang sesuai dengan kata kunci pencarian atau filter Anda.
                            </p>
                            <button
                                onClick={() => {
                                    setSearchQuery('');
                                    setActiveFilter('all');
                                }}
                                className="mt-5 h-9 px-4 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] rounded-xl text-xs font-semibold text-[#EBEBD8] dark:text-[#161A11] transition-colors duration-150 cursor-pointer"
                            >
                                Atur ulang filter
                            </button>
                        </div>
                    )}
                </div>

                {/* 7. Footer controls */}
                <footer className="mt-10 text-center pb-16">
                    <button
                        onClick={onRetake}
                        className="h-11 px-7 inline-flex items-center gap-2 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] text-[#EBEBD8] dark:text-[#161A11] rounded-xl font-semibold text-sm transition-colors duration-150 cursor-pointer"
                    >
                        <span>Kembali ke Beranda</span>
                        <ArrowRight className="w-4 h-4 stroke-[1.7]" />
                    </button>
                </footer>
            </div>
        </div>
    );
};

export default ResultScreen;
