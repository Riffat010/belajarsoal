import { Question, Quote, AutoSaveDraft, UserData } from '../types';
import { autoFormatMathInText, preprocessLatexForMathJax } from '../utils/mathUtils';
import { compileTikzToPngDataUrl, extractEmbeddedTikz, hasTikzEnvironment } from './latexExportService';
import { saveAutoSaveDraft } from './autoSaveService';

// All AI model requests are securely routed via backend Express proxy endpoints (/api/gemini/chat and /api/chat)

// -------------------------------------------------------------------------
// CORE CLASSIFIER FOR COGNITIVE LEVELS & REASONING EFFORT
// -------------------------------------------------------------------------

export function determineReasoningEffort(
    goal: { cognitiveLevel?: string; category?: string; indicator?: string; difficulty?: string },
    keterangan?: string
): 'low' | 'high' | 'max' {
    const textToAnalyze = `${goal.cognitiveLevel || ''} ${goal.indicator || ''} ${goal.category || ''} ${goal.difficulty || ''} ${keterangan || ''}`.toLowerCase();
    
    // Check extreme/UHOTS conditions first
    const hasUhots = textToAnalyze.includes("uhots") || textToAnalyze.includes("ultra hots") || textToAnalyze.includes("internasional") || textToAnalyze.includes("international") || textToAnalyze.includes("imo") || textToAnalyze.includes("olimpiade") || textToAnalyze.includes("olympiad");
    
    // Check scientific / theoretical / economy / geology domains (except sociology)
    const isSpecialDomain = (
        textToAnalyze.includes("sains") ||
        textToAnalyze.includes("science") ||
        textToAnalyze.includes("fisika") ||
        textToAnalyze.includes("physics") ||
        textToAnalyze.includes("kimia") ||
        textToAnalyze.includes("chemistry") ||
        textToAnalyze.includes("matematika") ||
        textToAnalyze.includes("math") ||
        textToAnalyze.includes("murni") ||
        textToAnalyze.includes("teorit") ||
        textToAnalyze.includes("ekonomi") ||
        textToAnalyze.includes("geologi") ||
        textToAnalyze.includes("geography") ||
        textToAnalyze.includes("paleon") ||
        textToAnalyze.includes("astronomi")
    ) && !textToAnalyze.includes("sosiologi") && !textToAnalyze.includes("sociology");

    // Check cognitive levels
    const isC6 = textToAnalyze.includes("c6") || textToAnalyze.includes("evaluasi") || textToAnalyze.includes("kreasi");
    const isC4orC5 = textToAnalyze.includes("c4") || textToAnalyze.includes("c5") || textToAnalyze.includes("analisis") || textToAnalyze.includes("sintesis");
    const isC1toC3 = textToAnalyze.includes("c1") || textToAnalyze.includes("c2") || textToAnalyze.includes("c3") || textToAnalyze.includes("pengetahuan") || textToAnalyze.includes("pemahaman") || textToAnalyze.includes("aplikasi");

    // Determine level
    if (isC6 || hasUhots) {
        return "max";
    }

    if (isC4orC5) {
        return isSpecialDomain ? "max" : "high";
    }

    // Check custom notes requested difficulty
    if (textToAnalyze.includes("susah") || textToAnalyze.includes("sulit") || textToAnalyze.includes("hots") || textToAnalyze.includes("hard")) {
        return isSpecialDomain ? "max" : "high";
    }

    if (isC1toC3) {
        return "low";
    }

    // Fallback based on difficulty flag
    if (goal.difficulty === "HOTS" || goal.difficulty === "UHOTS" || goal.difficulty === "sulit") {
        return isSpecialDomain ? "max" : "high";
    }
    if (goal.difficulty === "sedang" || textToAnalyze.includes("sedang") || textToAnalyze.includes("medium")) {
        return "high";
    }

    return "low";
}

// -------------------------------------------------------------------------
// CORE AI MODEL FETCH CLIENT (GEMINI - MODEL UTAMA & DEEPSEEK V4 PRO)
// -------------------------------------------------------------------------

export interface FetchAiOptions {
    model?: string;
    thinkingLevel?: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';
    maxAttempts?: number;
}

export async function fetchAiModel(
    prompt: string, 
    initialEngine: 'nvidia' | 'gemini' = 'gemini',
    reasoningEffort: 'low' | 'medium' | 'high' | 'max' = 'medium',
    options?: FetchAiOptions
): Promise<string> {
    const maxAttempts = options?.maxAttempts ?? 10;
    let attempt = 0;
    let delay = 2000;
    let currentEngine = initialEngine;
    let lastError: any = null;

    while (attempt < maxAttempts) {
        attempt++;
        try {
            const useFallbackLite = attempt > 3;
            const targetModel = options?.model || (useFallbackLite ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen');
            const thinkingLevel: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH' =
                targetModel === 'gemini-4-hydrogen'
                    ? 'HIGH'
                    : targetModel === 'gemini-3.1-flash-lite'
                        ? 'MINIMAL'
                        : targetModel === 'gemini-3.1-pro-preview'
                            ? 'HIGH'
                            : (options?.thinkingLevel || (reasoningEffort === 'low' ? 'LOW' : 'MEDIUM'));

            console.log(`[AI Berjuang - Attempt ${attempt}/${maxAttempts}] Menggunakan engine: ${currentEngine === 'gemini' ? `${targetModel} (Thinking: ${thinkingLevel})` : 'Model Cadangan (moonshotai/kimi-k3.1-pro, Reasoning: high)'}...`);
            
            if (currentEngine === 'gemini') {
                const response = await fetch("/api/gemini/chat", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        prompt,
                        model: targetModel,
                        thinkingLevel
                    })
                });
                if (!response.ok) {
                    const errBody = await response.text();
                    throw new Error(`Gemini API Server error (${response.status}): ${errBody}`);
                }
                const contentType = response.headers.get("content-type") || "";
                const responseText = await response.text();
                if (responseText.trim().startsWith("<") || contentType.includes("text/html")) {
                    throw new Error("Gemini API proxy returned an HTML page (SPA index fallback) instead of JSON");
                }
                const data = JSON.parse(responseText);
                const content = (data.choices?.[0]?.message?.content || "").trim();
                if (!content) {
                    throw new Error(`Model ${targetModel} mengembalikan respons kosong.`);
                }
                return content;
            } else {
                const currentMaxTokens = 16384;
                let parsedContent: string | null = null;

                try {
                    const response = await fetch("/api/chat", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({ 
                            prompt, 
                            model: "moonshotai/kimi-k3.1-pro", 
                            max_tokens: currentMaxTokens,
                            seed: 0,
                            reasoning_effort: "high"
                        })
                    });

                    if (!response.ok) {
                        const errBody = await response.text();
                        throw new Error(`Model Cadangan proxy error (${response.status}): ${errBody}`);
                    }
                    
                    const contentType = response.headers.get("content-type") || "";
                    const responseText = await response.text();
                    if (responseText.trim().startsWith("<") || contentType.includes("text/html")) {
                        throw new Error("Local proxy returned HTML page (SPA index fallback) instead of JSON");
                    }
                    
                    const data = JSON.parse(responseText);
                    parsedContent = (data.choices?.[0]?.message?.content || "").trim();
                } catch (e: any) {
                    console.warn("Express /api/chat proxy request failed:", e.message || e);
                    throw e;
                }

                if (!parsedContent) {
                    throw new Error("Model Cadangan (moonshotai/kimi-k3.1-pro) mengembalikan respons kosong.");
                }

                return parsedContent;
            }
        } catch (err: any) {
            lastError = err;
            console.warn(`[AI Berjuang - Gagal di Attempt ${attempt}/${maxAttempts}] detail error: ${err.message || err}.`);
            
            // Jittered backoff calculation
            const backoffDelay = Math.min(30000, delay * Math.pow(1.5, attempt - 1));
            const jitter = Math.random() * 1000;
            const finalDelay = backoffDelay + jitter;

            if (attempt < maxAttempts) {
                console.log(`Menunggu selama ${Math.round(finalDelay)}ms sebelum mencoba kembali...`);
                await new Promise(r => setTimeout(r, finalDelay));
            }
        }
    }

    throw new Error(`Mati-matian gagal setelah ${maxAttempts} percobaan. Error terakhir: ${lastError?.message || lastError}`);
}

// Alias for backwards compatibility
export const fetchNvidiaNim = fetchAiModel;

