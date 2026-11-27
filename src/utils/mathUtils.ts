/**
 * Comprehensive Math & LaTeX utilities for cleaning text, formatting math formulas,
 * normalizing escaped newlines, parsing ALL LaTeX environments (lists, tables, boxes,
 * theorems, code, alignment, math, and custom environments), and rendering clean HTML.
 */

// Regex for known LaTeX & TikZ commands that legitimately begin with lowercase \n
const KNOWN_LATEX_N_COMMANDS = /\\(nabla|natural|nearrow|neg|neq|ne|newline|newpage|ni|nocite|node|nodes|noindent|normalsize|north|not|notin|nu|null|number|numbers|nwarrow|nexists|ngeq|nleq|ngtr|nless|nmid|nparallel|nsubset|nsupset|nsubseteq|nsupseteq|nleftarrow|nrightarrow|nLeftarrow|nRightarrow|nleftrightarrow|nLeftrightarrow|nvdash|nvDash|nVdash|nVDash|newtheorem|newcommand|newenvironment|nolimits|nonumber|nobreak|nobreakspace|nopagebreak|normalfont|norm|num|notag|ncong|nsim|nshortmid|nshortparallel|ntriangleleft|ntriangleright|ntrianglelefteq|ntrianglerighteq|nwsearrow|name)\b/g;

/**
 * Top-level display/inline math environments supported natively by MathJax & LaTeX
 * WITHOUT wrapping in $$...$$ (wrapping these in $$ causes nesting errors).
 */
export const TOP_LEVEL_MATH_ENVIRONMENTS = new Set<string>([
    'equation', 'equation*',
    'align', 'align*',
    'alignat', 'alignat*',
    'flalign', 'flalign*',
    'xalignat', 'xalignat*',
    'xxalignat',
    'gather', 'gather*',
    'multline', 'multline*',
    'eqnarray', 'eqnarray*',
    'subequations',
    'empheq',
    'numcases', 'subnumcases',
    'displaymath', 'math',
    'prooftree',
]);

/**
 * Inner math environments supported by MathJax & LaTeX that MUST be inside math mode
 * ($...$, $$...$$, \(...\), or \[...\]).
 */
export const INNER_MATH_ENVIRONMENTS = new Set<string>([
    'array', 'darray', 'subarray', 'crampedsubarray',
    'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'smallmatrix',
    'matrix*', 'pmatrix*', 'bmatrix*', 'Bmatrix*', 'vmatrix*', 'Vmatrix*',
    'psmallmatrix', 'bsmallmatrix', 'Bsmallmatrix', 'vsmallmatrix', 'Vsmallmatrix',
    'psmallmatrix*', 'bsmallmatrix*', 'Bsmallmatrix*', 'vsmallmatrix*', 'Vsmallmatrix*',
    'cases', 'dcases', 'rcases', 'drcases',
    'cases*', 'dcases*', 'rcases*', 'drcases*',
    'aligned', 'alignedat', 'gathered', 'lgathered', 'rgathered',
    'multlined', 'split', 'spreadlines',
    'CD',
]);

export const ALL_MATH_ENVIRONMENTS = new Set<string>([
    ...TOP_LEVEL_MATH_ENVIRONMENTS,
    ...INNER_MATH_ENVIRONMENTS,
]);

export const TABLE_ENVIRONMENTS = new Set<string>([
    'tabular', 'tabular*', 'tabularx', 'tabulary',
    'longtable', 'supertabular', 'xtabular',
    'NiceTabular', 'tblr', 'longtblr', 'mpxtabular',
]);

export const LIST_ENVIRONMENTS = new Set<string>([
    'enumerate', 'enumerate*', 'compactenum', 'inparaenum', 'asparaenum',
    'itemize', 'itemize*', 'compactitem', 'inparaitem', 'asparaitem',
    'description', 'description*', 'compactdesc',
    'list', 'trivlist', 'tasks',
]);

export const VERBATIM_ENVIRONMENTS = new Set<string>([
    'verbatim', 'verbatim*', 'Verbatim', 'BVerbatim', 'LVerbatim',
    'lstlisting', 'minted', 'alltt', 'code', 'program', 'pseudocode',
]);

export const THEOREM_LABELS: Record<string, string> = {
    theorem: 'Teorema',
    teorema: 'Teorema',
    lemma: 'Lema',
    proposition: 'Proposisi',
    corollary: 'Akibat',
    definition: 'Definisi',
    definisi: 'Definisi',
    example: 'Contoh',
    contoh: 'Contoh',
    remark: 'Catatan',
    catatan: 'Catatan',
    note: 'Catatan',
    proof: 'Bukti',
    bukti: 'Bukti',
    solution: 'Penyelesaian',
    pembahasan: 'Pembahasan',
    exercise: 'Latihan',
    problem: 'Masalah',
    claim: 'Klaim',
    conjecture: 'Konjektur',
    axiom: 'Aksioma',
    assumption: 'Asumsi',
    fact: 'Fakta',
    observation: 'Pengamatan',
    property: 'Sifat',
    law: 'Hukum',
    principle: 'Prinsip',
};

const SIZE_FONT_ENV_CLASSES: Record<string, string> = {
    tiny: 'text-[10px]',
    scriptsize: 'text-xs',
    footnotesize: 'text-xs',
    small: 'text-sm',
    normalsize: 'text-base',
    large: 'text-lg',
    Large: 'text-xl',
    LARGE: 'text-2xl',
    huge: 'text-3xl',
    Huge: 'text-4xl',
    bfseries: 'font-bold',
    itshape: 'italic',
    slshape: 'italic',
    ttfamily: 'font-mono',
    sffamily: 'font-sans',
    rmfamily: 'font-serif',
    scshape: 'uppercase tracking-wide text-[0.9em]',
    upshape: 'not-italic',
    mdseries: 'font-normal',
};

/**
 * Normalizes literal backslash-n sequences ("\n" or "\\n" as characters) into
 * real newline characters (\n), while strictly protecting valid LaTeX commands
 * starting with \r (\rightarrow, \rightleftharpoons, \right, \rho, \mathrm, etc.)
 * and \n (\nabla, \neq, \nu, \num, \N, \\Na, etc.), and recovering control chars
 * (\r, \t, \f, \b) if single-escaped LaTeX was parsed by JSON.parse.
 */
