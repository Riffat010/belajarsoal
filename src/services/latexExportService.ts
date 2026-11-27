import { Question, UserData, StartData } from '../types';
import {
    ALL_MATH_ENVIRONMENTS,
    INNER_MATH_ENVIRONMENTS,
    TABLE_ENVIRONMENTS,
    VERBATIM_ENVIRONMENTS,
    autoFormatMathInText,
    cleanUnescapedNewlines,
    consumeBalancedGroup,
    findMatchingEnvEnd,
    sanitizeUnicodeForLatex,
} from '../utils/mathUtils';
import { getActiveSessionToken } from './securityService';

function escapeLatexText(text: string): string {
    if (!text) return '';
    return sanitizeUnicodeForLatex(text, false)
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

const TIKZ_LIBRARIES_LINE =
    '\\usetikzlibrary{arrows,arrows.meta,calc,positioning,shapes,shapes.geometric,shapes.misc,decorations.pathmorphing,decorations.markings,decorations.pathreplacing,patterns,angles,quotes,intersections,fit,backgrounds,matrix,trees,automata}';

const TIKZ_ENV_REGEX = /\\begin\s*\{\s*(tikzpicture|circuitikz|pgfpicture)\s*\}|\\schemestart\b|\\chemfig(?:\[[^\]]*\])?\s*\{/i;

export function hasTikzEnvironment(code: string | null | undefined): boolean {
    if (!code || typeof code !== 'string') return false;
    return TIKZ_ENV_REGEX.test(code);
}

/**
 * Finds the first TikZ/Circuitikz/PGF environment, `\schemestart...\schemestop`, or `\chemfig[...]{...}`
 * in `normalized` and returns its start/end indices.
 */
function findFirstGraphicSpan(normalized: string): { start: number; end: number } | null {
    // 1. \begin{tikzpicture|circuitikz|pgfpicture} ... \end{...}
    const envMatch = /\\begin\s*\{\s*(tikzpicture|circuitikz|pgfpicture)\s*\}/i.exec(normalized);
    if (envMatch) {
        const envName = envMatch[1];
        const afterBegin = envMatch.index + envMatch[0].length;
        const endMatch = findMatchingEnvEnd(normalized, envName, afterBegin);
        if (endMatch) {
            return { start: envMatch.index, end: endMatch.endFinish };
        }
    }

    // 2. \schemestart ... \schemestop (takes precedence over inner \chemfig)
    const schemeMatch = /\\schemestart\b[\s\S]*?\\schemestop\b/.exec(normalized);
    if (schemeMatch) {
        return { start: schemeMatch.index, end: schemeMatch.index + schemeMatch[0].length };
    }

    // 3. \chemfig[opt]{balanced_braces}
    const chemfigMatch = /\\chemfig\b/.exec(normalized);
    if (chemfigMatch) {
        let pos = chemfigMatch.index + chemfigMatch[0].length;
        const opt = consumeBalancedGroup(normalized, pos, '[', ']');
        if (opt) pos = opt.nextPos;
        const arg = consumeBalancedGroup(normalized, pos, '{', '}');
        if (arg) {
            return { start: chemfigMatch.index, end: arg.nextPos };
        }
    }

    return null;
}

/**
 * Extracts the first TikZ/Circuitikz/PGF environment or Chemfig structure/scheme embedded inside arbitrary text
 * (e.g. a question string) while preserving nested environments such as scope/axis.
 */
export function extractEmbeddedTikz(text: string): { tikzCode: string | null; cleanedText: string } {
    if (!text || typeof text !== 'string' || !hasTikzEnvironment(text)) {
        return { tikzCode: null, cleanedText: text || '' };
    }
    const normalized = cleanUnescapedNewlines(text);
    const span = findFirstGraphicSpan(normalized);
    if (!span) {
        return { tikzCode: null, cleanedText: text };
    }
    const tikzCode = normalized.slice(span.start, span.end).trim();
    const cleanedText = (normalized.slice(0, span.start) + '\n' + normalized.slice(span.end))
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    return { tikzCode, cleanedText };
}

function extractTikzParts(code: string): { body: string; extraPreamble: string } {
    if (!code) return { body: '', extraPreamble: '' };
    let cleaned = cleanUnescapedNewlines(code)
        .replace(/```(?:latex|tikz|tex)?/gi, '')
        .replace(/```/g, '')
        .trim();

    const preambleLines: string[] = [];
    const preambleRegex = /^\\(?:usetikzlibrary|usepgfplotslibrary|usepackage|tikzset|pgfplotsset|setchemfig|definesubmol)\b[^\n]*$/gm;
    let pm: RegExpExecArray | null;
    while ((pm = preambleRegex.exec(cleaned)) !== null) {
        preambleLines.push(pm[0].trim());
    }

    let body = cleaned;
    const span = findFirstGraphicSpan(cleaned);
    if (span) {
        body = cleaned.slice(span.start, span.end).trim();
    }

    return { body, extraPreamble: preambleLines.join('\n') };
}

function cleanTikzCode(code: string): string {
    return extractTikzParts(code).body;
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
    cleaned = cleaned.replace(/\\begin\{table\*?\}(?:\[[^\]]*\])?/gi, '');
    cleaned = cleaned.replace(/\\end\{table\*?\}/gi, '');
    // Strip existing \begin{center} and \end{center} to avoid nested duplicates
    cleaned = cleaned.replace(/\\begin\{center\}/gi, '').replace(/\\end\{center\}/gi, '');
    // Replace longtable with tabular because longtable is forbidden inside multicols*
    cleaned = cleaned.replace(/\\begin\{longtable\}/g, '\\begin{tabular}');
    cleaned = cleaned.replace(/\\end\{longtable\}/g, '\\end{tabular}');
    cleaned = cleaned.replace(/\\(endfirsthead|endhead|endfoot|endlastfoot)\b/g, '');
    // Convert HTML bold/italic in table cells if present
    cleaned = cleaned
        .replace(/<b>(.*?)<\/b>/gi, '\\textbf{$1}')
        .replace(/<strong>(.*?)<\/strong>/gi, '\\textbf{$1}')
        .replace(/<i>(.*?)<\/i>/gi, '\\textit{$1}')
        .replace(/<em>(.*?)<\/em>/gi, '\\textit{$1}');
    // Sanitize Unicode characters inside table cells (respecting math blocks)
    cleaned = sanitizeUnicodePreserveMath(cleaned);
    // Repair single backslash at end of table row into proper LaTeX double backslash \\
    cleaned = cleaned.replace(/(?<!\\)\\\s*(?=\n|\\hline|$)/g, '\\\\\n');
    return cleaned.trim();
}

