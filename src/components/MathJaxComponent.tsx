import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  autoFormatMathInText,
  convertLatexCommandsToHtml,
  convertLatexEnvironmentsToHtml,
  preprocessLatexForMathJax,
  sanitizeMathSegmentForDom,
  splitProtectedSegments,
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

const MathJaxComponent: React.FC<MathJaxComponentProps> = ({ content }) => {
  const contentRef = useRef<HTMLSpanElement>(null);
  const [isReady, setIsReady] = useState(false);

  // Parse ALL LaTeX environments, LaTeX text commands, and Markdown into clean HTML
  const processedContent = useMemo(() => {
    if (!content || typeof content !== 'string') return '';

    // 1. Preprocess LaTeX: normalize newlines, escape standalone backslashes & unescaped %,
    //    and repair incorrectly nested / unbalanced brackets in chemical equations & math blocks
    let text = preprocessLatexForMathJax(content);

    // 2. Recursively convert ALL non-math LaTeX environments (enumerate, itemize, description,
    //    tabular, tabularx, longtable, center, quote, verbatim, lstlisting, theorem, proof, tcolorbox,
    //    multicols, minipage, figure, table, custom envs, etc.) into clean HTML while keeping math envs intact
    text = convertLatexEnvironmentsToHtml(text);

    // 3. Convert LaTeX formatting commands (\textbf{...}, \textit{...}, \textcolor, etc.) and strip stray layout commands
    text = convertLatexCommandsToHtml(text);

    // 4. Auto-format naked math/chemistry commands (\ce, \frac, \SI, v_A, x^2, etc.) outside math & HTML tags
    const formattedMath = autoFormatMathInText(text);

    // 5. Collapse newlines directly adjacent to block HTML tags to avoid excessive empty gaps around lists/tables
    const normalizedBreaks = formattedMath
      .replace(/\n+(?=<(?:div|dl|blockquote|pre|table|hr)\b)/g, '')
      .replace(/(<\/(?:div|dl|blockquote|pre|table)>)\n+/g, '$1');

    // 6. Convert standard Markdown & newlines ONLY outside math delimiters, math environments, pre/code, and HTML tags;
    //    sanitize math blocks (< > -> &lt; &gt;, unescaped % -> \%) so HTML never eats inequalities or mhchem arrows.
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

    const isMathSegment = (val: string): boolean =>
      val.startsWith('$') ||
      val.startsWith('\\(') ||
      val.startsWith('\\[') ||
      val.startsWith('\\begin{');

    const html = splitProtectedSegments(normalizedBreaks)
      .map((seg) => {
        if (!seg.isProtected) {
          return formatPlainSegment(seg.value);
        }
        return isMathSegment(seg.value) ? sanitizeMathSegmentForDom(seg.value) : seg.value;
      })
      .join('');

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
    }, 200);

    return () => clearInterval(interval);
  }, []);

  // 2. Retypeset on content change with typesetClear, cancellation guard, and overflow detection
  useEffect(() => {
    if (!processedContent || !isReady) return;

    const mathElement = contentRef.current;
    if (!mathElement || !window.MathJax || !window.MathJax.typesetPromise) return;

    let cancelled = false;

    const updateInlineOverflow = () => {
      if (cancelled || !mathElement) return;
      const parentWidth = mathElement.clientWidth || mathElement.parentElement?.clientWidth || 0;
      if (parentWidth <= 40) return;

      const inlineContainers = mathElement.querySelectorAll('mjx-container:not([display="true"])');
      inlineContainers.forEach((el) => {
        const node = el as HTMLElement;
        node.classList.remove('mjx-scrollable-inline');
        const innerMath = node.querySelector('mjx-math, svg');
        const renderedWidth = innerMath ? innerMath.getBoundingClientRect().width : node.getBoundingClientRect().width;
        if (renderedWidth > parentWidth - 4) {
          node.classList.add('mjx-scrollable-inline');
        }
      });
    };

    if (typeof window.MathJax.typesetClear === 'function') {
      try {
        window.MathJax.typesetClear([mathElement]);
      } catch {
        // Ignore clear warnings if element was not previously typeset
      }
    }

    mathElement.innerHTML = processedContent;

    window.MathJax.typesetPromise([mathElement])
      .then(() => {
        if (cancelled) return;
        updateInlineOverflow();
      })
      .catch((err: any) => {
        if (!cancelled) console.warn('MathJax typesetting warning:', err);
      });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateInlineOverflow();
      });
      resizeObserver.observe(mathElement);
    }

    return () => {
      cancelled = true;
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [processedContent, isReady]);

  if (!content) return null;

  return (
    <span
      ref={contentRef}
      dangerouslySetInnerHTML={{ __html: processedContent }}
      className="mathjax-content block w-full min-w-0"
    />
  );
};

export default React.memo(MathJaxComponent);