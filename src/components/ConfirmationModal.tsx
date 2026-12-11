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
    isOpen, onClose, onConfirm, title, message, cancelLabel, confirmLabel, isDestructive = false
}) => {
    const { t } = useLanguage();
    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 bg-[#161A11]/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in"
            aria-modal="true"
            role="dialog"
            onClick={onClose}
        >
            <div
                className="relative bg-[#F4F4E6] dark:bg-[#252D1C] p-7 rounded-[28px] shadow-[0_18px_48px_rgba(22,26,17,0.45)] max-w-sm w-full font-times view-stage-enter"
                onClick={(e) => e.stopPropagation()}
            >
                <h3 className="text-xl font-bold text-[#455230] dark:text-[#D6DEC5] mb-2.5">{title}</h3>
                <p className="text-sm leading-relaxed text-[#637545] dark:text-[#D6DEC5]/80 mb-7">{message}</p>
                <div className="flex justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-2.5 rounded-full text-sm font-bold bg-[#E5E7D3] dark:bg-[#161A11]/75 text-[#455230] dark:text-[#D6DEC5] hover:bg-[#9BA685]/35 dark:hover:bg-[#7B8E5C]/30 transition-colors cursor-pointer"
                        aria-label={cancelLabel || t.cancelModalButton}
                    >
                        {cancelLabel || t.cancelModalButton}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className={`px-5 py-2.5 rounded-full text-sm font-bold transition-colors cursor-pointer ${
                            isDestructive
                                ? 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-600'
                                : 'bg-[#455230] dark:bg-[#7B8E5C] text-[#EBEBD8] dark:text-[#161A11] hover:bg-[#637545] dark:hover:bg-[#D6DEC5] dark:hover:text-[#161A11]'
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
