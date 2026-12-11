import React, { useState, useRef, useEffect, TouchEvent } from 'react';
import { X } from 'lucide-react';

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
    const lastPositionRef = useRef<{ x: number; y: number } | null>(null);
    const isPinchingRef = useRef(false);

    useEffect(() => {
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
            setScale(Math.max(1, newScale));
            initialDistanceRef.current = newDistance;
        } else if (!isPinchingRef.current && e.touches.length === 1 && lastPositionRef.current) {
            const touch = e.touches[0];
            const dx = touch.clientX - lastPositionRef.current.x;
            const dy = touch.clientY - lastPositionRef.current.y;
            setPosition((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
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
            className="fixed inset-0 bg-[#161A11]/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in"
            onClick={onClose}
            aria-modal="true"
            role="dialog"
        >
            <div
                className="relative bg-[#F4F4E6] dark:bg-[#252D1C] border border-[#455230]/12 dark:border-[#D6DEC5]/12 p-5 sm:p-6 rounded-[20px] shadow-[0_18px_48px_rgba(22,26,17,0.35)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)] max-w-4xl w-full h-full max-h-[90vh] flex items-center justify-center"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    onClick={onClose}
                    className="absolute top-3.5 right-3.5 w-9 h-9 rounded-xl border border-[#455230]/12 dark:border-[#D6DEC5]/12 text-[#455230] hover:text-[#EBEBD8] bg-[#EBEBD8] hover:bg-[#455230] dark:text-[#D6DEC5] dark:hover:text-[#161A11] dark:bg-[#161A11] dark:hover:bg-[#7B8E5C] flex items-center justify-center transition-colors duration-150 z-20 cursor-pointer"
                    aria-label="Tutup"
                >
                    <X className="w-4 h-4 stroke-[1.8]" />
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