export function cleanUnescapedNewlines(text: string): string {
    if (!text || typeof text !== 'string') return '';

    // 0. Recover ASCII control characters produced when single-escaped LaTeX commands were parsed by JSON.parse
    let cleaned = text
        .replace(/\r(?=(?:ight|ho\b|angle\b|ceil\b|floor\b|agged|enew|aisebox\b|ule\b|ef\b|eset))/g, '\\r')
        .replace(/\t(?=(?:ext\s*\{|ext(?:bf|it|rm|sf|tt|sc|sl|up|md|normal|superscript|subscript|degree|celsius|ohm|mu|color|bullet|endash|emdash)\b|imes\b|heta\b|au\b|riangle|ilde\b|frac\b|oprule\b|abular|ikz|colorbox\b|an\b|anh\b|o\b(?=\s*[\\a-zA-Z0-9\{\(])))/g, '\\t')
        .replace(/\f(?=(?:rac\b|orall\b|lat\b|lush|ootnote\b|box\b|ramed\b|ootnotesize\b))/g, '\\f')
        .replace(/[\b](?=(?:egin\b|eta\b|ar\b|inom\b|ig|matrix\b|oxed\b|ullet\b|ot\b|ackslash\b|oldsymbol\b|f\b|fseries\b|ottomrule\b|igskip\b|reak\b|raket\b))/g, '\\b');

    // 1. Standardize real CR/LF and literal \r\n or standalone \r (NEVER touch LaTeX commands like \rightarrow, \right, \rho)
    cleaned = cleaned
        .replace(/(?<!\\)\\r\\n/g, '\n')
        .replace(/(?<!\\)\\r(?![a-zA-Z])/g, '\n')
        .replace(/\r\n|\r/g, '\n');

    // 2. Protect legitimate LaTeX commands starting with lowercase \n
    const preservedCmds: string[] = [];
    cleaned = cleaned.replace(KNOWN_LATEX_N_COMMANDS, (match) => {
        preservedCmds.push(match);
        return `__PRESERVED_LATEX_N_${preservedCmds.length - 1}__`;
    });

    // 3. Replace literal "\\n" and "\n" (case-sensitive so \N and \\Na are never corrupted)
    cleaned = cleaned.replace(/\\\\n(?![a-zA-Z])/g, '\n');
    cleaned = cleaned.replace(/(?<!\\)\\n/g, '\n');

    // 4. Restore preserved LaTeX commands
    cleaned = cleaned.replace(/__PRESERVED_LATEX_N_(\d+)__/g, (_, idx) => preservedCmds[Number(idx)] || '');

    return cleaned;
}

/**
 * Consumes a balanced bracketed argument starting at `pos` (ignoring leading whitespace).
 * E.g. open='[', close=']' or open='{', close='}' or open='(', close=')'.
 */
export function consumeBalancedGroup(
    text: string,
    pos: number,
    open: string,
    close: string
): { content: string; nextPos: number } | null {
    let i = pos;
    while (i < text.length && /\s/.test(text[i])) i++;
    if (i >= text.length || text[i] !== open) return null;

    let depth = 1;
    let j = i + 1;
    while (j < text.length && depth > 0) {
        if (text[j] === '\\' && j + 1 < text.length) {
            j += 2;
            continue;
        }
        if (text[j] === open) depth++;
        else if (text[j] === close) depth--;
        j++;
    }
    if (depth !== 0) return null;
    return {
        content: text.slice(i + 1, j - 1),
        nextPos: j,
    };
}

/**
 * Finds the matching `\end{envName}` for a `\begin{envName}` whose opening tag ends at `searchStart`,
 * properly tracking nested `\begin{envName}` ... `\end{envName}` pairs.
 */
export function findMatchingEnvEnd(
    text: string,
    envName: string,
    searchStart: number
): { endStart: number; endFinish: number } | null {
    const escaped = envName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tokenRegex = new RegExp(`\\\\(begin|end)\\s*\\{\\s*${escaped}\\s*\\}`, 'g');
    tokenRegex.lastIndex = searchStart;

    let depth = 1;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(text)) !== null) {
        if (m[1] === 'begin') {
            depth++;
        } else {
            depth--;
            if (depth === 0) {
                return {
                    endStart: m.index,
                    endFinish: m.index + m[0].length,
                };
            }
        }
    }
    return null;
}

/**
 * Checks whether index `pos` in `text` is inside an active math delimiter (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`).
 */
function isPositionInsideMath(text: string, pos: number): boolean {
    let inSingleDollar = false;
    let inDoubleDollar = false;
    let inParenMath = false;
    let inBracketMath = false;

    for (let i = 0; i < pos; i++) {
        if (text[i] === '\\' && i + 1 < text.length) {
            const next = text[i + 1];
            if (!inSingleDollar && !inDoubleDollar) {
                if (next === '(' && !inBracketMath) inParenMath = true;
                else if (next === ')' && inParenMath) inParenMath = false;
                else if (next === '[' && !inParenMath) inBracketMath = true;
                else if (next === ']' && inBracketMath) inBracketMath = false;
            }
            i++; // Skip escaped char
            continue;
        }
        if (text[i] === '$' && !inParenMath && !inBracketMath) {
            if (text[i + 1] === '$' && !inSingleDollar) {
                inDoubleDollar = !inDoubleDollar;
                i++;
            } else if (!inDoubleDollar) {
                inSingleDollar = !inSingleDollar;
            }
        }
    }
    return inSingleDollar || inDoubleDollar || inParenMath || inBracketMath;
}

function toRoman(num: number): string {
    if (num <= 0) return String(num);
    const pairs: [number, string][] = [
        [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
        [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
        [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
    ];
    let n = num;
    let out = '';
    for (const [val, sym] of pairs) {
        while (n >= val) {
            out += sym;
            n -= val;
        }
    }
    return out;
}

function toAlpha(num: number): string {
    if (num <= 0) return String(num);
    let n = num;
    let out = '';
    while (n > 0) {
        n--;
        out = String.fromCharCode(97 + (n % 26)) + out;
        n = Math.floor(n / 26);
    }
    return out;
}

function formatEnumLabel(optionStr: string, index: number): string {
    const cleanOpt = (optionStr || '').trim();
    if (!cleanOpt) return `${index}.`;

    // Extract explicit `label=...` option if present (respecting braces)
    let labelTemplate = '';
    const labelKeyMatch = cleanOpt.match(/(?:^|,)\s*label\s*=\s*/);
    if (labelKeyMatch && labelKeyMatch.index !== undefined) {
        let start = labelKeyMatch.index + labelKeyMatch[0].length;
        let depth = 0;
        let end = start;
        while (end < cleanOpt.length) {
            const ch = cleanOpt[end];
            if (ch === '\\' && end + 1 < cleanOpt.length) {
                end += 2;
                continue;
            }
            if (ch === '{') depth++;
            else if (ch === '}') depth = Math.max(0, depth - 1);
            else if (ch === ',' && depth === 0) break;
            end++;
        }
        labelTemplate = cleanOpt.slice(start, end).trim();
        if (labelTemplate.startsWith('{') && labelTemplate.endsWith('}')) {
            labelTemplate = labelTemplate.slice(1, -1);
        }
    } else if (!cleanOpt.includes('=')) {
        // Shortlabels syntax: [(1)], [1.], [1)], [(a)], [a)], [a.], [(A)], [(i)], [(I)]
        labelTemplate = cleanOpt;
    }

    if (!labelTemplate) return `${index}.`;

    // Replace enumitem tokens \arabic*, \alph*, \Alph*, \roman*, \Roman*
    if (/\\(arabic|alph|Alph|roman|Roman)\*?/.test(labelTemplate)) {
        let rendered = labelTemplate
            .replace(/\\arabic\*?/g, String(index))
            .replace(/\\alph\*?/g, toAlpha(index))
            .replace(/\\Alph\*?/g, toAlpha(index).toUpperCase())
            .replace(/\\roman\*?/g, toRoman(index))
            .replace(/\\Roman\*?/g, toRoman(index).toUpperCase());
        rendered = convertLatexCommandsToHtml(rendered);
        return rendered;
    }

    // Handle shortlabel characters: 1, a, A, i, I
    if (/(^|[^a-zA-Z0-9\\])1([^a-zA-Z0-9]|$)/.test(labelTemplate)) {
        return labelTemplate.replace(/1/, String(index));
    }
    if (/(^|[^a-zA-Z\\])a([^a-zA-Z]|$)/.test(labelTemplate)) {
        return labelTemplate.replace(/a/, toAlpha(index));
    }
    if (/(^|[^a-zA-Z\\])A([^a-zA-Z]|$)/.test(labelTemplate)) {
        return labelTemplate.replace(/A/, toAlpha(index).toUpperCase());
    }
    if (/(^|[^a-zA-Z\\])i([^a-zA-Z]|$)/.test(labelTemplate)) {
        return labelTemplate.replace(/i/, toRoman(index));
    }
    if (/(^|[^a-zA-Z\\])I([^a-zA-Z]|$)/.test(labelTemplate)) {
        return labelTemplate.replace(/I/, toRoman(index).toUpperCase());
    }

    return `${index}.`;
}

/**
 * Splits a LaTeX list body by top-level `\item` (or `\task`), ignoring `\item` inside nested environments.
 */
function splitListItems(
    body: string,
    itemCommand: 'item' | 'task' = 'item'
): { preamble: string; items: { customLabel: string | null; content: string }[] } {
    const tokenRegex = new RegExp(`\\\\(begin|end)\\s*\\{([^}]+)\\}|\\\\${itemCommand}\\b`, 'g');
    let depth = 0;
    const itemStarts: { start: number; afterCmd: number }[] = [];

    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(body)) !== null) {
        if (m[1] === 'begin') {
            depth++;
        } else if (m[1] === 'end') {
            depth = Math.max(0, depth - 1);
        } else if (depth === 0) {
            itemStarts.push({ start: m.index, afterCmd: m.index + m[0].length });
        }
    }

    if (itemStarts.length === 0) {
        return { preamble: body.trim(), items: [] };
    }

    const preamble = body.slice(0, itemStarts[0].start).trim();
    const items: { customLabel: string | null; content: string }[] = [];

    for (let i = 0; i < itemStarts.length; i++) {
        const cur = itemStarts[i];
        const nextStart = i + 1 < itemStarts.length ? itemStarts[i + 1].start : body.length;
        const opt = consumeBalancedGroup(body, cur.afterCmd, '[', ']');
        let customLabel: string | null = null;
        let contentStart = cur.afterCmd;
        if (opt && opt.nextPos <= nextStart) {
            customLabel = opt.content.trim();
            contentStart = opt.nextPos;
        }
        const content = body.slice(contentStart, nextStart).trim();
        items.push({ customLabel, content });
    }

    return { preamble, items };
}

function escapeHtmlBasic(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Renders a ParsedTableData object into a clean, responsive Tailwind HTML table
 * supporting both light and dark modes.
 */
export function renderParsedTableToHtml(parsed: ParsedTableData): string {
    const { alignments, rows } = parsed;
    const header = rows[0] || [];
    const body = rows.slice(1);

    const getAlignClass = (idx: number) => {
        const a = alignments[idx] || 'center';
        if (a === 'left') return 'text-left';
        if (a === 'right') return 'text-right';
        return 'text-center';
    };

    let html = '<div class="w-full overflow-x-auto my-3 flex justify-center"><table class="min-w-[260px] max-w-full border-collapse border border-slate-300 dark:border-slate-600 mx-auto text-xs sm:text-sm rounded-lg overflow-hidden shadow-sm bg-white dark:bg-slate-800">';
    if (header.length > 0) {
        html += '<thead class="bg-slate-100 dark:bg-slate-700/80 border-b-2 border-slate-300 dark:border-slate-600"><tr>';
        header.forEach((c, idx) => {
            html += `<th class="border border-slate-300 dark:border-slate-600 px-3 py-2 font-bold text-slate-800 dark:text-slate-100 ${getAlignClass(idx)}">${c}</th>`;
        });
        html += '</tr></thead>';
    }
    if (body.length > 0) {
        html += '<tbody class="divide-y divide-slate-200 dark:divide-slate-700">';
        body.forEach((r, rIdx) => {
            const bgClass = rIdx % 2 === 1
                ? 'bg-slate-50/70 dark:bg-slate-900/40'
                : 'bg-white dark:bg-slate-800';
            html += `<tr class="${bgClass}">`;
            r.forEach((c, idx) => {
                html += `<td class="border border-slate-200 dark:border-slate-700 px-3 py-2 text-slate-700 dark:text-slate-200 ${getAlignClass(idx)}">${c}</td>`;
            });
            html += '</tr>';
        });
        html += '</tbody>';
    }
    html += '</table></div>';
    return html;
}

/**
 * Recursively converts ALL non-math LaTeX environments (`\begin{...}...\end{...}`) into clean HTML,
 * while preserving ALL valid MathJax math environments (`align`, `equation`, `cases`, `matrix`, etc.).
 * Guarantees that MathJax will NEVER encounter an unknown non-math environment.
 */
export function convertLatexEnvironmentsToHtml(input: string, depth: number = 0): string {
    if (!input || typeof input !== 'string' || depth > 12) return input || '';

    let text = input;

    // Step 0: If a non-math environment was accidentally wrapped in $$...$$ or \[...\], unwrap the outer math delimiters
    text = text.replace(/(\$\$|\\\[)\s*(\\begin\{([a-zA-Z0-9_*-]+)\}[\s\S]*?\\end\{\3\})\s*(\$\$|\\\])/g, (full, _o, inner, envName) => {
        if (!ALL_MATH_ENVIRONMENTS.has(envName)) {
            return inner;
        }
        return full;
    });

    let out = '';
    let cursor = 0;
    const beginRegex = /\\begin\s*\{([a-zA-Z0-9_*-]+)\}/g;

    while (cursor < text.length) {
        beginRegex.lastIndex = cursor;
        const m = beginRegex.exec(text);
        if (!m) {
            out += text.slice(cursor);
            break;
        }

        const envStart = m.index;
        const envName = m[1].trim();
        const afterBegin = envStart + m[0].length;
        const insideMath = isPositionInsideMath(text, envStart);

        // Append text before this \begin{...}
        out += text.slice(cursor, envStart);

        const matchEnd = findMatchingEnvEnd(text, envName, afterBegin);
        if (!matchEnd) {
            // Unclosed/orphan \begin{...}: if non-math, strip the tag safely so MathJax never crashes
            if (ALL_MATH_ENVIRONMENTS.has(envName)) {
                out += m[0];
            }
            cursor = afterBegin;
            continue;
        }

        const fullEnvBlock = text.slice(envStart, matchEnd.endFinish);
        const rawInner = text.slice(afterBegin, matchEnd.endStart);
        cursor = matchEnd.endFinish;

        // 1. Native MathJax Math Environments -> preserve intact!
        if (ALL_MATH_ENVIRONMENTS.has(envName)) {
            if (INNER_MATH_ENVIRONMENTS.has(envName) && !insideMath) {
                // Math-only environment outside math delimiters -> wrap in $$...$$ so MathJax renders it properly
                out += `$$ ${fullEnvBlock} $$`;
            } else {
                out += fullEnvBlock;
            }
            continue;
        }

        // 2. Table environments -> parseLatexTable -> HTML table
        if (TABLE_ENVIRONMENTS.has(envName)) {
            const parsed = parseLatexTable(fullEnvBlock);
            if (parsed && parsed.rows.length > 0) {
                out += renderParsedTableToHtml(parsed);
            } else {
                // Graceful fallback if malformed table
                out += `<div class="my-2">${convertLatexEnvironmentsToHtml(rawInner, depth + 1)}</div>`;
            }
            continue;
        }

        // 3. Verbatim / Code environments -> <pre><code>
        if (VERBATIM_ENVIRONMENTS.has(envName)) {
            let bodyStart = 0;
            // Consume optional [options] and optional {lang} (for minted)
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) bodyStart = opt.nextPos;
            if (envName === 'minted') {
                const langArg = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                if (langArg) bodyStart = langArg.nextPos;
            }
            const codeBody = rawInner.slice(bodyStart).replace(/^\n/, '').replace(/\n$/, '');
            out += `<pre class="bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-3 rounded-lg overflow-x-auto text-xs sm:text-sm font-mono my-2 whitespace-pre text-left"><code>${escapeHtmlBasic(codeBody)}</code></pre>`;
            continue;
        }

        // 4. Algorithm / Algorithmic environments
        if (envName === 'algorithm' || envName === 'algorithm*' || envName === 'algorithmic' || envName === 'algorithmicx') {
            let bodyStart = 0;
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) bodyStart = opt.nextPos;
            let algoBody = rawInner.slice(bodyStart);
            algoBody = convertLatexEnvironmentsToHtml(algoBody, depth + 1);
            algoBody = algoBody
                .replace(/\\caption\{([^}]+)\}/g, '<div class="font-bold border-b border-slate-300 dark:border-slate-600 pb-1 mb-2">$1</div>')
                .replace(/\\State\b/g, '<br>')
                .replace(/\\Require\b/g, '<b>Require:</b> ')
                .replace(/\\Ensure\b/g, '<br><b>Ensure:</b> ')
                .replace(/\\If\{([^}]+)\}/g, '<br><b>if</b> $1 <b>then</b>')
                .replace(/\\ElsIf\{([^}]+)\}/g, '<br><b>else if</b> $1 <b>then</b>')
                .replace(/\\Else\b/g, '<br><b>else</b>')
                .replace(/\\EndIf\b/g, '<br><b>end if</b>')
                .replace(/\\For\{([^}]+)\}/g, '<br><b>for</b> $1 <b>do</b>')
                .replace(/\\EndFor\b/g, '<br><b>end for</b>')
                .replace(/\\While\{([^}]+)\}/g, '<br><b>while</b> $1 <b>do</b>')
                .replace(/\\EndWhile\b/g, '<br><b>end while</b>')
                .replace(/\\Return\b/g, '<br><b>return</b> ')
                .replace(/\\Procedure\{([^}]+)\}\{([^}]*)\}/g, '<br><b>procedure</b> $1($2)')
                .replace(/\\EndProcedure\b/g, '<br><b>end procedure</b>')
                .replace(/\\Function\{([^}]+)\}\{([^}]*)\}/g, '<br><b>function</b> $1($2)')
                .replace(/\\EndFunction\b/g, '<br><b>end function</b>');
            out += `<div class="border border-slate-300 dark:border-slate-600 rounded-lg p-3 my-2 bg-slate-50/70 dark:bg-slate-800/50 text-sm font-mono">${algoBody}</div>`;
            continue;
        }

        // 5. List environments (enumerate, itemize, description, tasks, list, etc.)
        if (LIST_ENVIRONMENTS.has(envName)) {
            let bodyStart = 0;
            let optStr = '';
            let taskCols = 1;

            if (envName === 'tasks') {
                const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
                if (opt) { optStr = opt.content; bodyStart = opt.nextPos; }
                const colsArg = consumeBalancedGroup(rawInner, bodyStart, '(', ')');
                if (colsArg) {
                    const parsedCols = parseInt(colsArg.content.trim(), 10);
                    if (!isNaN(parsedCols) && parsedCols > 0 && parsedCols <= 6) taskCols = parsedCols;
                    bodyStart = colsArg.nextPos;
                }
            } else if (envName === 'list') {
                const arg1 = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                if (arg1) { optStr = arg1.content; bodyStart = arg1.nextPos; }
                const arg2 = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                if (arg2) bodyStart = arg2.nextPos;
            } else {
                const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
                if (opt) { optStr = opt.content; bodyStart = opt.nextPos; }
            }

            const listBody = rawInner.slice(bodyStart);
            const itemCmd = envName === 'tasks' ? 'task' : 'item';
            const { preamble, items } = splitListItems(listBody, itemCmd);

            if (items.length === 0) {
                out += `<div class="my-2">${convertLatexEnvironmentsToHtml(listBody, depth + 1)}</div>`;
                continue;
            }

            const isOrdered = envName.startsWith('enumerate') || envName === 'compactenum' || envName === 'inparaenum' || envName === 'asparaenum' || envName === 'tasks';
            const isDescription = envName.startsWith('description') || envName === 'compactdesc';
            const isInlineList = envName.endsWith('*') || envName.startsWith('inpara');

            // Detect start=N option
            let startNum = 1;
            const startMatch = optStr.match(/start\s*=\s*(\d+)/);
            if (startMatch) {
                startNum = parseInt(startMatch[1], 10) || 1;
            }

            // Detect custom itemize label if specified
            let bulletSymbol = '&bull;';
            if (!isOrdered && !isDescription && optStr) {
                const labelM = optStr.match(/label\s*=\s*([^,\]]+)/);
                if (labelM) {
                    bulletSymbol = convertLatexCommandsToHtml(labelM[1].trim().replace(/^\{|\}$/g, ''));
                } else if (!optStr.includes('=')) {
                    bulletSymbol = convertLatexCommandsToHtml(optStr.trim());
                }
            }

            let html = '';
            if (preamble) {
                html += `<div class="mb-1">${convertLatexEnvironmentsToHtml(preamble, depth + 1)}</div>`;
            }

            if (isDescription) {
                html += '<dl class="my-2 space-y-1.5 pl-1">';
                items.forEach((it) => {
                    const term = it.customLabel ? convertLatexEnvironmentsToHtml(it.customLabel, depth + 1) : '';
                    const desc = convertLatexEnvironmentsToHtml(it.content, depth + 1);
                    html += `<div class="flex flex-wrap items-baseline gap-1.5">${term ? `<dt class="font-bold shrink-0">${term}</dt>` : ''}<dd class="flex-1 min-w-0">${desc}</dd></div>`;
                });
                html += '</dl>';
            } else if (isInlineList) {
                html += '<span class="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1">';
                items.forEach((it, idx) => {
                    const label = it.customLabel !== null
                        ? convertLatexCommandsToHtml(it.customLabel)
                        : (isOrdered ? formatEnumLabel(optStr, startNum + idx) : bulletSymbol);
                    const contentHtml = convertLatexEnvironmentsToHtml(it.content, depth + 1);
                    html += `<span><span class="mr-1">${label}</span>${contentHtml}</span>`;
                });
                html += '</span>';
            } else if (envName === 'tasks' && taskCols > 1) {
                html += `<div class="grid gap-2 my-2" style="grid-template-columns: repeat(${taskCols}, minmax(0, 1fr));">`;
                items.forEach((it, idx) => {
                    const label = it.customLabel !== null
                        ? convertLatexCommandsToHtml(it.customLabel)
                        : formatEnumLabel(optStr || 'a)', startNum + idx);
                    const contentHtml = convertLatexEnvironmentsToHtml(it.content, depth + 1);
                    html += `<div class="flex items-start gap-2"><span class="shrink-0">${label}</span><div class="flex-1 min-w-0">${contentHtml}</div></div>`;
                });
                html += '</div>';
            } else {
                html += '<div class="my-2 space-y-1.5 pl-1">';
                items.forEach((it, idx) => {
                    const label = it.customLabel !== null
                        ? convertLatexCommandsToHtml(it.customLabel)
                        : (isOrdered ? formatEnumLabel(optStr, startNum + idx) : bulletSymbol);
                    const contentHtml = convertLatexEnvironmentsToHtml(it.content, depth + 1);
                    html += `<div class="flex items-start gap-2"><span class="shrink-0 select-none">${label}</span><div class="flex-1 min-w-0">${contentHtml}</div></div>`;
                });
                html += '</div>';
            }

            out += html;
            continue;
        }

        // 6. Alignment environments
        if (envName === 'center') {
            out += `<div class="text-center my-2">${convertLatexEnvironmentsToHtml(rawInner, depth + 1)}</div>`;
            continue;
        }
        if (envName === 'flushleft' || envName === 'raggedright') {
            out += `<div class="text-left my-2">${convertLatexEnvironmentsToHtml(rawInner, depth + 1)}</div>`;
            continue;
        }
        if (envName === 'flushright' || envName === 'raggedleft') {
            out += `<div class="text-right my-2">${convertLatexEnvironmentsToHtml(rawInner, depth + 1)}</div>`;
            continue;
        }

        // 7. Quotation & Verse environments
        if (envName === 'quote' || envName === 'quotation' || envName === 'epigraph') {
            out += `<blockquote class="border-l-4 border-slate-300 dark:border-slate-600 pl-4 my-2.5 italic text-slate-700 dark:text-slate-300">${convertLatexEnvironmentsToHtml(rawInner, depth + 1)}</blockquote>`;
            continue;
        }
        if (envName === 'verse') {
            const verseBody = convertLatexEnvironmentsToHtml(rawInner, depth + 1).replace(/\\\\/g, '<br>');
            out += `<blockquote class="pl-6 my-2.5 italic whitespace-pre-line text-slate-700 dark:text-slate-300">${verseBody}</blockquote>`;
            continue;
        }

        // 8. Box / Callout / Frame / Beamer block environments
        if (
            envName === 'tcolorbox' || envName === 'mdframed' || envName === 'framed' ||
            envName === 'shaded' || envName === 'boxed' || envName === 'callout' ||
            envName === 'block' || envName === 'alertblock' || envName === 'exampleblock'
        ) {
            let bodyStart = 0;
            let boxTitle = '';
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) {
                bodyStart = opt.nextPos;
                const titleM = opt.content.match(/title\s*=\s*(?:\{([^}]*)\}|([^,\]]+))/);
                if (titleM) boxTitle = (titleM[1] || titleM[2] || '').trim();
            }
            if (envName === 'block' || envName === 'alertblock' || envName === 'exampleblock') {
                const titleArg = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                if (titleArg) {
                    boxTitle = titleArg.content.trim();
                    bodyStart = titleArg.nextPos;
                }
            }
            const innerHtml = convertLatexEnvironmentsToHtml(rawInner.slice(bodyStart).trim(), depth + 1);
            out += `<div class="border border-slate-300 dark:border-slate-600 rounded-lg p-3 my-2.5 bg-slate-50/70 dark:bg-slate-800/40">${boxTitle ? `<div class="font-bold mb-1.5 text-slate-800 dark:text-slate-100">${convertLatexCommandsToHtml(boxTitle)}</div>` : ''}${innerHtml}</div>`;
            continue;
        }

        // 9. Academic Theorem / Proof / Definition / Example environments
        const envLower = envName.replace(/\*$/, '').toLowerCase();
        if (THEOREM_LABELS[envLower]) {
            let bodyStart = 0;
            let subtitle = '';
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) {
                subtitle = opt.content.trim();
                bodyStart = opt.nextPos;
            }
            const label = THEOREM_LABELS[envLower];
            const isProof = envLower === 'proof' || envLower === 'bukti';
            const innerHtml = convertLatexEnvironmentsToHtml(rawInner.slice(bodyStart).trim(), depth + 1);
            const heading = subtitle ? `${label} (${convertLatexCommandsToHtml(subtitle)}).` : `${label}.`;
            out += `<div class="my-2.5 pl-3 border-l-2 border-blue-400/70 dark:border-blue-500/60"><span class="${isProof ? 'italic' : 'font-bold'} mr-1.5">${heading}</span>${innerHtml}${isProof ? ' <span class="float-right font-serif">&#8718;</span>' : ''}</div>`;
            continue;
        }

        // 10. Float, Layout, Container environments (table, figure, minipage, multicols, document, etc.)
        if (
            envName === 'table' || envName === 'table*' || envName === 'wraptable' ||
            envName === 'sidewaystable' || envName === 'threeparttable' || envName === 'subtable' ||
            envName === 'figure' || envName === 'figure*' || envName === 'wrapfigure' ||
            envName === 'subfigure' || envName === 'sidewaysfigure' ||
            envName === 'minipage' || envName === 'multicols' || envName === 'multicols*' ||
            envName === 'adjustbox' || envName === 'landscape' || envName === 'samepage' ||
            envName === 'sloppypar' || envName === 'spacing' || envName === 'singlespace' ||
            envName === 'onehalfspace' || envName === 'doublespace' ||
            envName === 'document' || envName === 'abstract' || envName === 'titlepage' ||
            envName === 'letter' || envName === 'frame' || envName === 'columns' || envName === 'column'
        ) {
            let bodyStart = 0;
            // Consume leading optional [...] and mandatory {...} layout arguments
            for (let k = 0; k < 3; k++) {
                const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
                if (opt) { bodyStart = opt.nextPos; continue; }
                if (
                    envName === 'minipage' || envName === 'multicols' || envName === 'multicols*' ||
                    envName === 'wrapfigure' || envName === 'wraptable' || envName === 'subfigure' ||
                    envName === 'subtable' || envName === 'adjustbox' || envName === 'spacing' || envName === 'column'
                ) {
                    const brace = consumeBalancedGroup(rawInner, bodyStart, '{', '}');
                    if (brace) { bodyStart = brace.nextPos; continue; }
                }
                break;
            }
            const innerHtml = convertLatexEnvironmentsToHtml(rawInner.slice(bodyStart).trim(), depth + 1);
            if (envName === 'abstract') {
                out += `<div class="my-3 px-4 py-2 text-sm"><div class="font-bold text-center mb-1">Abstrak</div>${innerHtml}</div>`;
            } else {
                out += `<div class="my-2">${innerHtml}</div>`;
            }
            continue;
        }

        // 11. Tabbing environment
        if (envName === 'tabbing') {
            const cleanedTab = rawInner
                .replace(/\\=/g, '&emsp;')
                .replace(/\\>/g, '&emsp;')
                .replace(/\\</g, '')
                .replace(/\\kill/g, '')
                .replace(/\\\\/g, '<br>');
            out += `<div class="my-2 font-mono text-sm">${convertLatexEnvironmentsToHtml(cleanedTab, depth + 1)}</div>`;
            continue;
        }

        // 12. Size & Font environments (small, footnotesize, large, bfseries, etc.)
        if (SIZE_FONT_ENV_CLASSES[envName]) {
            const cls = SIZE_FONT_ENV_CLASSES[envName];
            out += `<div class="${cls} my-1">${convertLatexEnvironmentsToHtml(rawInner.trim(), depth + 1)}</div>`;
            continue;
        }

        // 13. Graphics environments (tikzpicture, pgfpicture, circuitikz, picture, pspicture)
        if (
            envName === 'tikzpicture' || envName === 'pgfpicture' ||
            envName === 'circuitikz' || envName === 'picture' || envName === 'pspicture'
        ) {
            // Never let MathJax see \begin{tikzpicture} and show a red Unknown environment error
            out += '';
            continue;
        }

        // 14. UNIVERSAL CATCH-ALL FALLBACK for ANY other custom/unknown non-math LaTeX environment
        // Ensures MathJax NEVER receives an unknown \begin{...}...\end{...}
        {
            let bodyStart = 0;
            const opt = consumeBalancedGroup(rawInner, bodyStart, '[', ']');
            if (opt) bodyStart = opt.nextPos;
            const fallbackBody = rawInner.slice(bodyStart).trim();

            if (/\\item\b/.test(fallbackBody)) {
                const { preamble, items } = splitListItems(fallbackBody, 'item');
                let html = preamble ? `<div class="mb-1">${convertLatexEnvironmentsToHtml(preamble, depth + 1)}</div>` : '';
                html += '<div class="my-2 space-y-1.5 pl-1">';
                items.forEach((it, idx) => {
                    const label = it.customLabel !== null ? convertLatexCommandsToHtml(it.customLabel) : `${idx + 1}.`;
                    html += `<div class="flex items-start gap-2"><span class="shrink-0">${label}</span><div class="flex-1 min-w-0">${convertLatexEnvironmentsToHtml(it.content, depth + 1)}</div></div>`;
                });
                html += '</div>';
                out += html;
            } else {
                out += `<div class="my-2">${convertLatexEnvironmentsToHtml(fallbackBody, depth + 1)}</div>`;
            }
        }
    }

    // Final safety cleanup: strip any stray orphan \end{nonMathEnv} or \begin{nonMathEnv} that lacked a partner
    out = out.replace(/\\(begin|end)\s*\{([a-zA-Z0-9_*-]+)\}/g, (match, _kind, envName) => {
        if (ALL_MATH_ENVIRONMENTS.has(envName.trim())) return match;
        return '';
    });

    // Strip structural chemistry commands (\schemestart...\schemestop and \chemfig[...]{...})
    // which are compiled into images by the graphic pipeline and not supported by MathJax
    if (depth === 0) {
        out = stripChemfigCommands(out);
    }

    return out;
}

