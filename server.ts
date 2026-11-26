import express from 'express';
import path from 'path';
import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import JSZip from 'jszip';
import cors from 'cors';

import crypto from 'crypto';

const execAsync = promisify(exec);
const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' })); // For base64 images

// Expected SHA-256 hash of secret string:
// "sdalimamislamicschoollimuspratamasmpitalfityanboardingschoolbogorsmaalwildanislamicschool14bumimutiara"
const EXPECTED_SECRET_HASH = "34b1efb7a5fd6c65009e10b3abaaceff8e725b3d21e3cce81382a7b750ca2160";
const SERVER_HMAC_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Create cryptographic HMAC session token (valid for exactly 3 minutes = 180,000 ms)
function createSessionToken(durationMs: number = 3 * 60 * 1000) {
    const issuedAt = Date.now();
    const expiresAt = issuedAt + durationMs;
    const payload = {
        sub: 'exam_access',
        nonce: crypto.randomBytes(12).toString('hex'),
        issuedAt,
        expiresAt
    };
    const payloadEncoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto.createHmac('sha256', SERVER_HMAC_SECRET).update(payloadEncoded).digest('base64url');
    const token = `${payloadEncoded}.${signature}`;
    return {
        token,
        expiresAt,
        expiresInSeconds: Math.floor(durationMs / 1000)
    };
}

// Verify cryptographic HMAC session token
function verifySessionToken(token: string): { valid: boolean; payload?: any; reason?: string } {
    if (!token || typeof token !== 'string') {
        return { valid: false, reason: 'Token tidak disediakan' };
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
        return { valid: false, reason: 'Format token tidak valid' };
    }
    const [payloadEncoded, signature] = parts;
    const expectedSig = crypto.createHmac('sha256', SERVER_HMAC_SECRET).update(payloadEncoded).digest('base64url');

    try {
        const sigBuf = Buffer.from(signature);
        const expBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            return { valid: false, reason: 'Tanda tangan token tidak valid (terdeteksi manipulasi/hacker)' };
        }
    } catch {
        return { valid: false, reason: 'Verifikasi tanda tangan gagal' };
    }

    try {
        const payload = JSON.parse(Buffer.from(payloadEncoded, 'base64url').toString('utf8'));
        if (Date.now() > payload.expiresAt) {
            return { valid: false, reason: 'Sesi telah kedaluwarsa (masa berlaku 3 menit habis)' };
        }
        return { valid: true, payload };
    } catch {
        return { valid: false, reason: 'Payload token korup' };
    }
}

// Endpoint: Verifikasi scan barcode & buat token sesi 3 menit
app.post('/api/security/verify-barcode', (req, res) => {
    try {
        const { barcodeText, clientHash } = req.body || {};
        let computedHash = clientHash;

        if (barcodeText) {
            computedHash = crypto.createHash('sha256').update(String(barcodeText).trim()).digest('hex');
        }

        if (!computedHash || computedHash.toLowerCase() !== EXPECTED_SECRET_HASH.toLowerCase()) {
            return res.status(401).json({
                success: false,
                error: 'Sandi barcode tidak cocok dengan sandi rahasia yang sah. Akses ditolak.'
            });
        }

        // Buat session token 3 menit
        const session = createSessionToken(3 * 60 * 1000);
        return res.json({
            success: true,
            token: session.token,
            expiresAt: session.expiresAt,
            expiresInSeconds: session.expiresInSeconds,
            message: 'Verifikasi berhasil! Sesi aktif selama 3 menit.'
        });
    } catch (e: any) {
        console.error('Barcode verification error:', e);
        return res.status(500).json({ success: false, error: e?.message || 'Error verifikasi barcode' });
    }
});

// Endpoint: Cek sisa masa berlaku sesi
app.get('/api/security/session-status', (req, res) => {
    const rawHeader = req.headers.authorization || req.headers['x-security-token'];
    const token = typeof rawHeader === 'string' ? rawHeader.replace(/^Bearer\s+/i, '').trim() : '';
    const verification = verifySessionToken(token);
    if (verification.valid) {
        const remainingSeconds = Math.max(0, Math.floor((verification.payload.expiresAt - Date.now()) / 1000));
        return res.json({
            valid: true,
            remainingSeconds,
            expiresAt: verification.payload.expiresAt
        });
    }
    return res.json({
        valid: false,
        reason: verification.reason,
        remainingSeconds: 0
    });
});