function cleanChoiceText(choice: string): string {
    if (!choice) return '';
    return choice.replace(/^\(?[A-Ea-e]\)?[\.\)]\s*/, '').trim();
}

function sanitizeUnicodePreserveMath(text: string): string {
    const mathRegex = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^\$\n]+?\$)/g;
    const parts = text.split(mathRegex);
    return parts.map((p) => {
        if (!p) return '';
        if (p.startsWith('$') || p.startsWith('\\[') || p.startsWith('\\(')) {
            return sanitizeUnicodeForLatex(p, true);
        }
        return sanitizeUnicodeForLatex(p, false);
    }).join('');
}

function escapePlainTextChunkToLatex(plain: string, isInsideListOrBlock: boolean = false): string {
    if (!plain) return '';
    const formatted = autoFormatMathInText(plain);
    const mathRegex = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^\$\n]+?\$)/g;
    const parts = formatted.split(mathRegex);

    return parts.map((part) => {
        if (!part) return '';
        if (part.startsWith('$') || part.startsWith('\\[') || part.startsWith('\\(')) {
            return sanitizeUnicodeForLatex(part, true);
        }

        let tex = part;
        // Convert HTML tags if present
        tex = tex.replace(/<b>([\s\S]*?)<\/b>/gi, '\\textbf{$1}');
        tex = tex.replace(/<strong>([\s\S]*?)<\/strong>/gi, '\\textbf{$1}');
        tex = tex.replace(/<i>([\s\S]*?)<\/i>/gi, '\\textit{$1}');
        tex = tex.replace(/<em>([\s\S]*?)<\/em>/gi, '\\textit{$1}');
        tex = tex.replace(/<u>([\s\S]*?)<\/u>/gi, '\\underline{$1}');
        tex = tex.replace(/<br\s*\/?>/gi, '\n');
        tex = tex.replace(/<\/?(?:div|p|span)[^>]*>/gi, '');

        // Markdown formatting
        tex = tex.replace(/\*\*(.*?)\*\*/g, '\\textbf{$1}');
        tex = tex.replace(/(?<!\\)\*(.*?)\*/g, '\\textit{$1}');

        // Escape special LaTeX characters if not already escaped (BEFORE Unicode conversion which may introduce $...$)
        tex = tex.replace(/(?<!\\)%/g, '\\%');
        tex = tex.replace(/(?<!\\)_/g, '\\_');
        tex = tex.replace(/(?<!\\)&/g, '\\&');
        tex = tex.replace(/(?<!\\)#/g, '\\#');
        tex = tex.replace(/(?<!\\)\^/g, '\\textasciicircum{}');

        // Convert Unicode math/special symbols to LaTeX-safe commands
        tex = sanitizeUnicodeForLatex(tex, false);

        // Handle line breaks cleanly without breaking list structure
        if (isInsideListOrBlock) {
            tex = tex.replace(/\n\n+/g, ' \\par ');
            tex = tex.replace(/\n/g, ' ');
        } else {
            tex = tex.replace(/\n\n+/g, ' \\par\\vspace{0.15cm}\\noindent ');
            tex = tex.replace(/\n/g, ' \\par\\noindent ');
        }
        return tex;
    }).join('');
}