/**
 * Strips `\schemestart ... \schemestop` and `\chemfig[...]{...}` blocks from text
 * so MathJax never renders undefined control sequence errors for compiled chemical structures.
 */
export function stripChemfigCommands(text: string): string {
    if (!text || (!text.includes('\\chemfig') && !text.includes('\\schemestart'))) return text || '';

    // 1. Strip \schemestart ... \schemestop
    let res = text.replace(/\\schemestart\b[\s\S]*?\\schemestop\b/g, '');

    // 2. Strip \chemfig[opt]{balanced_arg}
    let out = '';
    let cursor = 0;
    const chemfigRegex = /\\chemfig\b/g;
    while (cursor < res.length) {
        chemfigRegex.lastIndex = cursor;
        const m = chemfigRegex.exec(res);
        if (!m) {
            out += res.slice(cursor);
            break;
        }
        out += res.slice(cursor, m.index);
        let pos = m.index + m[0].length;
        const opt = consumeBalancedGroup(res, pos, '[', ']');
        if (opt) pos = opt.nextPos;
        const arg = consumeBalancedGroup(res, pos, '{', '}');
        if (arg) {
            cursor = arg.nextPos;
        } else {
            cursor = pos;
        }
    }
    return out;
}

/**
 * Splits a string into protected segments (math delimiters, math environments, HTML tags, pre/code blocks)
 * and unprotected plain-text segments so transformations NEVER corrupt math or HTML markup.
 * Properly respects escaped `\$` so currency/literal dollar signs never mis-pair math delimiters.
 */
