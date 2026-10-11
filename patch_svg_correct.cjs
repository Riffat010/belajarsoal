const fs = require('fs');
let code = fs.readFileSync('src/services/geminiService.ts', 'utf8');

const replacement = `
const generateSVGIllustration = async (prompt: string, _engine: 'nvidia' | 'gemini' = 'nvidia'): Promise<string | null> => {
    try {
        console.log("Generating SVG dynamically using AI for prompt:", prompt);
        const aiPrompt = "You are an expert SVG designer. Create a clean, modern, and beautiful SVG vector illustration based on the following description.\\nDescription: \\"" + prompt + "\\"\\nRequirements:\\n1. Return ONLY the raw SVG code, starting with <svg> and ending with </svg>.\\n2. Do not use markdown blocks. Just the raw code.\\n3. Use a viewBox of \\"0 0 500 350\\".\\n4. Use clean, professional colors (e.g., slate, blue, emerald, amber).\\n5. Ensure text is readable (system-ui, sans-serif) and elements are well-proportioned.\\n6. The background should be a clean white rectangle or omitted.";
        
        let svgCode = await fetchNvidiaNim(aiPrompt, _engine, 'high');
        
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
`;

code = code.replace(/const generateSVGIllustration = async \(prompt.*?return null; \};\n/s, replacement.trim() + '\n');
fs.writeFileSync('src/services/geminiService.ts', code);
console.log("Patched successfully!");
