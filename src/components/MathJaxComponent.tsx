import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  ALL_MATH_ENVIRONMENTS,
  autoFormatMathInText,
  cleanUnescapedNewlines,
  convertLatexCommandsToHtml,
  convertLatexEnvironmentsToHtml,
} from '../utils/mathUtils';

// Declare MathJax on the window object for TypeScript
declare global {
  interface Window {
    MathJax: any;
  }
}

interface MathJaxComponentProps {
  content: string;
}

const MATH_ENV_PATTERN = Array.from(ALL_MATH_ENVIRONMENTS)
  .map((n) => n.replace(/\*/g, '\\*'))
  .join('|');

const PROTECTED_SPLIT_REGEX = new RegExp(
  `(<pre\\b[\\s\\S]*?<\\/pre>|<code\\b[\\s\\S]*?<\\/code>|\\$\\$[\\s\\S]*?\\$\\$|\\\\\\[[\\s\\S]*?\\\\\\]|\\\\\\([\\s\\S]*?\\\\\\)|\\$[^\\$\\n]+?\\$|\\\\begin\\{(${MATH_ENV_PATTERN})\\}[\\s\\S]*?\\\\end\\{\\2\\}|<[^>]+>)`,
  'g'
);

const MathJaxComponent: React.FC<MathJaxComponentProps> = ({ content }) => {
  const contentRef = useRef<HTMLSpanElement>(null);
  const [isReady, setIsReady] = useState(false);

  // Parse ALL LaTeX environments, LaTeX text commands, and Markdown into clean HTML
  const processedContent = useMemo(() => {
    if (!content || typeof content !== 'string') return '';

    // 1. Clean unescaped literal \n (while protecting \nabla, \neq, \nu, etc.)
    let text = cleanUnescapedNewlines(content);

    // 2. Recursively convert ALL non-math LaTeX environments (enumerate, itemize, description,
    //    tabular, tabularx, longtable, center, quote, verbatim, lstlisting, theorem, proof, tcolorbox,
    //    multicols, minipage, figure, table, custom envs, etc.) into clean HTML while keeping math envs intact
    text = convertLatexEnvironmentsToHtml(text);

    // 3. Convert LaTeX formatting commands (\textbf{...}, \textit{...}, \textcolor, etc.) and strip stray layout commands
    text = convertLatexCommandsToHtml(text);

    // 4. Auto-format naked math variables (v_A, x^2, \frac, etc.) outside math & HTML tags
    const formattedMath = autoFormatMathInText(text);

    // 5. Collapse newlines directly adjacent to block HTML tags to avoid excessive empty gaps around lists/tables
    const normalizedBreaks = formattedMath
      .replace(/\n+(?=<(?:div|dl|blockquote|pre|table|hr)\b)/g, '')
      .replace(/(<\/(?:div|dl|blockquote|pre|table)>)\n+/g, '$1');

    // 6. Convert standard Markdown & newlines ONLY outside math delimiters, math environments, pre/code, and HTML tags
    let html = '';
    let lastIdx = 0;
    PROTECTED_SPLIT_REGEX.lastIndex = 0;
    let m: RegExpExecArray | null;

    const formatPlainSegment = (seg: string): string => {
      let s = seg;
      // Markdown formatting
      s = s.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
      s = s.replace(/(?<!\\)\*(.*?)\*/g, '<i>$1</i>');
      // Unescape escaped special characters in plain text
      s = s.replace(/\\%/g, '%');
      s = s.replace(/\\&/g, '&');
      s = s.replace(/\\_/g, '_');
      s = s.replace(/\\#/g, '#');
      s = s.replace(/\\\$/g, '$');
      // Replace newlines with <br>
      s = s.replace(/\n/g, '<br>');
      return s;
    };

    while ((m = PROTECTED_SPLIT_REGEX.exec(normalizedBreaks)) !== null) {
      if (m.index > lastIdx) {
        html += formatPlainSegment(normalizedBreaks.slice(lastIdx, m.index));
      }
      html += m[0];
      lastIdx = m.index + m[0].length;
    }
    if (lastIdx < normalizedBreaks.length) {
      html += formatPlainSegment(normalizedBreaks.slice(lastIdx));
    }

    return html;
  }, [content]);

  // 1. Polling for MathJax readiness
  useEffect(() => {
    if (window.MathJax && window.MathJax.typesetPromise) {
      setIsReady(true);
      return;
    }

    const interval = setInterval(() => {
      if (window.MathJax && window.MathJax.typesetPromise) {
        setIsReady(true);
        clearInterval(interval);
      }
    }, 300);

    return () => clearInterval(interval);
  }, []);

  // 2. Retypeset on content change
  useEffect(() => {
    if (!processedContent || !isReady) return;

    const mathElement = contentRef.current;
    if (mathElement && window.MathJax && window.MathJax.typesetPromise) {
      mathElement.innerHTML = processedContent;
      window.MathJax.typesetPromise([mathElement])
        .catch((err: any) => console.warn('MathJax typesetting warning:', err));
    }
  }, [processedContent, isReady]);

  if (!content) return null;

  return (
    <span
      ref={contentRef}
      dangerouslySetInnerHTML={{ __html: processedContent }}
      className="mathjax-content block w-full"
    />
  );
};

export default React.memo(MathJaxComponent);