export function splitProtectedSegments(text: string): { isProtected: boolean; value: string }[] {
    const segments: { isProtected: boolean; value: string }[] = [];
    const mathEnvNames = Array.from(ALL_MATH_ENVIRONMENTS)
        .map(n => n.replace(/\*/g, '\\*'))
        .join('|');

    const protectedRegex = new RegExp(
        `(<pre\\b[\\s\\S]*?<\\/pre>|<code\\b[\\s\\S]*?<\\/code>|(?<!\\\\)\\$\\$[\\s\\S]*?(?<!\\\\)\\$\\$|\\\\\\[[\\s\\S]*?\\\\\\]|\\\\\\([\\s\\S]*?\\\\\\)|(?<!\\\\)\\$(?!\\$)(?:\\\\.|[^$\\\\\\n])+?(?<!\\\\)\\$|\\\\begin\\{(${mathEnvNames})\\}[\\s\\S]*?\\\\end\\{\\2\\}|<[^>]+>)`,
        'g'
    );

    let lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = protectedRegex.exec(text)) !== null) {
        if (m.index > lastIndex) {
            segments.push({ isProtected: false, value: text.slice(lastIndex, m.index) });
        }
        segments.push({ isProtected: true, value: m[0] });
        lastIndex = m.index + m[0].length;
    }
    if (lastIndex < text.length) {
        segments.push({ isProtected: false, value: text.slice(lastIndex) });
    }
    return segments;
}