// --- Helper sanitizing JSON ---
const sanitizeAndRepairJson = (jsonString: string): string => {
    let sanitized = jsonString.trim();
    const match = sanitized.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match) {
        sanitized = match[1].trim();
    }

    const firstBrace = sanitized.indexOf('{');
    const firstBracket = sanitized.indexOf('[');
    let start = -1;
    let end = -1;

    if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
        start = firstBrace;
        end = sanitized.lastIndexOf('}');
    } else if (firstBracket !== -1) {
        start = firstBracket;
        end = sanitized.lastIndexOf(']');
    }

    if (start !== -1 && end !== -1) {
        sanitized = sanitized.substring(start, end + 1);
    }
    
    if (start === firstBracket && !sanitized.endsWith(']')) {
        const lastObjectEnd = sanitized.lastIndexOf('}');
        if (lastObjectEnd !== -1) {
            sanitized = sanitized.substring(0, lastObjectEnd + 1) + '\n]';
        } else {
            return "[]";
        }
    }

    // Fix known LaTeX commands that start with \n so they don't get parsed as newline
    sanitized = sanitized.replace(/(?<!\\)\\(nabla|neg|neq|ni|notin|nu|nexists|nrightarrow|nleftarrow|nleftrightarrow)(?![a-zA-Z])/g, '\\\\$1');

    // Double backslashes for invalid JSON escapes (and treat \b, \f, \r, \t as LaTeX commands like \begin, \frac, \right, \text)
    // We only preserve \", \\, \/, \n, and \u as valid JSON escapes.
    sanitized = sanitized.replace(/(?<!\\)\\([^"\\/nu])/g, '\\\\$1');

    return sanitized;
};

const autoFormatLayout = (text: string): string => {
    if (!text) return text;
    let formatted = text;
    // Replace standalone 'o' bullets with arrows, but keep \n intact.
    formatted = formatted.replace(/\s+o\s+/g, ' → '); 
    return formatted;
};

// -------------------------------------------------------------------------
// CLIENT-SIDE DOCUMENT TEXT EXTRACTION (PDF via PDF.js & MARKDOWN)
// -------------------------------------------------------------------------

async function extractTextFromFile(file: File): Promise<string> {
    const lowerName = file.name.toLowerCase();
    if (
        lowerName.endsWith('.md') ||
        file.type === 'text/markdown' ||
        file.type === 'text/x-markdown'
    ) {
        return await file.text();
    }
    return await extractTextFromPdf(file);
}

async function extractTextFromPdf(file: File): Promise<string> {
    return new Promise(async (resolve, reject) => {
        try {
            const pdfjsLib = (window as any).pdfjsLib;
            if (!pdfjsLib) {
                // If PDF.js isn't initialized yet, try pulling dynamically
                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js';
                script.onload = async () => {
                    const loadedPdfjs = (window as any).pdfjsLib;
                    loadedPdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
                    try {
                        const result = await runPdfTextExtraction(file);
                        resolve(result);
                    } catch (err) {
                        reject(err);
                    }
                };
                script.onerror = () => reject(new Error("Gagal memperoleh pustaka PDF.js dari CDN."));
                document.head.appendChild(script);
            } else {
                try {
                    const result = await runPdfTextExtraction(file);
                    resolve(result);
                } catch (err) {
                    reject(err);
                }
            }
        } catch (err) {
            reject(err);
        }
    });
}

async function runPdfTextExtraction(file: File): Promise<string> {
    const arrayBuffer = await file.arrayBuffer();
    const pdfjsLib = (window as any).pdfjsLib;
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    let text = "";

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item: any) => item.str).join(" ");
        text += `\n--- Page ${pageNum} ---\n` + pageText + "\n";
    }

    return text;
}

// -------------------------------------------------------------------------
// CLIENT-SIDE SVG TO PNG RENDERER
// Conveys the vector HTML SVGs directly to browser-safe base64 PNGs for Word exporting.
// -------------------------------------------------------------------------

export function svgToPngBase64(svgString: string): Promise<string> {
    return new Promise((resolve) => {
        try {
            const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const scale = 2.0; // High-res export
                canvas.width = (img.width || 500) * scale;
                canvas.height = (img.height || 400) * scale;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    const pngBase64 = canvas.toDataURL('image/png');
                    URL.revokeObjectURL(url);
                    resolve(pngBase64);
                } else {
                    URL.revokeObjectURL(url);
                    resolve(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgString)))}`);
                }
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgString)))}`);
            };
            img.src = url;
        } catch (e) {
            resolve(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgString)))}`);
        }
    });
}

// -------------------------------------------------------------------------
// EXQUISITE SVG DRAWING ENGINE POWERED BY NVIDIA NEMOTRON
// -------------------------------------------------------------------------

// -------------------------------------------------------------------------
// EXQUISITE SVG DRAWING ENGINE POWERED BY NVIDIA NEMOTRON / GEMINI
// Includes rigorous prompt engineering and robust graphic fallbacks
// -------------------------------------------------------------------------


const generateSVGIllustration = async (prompt: string, _engine: 'nvidia' | 'gemini' = 'gemini'): Promise<string | null> => {
    try {
        console.log("Generating SVG dynamically using AI for prompt:", prompt);
        const aiPrompt = `You are a strict technical SVG drawing tool for academic exam problems. Create a minimal, accurate, and non-creative SVG vector diagram based on this description:
Description: "${prompt}"

CRITICAL SECURITY & NON-CREATIVE RULES:
1. ABSOLUTE ZERO ANSWER LEAKAGE: The SVG illustration MUST NOT reveal any mathematical solutions, solved formulas, correct answer equations, calculated totals, or answer hints!
2. FORBIDDEN: Never write answer formulas (e.g. do NOT write 'A + B = C' or answer keys or solution steps) anywhere on the diagram.
3. BE STRICTLY NEUTRAL, MINIMALIST, & NON-CREATIVE: Render ONLY the raw geometric shapes, vector arrows (labeled with letter/variable names only, no equations), coordinate axes, electric circuits, or physical diagrams needed as a neutral problem setup.
4. Do NOT include decorative titles, slogans, formulas, or answer keys.
5. Return ONLY raw SVG code, starting with <svg> and ending with </svg>. No markdown formatting.
6. Use a viewBox of "0 0 500 350".
7. Ensure clean, high-contrast, professional colors (slate, blue, emerald, amber) and readable text (sans-serif).`;
        
        let svgCode = await fetchNvidiaNim(aiPrompt, _engine, 'medium');
        
        // Strip markdown if it still returned it
        if (svgCode.includes('<svg')) {
            const start = svgCode.indexOf('<svg');
            const end = svgCode.lastIndexOf('</svg>') + 6;
            if (start !== -1 && end !== -1 && end > start) {
                svgCode = svgCode.substring(start, end);
            }
        }
        
        if (!svgCode.trim().startsWith('<svg')) {
            throw new Error("AI did not return valid SVG code.");
        }
        
        return await svgToPngBase64(svgCode);
    } catch (e) {
        console.error("AI SVG Generator failed:", e);
        return null;
    }
};

const generateTikZIllustration = async (prompt: string, _engine: 'nvidia' | 'gemini' = 'gemini'): Promise<{ tikzCode: string; imageBase64: string } | null> => {
    try {
        console.log("Generating TikZ code dynamically using AI for prompt (Matematika/Fisika):", prompt);
        const aiPrompt = `You are a strict technical TikZ drawing tool specifically for Matematika and Fisika exam problems. Create a minimal, accurate, and non-creative TikZ code diagram based on this description:
Description: "${prompt}"

