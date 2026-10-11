const fs = require('fs');

const codeToInsert = `
import { GoogleGenAI, Type } from '@google/genai';

const getGeminiKey = () => process.env.VITE_API_KEY || process.env.API_KEY || process.env.GEMINI_API_KEY2 || process.env.GEMINI_API_KEY || '';

const getGenAI = () => {
    const key = getGeminiKey();
    if (!key) throw new Error("Gemini API Key is not set in environment variables");
    return new GoogleGenAI({ apiKey: key });
};

app.post('/api/gemini/chat', async (req, res) => {
    try {
        const { prompt } = req.body;
        const ai = getGenAI();
        const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: prompt,
        });
        res.json({ choices: [{ message: { content: response.text } }] });
    } catch (e) {
        console.error("Gemini Chat Error:", e);
        res.status(500).send(e.message);
    }
});

app.post('/api/gemini/verify-prompt', async (req, res) => {
    try {
        const { prompt } = req.body;
        const ai = getGenAI();
        const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: \`Please analyze this prompt for an exam generation system. Is it appropriate? 
User prompt: "\${prompt}"
Reply in JSON with this schema: { "isValid": boolean, "correctedPrompt": string, "reason": string | null }\`,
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
        res.json(JSON.parse(response.text));
    } catch (e) {
        console.error("Gemini Verify Prompt Error:", e);
        res.status(500).send(e.message);
    }
});

app.post('/api/gemini/verify-id', async (req, res) => {
    try {
        const { imageBase64, name, level } = req.body;
        const ai = getGenAI();
        const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash',
            contents: [
                {
                    inlineData: {
                        data: imageBase64.replace(/^data:image\\/\\w+;base64,/, ''),
                        mimeType: "image/jpeg"
                    }
                },
                \`Verify if this is a valid student ID card. 
The user claims their name is "\${name}" and their level/grade is "\${level}".
Reply in JSON with this schema: { "isAuthentic": boolean, "name": string, "reason": string | null }\`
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
        });
        res.json(JSON.parse(response.text));
    } catch (e) {
        console.error("Gemini Verify ID Error:", e);
        res.status(500).send(e.message);
    }
});
`;

let content = fs.readFileSync('server.ts', 'utf8');
content = content.replace('// ... existing code ...', codeToInsert);
fs.writeFileSync('server.ts', content);