const KNOWN_SAFE_LATEX_TEXT_ENVS = new Set<string>([
    'center', 'flushleft', 'flushright', 'quote', 'quotation', 'verse',
    'theorem', 'lemma', 'proposition', 'corollary', 'definition', 'example', 'remark', 'proof',
    'teorema', 'definisi', 'contoh', 'catatan',
]);

/**
 * Splits a LaTeX list body by top-level `\item` commands (ignoring nested environments)
 * so we can safely convert each item's content without ever putting `\par\noindent` before `\item`.
 */
function convertListEnvForLatex(envName: string, rawInner: string, depth: number): string {
    const mappedEnv =
        envName.startsWith('enumerate') || envName === 'compactenum' || envName === 'inparaenum' || envName === 'asparaenum'
            ? 'enumerate'
            : envName.startsWith('description') || envName === 'compactdesc'
                ? 'description'
                : 'itemize';

    let pos = 0;
    let optBracket = '';
    const opt = consumeBalancedGroup(rawInner, pos, '[', ']');
    if (opt) {
        optBracket = `[${opt.content}]`;
        pos = opt.nextPos;
    } else {
        optBracket = '[nosep, leftmargin=*]';
    }

    const body = rawInner.slice(pos);
    const tokenRegex = /\\(begin|end)\s*\{([^}]+)\}|\\item\b/g;
    let nestDepth = 0;
    const itemStarts: { start: number; afterCmd: number }[] = [];

    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(body)) !== null) {
        if (m[1] === 'begin') nestDepth++;
        else if (m[1] === 'end') nestDepth = Math.max(0, nestDepth - 1);
        else if (nestDepth === 0) {
            itemStarts.push({ start: m.index, afterCmd: m.index + m[0].length });
        }
    }

    if (itemStarts.length === 0) {
        return convertMarkdownToLatex(body, depth + 1);
    }

    let out = `\n\\begin{${mappedEnv}}${optBracket}\n`;
    for (let i = 0; i < itemStarts.length; i++) {
        const cur = itemStarts[i];
        const nextStart = i + 1 < itemStarts.length ? itemStarts[i + 1].start : body.length;
        const customOpt = consumeBalancedGroup(body, cur.afterCmd, '[', ']');
        let itemLabel = '';
        let contentStart = cur.afterCmd;
        if (customOpt && customOpt.nextPos <= nextStart) {
            itemLabel = `[${escapePlainTextChunkToLatex(customOpt.content.trim(), true)}]`;
            contentStart = customOpt.nextPos;
        }
        const itemContent = body.slice(contentStart, nextStart).trim();
        out += `    \\item${itemLabel} ${convertMarkdownToLatex(itemContent, depth + 1, true)}\n`;
    }
    out += `\\end{${mappedEnv}}\n`;
    return out;
}

/**
 * Converts Markdown, Unicode, and ALL LaTeX environments into clean, pdflatex-safe LaTeX code
 * that will never crash inside `multicols*` or `enumerate`.
 */