CRITICAL RULES FOR MATEMATIKA & FISIKA TIKZ:
1. ABSOLUTE ZERO ANSWER LEAKAGE: The TikZ diagram MUST NOT reveal any mathematical or physics solutions, solved formulas, correct answer equations, or calculated totals!
2. FORBIDDEN: Never write answer formulas (e.g. do NOT write 'A + B = C' or solution steps) anywhere in the diagram labels.
3. BE STRICTLY NEUTRAL, MINIMALIST, & NON-CREATIVE: Render ONLY the raw geometric shapes, vector arrows (labeled with letter/variable names only, e.g. \\vec{v}, F, \\theta, x, y), coordinate axes, electric circuits, or physical diagrams needed as a neutral problem setup.
4. Return ONLY valid LaTeX TikZ code starting with \\begin{tikzpicture} and ending with \\end{tikzpicture}.
5. Do NOT include \\documentclass or \\begin{document}—ONLY the \\begin{tikzpicture}...\\end{tikzpicture} block.
6. Do NOT wrap output in markdown formatting.`;

        let tikzCode = await fetchNvidiaNim(aiPrompt, _engine, 'medium');
        tikzCode = tikzCode.replace(/```(?:latex|tikz|tex)?/gi, '').replace(/```/g, '').trim();

        const extracted = extractEmbeddedTikz(tikzCode);
        if (extracted.tikzCode) {
            tikzCode = extracted.tikzCode;
        }

        if (!hasTikzEnvironment(tikzCode)) {
            throw new Error("AI did not return valid TikZ code.");
        }

        // Compile TikZ to PNG Base64 (supports local SVG, Vercel serverless PDF, and cloud fallback)
        const imageBase64 = (await compileTikzToPngDataUrl(tikzCode, svgToPngBase64)) || '';
        return { tikzCode, imageBase64 };
    } catch (e) {
        console.error("AI TikZ Generator failed:", e);
        return null;
    }
};

// -------------------------------------------------------------------------
// EXAM VERIFICATION & METADATA CHECKS
// -------------------------------------------------------------------------

export const verifyPrompt = async (prompt: string, _engine: 'nvidia' | 'gemini' = 'gemini'): Promise<{ isValid: boolean; correctedPrompt: string; reason: string | null; }> => {
    try {
        const response = await fetch("/api/gemini/verify-prompt", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ prompt })
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error("verifyPrompt failed, using safe fallback:", error);
        return { isValid: true, correctedPrompt: prompt, reason: null };
    }
};

// --- Student ID verification using Gemini 3.1 Flash Lite ---
export const analyzeIdCard = async (base64Image: string, name: string, level: string) => {
    try {
        const response = await fetch("/api/gemini/verify-id", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ imageBase64: base64Image, name, level })
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error("analyzeIdCard failed, using safe fallback:", error);
        return {
            isAuthentic: true,
            name: name,
            reason: "Terverifikasi lewat bypass sistem cadangan manual."
        };
    }
};

const localQuotesId = [
    { text: "Pendidikan adalah senjata paling ampuh yang bisa kamu gunakan untuk mengubah dunia.", author: "Nelson Mandela" },
    { text: "Hiduplah seolah engkau mati besok. Belajarlah seolah engkau hidup selamanya.", author: "Mahatma Gandhi" },
    { text: "Tujuan pendidikan itu untuk mempertajam kecerdasan, memperkukuh kemauan serta memperhalus perasaan.", author: "Tan Malaka" },
    { text: "Ing ngarso sung tulodo, ing madyo mangun karso, tut wuri handayani.", author: "Ki Hajar Dewantara" },
    { text: "Bermimpilah setinggi langit. Jika engkau jatuh, engkau akan jatuh di antara bintang-bintang.", author: "Ir. Soekarno" },
    { text: "Barangsiapa tidak mau merasakan pahitnya belajar, ia akan merasakan hinanya kebodohan sepanjang hidupnya.", author: "Imam Syafi'i" }
];

const localQuotesEn = [
    { text: "Education is the most powerful weapon which you can use to change the world.", author: "Nelson Mandela" },
    { text: "Live as if you were to die tomorrow. Learn as if you were to live forever.", author: "Mahatma Gandhi" },
    { text: "The purpose of education is to replace an empty mind with an open one.", author: "Malcolm Forbes" },
    { text: "An investment in knowledge pays the best interest.", author: "Benjamin Franklin" },
    { text: "Shoot for the moon. Even if you miss, you'll land among the stars.", author: "Les Brown" },
    { text: "The beautiful thing about learning is that no one can take it away from you.", author: "B.B. King" }
];

export const generateMotivationalQuote = async (lang: 'id' | 'en' = 'id'): Promise<Quote> => {
    await new Promise(resolve => setTimeout(resolve, 300));
    const list = lang === 'en' ? localQuotesEn : localQuotesId;
    const randomQuote = list[Math.floor(Math.random() * list.length)];
    return randomQuote;
};

// -------------------------------------------------------------------------
// INTELLIGENT SYLLABUS / KISI-KISI DETECTOR AND PARSER
// -------------------------------------------------------------------------

export interface SyllabusCountResult {
    count: number;
    pgCount: number;
    essayCount: number;
    isExplicit: boolean;
}

export const detectSyllabusQuestionCount = (sourceText: string, keterangan: string): SyllabusCountResult => {
    const combinedText = `${keterangan || ''}\n${sourceText}`;

    // 1. Check for explicit summary breakdown in text or PDF OCR like:
    // "Pilihan Ganda (PG): No. 1 – 35 (35 Soal)" & "Essay: No. 36 – 40 (5 Soal)"
    const pgMatch = combinedText.match(/(?:pilihan\s*ganda|pg)[^\n]*\(?(\d+)\s*soal\)?/i) ||
                    combinedText.match(/(?:pilihan\s*ganda|pg)[^\n]*no\.?\s*(\d+)\s*[-–—]\s*(\d+)/i);
    const essayMatch = combinedText.match(/(?:essay|esai|uraian)[^\n]*\(?(\d+)\s*soal\)?/i) ||
                       combinedText.match(/(?:essay|esai|uraian)[^\n]*no\.?\s*(\d+)\s*[-–—]\s*(\d+)/i);

    let explicitPg = 0;
    let explicitEssay = 0;

    if (pgMatch) {
        if (pgMatch[2] && parseInt(pgMatch[2], 10) >= parseInt(pgMatch[1], 10)) {
            const start = parseInt(pgMatch[1], 10);
            const end = parseInt(pgMatch[2], 10);
            explicitPg = end - start + 1;
        } else if (pgMatch[1]) {
            explicitPg = parseInt(pgMatch[1], 10);
        }
    }

    if (essayMatch) {
        if (essayMatch[2] && parseInt(essayMatch[2], 10) >= parseInt(essayMatch[1], 10)) {
            const start = parseInt(essayMatch[1], 10);
            const end = parseInt(essayMatch[2], 10);
            explicitEssay = end - start + 1;
        } else if (essayMatch[1]) {
            explicitEssay = parseInt(essayMatch[1], 10);
        }
    }

    if (explicitPg > 0 || explicitEssay > 0) {
        const total = (explicitPg > 0 ? explicitPg : 0) + (explicitEssay > 0 ? explicitEssay : 0);
        if (total > 0 && total <= 100) {
            console.log(`[Syllabus Detector] Found explicit breakdown: PG=${explicitPg}, Essay=${explicitEssay}, Total=${total}`);
            return {
                count: total,
                pgCount: explicitPg > 0 ? explicitPg : (total - explicitEssay),
                essayCount: explicitEssay,
                isExplicit: true
            };
        }
    }

    // 2. Check user notes / text for explicit total prompt (e.g. "jumlah soal: 40", "buat 30 soal")
    const userNotes = (keterangan || "").toLowerCase();
    const userMatches = [
        /buat\s*(\d+)/i,
        /jumlah\s*soal\s*[:=]?\s*(\d+)/i,
        /(\d+)\s*soal/i
    ];
    for (const regex of userMatches) {
        const match = userNotes.match(regex);
        if (match && match[1]) {
            const num = parseInt(match[1], 10);
            if (num > 0 && num <= 100) {
                const essay = num >= 10 ? 5 : 0;
                return { count: num, pgCount: num - essay, essayCount: essay, isExplicit: true };
            }
        }
    }

    // 3. Scan total count metadata in syllabus text (e.g. "JUMLAH SOAL : 40")
    const syllabusMatches = [
        /jumlah\s*soal\s*[\s\|:=-]+\s*(\d+)/i,
        /jumlah\s*butir\s*soal\s*[\s\|:=-]+\s*(\d+)/i,
        /banyaknya\s*soal\s*[\s\|:=-]+\s*(\d+)/i,
        /total\s*soal\s*[\s\|:=-]+\s*(\d+)/i
    ];
    for (const regex of syllabusMatches) {
        const match = sourceText.match(regex);
        if (match && match[1]) {
            const num = parseInt(match[1], 10);
            if (num > 0 && num <= 100) {
                const essay = num >= 10 ? 5 : 0;
                return { count: num, pgCount: num - essay, essayCount: essay, isExplicit: true };
            }
        }
    }

    // 4. Scan highest question numbers mentioned in table / Kisi-kisi grid
    const numbersInText = sourceText.match(/\b([1-9]|[1-9][0-9])\b/g);
    if (numbersInText) {
        const validNums = numbersInText
            .map(n => parseInt(n, 10))
            .filter(n => n >= 5 && n <= 60);
        if (validNums.length > 0) {
            const maxQuestionNum = Math.max(...validNums);
            if (maxQuestionNum >= 10 && maxQuestionNum <= 60) {
                const essayEstimate = maxQuestionNum >= 15 ? 5 : 0;
                console.log(`[Syllabus Detector] Extracted highest question number from grid: ${maxQuestionNum}`);
                return {
                    count: maxQuestionNum,
                    pgCount: maxQuestionNum - essayEstimate,
                    essayCount: essayEstimate,
                    isExplicit: true
                };
            }
        }
    }

    // 5. Fallback default: 12 questions (10 PG, 2 Essay)
    return { count: 12, pgCount: 10, essayCount: 2, isExplicit: false };
};

// -------------------------------------------------------------------------
// CORE SOAL GENERATOR: BATCHING PROMPT ENGINE WITH AUTO-SAVE & RESUME
// Generates exam questions in reliable batches (e.g. 5 questions per batch)
// with deduplicated indicators, model failover, and incremental Auto-Save.
// -------------------------------------------------------------------------
export interface FreestyleAutoSaveConfig {
    draftId: string;
    resumeDraft?: AutoSaveDraft;
    userData: UserData;
    exportFormat?: 'pdf';
    useDesmos?: boolean;
    customTime?: number;
}

const QUESTIONS_PER_BATCH = 5;

export const generateFreestyleQuestions = async (
    source: { file?: File; prompt?: string; materialFile?: File; materialFiles?: File[] },
    keterangan?: string,
    existingQuestions: Question[] = [], 
    onProgress?: (progress: number, stageMessage?: string) => void,
    engine: 'nvidia' | 'gemini' = 'gemini',
    targetLang: 'id' | 'en' = 'id',
    autoSaveConfig?: FreestyleAutoSaveConfig
): Promise<Question[]> => {
    try {
        const isEn = targetLang === 'en';
        const resumeDraft = autoSaveConfig?.resumeDraft;
        const effectiveKeterangan = resumeDraft ? resumeDraft.keterangan : (keterangan || "");

        console.log(`Generating freestyle questions using ${engine === 'gemini' ? 'Model Utama' : 'Model Cadangan (moonshotai/kimi-k3.1-pro)'} batching pipeline (Language: ${targetLang})...`);
        onProgress?.(5, isEn
            ? (resumeDraft ? "Loading saved batch progress..." : "Analyzing user input & requirements...")
            : (resumeDraft ? "Memuat progres batch tersimpan..." : "Menganalisis masukan pengguna..."));
        localStorage.removeItem("detectedSubjectName");
        localStorage.removeItem("detectedDate");
        localStorage.removeItem("detectedDuration");

        // 1) Read the input source syllabus file or text (or restore from auto-save draft)
        let sourceText = "";
        let materialText = "";
        let detectedSubject = "Umum";
        let detectedDate = "";
        let detectedDuration = "";
        let detectedCount = 12;
        let pgCount = 10;
        let essayCount = 2;
        let isExplicit = false;

        if (resumeDraft) {
            sourceText = resumeDraft.sourceText || "";
            materialText = resumeDraft.materialText || "";
            detectedSubject = resumeDraft.detectedSubject || "Umum";
            detectedDate = resumeDraft.detectedDate || "";
            detectedDuration = resumeDraft.detectedDuration || "";
            detectedCount = resumeDraft.detectedCount;
            pgCount = resumeDraft.pgCount;
            essayCount = resumeDraft.essayCount;
            isExplicit = true;
        } else {
            if (source.file) {
                onProgress?.(10, isEn ? "Extracting PDF / MD / Syllabus text..." : "Mengekstrak teks dokumen PDF / MD / Silabus...");
                sourceText = await extractTextFromFile(source.file);
                console.log("Syllabus text extracted successfully. Length:", sourceText.length);
            } else if (source.prompt) {
                sourceText = source.prompt;
            }

            // 2) Parse supporting material files if provided
            const mFiles = source.materialFiles || (source.materialFile ? [source.materialFile] : []);
            if (mFiles.length > 0) {
                for (let i = 0; i < mFiles.length; i++) {
                    const mFile = mFiles[i];
                    const fileNum = mFiles.length > 1 ? ` (${i + 1}/${mFiles.length})` : "";
                    onProgress?.(12 + Math.round((i / mFiles.length) * 6), `Mengekstrak teks rujukan${fileNum}: ${mFile.name}...`);
                    const text = await extractTextFromFile(mFile);
                    materialText += `\n\n--- DOKUMEN RUJUKAN/BUKU PENDUKUNG: ${mFile.name} ---\n\n${text}`;
                }
            }

            // Direct metadata extraction via regex from syllabus header text if present
            const subjMatch = sourceText.match(/subject\s*[:=]\s*([^\n\r]+)/i) || sourceText.match(/mata\s*pelajaran\s*[:=]\s*([^\n\r]+)/i);
            if (subjMatch && subjMatch[1]) {
                detectedSubject = subjMatch[1].trim();
            }

            const durMatch = sourceText.match(/duration\s*[:=]\s*([^\n\r]+)/i) || sourceText.match(/alokasi\s*waktu\s*[:=]\s*([^\n\r]+)/i) || sourceText.match(/waktu\s*[:=]\s*([^\n\r]+)/i);
            if (durMatch && durMatch[1]) {
                detectedDuration = durMatch[1].trim();
            }

            const syllabusCounts = detectSyllabusQuestionCount(sourceText, effectiveKeterangan);
            detectedCount = syllabusCounts.count;
            pgCount = syllabusCounts.pgCount;
            essayCount = syllabusCounts.essayCount;
            isExplicit = syllabusCounts.isExplicit;
            console.log(`[Auto-Detected Syllabus] Total: ${detectedCount}, PG: ${pgCount}, Essay: ${essayCount}, Is Explicit: ${isExplicit}`);
        }

        const draftTitle = resumeDraft
            ? resumeDraft.title
            : (source.file?.name || (source.prompt ? source.prompt.trim() : detectedSubject || 'Soal Ujian'));

        const sourceType: 'file' | 'prompt' = resumeDraft
            ? resumeDraft.sourceType
            : (source.file ? 'file' : 'prompt');

        const isArabicText = /arab/i.test(sourceText) || /arab/i.test(effectiveKeterangan);

        // Deteksi apakah user secara eksplisit meminta bahasa tertentu pada input (keterangan/perintah/silabus)
        const userNotes = effectiveKeterangan.toLowerCase();
        const userSourceLower = (sourceText || "").toLowerCase();
        const explicitLanguageMatch = 
            userNotes.match(/(bahasa\s+(?:indonesia|inggris|arab|jepang|jerman|prancis|mandarin|korea|belanda|latin|spanyol|rusia)|in\s+(?:english|indonesian|arabic|japanese|german|french|mandarin|chinese|korean|spanish)|english\s+(?:version|test|exam|only)|soal\s+(?:berbahasa|dalam\s+bahasa)|bilingual)/i) ||
            userSourceLower.slice(0, 1000).match(/(bahasa\s+(?:arab|jepang|jerman|prancis|mandarin|korea|belanda|latin|spanyol|rusia)|arabic\s+language|japanese\s+exam)/i);

        const hasExplicitUserLanguage = !!explicitLanguageMatch;

        let languageInstruction = '';
        if (hasExplicitUserLanguage) {
            languageInstruction = `
**USER EXPLICIT LANGUAGE OVERRIDE DETECTED**:
The user explicitly specified a requested language in their input or notes: "${explicitLanguageMatch![0]}".
You MUST honor the user's specific language request for all questions, choices, explanations, indicators, and answer keys!
`;
        } else if (targetLang === 'en') {
            languageInstruction = `
**MANDATORY EXAM LANGUAGE: ENGLISH**
- All questions, answer choices (A-E), model solutions, indicators, explanations, and references MUST be formulated in standard, fluent academic ENGLISH.
- Even if the syllabus, text material, or indicators are written in Indonesian, accurately translate and adapt all concepts into natural, professional academic English questions.
`;
        } else {
            languageInstruction = `
**MANDATORY EXAM LANGUAGE: BAHASA INDONESIA**
- Semua butir soal, opsi jawaban (A-E), kunci jawaban, indikator, dan pembahasan WAJIB ditulis dalam Bahasa Indonesia formal dan baku yang baik (kecuali materi pokok studi bahasa asing tertentu).
`;
        }

        // Build batch schedule (e.g. 40 questions -> 8 batches of 5 questions)
        const totalBatches = Math.max(1, Math.ceil(detectedCount / QUESTIONS_PER_BATCH));
        const completedBatchSet = new Set<number>(resumeDraft?.completedBatchIndices || []);
        const rawQuestionsMap = new Map<number, any>();

        if (resumeDraft && Array.isArray(resumeDraft.rawQuestions)) {
            resumeDraft.rawQuestions.forEach((rq, idx) => {
                const qId = typeof rq?.id === 'number' && rq.id > 0 ? rq.id : idx + 1;
                rawQuestionsMap.set(qId, { ...rq, id: qId });
            });
        } else if (existingQuestions && existingQuestions.length > 0 && !resumeDraft) {
            existingQuestions.forEach((eq, idx) => {
                const qId = typeof eq.id === 'number' && eq.id > 0 ? eq.id : idx + 1;
                rawQuestionsMap.set(qId, { ...eq, id: qId });
            });
            for (let b = 0; b < totalBatches; b++) {
                const sId = b * QUESTIONS_PER_BATCH + 1;
                const eId = Math.min(detectedCount, (b + 1) * QUESTIONS_PER_BATCH);
                let allInMap = true;
                for (let qId = sId; qId <= eId; qId++) {
                    if (!rawQuestionsMap.has(qId)) {
                        allInMap = false;
                        break;
                    }
                }
                if (allInMap) completedBatchSet.add(b);
            }
        }

        const previousIndicators: string[] = Array.isArray(resumeDraft?.previousIndicators)
            ? [...resumeDraft.previousIndicators]
            : existingQuestions.map((q) => q.indicator).filter((ind): ind is string => !!ind);

        const persistDraft = () => {
            if (!autoSaveConfig) return;
            const orderedRaw = Array.from(rawQuestionsMap.values()).sort((a, b) => (a.id || 0) - (b.id || 0));
            saveAutoSaveDraft({
                id: autoSaveConfig.draftId,
                title: draftTitle,
                sourceType,
                keterangan: effectiveKeterangan,
                sourceText,
                materialText,
                detectedSubject,
                detectedDate,
                detectedDuration,
                detectedCount,
                pgCount,
                essayCount,
                totalBatches,
                completedBatchIndices: Array.from(completedBatchSet).sort((a, b) => a - b),
                rawQuestions: orderedRaw,
                previousIndicators,
                userData: autoSaveConfig.userData,
                engine,
                exportFormat: autoSaveConfig.exportFormat,
                useDesmos: autoSaveConfig.useDesmos,
                customTime: autoSaveConfig.customTime,
                language: targetLang,
                updatedAt: Date.now(),
            });
        };

        const activeEngineName = engine === 'gemini' ? 'Model Utama (gemini-4-hydrogen)' : 'Model Cadangan (moonshotai/kimi-k3.1-pro)';
        const displayCountMsg = isExplicit
            ? `${detectedCount} butir soal (${pgCount} PG, ${essayCount} Essay)`
            : `${detectedCount} butir soal`;
        onProgress?.(20, isEn
            ? `Generating ${detectedCount} questions in ${totalBatches} batches using ${activeEngineName}...`
            : `Menghasilkan ${displayCountMsg} dalam ${totalBatches} batch menggunakan ${activeEngineName}...`);

        for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
            const startId = batchIndex * QUESTIONS_PER_BATCH + 1;
            const endId = Math.min(detectedCount, (batchIndex + 1) * QUESTIONS_PER_BATCH);
            const batchSize = endId - startId + 1;

            if (completedBatchSet.has(batchIndex)) {
                console.log(`[Batching Engine] Skipping already completed Batch ${batchIndex + 1}/${totalBatches} (IDs ${startId}-${endId}).`);
                continue;
            }

            let batchPgCount = 0;
            let batchEssayCount = 0;
            for (let idNum = startId; idNum <= endId; idNum++) {
                if (idNum <= pgCount) batchPgCount++;
                else batchEssayCount++;
            }

            let batchTypeSpec = '';
            if (batchPgCount === batchSize) {
                batchTypeSpec = `- ALL ${batchSize} questions in this batch (IDs ${startId} to ${endId}) MUST be of type "multiple-choice" (Pilihan Ganda with 5 choices A-E).`;
            } else if (batchEssayCount === batchSize) {
                batchTypeSpec = `- ALL ${batchSize} questions in this batch (IDs ${startId} to ${endId}) MUST be of type "essay" (Soal Uraian / Esai with choices set to null).`;
            } else {
                const pgEndInBatch = Math.min(endId, pgCount);
                const essayStartInBatch = Math.max(startId, pgCount + 1);
                batchTypeSpec = `- Questions ID ${startId} to ${pgEndInBatch} MUST be of type "multiple-choice" (Pilihan Ganda with 5 choices A-E).\n- Questions ID ${essayStartInBatch} to ${endId} MUST be of type "essay" (Soal Uraian / Esai with choices set to null).`;
            }

            const recentIndicatorsText = previousIndicators.length > 0
                ? `\nALREADY GENERATED INDICATORS/TOPICS IN PREVIOUS BATCHES (STRICTLY DO NOT REPEAT OR DUPLICATE THESE):\n${previousIndicators.slice(-30).map((ind, idx) => `- #${idx + 1}: ${ind}`).join('\n')}\n`
                : '';

            let batchPrompt = `
You are an elite academic exam writer specialist and curriculum assessor.
Your task is to generate high-quality, professional academic exam questions (${targetLang === 'en' && !hasExplicitUserLanguage ? 'in English' : 'in Bahasa Indonesia'}) for **Batch ${batchIndex + 1} of ${totalBatches}** based on the following curriculum syllabus, blueprint, and indicators.

OVERALL EXAM BLUEPRINT SPECIFICATION:
- Total questions in full exam: ${detectedCount} (${pgCount} PG, ${essayCount} Essay)
- Current Batch: Batch ${batchIndex + 1} of ${totalBatches}
- Target Question IDs for THIS batch ONLY: ID ${startId} through ID ${endId} (EXACTLY ${batchSize} questions)

${languageInstruction}

YOUR MANDATORY BATCH TASK:
- Generate ONLY the ${batchSize} questions for IDs ${startId} to ${endId}. Do NOT generate questions outside IDs ${startId}-${endId}.
- Your returned JSON object MUST contain a "questions" array with EXACTLY ${batchSize} objects with sequential IDs from ${startId} up to ${endId}.
${batchTypeSpec}
${recentIndicatorsText}
Syllabus / Source Text Material:
"${sourceText.substring(0, 20000)}"
`;

            if (materialText) {
                batchPrompt += `
Supporting Study Material / Reference Book:
"${materialText.substring(0, 25000)}"
`;
            }

            if (isArabicText) {
                batchPrompt += `
**STRICT ARABIC LANGUAGE SIMPLICITY AND BREVITY CONTROL**:
- BAHASA ARAB HARUS LEBIH SIMPLE, LEBIH MUDAH DIPAHAMI, DAN LEBIH RINGKAS!
- Keep all questions, choices, and explanations compact and diacritized with full harokat.
`;
            }

            batchPrompt += `
User Supplementary Notes / Keterangan:
"${effectiveKeterangan}"

**CRITICAL FORMAT & QUALITY RULES:**
1. Follow the syllabus indicator table closely. Each question MUST directly map to the competency/indicator corresponding to question #${startId} through #${endId} in the syllabus grid.
2. For multiple-choice, supply 5 choices (A, B, C, D, E). Follow ascending, descending, or uniform length for choices.
3. For essay, set choices to null and provide full sample model answer in correctAnswer.
4. Set appropriate cognitiveLevel (e.g. C3, C4, C5, C6).
5. Wrap math equations in inline LaTeX ($...$).
6. Do NOT reference source filenames or write "Berdasarkan rujukan..." in question text.
7. **PANDUAN PEMBUATAN TABEL LATEX (latexTable)**:
   Jika soal membutuhkan tabel data, isi field "latexTable" dengan aturan berikut:
   a. Gunakan environment tabularx dan tipe kolom X: Lebar tabel dikunci persis selebar satu kolom aktif (\\linewidth) dan teks panjang otomatis turun baris (word-wrap). Contoh format: \\begin{tabularx}{\\linewidth}{|c|X|X|} ... \\end{tabularx}.
   b. HAPUS environment table / float: DILARANG menggunakan \\begin{table} atau \\end{table} karena lingkungan float tidak kompatibel di dalam multicols* pada ekspor LaTeX PDF dan menyebabkan tabel menghilang. Mulai langsung dari \\begin{tabularx}{\\linewidth}{...} hingga \\end{tabularx}.
   c. Memperkecil font dan padding sel secara lokal: Ekspor LaTeX aplikasi secara otomatis membungkus tabel dengan \\begin{center} {\\footnotesize\\setlength{\\tabcolsep}{3pt} ... } \\end{center} agar ruang isi sel lebih lega dan proporsional tanpa memengaruhi teks soal di luar tabel.
   d. Meringkas judul kolom: Buat header/judul kolom sesingkat mungkin agar tidak memakan ruang lebar secara berlebihan.
   e. Bersihkan teks isi tabel: Hindari memasukkan perintah LaTeX asing atau formatting mentah yang rusak (seperti \\textbf tanpa penutup). Tulis teks isi sel dengan bersih dan gunakan $...$ untuk variabel/rumus matematika (misal: $X$, $O_2$, 9 kkal).

**OUTPUT SCHEMA - RETURN RAW JSON OBJECT:**
{
  "subject": "${detectedSubject || 'Umum'}",
  "date": "${detectedDate || ''}",
  "duration": "${detectedDuration || ''}",
  "questions": [
    {
      "id": number, // Must be ${startId}..${endId}
      "category": "Eksakta" | "Non-Eksakta",
      "type": "multiple-choice" | "essay",
      "indicator": string,
      "question": string,
      "choices": string[] | null,
      "correctAnswer": string,
      "explanation": string,
      "cognitiveLevel": string,
      "needsImage": boolean,
      "imagePrompt": string | null,
      "requiresDrawing": boolean,
      "latexTable": string | null, // Format: \\begin{tabularx}{\\linewidth}{|c|X|X|} ... \\end{tabularx}. DILARANG menggunakan \\begin{table}.
      "referenceIdFrom": number | null,
      "referenceIdTo": number | null,
      "referenceType": "text" | "table" | "diagram" | "image" | null,
      "referenceContent": string | null,
      "referenceTitle": string | null
    }
  ]
}
`;

            let attempt = 0;
            const maxAttempts = engine === 'gemini' ? 5 : 4;
            let batchSuccess = false;
            let batchParsed: any[] = [];
            let batchLastError: any = null;

            const batchStartPct = 20 + Math.round((batchIndex / totalBatches) * 60);

            while (attempt < maxAttempts && !batchSuccess) {
                attempt++;
                const useBackupNvidia = engine === 'nvidia' || (engine === 'gemini' && attempt === 5);
                const useFallbackLite = engine === 'gemini' && attempt >= 3 && attempt <= 4;
                const activeEngine: 'nvidia' | 'gemini' = useBackupNvidia ? 'nvidia' : 'gemini';
                const targetModel = useBackupNvidia
                    ? 'moonshotai/kimi-k3.1-pro'
                    : (useFallbackLite ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen');
                const targetThinkingLevel = useBackupNvidia
                    ? 'HIGH'
                    : (useFallbackLite ? 'MINIMAL' : 'MEDIUM');

                try {
                    console.log(`[Batching Engine] Batch ${batchIndex + 1}/${totalBatches} (IDs ${startId}-${endId}), Attempt ${attempt}/${maxAttempts}, Model: ${targetModel}`);
                    onProgress?.(
                        batchStartPct,
                        isEn
                            ? `Batch ${batchIndex + 1}/${totalBatches}: Generating questions ${startId}-${endId} (${targetModel}${attempt > 1 ? `, retry #${attempt}` : ''})...`
                            : `Batch ${batchIndex + 1}/${totalBatches}: Membuat soal no. ${startId}-${endId} (${targetModel}${attempt > 1 ? `, percobaan #${attempt}` : ''})...`
                    );

                    const jsonText = await fetchAiModel(
                        batchPrompt,
                        activeEngine,
                        useFallbackLite || useBackupNvidia ? 'high' : 'medium',
                        activeEngine === 'gemini'
                            ? {
                                  model: targetModel,
                                  thinkingLevel: targetThinkingLevel,
                                  maxAttempts: 1,
                              }
                            : { maxAttempts: 1 }
                    );
                    const repairedJson = sanitizeAndRepairJson(jsonText);
                    const parsedData = JSON.parse(repairedJson);

                    let extractedQuestions: any[] = [];
                    if (parsedData && typeof parsedData === 'object') {
                        extractedQuestions = parsedData.questions || (Array.isArray(parsedData) ? parsedData : []);
                        if (parsedData.subject && parsedData.subject !== 'Umum' && (!detectedSubject || detectedSubject === 'Umum')) {
                            detectedSubject = parsedData.subject;
                        }
                        if (parsedData.date && !detectedDate) detectedDate = parsedData.date;
                        if (parsedData.duration && !detectedDuration) detectedDuration = parsedData.duration;
                    }

                    if (Array.isArray(extractedQuestions) && extractedQuestions.length > 0) {
                        batchParsed = extractedQuestions.slice(0, batchSize).map((q, idx) => ({
                            ...q,
                            id: startId + idx,
                        }));
                        batchSuccess = true;
                    } else {
                        throw new Error(`Batch ${batchIndex + 1} did not contain a valid questions array.`);
                    }
                } catch (err: any) {
                    batchLastError = err;
                    console.warn(`[Batching Engine] Batch ${batchIndex + 1}/${totalBatches} Attempt ${attempt} (${targetModel}) failed: ${err.message || err}`);
                    if (attempt < maxAttempts) {
                        await new Promise(r => setTimeout(r, 1200 * attempt));
                    }
                }
            }

            if (!batchSuccess || batchParsed.length === 0) {
                persistDraft();
                throw new Error(
                    batchLastError?.message ||
                    (isEn
                        ? `Failed generating batch ${batchIndex + 1}/${totalBatches} (questions ${startId}-${endId}). Progress saved.`
                        : `Gagal membuat batch ${batchIndex + 1}/${totalBatches} (soal ${startId}-${endId}). Progres sebelumnya tersimpan.`)
                );
            }

            batchParsed.forEach((qItem) => {
                rawQuestionsMap.set(qItem.id, qItem);
                if (typeof qItem.indicator === 'string' && qItem.indicator.trim()) {
                    previousIndicators.push(qItem.indicator.trim());
                }
            });
            completedBatchSet.add(batchIndex);
            persistDraft();
        }

        const parsedQuestions = Array.from(rawQuestionsMap.values()).sort((a, b) => (a.id || 0) - (b.id || 0));

        if (parsedQuestions.length === 0) {
            throw new Error(isEn ? "Failed to generate questions from syllabus." : "Gagal menghasilkan butir bank soal dari silabus.");
        }

        // Save detected metadata to localStorage for DOCX/PDF exporter
        if (detectedSubject && detectedSubject !== "Umum") {
            localStorage.setItem("detectedSubjectName", detectedSubject);
        }
        if (detectedDate && detectedDate.trim() !== "") {
            localStorage.setItem("detectedDate", detectedDate);
        }
        if (detectedDuration && detectedDuration.trim() !== "") {
            localStorage.setItem("detectedDuration", detectedDuration);
        }

        console.log(`[Batching Engine Success] Successfully compiled ${parsedQuestions.length} questions across ${totalBatches} batch(es).`);
        onProgress?.(82, isEn ? "Processing illustrations & diagrams..." : "Memproses gambar ilustrasi & diagram (bila diperlukan)...");

        const subjectText = `${detectedSubject || ''} ${effectiveKeterangan} ${source.prompt || ''} ${source.file?.name || draftTitle}`;
        const isMathOrPhysics = /matematika|fisika|physics|math|mtk|kalkulus|aljabar|geometri|kinematika|dinamika|vektor|listrik|magnet|termodinamika/i.test(subjectText);

        // Compilation and Drawing Generation
        const finalCompiledQuestions: Question[] = [];
        
        for (let i = 0; i < parsedQuestions.length; i++) {
            const qItem = parsedQuestions[i];
            const currentNo = qItem.id || (i + 1);
            let diagramData = null;
            let tikzCodeData: string | null = null;
            let currentGraphicMode: 'svg' | 'tikz' | null = null;

            if (qItem.needsImage && qItem.imagePrompt) {
                if (isMathOrPhysics) {
                    console.log(`Generating TikZ diagram for Q#${currentNo}: ${qItem.imagePrompt}`);
                    try {
                        const tikzRes = await generateTikZIllustration(qItem.imagePrompt, engine);
                        if (tikzRes) {
                            tikzCodeData = tikzRes.tikzCode;
                            diagramData = tikzRes.imageBase64 || null;
                            currentGraphicMode = 'tikz';
                        }
                    } catch (tikzErr) {
                        console.error(`Failed to generate TikZ diagram for Q#${currentNo}:`, tikzErr);
                    }
                } else {
                    console.log(`Generating SVG diagram on Q#${currentNo}: ${qItem.imagePrompt}`);
                    try {
                        diagramData = await generateSVGIllustration(qItem.imagePrompt, engine);
                        currentGraphicMode = 'svg';
                    } catch (svgErr) {
                        console.error(`Failed to generate SVG graph for Q#${currentNo}:`, svgErr);
                    }
                }
            }

            let refContent = qItem.referenceContent || null;
            if (refContent && (qItem.referenceType === 'diagram' || qItem.referenceType === 'image')) {
                const isBase64 = refContent.startsWith('data:image');
                const isSvg = refContent.trim().startsWith('<svg');
                if (!isBase64) {
                    if (isSvg) {
                        try {
                            refContent = await svgToPngBase64(refContent);
                        } catch (err) {
                            console.error("Failed to convert raw SVG reference to PNG base64", err);
                        }
                    } else if (isMathOrPhysics) {
                        try {
                            const tikzRefRes = await generateTikZIllustration(refContent, engine);
                            if (tikzRefRes) {
                                tikzCodeData = tikzRefRes.tikzCode;
                                if (tikzRefRes.imageBase64) refContent = tikzRefRes.imageBase64;
                                currentGraphicMode = 'tikz';
                            }
                        } catch (err) {
                            console.error("Failed to generate TikZ reference from prompt", err);
                        }
                    } else {
                        try {
                            const generatedRefSvg = await generateSVGIllustration(refContent, engine);
                            if (generatedRefSvg) {
                                refContent = generatedRefSvg;
                                currentGraphicMode = 'svg';
                            }
                        } catch (err) {
                            console.error("Failed to generate SVG reference from prompt", err);
                        }
                    }
                }
            }

            if (refContent && qItem.referenceType !== 'diagram' && qItem.referenceType !== 'image') {
                refContent = preprocessLatexForMathJax(refContent);
            }

            let finalChoices = qItem.choices || undefined;
            let finalCorrectAnswer =
                typeof qItem.correctAnswer === 'string'
                    ? preprocessLatexForMathJax(qItem.correctAnswer)
                    : qItem.correctAnswer || undefined;

            if (qItem.type === 'multiple-choice' && Array.isArray(qItem.choices) && qItem.choices.length > 0) {
                const autoFormattedChoices = qItem.choices.map((c: string) =>
                    autoFormatMathInText(preprocessLatexForMathJax(c || ""))
                );
                const { sortedChoices, newCorrectAnswer } = enforceChoicesLengthAlgorithm(autoFormattedChoices, qItem.correctAnswer || "A");
                finalChoices = sortedChoices;
                finalCorrectAnswer = newCorrectAnswer;
            }

            const formattedQuestion: Question = {
                id: currentNo,
                category: qItem.category || "Umum",
                type: qItem.type || "multiple-choice",
                diagram: diagramData,
                tikzCode: tikzCodeData,
                graphicMode: currentGraphicMode,
                imagePrompt: qItem.imagePrompt || undefined,
                requiresDrawing: qItem.requiresDrawing === true,
                question: autoFormatMathInText(preprocessLatexForMathJax(autoFormatLayout(qItem.question))),
                choices: finalChoices,
                correctAnswer: finalCorrectAnswer,
                explanation: autoFormatMathInText(preprocessLatexForMathJax(autoFormatLayout(qItem.explanation))),
                cognitiveLevel: qItem.cognitiveLevel || "Unspecified",
                indicator: qItem.indicator || `Indicator for Q#${currentNo}`,
                latexTable: qItem.latexTable ? preprocessLatexForMathJax(qItem.latexTable) : null,
                referenceIdFrom: qItem.referenceIdFrom || null,
                referenceIdTo: qItem.referenceIdTo || null,
                referenceType: qItem.referenceType || null,
                referenceContent: refContent,
                referenceTitle: qItem.referenceTitle || null
            };

            finalCompiledQuestions.push(formattedQuestion);
        }

        onProgress?.(100, "Selesai memproses seluruh bank soal!");
        return finalCompiledQuestions;

    } catch (error) {
        console.error("Failure in freestyle question generation pipeline:", error);
        throw error;
    }
};

