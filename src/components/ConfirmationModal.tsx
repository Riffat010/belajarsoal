import { useLanguage } from '../contexts/LanguageContext';

interface ConfirmationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    cancelLabel?: string;
    confirmLabel?: string;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({ 
    isOpen, onClose, onConfirm, title, message, cancelLabel, confirmLabel 
}) => {
    const { t } = useLanguage();
    if (!isOpen) return null;

    return (
        <div 
            className="fixed inset-0 bg-black bg-opacity-60 z-50 flex items-center justify-center p-4 animate-fade-in"
            aria-modal="true"
            role="dialog"
        >
            <div 
                className="relative bg-white dark:bg-slate-800 p-6 rounded-lg shadow-2xl max-w-sm w-full font-sans"
            >
                <h3 className="text-lg font-bold text-black dark:text-white mb-4">{title}</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">{message}</p>
                <div className="flex justify-end space-x-3">
                    <button 
                        onClick={onClose} 
                        className="px-4 py-2 rounded-md text-sm font-semibold bg-gray-200 dark:bg-slate-700 text-gray-800 dark:text-slate-200 hover:bg-gray-300 dark:hover:bg-slate-600 transition-colors"
                        aria-label={cancelLabel || t.cancelModalButton}
                    >
                        {cancelLabel || t.cancelModalButton}
                    </button>
                    <button 
                        onClick={onConfirm}
                        className="px-4 py-2 rounded-md text-sm font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors"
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