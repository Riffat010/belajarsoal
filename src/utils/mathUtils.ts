/**
 * Math & LaTeX utilities for cleaning text, formatting math formulas,
 * normalizing escaped newlines, and parsing LaTeX tables.
 */

// Regex for known LaTeX commands that legitimately begin with \n
const KNOWN_LATEX_N_COMMANDS = /\\(nabla|natural|nearrow|neg|neq|ne|newline|newpage|ni|nocite|noindent|normalsize|not|notin|nu|number|nwarrow|nexists|ngeq|nleq|ngtr|nless|nmid|nparallel|nsubset|nsupset|nsubseteq|nsupseteq|nleftarrow|nrightarrow|nLeftarrow|nRightarrow|nleftrightarrow|nLeftrightarrow|nvdash|nvDash)\b/g;

/**
 * Normalizes literal backslash-n sequences ("\n" or "\\n" as characters) into
 * real newline characters (\n), while protecting valid LaTeX commands (e.g. \nabla, \neq, \nu).
 * This eliminates the annoying literal "\n" displayed across questions, choices, and explanations.
 */
export function cleanUnescapedNewlines(text: string): string {
    if (!text || typeof text !== 'string') return '';

    // 1. Standardize carriage returns
    let cleaned = text.replace(/\\r\\n/g, '\n').replace(/\\r/g, '\n').replace(/\r\n|\r/g, '\n');

    // 2. Protect legitimate LaTeX commands starting with \n
    const preservedCmds: string[] = [];
    cleaned = cleaned.replace(KNOWN_LATEX_N_COMMANDS, (match) => {
        preservedCmds.push(match);
        return `__PRESERVED_LATEX_N_${preservedCmds.length - 1}__`;
    });

    // 3. Replace double backslash n ("\\n") and single backslash n ("\n") literals
    cleaned = cleaned.replace(/\\\\n/gi, '\n');
    cleaned = cleaned.replace(/\\n/gi, '\n');

    // 4. Restore preserved LaTeX commands
    cleaned = cleaned.replace(/__PRESERVED_LATEX_N_(\d+)__/g, (_, idx) => preservedCmds[Number(idx)] || '');

    return cleaned;
}

/**
 * Utility function to automatically detect naked mathematical variables (e.g. v_A, t_B, x_1, P_0, E_k, x^2, 10^5, 30^\circ),
 * naked LaTeX commands (\frac{1}{2}, \alpha, \sqrt{x}), or ratios/equations without math delimiters ($),
 * and wrap them in inline LaTeX dollar signs ($...$) so MathJax and LaTeX export can render them visually.
 */
export function autoFormatMathInText(text: string): string {
    if (!text || typeof text !== 'string') return '';

    // First clean any unescaped literal \n
    let cleanedText = cleanUnescapedNewlines(text);

    // Helper to replace text ONLY outside existing $...$ or $$...$$ blocks
    function replaceOutsideMath(str: string, regex: RegExp, replacer: (...args: any[]) => string): string {
        const mathSplitRegex = /(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g;
        const subParts = str.split(mathSplitRegex);
        return subParts.map(sub => {
            if (sub.startsWith('$')) return sub;
            return sub.replace(regex, replacer);
        }).join('');
    }

    let result = cleanedText;

    // 1. Detect naked variables or numbers with subscripts or superscripts
    // Examples: v_A, v_B, t_A, t_B, x_1, x_2, P_0, E_k, v_{max}, x^2, 10^5, 10^{-3}, 30^\circ, 30^{\circ}
    const nakedVarRegex = /(?<![a-zA-Z0-9_\\])([a-zA-Z0-9]+(?:_(?:[a-zA-Z0-9]+|\{[^{}]+\})|\^(?:[a-zA-Z0-9\-+]+|\{[^{}]+\}|\\[a-zA-Z]+))+)(?![a-zA-Z0-9_\\])/g;
    result = replaceOutsideMath(result, nakedVarRegex, (match) => `$${match}$`);

    // 2. Detect naked LaTeX commands outside math mode (excluding text-formatting commands like \textbf, \textit, \begin, etc.)
    const textFormattingOrEnvRegex = /^\\(textbf|textit|text|underline|emph|begin|end|hline|cline|toprule|midrule|bottomrule|item)$/;
    const nakedLatexCmd = /(\\[a-zA-Z]+\b(?:\{[^{}]*\}|\[[^\]]*\]|\^[a-zA-Z0-9]+|_[a-zA-Z0-9]+)*)/g;
    result = replaceOutsideMath(result, nakedLatexCmd, (match) => {
        const cmdNameMatch = match.match(/^(\\[a-zA-Z]+)/);
        if (cmdNameMatch && textFormattingOrEnvRegex.test(cmdNameMatch[1])) {
            return match; // Keep text formatting commands as normal text
        }
        return `$${match}$`;
    });

    // 3. Merge adjacent math blocks separated by ratios (:) or equal signs or math operators for cleaner rendering
    result = result.replace(/\$([^\$]+)\$\s*:\s*\$([^\$]+)\$/g, '$$$1 : $2$$');
    result = result.replace(/\$([^\$]+)\$\s*=\s*([0-9\s:/\\.-]+?)(?=\s+(?:dan|atau|maka|dengan|adalah|\)|$)|$)/g, '$$$1 = $2$$');

    return result;
}