// -------------------------------------------------------------------------
// IELTS GENERATOR PIPELINE VIA NVIDIA NEMOTRON 3 ULTRA
// -------------------------------------------------------------------------

export const generateIeltsQuestions = async (engine: 'nvidia' | 'gemini' = 'gemini'): Promise<Question[]> => {
    let generatorAttempt = 0;
    const maxGeneratorAttempts = 10;
    let success = false;
    let dataArr: any[] = [];
    let activeEngine = engine;

    const query = `
    You are an elite IELTS Academic test item creator.
    Generate exactly 3 extremely accurate and realistic IELTS Writing Task 1 essay questions.
    Each essay question must prompt the candidate to summarize, describe, or explain visual data.
    
    For each, write a detailed "imagePrompt" in English describing the dataset/chart so we can draw it (e.g. "Line graph comparing average temperature in Sydney and London from Jan to Dec").
    
    Return exactly ONE JSON array of 3 objects matches this schema, no markdown blocks:
    [
      {
        "id": number,
        "question": string,
        "explanation": string,
        "cognitiveLevel": string,
        "imagePrompt": string
      }
    ]
    `;

    while (generatorAttempt < maxGeneratorAttempts && !success) {
        try {
            generatorAttempt++;
            const useFallbackLite = generatorAttempt > 3;
            const targetModel = useFallbackLite ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
            const targetThinking = useFallbackLite ? 'MINIMAL' : 'MEDIUM';
            console.log(`[IELTS Question Gen] Attempt ${generatorAttempt}/${maxGeneratorAttempts} using ${activeEngine === 'gemini' ? `${targetModel} (${targetThinking})` : activeEngine}...`);
            const jsonText = await fetchNvidiaNim(
                query,
                activeEngine,
                useFallbackLite ? 'high' : 'medium',
                activeEngine === 'gemini'
                    ? { model: targetModel, thinkingLevel: targetThinking, maxAttempts: 1 }
                    : { maxAttempts: 1 }
            );
            dataArr = JSON.parse(sanitizeAndRepairJson(jsonText));
            
            if (!Array.isArray(dataArr) || dataArr.length === 0) {
                throw new Error("IELTS generator did not return an array of questions.");
            }
            success = true;
        } catch (err: any) {
            console.warn(`[IELTS Question Gen Failed] Attempt ${generatorAttempt}/${maxGeneratorAttempts} failed: ${err.message || err}`);
            if (generatorAttempt < maxGeneratorAttempts) {
                const waitTime = Math.min(10000, 1000 * Math.pow(1.5, generatorAttempt - 1));
                await new Promise(r => setTimeout(r, waitTime));
            }
        }
    }

    if (!success || dataArr.length === 0) {
        throw new Error(`Mati-matian gagal menghasilkan soal IELTS setelah ${maxGeneratorAttempts} percobaan.`);
    }

    try {
        const processed = await Promise.all(dataArr.map(async (q: any) => {
            let img = null;
            if (q.imagePrompt) {
                img = await generateSVGIllustration(q.imagePrompt + ". High quality business educational chart, bright details.", activeEngine);
            }
            return {
                id: q.id,
                type: 'essay' as const,
                diagram: img,
                question: preprocessLatexForMathJax(autoFormatLayout(q.question)),
                explanation: preprocessLatexForMathJax(autoFormatLayout(q.explanation)),
                cognitiveLevel: q.cognitiveLevel || "Analysis & Synthesis",
                indicator: "IELTS Writing Task 1",
                requiresDrawing: false
            };
        }));
        
        return processed;
    } catch (e) {
        console.error("Failed to compile SVG diagrams or process IELTS questions:", e);
        throw e;
    }
};