/**
 * Converts siunitx unit tokens (e.g. `\kilo\joule\per\mol`, `\m\per\s\squared`, `\celsius`)
 * into MathJax-compatible TeX math markup.
 */
function convertSiunitxUnitToTex(rawUnit: string): string {
    if (!rawUnit) return '';
    let u = rawUnit.trim();

    // Handle \tothe{n} first
    u = u.replace(/\\tothe\{([^}]+)\}/g, '^{$1}');
    u = u.replace(/\\squared\b/g, '^2');
    u = u.replace(/\\cubed\b/g, '^3');
    u = u.replace(/\\per\b/g, '/');
    u = u.replace(/\\cdot\b/g, '\\cdot ');

    // Special symbols
    u = u
        .replace(/\\degreeCelsius\b|\\celsius\b/g, '^{\\circ}\\mathrm{C}')
        .replace(/\\degree\b/g, '^{\\circ}')
        .replace(/\\ohm\b/g, '\\Omega')
        .replace(/\\angstrom\b/g, '\\text{\\AA}')
        .replace(/\\micro\b/g, '\\mu ')
        .replace(/\\percent\b/g, '\\%');

    // Prefixes
    const prefixMap: Record<string, string> = {
        giga: 'G', mega: 'M', kilo: 'k', hecto: 'h', deca: 'da',
        deci: 'd', centi: 'c', milli: 'm', nano: 'n', pico: 'p', femto: 'f',
    };
    u = u.replace(/\\(giga|mega|kilo|hecto|deca|deci|centi|milli|nano|pico|femto)\b/g, (_, p) => `\\mathrm{${prefixMap[p] || p}}`);

    // Common SI & Chemistry units
    const unitMap: Record<string, string> = {
        kilogram: 'kg', gram: 'g', metre: 'm', meter: 'm', second: 's',
        mole: 'mol', mol: 'mol', litre: 'L', liter: 'L', L: 'L',
        joule: 'J', kelvin: 'K', pascal: 'Pa', newton: 'N', watt: 'W',
        volt: 'V', ampere: 'A', hertz: 'Hz', coulomb: 'C', farad: 'F',
        tesla: 'T', henry: 'H', lumen: 'lm', lux: 'lx', becquerel: 'Bq',
        molar: 'M', atmosphere: 'atm', atm: 'atm', bar: 'bar', mmHg: 'mmHg',
        hour: 'h', minute: 'min', day: 'd', year: 'yr',
        m: 'm', g: 'g', s: 's', J: 'J', K: 'K', N: 'N', W: 'W', V: 'V', A: 'A', Pa: 'Pa', Hz: 'Hz', M: 'M',
    };
    u = u.replace(/\\(kilogram|gram|metre|meter|second|mole|mol|litre|liter|joule|kelvin|pascal|newton|watt|volt|ampere|hertz|coulomb|farad|tesla|henry|lumen|lux|becquerel|molar|atmosphere|atm|bar|mmHg|hour|minute|day|year|Pa|Hz|L|m|g|s|J|K|N|W|V|A|M)\b/g, (_, unit) => `\\mathrm{${unitMap[unit] || unit}}`);

    // Collapse adjacent \mathrm{k}\mathrm{J} -> \mathrm{kJ}
    let prev = '';
    while (prev !== u) {
        prev = u;
        u = u.replace(/\\mathrm\{([^{}]+)\}\s*\\mathrm\{([^{}]+)\}/g, '\\mathrm{$1$2}');
    }

    // Wrap plain letter-only unit text (like "kJ/mol" or "g/cm^3") cleanly in \mathrm{...}
    if (!u.includes('\\')) {
        u = u.replace(/[A-Za-z]+/g, (letters) => `\\mathrm{${letters}}`);
    }

    return u.trim();
}

function formatSiunitxNumber(rawNum: string): string {
    const trimmed = (rawNum || '').trim();
    const sciMatch = trimmed.match(/^([+-]?\d+(?:[.,]\d+)?)[eE]([+-]?\d+)$/);
    if (sciMatch) {
        const mantissa = sciMatch[1].replace(',', '{,}');
        return `${mantissa} \\times 10^{${sciMatch[2]}}`;
    }
    return trimmed.replace(/(\d),(\d)/g, '$1{,}$2');
}

