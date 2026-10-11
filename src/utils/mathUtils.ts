/**
 * Utility function to automatically detect naked mathematical variables (e.g. v_A, t_B, x_1, P_0, E_k, x^2, 10^5, 30^\circ),
 * naked LaTeX commands (\frac{1}{2}, \alpha, \sqrt{x}), or ratios/equations without math delimiters ($),
 * and wrap them in inline LaTeX dollar signs ($...$) so MathJax and LaTeX export can render them visually.
 * 
 * Non-mathematical words and plain text are preserved as normal text to avoid turning full choices into raw LaTeX.
 */
export function autoFormatMathInText(text: string): string {
    if (!text || typeof text !== 'string') return '';

    // Helper to replace text ONLY outside existing $...$ or $$...$$ blocks
    function replaceOutsideMath(str: string, regex: RegExp, replacer: (...args: any[]) => string): string {
        const mathSplitRegex = /(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g;
        const subParts = str.split(mathSplitRegex);
        return subParts.map(sub => {
            if (sub.startsWith('$')) return sub;
            return sub.replace(regex, replacer);
        }).join('');
    }

    let result = text;

    // 1. Detect naked variables or numbers with subscripts or superscripts
    // Examples: v_A, v_B, t_A, t_B, x_1, x_2, P_0, E_k, v_{max}, x^2, 10^5, 10^{-3}, 30^\circ, 30^{\circ}
    const nakedVarRegex = /(?<![a-zA-Z0-9_\\])([a-zA-Z0-9]+(?:_(?:[a-zA-Z0-9]+|\{[^{}]+\})|\^(?:[a-zA-Z0-9\-+]+|\{[^{}]+\}|\\[a-zA-Z]+))+)(?![a-zA-Z0-9_\\])/g;
    result = replaceOutsideMath(result, nakedVarRegex, (match) => `$${match}$`);

    // 2. Detect naked LaTeX commands outside math mode
    // Examples: \frac{1}{2}, \sqrt{x}, \alpha, \beta, \Delta, \theta, \times, \degree, \circ
    const nakedLatexCmd = /(\\[a-zA-Z]+\b(?:\{[^{}]*\}|\[[^\]]*\]|\^[a-zA-Z0-9]+|_[a-zA-Z0-9]+)*)/g;
    result = replaceOutsideMath(result, nakedLatexCmd, (match) => `$${match}$`);

    // 3. Merge adjacent math blocks separated by ratios (:) or equal signs or math operators for cleaner rendering
    // Examples: "$v_A$ : $v_B$" -> "$v_A : v_B$", "$v_A : v_B$ = 1 : 2" -> "$v_A : v_B = 1 : 2$"
    result = result.replace(/\$([^\$]+)\$\s*:\s*\$([^\$]+)\$/g, '$$$1 : $2$$');
    result = result.replace(/\$([^\$]+)\$\s*=\s*([0-9\s:/\\.-]+?)(?=\s+(?:dan|atau|maka|dengan|adalah|\)|$)|$)/g, '$$$1 = $2$$');

    return result;
}
