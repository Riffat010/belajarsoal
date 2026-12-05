import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Question, UserData, View, StartData } from './types';
import { generateIeltsQuestions, generateFreestyleQuestions } from './services/geminiService';
import { exportQuestionsToLatexZip } from './services/latexExportService';
import { createAutoSaveId, deleteAutoSaveDraft, getAutoSaveDraftById, buildExamJsonString, copyTextToClipboard } from './services/autoSaveService';
import StartScreen from './components/StartScreen';
import CbtScreen from './components/CbtScreen';
import ResultScreen from './components/ResultScreen';
import Loader from './components/Loader';
import { useLanguage } from './contexts/LanguageContext';
import { Copy, Check } from 'lucide-react';

const App: React.FC = () => {
    const { language, t } = useLanguage();
    const [view, setView] = useState<View>('start');
    const [userData, setUserData] = useState<UserData | null>(null);
    const [questions, setQuestions] = useState<Question[]>([]);
    const [finalAnswers, setFinalAnswers] = useState<(string | null)[]>([]);
    const [finalTimers, setFinalTimers] = useState<number[]>([]);
    
    // Error state lebih kompleks untuk menangani "Partial Success"
    const [errorData, setErrorData] = useState<{ message: string, canResume: boolean } | null>(null);
    
    // Menyimpan StartData agar bisa di-resume tanpa input ulang user
    const [lastStartData, setLastStartData] = useState<StartData | null>(null);
    const activeDraftIdRef = useRef<string | null>(null);

    const [testSettings, setTestSettings] = useState<{ mode: 'ielts' | 'freestyle'; time: number }>({ mode: 'ielts', time: 60 * 60 });
    const [loadingProgress, setLoadingProgress] = useState<number | null>(null);
    const [loadingStage, setLoadingStage] = useState<string | null>(null);
    const [isPartialJsonCopied, setIsPartialJsonCopied] = useState(false);
    
    const isMountedRef = useRef(true);
    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    const handleStartTest = useCallback(async (data: StartData) => {
        setUserData(data.userData);
        setLastStartData(data); // Simpan data start untuk fitur resume
        setErrorData(null);
        setTestSettings({
            mode: data.mode,
            time: data.mode === 'ielts' ? 40 * 60 : (data.customTime || 60) * 60,
        });

        if (data.importedQuestions && data.importedQuestions.length > 0) {
            if (data.detectedSubjectName && data.detectedSubjectName.trim()) {
                localStorage.setItem('detectedSubjectName', data.detectedSubjectName.trim());
            } else {
                localStorage.removeItem('detectedSubjectName');
            }
            activeDraftIdRef.current = null;
            setQuestions(data.importedQuestions);
            setView('cbt');
            return;
        }

        setView('loadingQuestions');
        setLoadingProgress(0);

        // Tentukan pertanyaan awal (kosong atau resume dari sebelumnya)
        let currentQuestions: Question[] = data.existingQuestions || [];
        // Jika ini resume, kita pakai state questions yang sudah ada di memori App jika data.existingQuestions kosong
        if (data.existingQuestions && data.existingQuestions.length > 0) {
            currentQuestions = data.existingQuestions;
        }

        let draftId: string | null = null;
        try {
            let newQuestions: Question[];
            const examLanguage = data.language || language;
            if (data.mode === 'freestyle') {
                draftId = data.resumeDraft?.id || createAutoSaveId();
                activeDraftIdRef.current = draftId;
                const source = { file: data.syllabusFile, prompt: data.prompt, materialFile: data.materialFile, materialFiles: data.materialFiles };
                
                // Panggil service dengan currentQuestions, engine, language, dan autoSaveConfig
                newQuestions = await generateFreestyleQuestions(
                    source, 
                    data.keterangan, 
                    currentQuestions, // Kirim soal yang sudah ada untuk dilanjutkan
                    (p, stage) => { 
                        if (isMountedRef.current) {
                            setLoadingProgress(p);
                            if (stage) {
                                setLoadingStage(stage);
                            }
                        }
                    },
                    data.engine,
                    examLanguage,
                    {
                        draftId,
                        resumeDraft: data.resumeDraft,
                        userData: data.userData,
                        exportFormat: data.exportFormat,
                        useDesmos: data.useDesmos,
                        customTime: data.customTime,
                    }
                );
            } else {
                activeDraftIdRef.current = null;
                newQuestions = await generateIeltsQuestions(data.engine);
            }

            if (isMountedRef.current) {
                if (!newQuestions || newQuestions.length === 0) throw new Error(language === 'en' ? "Failed to generate questions. Please try again." : "Cape woyy, bikinnya nanti aja");
                
                // Karena logic di service sudah menggabungkan (concat), kita langsung set
                if (data.exportFormat === 'pdf') {
                    await exportQuestionsToLatexZip(newQuestions, data.userData, data, `Soal_Ujian.pdf`);
                    if (draftId) {
                        deleteAutoSaveDraft(draftId);
                    }
                    activeDraftIdRef.current = null;
                    setView('start');
                } else {
                    if (draftId) {
                        deleteAutoSaveDraft(draftId);
                    }
                    activeDraftIdRef.current = null;
                    setQuestions(newQuestions);
                    setView('cbt');
                }
            }
        } catch (e: any) {
            if (isMountedRef.current) {
                console.error(e);
                
                // Cek apakah kita punya progress sebagian (misal error di batch kedua, tapi batch pertama sukses)
                // Di skenario 'generateFreestyleQuestions', error biasanya throw semua.
                // TAPI, jika user punya 'currentQuestions' (dari resume sebelumnya), itu adalah aset berharga.
                const hasPartialData = currentQuestions.length > 0;

                setErrorData({
                    message: e?.message || (language === 'en' ? "Failed to generate questions. Please check connection and try again." : "Gagal membuat soal. Harap silang-cek koneksi atau coba sesaat lagi."),
                    canResume: hasPartialData || (lastStartData?.syllabusFile !== undefined) || (lastStartData?.materialFile !== undefined) || (lastStartData?.materialFiles !== undefined && lastStartData.materialFiles.length > 0)
                });
                
                // Jika resume gagal, kita tetap simpan soal yang SUDAH berhasil sebelumnya
                if (hasPartialData) {
                    setQuestions(currentQuestions);
                }

                setView('start'); // Kembali ke start screen, tapi nanti StartScreen menampilkan error overlay
            }
        } finally {
            if (isMountedRef.current) {
                setLoadingProgress(null);
                setLoadingStage(null);
            }
        }
    }, [lastStartData, language]); // Dependency lastStartData & language penting

    const handleFinishTest = useCallback((answers: (string | null)[], timers: number[]) => {
        setFinalAnswers(answers);
        setFinalTimers(timers);
        setView('results');
    }, []);

    const handleRetake = () => {
        setView('start');
        setUserData(null);
        setQuestions([]);
        setLastStartData(null);
        setErrorData(null);
    };

    // Fungsi Resume Khusus
    const handleResume = () => {
        const savedDraft = activeDraftIdRef.current ? getAutoSaveDraftById(activeDraftIdRef.current) : undefined;
        if (lastStartData && savedDraft) {
            handleStartTest({
                ...lastStartData,
                resumeDraft: savedDraft,
            });
        } else if (lastStartData && questions.length > 0) {
            // Kita panggil handleStartTest lagi, tapi injek 'existingQuestions'
            handleStartTest({
                ...lastStartData,
                existingQuestions: questions // Kirim soal yang sudah ada di state
            });
        } else if (lastStartData) {
            // Retry biasa dari 0
            handleStartTest(lastStartData);
        }
    };

    // Render Logic untuk Error Overlay di Start Screen
    const renderErrorOverlay = () => {
        if (view === 'start' && errorData) {
            const activeDraft = activeDraftIdRef.current ? getAutoSaveDraftById(activeDraftIdRef.current) : undefined;
            const partialQuestions = questions.length > 0 ? questions : (activeDraft?.rawQuestions || []);
            return (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-fade-in">
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-2xl max-w-sm w-full border border-red-200 dark:border-red-900">
                        <div className="flex items-center gap-3 mb-4 text-red-600 dark:text-red-400">
                            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                            <h3 className="text-lg font-bold">{t.errorModalTitle}</h3>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">{errorData.message}</p>
                        
                        {partialQuestions.length > 0 && (
                            <div className="mb-4 bg-blue-50 dark:bg-blue-900/30 p-3 rounded-lg">
                                <p className="text-xs font-bold text-blue-700 dark:text-blue-300 mb-1">{t.savedProgress}</p>
                                <p className="text-sm text-slate-700 dark:text-slate-200">
                                    {language === 'en' ? (
                                        <>Successfully generated <strong>{partialQuestions.length}</strong> questions.</>
                                    ) : (
                                        <>Berhasil membuat <strong>{partialQuestions.length}</strong> soal.</>
                                    )}
                                </p>
                            </div>
                        )}

                        <div className="flex flex-col gap-3">
                            {(errorData.canResume || activeDraft) && partialQuestions.length > 0 ? (
                                <button 
                                    onClick={handleResume}
                                    className="w-full py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-bold shadow-md transition-all flex items-center justify-center gap-2"
                                >
                                    <span>⏩</span> {t.resumeButton} ({partialQuestions.length + 1}...)
                                </button>
                            ) : (
                                <button 
                                    onClick={handleResume} // Retry biasa
                                    className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-md transition-all"
                                >
                                    {t.retryButton}
                                </button>
                            )}

                            {partialQuestions.length > 0 && (
                                <button
                                    type="button"
                                    onClick={async () => {
                                        const jsonStr = buildExamJsonString(partialQuestions, {
                                            subject: activeDraft?.detectedSubject || lastStartData?.detectedSubjectName,
                                            duration: activeDraft?.detectedDuration || activeDraft?.customTime || lastStartData?.customTime,
                                        });
                                        const copied = await copyTextToClipboard(jsonStr);
                                        if (copied) {
                                            setIsPartialJsonCopied(true);
                                            setTimeout(() => setIsPartialJsonCopied(false), 2000);
                                        }
                                    }}
                                    className="w-full py-2.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 rounded-lg font-bold hover:bg-slate-50 dark:hover:bg-slate-600 transition-all flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    {isPartialJsonCopied ? (
                                        <>
                                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                            <span>{language === 'en' ? 'Copied!' : 'Tersalin!'}</span>
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                            <span>{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                        </>
                                    )}
                                </button>
                            )}
                            
                            <button 
                                onClick={() => { setErrorData(null); setQuestions([]); }}
                                className="w-full py-3 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg font-semibold hover:bg-gray-300 dark:hover:bg-slate-600 transition-all"
                            >
                                {t.cancelButton}
                            </button>
                        </div>
                    </div>
                </div>
            );
        }
        return null;
    };

    const renderView = () => {
        switch (view) {
            case 'start': return <StartScreen onStart={handleStartTest} />;
            case 'loadingQuestions': {
                const defaultLoadingMsg = lastStartData?.exportFormat 
                    ? (language === 'en' ? `Generating questions & preparing PDF export...` : `Membuat soal & memproses ekspor PDF...`)
                    : (questions.length > 0 
                        ? (language === 'en' ? `Resuming from question ${questions.length + 1}...` : `Melanjutkan dari soal ${questions.length + 1}...`)
                        : (language === 'en' ? "Please wait, crafting questions..." : "Agak lama, sabar lagi:)"));
                return <Loader 
                    message={loadingStage || defaultLoadingMsg} 
                    progress={loadingProgress} 
                />;
            }
            case 'cbt': return <CbtScreen questions={questions} onFinish={handleFinishTest} mode={testSettings.mode} time={testSettings.time} userData={userData} startData={lastStartData} />;
            case 'results': 
                return userData ? (
                    <ResultScreen 
                        userData={userData} questions={questions} answers={finalAnswers} 
                        timers={finalTimers} error={null} onRetake={handleRetake} mode={testSettings.mode} 
                        engine={lastStartData?.engine}
                    />
                ) : <div>Error Data</div>;
            default: return <div>Error State</div>;
        }
    };

    return (
        <div className="bg-slate-50 text-black dark:bg-slate-900 dark:text-slate-200">
            {renderView()}
            {renderErrorOverlay()}
        </div>
    );
};

export default App;