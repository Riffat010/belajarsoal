import React, { useState, useEffect, useMemo } from 'react';
import { UserData, Question } from '../types';
import MathJaxComponent from './MathJaxComponent';
import LatexTableRenderer from './LatexTableRenderer';
import { gradeHandwrittenAnswer, gradeEssayAnswer, svgToPngBase64 } from '../services/geminiService';
import { compileTikzToPngDataUrl, extractEmbeddedTikz, hasTikzEnvironment } from '../services/latexExportService';
import { buildExamJsonString, copyTextToClipboard } from '../services/autoSaveService';
import { 
    CheckCircle2, 
    XCircle, 
    Clock, 
    HelpCircle, 
    Search, 
    Award, 
    BookOpen, 
    ChevronDown, 
    ChevronUp, 
    RefreshCw, 
    User, 
    ArrowRight, 
    TrendingUp, 
    AlertTriangle,
    Eye,
    EyeOff,
    Send,
    Sparkles,
    Check,
    Copy,
    Lightbulb
} from 'lucide-react';
import { useLanguage, LanguageToggle } from '../contexts/LanguageContext';

interface ResultScreenProps {
    userData: UserData;
    questions: Question[];
    answers: (string | null)[];
    timers?: number[]; // Menampung data timer per soal
    error: string | null;
    onRetake: () => void;
    mode: 'ielts' | 'freestyle';
    engine?: 'nvidia' | 'gemini';
}

// Tipe data untuk hasil grading per soal
interface QuestionResult {
    score: number;
    isCorrect: boolean;
    feedback: string;
    mistakeAnalysis: string; // Analisis spesifik kenapa salah
    status: 'loading' | 'done' | 'error';
}

