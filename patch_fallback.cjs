const fs = require('fs');
let content = fs.readFileSync('src/services/geminiService.ts', 'utf8');

// The catch block currently looks like this:
/*
    } catch (e) {
        console.error("AI SVG Generator failed:", e);
        try {
            return await svgToPngBase64(buildFallbackSVG(prompt));
        } catch (innerErr) {
            return null;
        }
    }
*/

const target = `    } catch (e) {
        console.error("AI SVG Generator failed:", e);
        try {
            return await svgToPngBase64(buildFallbackSVG(prompt));
        } catch (innerErr) {
            return null;
        }
    }`;
    
const replacement = `    } catch (e) {
        console.error("AI SVG Generator failed:", e);
        return null;
    }`;

content = content.replace(target, replacement);
fs.writeFileSync('src/services/geminiService.ts', content);
console.log("Replaced fallback block!");
