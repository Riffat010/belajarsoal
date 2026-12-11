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
        <div className="relative flex flex-col items-center justify-center min-h-screen text-center no-copy font-sans bg-[#EBEBD8] dark:bg-[#161A11] p-6 px-10">
            <div className="fixed top-4 right-4 z-50">
                <LanguageToggle />
            </div>

            {/* Spinner */}
            <div className="w-16 h-16 animate-spin rounded-full border-4 border-solid border-[#E5E7D3] dark:border-[#252D1C] border-t-[#637545] dark:border-t-[#7B8E5C] mb-6"></div>
            
            {/* Message Display */}
            <h2 className="text-xl font-bold text-[#455230] dark:text-[#D6DEC5] mb-4 animate-pulse">
                {dynamicMessage || t.loadingText}
            </h2>

            {showWaitWarning && (
                <div className="bg-amber-50 dark:bg-[#252D1C] text-amber-800 dark:text-[#D6DEC5] p-3 rounded-2xl text-sm max-w-xs mx-auto mb-4">
                    <p>{t.thinkingAiNotice}</p>
                </div>
            )}
            
            {/* Progress Bar */}
            {progress !== null && progress !== undefined && (
                <div className="w-full max-w-md mt-6 bg-[#E5E7D3] dark:bg-[#252D1C] rounded-full h-2 overflow-hidden shadow-inner">
                    <div 
                        className="bg-[#637545] dark:bg-[#7B8E5C] h-2 rounded-full transition-all duration-500 ease-out" 
                        style={{ width: `${progress}%` }}
                    ></div>
                </div>
            )}
        </div>
    );
};

export default Loader;