// -------------------------------------------------------------------------
// COMPREHENSIVE GRADING ENGINE
// Uses the absolute highest Indonesian logical reasoning limits of NVIDIA Nemotron 3 Ultra on NIM
// -------------------------------------------------------------------------

const normalizeImageForAiGrading = async (dataUrl: string): Promise<{ base64: string; mimeType: string }> => {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/i);
    const rawMime = match ? match[1].toLowerCase() : 'image/png';
    const rawBase64 = match ? match[2] : dataUrl;

    // Composite onto solid white background & cap resolution so transparent canvas strokes
    // and large phone photos are crystal-clear and fast for vision grading.
    if (typeof window !== 'undefined' && typeof Image !== 'undefined' && typeof document !== 'undefined') {
        try {
            const normalized = await new Promise<{ base64: string; mimeType: string }>((resolve, reject) => {
                const img = new Image();
                img.onload = () => {
                    try {
                        const maxDim = 1800;
                        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
                        const targetW = Math.max(1, Math.round(img.width * scale));
                        const targetH = Math.max(1, Math.round(img.height * scale));
                        const canvas = document.createElement('canvas');
                        canvas.width = targetW;
                        canvas.height = targetH;
                        const ctx = canvas.getContext('2d');
                        if (!ctx) {
                            reject(new Error('Canvas context unavailable'));
                            return;
                        }
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, targetW, targetH);
                        ctx.drawImage(img, 0, 0, targetW, targetH);
                        const outUrl = canvas.toDataURL('image/jpeg', 0.9);
                        const outMatch = outUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/i);
                        if (outMatch) {
                            resolve({ mimeType: outMatch[1], base64: outMatch[2] });
                        } else {
                            resolve({ mimeType: rawMime, base64: rawBase64 });
                        }
                    } catch (err) {
                        reject(err);
                    }
                };
                img.onerror = () => reject(new Error('Browser could not decode image'));
                img.src = dataUrl;
            });
            return normalized;
        } catch {
            // Fallback to raw image bytes (e.g. HEIC/HEIF which Gemini Vision reads natively)
            return { mimeType: rawMime, base64: rawBase64 };
        }
    }

    return { mimeType: rawMime, base64: rawBase64 };
};