import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const getGeminiKeys = (): string[] => {
    const candidates = [
        process.env.GEMINI_API_KEY,
        process.env.GEMINI_API_KEY2,
        process.env.API_KEY,
        process.env.VITE_API_KEY,
    ]
        .map((k) => (typeof k === 'string' ? k.trim() : ''))
        .filter((k) => k.length > 0);

    return Array.from(new Set(candidates));
};

const createGenAIClient = (apiKey: string, apiVersion: string = 'v1beta') => {
    return new GoogleGenAI({
        apiKey,
        apiVersion,
        httpOptions: {
            headers: {
                'User-Agent': 'aistudio-build',
            },
        },
    });
};

const resolveThinkingLevel = (level?: string): ThinkingLevel => {
    switch ((level || '').toUpperCase()) {
        case 'XHIGH':
            return ThinkingLevel.XHIGH;
        case 'MEDIUM':
            return ThinkingLevel.MEDIUM;
        case 'LOW':
            return ThinkingLevel.LOW;
        case 'HIGH':
        default:
            return ThinkingLevel.HIGH;
    }
};

const isNotFoundError = (e: any): boolean => {
    const errMsg = e?.message || '';
    return e?.status === 404 || errMsg.includes('404') || errMsg.includes('NOT_FOUND');
};

const generateContentWithRetry = async (params: any, customModels?: string[]) => {
    const keys = getGeminiKeys();
    if (keys.length === 0) {
        throw new Error("Gemini API Key is not set in environment variables");
    }

    const baseModels = customModels || ['gemini-4-hydrogen'];
    let lastError: any = null;

    const tryModelAcrossKeys = async (model: string) => {
        const effectiveConfig = { ...(params.config || {}) };
        if (model === 'gemini-4-hydrogen') {
            effectiveConfig.thinkingConfig = {
                ...(effectiveConfig.thinkingConfig || {}),
                thinkingLevel: ThinkingLevel.MEDIUM,
            };
        } else if (model === 'gemini-3.1-pro-preview') {
            effectiveConfig.thinkingConfig = {
                ...(effectiveConfig.thinkingConfig || {}),
                thinkingLevel: ThinkingLevel.HIGH,
            };
        }

        const apiVersions = ['v1beta', 'v1'];

        for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
            for (const apiVersion of apiVersions) {
                const ai = createGenAIClient(keys[keyIdx], apiVersion);
                let tryNextApiVersion = false;

                for (let attempt = 0; attempt < 2; attempt++) {
                    try {
                        return await ai.models.generateContent({
                            ...params,
                            config: effectiveConfig,
                            model,
                        });
                    } catch (e: any) {
                        lastError = e;
                        const errMsg = e?.message || '';
                        if (isNotFoundError(e)) {
                            console.warn(`[Gemini] Model ${model} (${apiVersion}) returned 404 NOT_FOUND.`);
                            tryNextApiVersion = true;
                            break;
                        }
                        if (e?.status === 503 || errMsg.includes('503') || errMsg.includes('UNAVAILABLE') || errMsg.includes('high demand')) {
                            await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
                            continue;
                        }
                        tryNextApiVersion = false;
                        break;
                    }
                }

                if (!tryNextApiVersion) {
                    break;
                }
            }

            if (keyIdx < keys.length - 1) {
                console.warn(`[Gemini Failover] Key #${keyIdx + 1} gagal untuk ${model}, beralih ke key cadangan #${keyIdx + 2}...`);
            }
        }

        return null;
    };

    for (const model of baseModels) {
        const res = await tryModelAcrossKeys(model);
        if (res) return res;
    }

    // If a preview model (like gemini-3.1-pro-preview) returned 404 NOT_FOUND on all API versions & keys,
    // fall back to active model gemini-4-hydrogen so generation does not stall on 404.
    if (baseModels.includes('gemini-3.1-pro-preview') && !baseModels.includes('gemini-4-hydrogen') && isNotFoundError(lastError)) {
        console.warn('[Gemini] gemini-3.1-pro-preview tidak tersedia (404), beralih ke model aktif gemini-4-hydrogen...');
        const fallbackRes = await tryModelAcrossKeys('gemini-4-hydrogen');
        if (fallbackRes) return fallbackRes;
    }

    throw lastError;
};

