import React from 'react';
import { useLanguage } from '../contexts/LanguageContext';

interface ConfirmationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    cancelLabel?: string;
    confirmLabel?: string;
    isDestructive?: boolean;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    cancelLabel,
    confirmLabel,
    isDestructive = false,
}) => {
    const { t } = useLanguage();
    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 bg-[#161A11]/65 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in"
            aria-modal="true"
            role="dialog"
            onClick={onClose}
        >
            <div
                className="relative bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/12 dark:border-[#D6DEC5]/12 p-6 rounded-[20px] shadow-[0_18px_48px_rgba(22,26,17,0.32)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.5)] max-w-sm w-full font-sans view-stage-enter"
                onClick={(e) => e.stopPropagation()}
            >
                <h3 className="text-lg font-semibold text-[#455230] dark:text-[#D6DEC5] mb-2">{title}</h3>
                <p className="text-sm leading-relaxed text-[#637545] dark:text-[#D6DEC5]/75 mb-6">{message}</p>
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-10 px-4 rounded-xl text-sm font-medium bg-[#E5E7D3] dark:bg-[#161A11]/70 text-[#455230] dark:text-[#D6DEC5] hover:bg-[#D8DEC2] dark:hover:bg-[#7B8E5C]/25 transition-colors duration-150 cursor-pointer"
                        aria-label={cancelLabel || t.cancelModalButton}
                    >
                        {cancelLabel || t.cancelModalButton}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className={`h-10 px-5 rounded-xl text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                            isDestructive
                                ? 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-600'
                                : 'bg-[#455230] dark:bg-[#7B8E5C] text-[#EBEBD8] dark:text-[#161A11] hover:bg-[#637545] dark:hover:bg-[#D6DEC5]'
                        }`}
                        aria-label={confirmLabel || t.confirmSubmitButton}
                    >
                        {confirmLabel || t.confirmSubmitButton}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmationModal;
