const fs = require('fs');

let content = fs.readFileSync('src/services/geminiService.ts', 'utf8');

const newSvgFunction = `const generateSVGIllustration = async (prompt: string, _engine: 'nvidia' | 'gemini' = 'nvidia'): Promise<string | null> => {
    try {
        console.log("Generating SVG dynamically using AI for prompt:", prompt);
        const aiPrompt = \`
You are an expert SVG designer. Create a clean, modern, and beautiful SVG vector illustration based on the following description.
Description: "\${prompt}"
Requirements:
1. Return ONLY the raw SVG code, starting with <svg> and ending with </svg>.
2. Do not use markdown blocks like \`\`\`svg. Just the raw code.
3. Use a viewBox of "0 0 500 350".
4. Use clean, professional colors (e.g., slate, blue, emerald, amber).
5. Ensure text is readable (system-ui, sans-serif) and elements are well-proportioned.
6. The background should be a clean white rectangle or omitted.
\`;
        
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
        try {
            return await svgToPngBase64(buildFallbackSVG(prompt));
        } catch (innerErr) {
            return null;
        }
    }
};`;

// Replace the old function. It starts with "const generateSVGIllustration = async " and ends before "export const verifyPrompt =" (or rather, just after the catch block of the old function).
// Let's use a regex to match it.
const regex = /const generateSVGIllustration = async \(prompt.*?return await svgToPngBase64\(buildFallbackSVG\(prompt\)\);\n        } catch \(innerErr\) {\n            return null;\n        }\n    }\n};/s;

if (regex.test(content)) {
    content = content.replace(regex, newSvgFunction);
    fs.writeFileSync('src/services/geminiService.ts', content);
    console.log("Patched successfully!");
} else {
    console.log("Regex did not match.");
}