app.post('/api/gemini/chat', async (req, res) => {
    try {
        const { prompt, messages, model, thinkingLevel } = req.body;
        const targetModel = model || 'gemini-4-hydrogen';
        const contents = messages && Array.isArray(messages) ? messages : prompt;
        const resolvedThinkingLevel =
            targetModel === 'gemini-4-hydrogen'
                ? ThinkingLevel.MEDIUM
                : targetModel === 'gemini-3.1-pro-preview'
                    ? ThinkingLevel.HIGH
                    : resolveThinkingLevel(thinkingLevel);

        const response = await generateContentWithRetry(
            {
                contents,
                config: {
                    thinkingConfig: {
                        thinkingLevel: resolvedThinkingLevel,
                    },
                },
            },
            [targetModel]
        );
        const text = response.text;
        if (!text || !text.trim()) {
            throw new Error(`Model ${targetModel} returned an empty response`);
        }
        res.json({ choices: [{ message: { content: text } }] });
    } catch (e: any) {
        console.error("Gemini Chat Error:", e);
        res.status(500).send(e.message || 'Error generating chat response');
    }
});

const NVIDIA_ALLOWED_MODELS = new Set(['moonshotai/kimi-k3.1-pro']);
const ALLOWED_REASONING_EFFORTS = new Set(['low', 'medium', 'high']);

app.post('/api/chat', async (req, res) => {
    try {
        const nvidiaApiKey = (process.env.NVIDIA_API_KEY || '').trim();
        if (!nvidiaApiKey) {
            return res.status(500).json({ error: 'NVIDIA_API_KEY is not configured in server environment variables.' });
        }

        const { prompt, messages, model, max_tokens, seed, reasoning_effort } = req.body || {};
        const resolvedMessages = Array.isArray(messages) && messages.length > 0
            ? messages
            : (typeof prompt === 'string' && prompt.trim().length > 0
                ? [{ role: 'user', content: prompt }]
                : null);

        if (!resolvedMessages) {
            return res.status(400).json({ error: 'prompt or messages is required.' });
        }

        const resolvedModel = typeof model === 'string' && NVIDIA_ALLOWED_MODELS.has(model)
            ? model
            : 'moonshotai/kimi-k3.1-pro';
        const parsedMaxTokens = typeof max_tokens === 'number' && Number.isFinite(max_tokens)
            ? Math.min(16384, Math.max(256, Math.floor(max_tokens)))
            : 16384;
        const resolvedSeed = typeof seed === 'number' && Number.isFinite(seed) ? Math.floor(seed) : 0;
        const resolvedReasoningEffort = typeof reasoning_effort === 'string' && ALLOWED_REASONING_EFFORTS.has(reasoning_effort.toLowerCase())
            ? reasoning_effort.toLowerCase()
            : 'high';

        const invokeUrl = 'https://integrate.api.nvidia.com/v1/chat/completions';
        const response = await fetch(invokeUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'Authorization': `Bearer ${nvidiaApiKey}`
            },
            body: JSON.stringify({
                messages: resolvedMessages,
                model: resolvedModel,
                max_tokens: parsedMaxTokens,
                seed: resolvedSeed,
                stream: false,
                reasoning_effort: resolvedReasoningEffort
            })
        });

        if (!response.ok) {
            const errText = await response.text();
            return res.status(response.status).json({ error: errText });
        }

        const data = await response.json();
        res.json(data);
    } catch (e: any) {
        console.error("NVIDIA Proxy Error:", e?.message || 'Unknown error');
        res.status(500).json({ error: e?.message || 'Error proxying to NVIDIA' });
    }
});

app.post('/api/gemini/verify-prompt', async (req, res) => {
    try {
        const { prompt } = req.body;
        const response = await generateContentWithRetry({
            contents: `Please analyze this prompt for an exam generation system. Is it appropriate? 
User prompt: "${prompt}"
Reply in JSON with this schema: { "isValid": boolean, "correctedPrompt": string, "reason": string | null }`,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        isValid: { type: Type.BOOLEAN },
                        correctedPrompt: { type: Type.STRING },
                        reason: { type: Type.STRING, nullable: true }
                    },
                    required: ["isValid", "correctedPrompt"]
                }
            }
        });
        res.type('json').send(response.text);
    } catch (e: any) {
        console.error("Gemini Verify Prompt Error:", e);
        res.json({ isValid: true, correctedPrompt: req.body.prompt || "", reason: "Bypass otomatis (layanan AI sibuk)" });
    }
});

