import React, { useEffect, useRef, useState, useCallback } from 'react';
import jsQR from 'jsqr';
import { 
    BrowserQRCodeReader, 
    BrowserDatamatrixCodeReader 
} from '@zxing/browser';
import { verifyBarcodeWithServer, sha256Hex } from '../services/securityService';
import { useLanguage } from '../contexts/LanguageContext';
import { 
    X, 
    ShieldCheck, 
    Upload, 
    RefreshCw, 
    AlertCircle, 
    CheckCircle2, 
    Lock,
    Flashlight,
    ZapOff
} from 'lucide-react';

interface SecurityScannerModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
}

// Cached ZXing browser readers (standalone, prevents MultiFormatReader: non-ReaderException)
let cachedBrowserQrReader: BrowserQRCodeReader | null = null;
let cachedBrowserDmReader: BrowserDatamatrixCodeReader | null = null;

function getBrowserQrReader(): BrowserQRCodeReader {
    if (!cachedBrowserQrReader) {
        cachedBrowserQrReader = new BrowserQRCodeReader();
    }
    return cachedBrowserQrReader;
}

function getBrowserDmReader(): BrowserDatamatrixCodeReader {
    if (!cachedBrowserDmReader) {
        cachedBrowserDmReader = new BrowserDatamatrixCodeReader();
    }
    return cachedBrowserDmReader;
}

// Safe native BarcodeDetector with verified format check
let nativeDetectorPromise: Promise<any> | null = null;
async function getSafeBarcodeDetector(): Promise<any> {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
    if (nativeDetectorPromise) return nativeDetectorPromise;
    nativeDetectorPromise = (async () => {
        try {
            const BD = (window as any).BarcodeDetector;
            if (typeof BD.getSupportedFormats === 'function') {
                const supported: string[] = await BD.getSupportedFormats();
                const wanted = ['data_matrix', 'qr_code', 'aztec', 'code_128', 'code_39'].filter(f => supported.includes(f));
                if (wanted.length > 0) {
                    return new BD({ formats: wanted });
                }
            }
            return new BD();
        } catch {
            return null;
        }
    })();
    return nativeDetectorPromise;
}

// Subtle audio chime feedback on detection
function playSuccessBeep() {
    try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return;
        const ctx = new AudioContextClass();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
    } catch {}
}