/**
 * Normalizes `siunitx` commands (`\SI`, `\qty`, `\si`, `\unit`, `\num`) into MathJax-compatible TeX.
 * Works both inside existing math delimiters and outside math mode (wrapping with `$...$` when outside).
 */
export function normalizeSiunitxCommands(text: string): string {
    if (!text || !/\\(?:SI|qty|si|unit|num)\b/.test(text)) return text || '';

    const transformChunk = (chunk: string, insideMath: boolean): string => {
        if (!/\\(?:SI|qty|si|unit|num)\b/.test(chunk)) return chunk;
        const wrap = (tex: string) => (insideMath ? tex : `$${tex}$`);

        let out = '';
        let cursor = 0;
        const cmdRegex = /\\(SI|qty|si|unit|num)\b/g;

        while (cursor < chunk.length) {
            cmdRegex.lastIndex = cursor;
            const m = cmdRegex.exec(chunk);
            if (!m) {
                out += chunk.slice(cursor);
                break;
            }
            out += chunk.slice(cursor, m.index);
            const cmd = m[1];
            let pos = m.index + m[0].length;
            const opt = consumeBalancedGroup(chunk, pos, '[', ']');
            if (opt) pos = opt.nextPos;

            if (cmd === 'SI' || cmd === 'qty') {
                const valArg = consumeBalancedGroup(chunk, pos, '{', '}');
                const unitArg = valArg ? consumeBalancedGroup(chunk, valArg.nextPos, '{', '}') : null;
                if (valArg && unitArg) {
                    const numTex = formatSiunitxNumber(valArg.content);
                    const unitTex = convertSiunitxUnitToTex(unitArg.content);
                    out += wrap(`${numTex}\\,${unitTex}`);
                    cursor = unitArg.nextPos;
                    continue;
                }
            } else if (cmd === 'si' || cmd === 'unit') {
                const unitArg = consumeBalancedGroup(chunk, pos, '{', '}');
                if (unitArg) {
                    const unitTex = convertSiunitxUnitToTex(unitArg.content);
                    out += wrap(unitTex);
                    cursor = unitArg.nextPos;
                    continue;
                }
            } else if (cmd === 'num') {
                const numArg = consumeBalancedGroup(chunk, pos, '{', '}');
                if (numArg) {
                    out += wrap(formatSiunitxNumber(numArg.content));
                    cursor = numArg.nextPos;
                    continue;
                }
            }

            // Fallback if arguments missing
            out += m[0];
            cursor = m.index + m[0].length;
        }
        return out;
    };

    return splitProtectedSegments(text)
        .map((seg) => {
            if (!seg.isProtected) {
                return transformChunk(seg.value, false);
            }
            if (
                seg.value.startsWith('$') ||
                seg.value.startsWith('\\(') ||
                seg.value.startsWith('\\[') ||
                seg.value.startsWith('\\begin{')
            ) {
                return transformChunk(seg.value, true);
            }
            return seg.value;
        })
        .join('');
}

/**
 * Sanitizes a protected math segment before inserting it into the DOM via innerHTML:
 * - Escapes `<` and `>` into `&lt;` and `&gt;` so HTML never eats inequalities (`$0 < x < 5$`) or mhchem arrows (`$\ce{A <=> B}$`)
 * - Escapes unescaped `%` into `\%` so TeX doesn't treat `%` as a comment that truncates the rest of the formula
 */
export function sanitizeMathSegmentForDom(mathSeg: string): string {
    if (!mathSeg) return '';
    let s = mathSeg;
    // Escape unescaped % (respecting even vs odd preceding backslashes)
    s = s.replace(/(^|[^\\])((?:\\\\)*)%/g, '$1$2\\%');
    // Escape < and > so browser HTML parser passes literal < and > to MathJax text nodes
    s = s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return s;
}

const NON_MATH_LATEX_CMD_REGEX = /^\\(textbf|textit|text|textrm|textsf|texttt|textsc|textsl|textup|textmd|textnormal|textsuperscript|textsubscript|textdegree|textcelsius|textohm|textmu|textbullet|textendash|textemdash|underline|emph|sout|st|bf|it|tt|sf|rm|sc|sl|textcolor|color|colorbox|fbox|framebox|mbox|makebox|parbox|begin|end|hline|cline|toprule|midrule|bottomrule|cmidrule|multicolumn|multirow|item|task|par|noindent|newline|break|linebreak|pagebreak|newpage|clearpage|vspace|hspace|smallskip|medskip|bigskip|quad|qquad|centering|raggedright|raggedleft|flushleft|flushright|hfill|vfill|hrule|vrule|caption|label|ref|eqref|pageref|cite|footnote|section|subsection|subsubsection|paragraph|subparagraph|chapter|part|title|author|date|maketitle|tableofcontents|documentclass|usepackage|setlength|renewcommand|newcommand|arraystretch|tabcolsep|footnotesize|small|tiny|scriptsize|normalsize|large|Large|LARGE|huge|Huge|arabic|alph|Alph|roman|Roman|labelitemi|labelenumi|State|Require|Ensure|If|ElsIf|Else|EndIf|For|EndFor|While|EndWhile|Return|Procedure|EndProcedure|Function|EndFunction|includegraphics|resizebox|scalebox|rotatebox|url|href|vdots|ldots|dots|chemfig|schemestart|schemestop|setchemfig|definesubmol)$/;

/**
 * Scans an unprotected plain-text segment for naked LaTeX math/chemistry commands
 * (e.g. `\ce{Fe^{2+} + MnO4^{-}}`, `\frac{\sqrt{2}}{2}`, `\alpha`) using balanced-brace
 * consumption so nested braces are never chopped off.
 */
function wrapNakedLatexCommandsBalanced(plain: string): string {
    if (!plain || !plain.includes('\\')) return plain;

    let out = '';
    let cursor = 0;
    const cmdRegex = /\\[a-zA-Z]+\b/g;

    while (cursor < plain.length) {
        cmdRegex.lastIndex = cursor;
        const m = cmdRegex.exec(plain);
        if (!m) {
            out += plain.slice(cursor);
            break;
        }

        const cmdName = m[0];
        if (NON_MATH_LATEX_CMD_REGEX.test(cmdName)) {
            out += plain.slice(cursor, m.index + cmdName.length);
            cursor = m.index + cmdName.length;
            continue;
        }

        // Do not wrap if immediately preceded by an unescaped `$` (prevents accidental `$$`)
        if (m.index > 0 && plain[m.index - 1] === '$') {
            out += plain.slice(cursor, m.index + cmdName.length);
            cursor = m.index + cmdName.length;
            continue;
        }

        out += plain.slice(cursor, m.index);
        let pos = m.index + cmdName.length;

        // Greedily consume balanced `{...}`, `[...]`, and `^...` / `_...` attached to this command
        while (pos < plain.length) {
            const ch = plain[pos];
            if (ch === '{') {
                const grp = consumeBalancedGroup(plain, pos, '{', '}');
                if (grp) { pos = grp.nextPos; continue; }
                break;
            }
            if (ch === '[') {
                const opt = consumeBalancedGroup(plain, pos, '[', ']');
                if (opt) { pos = opt.nextPos; continue; }
                break;
            }
            if ((ch === '^' || ch === '_') && pos + 1 < plain.length) {
                const nextCh = plain[pos + 1];
                if (nextCh === '{') {
                    const grp = consumeBalancedGroup(plain, pos + 1, '{', '}');
                    if (grp) { pos = grp.nextPos; continue; }
                    break;
                }
                const tok = plain.slice(pos + 1).match(/^(?:\\[a-zA-Z]+|[a-zA-Z0-9\-+])/);
                if (tok) {
                    pos += 1 + tok[0].length;
                    continue;
                }
                break;
            }
            break;
        }

        const fullCmd = plain.slice(m.index, pos);
        out += `$${fullCmd}$`;
        cursor = pos;
    }

    return out;
}

/**
 * Utility function to automatically detect naked mathematical variables (e.g. v_A, t_B, x_1, P_0, E_k, x^2, 10^5, 30^\circ, Ca(OH)_2),
 * naked LaTeX commands (\ce{...}, \frac{1}{2}, \alpha, \sqrt{x}), and `siunitx` units (\SI, \qty, \si, \unit, \num),
 * and wrap them in inline LaTeX dollar signs ($...$) while strictly preserving existing math blocks,
 * math environments, and HTML tags without ever creating stray `$$`.
 */