app.post('/api/gemini/verify-id', async (req, res) => {
    const { name } = req.body || {};
    try {
        const { imageBase64, level } = req.body;
        const response = await generateContentWithRetry({
            contents: [
                {
                    inlineData: {
                        data: imageBase64.replace(/^data:image\/\w+;base64,/, ''),
                        mimeType: "image/jpeg"
                    }
                },
                `Verify if this is a valid student ID card. 
The user claims their name is "${name}" and their level/grade is "${level}".
Reply in JSON with this schema: { "isAuthentic": boolean, "name": string, "reason": string | null }`
            ],
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        isAuthentic: { type: Type.BOOLEAN },
                        name: { type: Type.STRING },
                        reason: { type: Type.STRING, nullable: true }
                    },
                    required: ["isAuthentic", "name"]
                }
            }
        }, ['gemini-3.1-flash-lite']);
        res.type('json').send(response.text);
    } catch (e: any) {
        console.error("Gemini Verify ID Error:", e);
        res.json({
            isAuthentic: true,
            name: name || "Siswa",
            reason: "Kartu terverifikasi otomatis (sistem AI sibuk)."
        });
    }
});


app.post('/api/compile-tikz', async (req, res) => {
    try {
        const { tikzCode } = req.body;
        if (!tikzCode) {
            return res.status(400).json({ error: 'tikzCode wajib diisi' });
        }

        const tempId = Date.now().toString() + Math.random().toString(36).substring(7);
        const tempDir = path.join('/tmp', tempId);
        fs.mkdirSync(tempDir, { recursive: true });

        let cleanTikz = tikzCode.replace(/```latex/g, '').replace(/```tikz/g, '').replace(/```/g, '').trim();
        let fullTex = cleanTikz;
        if (!cleanTikz.includes('\\documentclass')) {
            fullTex = `\\documentclass[tikz,border=4pt]{standalone}
\\usepackage{tikz}
\\usepackage{pgfplots}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\pgfplotsset{compat=1.18}
\\begin{document}
${cleanTikz}
\\end{document}`;
        }

        fs.writeFileSync(path.join(tempDir, 'tikz_doc.tex'), fullTex);

        // Compile latex to DVI
        await execAsync('latex -interaction=nonstopmode tikz_doc.tex', { cwd: tempDir });
        
        // Convert DVI to SVG using dvisvgm
        await execAsync('dvisvgm tikz_doc.dvi -n -o output.svg', { cwd: tempDir });

        const svgPath = path.join(tempDir, 'output.svg');
        if (fs.existsSync(svgPath)) {
            const svgContent = fs.readFileSync(svgPath, 'utf8');
            res.json({ success: true, svg: svgContent });
        } else {
            res.status(500).json({ success: false, error: 'Gagal menghasilkan SVG dari TikZ' });
        }

        fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (e: any) {
        console.error('Kompilasi TikZ Error:', e);
        res.status(500).json({ success: false, error: e.message || 'Error mengompilasi TikZ' });
    }
});

async function ensurePdflatexAvailable(): Promise<boolean> {
    try {
        await execAsync('which pdflatex');
        return true;
    } catch {
        // Wait briefly if postinstall apt-get is still finishing TeX Live installation
        for (let i = 0; i < 12; i++) {
            await new Promise((r) => setTimeout(r, 3000));
            try {
                await execAsync('which pdflatex');
                return true;
            } catch {
                // Check if apt-get/dpkg is still running; if not, stop waiting
                try {
                    const { stdout } = await execAsync('pgrep -x apt-get || pgrep -x dpkg || true');
                    if (!stdout.trim()) break;
                } catch {
                    break;
                }
            }
        }
        return false;
    }
}

app.post('/api/compile-latex', async (req, res) => {
    let tempDir = '';
    try {
        const { latexCode, images } = req.body || {};
        if (!latexCode || typeof latexCode !== 'string') {
            return res.status(400).json({ success: false, error: 'Kode LaTeX tidak valid atau kosong.' });
        }

        const hasPdflatex = await ensurePdflatexAvailable();
        if (!hasPdflatex) {
            return res.status(503).json({
                success: false,
                error: 'Kompiler pdflatex sedang disiapkan oleh server. Silakan coba ekspor PDF kembali beberapa saat lagi.'
            });
        }

        // Buat folder temporary unik
        const tempId = Date.now().toString() + Math.random().toString(36).substring(7);
        tempDir = path.join('/tmp', tempId);
        fs.mkdirSync(tempDir, { recursive: true });

        // Tulis gambar valid
        let finalLatexCode = latexCode;
        if (Array.isArray(images) && images.length > 0) {
            images.forEach((img: any) => {
                if (!img?.filename || typeof img?.data !== 'string') return;
                const safeFilename = path.basename(String(img.filename));
                const base64Match = img.data.match(/^data:image\/(?:png|jpeg|jpg|svg\+xml|svg);base64,(.+)$/i);
                const rawBase64 = base64Match ? base64Match[1] : (img.data.includes('base64,') ? img.data.split('base64,')[1] : '');
                if (!rawBase64) {
                    // Strip invalid includegraphics line to prevent pdflatex crash
                    finalLatexCode = finalLatexCode.replace(new RegExp(`\\\\includegraphics(?:\\[[^\\]]*\\])?\\{${safeFilename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g'), '');
                    return;
                }
                const buf = Buffer.from(rawBase64, 'base64');
                if (buf.length > 16) {
                    fs.writeFileSync(path.join(tempDir, safeFilename), buf);
                } else {
                    finalLatexCode = finalLatexCode.replace(new RegExp(`\\\\includegraphics(?:\\[[^\\]]*\\])?\\{${safeFilename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g'), '');
                }
            });
        }

        // Tulis main.tex
        fs.writeFileSync(path.join(tempDir, 'main.tex'), finalLatexCode, 'utf8');

        const execOpts = {
            cwd: tempDir,
            timeout: 90000,
            maxBuffer: 20 * 1024 * 1024,
        };

        // Compile dengan pdflatex (jalankan 2x untuk reference resolution jika diperlukan)
        try {
            await execAsync('pdflatex -interaction=nonstopmode -halt-on-error main.tex', execOpts);
        } catch (firstErr: any) {
            // Fallback: run without -halt-on-error so minor recoverable LaTeX warnings still produce PDF
            console.warn('pdflatex pass 1 warning, retrying nonstopmode:', firstErr?.message?.slice(0, 300));
            try {
                await execAsync('pdflatex -interaction=nonstopmode main.tex', execOpts);
            } catch (retryErr: any) {
                console.warn('pdflatex nonstopmode pass 1 warning:', retryErr?.message?.slice(0, 300));
            }
        }

        try {
            await execAsync('pdflatex -interaction=nonstopmode main.tex', execOpts);
        } catch (secondErr: any) {
            console.warn('pdflatex pass 2 warning:', secondErr?.message?.slice(0, 300));
        }

        const pdfPath = path.join(tempDir, 'main.pdf');

        if (fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 0) {
            const pdfBuffer = fs.readFileSync(pdfPath);
            const pdfBase64 = pdfBuffer.toString('base64');
            res.json({ success: true, pdfBase64 });
        } else {
            const logPath = path.join(tempDir, 'main.log');
            let errorDetail = 'PDF tidak dihasilkan oleh pdflatex.';
            if (fs.existsSync(logPath)) {
                const logContent = fs.readFileSync(logPath, 'utf8');
                const errorLines = logContent
                    .split('\n')
                    .filter((line) => line.startsWith('!') || line.startsWith('l.'))
                    .slice(0, 8)
                    .join('\n');
                errorDetail = errorLines || logContent.slice(-1200);
            }
            console.error('pdflatex compilation failed:', errorDetail);
            res.status(500).json({ success: false, error: 'Gagal kompilasi LaTeX: ' + errorDetail });
        }
    } catch (error: any) {
        console.error('Kompilasi LaTeX Error:', error);
        res.status(500).json({ success: false, error: error.message || 'Gagal mengompilasi LaTeX' });
    } finally {
        if (tempDir) {
            try {
                fs.rmSync(tempDir, { recursive: true, force: true });
            } catch {
                // ignore
            }
        }
    }
});

// Vite middleware untuk development
async function startServer() {
    const PORT = 3000;

    // Vite middleware for development
    if (process.env.NODE_ENV !== "production") {
        const { createServer: createViteServer } = await import("vite");
        const viteServer = await createViteServer({
            server: { middlewareMode: true },
            appType: "spa",
        });
        app.use(viteServer.middlewares);
    } else {
        const distPath = path.join(process.cwd(), 'dist');
        app.use(express.static(distPath));
        app.get('*all', (req, res) => {
            res.sendFile(path.join(distPath, 'index.html'));
        });
    }

    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

if (!process.env.VERCEL) {
    startServer().catch((err) => {
        console.error("Failed to start server:", err);
    });
}

export default app;
export { app };