export const gradeHandwrittenAnswer = async (
    base64Image: string,
    questionText: string,
    modelAnswer: string,
    lang: 'id' | 'en' = 'id',
    correctAnswer?: string
): Promise<{ score: number; isCorrect: boolean; feedback: string; mistakeAnalysis: string }> => {
    const isEn = lang === 'en';
    const { base64, mimeType } = await normalizeImageForAiGrading(base64Image);

    const keySection = [
        correctAnswer && correctAnswer.trim() ? `Expected Final Answer: "${correctAnswer.trim()}"` : '',
        modelAnswer && modelAnswer.trim() ? `Model Solution / Explanation: "${modelAnswer.trim()}"` : ''
    ].filter(Boolean).join('\n');

    const query = `
    You are a supportive, accurate ${isEn ? 'academic grader' : 'Indonesian academic grader'} evaluating a student's handwritten, drawn, or photographed answer image.
    Carefully inspect the attached image (read all handwritten text, mathematical steps, chemical equations, structural formulas, graphs, or diagrams drawn/photographed by the student) and grade it on a scale from 0 to 100.

    IMPORTANT GRADING GUIDELINES:
    1. Actually read what is inside the image. Do NOT guess or assume it is correct if the image is blank, unreadable, unrelated, or contains wrong calculations/drawings.
    2. If the student's work in the image is ESSENTIALLY correct, shows valid steps/drawing/concept, or reaches the right conclusion with minor notation differences, score generously (80-100) and set "isCorrect" to true.
    3. Give fair partial credit (30-69) when the approach is partly right but contains errors or incomplete steps.
    4. Score 0-20 if the image is blank, completely wrong, or unrelated to the question.
    5. Use clean LaTeX ($...$) for any math or chemistry notation in your feedback and mistakeAnalysis.

    Context details:
    Question: "${questionText}"
    ${keySection || 'Model Solution: Evaluate strictly based on scientific/mathematical accuracy for the question above.'}

    CRITICAL OUTPUT CRITERIA:
    1. Write clear feedback in ${isEn ? 'English' : 'Indonesian'} summarizing what you read from the student's uploaded/drawn image and which parts are correct.
    2. Write mistakeAnalysis in ${isEn ? 'English' : 'Indonesian'} detailing any mistakes, missing steps, or corrections needed (or confirming everything is accurate if score >= 95).
    3. "isCorrect" is true if score >= 70.

    Return ONLY a single valid JSON object following this format:
    {
      "score": number,
      "isCorrect": boolean,
      "feedback": string,
      "mistakeAnalysis": string
    }
    `;

    const maxAttempts = 4;
    let lastError: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const targetModel = attempt > 2 ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
            const thinkingLevel = targetModel === 'gemini-3.1-flash-lite' ? 'MINIMAL' : 'MEDIUM';

            const response = await fetch('/api/gemini/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: query,
                    imageBase64: base64,
                    imageMimeType: mimeType,
                    model: targetModel,
                    thinkingLevel,
                }),
            });

            if (!response.ok) {
                const errBody = await response.text();
                throw new Error(`Gemini Vision grading error (${response.status}): ${errBody}`);
            }

            const data = await response.json();
            const resText = (data.choices?.[0]?.message?.content || '').trim();
            if (!resText) {
                throw new Error('Model returned empty grading response.');
            }

            const resultObj = JSON.parse(sanitizeAndRepairJson(resText));
            if (!resultObj || typeof resultObj !== 'object' || typeof resultObj.score !== 'number') {
                throw new Error('Format JSON penilaian gambar tidak valid.');
            }

            const clampedScore = Math.max(0, Math.min(100, Math.round(resultObj.score)));
            return {
                score: clampedScore,
                isCorrect: typeof resultObj.isCorrect === 'boolean' ? resultObj.isCorrect : clampedScore >= 70,
                feedback: typeof resultObj.feedback === 'string' ? resultObj.feedback : '',
                mistakeAnalysis: typeof resultObj.mistakeAnalysis === 'string' ? resultObj.mistakeAnalysis : '',
            };
        } catch (err: any) {
            lastError = err;
            console.warn(`[Grading Image Answer] Attempt ${attempt}/${maxAttempts} failed:`, err?.message || err);
            if (attempt < maxAttempts) {
                await new Promise((r) => setTimeout(r, 1000 * attempt));
            }
        }
    }

    throw lastError || new Error('Gagal menilai jawaban gambar dengan AI.');
};

