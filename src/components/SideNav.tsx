import React from 'react';
import { NavStatus } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

interface SideNavProps {
    isOpen: boolean;
    onClose: () => void;
    questionCount: number;
    navStatuses: NavStatus[];
    onNavigate: (index: number) => void;
}

const SideNav: React.FC<SideNavProps> = ({ isOpen, onClose, questionCount, navStatuses, onNavigate }) => {
    const { t } = useLanguage();
    
    const getStatusClasses = (status: NavStatus): string => {
        switch(status) {
            case NavStatus.Doubt:
                return 'bg-amber-400 dark:bg-amber-500 text-slate-900 border-amber-500 hover:bg-amber-500 font-extrabold shadow-md scale-105';
            case NavStatus.Current:
                return 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-900/30 dark:text-blue-300 ring-2 ring-blue-600/20 ring-offset-2 dark:ring-offset-slate-800 scale-105 shadow-md';
            case NavStatus.Answered:
                return 'bg-emerald-500 dark:bg-emerald-600 text-white border-emerald-600 shadow-sm hover:bg-emerald-600';
            case NavStatus.Timeout:
                return 'bg-red-500 dark:bg-red-600 text-white border-red-600 line-through opacity-75';
            default:
                return 'bg-white dark:bg-slate-700 border-gray-200 dark:border-slate-600 text-gray-700 dark:text-slate-200 hover:border-blue-300 hover:bg-blue-50/50 dark:hover:border-blue-500 dark:hover:bg-slate-600';
        }
    };
    
    return (
        <>
            <div 
                className={`fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-30 transition-opacity duration-300 ease-out ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                onClick={onClose}
            ></div>
            <div 
                className={`fixed inset-y-0 left-0 bg-white dark:bg-slate-800 shadow-2xl z-40 w-80 p-6 flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] will-change-transform ${isOpen ? 'translate-x-0' : '-translate-x-full'} no-copy`}
            >
                <div className="flex justify-between items-center mb-6 pb-4 border-b border-gray-100 dark:border-slate-700 flex-shrink-0">
                    <h3 className="font-bold text-lg text-gray-900 dark:text-white">{t.navTitle}</h3>
                    <button onClick={onClose} className="p-2 rounded-lg bg-gray-50 hover:bg-gray-200 text-gray-600 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-gray-300 transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>
                
                <div className="flex flex-wrap items-center justify-between text-xs font-semibold text-gray-500 dark:text-gray-400 mb-4 px-1 gap-2 flex-shrink-0">
                    <div className="flex items-center gap-1.5">
                        <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
                        <span>{t.navAnswered}: {navStatuses.filter(s => s === NavStatus.Answered).length}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <div className="w-3 h-3 rounded-full bg-amber-400"></div>
                        <span>{t.navFlagged}: {navStatuses.filter(s => s === NavStatus.Doubt).length}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <div className="w-3 h-3 rounded-full border-2 border-gray-300 dark:border-slate-500"></div>
                        <span>{t.navUnanswered}: {navStatuses.filter(s => s === NavStatus.Default || s === NavStatus.Current).length}</span>
                    </div>
                </div>

                <div className="grid grid-cols-5 gap-2 overflow-y-auto pr-2 pb-6 flex-grow overscroll-contain style-scrollbar">
                    {Array.from({ length: questionCount }).map((_, index) => (
                        <button 
                            key={index}
                            onClick={() => onNavigate(index)}
                            className={`w-full aspect-square text-sm border-2 rounded-xl flex items-center justify-center font-bold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-1 dark:focus:ring-offset-slate-800 ${getStatusClasses(navStatuses[index])}`}
                        >
                            {index + 1}
                        </button>
                    ))}
                </div>
            </div>
        </>
    );
};

export default SideNav;