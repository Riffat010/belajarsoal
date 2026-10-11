import React, { useState, useEffect } from 'react';
import { useLanguage, LanguageToggle } from '../contexts/LanguageContext';

interface LoaderProps {
    message?: string;
    progress?: number | null;
}

const Loader: React.FC<LoaderProps> = ({ message, progress }) => {
    const { language, t } = useLanguage();
    const [dynamicMessage, setDynamicMessage] = useState(message);
    const [showWaitWarning, setShowWaitWarning] = useState(false);

    useEffect(() => {
        setDynamicMessage(message);
        
        const timer1 = setTimeout(() => {
            setShowWaitWarning(true);
        }, 15000);

        const timer2 = setTimeout(() => {
            setDynamicMessage(language === 'en' 
                ? "Highly complex questions, AI is deep in thought (Deep Reasoning)... Please wait."
                : "Soal sangat kompleks, AI sedang berpikir keras (Deep Reasoning)... Mohon tunggu.");
        }, 45000);

        return () => {
            clearTimeout(timer1);
            clearTimeout(timer2);
        };
    }, [message, language]);

    return (
        <div className="relative flex flex-col items-center justify-center min-h-screen text-center no-copy font-sans bg-white dark:bg-slate-900 p-6 px-10">
            <div className="fixed top-4 right-4 z-50">
                <LanguageToggle />
            </div>

            {/* Spinner */}
            <div className="w-16 h-16 animate-spin rounded-full border-4 border-solid border-slate-200 dark:border-slate-600 border-t-blue-600 dark:border-t-blue-400 mb-6"></div>
            
            {/* Message Display */}
            <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-4 animate-pulse">
                {dynamicMessage || t.loadingText}
            </h2>

            {showWaitWarning && (
                <div className="bg-yellow-50 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-200 p-3 rounded-lg text-sm max-w-xs mx-auto mb-4 border border-yellow-200 dark:border-yellow-700">
                    <p>{t.thinkingAiNotice}</p>
                </div>
            )}
            
            {/* Progress Bar */}
            {progress !== null && progress !== undefined && (
                <div className="w-full max-w-md mt-6 bg-gray-100 dark:bg-slate-700 rounded-full h-2 overflow-hidden shadow-inner">
                    <div 
                        className="bg-blue-600 dark:bg-blue-400 h-2 rounded-full transition-all duration-500 ease-out shadow-[0_0_10px_rgba(37,99,235,0.5)]" 
                        style={{ width: `${progress}%` }}
                    ></div>
                </div>
            )}
        </div>
    );
};

export default Loader;