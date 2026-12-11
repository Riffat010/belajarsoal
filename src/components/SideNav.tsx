import React from 'react';
import { DoorOpen } from 'lucide-react';
import { NavStatus } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

interface SideNavProps {
    isOpen: boolean;
    onClose: () => void;
    onExit?: () => void;
    questionCount: number;
    navStatuses: NavStatus[];
    onNavigate: (index: number) => void;
}

const SideNav: React.FC<SideNavProps> = ({ isOpen, onClose, onExit, questionCount, navStatuses, onNavigate }) => {
    const { t } = useLanguage();

    const getStatusClasses = (status: NavStatus): string => {
        switch (status) {
            case NavStatus.Doubt:
                return 'bg-amber-300/90 dark:bg-amber-500/85 text-[#092328] hover:bg-amber-400 font-extrabold shadow-sm scale-[1.03]';
            case NavStatus.Current:
                return 'bg-[#D8DEC2] text-[#455230] dark:bg-[#2A835F] dark:text-[#EAF5EC] ring-2 ring-[#455230]/35 dark:ring-[#8BBB92]/55 scale-[1.03] shadow-sm';
            case NavStatus.Answered:
                return 'bg-[#637545] dark:bg-[#2A835F]/80 text-[#EBEBD8] dark:text-[#EAF5EC] hover:bg-[#455230] dark:hover:bg-[#8BBB92] dark:hover:text-[#092328]';
            case NavStatus.Timeout:
                return 'bg-rose-600/90 dark:bg-rose-700/90 text-white line-through opacity-75';
            default:
                return 'bg-[#E5E7D3]/80 dark:bg-[#092328]/65 text-[#455230] dark:text-[#EAF5EC] hover:bg-[#D8DEC2] dark:hover:bg-[#2A835F]/35';
        }
    };

    return (
        <>
            <div
                className={`fixed inset-0 bg-[#092328]/40 backdrop-blur-sm z-30 transition-opacity duration-300 ease-out ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                onClick={onClose}
            ></div>
            <div
                className={`fixed inset-y-0 left-0 bg-[#F4F4E6] dark:bg-[#12544F] rounded-r-[28px] shadow-[8px_0_32px_rgba(9,35,40,0.18)] z-40 w-80 p-6 flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.05,0.7,0.1,1)] will-change-transform ${isOpen ? 'translate-x-0' : '-translate-x-full'} no-copy`}
            >
                <div className="flex justify-between items-center mb-6 pb-3 flex-shrink-0">
                    <h3 className="font-bold text-lg text-[#455230] dark:text-[#EAF5EC]">{t.navTitle}</h3>
                    <div className="flex items-center gap-2">
                        {onExit && (
                            <button
                                type="button"
                                onClick={onExit}
                                title={t.exitExamButton}
                                aria-label={t.exitExamButton}
                                className="p-2 rounded-full bg-rose-100/80 hover:bg-rose-200 text-rose-700 dark:bg-rose-950/50 dark:hover:bg-rose-900/70 dark:text-rose-300 transition-colors cursor-pointer"
                            >
                                <DoorOpen className="h-5 w-5" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-full bg-[#E5E7D3] hover:bg-[#9BA685]/40 text-[#455230] dark:bg-[#092328]/70 dark:hover:bg-[#2A835F]/40 dark:text-[#8BBB92] transition-colors cursor-pointer"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-xs font-semibold text-[#637545] dark:text-[#8BBB92] mb-5 px-1 gap-2 flex-shrink-0">
                    <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#637545] dark:bg-[#2A835F]"></div>
                        <span>{t.navAnswered}: {navStatuses.filter(s => s === NavStatus.Answered).length}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-amber-400"></div>
                        <span>{t.navFlagged}: {navStatuses.filter(s => s === NavStatus.Doubt).length}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#9BA685]/60 dark:bg-[#8BBB92]/35"></div>
                        <span>{t.navUnanswered}: {navStatuses.filter(s => s === NavStatus.Default || s === NavStatus.Current).length}</span>
                    </div>
                </div>

                <div className="grid grid-cols-5 gap-2.5 overflow-y-auto pr-1 pb-6 flex-grow overscroll-contain style-scrollbar">
                    {Array.from({ length: questionCount }).map((_, index) => (
                        <button
                            key={index}
                            onClick={() => onNavigate(index)}
                            className={`w-full aspect-square text-sm rounded-2xl flex items-center justify-center font-bold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#8BBB92] cursor-pointer ${getStatusClasses(navStatuses[index])}`}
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
