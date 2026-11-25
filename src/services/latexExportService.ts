import { Question, UserData, StartData } from '../types';
import { autoFormatMathInText, cleanUnescapedNewlines } from '../utils/mathUtils';
import { getActiveSessionToken } from './securityService';

function escapeLatexText(text: string): string {
    if (!text) return '';
    return text
        .replace(/\\/g, '\\textbackslash{}')
        .replace(/&/g, '\\&')
        .replace(/%/g, '\\%')
        .replace(/\$/g, '\\$')
        .replace(/#/g, '\\#')
        .replace(/_/g, '\\_')
        .replace(/\{/g, '\\{')
        .replace(/\}/g, '\\}')
        .replace(/~/g, '\\textasciitilde{}')
        .replace(/\^/g, '\\textasciicircum{}');
}

function cleanTikzCode(code: string): string {
    if (!code) return '';
    let cleaned = code.replace(/```latex/g, '').replace(/```tikz/g, '').replace(/```/g, '').trim();
    if (cleaned.includes('\\begin{tikzpicture}')) {
        const start = cleaned.indexOf('\\begin{tikzpicture}');
        const end = cleaned.lastIndexOf('\\end{tikzpicture}') + 17;
        if (start !== -1 && end > start) {
            cleaned = cleaned.substring(start, end);
        }
    }
    return cleaned;
}

function cleanLatexTable(code: string): string {
    if (!code) return '';
    let cleaned = cleanUnescapedNewlines(code);
    cleaned = cleaned.replace(/```latex/g, '').replace(/```table/g, '').replace(/```/g, '').trim();
    if (cleaned.includes('\\begin{document}')) {
        const start = cleaned.indexOf('\\begin{document}') + 16;
        const end = cleaned.lastIndexOf('\\end{document}');
        if (start !== -1 && end > start) {
            cleaned = cleaned.substring(start, end).trim();
        }
    }
    // Remove float table environment (\begin{table} ... \end{table}) which is incompatible inside multicols*
    cleaned = cleaned.replace(/\\begin\{table\}(?:\[[^\]]*\])?/gi, '');
    cleaned = cleaned.replace(/\\end\{table\}/gi, '');
    // Strip existing \begin{center} and \end{center} to avoid nested duplicates
    cleaned = cleaned.replace(/\\begin\{center\}/gi, '').replace(/\\end\{center\}/gi, '');
    // Convert HTML bold/italic in table cells if present
    cleaned = cleaned.replace(/<b>(.*?)<\/b>/gi, '\\textbf{$1}').replace(/<i>(.*?)<\/i>/gi, '\\textit{$1}');
    // Repair single backslash at end of table row into proper LaTeX double backslash \\
    cleaned = cleaned.replace(/(?<!\\)\\\s*(?=\n|\\hline|$)/g, '\\\\\n');
    return cleaned.trim();
}

function cleanChoiceText(choice: string): string {
    if (!choice) return '';
    return choice.replace(/^\(?[A-Ea-e]\)?[\.\)]\s*/, '').trim();
}

function convertMarkdownToLatex(text: string): string {
    if (!text) return '';
    const formatted = autoFormatMathInText(text);
    const parts = formatted.split(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g);
    return parts.map(part => {
        if (part.startsWith('$')) {
            return part;
        }
        let tex = part;
        tex = tex.replace(/<b>(.*?)<\/b>/gi, '\\textbf{$1}');
        tex = tex.replace(/<strong>(.*?)<\/strong>/gi, '\\textbf{$1}');
        tex = tex.replace(/<i>(.*?)<\/i>/gi, '\\textit{$1}');
        tex = tex.replace(/<em>(.*?)<\/em>/gi, '\\textit{$1}');
        tex = tex.replace(/<u>(.*?)<\/u>/gi, '\\underline{$1}');
        tex = tex.replace(/\*\*(.*?)\*\*/g, '\\textbf{$1}');
        tex = tex.replace(/\*(.*?)\*/g, '\\textit{$1}');
        
        // Handle line breaks cleanly:
        // Multiple newlines -> paragraph break with vertical spacing
        tex = tex.replace(/\n\n+/g, ' \\par\\vspace{0.15cm}\\noindent ');
        // Single newline -> line break so numbered items like (1), (2) drop down cleanly
        tex = tex.replace(/\n/g, ' \\par\\noindent ');
        
        // Escape special LaTeX characters if not already escaped
        tex = tex.replace(/(?<!\\)%/g, '\\%');
        tex = tex.replace(/(?<!\\)_/g, '\\_');
        tex = tex.replace(/(?<!\\)&/g, '\\&');
        tex = tex.replace(/(?<!\\)#/g, '\\#');
        tex = tex.replace(/(?<!\\)\^/g, '\\textasciicircum{}');
        return tex;
    }).join('');
}

const convertSvgToPngBase64 = (svgBase64: string): Promise<string> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width || 800;
            canvas.height = img.height || 600;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject('No canvas context');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => reject('Gagal memuat SVG untuk konversi PNG');
        img.src = svgBase64;
    });
};

