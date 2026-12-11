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
            className="fixed inset-0 bg-[#092328]/55 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in"
            aria-modal="true"
            role="dialog"
            onClick={onClose}
        >
            <div
                className="relative bg-[#F4F4E6] dark:bg-[#12544F] p-7 rounded-[28px] shadow-[0_18px_48px_rgba(9,35,40,0.28)] max-w-sm w-full font-times view-stage-enter"
                onClick={(e) => e.stopPropagation()}
            >
                <h3 className="text-xl font-bold text-[#455230] dark:text-[#EAF5EC] mb-2.5">{title}</h3>
                <p className="text-sm leading-relaxed text-[#637545] dark:text-[#8BBB92] mb-7">{message}</p>
                <div className="flex justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-5 py-2.5 rounded-full text-sm font-bold bg-[#E5E7D3] dark:bg-[#092328]/70 text-[#455230] dark:text-[#8BBB92] hover:bg-[#9BA685]/35 dark:hover:bg-[#2A835F]/40 transition-colors cursor-pointer"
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
                                : 'bg-[#455230] dark:bg-[#2A835F] text-[#EBEBD8] dark:text-[#EAF5EC] hover:bg-[#637545] dark:hover:bg-[#8BBB92] dark:hover:text-[#092328]'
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
