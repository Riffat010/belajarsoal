// Gemini essay & handwritten answer grading service (all requests proxied via /api/gemini/chat)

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
            return '[]';
        }
    }

    sanitized = sanitized.replace(
        /(?<!\\)\\(nabla|neg|neq|ni|notin|nu|nexists|nrightarrow|nleftarrow|nleftrightarrow)(?![a-zA-Z])/g,
        '\\\\$1'
    );
    sanitized = sanitized.replace(/(?<!\\)\\([^"\\/nu])/g, '\\\\$1');

    return sanitized;
};

export function svgToPngBase64(svgString: string): Promise<string> {
    return new Promise((resolve) => {
        try {
            const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const scale = 2.0;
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
        } catch {
            resolve(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgString)))}`);
        }
    });
}

const normalizeImageForAiGrading = async (dataUrl: string): Promise<{ base64: string; mimeType: string }> => {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/i);
    const rawMime = match ? match[1].toLowerCase() : 'image/png';
    const rawBase64 = match ? match[2] : dataUrl;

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
        modelAnswer && modelAnswer.trim() ? `Model Solution / Explanation: "${modelAnswer.trim()}"` : '',
    ]
        .filter(Boolean)
        .join('\n');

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
            const targetModel = attempt > 2 ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
            const thinkingLevel = targetModel === 'gemini-3.5-flash-lite' ? 'MINIMAL' : 'MEDIUM';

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
    lang: 'id' | 'en' = 'id',
    correctAnswer?: string
): Promise<{ score: number; isCorrect: boolean; feedback: string; mistakeAnalysis: string }> => {
    const isEn = lang === 'en';
    const keySection = [
        correctAnswer && correctAnswer.trim() ? `Expected Final Answer: "${correctAnswer.trim()}"` : '',
        modelAnswer && modelAnswer.trim() ? `Correct Answer Key / Model Solution: "${modelAnswer.trim()}"` : '',
    ]
        .filter(Boolean)
        .join('\n');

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
    ${keySection || 'Model Solution: Evaluate fairly based on academic accuracy.'}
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

    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const targetModel = attempt > 2 ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
            const thinkingLevel = targetModel === 'gemini-3.5-flash-lite' ? 'MINIMAL' : 'MEDIUM';

            const response = await fetch('/api/gemini/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: query,
                    model: targetModel,
                    thinkingLevel,
                }),
            });

            if (!response.ok) {
                const errBody = await response.text();
                throw new Error(`Gemini Essay grading error (${response.status}): ${errBody}`);
            }

            const data = await response.json();
            const resText = (data.choices?.[0]?.message?.content || '').trim();
            if (!resText) {
                throw new Error('Model returned empty essay grading response.');
            }

            const resultObj = JSON.parse(sanitizeAndRepairJson(resText));
            if (!resultObj || typeof resultObj !== 'object' || typeof resultObj.score !== 'number') {
                throw new Error('Format JSON penilaian esai tidak valid.');
            }

            const clampedScore = Math.max(0, Math.min(100, Math.round(resultObj.score)));
            return {
                score: clampedScore,
                isCorrect: typeof resultObj.isCorrect === 'boolean' ? resultObj.isCorrect : clampedScore >= 70,
                feedback: typeof resultObj.feedback === 'string' ? resultObj.feedback : '',
                mistakeAnalysis: typeof resultObj.mistakeAnalysis === 'string' ? resultObj.mistakeAnalysis : '',
            };
        } catch (err: any) {
            console.warn(`[Grading Essay Answer] Attempt ${attempt}/${maxAttempts} failed:`, err?.message || err);
            if (attempt < maxAttempts) {
                await new Promise((r) => setTimeout(r, 1000 * attempt));
            }
        }
    }

    return {
        score: 0,
        isCorrect: false,
        feedback: 'Gagal menilai jawaban esai karena gangguan sementara pada layanan penilaian Gemini.',
        mistakeAnalysis: 'Silakan coba periksa kembali koneksi Anda lalu ulangi pengiriman.',
    };
};