export const exportQuestionsToLatexZip = async (
    questions: Question[], 
    _userData: UserData | null, 
    startData: StartData, 
    _zipFilename: string,
    customSubjectName?: string
) => {
    let imageCounter = 1;
    const images: {filename: string, data: string}[] = [];

    let pgQuestions = questions.filter(q => q.type === 'multiple-choice');
    let essayQuestions = questions.filter(q => q.type === 'essay');

    const isEn = startData?.language === 'en';
    const defaultSubj = isEn ? 'Exam Subject' : 'Nama mata pelajaran';
    const savedSubject = typeof window !== 'undefined' ? localStorage.getItem('detectedSubjectName') : null;
    const rawSubject = customSubjectName && customSubjectName.trim() 
        ? customSubjectName.trim() 
        : (startData?.detectedSubjectName || savedSubject || defaultSubj);
    const subjectTitle = escapeLatexText(rawSubject);

    let latexCode = `\\documentclass{article}
\\usepackage[top=1.5cm, bottom=2cm, left=2cm, right=2cm]{geometry}
\\usepackage{graphicx}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\usepackage{multicol}
\\usepackage{enumitem} 
\\usepackage{tikz}
\\usepackage{pgfplots}
\\pgfplotsset{compat=1.18}
\\usepackage{booktabs}
\\usepackage{tabularx}
\\begin{document}
\\begin{center}
    {\\textbf{${subjectTitle}}} 
\\end{center}
\\hrule 


`;

    const processImageAsync = async (base64Data: string | null | undefined): Promise<string> => {
        if (!base64Data) return '';
        try {
            let finalBase64 = base64Data;
            if (base64Data.startsWith('data:image/svg+xml')) {
                finalBase64 = await convertSvgToPngBase64(base64Data);
            }
            const filename = `image_${imageCounter}.png`;
            images.push({ filename, data: finalBase64 });
            imageCounter++;
            return `\\begin{center}\n            \\includegraphics[width=0.8\\linewidth]{${filename}}\n        \\end{center}\n`;
        } catch (e) {
            console.error("Error processing image for LaTeX", e);
            return '';
        }
    };

    if (pgQuestions.length > 0) {
        latexCode += `\\section{${isEn ? 'Multiple Choice' : 'Pilihan Ganda'}}\n`;
        latexCode += `\\begin{multicols*}{2} \n`;
        latexCode += `    \\begin{enumerate}\n`;
        for (const q of pgQuestions) {
            latexCode += `        \\item ${convertMarkdownToLatex(q.question)}\n`;
            
            if (q.tikzCode) {
                const cleanTikz = cleanTikzCode(q.tikzCode);
                if (cleanTikz) {
                    latexCode += `        \\begin{center}\n            \\resizebox{0.85\\linewidth}{!}{%\n                ${cleanTikz}%\n            }\n        \\end{center}\n`;
                }
            } else if (q.diagram) {
                let imgLatex = await processImageAsync(q.diagram);
                if (imgLatex) {
                    latexCode += `        ${imgLatex}\n`;
                }
            }
            
            if (q.latexTable) {
                const cleanTable = cleanLatexTable(q.latexTable);
                if (cleanTable) {
                    latexCode += `        \\begin{center}\n        {\\footnotesize\\setlength{\\tabcolsep}{3pt}\n        ${cleanTable}\n        }\n        \\end{center}\n`;
                }
            }

            if (q.referenceContent && q.referenceType === 'image') {
                 let refImg = await processImageAsync(q.referenceContent);
                 if (refImg) latexCode += `        ${refImg}\n`;
            } else if (q.referenceContent) {
                 latexCode += `        \\vspace{0.15cm}\n        \\begin{quote}\n        ${convertMarkdownToLatex(q.referenceContent)}\n        \\end{quote}\n        \\vspace{0.15cm}\n`;
            }

            if (q.choices && q.choices.length > 0) {
                latexCode += `        \\begin{enumerate}[label=\\alph*), nosep] \n`;
                for (const choice of q.choices) {
                    latexCode += `            \\item ${convertMarkdownToLatex(cleanChoiceText(choice))}\n`;
                }
                latexCode += `        \\end{enumerate}\n`;
            }
        }
        latexCode += `    \\end{enumerate}\n`;
        latexCode += `\\end{multicols*}\n\n`;
    }

    if (essayQuestions.length > 0) {
        latexCode += `\\section{${isEn ? 'Essay' : 'Esai'}}\n`;
        latexCode += `\\begin{enumerate}\n`;
        for (const q of essayQuestions) {
            latexCode += `    \\item ${convertMarkdownToLatex(q.question)}\n`;
            
            if (q.tikzCode) {
                const cleanTikz = cleanTikzCode(q.tikzCode);
                if (cleanTikz) {
                    latexCode += `    \\begin{center}\n        \\resizebox{0.85\\linewidth}{!}{%\n            ${cleanTikz}%\n        }\n    \\end{center}\n`;
                }
            } else if (q.diagram) {
                let imgLatex = await processImageAsync(q.diagram);
                if (imgLatex) {
                    latexCode += `    ${imgLatex}\n`;
                }
            }
            
            if (q.latexTable) {
                 const cleanTable = cleanLatexTable(q.latexTable);
                 if (cleanTable) {
                     latexCode += `    \\begin{center}\n    {\\footnotesize\\setlength{\\tabcolsep}{3pt}\n    ${cleanTable}\n    }\n    \\end{center}\n`;
                 }
            }
            
            if (q.referenceContent && q.referenceType === 'image') {
                 let refImg = await processImageAsync(q.referenceContent);
                 if (refImg) latexCode += `    ${refImg}\n`;
            } else if (q.referenceContent) {
                 latexCode += `    \\vspace{0.15cm}\n    \\begin{quote}\n    ${convertMarkdownToLatex(q.referenceContent)}\n    \\end{quote}\n    \\vspace{0.15cm}\n`;
            }
        }
        latexCode += `\\end{enumerate}\n\n`;

        latexCode += `\\newpage\n`;
        latexCode += `\\subsection{${isEn ? 'Essay Answer Sheet' : 'Lembar Jawaban Esai'}}\n`;
        latexCode += `\\newpage\n\n`;
    }

    if (pgQuestions.length > 0) {
        if (essayQuestions.length === 0) {
            latexCode += `\\newpage\n`;
        }
        latexCode += `\\section{${isEn ? 'Multiple Choice Answer Key' : 'Kunci Jawaban Pilihan Ganda'}}\n`;
        latexCode += `\\begin{enumerate}\n`;
        for (const q of pgQuestions) {
            latexCode += `    \\item ${q.correctAnswer ? convertMarkdownToLatex(q.correctAnswer) : ''}\n`;
        }
        latexCode += `\\end{enumerate}\n\n`;
    }

    if (essayQuestions.length > 0) {
        latexCode += `\\section{${isEn ? 'Essay Answer Key' : 'Kunci Jawaban Esai'}}\n`;
        latexCode += `\\begin{enumerate}\n`;
        for (const q of essayQuestions) {
            latexCode += `    \\item ${convertMarkdownToLatex(q.correctAnswer || (isEn ? 'See explanation.' : 'Lihat pembahasan.'))}\n`;
        }
        latexCode += `\\end{enumerate}\n\n`;
    }

    latexCode += `\\end{document}`;

    // Kirim permintaan kompilasi PDF ke server Express backend kita
    const response = await fetch('/api/compile-latex', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-security-token': getActiveSessionToken() || '',
        },
        body: JSON.stringify({
            latexCode,
            images,
        })
    });

    const data = await response.json();
    if (data.success && data.pdfBase64) {
        // Download PDF Base64 result
        const pdfBlob = new Blob([new Uint8Array(atob(data.pdfBase64).split('').map(c => c.charCodeAt(0)))], {type: 'application/pdf'});
        const url = URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        // Penamaan file PDF: nama subjek mata pelajaran yang diinput di dalam PDF adalah nama PDF itu juga
        const sanitizedSubject = rawSubject.replace(/[/\\?%*:|"<>]/g, '_').trim() || (isEn ? 'Exam_Subject' : 'Mata_Pelajaran');
        link.download = `${sanitizedSubject}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } else {
        throw new Error(data.error || 'Gagal generate PDF via backend');
    }
};