function convertMarkdownToLatex(text: string, depth: number = 0, isInsideList: boolean = false): string {
    if (!text || depth > 10) return text || '';

    const normalized = cleanUnescapedNewlines(text);
    let out = '';
    let cursor = 0;

    // Match either a math block ($$...$$, \[...\], \(...\), $...$), \schemestart...\schemestop, \chemfig, or \begin{envName}
    const tokenRegex = /((?<!\\)\$\$[\s\S]*?(?<!\\)\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\\n])+?(?<!\\)\$|\\schemestart\b[\s\S]*?\\schemestop\b|\\chemfig\b|\\begin\s*\{([a-zA-Z0-9_*-]+)\})/g;

    while (cursor < normalized.length) {
        tokenRegex.lastIndex = cursor;
        const m = tokenRegex.exec(normalized);
        if (!m) {
            out += escapePlainTextChunkToLatex(normalized.slice(cursor), isInsideList);
            break;
        }

        // Plain text before this token
        if (m.index > cursor) {
            const plainBefore = normalized.slice(cursor, m.index);
            // Avoid trailing \par\noindent right before a block environment
            const trimmedPlain = m[2] ? plainBefore.replace(/\n+$/, '') : plainBefore;
            out += escapePlainTextChunkToLatex(trimmedPlain, isInsideList);
        }

        // Case A0: \chemfig[opt]{...}
        if (m[0] === '\\chemfig') {
            let pos = m.index + m[0].length;
            const opt = consumeBalancedGroup(normalized, pos, '[', ']');
            if (opt) pos = opt.nextPos;
            const arg = consumeBalancedGroup(normalized, pos, '{', '}');
            const endPos = arg ? arg.nextPos : pos;
            out += normalized.slice(m.index, endPos);
            cursor = endPos;
            continue;
        }

        // Case A: Inline/display math delimiter or \schemestart...\schemestop
        if (!m[2]) {
            if (m[0].startsWith('\\schemestart')) {
                out += `\n\\begin{center}\n${m[0]}\n\\end{center}\n`;
            } else {
                out += sanitizeUnicodeForLatex(m[0], true);
            }
            cursor = m.index + m[0].length;
            continue;
        }

        // Case B: \begin{envName} ... \end{envName}
        const envName = m[2].trim();
        const afterBegin = m.index + m[0].length;
        const matchEnd = findMatchingEnvEnd(normalized, envName, afterBegin);

        if (!matchEnd) {
            // Unclosed environment tag -> skip safely
            cursor = afterBegin;
            continue;
        }

        const fullBlock = normalized.slice(m.index, matchEnd.endFinish);
        const rawInner = normalized.slice(afterBegin, matchEnd.endStart);
        cursor = matchEnd.endFinish;
        // Skip immediate single newline after block environment to avoid blank \par\noindent
        if (normalized[cursor] === '\n') cursor++;

        // 1. Math environments
        if (ALL_MATH_ENVIRONMENTS.has(envName)) {
            const safeMath = sanitizeUnicodeForLatex(fullBlock, true);
            if (INNER_MATH_ENVIRONMENTS.has(envName)) {
                out += `\n\\[\n${safeMath}\n\\]\n`;
            } else {
                out += `\n${safeMath}\n`;
            }
            continue;
        }

        // 2. Table environments
        if (TABLE_ENVIRONMENTS.has(envName)) {
            const cleanedTbl = cleanLatexTable(fullBlock);
            out += `\n\\begin{center}\n{\\footnotesize\\setlength{\\tabcolsep}{3pt}\n${cleanedTbl}\n}\n\\end{center}\n`;
            continue;
        }

        // 3. List environments
        if (
            envName.startsWith('enumerate') || envName === 'compactenum' || envName === 'inparaenum' || envName === 'asparaenum' ||
            envName.startsWith('itemize') || envName === 'compactitem' || envName === 'inparaitem' || envName === 'asparaitem' ||
            envName.startsWith('description') || envName === 'compactdesc'
        ) {
            out += convertListEnvForLatex(envName, rawInner, depth);
            continue;
        }

        // 4. Verbatim / code environments (avoid minted/listings dependency failures by using standard verbatim)
        if (VERBATIM_ENVIRONMENTS.has(envName)) {
            let bodyStart = 0;
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) bodyStart = opt.nextPos;
            if (envName === 'minted') {
                const lang = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                if (lang) bodyStart = lang.nextPos;
            }
            const codeBody = rawInner.slice(bodyStart).replace(/^\n/, '').replace(/\n$/, '');
            out += `\n\\begin{verbatim}\n${codeBody}\n\\end{verbatim}\n`;
            continue;
        }

        // 5. Float / multicols / document containers (must be unwrapped inside multicols*)
        if (
            envName === 'table' || envName === 'table*' || envName === 'wraptable' || envName === 'sidewaystable' ||
            envName === 'figure' || envName === 'figure*' || envName === 'wrapfigure' || envName === 'sidewaysfigure' ||
            envName === 'multicols' || envName === 'multicols*' || envName === 'document' || envName === 'minipage' ||
            envName === 'adjustbox' || envName === 'samepage' || envName === 'sloppypar'
        ) {
            let bodyStart = 0;
            for (let k = 0; k < 2; k++) {
                const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
                if (opt) { bodyStart = opt.nextPos; continue; }
                if (envName === 'minipage' || envName === 'multicols' || envName === 'multicols*' || envName === 'adjustbox') {
                    const br = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                    if (br) { bodyStart = br.nextPos; continue; }
                }
                break;
            }
            out += `\n${convertMarkdownToLatex(rawInner.slice(bodyStart).trim(), depth + 1, isInsideList)}\n`;
            continue;
        }

        // 6. TikZ graphics embedded in question text
        if (envName === 'tikzpicture' || envName === 'circuitikz' || envName === 'pgfpicture') {
            out += `\n\\begin{center}\n\\resizebox{0.85\\linewidth}{!}{%\n${fullBlock}%\n}\n\\end{center}\n`;
            continue;
        }

        // 7. Known safe text/theorem environments
        if (KNOWN_SAFE_LATEX_TEXT_ENVS.has(envName)) {
            let bodyStart = 0;
            let optStr = '';
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) {
                optStr = `[${escapePlainTextChunkToLatex(opt.content, true)}]`;
                bodyStart = opt.nextPos;
            }
            const innerConverted = convertMarkdownToLatex(rawInner.slice(bodyStart).trim(), depth + 1, isInsideList);
            out += `\n\\begin{${envName}}${optStr}\n${innerConverted}\n\\end{${envName}}\n`;
            continue;
        }

        // 8. Box environments -> safe fbox/quote fallback so missing tcolorbox/mdframed never breaks compilation
        if (envName === 'tcolorbox' || envName === 'mdframed' || envName === 'framed' || envName === 'shaded' || envName === 'callout') {
            let bodyStart = 0;
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) bodyStart = opt.nextPos;
            const innerConverted = convertMarkdownToLatex(rawInner.slice(bodyStart).trim(), depth + 1, isInsideList);
            out += `\n\\begin{quote}\n${innerConverted}\n\\end{quote}\n`;
            continue;
        }

        // 9. Universal safe fallback for any custom/unknown environment
        {
            let bodyStart = 0;
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) bodyStart = opt.nextPos;
            out += `\n${convertMarkdownToLatex(rawInner.slice(bodyStart).trim(), depth + 1, isInsideList)}\n`;
        }
    }

    return out;
}

