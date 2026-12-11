import React from 'react';
import { DoorOpen, X } from 'lucide-react';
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
                return 'bg-amber-200/95 border-amber-400/70 text-[#161A11] dark:bg-amber-400/90 dark:border-amber-300 dark:text-[#161A11] hover:bg-amber-300 font-semibold';
            case NavStatus.Current:
                return 'bg-[#DDE3C7] border-[#455230]/45 text-[#455230] dark:bg-[#D6DEC5] dark:border-[#D6DEC5] dark:text-[#161A11] font-semibold';
            case NavStatus.Answered:
                return 'bg-[#637545] border-[#637545] text-[#EBEBD8] dark:bg-[#7B8E5C] dark:border-[#7B8E5C] dark:text-[#161A11] hover:bg-[#455230] dark:hover:bg-[#D6DEC5] font-semibold';
            case NavStatus.Timeout:
                return 'bg-rose-600/90 border-rose-600 text-white line-through opacity-75 font-medium';
            default:
                return 'bg-[#EBEBD8]/80 border-[#455230]/10 text-[#455230] dark:bg-[#161A11]/60 dark:border-[#D6DEC5]/10 dark:text-[#D6DEC5] hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/25 font-medium';
        }
    };

    const answeredCount = navStatuses.filter((s) => s === NavStatus.Answered).length;
    const flaggedCount = navStatuses.filter((s) => s === NavStatus.Doubt).length;
    const unansweredCount = navStatuses.filter((s) => s === NavStatus.Default || s === NavStatus.Current).length;

    return (
        <>
            <div
                className={`fixed inset-0 bg-[#161A11]/55 backdrop-blur-sm z-30 transition-opacity duration-200 ease-out ${
                    isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
                onClick={onClose}
            />
            <div
                className={`fixed inset-y-0 left-0 bg-[#F4F4E6] dark:bg-[#252D1C] border-r border-[#455230]/12 dark:border-[#D6DEC5]/12 rounded-r-[20px] shadow-[8px_0_32px_rgba(22,26,17,0.28)] dark:shadow-[8px_0_32px_rgba(0,0,0,0.45)] z-40 w-80 p-5 flex flex-col transform transition-transform duration-250 ease-[cubic-bezier(0.05,0.7,0.1,1)] will-change-transform ${
                    isOpen ? 'translate-x-0' : '-translate-x-full'
                } no-copy`}
            >
                <div className="flex justify-between items-center pb-4 mb-4 border-b border-[#455230]/10 dark:border-[#D6DEC5]/10 flex-shrink-0">
                    <h3 className="font-semibold text-base text-[#455230] dark:text-[#D6DEC5] tracking-tight">
                        {t.navTitle}
                    </h3>
                    <div className="flex items-center gap-1.5">
                        {onExit && (
                            <button
                                type="button"
                                onClick={onExit}
                                title={t.exitExamButton}
                                aria-label={t.exitExamButton}
                                className="w-9 h-9 rounded-xl border border-rose-300/60 dark:border-rose-800/60 bg-rose-100/80 hover:bg-rose-200 text-rose-700 dark:bg-rose-950/50 dark:hover:bg-rose-900/70 dark:text-rose-300 flex items-center justify-center transition-colors duration-150 cursor-pointer"
                            >
                                <DoorOpen className="w-4 h-4 stroke-[1.7]" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Tutup navigasi soal"
                            className="w-9 h-9 rounded-xl border border-[#455230]/12 dark:border-[#D6DEC5]/12 bg-[#EBEBD8]/80 hover:bg-[#E5E7D3] text-[#455230] dark:bg-[#161A11]/60 dark:hover:bg-[#7B8E5C]/25 dark:text-[#D6DEC5] flex items-center justify-center transition-colors duration-150 cursor-pointer"
                        >
                            <X className="w-4 h-4 stroke-[1.8]" />
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between text-xs font-medium text-[#637545] dark:text-[#D6DEC5]/75 mb-4 px-0.5 gap-2 tabular-nums flex-shrink-0">
                    <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#637545] dark:bg-[#7B8E5C]" />
                        <span>
                            {t.navAnswered}: {answeredCount}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                        <span>
                            {t.navFlagged}: {flaggedCount}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#9BA685]/70 dark:bg-[#D6DEC5]/35" />
                        <span>
                            {t.navUnanswered}: {unansweredCount}
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-5 gap-2 overflow-y-auto pr-1 pb-6 flex-grow overscroll-contain style-scrollbar">
                    {Array.from({ length: questionCount }).map((_, index) => (
                        <button
                            key={index}
                            onClick={() => onNavigate(index)}
                            className={`w-full aspect-square text-sm rounded-xl border flex items-center justify-center tabular-nums transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#637545] dark:focus-visible:ring-[#7B8E5C] cursor-pointer ${getStatusClasses(
                                navStatuses[index]
                            )}`}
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