const ResultScreen: React.FC<ResultScreenProps> = ({
    userData, questions, answers, timers = [], onRetake, mode, engine
}) => {
    const { language, t } = useLanguage();
    const [finalScore, setFinalScore] = useState<number | null>(null);
    const [gradingResults, setGradingResults] = useState<Record<number, QuestionResult>>({});
    
    // State untuk pencarian & tab filter
    const [searchQuery, setSearchQuery] = useState("");
    const [activeFilter, setActiveFilter] = useState<'all' | 'correct' | 'incorrect'>('all');
    const [isJsonCopied, setIsJsonCopied] = useState(false);
    
    // State untuk accordion pembahasan (menyimpan status buka/tutup per index soal)
    const [expandedExplanations, setExpandedExplanations] = useState<Record<number, boolean>>({});

    // Area Konsultasi Hasil (AI Interactive Chat) States
    const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'model'; parts: { text: string }[] }[]>([]);
    const [chatInput, setChatInput] = useState("");
    const [isAiSending, setIsAiSending] = useState(false);
    const [aiInitiated, setAiInitiated] = useState(false);
    const [compiledTikzMap, setCompiledTikzMap] = useState<Record<string, string>>({});

    useEffect(() => {
        let cancelled = false;
        const codesToCompile = new Set<string>();
        for (const q of questions) {
            const hasNonTikzDiagram = !!(q.diagram && q.diagram !== 'null' && !hasTikzEnvironment(q.diagram));
            if (!hasNonTikzDiagram) {
                if (q.tikzCode && hasTikzEnvironment(q.tikzCode)) {
                    codesToCompile.add(q.tikzCode);
                } else if (q.diagram && hasTikzEnvironment(q.diagram)) {
                    codesToCompile.add(q.diagram);
                } else if (q.question && hasTikzEnvironment(q.question)) {
                    const ext = extractEmbeddedTikz(q.question).tikzCode;
                    if (ext) codesToCompile.add(ext);
                }
            }
            if (q.referenceContent && (q.referenceType === 'diagram' || q.referenceType === 'image') && hasTikzEnvironment(q.referenceContent)) {
                codesToCompile.add(q.referenceContent);
            }
        }

        codesToCompile.forEach((code) => {
            compileTikzToPngDataUrl(code, svgToPngBase64).then((png) => {
                if (!cancelled && png) {
                    setCompiledTikzMap(prev => (prev[code] === png ? prev : { ...prev, [code]: png }));
                }
            }).catch(() => {});
        });

        return () => {
            cancelled = true;
        };
    }, [questions]);

    // Hitung berapa yang masih loading
    const loadingCount = Object.values(gradingResults).filter(r => r.status === 'loading').length;

    // Inisiasi Konsultasi AI secara Otomatis saat semua penilaian selesai
    const initiateConsultation = async () => {
        if (aiInitiated) return;
        setAiInitiated(true);
        setIsAiSending(true);

        try {
            // Evaluasi Profile Kompilasi
            const score = finalScore !== null ? finalScore : 0;
            let badgeText = "Perlu Latihan Ekstra";
            if (score >= 85) badgeText = "Sangat Baik (A)";
            else if (score >= 70) badgeText = "Baik (B)";
            else if (score >= 55) badgeText = "Cukup Baik (C)";

            // Build total context summary
            let text = `NAMA SISWA: ${userData.name}\n`;
            text += `TINGKAT KELAS: ${userData.level}\n`;
            text += `SKOR AKHIR: ${score}/100\n`;
            text += `PREDIKAT: ${badgeText}\n`;
            text += `METODE GRADASI: ${mode === 'ielts' ? 'Kriteria Standar IELTS' : 'Freestyle'}\n\n`;
            
            text += `--- DAFTAR PERTANYAAN, JAWABAN SISWA, DAN HASIL KOREKSI ---\n`;
            questions.forEach((q, idx) => {
                const timer = timers[idx] || 0;
                const res = gradingResults[idx];
                const ans = answers[idx] || "Tidak dijawab";
                const isMc = q.type === 'multiple-choice';
                
                text += `Soal No. ${idx + 1}:\n`;
                text += `Tipe: ${isMc ? 'Pilihan Ganda' : 'Esai'}\n`;
                text += `Indikator: ${q.indicator || 'Umum'}\n`;
                text += `Tingkat Kognitif: ${q.cognitiveLevel || 'C3'}\n`;
                text += `Pertanyaan: ${q.question}\n`;
                if (isMc && q.choices) {
                    text += `Opsi Pilihan: ${q.choices.map((c, i) => `${String.fromCharCode(65 + i)}. ${c}`).join(' | ')}\n`;
                }
                text += `Kunci Jawaban Benar: ${q.correctAnswer}\n`;
                text += `Jawaban Siswa: ${ans}\n`;
                text += `Durasi Pengerjaan: ${timer} detik\n`;
                if (res) {
                    text += `Status Penilaian: ${res.isCorrect ? 'BENAR' : 'SALAH'}\n`;
                    text += `Skor per Soal: ${res.score}\n`;
                    text += `Feedback/Mistake Analysis: ${res.mistakeAnalysis || res.feedback || 'N/A'}\n`;
                }
                text += `----------------------------------------\n\n`;
            });

            const welcomePrompt = `Anda adalah AI Konsultan Hasil Ujian (Gemini 2.5 Flash) untuk aplikasi ujian sekolah pintar.
Tugas utama Anda adalah menganalisis hasil pengerjaan ujian siswa ${userData.name}, lalu memberikan evaluasi awal pembuka yang memotivasi, detail, bersahabat, edukatif, dan taktis tentang bab mana yang sudah dikuasai dan indikator spesifik mana yang harus ditingkatkan agar mencapai skor sempurna 100/100 pada ujian berikutnya.

Berikut adalah data hasil ujian lengkap siswa untuk Anda pahami (in-context):
${text}

Sapa siswa hangat sesuai nama mereka ("Halo ${userData.name}!"). Berikan ulasan/analisis awal yang tersusun rapi menggunakan format Markdown (heading, list, atau bullet poin, dan bold kata kunci). Sampaikan juga bahwa mereka bebas bertanya apa saja mengenai soal mana pun! Jauhkan kalimat yang berbau sistem koding, murni jelaskan secara akademis dan pedagogis. Jawab selalu dalam Bahasa Indonesia.`;

            const response = await fetch("/api/gemini/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ prompt: welcomePrompt })
            });

            if (!response.ok) throw new Error("Gagal terhubung ke AI Konsultan.");
            const data = await response.json();
            const welcomeText = data.choices?.[0]?.message?.content || "";

            setChatHistory([
                { role: 'model', parts: [{ text: welcomeText }] }
            ]);
        } catch (err) {
            console.error("Gagal inisialisasi AI Konsultan:", err);
            setChatHistory([
                { 
                    role: 'model', 
                    parts: [{ text: `Halo **${userData.name}**, saya asisten AI Konsultan Hasil Ujianmu! Maaf terjadi kendala koneksi saat menganalisis datamu. Namun tenang saja, saya siap berkonsultasi mengenai materi atau soal mana pun sekarang. Tuliskan pertanyaanmu di kotak di bawah ya!` }] 
                }
            ]);
        } finally {
            setIsAiSending(false);
        }
    };

    // Auto trigger inisiasi konsultasi AI saat halaman selesai grading
    useEffect(() => {
        if (loadingCount === 0 && finalScore !== null && !aiInitiated) {
            initiateConsultation();
        }
    }, [loadingCount, finalScore, aiInitiated]);

    // Kirim pesan konsultasi kustom
    const handleSendChatMessage = async (presetText?: string) => {
        const textToSubmit = presetText || chatInput;
        if (!textToSubmit.trim() || isAiSending) return;

        // Ambil riwayat chat terbaru
        const updatedHistory: { role: 'user' | 'model'; parts: { text: string }[] }[] = [
            ...chatHistory,
            { role: 'user', parts: [{ text: textToSubmit }] }
        ];

        setChatHistory(updatedHistory);
        if (!presetText) {
            setChatInput("");
        }
        setIsAiSending(true);

        try {
            // Build Context Payload
            const score = finalScore !== null ? finalScore : 0;
            let badgeText = "Perlu Latihan Ekstra";
            if (score >= 85) badgeText = "Sangat Baik (A)";
            else if (score >= 70) badgeText = "Baik (B)";
            else if (score >= 55) badgeText = "Cukup Baik (C)";

            let contextPayload = `NAMA SISWA: ${userData.name}\n`;
            contextPayload += `TINGKAT KELAS: ${userData.level}\n`;
            contextPayload += `SKOR AKHIR: ${score}/100\n`;
            contextPayload += `PREDIKAT: ${badgeText}\n`;
            contextPayload += `METODE GRADASI: ${mode === 'ielts' ? 'Kriteria Standar IELTS' : 'Freestyle'}\n\n`;
            
            contextPayload += `--- DAFTAR PERTANYAAN, JAWABAN SISWA, DAN HASIL KOREKSI ---\n`;
            questions.forEach((q, idx) => {
                const timer = timers[idx] || 0;
                const res = gradingResults[idx];
                const ans = answers[idx] || "Tidak dijawab";
                const isMc = q.type === 'multiple-choice';
                
                contextPayload += `Soal No. ${idx + 1}:\n`;
                contextPayload += `Tipe: ${isMc ? 'Pilihan Ganda' : 'Esai'}\n`;
                contextPayload += `Indikator: ${q.indicator || 'Umum'}\n`;
                contextPayload += `Tingkat Kognitif: ${q.cognitiveLevel || 'C3'}\n`;
                contextPayload += `Pertanyaan: ${q.question}\n`;
                if (isMc && q.choices) {
                    contextPayload += `Opsi Pilihan: ${q.choices.map((c, i) => `${String.fromCharCode(65 + i)}. ${c}`).join(' | ')}\n`;
                }
                contextPayload += `Kunci Jawaban Benar: ${q.correctAnswer}\n`;
                contextPayload += `Jawaban Siswa: ${ans}\n`;
                contextPayload += `Durasi Pengerjaan: ${timer} detik\n`;
                if (res) {
                    contextPayload += `Status Penilaian: ${res.isCorrect ? 'BENAR' : 'SALAH'}\n`;
                    contextPayload += `Skor per Soal: ${res.score}\n`;
                    contextPayload += `Feedback/Mistake Analysis: ${res.mistakeAnalysis || res.feedback || 'N/A'}\n`;
                }
                contextPayload += `----------------------------------------\n\n`;
            });

            const promptWithSystemInstruction = `Anda adalah AI Konsultan Hasil Ujian (Gemini 3.5 Flash).
Rujuklah data riwayat pengerjaan siswa berikut guna menjawab pertanyaan kelanjutan siswa:
${contextPayload}

Aturan pengerjaan:
1. Jaga kepribadian sebagai AI Konsultan Hasil Ujian yang pintar, hangat, berdedikasi tinggi demi kesuksesan akademis siswa.
2. Jawab pertanyaan siswa dengan mengacu pada hasil ujian, soal nomor tertentu, durasi pengerjaan, bab/materi, atau indikator yang mereka singgung.
3. Jawablah selalu dalam Bahasa Indonesia dengan format visual yang indah (bullet-points, bullet-ringkas, teks tebal, pemisah yang jelas).
4. Jangan ragu memodelkan langkah penyelesaian matematika/sains dengan LaTeX ($...$ atau $$...$$) jika relevan agar terlihat sangat jernih!

Pertanyaan siswa: "${textToSubmit}"`;

            // Formulate messages array (Gemini format: role the model is 'model', user is 'user')
            const formattedHistory = updatedHistory.map(msg => ({
                role: msg.role,
                parts: msg.parts.map(p => ({ text: p.text }))
            }));

            // Replace user's last message text with system prompt wrapped context to preserve multi-turn memory properly
            const lastMsg = formattedHistory[formattedHistory.length - 1];
            if (lastMsg) {
                lastMsg.parts = [{ text: promptWithSystemInstruction }];
            }

            const response = await fetch("/api/gemini/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messages: formattedHistory })
            });

            if (!response.ok) throw new Error("Koneksi gagal.");
            const data = await response.json();
            const aiText = data.choices?.[0]?.message?.content || "";

            setChatHistory(prev => [
                ...prev,
                { role: 'model', parts: [{ text: aiText }] }
            ]);

        } catch (err) {
            console.error("Gagal mengirim pertanyaan ke AI Konsultan:", err);
            setChatHistory(prev => [
                ...prev,
                { role: 'model', parts: [{ text: "Maaf, koneksi saya sedang terputus sejenak. Silakan kirimkan pertanyaan Anda kembali dalam beberapa detik!" }] }
            ]);
        } finally {
            setIsAiSending(false);
        }
    };

    // Inisialisasi grading & auto-evaluasi
    useEffect(() => {
        const initialResults: Record<number, QuestionResult> = {};
        
        questions.forEach((q, i) => {
            const ans = answers[i];
            
            // 1. Pilihan Ganda (Instant Grading)
            if (q.type === 'multiple-choice') {
                const correctText = q.correctAnswer?.trim() || "";
                let isCorrect = ans === q.correctAnswer;
                
                if (!isCorrect && q.choices) {
                    const chosenIdx = q.choices.indexOf(ans || '');
                    if (chosenIdx !== -1) {
                        const letterUpper = String.fromCharCode(65 + chosenIdx);
                        const letterLower = String.fromCharCode(97 + chosenIdx);
                        if (correctText === letterUpper || correctText === letterLower || correctText === String(chosenIdx)) {
                            isCorrect = true;
                        }
                    }
                    const correctIdxByLetter = ["A", "B", "C", "D", "E"].indexOf(correctText.toUpperCase());
                    if (correctIdxByLetter !== -1 && q.choices[correctIdxByLetter] === ans) {
                        isCorrect = true;
                    }
                    const correctIdxByLetterLower = ["a", "b", "c", "d", "e"].indexOf(correctText.toLowerCase());
                    if (correctIdxByLetterLower !== -1 && q.choices[correctIdxByLetterLower] === ans) {
                        isCorrect = true;
                    }
                }

                let displayCorrectAnswer = correctText;
                if (q.choices) {
                    const idx = ["A", "B", "C", "D", "E"].indexOf(correctText.toUpperCase());
                    if (idx !== -1 && q.choices[idx]) {
                        displayCorrectAnswer = `${String.fromCharCode(97 + idx)}. ${q.choices[idx]}`;
                    } else {
                        const idxLower = ["a", "b", "c", "d", "e"].indexOf(correctText.toLowerCase());
                        if (idxLower !== -1 && q.choices[idxLower]) {
                            displayCorrectAnswer = `${String.fromCharCode(97 + idxLower)}. ${q.choices[idxLower]}`;
                        } else {
                            const idxNum = parseInt(correctText, 10);
                            if (!isNaN(idxNum) && q.choices[idxNum]) {
                                displayCorrectAnswer = `${String.fromCharCode(97 + idxNum)}. ${q.choices[idxNum]}`;
                            }
                        }
                    }
                }

                initialResults[i] = {
                    score: isCorrect ? 100 : 0,
                    isCorrect: isCorrect,
                    feedback: isCorrect ? "Jawaban Tepat." : "Jawaban Kurang Tepat.",
                    mistakeAnalysis: isCorrect 
                        ? "" 
                        : `Anda memilih opsi yang belum tepat. Jawaban yang benar adalah: ${displayCorrectAnswer}.`,
                    status: 'done'
                };
            } 
            // 2. Esai / Canvas (Initial Loading State)
            else {
                // Jika kosong
                if (!ans || ans.trim() === '') {
                    initialResults[i] = {
                        score: 0,
                        isCorrect: false,
                        feedback: "Tidak ada jawaban.",
                        mistakeAnalysis: "Anda tidak memberikan jawaban untuk soal esai/gambar ini.",
                        status: 'done'
                    };
                } else {
                    initialResults[i] = {
                        score: 0, 
                        isCorrect: false,
                        feedback: "",
                        mistakeAnalysis: "",
                        status: 'loading'
                    };
                }
            }
        });

        // Set initial state
        setGradingResults(initialResults);

        // Secara default, set accordion pembahasan terbuka untuk yang "salah" (setelah grading selesai)
        // Kita tangani di baris rendering atau useEffect pembantu.

        // Trigger Async Grading untuk Esai/Canvas
        questions.forEach((q, i) => {
            if (q.type !== 'multiple-choice') {
                const ans = answers[i];
                if (ans && ans.trim() !== '') {
                    const isImage = ans.startsWith('data:image');
                    const gradingPromise = isImage 
                        ? gradeHandwrittenAnswer(ans, q.question, q.explanation || "", language, q.correctAnswer)
                        : gradeEssayAnswer(ans, q.question, q.explanation || "", engine, language);

                    gradingPromise.then(result => {
                        setGradingResults(prev => {
                            const nextState = {
                                ...prev,
                                [i]: {
                                    score: result.score,
                                    isCorrect: result.isCorrect,
                                    feedback: result.feedback,
                                    mistakeAnalysis: result.mistakeAnalysis,
                                    status: 'done' as const
                                }
                            };
                            // Auto-expand jika salah
                            if (!result.isCorrect) {
                                setExpandedExplanations(prevExp => ({ ...prevExp, [i]: true }));
                            }
                            return nextState;
                        });
                    }).catch(() => {
                        setGradingResults(prev => ({
                            ...prev,
                            [i]: {
                                score: 0,
                                isCorrect: false,
                                feedback: "Gagal menilai.",
                                mistakeAnalysis: "Gagal terhubung dengan layanan penilaian pintar AI.",
                                status: 'error'
                            }
                        }));
                    });
                }
            } else {
                // Pilihan ganda: auto-expand jika salah
                const defaultResult = initialResults[i];
                if (defaultResult && !defaultResult.isCorrect) {
                    setExpandedExplanations(prevExp => ({ ...prevExp, [i]: true }));
                }
            }
        });

    }, [questions, answers, mode, engine]);

    // Kalkulasi Skor Akhir
    useEffect(() => {
        const resultsArray = Object.values(gradingResults);
        let totalScore = 0;
        
        resultsArray.forEach(r => {
             totalScore += r.score;
        });

        if (questions.length > 0) {
            setFinalScore(Math.round(totalScore / questions.length));
        }
    }, [gradingResults, questions.length]);

    // Kalkulasi Statistik Tambahan
    const statsSummary = useMemo(() => {
        const total = questions.length;
        let correct = 0;
        let incorrect = 0;
        let unanswered = 0;

        questions.forEach((_, i) => {
            const ans = answers[i];
            const result = gradingResults[i];
            
            if (!ans || ans.trim() === '') {
                unanswered++;
            }
            
            if (result && result.status === 'done') {
                if (result.isCorrect) {
                    correct++;
                } else {
                    incorrect++;
                }
            }
        });

        // Durasi Waktu
        const totalSeconds = timers.reduce((acc, curr) => acc + (curr || 0), 0);
        const formatTime = (secs: number) => {
            if (secs <= 0) return '0d';
            const hours = Math.floor(secs / 3600);
            const mins = Math.floor((secs % 3600) / 60);
            const remainingSecs = secs % 60;
            
            if (hours > 0) {
                return `${hours}j ${mins}m ${remainingSecs}d`;
            }
            if (mins > 0) {
                return `${mins}m ${remainingSecs}d`;
            }
            return `${remainingSecs} detik`;
        };

        const avgSecondsPerQ = total > 0 ? Math.round(totalSeconds / total) : 0;

        return {
            total,
            correct,
            incorrect,
            unanswered,
            totalDurationText: formatTime(totalSeconds),
            avgPaceText: avgSecondsPerQ > 0 ? `${avgSecondsPerQ} d/soal` : '0d/soal',
            accuracyRate: total > 0 ? Math.round((correct / total) * 100) : 0
        };
    }, [questions, answers, gradingResults, timers]);

    // Hitung statistik per Kategori/Materi secara dinamis
    const categoryStats = useMemo(() => {
        const categories: Record<string, { total: number; correct: number; totalScore: number }> = {};
        
        questions.forEach((q, i) => {
            const categoryName = q.category || "Umum";
            const result = gradingResults[i];
            const isFinished = result && result.status === 'done';
            const isCorrect = result?.isCorrect || false;
            const score = result?.score || 0;

            if (!categories[categoryName]) {
                categories[categoryName] = { total: 0, correct: 0, totalScore: 0 };
            }
            
            categories[categoryName].total++;
            if (isFinished) {
                if (isCorrect) {
                    categories[categoryName].correct++;
                }
                categories[categoryName].totalScore += score;
            }
        });

        return Object.entries(categories).map(([name, data]) => {
            const avgScore = data.total > 0 ? Math.round(data.totalScore / data.total) : 0;
            return {
                name,
                total: data.total,
                correct: data.correct,
                avgScore
            };
        });
    }, [questions, gradingResults]);

    // Mengambil komentar evaluasi & warna visual berdasarkan skor akhir
    const evaluationProfile = useMemo(() => {
        const score = finalScore !== null ? finalScore : 0;
        const isEn = language === 'en';
        if (score >= 85) {
            return {
                badge: isEn ? "Excellent (A)" : "Sangat Baik (A)",
                description: isEn
                    ? "Outstanding! Your grasp of the subject material is comprehensive and profound. You articulated both quantitative concepts and theoretical analysis with high precision."
                    : "Luar biasa! Penguasaan materi Anda sangat mantap dan mendalam. Anda dapat menguraikan konsep eksakta maupun analisis teori dengan presisi tinggi.",
                colorClass: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800",
                textColor: "text-emerald-600 dark:text-emerald-400",
                iconColor: "emerald"
            };
        } else if (score >= 70) {
            return {
                badge: isEn ? "Good (B)" : "Baik (B)",
                description: isEn
                    ? "Great job! Your subject mastery is above average. There are still a few minor essay details or formula derivations that can be further sharpened."
                    : "Kerja yang bagus! Penguasaan materi Anda berada di atas rata-rata. Masih terdapat beberapa detail pengerjaan esai atau analisis rumus yang perlu ditajamkan kembali.",
                colorClass: "bg-teal-50 text-teal-800 dark:bg-teal-950/30 dark:text-teal-400 border-teal-200 dark:border-teal-800",
                textColor: "text-teal-600 dark:text-teal-400",
                iconColor: "teal"
            };
        } else if (score >= 55) {
            return {
                badge: isEn ? "Satisfactory (C)" : "Cukup Baik (C)",
                description: isEn
                    ? "Adequate foundational understanding. Some conceptual gaps or calculation slips were detected. Please review the detailed explanations below."
                    : "Pemahaman dasar yang cukup memadai. Masih ada beberapa miskonsepsi teoretis maupun ketidaktelitian hitungan yang terdeteksi. Silakan pelajari bagian analisis kesalahan di bawah.",
                colorClass: "bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-400 border-amber-200 dark:border-amber-800",
                textColor: "text-amber-600 dark:text-amber-400",
                iconColor: "amber"
            };
        } else {
            return {
                badge: isEn ? "Needs Practice (D)" : "Perlu Latihan Ekstra (D)",
                description: isEn
                    ? "Core subject concepts require further focused attention. Keep practicing; review our comprehensive interactive breakdown below to solidify your knowledge."
                    : "Konsep dasar materi masih memerlukan perhatian lebih dalam. Jangan lelah mencoba; baca kembali pembahasan lengkap interaktif kami di bawah untuk memperkokoh fondasi ilmu Anda.",
                colorClass: "bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-400 border-rose-200 dark:border-rose-800",
                textColor: "text-rose-600 dark:text-rose-400",
                iconColor: "rose"
            };
        }
    }, [finalScore, language]);

    // Data pertanyaan yang difilter dan dicari
    const filteredQuestions = useMemo(() => {
        return questions
            .map((q, originalIndex) => ({ q, originalIndex }))
            .filter(({ q, originalIndex }) => {
                const result = gradingResults[originalIndex];
                const isCorrect = result?.isCorrect;
                
                // 1. Filter Tab
                if (activeFilter === 'correct') {
                    if (!result || result.status !== 'done' || !isCorrect) return false;
                }
                if (activeFilter === 'incorrect') {
                    // Masukkan juga yang belum dinilai (salah / kurang tepat)
                    if (result && result.status === 'done' && isCorrect) return false;
                }
                
                // 2. Filter Search Query
                if (searchQuery.trim() !== "") {
                    const query = searchQuery.toLowerCase();
                    const questionText = q.question.toLowerCase();
                    const indicatorText = (q.indicator || "").toLowerCase();
                    const categoryText = (q.category || "").toLowerCase();
                    const choiceText = (q.choices || []).join(" ").toLowerCase();
                    return questionText.includes(query) || indicatorText.includes(query) || categoryText.includes(query) || choiceText.includes(query);
                }
                
                return true;
            });
    }, [questions, gradingResults, activeFilter, searchQuery]);

    // Helper untuk toggle accordion individu
    const toggleExplanation = (index: number) => {
        setExpandedExplanations(prev => ({
            ...prev,
            [index]: !prev[index]
        }));
    };

    // Helper untuk buka/tutup semua accordion pembahasan
    const toggleAllExplanations = (open: boolean) => {
        const nextState: Record<number, boolean> = {};
        questions.forEach((_, i) => {
            nextState[i] = open;
        });
        setExpandedExplanations(nextState);
    };

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-900 py-10 px-4 md:px-8">
            <div className="max-w-5xl mx-auto">
                
                {/* 1. Header & Identity Card */}
                <header className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <span className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wider rounded bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300">
                                {t.reportBadge}
                            </span>
                            <span className="text-slate-400 text-sm">
                                {t.completedOn(new Date().toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', { day: 'numeric', month: 'long', year: 'numeric' }))}
                            </span>
                        </div>
                        <h1 className="text-3xl font-black text-slate-950 dark:text-white tracking-tight">{t.resultTitle}</h1>
                    </div>
                    <div className="flex items-center gap-3">
                        <LanguageToggle />
                        <button
                            type="button"
                            onClick={async () => {
                                const jsonStr = buildExamJsonString(questions);
                                const copied = await copyTextToClipboard(jsonStr);
                                if (copied) {
                                    setIsJsonCopied(true);
                                    setTimeout(() => setIsJsonCopied(false), 2000);
                                }
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
                            title={language === 'en' ? 'Copy Exam JSON' : 'Salin JSON Soal'}
                        >
                            {isJsonCopied ? (
                                <>
                                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                    <span>{language === 'en' ? 'Copied!' : 'Tersalin!'}</span>
                                </>
                            ) : (
                                <>
                                    <Copy className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                    <span>{language === 'en' ? 'Copy JSON' : 'Salin JSON'}</span>
                                </>
                            )}
                        </button>
                        <button
                            onClick={onRetake}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-sm transition-all"
                        >
                            <RefreshCw className="w-4 h-4" />
                            <span>{t.retakeExamButton}</span>
                        </button>
                    </div>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-8">
                    
                    {/* 2. Primary Score Card (Dial/Indicator) */}
                    <section className="lg:col-span-5 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700/80 p-6 flex flex-col justify-between">
                        <div>
                            {/* Profile Header */}
                            <div className="flex items-center gap-4 mb-6 border-b border-slate-100 dark:border-slate-700/60 pb-4">
                                <div className="relative">
                                    {userData.photo ? (
                                        <img 
                                            src={userData.photo} 
                                            alt={userData.name || 'Siswa'} 
                                            className="w-14 h-14 rounded-full object-cover ring-2 ring-slate-100 dark:ring-slate-700" 
                                        />
                                    ) : (
                                        <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white ring-2 ring-slate-100 dark:ring-slate-700 shadow-inner">
                                            <User className="w-7 h-7 text-white" />
                                        </div>
                                    )}
                                    <span className="absolute bottom-0 right-0 w-4.5 h-4.5 bg-emerald-500 border-2 border-white dark:border-slate-800 rounded-full flex items-center justify-center text-white font-bold"><Check className="w-2.5 h-2.5 stroke-[3]" /></span>
                                </div>
                                <div>
                                    <h3 className="font-bold text-slate-900 dark:text-white leading-snug">{userData.name || 'Siswa'}</h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5 mt-0.5">
                                        <User className="w-3.5 h-3.5" /> {userData.level}
                                    </p>
                                </div>
                            </div>

                            {/* Circular/Visual Grade block */}
                            <div className="flex flex-col items-center py-4">
                                <div className="relative flex items-center justify-center">
                                    {/* Semi-donut styling via CSS gradient */}
                                    <div className="w-36 h-36 rounded-full border-10 border-slate-100 dark:border-slate-700 flex flex-col items-center justify-center">
                                        {finalScore !== null ? (
                                            <>
                                                <span className={`text-5xl font-black tracking-tight ${evaluationProfile.textColor} ${loadingCount > 0 ? 'animate-pulse' : ''}`}>
                                                    {finalScore}
                                                </span>
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">{t.finalScoreLabel}</span>
                                            </>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <RefreshCw className="w-5 h-5 animate-spin text-slate-400" />
                                                <span className="text-xs font-semibold text-slate-500">{t.calculatingScore}</span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Dynamic Rating Badge */}
                                <div className="mt-5 text-center">
                                    <span className={`inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-bold border ${evaluationProfile.colorClass}`}>
                                        <Award className="w-3.5 h-3.5 mr-1.5" />
                                        {evaluationProfile.badge}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Motivational Summary Text */}
                        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700/60">
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed italic">
                                "{evaluationProfile.description}"
                            </p>
                        </div>
                    </section>

                    {/* 3. Stats Summary (Bento-Grid Tiles) */}
                    <section className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
                        
                        {/* Tile 1: Accuracy Rate */}
                        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-sm flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Akurasi Soal</span>
                                <TrendingUp className="w-4 h-4 text-indigo-500" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">{statsSummary.accuracyRate}%</h4>
                                <p className="text-[11px] text-slate-500 mt-1">Ketepatan analisis jawaban</p>
                            </div>
                        </div>

                        {/* Tile 2: Elapsed Time */}
                        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-sm flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Durasi Ujian</span>
                                <Clock className="w-4 h-4 text-emerald-500" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">{statsSummary.totalDurationText}</h4>
                                <p className="text-[11px] text-slate-500 mt-1">Total waktu penyelesaian</p>
                            </div>
                        </div>

                        {/* Tile 3: Pace (Speed) */}
                        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-sm flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Rata-rata Pace</span>
                                <RefreshCw className="w-4 h-4 text-amber-500" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">{statsSummary.avgPaceText}</h4>
                                <p className="text-[11px] text-slate-500 mt-1">Kecepatan per butir soal</p>
                            </div>
                        </div>

                        {/* Tile 4: Correct Count */}
                        <div className="bg-emerald-50/50 dark:bg-emerald-950/10 p-5 rounded-2xl border border-emerald-100 dark:border-emerald-800/40 shadow-sm flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">Benar</span>
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tracking-tight">{statsSummary.correct} <span className="text-xs font-medium text-slate-400">/{statsSummary.total}</span></h4>
                                <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 mt-1">Telah sesuai indikator</p>
                            </div>
                        </div>

                        {/* Tile 5: Incorrect Count */}
                        <div className="bg-rose-50/50 dark:bg-rose-950/10 p-5 rounded-2xl border border-rose-100 dark:border-rose-800/40 shadow-sm flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wide">Salah</span>
                                <XCircle className="w-4 h-4 text-rose-600" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-rose-700 dark:text-rose-400 tracking-tight">{statsSummary.incorrect} <span className="text-xs font-medium text-slate-400">/{statsSummary.total}</span></h4>
                                <p className="text-[11px] text-rose-600/80 dark:text-rose-400/80 mt-1">Perlu tinjauan teori</p>
                            </div>
                        </div>

                        {/* Tile 6: Unanswered Count */}
                        <div className="bg-slate-100/50 dark:bg-slate-800 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-sm flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Dilewati</span>
                                <HelpCircle className="w-4 h-4 text-slate-500" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black text-slate-600 dark:text-slate-300 tracking-tight">{statsSummary.unanswered} <span className="text-xs font-medium text-slate-400">/{statsSummary.total}</span></h4>
                                <p className="text-[11px] text-slate-500 mt-1">Soal yang tidak diisi</p>
                            </div>
                        </div>

                    </section>
                </div>

                {/* 4. Subject Category Performance Breakdown */}
                {categoryStats.length > 0 && (
                    <section className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 p-6 mb-8 shadow-sm">
                        <div className="flex items-center gap-2.5 mb-5 border-b border-slate-100 dark:border-slate-700/60 pb-3">
                            <BookOpen className="w-5 h-5 text-indigo-500" />
                            <h3 className="font-bold text-slate-900 dark:text-white">Analisis Skor per Bidang Uji</h3>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {categoryStats.map((cat, idx) => {
                                const percentage = cat.avgScore;
                                let barColor = "bg-rose-500";
                                if (percentage >= 80) barColor = "bg-emerald-500";
                                else if (percentage >= 60) barColor = "bg-amber-500";

                                return (
                                    <div key={idx} className="flex flex-col">
                                        <div className="flex justify-between items-center mb-1.5">
                                            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider truncate max-w-[70%]">{cat.name}</span>
                                            <span className="text-xs font-bold text-slate-500">{cat.avgScore}/100 ({cat.correct}/{cat.total} Soal)</span>
                                        </div>
                                        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                                            <div 
                                                className={`h-full ${barColor} rounded-full transition-all duration-1000`} 
                                                style={{ width: `${percentage}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* 5. Filter Controls, Search Box and Explanations General Toggles */}
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 p-5 mb-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                    {/* Filter Tabs */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                        <button
                            onClick={() => setActiveFilter('all')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                                activeFilter === 'all'
                                ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950 shadow-sm'
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-slate-900/10'
                            }`}
                        >
                            Semua Soal ({questions.length})
                        </button>
                        <button
                            onClick={() => setActiveFilter('correct')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                activeFilter === 'correct'
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70 dark:bg-emerald-950/20 dark:text-emerald-400 dark:hover:bg-emerald-950/30'
                            }`}
                        >
                            <span className="w-1.5 h-1.5 bg-current rounded-full" />
                            Correct ({statsSummary.correct})
                        </button>
                        <button
                            onClick={() => setActiveFilter('incorrect')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                activeFilter === 'incorrect'
                                ? 'bg-rose-600 text-white shadow-sm'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100/70 dark:bg-rose-950/20 dark:text-rose-400 dark:hover:bg-rose-950/30'
                            }`}
                        >
                            <span className="w-1.5 h-1.5 bg-current rounded-full" />
                            Incorrect/Review ({statsSummary.incorrect + statsSummary.unanswered})
                        </button>
                    </div>

                    {/* Search & Collapse buttons */}
                    <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                        {/* Search Input */}
                        <div className="relative w-full sm:w-64">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input 
                                type="text" 
                                placeholder="Cari soal & indikator..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full text-xs pl-9 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-300 dark:focus:ring-slate-700"
                            />
                        </div>

                        {/* Accordion Mass Action */}
                        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
                            <button
                                onClick={() => toggleAllExplanations(true)}
                                title="Buka semua pembahasan soal"
                                className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-[10px] uppercase tracking-wide font-extrabold hover:bg-slate-100 flex items-center gap-1 w-1/2 sm:w-auto justify-center"
                            >
                                <Eye className="w-3.5 h-3.5" /> Buka Semua
                            </button>
                            <button
                                onClick={() => toggleAllExplanations(false)}
                                title="Sembunyikan semua pembahasan"
                                className="px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-[10px] uppercase tracking-wide font-extrabold hover:bg-slate-100 flex items-center gap-1 w-1/2 sm:w-auto justify-center"
                            >
                                <EyeOff className="w-3.5 h-3.5" /> Tutup Semua
                            </button>
                        </div>
                    </div>
                </div>

                {/* 6. Question Breakdown Cards List */}
                <div className="space-y-6">
                    {filteredQuestions.length > 0 ? (
                        filteredQuestions.map(({ q, originalIndex }) => {
                            const ans = answers[originalIndex];
                            const result = gradingResults[originalIndex];
                            const isImage = ans?.startsWith('data:image');
                            const isMcq = q.type === 'multiple-choice';
                            const isCorrect = result?.isCorrect;
                            const score = result?.score || 0;
                            const isExpanded = !!expandedExplanations[originalIndex];

                            // Dynamic border-left color representing correctness status
                            let borderStripColor = "border-amber-400"; // Loading/Default
                            if (result?.status === 'done') {
                                borderStripColor = isCorrect ? "border-emerald-500" : "border-rose-500";
                            }

                            return (
                                <article 
                                    key={originalIndex} 
                                    className={`bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200/80 dark:border-slate-700/80 border-l-6 ${borderStripColor} overflow-hidden transition-all duration-300`}
                                >
                                    
                                    {/* Card Header Info */}
                                    <div className="p-6 pb-4 border-b border-slate-100 dark:border-slate-700/55 flex flex-wrap items-center justify-between gap-4">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {/* Index Counter */}
                                            <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold text-xs">
                                                {originalIndex + 1}
                                            </span>

                                            {/* Category/Topic badge */}
                                            {q.category && (
                                                <span className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-400">
                                                    {q.category}
                                                </span>
                                            )}

                                            {/* Cognitive Level badge (C1-C6) */}
                                            {q.cognitiveLevel && (
                                                <span className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide rounded bg-slate-100 text-slate-600 dark:bg-slate-700/60 dark:text-slate-400" title="Tingkat Kognitif">
                                                    {q.cognitiveLevel}
                                                </span>
                                            )}

                                            {/* Question Type Badge */}
                                            <span className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide rounded bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                                {isMcq ? 'Pilihan Ganda' : 'Esai Pintar'}
                                            </span>
                                        </div>

                                        {/* Score Tag / Evaluation Indicator */}
                                        <div className="flex items-center gap-2.5">
                                            {result?.status === 'loading' ? (
                                                <span className="px-3 py-1 font-bold text-xs bg-slate-100 dark:bg-slate-700 text-slate-500 rounded-lg animate-pulse flex items-center gap-1.5">
                                                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" /> Penilaian AI ...
                                                </span>
                                            ) : (
                                                <>
                                                    <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                                                        isCorrect 
                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' 
                                                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                                                    }`}>
                                                        {isCorrect ? 'Benar' : 'Revisi/Salah'}
                                                    </span>
                                                    <span className={`text-sm font-black ${score >= 70 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                                        Skor: {score}/100
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {/* Question Text */}
                                    <div className="p-6 pb-2">
                                        {/* Resolved Active Reference for the card */}
                                        {(() => {
                                            const currentNo = originalIndex + 1;
                                            const qActiveRef = questions.find(refQ => 
                                                refQ.referenceContent && 
                                                refQ.referenceIdFrom !== undefined && refQ.referenceIdFrom !== null &&
                                                refQ.referenceIdTo !== undefined && refQ.referenceIdTo !== null &&
                                                currentNo >= refQ.referenceIdFrom && 
                                                currentNo <= refQ.referenceIdTo
                                            );

                                            if (!qActiveRef) return null;

                                            const refType = qActiveRef.referenceType || 'text';
                                            const refTitle = qActiveRef.referenceTitle || `Wacana / Stimulus Soal ${qActiveRef.referenceIdFrom}-${qActiveRef.referenceIdTo}`;

                                            return (
                                                <div className="mb-4 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-indigo-200 dark:border-indigo-900 p-4">
                                                    <div className="flex items-center justify-between mb-2 pb-1 border-b border-indigo-100 dark:border-indigo-950">
                                                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-700 dark:text-indigo-400">
                                                            📖 {refTitle}
                                                        </span>
                                                        <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300">
                                                            No. {qActiveRef.referenceIdFrom}-{qActiveRef.referenceIdTo}
                                                        </span>
                                                    </div>
                                                    
                                                    {refType === 'text' && (
                                                        <div className="prose dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 font-serif leading-relaxed text-sm italic bg-white dark:bg-slate-900/30 p-3 rounded border border-slate-100 dark:border-slate-800">
                                                            <MathJaxComponent content={qActiveRef.referenceContent!} />
                                                        </div>
                                                    )}

                                                    {refType === 'table' && (
                                                        <div className="bg-white dark:bg-slate-900/30 p-2 rounded border border-slate-100 dark:border-slate-800 text-sm">
                                                            <LatexTableRenderer latexCode={qActiveRef.referenceContent!} />
                                                        </div>
                                                    )}

                                                    {(refType === 'diagram' || refType === 'image') && (() => {
                                                        const rawRef = qActiveRef.referenceContent!;
                                                        const resolvedRef = hasTikzEnvironment(rawRef) ? (compiledTikzMap[rawRef] || null) : rawRef;
                                                        if (!resolvedRef) return null;
                                                        return (
                                                            <div className="flex justify-center bg-white dark:bg-slate-900/30 p-2 rounded border border-slate-100 dark:border-slate-800">
                                                                {resolvedRef.startsWith('data:image') || resolvedRef.startsWith('http') ? (
                                                                    <img 
                                                                        src={resolvedRef} 
                                                                        alt={refTitle} 
                                                                        className="max-h-64 w-auto object-contain rounded"
                                                                    />
                                                                ) : (
                                                                    <div 
                                                                        dangerouslySetInnerHTML={{ __html: resolvedRef }} 
                                                                        className="w-full h-auto max-h-64 [&>svg]:max-h-64 [&>svg]:mx-auto"
                                                                    />
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            );
                                        })()}

                                        {/* Indicator Tag if any */}
                                        {q.indicator && (
                                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                                                Indikator: {q.indicator}
                                            </div>
                                        )}

                                        <div className="text-slate-800 dark:text-slate-100 text-[15px] leading-relaxed font-semibold">
                                            <MathJaxComponent content={q.question} />
                                        </div>

                                        {/* Diagram Area */}
                                        {(() => {
                                            const qTikz = (q.tikzCode && hasTikzEnvironment(q.tikzCode))
                                                ? q.tikzCode
                                                : (q.diagram && hasTikzEnvironment(q.diagram))
                                                    ? q.diagram
                                                    : (q.question && hasTikzEnvironment(q.question) ? extractEmbeddedTikz(q.question).tikzCode : null);
                                            const resolvedDiagram = (q.diagram && q.diagram !== 'null' && !hasTikzEnvironment(q.diagram))
                                                ? q.diagram
                                                : (qTikz ? compiledTikzMap[qTikz] : null);
                                            if (!resolvedDiagram) return null;
                                            return (
                                                <div className="mt-4 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2 text-center">Bagan Penunjang Soal</span>
                                                    <img 
                                                        src={resolvedDiagram} 
                                                        alt={`Diagram untuk Soal ${originalIndex + 1}`} 
                                                        className="max-h-80 w-auto object-contain mx-auto rounded-lg shadow-sm" 
                                                        referrerPolicy="no-referrer"
                                                    />
                                                </div>
                                            );
                                        })()}

                                        {/* LaTeX Table Area if any */}
                                        {q.latexTable && q.latexTable !== 'null' && (
                                            <div className="mt-4 p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2 text-center">Tabel Data</span>
                                                <LatexTableRenderer latexCode={q.latexTable} />
                                            </div>
                                        )}
                                    </div>

                                    {/* Answers Side-by-Side Area */}
                                    <div className="px-6 pb-6">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                            {/* User Answer Column */}
                                            <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200/30 dark:border-slate-700/40 flex flex-col justify-between">
                                                <div>
                                                    <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block mb-2">Jawaban Anda</span>
                                                    {isImage ? (
                                                        <div className="p-2 bg-white rounded-lg border border-slate-200 shadow-sm max-w-full overflow-hidden flex items-center justify-center">
                                                            <img 
                                                                src={ans || ''} 
                                                                alt="Jawaban Tulis Tangan" 
                                                                className="max-w-full max-h-56 object-contain rounded" 
                                                            />
                                                        </div>
                                                    ) : (
                                                        <div className={`font-semibold text-sm ${
                                                            isCorrect
                                                            ? 'text-emerald-700 dark:text-emerald-400' 
                                                            : 'text-rose-700 dark:text-rose-400'
                                                        }`}>
                                                            <MathJaxComponent content={ans || "Tidak ada jawaban yang diisi."} />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Correct Answer Reference Column */}
                                            {(!isCorrect || !isMcq) && (
                                                <div className="bg-indigo-50/40 dark:bg-indigo-950/10 p-4 rounded-xl border border-indigo-100 dark:border-indigo-950/30 flex flex-col justify-between">
                                                    <div>
                                                        <span className="text-[10px] font-extrabold text-indigo-500 uppercase tracking-widest block mb-2">
                                                            {isMcq ? "Kunci Jawaban Tepat" : "Poin Utama Penilaian"}
                                                        </span>
                                                        <div className="font-semibold text-sm text-slate-700 dark:text-slate-300">
                                                            <MathJaxComponent content={(() => {
                                                                const rawKey = q.correctAnswer || "";
                                                                if (q.choices) {
                                                                    const idx = ["A", "B", "C", "D", "E"].indexOf(rawKey.toUpperCase());
                                                                    if (idx !== -1 && q.choices[idx]) {
                                                                        return `${String.fromCharCode(97 + idx)}. ${q.choices[idx]}`;
                                                                    }
                                                                    const idxLower = ["a", "b", "c", "d", "e"].indexOf(rawKey.toLowerCase());
                                                                    if (idxLower !== -1 && q.choices[idxLower]) {
                                                                        return `${String.fromCharCode(97 + idxLower)}. ${q.choices[idxLower]}`;
                                                                    }
                                                                    const idxNum = parseInt(rawKey, 10);
                                                                    if (!isNaN(idxNum) && q.choices[idxNum]) {
                                                                        return `${String.fromCharCode(97 + idxNum)}. ${q.choices[idxNum]}`;
                                                                    }
                                                                }
                                                                return rawKey || "Tinjau pembahasan detail.";
                                                            })()} />
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* AI-Powered Evaluation Card (Mistakes or Success Feedback) */}
                                    {result?.status === 'done' && (
                                        <div className="px-6 pb-6">
                                            {/* Case 1: Incorrect Answer -> Analisis Kesalahan */}
                                            {!isCorrect ? (
                                                <div className="p-4 rounded-xl bg-rose-50/50 dark:bg-rose-950/15 border border-rose-100 dark:border-rose-900/40">
                                                    <div className="flex items-center gap-2 mb-2">
                                                        <AlertTriangle className="w-4.5 h-4.5 text-rose-600 dark:text-rose-450" />
                                                        <h4 className="font-extrabold text-xs text-rose-800 dark:text-rose-400 uppercase tracking-wide">Analisis Koreksi Jeli</h4>
                                                    </div>
                                                    <div className="text-xs text-slate-600 dark:text-slate-350 leading-relaxed font-medium min-w-0">
                                                        <MathJaxComponent content={result.mistakeAnalysis || "Jawaban Anda belum cocok sepenuhnya dengan indikator atau kriteria pengerjaan soal."} />
                                                    </div>
                                                </div>
                                            ) : (
                                                /* Case 2: Correct Answer but Essay -> Detail Feedback */
                                                !isMcq && result.feedback && (
                                                    <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/15 border border-emerald-100 dark:border-emerald-900/40">
                                                        <div className="flex items-center gap-2 mb-2">
                                                            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />
                                                            <h4 className="font-extrabold text-xs text-emerald-800 dark:text-emerald-400 uppercase tracking-wide">Apresiasi & Catatan AI</h4>
                                                        </div>
                                                        <div className="text-xs text-slate-600 dark:text-slate-350 leading-relaxed font-medium min-w-0">
                                                            <MathJaxComponent content={result.feedback} />
                                                        </div>
                                                    </div>
                                                )
                                            )}
                                        </div>
                                    )}

                                    {/* Collapsible Pembahasan Block */}
                                    <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20">
                                        <button 
                                            onClick={() => toggleExplanation(originalIndex)}
                                            className="w-full px-6 py-4 flex items-center justify-between text-slate-750 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/45 transition-colors focus:outline-none"
                                        >
                                            <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-2">
                                                <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                                                Pembahasan Terperinci (LaTeX)
                                            </span>
                                            {isExpanded ? (
                                                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                                            ) : (
                                                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                            )}
                                        </button>

                                        {isExpanded && (
                                            <div className="px-6 pb-6 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                                                <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-medium prose prose-slate dark:prose-invert max-w-none break-words min-w-0">
                                                    <MathJaxComponent content={q.explanation || "Pembahasan komprehensif sedang dimuat / tidak tersedia."} />
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                </article>
                            );
                        })
                    ) : (
                        <div className="bg-white dark:bg-slate-800 py-16 px-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 p-6 text-center shadow-sm">
                            <HelpCircle className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
                            <h4 className="font-bold text-slate-800 dark:text-white text-lg mb-1">Soal tidak ditemukan</h4>
                            <p className="text-sm text-slate-500 max-w-sm mx-auto">Tidak ada butir soal yang sesuai dengan kata kunci pencarian atau kategori filter pilihan Anda.</p>
                            <button 
                                onClick={() => { setSearchQuery(""); setActiveFilter("all"); }} 
                                className="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 rounded-xl text-xs font-extrabold text-slate-800 dark:text-white uppercase tracking-wider transition-all"
                            >
                                Atur Ulang Filter
                            </button>
                        </div>
                    )}
                </div>

                {/* 6.5 Area Konsultasi Hasil (Interactive AI Consultation) */}
                <section className="mt-8 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden flex flex-col">
                    {/* Decorative backdrop glow */}
                    <div className="absolute -top-16 -right-16 w-32 h-32 bg-indigo-500/15 rounded-full blur-2xl pointer-events-none"></div>
                    <div className="absolute -bottom-16 -left-16 w-32 h-32 bg-violet-500/10 rounded-full blur-2xl pointer-events-none"></div>

                    <div className="flex items-center justify-between gap-3 mb-6 border-b border-slate-800 pb-4 relative z-10">
                        <div className="flex items-center gap-3">
                            <span className="p-2 bg-indigo-700/60 rounded-xl text-yellow-400 font-bold shadow-md animate-pulse">
                                <Sparkles className="w-5 h-5" />
                            </span>
                            <div>
                                <h3 className="font-black text-lg text-white leading-tight">Area Konsultasi Hasil</h3>
                                <p className="text-xs text-slate-400">Diskusi interaktif evaluasi pengerjaan, analisis waktu, & penguasaan materi</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 text-[10px] bg-slate-850 border border-slate-800 rounded-full text-indigo-300 font-extrabold uppercase tracking-widest">
                                Gemini 3.5 Flash
                            </span>
                        </div>
                    </div>

                    {/* Chat Messages Log Area */}
                    <div 
                        className="flex-1 min-h-[380px] max-h-[500px] overflow-y-auto pr-1 space-y-4 mb-4 relative z-10 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent"
                    >
                        {chatHistory.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
                                <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                                <p className="text-xs text-slate-400 font-bold">Menganalisis seluruh kebenaran jawaban & durasi pengisian Anda...</p>
                            </div>
                        ) : (
                            chatHistory.map((msg, index) => {
                                const isUser = msg.role === 'user';
                                return (
                                    <div 
                                        key={index} 
                                        className={`flex flex-col max-w-[85%] ${isUser ? 'ml-auto items-end' : 'mr-auto items-start'}`}
                                    >
                                        <div className="flex items-center gap-1.5 mb-1 px-1">
                                            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                                                {isUser ? userData.name : "AI Konsultan Ahli"}
                                            </span>
                                        </div>
                                        <div 
                                            className={`p-4 rounded-2xl shadow-sm text-sm ${
                                                isUser 
                                                    ? 'bg-indigo-600 border border-indigo-550 text-white rounded-tr-none font-medium' 
                                                    : 'bg-slate-950 border border-slate-850 text-slate-100 rounded-tl-none leading-relaxed'
                                            }`}
                                        >
                                            <div className="prose prose-sm prose-invert max-w-none break-words min-w-0 font-medium">
                                                {isUser ? (
                                                    msg.parts[0]?.text
                                                ) : (
                                                    <MathJaxComponent content={msg.parts[0]?.text || ""} />
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}

                        {/* AI Active Typing Indicator */}
                        {isAiSending && chatHistory.length > 0 && (
                            <div className="flex flex-col items-start max-w-[85%] mr-auto">
                                <div className="flex items-center gap-1.5 mb-1 px-1">
                                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">AI Konsultan Ahli</span>
                                </div>
                                <div className="p-4 bg-slate-950 border border-slate-850 text-slate-400 rounded-2xl rounded-tl-none flex items-center gap-2">
                                    <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                    <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                    <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                    <span className="text-xs text-slate-500 ml-1 font-bold">Sedang meramu jawaban hasil...</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Predefined Action Chips / Quick Consultation Buttons */}
                    <div className="flex flex-wrap gap-2 mb-4 relative z-10">
                        <button 
                            type="button"
                            onClick={() => handleSendChatMessage("Tolong berikan analisis komprehensif mengenai materi/soal yang menjadi kelemahan terbesar saya beserta solusi belajarnya.")}
                            disabled={isAiSending || chatHistory.length === 0}
                            className="px-3.5 py-1.5 bg-slate-950/80 border border-slate-800 hover:border-indigo-500/50 text-indigo-300 rounded-xl text-[11px] font-bold tracking-wide transition-all uppercase hover:bg-slate-950 disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
                        >
                            🔍 Analisis Kelemahan Terbesar
                        </button>
                        <button 
                            type="button"
                            onClick={() => handleSendChatMessage("Bagaimana performa kecepatan saya? Tolong ulas manajemen waktu pengerjaan ujian saya per soal dan berikan saran taktisnya.")}
                            disabled={isAiSending || chatHistory.length === 0}
                            className="px-3.5 py-1.5 bg-slate-950/80 border border-slate-800 hover:border-indigo-500/50 text-indigo-300 rounded-xl text-[11px] font-bold tracking-wide transition-all uppercase hover:bg-slate-950 disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
                        >
                            <Clock className="w-3.5 h-3.5 text-indigo-400 inline mr-1.5" />
                            <span>Review Manajemen Waktu</span>
                        </button>
                        <button 
                            type="button"
                            onClick={() => handleSendChatMessage("Tolong jabarkan trik kilat dan ulasan konseptual mendalam untuk soal tersulit pada ujian ini.")}
                            disabled={isAiSending || chatHistory.length === 0}
                            className="px-3.5 py-1.5 bg-slate-950/80 border border-slate-800 hover:border-indigo-500/50 text-indigo-300 rounded-xl text-[11px] font-bold tracking-wide transition-all uppercase hover:bg-slate-950 disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
                        >
                            <Lightbulb className="w-3.5 h-3.5 text-amber-400 inline mr-1.5" />
                            <span>Trik & Solusi Soal Tersulit</span>
                        </button>
                    </div>

                    {/* Chat Text Input Area */}
                    <div className="flex gap-2 p-1.5 rounded-xl bg-slate-950 border border-slate-850 relative z-10">
                        <input 
                            type="text"
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSendChatMessage();
                            }}
                            placeholder={chatHistory.length === 0 ? "Mohon tunggu analisis selesai..." : "Tanyakan soal nomor berapa, ulas konsep matematika, atau strategi..."}
                            disabled={isAiSending || chatHistory.length === 0}
                            className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none disabled:opacity-50"
                        />
                        <button 
                            type="button"
                            onClick={() => handleSendChatMessage()}
                            disabled={!chatInput.trim() || isAiSending || chatHistory.length === 0}
                            className="p-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors focus:outline-none disabled:opacity-30 disabled:pointer-events-none shrink-0"
                        >
                            <Send className="w-4 h-4" />
                        </button>
                    </div>
                </section>

                {/* 7. Footer controls */}
                <footer className="mt-12 text-center pb-24">
                    <button 
                        onClick={onRetake} 
                        className="inline-flex items-center gap-2.5 px-10 py-4 bg-slate-950 text-white rounded-full font-bold text-base hover:bg-black dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 transition-all shadow-lg hover:shadow-xl hover:-translate-y-0.5"
                    >
                        Ulangi Ujian Baru <ArrowRight className="w-5 h-5" />
                    </button>
                </footer>

            </div>
        </div>
    );
};

export default ResultScreen;
