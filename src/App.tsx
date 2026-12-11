import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Question, UserData, View, StartData, ExamArchiveItem } from './types';
import {
    createArchiveId,
    generateExamMemoryCode,
    buildDashboardPath,
    buildExamSubwebUrl,
    parseSubwebRoute,
    findArchiveByMemCode,
    saveActiveCbtSession,
    getActiveCbtSession,
    clearActiveCbtSession,
    DashboardTab,
} from './services/archiveService';
import StartScreen from './components/StartScreen';
import CbtScreen from './components/CbtScreen';
import ResultScreen from './components/ResultScreen';

interface ResolvedRouteState {
    view: View;
    dashboardTab: DashboardTab;
    userData: UserData | null;
    questions: Question[];
    finalAnswers: (string | null)[];
    finalTimers: number[];
    lastStartData: StartData | null;
    activeArchive: ExamArchiveItem | null;
    testSettings: { mode: 'freestyle'; time: number };
    normalizedUrl?: string;
}

const resolveRouteFromWindow = (): ResolvedRouteState => {
    const defaultState: ResolvedRouteState = {
        view: 'start',
        dashboardTab: 'arsip',
        userData: null,
        questions: [],
        finalAnswers: [],
        finalTimers: [],
        lastStartData: null,
        activeArchive: null,
        testSettings: { mode: 'freestyle', time: 60 * 60 },
    };

    if (typeof window === 'undefined') return defaultState;

    const parsed = parseSubwebRoute(window.location.pathname, window.location.search);

    if (parsed.kind === 'dashboard') {
        const expectedPath = buildDashboardPath(parsed.tab);
        return {
            ...defaultState,
            dashboardTab: parsed.tab,
            normalizedUrl:
                window.location.pathname === '/' || window.location.pathname !== expectedPath
                    ? expectedPath
                    : undefined,
        };
    }

    if (parsed.kind === 'results') {
        const archive = findArchiveByMemCode(parsed.memCode);
        if (archive && archive.finalScore !== null && archive.finalScore !== undefined) {
            const memCode =
                archive.memCode ||
                generateExamMemoryCode(
                    archive.questions,
                    archive.subject,
                    archive.durationMinutes || 60,
                    archive.id
                );
            return {
                view: 'results',
                dashboardTab: 'arsip',
                userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
                questions: archive.questions,
                finalAnswers: archive.answers,
                finalTimers: archive.timers || [],
                activeArchive: archive,
                lastStartData: {
                    userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
                    mode: 'freestyle',
                    customTime: archive.durationMinutes || 60,
                    useDesmos: archive.useDesmos || false,
                    language: 'id',
                    detectedSubjectName: archive.subject,
                    importedQuestions: archive.questions,
                    archiveId: archive.id,
                    memCode,
                },
                testSettings: {
                    mode: 'freestyle',
                    time: (archive.durationMinutes || 60) * 60,
                },
            };
        }

        if (archive) {
            const memCode =
                archive.memCode ||
                generateExamMemoryCode(
                    archive.questions,
                    archive.subject,
                    archive.durationMinutes || 60,
                    archive.id
                );
            const fallbackDraft = {
                answers: [...(archive.answers || [])],
                timers: [...(archive.timers || [])],
                updatedAt: archive.completedAt || Date.now(),
            };
            const startData: StartData = {
                userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
                mode: 'freestyle',
                customTime: archive.durationMinutes || 60,
                useDesmos: archive.useDesmos || false,
                initialShowDesmos: Boolean(archive.useDesmos && parsed.showDesmos),
                language: 'id',
                detectedSubjectName: archive.subject,
                importedQuestions: archive.questions,
                archiveId: archive.id,
                memCode,
                initialDraft: archive.draftState || fallbackDraft,
            };
            return {
                view: 'cbt',
                dashboardTab: 'arsip',
                userData: startData.userData,
                questions: archive.questions,
                finalAnswers: [],
                finalTimers: [],
                lastStartData: startData,
                activeArchive: null,
                testSettings: {
                    mode: 'freestyle',
                    time: (archive.durationMinutes || 60) * 60,
                },
                normalizedUrl: buildExamSubwebUrl({
                    subject: archive.subject,
                    durationMinutes: archive.durationMinutes || 60,
                    memCode,
                    showDesmos: Boolean(archive.useDesmos && parsed.showDesmos),
                }),
            };
        }

        return { ...defaultState, normalizedUrl: '/arsip' };
    }

    // parsed.kind === 'cbt'
    const activeSession = getActiveCbtSession();
    if (
        activeSession &&
        activeSession.memCode.toLowerCase() === parsed.memCode &&
        activeSession.importedQuestions &&
        activeSession.importedQuestions.length > 0
    ) {
        const showDesmos = Boolean(activeSession.useDesmos && parsed.showDesmos);
        const hydratedStart: StartData = {
            ...activeSession,
            initialShowDesmos: showDesmos,
        };
        return {
            view: 'cbt',
            dashboardTab: 'arsip',
            userData: hydratedStart.userData,
            questions: hydratedStart.importedQuestions || [],
            finalAnswers: [],
            finalTimers: [],
            lastStartData: hydratedStart,
            activeArchive: null,
            testSettings: {
                mode: 'freestyle',
                time: (hydratedStart.customTime || 60) * 60,
            },
        };
    }

    const archive = findArchiveByMemCode(parsed.memCode);
    if (archive && archive.questions.length > 0) {
        const memCode =
            archive.memCode ||
            generateExamMemoryCode(
                archive.questions,
                archive.subject,
                archive.durationMinutes || 60,
                archive.id
            );
        const isUngraded = archive.finalScore === null || archive.finalScore === undefined;
        const fallbackDraft = isUngraded
            ? {
                  answers: [...(archive.answers || [])],
                  timers: [...(archive.timers || [])],
                  updatedAt: archive.completedAt || Date.now(),
              }
            : null;
        const hydratedStart: StartData = {
            userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
            mode: 'freestyle',
            customTime: archive.durationMinutes || 60,
            useDesmos: archive.useDesmos || false,
            initialShowDesmos: Boolean(archive.useDesmos && parsed.showDesmos),
            language: 'id',
            detectedSubjectName: archive.subject,
            importedQuestions: archive.questions,
            archiveId: archive.id,
            memCode,
            initialDraft: archive.draftState || fallbackDraft,
        };
        return {
            view: 'cbt',
            dashboardTab: 'arsip',
            userData: hydratedStart.userData,
            questions: archive.questions,
            finalAnswers: [],
            finalTimers: [],
            lastStartData: hydratedStart,
            activeArchive: null,
            testSettings: {
                mode: 'freestyle',
                time: (archive.durationMinutes || 60) * 60,
            },
        };
    }

    return { ...defaultState, normalizedUrl: '/arsip' };
};

