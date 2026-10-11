import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 shadow-sm hover:shadow hover:border-blue-400 dark:hover:border-blue-500 transition-all font-semibold text-xs tracking-wider select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${className}`}
            title={language === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
            aria-label="Toggle Language"
        >
            <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span className={language === 'id' ? 'font-black text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}>
                ID
            </span>
            <span className="text-slate-300 dark:text-slate-600 font-normal">/</span>
            <span className={language === 'en' ? 'font-black text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}>
                EN
            </span>
        </button>
    );
};
