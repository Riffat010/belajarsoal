import React, { useRef, useState, useEffect } from 'react';

interface CanvasAnswerProps {
    onChange: (dataUrl: string) => void;
    initialData?: string | null;
    activeTool: 'pen' | 'eraser' | 'hand'; 
}

const CanvasAnswer: React.FC<CanvasAnswerProps> = ({ onChange, initialData, activeTool }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    
    // --- FITUR SCROLL PANJANG ---
    // Height tetap panjang, tapi lebar dinamis
    const [canvasHeight] = useState(3000); 
    const [canvasWidth, setCanvasWidth] = useState(0);

    // Update width saat mount/resize
    useEffect(() => {
        const updateWidth = () => {
            if (containerRef.current) {
                // Ambil lebar dari parent container agar responsif
                setCanvasWidth(containerRef.current.clientWidth);
            }
        };

        updateWidth();
        window.addEventListener('resize', updateWidth);
        return () => window.removeEventListener('resize', updateWidth);
    }, []);

    // --- Render Konten Awal (Gambar User) ---
    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        
        if (canvas && ctx && canvasWidth > 0) {
            canvas.width = canvasWidth;
            canvas.height = canvasHeight;

            // Bersihkan canvas (transparan)
            ctx.clearRect(0, 0, canvasWidth, canvasHeight);

            if (initialData) {
                const img = new Image();
                img.src = initialData;
                img.onload = () => {
                    const scale = Math.min(1, canvasWidth / (img.width || 1), canvasHeight / (img.height || 1));
                    const drawW = img.width * scale;
                    const drawH = img.height * scale;
                    ctx.drawImage(img, 0, 0, drawW, drawH);
                };
            }
        }
    }, [initialData, canvasWidth, canvasHeight]);

    const getCoordinates = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        let clientX, clientY;

        if ('touches' in e) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        } else {
            clientX = (e as React.MouseEvent).clientX;
            clientY = (e as React.MouseEvent).clientY;
        }
        return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
        if (activeTool === 'hand') return; // Mode geser tidak menggambar

        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) return;
        
        setIsDrawing(true);
        const { x, y } = getCoordinates(e);
        ctx.beginPath();
        ctx.moveTo(x, y);
    };

    const draw = (e: React.MouseEvent | React.TouchEvent) => {
        if (!isDrawing) return;
        if (activeTool === 'hand') return;

        // Mencegah scroll browser saat menggambar
        if (e.cancelable) {
           // e.preventDefault(); // CSS touch-action menangani ini lebih baik
        }

        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) return;

        const { x, y } = getCoordinates(e);

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (activeTool === 'eraser') {
            ctx.globalCompositeOperation = 'destination-out'; 
            ctx.lineWidth = 30;
        } else {
            ctx.globalCompositeOperation = 'source-over'; 
            ctx.lineWidth = 2; 
            ctx.strokeStyle = '#000000';
        }
        
        ctx.lineTo(x, y);
        ctx.stroke();
    };

    const stopDrawing = () => {
        if (isDrawing) {
            const ctx = canvasRef.current?.getContext('2d');
            if (ctx) ctx.globalCompositeOperation = 'source-over';
            
            // Simpan state
            onChange(canvasRef.current?.toDataURL('image/png') || '');
        }
        setIsDrawing(false);
    };

    return (
        <div className="relative w-full border border-gray-300 dark:border-slate-600 rounded-xl overflow-hidden shadow-inner bg-white">
            {/* Container dengan Scroll */}
            <div 
                ref={containerRef} 
                className="w-full h-[500px] overflow-y-auto overflow-x-hidden relative"
                style={{ 
                    // Grid Pattern menggunakan CSS DOTS (Lebih ringan dan tidak glitch)
                    // Radial gradient membuat titik-titik halus
                    backgroundImage: 'radial-gradient(#94a3b8 1.5px, transparent 1.5px)',
                    backgroundSize: '24px 24px', // Jarak antar titik
                    backgroundColor: '#ffffff',
                    
                    // Logic Scroll vs Draw
                    // Jika Hand: pan-y (bisa scroll vertikal) & pan-x (horizontal jika perlu)
                    // Jika Pen/Eraser: none (tidak bisa scroll, browser fokus ke event drawing)
                    touchAction: activeTool === 'hand' ? 'pan-y pan-x' : 'none',
                    cursor: activeTool === 'hand' ? 'grab' : 'crosshair'
                }} 
            >
                <canvas
                    ref={canvasRef}
                    width={canvasWidth}
                    height={canvasHeight}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                    className="block origin-top-left"
                    style={{ width: canvasWidth, height: canvasHeight }} 
                />
            </div>
        </div>
    );
};

export default CanvasAnswer;