const App: React.FC = () => {
    const initialRouteRef = useRef<ResolvedRouteState | null>(null);
    if (initialRouteRef.current === null) {
        initialRouteRef.current = resolveRouteFromWindow();
    }
    const init = initialRouteRef.current;

    const [view, setView] = useState<View>(init.view);
    const [dashboardTab, setDashboardTab] = useState<DashboardTab>(init.dashboardTab);
    const [transitionStage, setTransitionStage] = useState<'enter' | 'exit'>('enter');
    const [transitionKey, setTransitionKey] = useState<number>(0);
    const transitionTimerRef = useRef<number | null>(null);

    const [userData, setUserData] = useState<UserData | null>(init.userData);
    const [questions, setQuestions] = useState<Question[]>(init.questions);
    const [finalAnswers, setFinalAnswers] = useState<(string | null)[]>(init.finalAnswers);
    const [finalTimers, setFinalTimers] = useState<number[]>(init.finalTimers);
    const [lastStartData, setLastStartData] = useState<StartData | null>(init.lastStartData);
    const [activeArchive, setActiveArchive] = useState<ExamArchiveItem | null>(init.activeArchive);
    const [testSettings, setTestSettings] = useState<{ mode: 'freestyle'; time: number }>(
        init.testSettings
    );

    const pushBrowserUrl = useCallback((targetUrl: string, replace = false) => {
        if (typeof window === 'undefined') return;
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (currentUrl === targetUrl) return;
        if (replace) {
            window.history.replaceState(null, '', targetUrl);
        } else {
            window.history.pushState(null, '', targetUrl);
        }
    }, []);

    useEffect(() => {
        if (init.normalizedUrl) {
            pushBrowserUrl(init.normalizedUrl, true);
        }
    }, [init.normalizedUrl, pushBrowserUrl]);

    useEffect(() => {
        return () => {
            if (transitionTimerRef.current !== null) {
                window.clearTimeout(transitionTimerRef.current);
            }
        };
    }, []);

    const transitionToView = useCallback((nextView: View, beforeEnter?: () => void) => {
        if (transitionTimerRef.current !== null) {
            window.clearTimeout(transitionTimerRef.current);
        }

        const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        if (prefersReduced) {
            beforeEnter?.();
            setView(nextView);
            setTransitionStage('enter');
            setTransitionKey((k) => k + 1);
            window.scrollTo({ top: 0 });
            return;
        }

        setTransitionStage('exit');
        transitionTimerRef.current = window.setTimeout(() => {
            transitionTimerRef.current = null;
            beforeEnter?.();
            setView(nextView);
            setTransitionStage('enter');
            setTransitionKey((k) => k + 1);
            window.scrollTo({ top: 0 });
        }, 170);
    }, []);

    // Handle browser Back / Forward buttons
    useEffect(() => {
        const handlePopState = () => {
            const resolved = resolveRouteFromWindow();
            if (resolved.normalizedUrl) {
                pushBrowserUrl(resolved.normalizedUrl, true);
            }
            transitionToView(resolved.view, () => {
                setDashboardTab(resolved.dashboardTab);
                setUserData(resolved.userData);
                setQuestions(resolved.questions);
                setFinalAnswers(resolved.finalAnswers);
                setFinalTimers(resolved.finalTimers);
                setLastStartData(resolved.lastStartData);
                setActiveArchive(resolved.activeArchive);
                setTestSettings(resolved.testSettings);
            });
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [transitionToView, pushBrowserUrl]);

    const handleDashboardTabChange = useCallback(
        (nextTab: DashboardTab) => {
            setDashboardTab(nextTab);
            pushBrowserUrl(buildDashboardPath(nextTab));
        },
        [pushBrowserUrl]
    );

    const handleStartTest = useCallback(
        (data: StartData) => {
            if (!data.importedQuestions || data.importedQuestions.length === 0) {
                return;
            }

            const archiveId = data.archiveId || createArchiveId();
            const subject = (data.detectedSubjectName || '').trim() || 'Soal Latihan';
            const durationMinutes = data.customTime || 60;
            const memCode =
                data.memCode ||
                generateExamMemoryCode(data.importedQuestions, subject, durationMinutes, archiveId);

            const resolvedStartData: StartData = {
                ...data,
                detectedSubjectName: subject,
                customTime: durationMinutes,
                archiveId,
                memCode,
                initialShowDesmos: Boolean(data.useDesmos && data.initialShowDesmos),
            };

            saveActiveCbtSession({
                ...resolvedStartData,
                memCode,
            });

            pushBrowserUrl(
                buildExamSubwebUrl({
                    subject,
                    durationMinutes,
                    memCode,
                    showDesmos: Boolean(resolvedStartData.useDesmos && resolvedStartData.initialShowDesmos),
                })
            );

            transitionToView('cbt', () => {
                setUserData(resolvedStartData.userData);
                setLastStartData(resolvedStartData);
                setActiveArchive(null);
                setTestSettings({
                    mode: 'freestyle',
                    time: durationMinutes * 60,
                });

                if (subject) {
                    localStorage.setItem('detectedSubjectName', subject);
                } else {
                    localStorage.removeItem('detectedSubjectName');
                }

                setQuestions(resolvedStartData.importedQuestions || []);
            });
        },
        [transitionToView, pushBrowserUrl]
    );

    const handleDesmosOpenChange = useCallback(
        (isOpen: boolean) => {
            if (view !== 'cbt' || !lastStartData) return;
            const subject = (lastStartData.detectedSubjectName || '').trim() || 'Soal Latihan';
            const durationMinutes = lastStartData.customTime || 60;
            const memCode =
                lastStartData.memCode ||
                generateExamMemoryCode(
                    questions,
                    subject,
                    durationMinutes,
                    lastStartData.archiveId
                );

            const targetUrl = buildExamSubwebUrl({
                subject,
                durationMinutes,
                memCode,
                showDesmos: Boolean(lastStartData.useDesmos && isOpen),
            });
            pushBrowserUrl(targetUrl, true);
        },
        [view, lastStartData, questions, pushBrowserUrl]
    );

    const handleFinishTest = useCallback(
        (answers: (string | null)[], timers: number[]) => {
            clearActiveCbtSession();

            const subject = (lastStartData?.detectedSubjectName || '').trim() || 'Soal Latihan';
            const durationMinutes = lastStartData?.customTime || 60;
            const memCode =
                lastStartData?.memCode ||
                generateExamMemoryCode(
                    questions,
                    subject,
                    durationMinutes,
                    lastStartData?.archiveId
                );

            pushBrowserUrl(
                buildExamSubwebUrl({
                    subject,
                    durationMinutes,
                    memCode,
                    isResult: true,
                })
            );

            transitionToView('results', () => {
                setFinalAnswers(answers);
                setFinalTimers(timers);
                setActiveArchive(null);
            });
        },
        [transitionToView, lastStartData, questions, pushBrowserUrl]
    );

    const handleViewArchiveResult = useCallback(
        (archive: ExamArchiveItem) => {
            const memCode =
                archive.memCode ||
                generateExamMemoryCode(
                    archive.questions,
                    archive.subject,
                    archive.durationMinutes || 60,
                    archive.id
                );

            pushBrowserUrl(
                buildExamSubwebUrl({
                    subject: archive.subject,
                    durationMinutes: archive.durationMinutes || 60,
                    memCode,
                    isResult: true,
                })
            );

            transitionToView('results', () => {
                setUserData(archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' });
                setQuestions(archive.questions);
                setFinalAnswers(archive.answers);
                setFinalTimers(archive.timers || []);
                setActiveArchive({ ...archive, memCode });
                setLastStartData({
                    userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
                    mode: 'freestyle',
                    customTime: archive.durationMinutes || 60,
                    useDesmos: archive.useDesmos || false,
                    language: 'id',
                    detectedSubjectName: archive.subject,
                    importedQuestions: archive.questions,
                    archiveId: archive.id,
                    memCode,
                });
            });
        },
        [transitionToView, pushBrowserUrl]
    );

    const handleRetake = useCallback(() => {
        clearActiveCbtSession();
        pushBrowserUrl(buildDashboardPath('arsip'));

        transitionToView('start', () => {
            setDashboardTab('arsip');
            setUserData(null);
            setQuestions([]);
            setFinalAnswers([]);
            setFinalTimers([]);
            setLastStartData(null);
            setActiveArchive(null);
        });
    }, [transitionToView, pushBrowserUrl]);

    const renderView = () => {
        switch (view) {
            case 'start':
                return (
                    <StartScreen
                        onStart={handleStartTest}
                        onViewArchiveResult={handleViewArchiveResult}
                        activeView={dashboardTab}
                        onViewChange={handleDashboardTabChange}
                    />
                );
            case 'cbt':
                return (
                    <CbtScreen
                        questions={questions}
                        onFinish={handleFinishTest}
                        onExit={handleRetake}
                        onDesmosOpenChange={handleDesmosOpenChange}
                        mode={testSettings.mode}
                        time={testSettings.time}
                        userData={userData}
                        startData={lastStartData}
                    />
                );
            case 'results':
                return userData ? (
                    <ResultScreen
                        userData={userData}
                        questions={questions}
                        answers={finalAnswers}
                        timers={finalTimers}
                        error={null}
                        onRetake={handleRetake}
                        mode={testSettings.mode}
                        subjectName={lastStartData?.detectedSubjectName}
                        durationMinutes={lastStartData?.customTime}
                        useDesmos={lastStartData?.useDesmos}
                        archiveId={lastStartData?.archiveId}
                        memCode={lastStartData?.memCode}
                        savedArchive={activeArchive}
                    />
                ) : (
                    <StartScreen
                        onStart={handleStartTest}
                        onViewArchiveResult={handleViewArchiveResult}
                        activeView={dashboardTab}
                        onViewChange={handleDashboardTabChange}
                    />
                );
            default:
                return (
                    <StartScreen
                        onStart={handleStartTest}
                        onViewArchiveResult={handleViewArchiveResult}
                        activeView={dashboardTab}
                        onViewChange={handleDashboardTabChange}
                    />
                );
        }
    };

    return (
        <div className="min-h-screen overflow-x-hidden bg-[#EBEBD8] text-[#455230] dark:bg-[#161A11] dark:text-[#D6DEC5]">
            <div
                key={`${view}-${transitionKey}`}
                className={transitionStage === 'exit' ? 'view-stage-exit' : 'view-stage-enter'}
            >
                {renderView()}
            </div>
        </div>
    );
};

export default App;