/**
 * Parses LaTeX text formatting commands (e.g. \textbf{...}, \textit{...}, \underline{...}, etc.)
 * into proper HTML tags, even when the command argument contains inline math ($X$) or nested braces.
 * Also cleans away stray LaTeX layout/sizing commands (\noindent, \footnotesize, \vspace, etc.).
 */
export function convertLatexCommandsToHtml(text: string): string {
    if (!text || typeof text !== 'string') return '';

    // 1. Strip stray environments/floats that should not be in text
    let res = text
        .replace(/\\begin\{table\}(?:\[[^\]]*\])?/gi, '')
        .replace(/\\end\{table\}/gi, '')
        .replace(/\\begin\{figure\}(?:\[[^\]]*\])?/gi, '')
        .replace(/\\end\{figure\}/gi, '');

    // 2. Strip stray layout, sizing, and float artifact commands
    res = res
        .replace(/\\noindent\b/g, '')
        .replace(/\\centering\b/g, '')
        .replace(/\\flushleft\b/g, '')
        .replace(/\\flushright\b/g, '')
        .replace(/\\hfill\b/g, '')
        .replace(/\\vfill\b/g, '')
        .replace(/\\hrule\b/g, '')
        .replace(/\\vrule\b/g, '')
        .replace(/\\arraystretch\b/g, '')
        .replace(/\\tabcolsep\b/g, '')
        .replace(/\\setlength\s*\{[^}]*\}\s*\{[^}]*\}/g, '')
        .replace(/\\(footnotesize|small|tiny|scriptsize|normalsize|large|Large|LARGE|huge|Huge)\b/g, '')
        .replace(/\\label\{[^}]*\}/g, '')
        .replace(/\\cite\{[^}]*\}/g, '')
        .replace(/\\caption\{([^}]+)\}/g, '<b>$1</b>')
        .replace(/\\multicolumn\{\d+\}\{[^}]*\}\{([^}]*)\}/g, '$1')
        .replace(/\\multirow\{\d+\}\{[^}]*\}\{([^}]*)\}/g, '$1')
        .replace(/\\newline\b/g, '<br>')
        .replace(/\\break\b/g, '<br>');

    // 3. Replace old-style font switches: {\bf ...}, {\it ...}, etc.
    res = res.replace(/\{\\bf\s+([^}]+)\}/g, '<b>$1</b>');
    res = res.replace(/\{\\it\s+([^}]+)\}/g, '<i>$1</i>');
    res = res.replace(/\{\\tt\s+([^}]+)\}/g, '<code>$1</code>');
    res = res.replace(/\{\\sf\s+([^}]+)\}/g, '<span>$1</span>');
    res = res.replace(/\{\\rm\s+([^}]+)\}/g, '<span>$1</span>');

    // 4. Parse commands like \textbf{...}, \textit{...}, etc. with balanced braces
    // (Only convert if starting outside active $...$ math mode so we don't break valid math LaTeX)
    const targetCommands: { [cmd: string]: [string, string] } = {
        '\\textbf': ['<b>', '</b>'],
        '\\textit': ['<i>', '</i>'],
        '\\underline': ['<u>', '</u>'],
        '\\emph': ['<em>', '</em>'],
        '\\texttt': ['<code>', '</code>'],
        '\\textsf': ['<span>', '</span>'],
        '\\textrm': ['<span>', '</span>'],
        '\\text': ['<span>', '</span>'],
        '\\mathbf': ['<b>', '</b>'],
        '\\mathit': ['<i>', '</i>'],
        '\\mathrm': ['<span>', '</span>'],
    };

    let changed = true;
    let iterations = 0;
    while (changed && iterations < 8) {
        changed = false;
        iterations++;

        for (const [cmd, [openTag, closeTag]] of Object.entries(targetCommands)) {
            let searchIdx = 0;
            while (true) {
                const cmdIdx = res.indexOf(cmd, searchIdx);
                if (cmdIdx === -1) break;

                // Check if cmdIdx is inside an existing math block $...$ or $$...$$
                const textBefore = res.slice(0, cmdIdx);
                const dollarCount = (textBefore.match(/(?<!\\)\$/g) || []).length;
                const isInsideMath = dollarCount % 2 === 1;

                if (isInsideMath) {
                    // Inside math mode: let MathJax handle \textbf or \mathbf natively
                    searchIdx = cmdIdx + cmd.length;
                    continue;
                }

                // Check character immediately following command
                let braceStart = cmdIdx + cmd.length;
                while (braceStart < res.length && /\s/.test(res[braceStart])) {
                    braceStart++;
                }

                if (res[braceStart] !== '{') {
                    // Single word without braces, e.g. \textbf A
                    const singleWordMatch = res.slice(cmdIdx + cmd.length).match(/^\s+([a-zA-Z0-9]+)/);
                    if (singleWordMatch) {
                        const word = singleWordMatch[1];
                        res = res.slice(0, cmdIdx) + openTag + word + closeTag + res.slice(cmdIdx + cmd.length + singleWordMatch[0].length);
                        changed = true;
                        searchIdx = cmdIdx + openTag.length + word.length + closeTag.length;
                        continue;
                    }
                    searchIdx = cmdIdx + cmd.length;
                    continue;
                }

                // Balanced brace search
                let depth = 1;
                let i = braceStart + 1;
                while (i < res.length && depth > 0) {
                    if (res[i] === '\\' && i + 1 < res.length) {
                        i += 2;
                        continue;
                    }
                    if (res[i] === '{') depth++;
                    else if (res[i] === '}') depth--;
                    i++;
                }

                if (depth === 0) {
                    const argContent = res.slice(braceStart + 1, i - 1);
                    const replacement = `${openTag}${argContent}${closeTag}`;
                    res = res.slice(0, cmdIdx) + replacement + res.slice(i);
                    changed = true;
                    searchIdx = cmdIdx + openTag.length;
                } else {
                    // Missing closing brace: strip command and opening brace
                    res = res.slice(0, cmdIdx) + openTag + res.slice(braceStart + 1);
                    changed = true;
                    searchIdx = cmdIdx + openTag.length;
                }
            }
        }
    }

    return res;
}