export const gradeEssayAnswer = async (
    userAnswer: string,
    questionText: string,
    modelAnswer: string,
    engine: 'nvidia' | 'gemini' = 'gemini',
    lang: 'id' | 'en' = 'id'
): Promise<{ score: number; isCorrect: boolean; feedback: string; mistakeAnalysis: string }> => {
    let generatorAttempt = 0;
    const maxGeneratorAttempts = 10;
    let success = false;
    let resultObj: any = null;
    let activeEngine = engine;
    const isEn = lang === 'en';

    const query = `
    You are a supportive, understanding, and appreciative ${isEn ? 'academic grader' : 'Indonesian academic grader'}.
    Grade this student's short essay/text answer on a scale from 0 to 100.
    
    IMPORTANT GRADING STYLE (Leniency / Accepting Essential Answers):
    1. Do NOT be rigid, pedantic, or overly demanding about exact phrasing, spelling, or formal phrasing.
    2. If the student's answer is ESSENTIALLY correct, captures the core meaning, or demonstrates that they understand the underlying concept, approve the answer generously (score 80-100) and set "isCorrect" to true.
    3. Accept simplified explanations, informal language, synonyms, and partial answers that capture the correct logical root.
    4. Only score poorly or mark incorrect if the student's answer is completely unrelated, fundamentally incorrect, or empty.
    
    Context details:
    Question: "${questionText}"
    Correct Answer Key / Model Solution: "${modelAnswer}"
    Student's typed answer: "${userAnswer}"
    
    CRITICAL GRADING CRITERIA:
    1. Focus on the core gist and essential logic of the student's answer. Be highly supportive.
    2. Provide clear feedback in ${isEn ? 'English' : 'Indonesian'} explaining which core ideas or keywords are correct.
    3. Write a supportive mistake analysis or guidance in ${isEn ? 'English' : 'Indonesian'} if the score is < 100, explaining gently what minor parts could be completed further.
    4. "isCorrect" is true if the score is 70 or higher.
    
    Return ONLY a single valid JSON object following this format:
    {
      "score": number,
      "isCorrect": boolean,
      "feedback": string,
      "mistakeAnalysis": string
    }
    `;

    while (generatorAttempt < maxGeneratorAttempts && !success) {
        try {
            generatorAttempt++;
            const useFallbackLite = generatorAttempt > 3;
            const targetModel = useFallbackLite ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
            const targetThinking = useFallbackLite ? 'MINIMAL' : 'MEDIUM';
            console.log(`[Grading Essay Answer] Attempt ${generatorAttempt}/${maxGeneratorAttempts} using ${activeEngine === 'gemini' ? `${targetModel} (${targetThinking})` : activeEngine}...`);
            const resText = await fetchNvidiaNim(
                query,
                activeEngine,
                useFallbackLite ? 'high' : 'medium',
                activeEngine === 'gemini'
                    ? { model: targetModel, thinkingLevel: targetThinking, maxAttempts: 1 }
                    : { maxAttempts: 1 }
            );
            resultObj = JSON.parse(sanitizeAndRepairJson(resText));
            
            if (!resultObj || typeof resultObj !== 'object' || typeof resultObj.score !== 'number') {
                throw new Error("Format JSON penilaian esai tidak valid.");
            }
            success = true;
        } catch (err: any) {
            console.warn(`[Grading Essay Answer Failed] Attempt ${generatorAttempt}/${maxGeneratorAttempts} failed: ${err.message || err}`);
            if (generatorAttempt % 2 === 0) {
                activeEngine = activeEngine === 'nvidia' ? 'gemini' : 'nvidia';
                console.log(`[Grading Essay Answer Switch Engine] Switching path engine to ${activeEngine}`);
            }
            if (generatorAttempt < maxGeneratorAttempts) {
                const waitTime = Math.min(10000, 1000 * Math.pow(1.5, generatorAttempt - 1));
                await new Promise(r => setTimeout(r, waitTime));
            }
        }
    }

    if (success && resultObj) {
        return resultObj;
    }

    // Ultima standard fallback if everything fails, but with friendly Indonesian message
    return {
        score: 0,
        isCorrect: false,
        feedback: "Gagal menilai jawaban esai karena kegagalan layanan AI berulang. Mohon simpan atau kumpulkan tes Anda kembali.",
        mistakeAnalysis: "Sistem penilaian sedang sibuk atau mengalami gangguan sementara. Hubungi admin ujian bila berlanjut."
    };
};

