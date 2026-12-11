import React, { createContext, useContext, useState, useMemo, ReactNode } from 'react';
import { Language, translations, TranslationDictionary } from '../utils/i18n';
import { Globe } from 'lucide-react';

interface LanguageContextType {
    language: Language;
    setLanguage: (lang: Language) => void;
    toggleLanguage: () => void;
    t: TranslationDictionary;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    // Default is 'id' as requested: "standar berbahasa indonesia"
    const [language, setLanguageState] = useState<Language>(() => {
        try {
            const saved = localStorage.getItem('app_lang');
            if (saved === 'id' || saved === 'en') {
                return saved;
            }
        } catch (e) {
            // ignore
        }
        return 'id';
    });

    const setLanguage = (lang: Language) => {
        setLanguageState(lang);
        try {
            localStorage.setItem('app_lang', lang);
        } catch (e) {
            // ignore
        }
    };

    const toggleLanguage = () => {
        setLanguage(language === 'id' ? 'en' : 'id');
    };

    const t = useMemo(() => translations[language], [language]);

    return (
        <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t }}>
            {children}
        </LanguageContext.Provider>
    );
};

export const useLanguage = (): LanguageContextType => {
    const context = useContext(LanguageContext);
    if (!context) {
        throw new Error('useLanguage must be used within a LanguageProvider');
    }
    return context;
};

export const LanguageToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
    const { language, toggleLanguage } = useLanguage();

    return (
        <button
            type="button"
            onClick={toggleLanguage}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#F4F4E6] dark:bg-[#252D1C] shadow-[0_1px_6px_rgba(69,82,48,0.06)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.28)] hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/30 transition-colors font-semibold text-xs tracking-wider select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545]/40 dark:focus-visible:ring-[#7B8E5C]/50 ${className}`}
            title={language === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
            aria-label="Toggle Language"
        >
            <Globe className="w-3.5 h-3.5 text-[#637545] dark:text-[#7B8E5C]" />
            <span className={language === 'id' ? 'font-black text-[#455230] dark:text-[#D6DEC5]' : 'text-[#9BA685] dark:text-[#D6DEC5]/45'}>
                ID
            </span>
            <span className="text-[#9BA685] dark:text-[#7B8E5C] font-normal">/</span>
            <span className={language === 'en' ? 'font-black text-[#455230] dark:text-[#D6DEC5]' : 'text-[#9BA685] dark:text-[#D6DEC5]/45'}>
                EN
            </span>
        </button>
    );
};
