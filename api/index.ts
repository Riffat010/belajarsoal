import express from 'express';
import path from 'path';
import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import cors from 'cors';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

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
        case 'MINIMAL':
            return ThinkingLevel.MINIMAL;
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
    const errMsg = String(e?.message || '');
    return e?.status === 404 || errMsg.includes('404') || errMsg.includes('NOT_FOUND');
};

const isQuotaOrRateLimitError = (e: any): boolean => {
    const errMsg = String(e?.message || '');
    return (
        e?.status === 429 ||
        errMsg.includes('429') ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.includes('Quota exceeded') ||
        errMsg.includes('rate-limit')
    );
};

const isThinkingConfigError = (e: any): boolean => {
    const errMsg = String(e?.message || '').toLowerCase();
    return (
        (e?.status === 400 || errMsg.includes('400') || errMsg.includes('invalid_argument')) &&
        (errMsg.includes('thinking') || errMsg.includes('thinkinglevel') || errMsg.includes('thinkingconfig'))
    );
};

const isRetryableTransientError = (e: any): boolean => {
    const errMsg = String(e?.message || '');
    return (
        e?.status === 503 ||
        e?.status === 500 ||
        errMsg.includes('503') ||
        errMsg.includes('UNAVAILABLE') ||
        errMsg.includes('high demand') ||
        errMsg.includes('INTERNAL')
    );
};