export function cleanLatexCellContent(cell: string): string {
    if (!cell) return '';
    let cleaned = cleanUnescapedNewlines(cell).trim();
    // Strip multicolumn / multirow wrappers while preserving inner content
    cleaned = cleaned.replace(/\\multicolumn\{\d+\}\{[^}]*\}\{([\s\S]*?)\}/g, '$1');
    cleaned = cleaned.replace(/\\multirow\{\d+\}\{[^}]*\}\{([\s\S]*?)\}/g, '$1');
    // Convert LaTeX text commands (\textbf, \textit, etc.) to HTML
    cleaned = convertLatexCommandsToHtml(cleaned);
    // Remove stray line separators if leaked
    cleaned = cleaned.replace(/\\hline\b/g, '').replace(/\\cline\{[^}]*\}/g, '');
    return cleaned.trim();
}

export interface ParsedTableData {
    alignments: ('left' | 'center' | 'right')[];
    headers: string[];
    rows: string[][];
}

/**
 * Parses LaTeX tabular/tabular* environments into a structured representation
 * for rendering as an HTML table with full styling and MathJax support in cells.
 */
export function parseLatexTable(latex: string): ParsedTableData | null {
    if (!latex || typeof latex !== 'string') return null;

    const trimmed = latex.trim();
    let isTabularX = false;
    let match = trimmed.match(/\\begin\{tabular\*?\}\s*(\{[^}]*\})/);
    if (!match) {
        match = trimmed.match(/\\begin\{tabularx\}\s*\{[^}]*\}\s*(\{[^}]*\})/);
        if (match) isTabularX = true;
    }
    if (!match) return null;

    const colDef = match[1];

    // Extract column alignments (including X for tabularx)
    const alignments: ('left' | 'center' | 'right')[] = [];
    const cleanCols = colDef.replace(/[^lcrxX]/g, '');
    for (const c of cleanCols) {
        const lower = c.toLowerCase();
        if (lower === 'l' || lower === 'x') alignments.push('left');
        else if (lower === 'r') alignments.push('right');
        else alignments.push('center');
    }

    const startIdx = trimmed.indexOf(match[0]) + match[0].length;
    const endIdx = trimmed.lastIndexOf(isTabularX ? '\\end{tabularx}' : '\\end{tabular');
    if (endIdx === -1 || endIdx <= startIdx) return null;

    let body = trimmed.substring(startIdx, endIdx);

    // Normalize row breaks (\\ followed by optional \hline, or \ followed by newline)
    body = body.replace(/\\\\(?:\s*\\hline|\s*\\cline\{[^}]*\}|\s*\\toprule|\s*\\midrule|\s*\\bottomrule)?/g, '__ROW_SEP__');
    body = body.replace(/\\\n(?:\s*\\hline|\s*\\cline\{[^}]*\}|\s*\\toprule|\s*\\midrule|\s*\\bottomrule)?/g, '__ROW_SEP__');
    body = body.replace(/\\hline/g, '');
    body = body.replace(/\\cline\{[^}]*\}/g, '');
    body = body.replace(/\\toprule|\\midrule|\\bottomrule/g, '');

    const rawRows = body
        .split('__ROW_SEP__')
        .map(r => r.trim())
        .filter(r => r.length > 0);

    if (rawRows.length === 0) return null;

    const parsedRows = rawRows.map(rowStr => {
        return rowStr
            .split(/(?<!\\)&/)
            .map(cell => cleanLatexCellContent(cell));
    });

    const headers = parsedRows[0] || [];

    return {
        alignments,
        headers,
        rows: parsedRows,
    };
}
