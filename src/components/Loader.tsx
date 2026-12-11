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
            setDynamicMessage(
                language === 'en'
                    ? 'Highly complex questions, AI is deep in thought (Deep Reasoning)... Please wait.'
                    : 'Soal sangat kompleks, AI sedang berpikir keras (Deep Reasoning)... Mohon tunggu.'
            );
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

            <div className="w-12 h-12 animate-spin rounded-full border-[3px] border-solid border-[#E5E7D3] dark:border-[#252D1C] border-t-[#637545] dark:border-t-[#7B8E5C] mb-5" />

            <h2 className="text-lg font-semibold text-[#455230] dark:text-[#D6DEC5] mb-3 max-w-md">
                {dynamicMessage || t.loadingText}
            </h2>

            {showWaitWarning && (
                <div className="bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#637545] dark:text-[#D6DEC5]/80 px-4 py-3 rounded-xl text-sm max-w-xs mx-auto mb-4">
                    <p>{t.thinkingAiNotice}</p>
                </div>
            )}

            {progress !== null && progress !== undefined && (
                <div className="w-full max-w-md mt-5 bg-[#E5E7D3] dark:bg-[#252D1C] rounded-full h-2 overflow-hidden">
                    <div
                        className="bg-[#637545] dark:bg-[#7B8E5C] h-2 rounded-full transition-[width] duration-300 ease-out"
                        style={{ width: `${progress}%` }}
                    />
                </div>
            )}
        </div>
    );
};

export default Loader;