const convertImageSrcToPngBase64 = (imgSrc: string): Promise<string> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width || 800;
            canvas.height = img.naturalHeight || img.height || 600;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject('No canvas context');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => reject('Gagal memuat gambar untuk konversi PNG');
        img.src = imgSrc;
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
    const images: { filename: string; data: string }[] = [];

    const pgQuestions = questions.filter((q) => q.type === 'multiple-choice');
    const essayQuestions = questions.filter((q) => q.type === 'essay');

    const isEn = startData?.language === 'en';
    const defaultSubj = isEn ? 'Exam Subject' : 'Nama mata pelajaran';
    const savedSubject = typeof window !== 'undefined' ? localStorage.getItem('detectedSubjectName') : null;
    const rawSubject =
        customSubjectName && customSubjectName.trim()
            ? customSubjectName.trim()
            : startData?.detectedSubjectName || savedSubject || defaultSubj;
    const subjectTitle = escapeLatexText(rawSubject);

    let latexCode = `\\documentclass{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage[top=1.5cm, bottom=2cm, left=2cm, right=2cm]{geometry}
\\usepackage{graphicx}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\usepackage{multicol}
\\usepackage[shortlabels]{enumitem}
\\usepackage{tikz}
${TIKZ_LIBRARIES_LINE}
\\usepackage{pgfplots}
\\pgfplotsset{compat=1.18}
\\IfFileExists{circuitikz.sty}{\\usepackage{circuitikz}}{}
\\usepackage{booktabs}
\\usepackage{tabularx}
\\usepackage{array}
\\IfFileExists{amsthm.sty}{\\usepackage{amsthm}}{}
\\IfFileExists{mathtools.sty}{\\usepackage{mathtools}}{}
\\IfFileExists{multirow.sty}{\\usepackage{multirow}}{}
\\IfFileExists{xcolor.sty}{\\usepackage{xcolor}}{}
\\IfFileExists{colortbl.sty}{\\usepackage{colortbl}}{}
\\IfFileExists{cancel.sty}{\\usepackage{cancel}}{}
\\IfFileExists{ulem.sty}{\\usepackage[normalem]{ulem}}{}
\\IfFileExists{gensymb.sty}{\\usepackage{gensymb}}{}
\\IfFileExists{textcomp.sty}{\\usepackage{textcomp}}{}
\\IfFileExists{mhchem.sty}{\\usepackage[version=4]{mhchem}}{}
\\IfFileExists{chemfig.sty}{\\usepackage{chemfig}}{}
\\IfFileExists{siunitx.sty}{\\usepackage{siunitx}}{}
\\IfFileExists{physics.sty}{\\usepackage{physics}}{}
\\IfFileExists{braket.sty}{\\usepackage{braket}}{}
\\IfFileExists{amsthm.sty}{%
  \\newtheorem{theorem}{Teorema}
  \\newtheorem{teorema}{Teorema}
  \\newtheorem{lemma}{Lema}
  \\newtheorem{proposition}{Proposisi}
  \\newtheorem{corollary}{Akibat}
  \\theoremstyle{definition}
  \\newtheorem{definition}{Definisi}
  \\newtheorem{definisi}{Definisi}
  \\newtheorem{example}{Contoh}
  \\newtheorem{contoh}{Contoh}
  \\theoremstyle{remark}
  \\newtheorem{remark}{Catatan}
  \\newtheorem{catatan}{Catatan}
}{}
\\begin{document}
\\begin{center}
    {\\textbf{${subjectTitle}}}
\\end{center}
\\hrule


`;

    const processImageAsync = async (rawImg: string | null | undefined): Promise<string> => {
        if (!rawImg || typeof rawImg !== 'string') return '';
        const trimmed = rawImg.trim();
        if (!trimmed) return '';

        try {
            let finalBase64 = '';
            let ext = 'png';

            if (trimmed.startsWith('<svg')) {
                const svgDataUri = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(trimmed)))}`;
                finalBase64 = await convertImageSrcToPngBase64(svgDataUri);
            } else if (trimmed.startsWith('data:image/svg+xml')) {
                finalBase64 = await convertImageSrcToPngBase64(trimmed);
            } else if (trimmed.startsWith('data:image/png;base64,')) {
                finalBase64 = trimmed;
                ext = 'png';
            } else if (trimmed.startsWith('data:image/jpeg;base64,') || trimmed.startsWith('data:image/jpg;base64,')) {
                finalBase64 = trimmed;
                ext = 'jpg';
            } else if (trimmed.startsWith('data:image/')) {
                // Convert webp/gif/etc. to PNG for pdflatex compatibility
                finalBase64 = await convertImageSrcToPngBase64(trimmed);
            } else if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
                finalBase64 = await convertImageSrcToPngBase64(trimmed);
            } else {
                return '';
            }

            if (!finalBase64 || !finalBase64.includes('base64,')) return '';
            const filename = `image_${imageCounter}.${ext}`;
            images.push({ filename, data: finalBase64 });
            imageCounter++;
            return `\\begin{center}\n            \\includegraphics[width=0.8\\linewidth]{${filename}}\n        \\end{center}\n`;
        } catch (e) {
            console.warn('Skipping image for LaTeX export due to conversion error:', e);
            return '';
        }
    };

    if (pgQuestions.length > 0) {
        latexCode += `\\section{${isEn ? 'Multiple Choice' : 'Pilihan Ganda'}}\n`;
        latexCode += `\\begin{multicols*}{2}\n`;
        latexCode += `    \\begin{enumerate}\n`;
        for (const q of pgQuestions) {
            latexCode += `        \\item ${convertMarkdownToLatex(q.question)}\n`;

            if (q.tikzCode) {
                const cleanTikz = cleanTikzCode(q.tikzCode);
                if (cleanTikz) {
                    latexCode += `        \\begin{center}\n            \\resizebox{0.85\\linewidth}{!}{%\n                ${cleanTikz}%\n            }\n        \\end{center}\n`;
                }
            } else if (q.diagram) {
                const imgLatex = await processImageAsync(q.diagram);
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
                const refImg = await processImageAsync(q.referenceContent);
                if (refImg) latexCode += `        ${refImg}\n`;
            } else if (q.referenceContent) {
                latexCode += `        \\vspace{0.15cm}\n        \\begin{quote}\n        ${convertMarkdownToLatex(q.referenceContent)}\n        \\end{quote}\n        \\vspace{0.15cm}\n`;
            }

            if (q.choices && q.choices.length > 0) {
                latexCode += `        \\begin{enumerate}[label=\\alph*), nosep]\n`;
                for (const choice of q.choices) {
                    latexCode += `            \\item ${convertMarkdownToLatex(cleanChoiceText(choice), 0, true)}\n`;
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
                const imgLatex = await processImageAsync(q.diagram);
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
                const refImg = await processImageAsync(q.referenceContent);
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
            latexCode += `    \\item ${q.correctAnswer ? convertMarkdownToLatex(q.correctAnswer, 0, true) : ''}\n`;
        }
        latexCode += `\\end{enumerate}\n\n`;
    }

    if (essayQuestions.length > 0) {
        latexCode += `\\section{${isEn ? 'Essay Answer Key' : 'Kunci Jawaban Esai'}}\n`;
        latexCode += `\\begin{enumerate}\n`;
        for (const q of essayQuestions) {
            latexCode += `    \\item ${convertMarkdownToLatex(q.correctAnswer || (isEn ? 'See explanation.' : 'Lihat pembahasan.'), 0, true)}\n`;
        }
        latexCode += `\\end{enumerate}\n\n`;
    }

    latexCode += `\\end{document}`;

    let pdfBlob: Blob | null = null;
    let backendError = '';

    // 1. Kirim permintaan kompilasi PDF ke server Express/Vercel backend kita
    try {
        const response = await fetch('/api/compile-latex', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-security-token': getActiveSessionToken() || '',
            },
            body: JSON.stringify({
                latexCode,
                images,
            }),
        });

        const contentType = response.headers.get('content-type') || '';
        if (response.ok && contentType.includes('application/json')) {
            const data = await response.json();
            if (data.success && data.pdfBase64) {
                pdfBlob = new Blob(
                    [new Uint8Array(atob(data.pdfBase64).split('').map((c) => c.charCodeAt(0)))],
                    { type: 'application/pdf' }
                );
            } else {
                backendError = data.error || 'Gagal generate PDF via backend';
            }
        } else {
            const rawText = await response.text();
            backendError = rawText.slice(0, 200) || `HTTP ${response.status} saat kompilasi PDF`;
        }
    } catch (err: any) {
        backendError = err?.message || 'Gagal menghubungi server kompilasi PDF';
    }

    // 2. Fallback otomatis langsung ke cloud LaTeX compiler (mengatasi limit payload 4.5MB / timeout serverless Vercel)
    if (!pdfBlob) {
        console.warn('[PDF Export] Backend compile gagal, mencoba fallback langsung ke cloud LaTeX:', backendError);
        const resources: any[] = [{ main: true, content: latexCode }];
        for (const img of images) {
            const rawB64 = img.data.includes('base64,') ? img.data.split('base64,')[1] : '';
            if (rawB64) {
                resources.push({ path: img.filename, file: rawB64 });
            }
        }

        const cloudResp = await fetch('https://latex.ytotech.com/builds/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ compiler: 'pdflatex', resources }),
        });

        if (cloudResp.ok) {
            const buf = await cloudResp.arrayBuffer();
            const header = new TextDecoder('ascii').decode(new Uint8Array(buf.slice(0, 5)));
            if (header === '%PDF-') {
                pdfBlob = new Blob([buf], { type: 'application/pdf' });
            }
        }
    }

    if (pdfBlob) {
        const url = URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        const sanitizedSubject =
            rawSubject.replace(/[/\\?%*:|"<>]/g, '_').trim() || (isEn ? 'Exam_Subject' : 'Mata_Pelajaran');
        link.download = `${sanitizedSubject}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } else {
        throw new Error(backendError || 'Gagal generate PDF');
    }
};