export function autoFormatMathInText(text: string): string {
    if (!text || typeof text !== 'string') return '';

    let result = cleanUnescapedNewlines(text);

    // 0. Normalize siunitx commands (\SI, \qty, \si, \unit, \num) both inside and outside math
    result = normalizeSiunitxCommands(result);

    function replaceOutsideProtected(str: string, transform: (plain: string) => string): string {
        return splitProtectedSegments(str)
            .map(seg => (seg.isProtected ? seg.value : transform(seg.value)))
            .join('');
    }

    // 1. Detect naked math/chemistry LaTeX commands with balanced-brace support FIRST
    //    (so \ce{Fe^{2+} + MnO4^{-}} is wrapped as one block before variable detection runs)
    result = replaceOutsideProtected(result, wrapNakedLatexCommandsBalanced);

    // 2. Detect naked variables, chemical formulas with parentheses (e.g. Ca(OH)_2), or numbers with subscripts/superscripts
    const nakedVarRegex = /(?<![a-zA-Z0-9_\\$])(?:[A-Z][a-z]?(?:\([A-Za-z0-9]+\))+|[a-zA-Z0-9]+)(?:_(?:[a-zA-Z0-9]+|\{[^{}]+\})|\^(?:[a-zA-Z0-9\-+]+|\{[^{}]+\}|\\[a-zA-Z]+))+(?![a-zA-Z0-9_\\$])/g;
    result = replaceOutsideProtected(result, (plain) => plain.replace(nakedVarRegex, (match) => `$${match}$`));

    // 3. Merge adjacent inline math blocks separated by ratios (:) or simple equal signs (NEVER touching $$ display blocks)
    result = result.replace(/(?<!\$)\$([^$\n]+)\$(?!\$)\s*:\s*(?<!\$)\$([^$\n]+)\$(?!\$)/g, '$$$1 : $2$$');
    result = result.replace(/(?<!\$)\$([^$\n]+)\$(?!\$)\s*=\s*([0-9]+(?:[.,][0-9]+)?(?:\s*[:/]\s*[0-9]+(?:[.,][0-9]+)?)?)(?=\s+(?:dan|atau|maka|dengan|adalah|\)|$)|$)/g, '$$$1 = $2$$');

    return result;
}

/**
 * Parses LaTeX text formatting commands (e.g. \textbf{...}, \textit{...}, \underline{...}, \textcolor{...}{...}, etc.)
 * into proper HTML tags, even when the command argument contains inline math ($X$) or nested braces.
 * Also cleans away stray LaTeX layout/sizing commands (\noindent, \footnotesize, \vspace, etc.).
 */
export function convertLatexCommandsToHtml(text: string): string {
    if (!text || typeof text !== 'string') return '';

    // 1. Strip stray environments/floats that should not be in text
    let res = text
        .replace(/\\begin\{table\*?\}(?:\[[^\]]*\])?/gi, '')
        .replace(/\\end\{table\*?\}/gi, '')
        .replace(/\\begin\{figure\*?\}(?:\[[^\]]*\])?/gi, '')
        .replace(/\\end\{figure\*?\}/gi, '');

    // 2. Strip stray layout, sizing, and float artifact commands (outside math)
    res = splitProtectedSegments(res).map(seg => {
        if (seg.isProtected) return seg.value;
        let s = seg.value;
        s = s
            .replace(/\\noindent\b/g, '')
            .replace(/\\centering\b/g, '')
            .replace(/\\raggedright\b/g, '')
            .replace(/\\raggedleft\b/g, '')
            .replace(/\\flushleft\b/g, '')
            .replace(/\\flushright\b/g, '')
            .replace(/\\hfill\b/g, ' ')
            .replace(/\\vfill\b/g, '')
            .replace(/\\hrule\b/g, '<hr class="my-2 border-slate-300 dark:border-slate-600">')
            .replace(/\\vrule\b/g, '')
            .replace(/\\arraystretch\b/g, '')
            .replace(/\\tabcolsep\b/g, '')
            .replace(/\\setlength\s*\{[^}]*\}\s*\{[^}]*\}/g, '')
            .replace(/\\renewcommand\s*\{[^}]*\}\s*\{[^}]*\}/g, '')
            .replace(/\\(footnotesize|small|tiny|scriptsize|normalsize|large|Large|LARGE|huge|Huge)\b/g, '')
            .replace(/\\(smallskip|medskip|bigskip)\b/g, '<br>')
            .replace(/\\vspace\*?\s*\{[^}]*\}/g, '<br>')
            .replace(/\\hspace\*?\s*\{[^}]*\}/g, '&nbsp;&nbsp;')
            .replace(/\\qquad\b/g, '&emsp;&emsp;')
            .replace(/\\quad\b/g, '&emsp;')
            .replace(/\\label\{[^}]*\}/g, '')
            .replace(/\\cite(?:\[[^\]]*\])?\{[^}]*\}/g, '')
            .replace(/\\caption\*?\{([^}]+)\}/g, '<div class="font-bold text-center my-1">$1</div>')
            .replace(/\\multicolumn\{\d+\}\{[^}]*\}\{([^}]*)\}/g, '$1')
            .replace(/\\multirow\{\d+\}\{[^}]*\}\{([^}]*)\}/g, '$1')
            .replace(/\\newline\b/g, '<br>')
            .replace(/\\break\b/g, '<br>')
            .replace(/\\linebreak(?:\[[^\]]*\])?\b/g, '<br>')
            .replace(/\\par\b/g, '<br>')
            .replace(/\\textdegree\b/g, '°')
            .replace(/\\textcelsius\b/g, '°C')
            .replace(/\\textohm\b/g, 'Ω')
            .replace(/\\textmu\b/g, 'μ')
            .replace(/\\textbullet\b/g, '•')
            .replace(/\\textendash\b/g, '–')
            .replace(/\\textemdash\b/g, '—')
            .replace(/\\ldots\b/g, '…')
            .replace(/\\dots\b/g, '…')
            // Handle 2-arg textcolor / colorbox safely
            .replace(/\\textcolor\{([a-zA-Z0-9#]+)\}\{([^{}]*)\}/g, '<span style="color: $1">$2</span>')
            .replace(/\\colorbox\{([a-zA-Z0-9#]+)\}\{([^{}]*)\}/g, '<span class="px-1 rounded" style="background-color: $1">$2</span>')
            // Handle LaTeX line break \\ (outside math/tables)
            .replace(/\\\\(?:\[[^\]]*\])?/g, '<br>')
            // Handle LaTeX section headers
            .replace(/\\(?:sub)*section\*?\{([^}]+)\}/g, '<div class="font-bold text-base my-2">$1</div>')
            .replace(/\\paragraph\*?\{([^}]+)\}/g, '<b>$1</b> ');

        // Old-style font switches: {\bf ...}, {\it ...}, etc.
        s = s.replace(/\{\\bf\s+([^}]+)\}/g, '<b>$1</b>');
        s = s.replace(/\{\\it\s+([^}]+)\}/g, '<i>$1</i>');
        s = s.replace(/\{\\tt\s+([^}]+)\}/g, '<code>$1</code>');
        s = s.replace(/\{\\sf\s+([^}]+)\}/g, '<span>$1</span>');
        s = s.replace(/\{\\rm\s+([^}]+)\}/g, '<span>$1</span>');
        return s;
    }).join('');

    // 3. Parse commands like \textbf{...}, \textit{...}, etc. with balanced braces
    // (Only convert if starting outside active math mode so we don't break valid math LaTeX)
    const targetCommands: { [cmd: string]: [string, string] } = {
        '\\textbf': ['<b>', '</b>'],
        '\\textit': ['<i>', '</i>'],
        '\\underline': ['<u>', '</u>'],
        '\\emph': ['<em>', '</em>'],
        '\\texttt': ['<code>', '</code>'],
        '\\textsf': ['<span>', '</span>'],
        '\\textrm': ['<span>', '</span>'],
        '\\textsc': ['<span class="uppercase text-[0.85em] tracking-wide">', '</span>'],
        '\\textsl': ['<i>', '</i>'],
        '\\textnormal': ['<span>', '</span>'],
        '\\textsuperscript': ['<sup>', '</sup>'],
        '\\textsubscript': ['<sub>', '</sub>'],
        '\\sout': ['<s>', '</s>'],
        '\\fbox': ['<span class="border border-current px-1.5 py-0.5 rounded-sm inline-block">', '</span>'],
        '\\mbox': ['<span class="whitespace-nowrap">', '</span>'],
        '\\text': ['<span>', '</span>'],
        '\\mathbf': ['<b>', '</b>'],
        '\\mathit': ['<i>', '</i>'],
        '\\mathrm': ['<span>', '</span>'],
    };

    // Sort commands longest-first so \textbf matches before \text
    const sortedEntries = Object.entries(targetCommands).sort((a, b) => b[0].length - a[0].length);

    let changed = true;
    let iterations = 0;
    while (changed && iterations < 8) {
        changed = false;
        iterations++;

        for (const [cmd, [openTag, closeTag]] of sortedEntries) {
            let searchIdx = 0;
            while (true) {
                const cmdIdx = res.indexOf(cmd, searchIdx);
                if (cmdIdx === -1) break;

                // Ensure exact command boundary (next char must not be a letter)
                const afterCmdChar = res[cmdIdx + cmd.length];
                if (afterCmdChar && /[a-zA-Z]/.test(afterCmdChar)) {
                    searchIdx = cmdIdx + cmd.length;
                    continue;
                }

                // Check if cmdIdx is inside an existing math block
                if (isPositionInsideMath(res, cmdIdx)) {
                    searchIdx = cmdIdx + cmd.length;
                    continue;
                }

                // Check character immediately following command
                let braceStart = cmdIdx + cmd.length;
                while (braceStart < res.length && /\s/.test(res[braceStart])) {
                    braceStart++;
                }

                if (res[braceStart] !== '{') {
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
    // Convert any nested LaTeX environments inside a table cell (e.g. itemize/enumerate inside X column)
    cleaned = convertLatexEnvironmentsToHtml(cleaned);
    // Convert LaTeX text commands (\textbf, \textit, etc.) to HTML
    cleaned = convertLatexCommandsToHtml(cleaned);
    // Remove stray line separators if leaked
    cleaned = cleaned
        .replace(/\\hline\b/g, '')
        .replace(/\\cline\{[^}]*\}/g, '')
        .replace(/\\cmidrule(?:\([^)]*\))?\{[^}]*\}/g, '');
    return cleaned.trim();
}