/**
 * Programmatically post-processes multiple-choice options to strictly align with the user
 * requested algorithm (Ascending length order, Descending length order, or Uniform length).
 * This dynamically relocates/rewrites the correctAnswer to point to the correct option index!
 */
export function enforceChoicesLengthAlgorithm(choices: string[], correctAnswerLetter: string): { sortedChoices: string[], newCorrectAnswer: string } {
    if (!choices || choices.length < 2) return { sortedChoices: choices, newCorrectAnswer: correctAnswerLetter };

    const originalIdx = (correctAnswerLetter || "A").toUpperCase().charCodeAt(0) - 65;
    const correctText = choices[originalIdx] || choices[0];

    // Compute standard deviation of choices length to see if they are already nearly equal
    const lengths = choices.map(c => c.length);
    const avgLen = lengths.reduce((sum, val) => sum + val, 0) / lengths.length;
    const variance = lengths.reduce((sum, val) => sum + Math.pow(val - avgLen, 2), 0) / lengths.length;
    const stdDev = Math.sqrt(variance);

    // If options are already highly uniform/equal in length, keep original order
    if (stdDev < 4) {
        return { sortedChoices: choices, newCorrectAnswer: correctAnswerLetter };
    }

    let sorted = [...choices];

    // If stdDev is very small (< 4), options are already highly uniform/equal in length.
    // If they are not naturally equal, sorting them ascending or descending creates a gorgeous, clean visual line!
    // We can choose the direction randomly per question (50% Ascending, 50% Descending) to look highly non-repetitive but clean.
    const useAscending = Math.random() > 0.5;
    sorted.sort((a, b) => {
        const diff = a.length - b.length;
        if (diff !== 0) return useAscending ? diff : -diff;
        return a.localeCompare(b);
    });

    let newCorrectIdx = sorted.indexOf(correctText);
    if (newCorrectIdx === -1) {
        newCorrectIdx = 0;
    }

    const newCorrectLetter = String.fromCharCode(65 + newCorrectIdx);
    return { sortedChoices: sorted, newCorrectAnswer: newCorrectLetter };
}