/**
 * Renders page 1 of a standalone TikZ PDF (base64 or Uint8Array) to a crisp PNG data URL using PDF.js.
 */
async function renderStandalonePdfToPng(pdfBytes: Uint8Array): Promise<string | null> {
    const pdfjsLib = (window as any).pdfjsLib;
    if (!pdfjsLib || typeof pdfjsLib.getDocument !== 'function') {
        return null;
    }

    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2.5 });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/png');
}

const tikzPngCache = new Map<string, string>();
const tikzInFlight = new Map<string, Promise<string | null>>();

/**
 * Compiles raw TikZ/Circuitikz/PGF code to a PNG data URL (supports local SVG via /api/compile-tikz,
 * Vercel serverless PDF via /api/compile-tikz, and direct browser cloud LaTeX fallback).
 */
export async function compileTikzToPngDataUrl(
    tikzCode: string,
    svgToPngFn?: (svg: string) => Promise<string>
): Promise<string | null> {
    if (!hasTikzEnvironment(tikzCode)) return null;

    const { body, extraPreamble } = extractTikzParts(tikzCode);
    if (!body) return null;

    const cacheKey = `${extraPreamble}\n${body}`.trim();
    const cached = tikzPngCache.get(cacheKey);
    if (cached) return cached;

    const existingPromise = tikzInFlight.get(cacheKey);
    if (existingPromise) return existingPromise;

    const runCompile = async (): Promise<string | null> => {
        const payloadCode = extraPreamble ? `${extraPreamble}\n${body}` : body;

        const convertSvg = async (svgStr: string): Promise<string> => {
            if (svgToPngFn) return svgToPngFn(svgStr);
            const svgDataUri = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgStr)))}`;
            return convertImageSrcToPngBase64(svgDataUri);
        };

        // 1. Try backend /api/compile-tikz (with 1 automatic retry for transient serverless cold starts)
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const resp = await fetch('/api/compile-tikz', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tikzCode: payloadCode }),
                });

                if (resp.ok) {
                    const ct = resp.headers.get('content-type') || '';
                    if (ct.includes('application/json')) {
                        const tikzRes = await resp.json();
                        if (tikzRes.success && tikzRes.svg) {
                            const png = await convertSvg(tikzRes.svg);
                            if (png) {
                                tikzPngCache.set(cacheKey, png);
                                return png;
                            }
                        }
                        if (tikzRes.success && tikzRes.pdfBase64) {
                            const bytes = new Uint8Array(atob(tikzRes.pdfBase64).split('').map((c) => c.charCodeAt(0)));
                            const png = await renderStandalonePdfToPng(bytes);
                            if (png) {
                                tikzPngCache.set(cacheKey, png);
                                return png;
                            }
                        }
                    }
                    break;
                }
                if (attempt === 0 && resp.status >= 500) {
                    await new Promise((r) => setTimeout(r, 700));
                    continue;
                }
                break;
            } catch (err) {
                if (attempt === 0) {
                    await new Promise((r) => setTimeout(r, 700));
                    continue;
                }
                console.warn('[TikZ] /api/compile-tikz gagal, mencoba cloud fallback:', err);
            }
        }

        // 2. Direct browser fallback to cloud LaTeX compiler (for Vercel limits/timeouts)
        try {
            const isChemfigGraphic = /\\(?:chemfig|schemestart)\b/.test(body);
            const standaloneOpts = isChemfigGraphic ? 'border=6pt' : 'tikz,border=4pt';
            const fullTex = tikzCode.includes('\\documentclass')
                ? cleanUnescapedNewlines(tikzCode)
                : `\\documentclass[${standaloneOpts}]{standalone}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{tikz}