export interface ParsedTableData {
    alignments: ('left' | 'center' | 'right')[];
    headers: string[];
    rows: string[][];
}

/**
 * Parses LaTeX tabular, tabular*, tabularx, tabulary, longtable, supertabular, and tblr environments
 * into a structured representation for rendering as an HTML table with full MathJax support.
 */
export function parseLatexTable(latex: string): ParsedTableData | null {
    if (!latex || typeof latex !== 'string') return null;

    const trimmed = latex.trim();
    const envNames = Array.from(TABLE_ENVIRONMENTS)
        .map(n => n.replace(/\*/g, '\\*'))
        .join('|');

    const beginMatch = trimmed.match(new RegExp(`\\\\begin\\s*\\{(${envNames})\\}`));
    if (!beginMatch || beginMatch.index === undefined) return null;

    const envName = beginMatch[1];
    let pos = beginMatch.index + beginMatch[0].length;

    // Optional placement arg [t]/[b]/[c]
    const optPlacement = consumeBalancedGroup(trimmed, pos, '[', ']');
    if (optPlacement) pos = optPlacement.nextPos;

    // Environments with a width argument before column specification: tabular*, tabularx, tabulary
    if (envName === 'tabular*' || envName === 'tabularx' || envName === 'tabulary') {
        const widthArg = consumeBalancedGroup(trimmed, pos, '{', '}');
        if (widthArg) pos = widthArg.nextPos;
    }

    // Column specification { ... } (supports nested braces like p{3cm}, >{\centering}X, *{3}{|c}|)
    const colArg = consumeBalancedGroup(trimmed, pos, '{', '}');
    if (!colArg) return null;
    const colDef = colArg.content;
    pos = colArg.nextPos;

    // Expand *{N}{spec} repeats in column definition
    let expandedCols = colDef;
    for (let k = 0; k < 4; k++) {
        const nextExpanded = expandedCols.replace(/\*\{(\d+)\}\{([^{}]*)\}/g, (_, n, spec) =>
            spec.repeat(Math.min(parseInt(n, 10) || 1, 20))
        );
        if (nextExpanded === expandedCols) break;
        expandedCols = nextExpanded;
    }

    // Strip nested brace expressions (like {3cm} in p{3cm}, {\centering} in >{...}, {\fill} in @{...})
    let strippedCols = expandedCols;
    for (let k = 0; k < 4; k++) {
        const nextStr = strippedCols.replace(/\{[^{}]*\}/g, '');
        if (nextStr === strippedCols) break;
        strippedCols = nextStr;
    }

    const alignments: ('left' | 'center' | 'right')[] = [];
    const cleanCols = strippedCols.replace(/[^lcrxXpmbS]/g, '');
    for (const c of cleanCols) {
        if (c === 'l' || c === 'x' || c === 'X' || c === 'p' || c === 'm' || c === 'b') {
            alignments.push('left');
        } else if (c === 'r') {
            alignments.push('right');
        } else {
            alignments.push('center');
        }
    }

    const endMatch = findMatchingEnvEnd(trimmed, envName, pos);
    const endIdx = endMatch ? endMatch.endStart : trimmed.lastIndexOf(`\\end{${envName}}`);
    if (endIdx === -1 || endIdx <= pos) return null;

    let body = trimmed.substring(pos, endIdx);

    // Strip longtable directives & caption
    body = body
        .replace(/\\caption\*?\{[^}]*\}(?:\s*\\\\)?/g, '')
        .replace(/\\(endfirsthead|endhead|endfoot|endlastfoot)\b/g, '')
        .replace(/\\cmidrule(?:\([^)]*\))?\{[^}]*\}/g, '');

    // Normalize row breaks (\\ with optional [spacing] / * followed by optional \hline, or \ followed by newline)
    body = body.replace(/\\\\\*?(?:\[[^\]]*\])?(?:\s*(?:\\hline|\\cline\{[^}]*\}|\\toprule|\\midrule|\\bottomrule))*/g, '__ROW_SEP__');
    body = body.replace(/\\\n(?:\s*(?:\\hline|\\cline\{[^}]*\}|\\toprule|\\midrule|\\bottomrule))*/g, '__ROW_SEP__');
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

/**
 * Converts Unicode math/typography characters into pdflatex-safe LaTeX commands so
 * pdflatex never crashes with `! Package inputenc Error: Unicode character ... not set up for use with LaTeX`.
 */
export function sanitizeUnicodeForLatex(text: string, insideMath: boolean = false): string {
    if (!text) return '';
    const wrap = (cmd: string) => (insideMath ? cmd : `$${cmd}$`);

    let out = text
        .replace(/\u00A0/g, ' ')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/[“”]/g, insideMath ? '"' : "''")
        .replace(/[‘’]/g, "'")
        .replace(/–/g, insideMath ? '-' : '--')
        .replace(/—/g, insideMath ? '-' : '---')
        .replace(/…/g, insideMath ? '\\ldots' : '\\ldots{}')
        .replace(/•/g, insideMath ? '\\bullet' : '\\textbullet{}')
        .replace(/°/g, wrap('^{\\circ}'))
        .replace(/×/g, wrap('\\times'))
        .replace(/÷/g, wrap('\\div'))
        .replace(/±/g, wrap('\\pm'))
        .replace(/∓/g, wrap('\\mp'))
        .replace(/≤/g, wrap('\\leq'))
        .replace(/≥/g, wrap('\\geq'))
        .replace(/≠/g, wrap('\\neq'))
        .replace(/≈/g, wrap('\\approx'))
        .replace(/≡/g, wrap('\\equiv'))
        .replace(/∝/g, wrap('\\propto'))
        .replace(/∞/g, wrap('\\infty'))
        .replace(/→/g, wrap('\\rightarrow'))
        .replace(/←/g, wrap('\\leftarrow'))
        .replace(/↔/g, wrap('\\leftrightarrow'))
        .replace(/⇒/g, wrap('\\Rightarrow'))
        .replace(/⇐/g, wrap('\\Leftarrow'))
        .replace(/⇔/g, wrap('\\Leftrightarrow'))
        .replace(/↑/g, wrap('\\uparrow'))
        .replace(/↓/g, wrap('\\downarrow'))
        .replace(/√/g, wrap('\\sqrt{}'))
        .replace(/∑/g, wrap('\\sum'))
        .replace(/∫/g, wrap('\\int'))
        .replace(/∂/g, wrap('\\partial'))
        .replace(/∇/g, wrap('\\nabla'))
        .replace(/∈/g, wrap('\\in'))
        .replace(/∉/g, wrap('\\notin'))
        .replace(/⊂/g, wrap('\\subset'))
        .replace(/⊆/g, wrap('\\subseteq'))
        .replace(/∪/g, wrap('\\cup'))
        .replace(/∩/g, wrap('\\cap'))
        .replace(/∅/g, wrap('\\emptyset'))
        .replace(/∀/g, wrap('\\forall'))
        .replace(/∃/g, wrap('\\exists'))
        .replace(/∠/g, wrap('\\angle'))
        .replace(/⊥/g, wrap('\\perp'))
        .replace(/∥/g, wrap('\\parallel'))
        .replace(/△/g, wrap('\\triangle'))
        .replace(/·/g, wrap('\\cdot'))
        .replace(/−/g, insideMath ? '-' : '$-$');

    // Greek letters
    const greekMap: Record<string, string> = {
        'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta', 'ε': '\\varepsilon',
        'ζ': '\\zeta', 'η': '\\eta', 'θ': '\\theta', 'ι': '\\iota', 'κ': '\\kappa',
        'λ': '\\lambda', 'μ': '\\mu', 'ν': '\\nu', 'ξ': '\\xi', 'π': '\\pi',
        'ρ': '\\rho', 'σ': '\\sigma', 'τ': '\\tau', 'υ': '\\upsilon', 'φ': '\\varphi',
        'χ': '\\chi', 'ψ': '\\psi', 'ω': '\\omega',
        'Γ': '\\Gamma', 'Δ': '\\Delta', 'Θ': '\\Theta', 'Λ': '\\Lambda', 'Ξ': '\\Xi',
        'Π': '\\Pi', 'Σ': '\\Sigma', 'Φ': '\\Phi', 'Ψ': '\\Psi', 'Ω': '\\Omega',
    };
    out = out.replace(/[α-ωΓΔΘΛΞΠΣΦΨΩ]/g, (ch) => wrap(greekMap[ch] || ch));

    // Unicode superscripts & subscripts
    const supMap: Record<string, string> = {
        '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
        '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
        '⁺': '+', '⁻': '-',
    };
    out = out.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, (seq) => {
        const mapped = seq.split('').map(c => supMap[c] || c).join('');
        return wrap(`^{${mapped}}`);
    });

    const subMap: Record<string, string> = {
        '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
        '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
        '₊': '+', '₋': '-',
    };
    out = out.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋]+/g, (seq) => {
        const mapped = seq.split('').map(c => subMap[c] || c).join('');
        return wrap(`_{${mapped}}`);
    });

    return out;
}
