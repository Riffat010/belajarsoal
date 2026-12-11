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
                    ? 'Outstanding! Your grasp of the subject material is comprehensive and profound.'
                    : 'Luar biasa! Penguasaan materi Anda sangat mantap dan mendalam. Anda dapat menguraikan konsep eksakta maupun analisis teori dengan presisi tinggi.',
                colorClass:
                    'bg-[#E1E3CB] text-[#455230] dark:bg-[#7B8E5C] dark:text-[#161A11]',
                textColor: 'text-[#455230] dark:text-[#7B8E5C]',
            };
        } else if (score >= 70) {
            return {
                badge: isEn ? 'Good (B)' : 'Baik (B)',
                description: isEn
                    ? 'Great job! Your subject mastery is above average.'
                    : 'Kerja yang bagus! Penguasaan materi Anda berada di atas rata-rata. Masih terdapat beberapa detail pengerjaan yang dapat ditajamkan kembali.',
                colorClass:
                    'bg-[#E5E7D3] text-[#455230] dark:bg-[#7B8E5C]/30 dark:text-[#D6DEC5]',
                textColor: 'text-[#637545] dark:text-[#D6DEC5]',
            };
        } else if (score >= 55) {
            return {
                badge: isEn ? 'Satisfactory (C)' : 'Cukup Baik (C)',
                description: isEn
                    ? 'Adequate foundational understanding. Please review the detailed explanations below.'
                    : 'Pemahaman dasar yang cukup memadai. Masih ada beberapa miskonsepsi maupun ketidaktelitian hitungan yang perlu ditinjau pada pembahasan di bawah.',
                colorClass:
                    'bg-amber-100/80 text-amber-900 dark:bg-amber-950/45 dark:text-amber-200',
                textColor: 'text-amber-700 dark:text-amber-300',
            };
        } else {
            return {
                badge: isEn ? 'Needs Practice (D)' : 'Perlu Latihan Ekstra (D)',
                description: isEn
                    ? 'Core subject concepts require further focused attention. Review the breakdown below.'
                    : 'Konsep dasar materi masih memerlukan perhatian lebih dalam. Jangan lelah mencoba; pelajari kembali pembahasan lengkap di bawah.',
                colorClass:
                    'bg-rose-100/80 text-rose-900 dark:bg-rose-950/45 dark:text-rose-200',
                textColor: 'text-rose-700 dark:text-rose-300',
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

    return (
        <div className="min-h-screen bg-[#EBEBD8] dark:bg-[#161A11] text-[#455230] dark:text-[#D6DEC5] py-10 px-4 md:px-8 font-sans">
            <div className="max-w-5xl mx-auto">
                {/* 1. Header & Identity Summary */}
                <header className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#637545] dark:text-[#D6DEC5]/80 mb-1.5">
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
                        <h1 className="text-3xl font-extrabold text-[#455230] dark:text-[#D6DEC5] tracking-tight">
                            {subjectName ? `${t.resultTitle} · ${subjectName}` : t.resultTitle}
                        </h1>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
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
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#F4F4E6] dark:bg-[#252D1C] hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/30 text-[#455230] dark:text-[#D6DEC5] font-bold text-xs sm:text-sm shadow-[0_2px_10px_rgba(69,82,48,0.05)] transition-colors cursor-pointer"
                            title={language === 'en' ? 'Copy Exam JSON' : 'Salin JSON Soal'}
                        >
                            {isJsonCopied ? (
                                <>
                                    <Check className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C]" />
                                    <span>{language === 'en' ? 'Copied!' : 'Tersalin!'}</span>
                                </>
                            ) : (
                                <>
                                    <Copy className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C]" />
                                    <span>{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                </>
                            )}
                        </button>
                        <button
                            onClick={onRetake}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] dark:hover:text-[#161A11] text-[#EBEBD8] dark:text-[#161A11] font-bold text-xs sm:text-sm shadow-sm transition-colors cursor-pointer"
                        >
                            <Home className="w-4 h-4" />
                            <span>Beranda</span>
                        </button>
                    </div>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-7">
                    {/* 2. Primary Score Card */}
                    <section className="lg:col-span-5 bg-[#F4F4E6] dark:bg-[#252D1C] rounded-[28px] shadow-[0_6px_26px_rgba(69,82,48,0.05)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.28)] p-6 sm:p-7 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center gap-4 mb-6 pb-2">
                                <div className="relative">
                                    {userData.photo ? (
                                        <img
                                            src={userData.photo}
                                            alt={userData.name || 'Siswa'}
                                            className="w-14 h-14 rounded-full object-cover"
                                        />
                                    ) : (
                                        <div className="w-14 h-14 rounded-full bg-[#455230] dark:bg-[#7B8E5C] flex items-center justify-center text-[#EBEBD8] dark:text-[#161A11]">
                                            <User className="w-7 h-7" />
                                        </div>
                                    )}
                                    <span className="absolute bottom-0 right-0 w-5 h-5 bg-[#637545] dark:bg-[#D6DEC5] rounded-full flex items-center justify-center text-white dark:text-[#161A11] font-bold">
                                        <Check className="w-3 h-3 stroke-[3]" />
                                    </span>
                                </div>
                                <div>
                                    <h3 className="font-bold text-[#455230] dark:text-[#D6DEC5] leading-snug">
                                        {userData.name || 'Siswa'}
                                    </h3>
                                    <p className="text-xs text-[#637545] dark:text-[#D6DEC5]/80 font-medium flex items-center gap-1.5 mt-0.5">
                                        <User className="w-3.5 h-3.5 text-[#637545] dark:text-[#7B8E5C]" /> {userData.level}
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-col items-center py-3">
                                <div className="w-36 h-36 rounded-full bg-[#E5E7D3]/80 dark:bg-[#161A11]/70 flex flex-col items-center justify-center shadow-inner">
                                    {finalScore !== null ? (
                                        <>
                                            <span
                                                className={`text-5xl font-black tracking-tight tabular-nums ${
                                                    evaluationProfile.textColor
                                                } ${loadingCount > 0 ? 'animate-pulse' : ''}`}
                                            >
                                                {finalScore}
                                            </span>
                                            <span className="text-[10px] font-bold text-[#637545] dark:text-[#D6DEC5]/75 uppercase tracking-widest mt-0.5">
                                                {t.finalScoreLabel}
                                            </span>
                                        </>
                                    ) : (
                                        <div className="flex items-center gap-2">
                                            <RefreshCw className="w-5 h-5 animate-spin text-[#637545] dark:text-[#7B8E5C]" />
                                            <span className="text-xs font-semibold text-[#637545] dark:text-[#D6DEC5]/85">
                                                {t.calculatingScore}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className="mt-5 text-center">
                                    <span
                                        className={`inline-flex items-center px-4 py-1.5 rounded-full text-xs font-bold ${evaluationProfile.colorClass}`}
                                    >
                                        <Award className="w-3.5 h-3.5 mr-1.5" />
                                        {evaluationProfile.badge}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 p-4 rounded-2xl bg-[#EBEBD8]/70 dark:bg-[#161A11]/55">
                            <p className="text-xs text-[#637545] dark:text-[#D6DEC5]/80 leading-relaxed italic">
                                "{evaluationProfile.description}"
                            </p>
                        </div>
                    </section>

                    {/* 3. Stats Summary (Borderless Material You Tonal Tiles) */}
                    <section className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
                        <div className="bg-[#F4F4E6] dark:bg-[#252D1C] p-5 rounded-[28px] shadow-[0_6px_24px_rgba(69,82,48,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.25)] flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-[#637545] dark:text-[#D6DEC5]/80">
                                    Akurasi Soal
                                </span>
                                <TrendingUp className="w-4 h-4 text-[#455230] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.accuracyRate}%
                                </h4>
                                <p className="text-[11px] text-[#637545] dark:text-[#D6DEC5]/70 mt-1">
                                    Ketepatan jawaban
                                </p>
                            </div>
                        </div>

                        <div className="bg-[#F4F4E6] dark:bg-[#252D1C] p-5 rounded-[28px] shadow-[0_6px_24px_rgba(69,82,48,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.25)] flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-[#637545] dark:text-[#D6DEC5]/80">
                                    Durasi Ujian
                                </span>
                                <Clock className="w-4 h-4 text-[#455230] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.totalDurationText}
                                </h4>
                                <p className="text-[11px] text-[#637545] dark:text-[#D6DEC5]/70 mt-1">
                                    Total waktu pengerjaan
                                </p>
                            </div>
                        </div>

                        <div className="bg-[#F4F4E6] dark:bg-[#252D1C] p-5 rounded-[28px] shadow-[0_6px_24px_rgba(69,82,48,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.25)] flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-[#637545] dark:text-[#D6DEC5]/80">
                                    Rata-rata Pace
                                </span>
                                <RefreshCw className="w-4 h-4 text-[#455230] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.avgPaceText}
                                </h4>
                                <p className="text-[11px] text-[#637545] dark:text-[#D6DEC5]/70 mt-1">
                                    Kecepatan per butir soal
                                </p>
                            </div>
                        </div>

                        <div className="bg-[#E1E3CB] dark:bg-[#7B8E5C]/25 p-5 rounded-[28px] shadow-[0_6px_24px_rgba(69,82,48,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.25)] flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-[#455230] dark:text-[#D6DEC5]">
                                    Benar
                                </span>
                                <CheckCircle2 className="w-4 h-4 text-[#455230] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.correct}{' '}
                                    <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/80">
                                        /{statsSummary.total}
                                    </span>
                                </h4>
                                <p className="text-[11px] text-[#637545] dark:text-[#D6DEC5]/75 mt-1">
                                    Telah sesuai kunci
                                </p>
                            </div>
                        </div>

                        <div className="bg-rose-100/65 dark:bg-rose-950/40 p-5 rounded-[28px] shadow-[0_6px_24px_rgba(69,82,48,0.04)] flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                                    Salah
                                </span>
                                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-rose-700 dark:text-rose-300 tracking-tight tabular-nums">
                                    {statsSummary.incorrect}{' '}
                                    <span className="text-xs font-medium opacity-75">/{statsSummary.total}</span>
                                </h4>
                                <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80 mt-1">
                                    Perlu tinjauan ulang
                                </p>
                            </div>
                        </div>

                        <div className="bg-[#F4F4E6] dark:bg-[#252D1C] p-5 rounded-[28px] shadow-[0_6px_24px_rgba(69,82,48,0.05)] dark:shadow-[0_6px_24px_rgba(0,0,0,0.25)] flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-[#637545] dark:text-[#D6DEC5]/80">
                                    Dilewati
                                </span>
                                <HelpCircle className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C]" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-[#455230] dark:text-[#D6DEC5] tracking-tight tabular-nums">
                                    {statsSummary.unanswered}{' '}
                                    <span className="text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75">
                                        /{statsSummary.total}
                                    </span>
                                </h4>
                                <p className="text-[11px] text-[#637545] dark:text-[#D6DEC5]/70 mt-1">
                                    Soal tidak diisi
                                </p>
                            </div>
                        </div>
                    </section>
                </div>

                {/* 4. Category Performance Breakdown */}
                {categoryStats.length > 0 && (
                    <section className="bg-[#F4F4E6] dark:bg-[#252D1C] rounded-[28px] p-6 sm:p-7 mb-7 shadow-[0_6px_26px_rgba(69,82,48,0.05)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.28)]">
                        <div className="flex items-center gap-2.5 mb-5">
                            <BookOpen className="w-5 h-5 text-[#637545] dark:text-[#7B8E5C]" />
                            <h3 className="font-bold text-[#455230] dark:text-[#D6DEC5]">
                                Analisis Skor per Bidang Uji
                            </h3>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {categoryStats.map((cat, idx) => {
                                const percentage = cat.avgScore;
                                let barColor = 'bg-rose-500';
                                if (percentage >= 80) barColor = 'bg-[#637545] dark:bg-[#7B8E5C]';
                                else if (percentage >= 60) barColor = 'bg-amber-500';

                                return (
                                    <div key={idx} className="flex flex-col">
                                        <div className="flex justify-between items-center mb-2">
                                            <span className="text-xs font-extrabold text-[#455230] dark:text-[#D6DEC5] truncate max-w-[70%]">
                                                {cat.name}
                                            </span>
                                            <span className="text-xs font-bold text-[#637545] dark:text-[#D6DEC5]/80 tabular-nums">
                                                {cat.avgScore}/100 ({cat.correct}/{cat.total} Soal)
                                            </span>
                                        </div>
                                        <div className="w-full h-2.5 bg-[#E5E7D3] dark:bg-[#161A11]/70 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full ${barColor} rounded-full transition-all duration-700`}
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
                <div className="bg-[#F4F4E6] dark:bg-[#252D1C] rounded-[28px] p-5 mb-6 shadow-[0_6px_26px_rgba(69,82,48,0.05)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.28)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            onClick={() => setActiveFilter('all')}
                            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                                activeFilter === 'all'
                                    ? 'bg-[#455230] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                    : 'bg-[#E5E7D3]/80 text-[#455230] hover:bg-[#D8DEC2] dark:bg-[#161A11]/65 dark:text-[#D6DEC5]/85 dark:hover:bg-[#161A11]'
                            }`}
                        >
                            Semua Soal ({questions.length})
                        </button>
                        <button
                            onClick={() => setActiveFilter('correct')}
                            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                                activeFilter === 'correct'
                                    ? 'bg-[#637545] text-[#EBEBD8] dark:bg-[#D6DEC5] dark:text-[#161A11]'
                                    : 'bg-[#E5E7D3]/80 text-[#455230] hover:bg-[#D8DEC2] dark:bg-[#161A11]/65 dark:text-[#D6DEC5]/85 dark:hover:bg-[#161A11]'
                            }`}
                        >
                            Benar ({statsSummary.correct})
                        </button>
                        <button
                            onClick={() => setActiveFilter('incorrect')}
                            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                                activeFilter === 'incorrect'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-rose-100/70 text-rose-800 hover:bg-rose-200/70 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/55'
                            }`}
                        >
                            Salah / Tinjau ({statsSummary.incorrect + statsSummary.unanswered})
                        </button>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-3 w-full lg:w-auto">
                        <div className="relative w-full sm:w-64">
                            <Search className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                placeholder="Cari soal & indikator..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full text-xs pl-9 pr-4 py-2.5 rounded-full bg-[#EBEBD8]/85 dark:bg-[#161A11]/75 text-[#455230] dark:text-[#D6DEC5] placeholder-[#637545]/60 dark:placeholder-[#D6DEC5]/45 border-0 focus:outline-none focus:ring-2 focus:ring-[#637545]/45 dark:focus:ring-[#7B8E5C]/60"
                            />
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
                            <button
                                onClick={() => toggleAllExplanations(true)}
                                title="Buka semua pembahasan soal"
                                className="px-4 py-2 bg-[#E5E7D3]/80 dark:bg-[#161A11]/65 text-[#455230] dark:text-[#D6DEC5]/85 rounded-full text-xs font-bold hover:bg-[#D8DEC2] dark:hover:bg-[#7B8E5C]/30 flex items-center gap-1.5 w-1/2 sm:w-auto justify-center transition-colors cursor-pointer"
                            >
                                <Eye className="w-3.5 h-3.5" /> Buka Semua
                            </button>
                            <button
                                onClick={() => toggleAllExplanations(false)}
                                title="Sembunyikan semua pembahasan"
                                className="px-4 py-2 bg-[#E5E7D3]/80 dark:bg-[#161A11]/65 text-[#455230] dark:text-[#D6DEC5]/85 rounded-full text-xs font-bold hover:bg-[#D8DEC2] dark:hover:bg-[#7B8E5C]/30 flex items-center gap-1.5 w-1/2 sm:w-auto justify-center transition-colors cursor-pointer"
                            >
                                <EyeOff className="w-3.5 h-3.5" /> Tutup Semua
                            </button>
                        </div>
                    </div>
                </div>

                {/* 6. Question Breakdown Cards List */}
                <div className="space-y-5">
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
                                    className="bg-[#F4F4E6] dark:bg-[#252D1C] rounded-[28px] shadow-[0_6px_26px_rgba(69,82,48,0.05)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.28)] overflow-hidden transition-transform duration-200"
                                >
                                    <div className="p-6 pb-3 flex flex-wrap items-center justify-between gap-4">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span className="flex items-center justify-center w-8 h-8 rounded-full bg-[#E5E7D3] dark:bg-[#161A11]/70 text-[#455230] dark:text-[#D6DEC5] font-extrabold text-xs tabular-nums">
                                                {originalIndex + 1}
                                            </span>

                                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#637545] dark:text-[#D6DEC5]/80">
                                                {q.category && <span>{q.category}</span>}
                                                {q.category && q.cognitiveLevel && <span aria-hidden="true">·</span>}
                                                {q.cognitiveLevel && <span>{q.cognitiveLevel}</span>}
                                                {(q.category || q.cognitiveLevel) && <span aria-hidden="true">·</span>}
                                                <span>{isMcq ? 'Pilihan Ganda' : 'Esai'}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-3">
                                            {result?.status === 'loading' ? (
                                                <span className="px-3.5 py-1.5 font-bold text-xs bg-[#E5E7D3] dark:bg-[#161A11]/65 text-[#637545] dark:text-[#D6DEC5]/85 rounded-full animate-pulse flex items-center gap-1.5">
                                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Penilaian Gemini ...
                                                </span>
                                            ) : (
                                                <>
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold ${
                                                            isCorrect
                                                                ? 'bg-[#E1E3CB] text-[#455230] dark:bg-[#7B8E5C] dark:text-[#161A11]'
                                                                : 'bg-rose-100/85 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                                                        }`}
                                                    >
                                                        {isCorrect ? (
                                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                                        ) : (
                                                            <XCircle className="w-3.5 h-3.5" />
                                                        )}
                                                        {isCorrect ? 'Benar' : 'Perlu Revisi'}
                                                    </span>
                                                    <span
                                                        className={`text-sm font-black tabular-nums ${
                                                            score >= 70
                                                                ? 'text-[#455230] dark:text-[#7B8E5C]'
                                                                : 'text-rose-700 dark:text-rose-300'
                                                        }`}
                                                    >
                                                        {score}/100
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="px-6 pb-2">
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
                                                <div className="mb-4 bg-[#EBEBD8]/75 dark:bg-[#161A11]/55 rounded-[22px] p-4 sm:p-5">
                                                    <div className="flex items-center justify-between mb-2.5 text-xs font-bold text-[#637545] dark:text-[#D6DEC5]/80">
                                                        <span>{refTitle}</span>
                                                        <span>
                                                            No. {qActiveRef.referenceIdFrom}-{qActiveRef.referenceIdTo}
                                                        </span>
                                                    </div>

                                                    {refType === 'text' && (
                                                        <div className="prose dark:prose-invert max-w-none text-[#455230] dark:text-[#D6DEC5] font-serif leading-relaxed text-sm italic">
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
                                                                <div className="flex justify-center bg-white/95 p-3 rounded-2xl">
                                                                    {resolvedRef.startsWith('data:image') ||
                                                                    resolvedRef.startsWith('http') ? (
                                                                        <img
                                                                            src={resolvedRef}
                                                                            alt={refTitle}
                                                                            className="max-h-64 w-auto object-contain rounded-xl"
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
                                            <div className="text-xs font-semibold text-[#637545] dark:text-[#7B8E5C] mb-1.5">
                                                Indikator: {q.indicator}
                                            </div>
                                        )}

                                        <div className="text-[#455230] dark:text-[#D6DEC5] text-[15px] leading-relaxed font-semibold font-serif">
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
                                                <div className="mt-4 p-3 bg-white/95 rounded-2xl">
                                                    <img
                                                        src={resolvedDiagram}
                                                        alt={`Diagram untuk Soal ${originalIndex + 1}`}
                                                        className="max-h-80 w-auto object-contain mx-auto rounded-xl"
                                                        referrerPolicy="no-referrer"
                                                    />
                                                </div>
                                            );
                                        })()}

                                        {q.latexTable && q.latexTable !== 'null' && (
                                            <div className="mt-4 p-3 bg-[#EBEBD8]/65 dark:bg-[#161A11]/55 rounded-2xl">
                                                <LatexTableRenderer latexCode={q.latexTable} />
                                            </div>
                                        )}
                                    </div>

                                    <div className="px-6 pb-5">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                            <div className="bg-[#EBEBD8]/75 dark:bg-[#161A11]/55 p-4 rounded-[20px] flex flex-col justify-between">
                                                <div>
                                                    <span className="text-[11px] font-bold text-[#637545] dark:text-[#D6DEC5]/75 block mb-2">
                                                        Jawaban Anda
                                                    </span>
                                                    {isImage ? (
                                                        <div className="p-2 bg-white rounded-xl max-w-full overflow-hidden flex items-center justify-center">
                                                            <img
                                                                src={ans || ''}
                                                                alt="Jawaban Tulis Tangan"
                                                                className="max-w-full max-h-56 object-contain rounded"
                                                            />
                                                        </div>
                                                    ) : (
                                                        <div
                                                            className={`font-semibold text-sm ${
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
                                                <div className="bg-[#E5E7D3]/80 dark:bg-[#161A11]/70 p-4 rounded-[20px] flex flex-col justify-between">
                                                    <div>
                                                        <span className="text-[11px] font-bold text-[#455230] dark:text-[#7B8E5C] block mb-2">
                                                            {isMcq ? 'Kunci Jawaban Tepat' : 'Poin Utama Penilaian'}
                                                        </span>
                                                        <div className="font-semibold text-sm text-[#455230] dark:text-[#D6DEC5]">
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
                                        <div className="px-6 pb-5">
                                            {!isCorrect ? (
                                                <div className="p-4 rounded-[20px] bg-rose-100/65 dark:bg-rose-950/35">
                                                    <div className="flex items-center gap-2 mb-1.5">
                                                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                                                        <h4 className="font-bold text-xs text-rose-800 dark:text-rose-300">
                                                            Analisis Koreksi
                                                        </h4>
                                                    </div>
                                                    <div className="text-xs text-[#455230] dark:text-[#D6DEC5] leading-relaxed font-medium min-w-0">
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
                                                    <div className="p-4 rounded-[20px] bg-[#E5E7D3]/75 dark:bg-[#161A11]/60">
                                                        <div className="flex items-center gap-2 mb-1.5">
                                                            <CheckCircle2 className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C]" />
                                                            <h4 className="font-bold text-xs text-[#455230] dark:text-[#D6DEC5]">
                                                                Catatan Penilaian
                                                            </h4>
                                                        </div>
                                                        <div className="text-xs text-[#455230] dark:text-[#D6DEC5] leading-relaxed font-medium min-w-0">
                                                            <MathJaxComponent content={result.feedback} />
                                                        </div>
                                                    </div>
                                                )
                                            )}
                                        </div>
                                    )}

                                    <div className="bg-[#E5E7D3]/50 dark:bg-[#161A11]/40">
                                        <button
                                            onClick={() => toggleExplanation(originalIndex)}
                                            className="w-full px-6 py-4 flex items-center justify-between text-[#455230] hover:bg-[#E5E7D3]/85 dark:text-[#D6DEC5] dark:hover:bg-[#161A11]/65 transition-colors focus:outline-none cursor-pointer"
                                        >
                                            <span className="text-xs font-bold flex items-center gap-2">
                                                <BookOpen className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C] shrink-0" />
                                                Pembahasan Terperinci
                                            </span>
                                            {isExpanded ? (
                                                <ChevronUp className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C] shrink-0" />
                                            ) : (
                                                <ChevronDown className="w-4 h-4 text-[#637545] dark:text-[#7B8E5C] shrink-0" />
                                            )}
                                        </button>

                                        {isExpanded && (
                                            <div className="px-6 pb-6 pt-2 animate-fade-in">
                                                <div className="text-sm text-[#455230] dark:text-[#D6DEC5] leading-relaxed font-medium prose dark:prose-invert max-w-none break-words min-w-0 font-serif">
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
                        <div className="bg-[#F4F4E6] dark:bg-[#252D1C] py-16 px-4 rounded-[28px] text-center shadow-[0_6px_26px_rgba(69,82,48,0.05)]">
                            <HelpCircle className="w-12 h-12 text-[#9BA685] dark:text-[#7B8E5C] mx-auto mb-4" />
                            <h4 className="font-bold text-[#455230] dark:text-[#D6DEC5] text-lg mb-1">
                                Soal tidak ditemukan
                            </h4>
                            <p className="text-sm text-[#637545] dark:text-[#D6DEC5]/80 max-w-sm mx-auto">
                                Tidak ada butir soal yang sesuai dengan kata kunci pencarian atau filter Anda.
                            </p>
                            <button
                                onClick={() => {
                                    setSearchQuery('');
                                    setActiveFilter('all');
                                }}
                                className="mt-4 px-5 py-2.5 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] dark:hover:text-[#161A11] rounded-full text-xs font-bold text-[#EBEBD8] dark:text-[#161A11] transition-colors cursor-pointer"
                            >
                                Atur Ulang Filter
                            </button>
                        </div>
                    )}
                </div>

                {/* 7. Footer controls */}
                <footer className="mt-12 text-center pb-20">
                    <button
                        onClick={onRetake}
                        className="inline-flex items-center gap-2.5 px-10 py-4 bg-[#455230] hover:bg-[#637545] dark:bg-[#7B8E5C] dark:hover:bg-[#D6DEC5] dark:hover:text-[#161A11] text-[#EBEBD8] dark:text-[#161A11] rounded-full font-bold text-base transition-all shadow-md hover:-translate-y-0.5 cursor-pointer"
                    >
                        Kembali ke Beranda <ArrowRight className="w-5 h-5" />
                    </button>
                </footer>
            </div>
        </div>
    );
};

export default ResultScreen;