${TIKZ_LIBRARIES_LINE}
\\usepackage{pgfplots}
\\pgfplotsset{compat=1.18}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\usepackage{xcolor}
\\IfFileExists{circuitikz.sty}{\\usepackage{circuitikz}}{}
\\IfFileExists{siunitx.sty}{\\usepackage{siunitx}}{}
\\IfFileExists{mhchem.sty}{\\usepackage[version=4]{mhchem}}{}
\\IfFileExists{chemfig.sty}{\\usepackage{chemfig}}{}
${extraPreamble}
\\begin{document}
${body}
\\end{document}`;

            const cloudResp = await fetch('https://latex.ytotech.com/builds/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    compiler: 'pdflatex',
                    resources: [{ main: true, content: fullTex }],
                }),
            });

            if (cloudResp.ok) {
                const buf = new Uint8Array(await cloudResp.arrayBuffer());
                const header = new TextDecoder('ascii').decode(buf.slice(0, 5));
                if (header === '%PDF-') {
                    const png = await renderStandalonePdfToPng(buf);
                    if (png) {
                        tikzPngCache.set(cacheKey, png);
                        return png;
                    }
                }
            }
        } catch (cloudErr) {
            console.warn('[TikZ] Cloud fallback gagal:', cloudErr);
        }

        return null;
    };

    const promise = runCompile().finally(() => {
        tikzInFlight.delete(cacheKey);
    });
    tikzInFlight.set(cacheKey, promise);
    return promise;
}