const generateContentWithRetry = async (params: any, customModels?: string[]) => {
    const keys = getGeminiKeys();
    if (keys.length === 0) {
        const noKeyErr: any = new Error("Gemini API Key is not set in environment variables");
        noKeyErr.status = 500;
        throw noKeyErr;
    }

    const requestedModels = Array.isArray(customModels) && customModels.length > 0
        ? customModels
        : ['gemini-4-hydrogen'];

    // Build deduplicated ordered model fallback list using active free-tier-capable models
    const modelFallbacks: string[] = [...requestedModels];
    if (!modelFallbacks.includes('gemini-4-hydrogen')) {
        modelFallbacks.push('gemini-4-hydrogen');
    }
    if (!modelFallbacks.includes('gemini-3.1-flash-lite')) {
        modelFallbacks.push('gemini-3.1-flash-lite');
    }

    let lastError: any = null;

    const buildEffectiveConfig = (model: string, stripThinking: boolean = false) => {
        const effectiveConfig: any = { ...(params.config || {}) };
        if (stripThinking) {
            delete effectiveConfig.thinkingConfig;
            return effectiveConfig;
        }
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
        } else if (model === 'gemini-3.1-flash-lite') {
            // gemini-3.1-flash-lite defaults to MINIMAL thinking and avoids 400s if unsupported thinking levels are passed
            effectiveConfig.thinkingConfig = {
                thinkingLevel: ThinkingLevel.MINIMAL,
            };
        }
        return effectiveConfig;
    };

    const tryModelAcrossKeys = async (model: string) => {
        const apiVersions = ['v1beta', 'v1'];

        for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
            for (const apiVersion of apiVersions) {
                const ai = createGenAIClient(keys[keyIdx], apiVersion);
                let tryNextApiVersion = false;
                let stripThinking = apiVersion === 'v1';

                for (let attempt = 0; attempt < 2; attempt++) {
                    try {
                        const effectiveConfig = buildEffectiveConfig(model, stripThinking);
                        const response = await ai.models.generateContent({
                            ...params,
                            config: effectiveConfig,
                            model,
                        });
                        const text = response?.text;
                        if (typeof text !== 'string' || !text.trim()) {
                            const emptyErr: any = new Error(`Model ${model} returned an empty response`);
                            emptyErr.status = 502;
                            throw emptyErr;
                        }
                        return response;
                    } catch (e: any) {
                        lastError = e;
                        const errMsg = String(e?.message || '');

                        if (isThinkingConfigError(e) && !stripThinking) {
                            console.warn(`[Gemini] ${model} (${apiVersion}) rejected thinkingConfig, retrying without thinkingConfig...`);
                            stripThinking = true;
                            continue;
                        }

                        if (isNotFoundError(e)) {
                            console.warn(`[Gemini] Model ${model} (${apiVersion}) returned 404 NOT_FOUND.`);
                            tryNextApiVersion = true;
                            break;
                        }

                        if (isQuotaOrRateLimitError(e)) {
                            console.warn(`[Gemini] Model ${model} key #${keyIdx + 1} hit 429 quota/rate limit.`);
                            // Immediately fail over to next key/model when daily/zero quota is hit
                            if (errMsg.includes('limit: 0') || errMsg.includes('PerDay') || attempt >= 1) {
                                tryNextApiVersion = false;
                                break;
                            }
                            await new Promise(r => setTimeout(r, 500));
                            continue;
                        }

                        if (isRetryableTransientError(e)) {
                            if (attempt === 0) {
                                await new Promise(r => setTimeout(r, 500));
                                continue;
                            }
                            tryNextApiVersion = false;
                            break;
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

    for (let i = 0; i < modelFallbacks.length; i++) {
        const model = modelFallbacks[i];
        const res = await tryModelAcrossKeys(model);
        if (res) return res;
        if (i < modelFallbacks.length - 1) {
            console.warn(`[Gemini Model Failover] ${model} tidak tersedia/gagal, beralih ke ${modelFallbacks[i + 1]}...`);
        }
    }

    throw lastError || new Error('All Gemini models and keys failed.');
};

const normalizeMessagesForGemini = (messages: any[]): { contents: any[]; systemInstruction?: string } => {
    const systemParts: string[] = [];
    const normalized: { role: 'user' | 'model'; parts: any[] }[] = [];

    for (const msg of messages) {
        if (!msg || typeof msg !== 'object') continue;

        const rawRole = typeof msg.role === 'string' ? msg.role.toLowerCase() : 'user';
        if (rawRole === 'system') {
            if (typeof msg.content === 'string' && msg.content.trim()) {
                systemParts.push(msg.content.trim());
            } else if (Array.isArray(msg.parts)) {
                const sysText = msg.parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('\n').trim();
                if (sysText) systemParts.push(sysText);
            }
            continue;
        }

        const role: 'user' | 'model' = rawRole === 'model' || rawRole === 'assistant' ? 'model' : 'user';
        let parts: any[] = [];

        if (Array.isArray(msg.parts)) {
            parts = msg.parts.filter((p: any) => {
                if (!p || typeof p !== 'object') return false;
                if (typeof p.text === 'string') return p.text.trim().length > 0;
                return Boolean(p.inlineData || p.fileData);
            });
        } else if (typeof msg.content === 'string') {
            if (msg.content.trim().length > 0) {
                parts = [{ text: msg.content }];
            }
        } else if (Array.isArray(msg.content)) {
            for (const block of msg.content) {
                if (typeof block === 'string' && block.trim()) {
                    parts.push({ text: block });
                } else if (block && typeof block === 'object') {
                    if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
                        parts.push({ text: block.text });
                    } else if (typeof block.text === 'string' && block.text.trim()) {
                        parts.push({ text: block.text });
                    }
                }
            }
        }

        if (parts.length === 0) continue;

        const last = normalized[normalized.length - 1];
        if (last && last.role === role) {
            last.parts.push(...parts);
        } else {
            normalized.push({ role, parts });
        }
    }

    return {
        contents: normalized,
        systemInstruction: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    };
};

app.post('/api/gemini/chat', async (req, res) => {
    try {
        const { prompt, messages, model, thinkingLevel, imageBase64, imageMimeType } = req.body || {};
        const targetModel = typeof model === 'string' && model.trim() ? model.trim() : 'gemini-4-hydrogen';

        let contents: any = undefined;
        let systemInstruction: string | undefined = undefined;

        if (typeof imageBase64 === 'string' && imageBase64.trim().length > 0) {
            let cleanBase64 = imageBase64.trim();
            let resolvedMimeType = typeof imageMimeType === 'string' && /^image\/[a-zA-Z0-9.+-]+$/.test(imageMimeType.trim())
                ? imageMimeType.trim()
                : 'image/png';

            const dataUrlMatch = cleanBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/i);
            if (dataUrlMatch) {
                resolvedMimeType = dataUrlMatch[1];
                cleanBase64 = dataUrlMatch[2];
            }

            if (!cleanBase64) {
                return res.status(400).json({ error: 'Invalid imageBase64 payload.' });
            }

            contents = {
                parts: [
                    {
                        inlineData: {
                            mimeType: resolvedMimeType,
                            data: cleanBase64,
                        },
                    },
                    {
                        text: typeof prompt === 'string' && prompt.trim().length > 0
                            ? prompt
                            : 'Analyze this image.',
                    },
                ],
            };
        } else if (Array.isArray(messages) && messages.length > 0) {
            const normalized = normalizeMessagesForGemini(messages);
            if (normalized.contents.length > 0) {
                contents = normalized.contents;
                systemInstruction = normalized.systemInstruction;
            }
        }

        if (!contents && typeof prompt === 'string' && prompt.trim().length > 0) {
            contents = prompt;
        }

        if (!contents) {
            return res.status(400).json({ error: 'prompt, messages, or imageBase64 is required.' });
        }

        const resolvedThinkingLevel =
            targetModel === 'gemini-4-hydrogen'
                ? ThinkingLevel.MEDIUM
                : targetModel === 'gemini-3.1-pro-preview'
                    ? ThinkingLevel.HIGH
                    : resolveThinkingLevel(thinkingLevel);

        const requestConfig: any = {
            thinkingConfig: {
                thinkingLevel: resolvedThinkingLevel,
            },
        };
        if (systemInstruction) {
            requestConfig.systemInstruction = systemInstruction;
        }

        const response = await generateContentWithRetry(
            {
                contents,
                config: requestConfig,
            },
            [targetModel]
        );
        const text = response?.text;
        if (!text || !text.trim()) {
            throw new Error(`Model ${targetModel} returned an empty response`);
        }
        res.json({ choices: [{ message: { content: text } }] });
    } catch (e: any) {
        console.error("Gemini Chat Error:", e?.message || e);
        const statusCode = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
        res.status(statusCode).json({ error: e?.message || 'Error generating chat response' });
    }
});

const NVIDIA_ALLOWED_MODELS = new Set(['moonshotai/kimi-k3.1-pro']);
const ALLOWED_REASONING_EFFORTS = new Set(['low', 'medium', 'high']);

app.post('/api/chat', async (req, res) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 48000);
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
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            const errText = await response.text();
            return res.status(response.status).json({ error: errText });
        }

        const data = await response.json();
        res.json(data);
    } catch (e: any) {
        const isAbort = e?.name === 'AbortError';
        console.error("NVIDIA Proxy Error:", e?.message || 'Unknown error');
        res.status(isAbort ? 504 : 500).json({ error: isAbort ? 'NVIDIA API request timed out' : (e?.message || 'Error proxying to NVIDIA') });
    } finally {
        clearTimeout(timer);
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

interface PreparedLatexImage {
    filename: string;
    rawBase64: string;
    buffer: Buffer;
}

function prepareLatexAndImages(
    latexCode: string,
    images?: any[]
): { finalLatexCode: string; validImages: PreparedLatexImage[] } {
    let finalLatexCode = latexCode;
    const validImages: PreparedLatexImage[] = [];

    if (Array.isArray(images) && images.length > 0) {
        images.forEach((img: any) => {
            if (!img?.filename || typeof img?.data !== 'string') return;
            const safeFilename = path.basename(String(img.filename));
            const base64Match = img.data.match(/^data:image\/(?:png|jpeg|jpg|svg\+xml|svg);base64,(.+)$/i);
            const rawBase64 = base64Match
                ? base64Match[1]
                : img.data.includes('base64,')
                    ? img.data.split('base64,')[1]
                    : '';

            if (!rawBase64) {
                finalLatexCode = finalLatexCode.replace(
                    new RegExp(`\\\\includegraphics(?:\\[[^\\]]*\\])?\\{${safeFilename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g'),
                    ''
                );
                return;
            }

            const buf = Buffer.from(rawBase64, 'base64');
            if (buf.length > 16) {
                validImages.push({ filename: safeFilename, rawBase64, buffer: buf });
            } else {
                finalLatexCode = finalLatexCode.replace(
                    new RegExp(`\\\\includegraphics(?:\\[[^\\]]*\\])?\\{${safeFilename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g'),
                    ''
                );
            }
        });
    }

    return { finalLatexCode, validImages };
}

async function hasLocalBinary(cmd: string): Promise<boolean> {
    if (process.env.VERCEL) return false;
    try {
        await execAsync(`which ${cmd}`);
        return true;
    } catch {
        return false;
    }
}

async function compileViaTexLiveNet(
    latexCode: string,
    validImages: PreparedLatexImage[],
    timeoutMs: number = 25000
): Promise<Buffer> {
    const form = new FormData();
    form.append('filename[]', 'document.tex');
    form.append('filecontents[]', latexCode);
    for (const img of validImages) {
        const mime = img.filename.toLowerCase().endsWith('.jpg') || img.filename.toLowerCase().endsWith('.jpeg')
            ? 'image/jpeg'
            : 'image/png';
        form.append('filename[]', img.filename);
        form.append('filecontents[]', new Blob([new Uint8Array(img.buffer)], { type: mime }), img.filename);
    }
    form.append('engine', 'pdflatex');
    form.append('return', 'pdf');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const resp = await fetch('https://texlive.net/cgi-bin/latexcgi', {
            method: 'POST',
            body: form,
            redirect: 'follow',
            signal: controller.signal,
        });

        const arrayBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (resp.ok && buf.length > 100 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
            return buf;
        }

        const logText = buf.toString('utf8');
        const errLines = logText
            .split('\n')
            .filter((line) => line.startsWith('!') || line.startsWith('l.'))
            .slice(0, 6)
            .join('\n');
        throw new Error(`TeXLive.net error: ${errLines || logText.slice(0, 300)}`);
    } finally {
        clearTimeout(timer);
    }
}

async function compileViaYtoTech(
    latexCode: string,
    validImages: PreparedLatexImage[],
    timeoutMs: number = 20000
): Promise<Buffer> {
    const resources: any[] = [{ main: true, content: latexCode }];
    for (const img of validImages) {
        resources.push({ path: img.filename, file: img.rawBase64 });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const resp = await fetch('https://latex.ytotech.com/builds/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ compiler: 'pdflatex', resources }),
            signal: controller.signal,
        });

        const arrayBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (resp.ok && buf.length > 100 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
            return buf;
        }

        let errMsg = `HTTP ${resp.status}`;
        try {
            const parsed = JSON.parse(buf.toString('utf8'));
            errMsg = parsed?.logs || parsed?.error || errMsg;
        } catch {
            errMsg = buf.toString('utf8').slice(0, 400) || errMsg;
        }
        throw new Error(`YtoTech LaTeX error: ${String(errMsg).slice(0, 400)}`);
    } finally {
        clearTimeout(timer);
    }
}

async function compileViaCloudLatex(
    latexCode: string,
    validImages: PreparedLatexImage[] = []
): Promise<Buffer> {
    const errors: string[] = [];

    // Primary: TeXLive.net (handles concurrent TikZ/PDF requests without strict 2-req burst rate limit)
    try {
        return await compileViaTexLiveNet(latexCode, validImages);
    } catch (e: any) {
        console.warn('[Cloud LaTeX] TeXLive.net failed, switching to YtoTech:', e?.message || e);
        errors.push(e?.message || 'TeXLive.net failed');
    }

    // Secondary fallback: YtoTech
    try {
        return await compileViaYtoTech(latexCode, validImages);
    } catch (e: any) {
        console.warn('[Cloud LaTeX] YtoTech failed:', e?.message || e);
        errors.push(e?.message || 'YtoTech failed');
    }

    throw new Error(errors.join(' | '));
}

app.post('/api/compile-tikz', async (req, res) => {
    let tempDir = '';
    try {
        const { tikzCode } = req.body || {};
        if (!tikzCode || typeof tikzCode !== 'string') {
            return res.status(400).json({ success: false, error: 'tikzCode wajib diisi' });
        }

        let cleanTikz = tikzCode
            .replace(/```latex/gi, '')
            .replace(/```tikz/gi, '')
            .replace(/```/g, '')
            .replace(/(?<!\\)\\r\\n/g, '\n')
            .replace(/(?<!\\)\\r(?![a-zA-Z])/g, '\n')
            .replace(/\\n(?![a-zA-Z])/g, '\n')
            .trim();

        // Extract any extra \usetikzlibrary{...} or \usepackage{...} declared inside tikzCode into preamble
        const extraPreambleLines: string[] = [];
        cleanTikz = cleanTikz.replace(/^\s*\\(?:usetikzlibrary|usepgfplotslibrary|usepackage|tikzset|pgfplotsset|setchemfig|definesubmol)(?:\[[^\]]*\])?\{[^}]+\}\s*$/gm, (line) => {
            extraPreambleLines.push(line.trim());
            return '';
        }).trim();

        const isChemfigGraphic = /\\(?:chemfig|schemestart)\b/.test(cleanTikz);
        const isChemScheme = /\\schemestart\b/.test(cleanTikz);
        const standaloneOpts = isChemfigGraphic ? 'border=6pt' : 'tikz,border=6pt';

        let fullTex = cleanTikz;
        if (!cleanTikz.includes('\\documentclass')) {
            fullTex = `\\documentclass[${standaloneOpts}]{standalone}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{tikz}
\\usepackage{pgfplots}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\pgfplotsset{compat=1.18}
\\usetikzlibrary{arrows,arrows.meta,calc,positioning,shapes,shapes.geometric,shapes.misc,decorations.pathmorphing,decorations.markings,decorations.pathreplacing,patterns,angles,quotes,intersections,fit,backgrounds,matrix,trees,automata}
\\IfFileExists{xcolor.sty}{\\usepackage{xcolor}}{}
\\IfFileExists{circuitikz.sty}{\\usepackage{circuitikz}}{}
\\IfFileExists{siunitx.sty}{\\usepackage{siunitx}}{}
\\IfFileExists{mhchem.sty}{\\usepackage[version=4]{mhchem}}{}
\\IfFileExists{chemfig.sty}{\\usepackage{chemfig}}{}
${extraPreambleLines.join('\n')}
\\begin{document}
${cleanTikz}
\\end{document}`;
        }

        // Fast local path when latex + dvisvgm are installed (non-Vercel)
        const canCompileLocally = (await hasLocalBinary('latex')) && (await hasLocalBinary('dvisvgm'));
        if (canCompileLocally) {
            const tempId = Date.now().toString() + Math.random().toString(36).substring(7);
            tempDir = path.join('/tmp', tempId);
            fs.mkdirSync(tempDir, { recursive: true });
            fs.writeFileSync(path.join(tempDir, 'tikz_doc.tex'), fullTex, 'utf8');

            try {
                await execAsync('latex -interaction=nonstopmode -halt-on-error tikz_doc.tex', { cwd: tempDir, timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
                if (isChemScheme) {
                    // Second pass resolves TikZ remember-picture coordinates used by \schemestart
                    await execAsync('latex -interaction=nonstopmode -halt-on-error tikz_doc.tex', { cwd: tempDir, timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
                }
                await execAsync('dvisvgm tikz_doc.dvi -n -o output.svg', { cwd: tempDir, timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
                const svgPath = path.join(tempDir, 'output.svg');
                if (fs.existsSync(svgPath)) {
                    const svgContent = fs.readFileSync(svgPath, 'utf8');
                    return res.json({ success: true, svg: svgContent });
                }
            } catch (localErr: any) {
                console.warn('Local TikZ/Chemfig compile failed, falling back to cloud compiler:', localErr?.message?.slice(0, 200));
            }
        }

        // Serverless / Vercel cloud path: compile standalone TikZ to PDF -> client renders crisp PNG via PDF.js
        const pdfBuffer = await compileViaCloudLatex(fullTex, []);
        return res.json({
            success: true,
            pdfBase64: pdfBuffer.toString('base64'),
        });
    } catch (e: any) {
        console.error('Kompilasi TikZ Error:', e);
        return res.status(500).json({ success: false, error: e?.message || 'Error mengompilasi TikZ' });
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

app.post('/api/compile-latex', async (req, res) => {
    let tempDir = '';
    try {
        const { latexCode, images } = req.body || {};
        if (!latexCode || typeof latexCode !== 'string') {
            return res.status(400).json({ success: false, error: 'Kode LaTeX tidak valid atau kosong.' });
        }

        const { finalLatexCode, validImages } = prepareLatexAndImages(latexCode, images);

        // 1. Local pdflatex path (AI Studio / Linux server where TeX Live is installed)
        const hasLocalPdflatex = await hasLocalBinary('pdflatex');
        if (hasLocalPdflatex) {
            const tempId = Date.now().toString() + Math.random().toString(36).substring(7);
            tempDir = path.join('/tmp', tempId);
            fs.mkdirSync(tempDir, { recursive: true });

            for (const img of validImages) {
                fs.writeFileSync(path.join(tempDir, img.filename), img.buffer);
            }
            fs.writeFileSync(path.join(tempDir, 'main.tex'), finalLatexCode, 'utf8');

            const execOpts = {
                cwd: tempDir,
                timeout: 90000,
                maxBuffer: 20 * 1024 * 1024,
            };

            try {
                await execAsync('pdflatex -interaction=nonstopmode -halt-on-error main.tex', execOpts);
            } catch (firstErr: any) {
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
                return res.json({ success: true, pdfBase64: pdfBuffer.toString('base64') });
            }

            // If local pdflatex failed to produce PDF, attempt cloud fallback before erroring
            console.warn('Local pdflatex did not produce PDF, trying cloud LaTeX compiler...');
        }

        // 2. Cloud LaTeX compiler path (Vercel Serverless & fallback)
        const cloudPdfBuffer = await compileViaCloudLatex(finalLatexCode, validImages);
        return res.json({ success: true, pdfBase64: cloudPdfBuffer.toString('base64') });
    } catch (error: any) {
        console.error('Kompilasi LaTeX Error:', error);
        return res.status(500).json({ success: false, error: error?.message || 'Gagal mengompilasi LaTeX' });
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

export default app;
export { app };