export const SecurityScannerModal: React.FC<SecurityScannerModalProps> = ({
    isOpen,
    onClose,
    onSuccess
}) => {
    const { t } = useLanguage();
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const activeStreamsRef = useRef<Set<MediaStream>>(new Set());
    const scanIntervalRef = useRef<any>(null);
    const isScanningActiveRef = useRef<boolean>(false);
    const isProcessingFrameRef = useRef<boolean>(false);
    const isMountedRef = useRef<boolean>(true);
    const isOpenRef = useRef<boolean>(isOpen);
    const scanSessionIdRef = useRef<number>(0);

    isOpenRef.current = isOpen;

    const [isScanning, setIsScanning] = useState(false);
    const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);
    const [torchAvailable, setTorchAvailable] = useState<boolean>(false);
    const [torchOn, setTorchOn] = useState<boolean>(false);
    const [status, setStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [debugInfo, setDebugInfo] = useState<string | null>(null);

    const stopMediaStreamTracks = useCallback((stream: MediaStream | null | undefined) => {
        if (!stream) return;
        try {
            stream.getTracks().forEach(track => {
                try {
                    track.enabled = false;
                    track.stop();
                } catch (e) {}
            });
        } catch (e) {}
    }, []);

    // TOTAL AND IMMEDIATE CAMERA SHUTDOWN
    // Shuts off all media tracks, unbinds video stream, cancels all intervals and pending starts
    const stopCamera = useCallback(() => {
        scanSessionIdRef.current += 1;
        isScanningActiveRef.current = false;
        isProcessingFrameRef.current = false;

        if (scanIntervalRef.current) {
            clearInterval(scanIntervalRef.current);
            scanIntervalRef.current = null;
        }

        if (activeStreamsRef.current.size > 0) {
            activeStreamsRef.current.forEach(s => stopMediaStreamTracks(s));
            activeStreamsRef.current.clear();
        }

        if (streamRef.current) {
            stopMediaStreamTracks(streamRef.current);
            streamRef.current = null;
        }

        if (videoRef.current) {
            try {
                if (videoRef.current.srcObject) {
                    const s = videoRef.current.srcObject as MediaStream;
                    stopMediaStreamTracks(s);
                    videoRef.current.srcObject = null;
                }
                videoRef.current.pause();
                videoRef.current.removeAttribute('src');
                videoRef.current.load();
            } catch (e) {}
        }

        if (isMountedRef.current) {
            setIsScanning(false);
            setTorchOn(false);
            setTorchAvailable(false);
        }
    }, [stopMediaStreamTracks]);

    // Ensure unmount always cleans up every active camera stream track
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            stopCamera();
        };
    }, [stopCamera]);

    // Toggle flashlight/torch if supported
    const toggleTorch = useCallback(async () => {
        if (!streamRef.current) return;
        const track = streamRef.current.getVideoTracks()[0];
        if (!track) return;
        try {
            const nextState = !torchOn;
            await (track as any).applyConstraints({
                advanced: [{ torch: nextState }]
            });
            setTorchOn(nextState);
        } catch (e) {
            console.warn("Torch toggle not supported:", e);
        }
    }, [torchOn]);

    // Multi-pipeline barcode reader on an HTMLCanvasElement
    const decodeCanvas = useCallback(async (canvas: HTMLCanvasElement): Promise<string | null> => {
        const width = canvas.width;
        const height = canvas.height;
        if (width <= 0 || height <= 0) return null;

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        const imgData = ctx.getImageData(0, 0, width, height);

        // PIPELINE 1: jsQR (Instant 1-2ms detection for QR codes)
        try {
            const qr = jsQR(imgData.data, width, height, {
                inversionAttempts: 'attemptBoth'
            });
            if (qr && qr.data && qr.data.trim().length > 0) {
                return qr.data.trim();
            }
        } catch (e) {}

        // PIPELINE 2: Native BarcodeDetector on canvas
        try {
            const detector = await getSafeBarcodeDetector();
            if (detector) {
                const barcodes = await detector.detect(canvas);
                if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                    return barcodes[0].rawValue.trim();
                }
            }
        } catch (e) {}

        // PIPELINE 3: ZXing BrowserDatamatrixCodeReader (for Data Matrix ECC200 codes)
        try {
            const dmReader = getBrowserDmReader();
            const res = await dmReader.decodeFromCanvas(canvas);
            if (res && res.getText() && res.getText().trim().length > 0) {
                return res.getText().trim();
            }
        } catch (e) {}

        // PIPELINE 4: ZXing BrowserQRCodeReader (uses proper HTMLCanvasElementLuminanceSource)
        try {
            const qrReader = getBrowserQrReader();
            const res = await qrReader.decodeFromCanvas(canvas);
            if (res && res.getText() && res.getText().trim().length > 0) {
                return res.getText().trim();
            }
        } catch (e) {}

        // PIPELINE 5: Invert colors and retry Data Matrix (handles dark background / inverted print)
        try {
            const invertedData = ctx.createImageData(width, height);
            for (let i = 0; i < imgData.data.length; i += 4) {
                invertedData.data[i] = 255 - imgData.data[i];
                invertedData.data[i + 1] = 255 - imgData.data[i + 1];
                invertedData.data[i + 2] = 255 - imgData.data[i + 2];
                invertedData.data[i + 3] = imgData.data[i + 3];
            }
            ctx.putImageData(invertedData, 0, 0);

            const dmReader = getBrowserDmReader();
            const invRes = await dmReader.decodeFromCanvas(canvas);
            if (invRes && invRes.getText() && invRes.getText().trim().length > 0) {
                return invRes.getText().trim();
            }
        } catch (e) {}

        return null;
    }, []);

    // Handles scanned text from camera or image upload
    const handleScannedResult = useCallback(async (rawText: string) => {
        if (!rawText) return;

        // 1. IMMEDIATELY TURN OFF THE CAMERA HARDWARE! NO WAITING!
        stopCamera();

        // 2. Play feedback chime
        playSuccessBeep();

        if (!isMountedRef.current) return;
        setStatus('verifying');
        setErrorMessage(null);

        // Clean any quotes or leading/trailing formatting
        const cleanText = rawText.trim().replace(/^["']|["']$/g, '');

        try {
            // Verify with server and obtain 3-minute cryptographic session token
            const result = await verifyBarcodeWithServer(cleanText);
            if (!isMountedRef.current) return;

            if (result.success) {
                setStatus('success');
                // Brief pause for visual confirmation then trigger onSuccess
                setTimeout(() => {
                    if (isMountedRef.current) {
                        onSuccess();
                    }
                }, 400);
            } else {
                setStatus('error');
                setErrorMessage(result.error || t.securityScanFailed);
                const computed = await sha256Hex(cleanText);
                if (isMountedRef.current) {
                    setDebugInfo(`Hash: ${computed.substring(0, 12)}... (Mismatch)`);
                }
            }
        } catch (e: any) {
            console.error("Verification error:", e);
            if (isMountedRef.current) {
                setStatus('error');
                setErrorMessage(t.securityScanFailed);
            }
        }
    }, [onSuccess, stopCamera, t]);

    // Start camera video stream and scan interval loop
    const startScanning = useCallback(async (deviceId?: string) => {
        stopCamera();
        const sessionId = scanSessionIdRef.current;

        if (!isMountedRef.current || !isOpenRef.current) return;
        setErrorMessage(null);
        setStatus('idle');
        setDebugInfo(null);

        try {
            // Enumerate camera devices for device switcher
            if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
                const allDevices = await navigator.mediaDevices.enumerateDevices();
                if (!isMountedRef.current || !isOpenRef.current || sessionId !== scanSessionIdRef.current) {
                    return;
                }
                const videoInputs = allDevices.filter(d => d.kind === 'videoinput');
                setCameraDevices(videoInputs);
            }

            // High resolution constraints with continuous autofocus like Google Lens
            const constraints: MediaStreamConstraints = {
                video: {
                    deviceId: deviceId ? { exact: deviceId } : undefined,
                    facingMode: deviceId ? undefined : { ideal: 'environment' },
                    width: { ideal: 1920, min: 640 },
                    height: { ideal: 1080, min: 480 },
                    // Continuous autofocus if supported
                    advanced: [
                        { focusMode: 'continuous' } as any,
                        { exposureMode: 'continuous' } as any
                    ]
                },
                audio: false
            };

            const stream = await navigator.mediaDevices.getUserMedia(constraints);

            // CRITICAL: If modal closed or unmounted while waiting for camera permission, stop tracks immediately!
            if (!isMountedRef.current || !isOpenRef.current || sessionId !== scanSessionIdRef.current) {
                stopMediaStreamTracks(stream);
                return;
            }

            activeStreamsRef.current.add(stream);
            streamRef.current = stream;

            // Check torch and autofocus capabilities
            const videoTrack = stream.getVideoTracks()[0];
            if (videoTrack) {
                try {
                    const capabilities = (videoTrack as any).getCapabilities ? (videoTrack as any).getCapabilities() : {};
                    if (capabilities.torch) {
                        setTorchAvailable(true);
                    }
                    if (capabilities.focusMode?.includes('continuous')) {
                        await (videoTrack as any).applyConstraints({
                            advanced: [{ focusMode: 'continuous' }]
                        }).catch(() => {});
                    }
                } catch (e) {}
            }

            if (!isMountedRef.current || !isOpenRef.current || sessionId !== scanSessionIdRef.current) {
                stopCamera();
                return;
            }

            if (videoRef.current) {
                videoRef.current.srcObject = stream;
                await videoRef.current.play().catch(() => {});
            }

            if (!isMountedRef.current || !isOpenRef.current || sessionId !== scanSessionIdRef.current) {
                stopCamera();
                return;
            }

            setIsScanning(true);
            isScanningActiveRef.current = true;

            // Offscreen canvas for frame extraction
            if (!canvasRef.current) {
                canvasRef.current = document.createElement('canvas');
            }
            const canvas = canvasRef.current;

            // Fast scanning interval (runs every 70ms for instantaneous Google-Lens-like detection)
            scanIntervalRef.current = setInterval(async () => {
                if (
                    !isScanningActiveRef.current ||
                    isProcessingFrameRef.current ||
                    !videoRef.current ||
                    !isMountedRef.current ||
                    !isOpenRef.current ||
                    sessionId !== scanSessionIdRef.current
                ) {
                    return;
                }

                const video = videoRef.current;
                if (video.readyState < video.HAVE_CURRENT_DATA) return;

                const videoWidth = video.videoWidth;
                const videoHeight = video.videoHeight;
                if (videoWidth === 0 || videoHeight === 0) return;

                isProcessingFrameRef.current = true;
                try {
                    // Priority Step 0: Direct GPU Hardware BarcodeDetector on video element
                    try {
                        const nativeDetector = await getSafeBarcodeDetector();
                        if (!isScanningActiveRef.current || sessionId !== scanSessionIdRef.current) return;
                        if (nativeDetector) {
                            const barcodes = await nativeDetector.detect(video);
                            if (!isScanningActiveRef.current || sessionId !== scanSessionIdRef.current) return;
                            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                                handleScannedResult(barcodes[0].rawValue);
                                return;
                            }
                        }
                    } catch (e) {}

                    // Pass 1: Scan full frame scaled to optimal detection size (max 900px)
                    const scale = Math.min(1, 900 / Math.max(videoWidth, videoHeight));
                    const targetW = Math.round(videoWidth * scale);
                    const targetH = Math.round(videoHeight * scale);

                    canvas.width = targetW;
                    canvas.height = targetH;
                    const ctx = canvas.getContext('2d', { willReadFrequently: true });
                    if (!ctx) return;
                    ctx.drawImage(video, 0, 0, targetW, targetH);

                    let detectedText = await decodeCanvas(canvas);
                    if (!isScanningActiveRef.current || sessionId !== scanSessionIdRef.current) return;
                    if (detectedText) {
                        handleScannedResult(detectedText);
                        return;
                    }

                    // Pass 2: High-density cropped center region (where the user aligns the barcode reticle)
                    const cropSize = Math.round(Math.min(videoWidth, videoHeight) * 0.65);
                    const cropX = Math.round((videoWidth - cropSize) / 2);
                    const cropY = Math.round((videoHeight - cropSize) / 2);

                    canvas.width = cropSize;
                    canvas.height = cropSize;
                    const cropCtx = canvas.getContext('2d', { willReadFrequently: true });
                    if (cropCtx) {
                        cropCtx.drawImage(video, cropX, cropY, cropSize, cropSize, 0, 0, cropSize, cropSize);
                        detectedText = await decodeCanvas(canvas);
                        if (!isScanningActiveRef.current || sessionId !== scanSessionIdRef.current) return;
                        if (detectedText) {
                            handleScannedResult(detectedText);
                            return;
                        }
                    }
                } finally {
                    isProcessingFrameRef.current = false;
                }
            }, 70);

        } catch (err: any) {
            console.error("Camera access error:", err);
            stopCamera();
            if (isMountedRef.current) {
                setStatus('error');
                setErrorMessage(t.securityScanCameraError);
            }
        }
    }, [decodeCanvas, handleScannedResult, stopCamera, stopMediaStreamTracks, t]);

    // Modal lifecycle: activate camera on open, shut off camera on close
    useEffect(() => {
        if (isOpen) {
            setStatus('idle');
            setErrorMessage(null);
            setDebugInfo(null);
            const timer = setTimeout(() => {
                startScanning();
            }, 100);
            return () => {
                clearTimeout(timer);
                stopCamera();
            };
        } else {
            stopCamera();
        }
    }, [isOpen, startScanning, stopCamera]);

    // Handle manual barcode image upload with multi-scale pipeline
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        stopCamera();
        setStatus('verifying');
        setErrorMessage(null);

        try {
            const imageUrl = URL.createObjectURL(file);
            const img = new Image();
            img.src = imageUrl;
            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
            });
            URL.revokeObjectURL(imageUrl);

            const origW = img.naturalWidth || img.width;
            const origH = img.naturalHeight || img.height;
            if (origW <= 0 || origH <= 0) throw new Error("Invalid image dimensions");

            let detectedText: string | null = null;

            // Pipeline Scale 1: Optimal standard 900px max dimension
            const scale1 = Math.min(1, 900 / Math.max(origW, origH));
            const c1 = document.createElement('canvas');
            c1.width = Math.round(origW * scale1);
            c1.height = Math.round(origH * scale1);
            const ctx1 = c1.getContext('2d', { willReadFrequently: true });
            ctx1?.drawImage(img, 0, 0, c1.width, c1.height);
            detectedText = await decodeCanvas(c1);

            // Pipeline Scale 2: Medium 600px max dimension (ideal for standard Data Matrix & QR grid)
            if (!detectedText) {
                const scale2 = Math.min(1, 600 / Math.max(origW, origH));
                const c2 = document.createElement('canvas');
                c2.width = Math.round(origW * scale2);
                c2.height = Math.round(origH * scale2);
                const ctx2 = c2.getContext('2d', { willReadFrequently: true });
                ctx2?.drawImage(img, 0, 0, c2.width, c2.height);
                detectedText = await decodeCanvas(c2);
            }

            // Pipeline Scale 3: Center 70% crop (if user took a photo with excess border margins)
            if (!detectedText) {
                const cropSize = Math.round(Math.min(origW, origH) * 0.7);
                const cropX = Math.round((origW - cropSize) / 2);
                const cropY = Math.round((origH - cropSize) / 2);
                const c3 = document.createElement('canvas');
                c3.width = Math.min(800, cropSize);
                c3.height = Math.min(800, cropSize);
                const ctx3 = c3.getContext('2d', { willReadFrequently: true });
                ctx3?.drawImage(img, cropX, cropY, cropSize, cropSize, 0, 0, c3.width, c3.height);
                detectedText = await decodeCanvas(c3);
            }

            // Pipeline Scale 4: Original dimensions (if smaller than 1400px)
            if (!detectedText && origW <= 1400 && origH <= 1400) {
                const c4 = document.createElement('canvas');
                c4.width = origW;
                c4.height = origH;
                const ctx4 = c4.getContext('2d', { willReadFrequently: true });
                ctx4?.drawImage(img, 0, 0);
                detectedText = await decodeCanvas(c4);
            }

            if (detectedText) {
                handleScannedResult(detectedText);
            } else {
                setStatus('error');
                setErrorMessage(t.securityScanFailed + " - Pastikan gambar Data Matrix atau QR Code jelas dan tidak buram.");
            }
        } catch (err: any) {
            console.error("Image decode error:", err);
            setStatus('error');
            setErrorMessage(t.securityScanFailed);
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    // Switch camera
    const handleSwitchCamera = () => {
        if (cameraDevices.length <= 1) return;
        const currentIndex = cameraDevices.findIndex(d => d.deviceId === selectedDeviceId);
        const nextIndex = (currentIndex + 1) % cameraDevices.length;
        const nextDevice = cameraDevices[nextIndex];
        setSelectedDeviceId(nextDevice.deviceId);
        startScanning(nextDevice.deviceId);
    };

    const handleCloseModal = () => {
        stopCamera();
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div 
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
        >
            <div className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col">
                
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800/80">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100 dark:border-indigo-900/50">
                            <Lock className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-900 dark:text-white text-base leading-tight">
                                {t.securityScanTitle}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                Pemindai Data Matrix & QR Code (Otomatis)
                            </p>
                        </div>
                    </div>
                    <button 
                        onClick={handleCloseModal}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title={t.securityScanClose}
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body / Camera Viewport */}
                <div className="p-6 flex flex-col items-center">
                    <p className="text-xs text-slate-600 dark:text-slate-300 text-center mb-4 leading-relaxed">
                        Arahkan kamera ke Barcode Data Matrix atau QR Code Anda. Kamera akan memindai secara instan dan langsung mati otomatis setelah terdeteksi.
                    </p>

                    {/* Scanner Frame */}
                    <div className="relative w-full aspect-square max-w-[280px] rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-800 shadow-inner flex items-center justify-center">
                        <video 
                            ref={videoRef} 
                            className="w-full h-full object-cover"
                            muted 
                            playsInline 
                            autoPlay 
                        />

                        {/* Scanner Overlay UI */}
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                            {/* Scanning Reticle Box */}
                            <div className={`w-48 h-48 border-2 rounded-xl transition-all duration-200 relative flex items-center justify-center ${
                                status === 'success' 
                                    ? 'border-emerald-500 bg-emerald-500/20 shadow-[0_0_40px_rgba(16,185,129,0.5)]' 
                                    : status === 'error'
                                    ? 'border-red-500 bg-red-500/10'
                                    : 'border-indigo-400/80 shadow-[0_0_20px_rgba(99,102,241,0.25)]'
                            }`}>
                                {/* Corner Accents */}
                                <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-indigo-500 rounded-tl-lg"></div>
                                <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-indigo-500 rounded-tr-lg"></div>
                                <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-indigo-500 rounded-bl-lg"></div>
                                <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-indigo-500 rounded-br-lg"></div>

                                {/* Animated Laser Line */}
                                {isScanning && status === 'idle' && (
                                    <div className="absolute left-2 right-2 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_12px_#22d3ee] animate-bounce"></div>
                                )}

                                {status === 'verifying' && (
                                    <div className="flex flex-col items-center gap-2 bg-slate-900/90 p-3 rounded-xl backdrop-blur-sm border border-slate-700 animate-scale-up">
                                        <div className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                                        <span className="text-[11px] text-indigo-300 font-semibold">{t.securityScanVerifying}</span>
                                    </div>
                                )}

                                {status === 'success' && (
                                    <div className="flex flex-col items-center gap-1.5 bg-emerald-950/90 p-4 rounded-xl backdrop-blur-sm border border-emerald-500 animate-scale-up">
                                        <CheckCircle2 className="w-9 h-9 text-emerald-400" />
                                        <span className="text-xs text-emerald-300 font-bold">{t.securityScanSuccess}</span>
                                        <span className="text-[10px] text-emerald-400/80">Kamera dimatikan</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Scanner Status Badge */}
                        <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-sm px-2.5 py-1 rounded-full border border-slate-700 flex items-center gap-1.5 pointer-events-none">
                            <span className={`w-2 h-2 rounded-full ${isScanning ? 'bg-emerald-500 animate-ping' : 'bg-slate-500'}`}></span>
                            <span className="text-[10px] text-slate-300 font-mono">
                                {isScanning ? "KAMERA AKTIF" : "KAMERA MATI"}
                            </span>
                        </div>

                        {/* Top Right Controls (Flashlight / Torch & Switch Camera) */}
                        <div className="absolute top-3 right-3 flex items-center gap-1.5">
                            {torchAvailable && isScanning && (
                                <button
                                    onClick={toggleTorch}
                                    type="button"
                                    className={`p-2 rounded-xl backdrop-blur-sm border transition-colors shadow-md cursor-pointer ${
                                        torchOn 
                                            ? 'bg-amber-400 text-slate-950 border-amber-300' 
                                            : 'bg-slate-900/80 hover:bg-slate-800 text-slate-200 border-slate-700'
                                    }`}
                                    title="Senter Kamera"
                                >
                                    {torchOn ? <ZapOff className="w-4 h-4" /> : <Flashlight className="w-4 h-4" />}
                                </button>
                            )}

                            {cameraDevices.length > 1 && isScanning && (
                                <button
                                    onClick={handleSwitchCamera}
                                    type="button"
                                    className="bg-slate-900/80 hover:bg-slate-800 text-slate-200 p-2 rounded-xl backdrop-blur-sm border border-slate-700 transition-colors shadow-md cursor-pointer"
                                    title={t.securityScanSwitchCamera}
                                >
                                    <RefreshCw className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Status Feedback */}
                    <div className="min-h-12 w-full mt-4 flex flex-col items-center justify-center text-center">
                        {status === 'error' && (
                            <div className="space-y-2 w-full">
                                <div className="flex items-center gap-2 text-xs font-semibold text-red-500 bg-red-50 dark:bg-red-950/40 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/50 w-full justify-center">
                                    <AlertCircle className="w-4 h-4 shrink-0" />
                                    <span>{errorMessage || t.securityScanFailed}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => startScanning()}
                                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
                                >
                                    Nyalakan Kamera & Coba Lagi
                                </button>
                            </div>
                        )}
                        {status === 'success' && (
                            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900/50 w-full justify-center">
                                <ShieldCheck className="w-4 h-4 shrink-0" />
                                <span>{t.securityScanSuccess}</span>
                            </div>
                        )}
                        {status === 'idle' && (
                            <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                {t.securityScanInstructions}
                            </p>
                        )}
                        {debugInfo && (
                            <span className="text-[10px] text-slate-400 font-mono mt-1">
                                {debugInfo}
                            </span>
                        )}
                    </div>

                    {/* Action Bar: Upload File Only */}
                    <div className="w-full pt-3 mt-1 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-center">
                        <input 
                            type="file" 
                            ref={fileInputRef} 
                            onChange={handleFileUpload} 
                            accept="image/*" 
                            className="hidden" 
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1.5 py-1.5 px-3 rounded-lg hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer border border-indigo-200 dark:border-indigo-900/50"
                        >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{t.securityScanUploadFile}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SecurityScannerModal;
