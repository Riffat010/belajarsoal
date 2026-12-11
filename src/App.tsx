import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Question, UserData, View, StartData, ExamArchiveItem } from './types';
import { createArchiveId } from './services/archiveService';
import StartScreen from './components/StartScreen';
import CbtScreen from './components/CbtScreen';
import ResultScreen from './components/ResultScreen';

const App: React.FC = () => {
    const [view, setView] = useState<View>('start');
    const [transitionStage, setTransitionStage] = useState<'enter' | 'exit'>('enter');
    const [transitionKey, setTransitionKey] = useState<number>(0);
    const transitionTimerRef = useRef<number | null>(null);

    const [userData, setUserData] = useState<UserData | null>(null);
    const [questions, setQuestions] = useState<Question[]>([]);
    const [finalAnswers, setFinalAnswers] = useState<(string | null)[]>([]);
    const [finalTimers, setFinalTimers] = useState<number[]>([]);
    const [lastStartData, setLastStartData] = useState<StartData | null>(null);
    const [activeArchive, setActiveArchive] = useState<ExamArchiveItem | null>(null);
    const [testSettings, setTestSettings] = useState<{ mode: 'freestyle'; time: number }>({
        mode: 'freestyle',
        time: 60 * 60,
    });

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

    const handleStartTest = useCallback(
        (data: StartData) => {
            if (!data.importedQuestions || data.importedQuestions.length === 0) {
                return;
            }

            const resolvedStartData: StartData = {
                ...data,
                archiveId: data.archiveId || createArchiveId(),
            };

            transitionToView('cbt', () => {
                setUserData(resolvedStartData.userData);
                setLastStartData(resolvedStartData);
                setActiveArchive(null);
                setTestSettings({
                    mode: 'freestyle',
                    time: (resolvedStartData.customTime || 60) * 60,
                });

                if (resolvedStartData.detectedSubjectName && resolvedStartData.detectedSubjectName.trim()) {
                    localStorage.setItem('detectedSubjectName', resolvedStartData.detectedSubjectName.trim());
                } else {
                    localStorage.removeItem('detectedSubjectName');
                }

                setQuestions(resolvedStartData.importedQuestions || []);
            });
        },
        [transitionToView]
    );

    const handleFinishTest = useCallback(
        (answers: (string | null)[], timers: number[]) => {
            transitionToView('results', () => {
                setFinalAnswers(answers);
                setFinalTimers(timers);
                setActiveArchive(null);
            });
        },
        [transitionToView]
    );

    const handleViewArchiveResult = useCallback(
        (archive: ExamArchiveItem) => {
            transitionToView('results', () => {
                setUserData(archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' });
                setQuestions(archive.questions);
                setFinalAnswers(archive.answers);
                setFinalTimers(archive.timers || []);
                setActiveArchive(archive);
                setLastStartData({
                    userData: archive.userData || { name: 'Siswa', level: 'SMA / SMK / MA' },
                    mode: 'freestyle',
                    customTime: archive.durationMinutes || 60,
                    useDesmos: archive.useDesmos || false,
                    language: 'id',
                    detectedSubjectName: archive.subject,
                    importedQuestions: archive.questions,
                    archiveId: archive.id,
                });
            });
        },
        [transitionToView]
    );

    const handleRetake = useCallback(() => {
        transitionToView('start', () => {
            setUserData(null);
            setQuestions([]);
            setFinalAnswers([]);
            setFinalTimers([]);
            setLastStartData(null);
            setActiveArchive(null);
        });
    }, [transitionToView]);

    const renderView = () => {
        switch (view) {
            case 'start':
                return (
                    <StartScreen
                        onStart={handleStartTest}
                        onViewArchiveResult={handleViewArchiveResult}
                    />
                );
            case 'cbt':
                return (
                    <CbtScreen
                        questions={questions}
                        onFinish={handleFinishTest}
                        onExit={handleRetake}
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
                        savedArchive={activeArchive}
                    />
                ) : (
                    <StartScreen
                        onStart={handleStartTest}
                        onViewArchiveResult={handleViewArchiveResult}
                    />
                );
            default:
                return (
                    <StartScreen
                        onStart={handleStartTest}
                        onViewArchiveResult={handleViewArchiveResult}
                    />
                );
        }
    };

    return (
        <div className="min-h-screen overflow-x-hidden bg-[#EBEBD8] text-[#455230] dark:bg-[#092328] dark:text-[#EAF5EC]">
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