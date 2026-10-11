import React, { useState, useRef, useEffect, TouchEvent } from 'react';

interface ImageModalProps {
    isOpen: boolean;
    onClose: () => void;
    children: React.ReactNode;
}

const ImageModal: React.FC<ImageModalProps> = ({ isOpen, onClose, children }) => {
    const [scale, setScale] = useState(1);
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const contentRef = useRef<HTMLDivElement>(null);
    const initialDistanceRef = useRef<number | null>(null);
    const lastPositionRef = useRef<{ x: number, y: number } | null>(null);
    const isPinchingRef = useRef(false);

    useEffect(() => {
        // Reset zoom state when modal opens
        if (isOpen) {
            setScale(1);
            setPosition({ x: 0, y: 0 });
        }
    }, [isOpen]);

    if (!isOpen) return null;
    
    const getDistance = (touches: React.TouchList | globalThis.TouchEvent['touches']) => {
        const touch1 = touches[0];
        const touch2 = touches[1];
        return Math.sqrt(Math.pow(touch2.clientX - touch1.clientX, 2) + Math.pow(touch2.clientY - touch1.clientY, 2));
    };

    const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
        if (e.touches.length === 2) {
            isPinchingRef.current = true;
            initialDistanceRef.current = getDistance(e.touches);
        } else if (e.touches.length === 1) {
            const touch = e.touches[0];
            lastPositionRef.current = { x: touch.clientX, y: touch.clientY };
        }
    };

    const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
        if (isPinchingRef.current && e.touches.length === 2 && initialDistanceRef.current) {
            const newDistance = getDistance(e.touches);
            const newScale = scale * (newDistance / initialDistanceRef.current);
            setScale(Math.max(1, newScale)); // Prevent zooming out too much
            initialDistanceRef.current = newDistance;
        } else if (!isPinchingRef.current && e.touches.length === 1 && lastPositionRef.current) {
             const touch = e.touches[0];
             const dx = touch.clientX - lastPositionRef.current.x;
             const dy = touch.clientY - lastPositionRef.current.y;
             setPosition(prev => ({ x: prev.x + dx, y: prev.y + dy }));
             lastPositionRef.current = { x: touch.clientX, y: touch.clientY };
        }
    };
    
    const handleTouchEnd = () => {
        initialDistanceRef.current = null;
        lastPositionRef.current = null;
        isPinchingRef.current = false;
    };
    
    return (
        <div 
            className="fixed inset-0 bg-black bg-opacity-75 z-50 flex items-center justify-center p-4 animate-fade-in"
            onClick={onClose}
            aria-modal="true"
            role="dialog"
        >
            <div 
                className="relative bg-white dark:bg-slate-800 p-6 rounded-lg shadow-2xl max-w-4xl w-full h-full max-h-[90vh] flex items-center justify-center"
                onClick={(e) => e.stopPropagation()} // Prevent closing when clicking inside the modal
            >
                <button 
                    onClick={onClose} 
                    className="absolute top-3 right-3 p-1.5 text-gray-500 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-white dark:bg-slate-700 dark:hover:bg-slate-600 rounded-full transition-colors z-20"
                    aria-label="Tutup"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
                <div 
                    className="zoom-container"
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                >
                    <div
                        ref={contentRef}
                        className="zoom-content w-full h-full"
                        style={{
                            transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
                        }}
                    >
                         <div className="modal-svg-container flex items-center justify-center h-full">
                            {children}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ImageModal;