import React, { useEffect, useRef, useState, useMemo } from 'react';
import { autoFormatMathInText, cleanUnescapedNewlines, convertLatexCommandsToHtml, parseLatexTable } from '../utils/mathUtils';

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

  // Parse Markdown & LaTeX document environments into clean HTML
  const processedContent = useMemo(() => {
    if (!content || typeof content !== 'string') return '';

    // 1. Clean unescaped literal \n (while protecting \nabla, \neq, \nu, etc.)
    let text = cleanUnescapedNewlines(content);

    // 2. Handle embedded LaTeX tabular environments if present inside text
    if (text.includes('\\begin{tabular')) {
      text = text.replace(/\\begin\{tabular\*?\}[\s\S]*?\\end\{tabular\*?\}/g, (tableMatch) => {
        const parsed = parseLatexTable(tableMatch);
        if (!parsed || parsed.rows.length === 0) return tableMatch;

        const { alignments, rows } = parsed;
        const header = rows[0] || [];
        const body = rows.slice(1);

        const getAlign = (idx: number) => {
          const a = alignments[idx] || 'center';
          if (a === 'left') return 'text-align: left;';
          if (a === 'right') return 'text-align: right;';
          return 'text-align: center;';
        };

        let html = '<div class="overflow-x-auto my-3"><table style="border-collapse: collapse; width: 100%; max-width: 650px; margin: 0 auto; border: 1px solid #cbd5e1; font-size: 0.875rem;">';
        if (header.length > 0) {
          html += '<thead style="background-color: rgba(241, 245, 249, 0.9); border-bottom: 2px solid #cbd5e1;"><tr>';
          header.forEach((c, idx) => {
            html += `<th style="border: 1px solid #cbd5e1; padding: 6px 10px; font-weight: bold; ${getAlign(idx)}">${c}</th>`;
          });
          html += '</tr></thead>';
        }
        if (body.length > 0) {
          html += '<tbody>';
          body.forEach((r, rIdx) => {
            const bg = rIdx % 2 === 1 ? 'background-color: rgba(248, 250, 252, 0.6);' : '';
            html += `<tr style="${bg}">`;
            r.forEach((c, idx) => {
              html += `<td style="border: 1px solid #e2e8f0; padding: 6px 10px; ${getAlign(idx)}">${c}</td>`;
            });
            html += '</tr>';
          });
          html += '</tbody>';
        }
        html += '</table></div>';
        return html;
      });
    }

    // 3. Convert document LaTeX environments that MathJax doesn't support in math mode
    text = text.replace(/\\begin\{center\}([\s\S]*?)\\end\{center\}/gi, '<div class="text-center my-2">$1</div>');
    text = text.replace(/\\begin\{flushleft\}([\s\S]*?)\\end\{flushleft\}/gi, '<div class="text-left my-2">$1</div>');
    text = text.replace(/\\begin\{flushright\}([\s\S]*?)\\end\{flushright\}/gi, '<div class="text-right my-2">$1</div>');
    text = text.replace(/\\begin\{table\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{table\}/gi, '$1');
    text = text.replace(/\\begin\{figure\}(?:\[[^\]]*\])?([\s\S]*?)\\end\{figure\}/gi, '$1');
    text = text.replace(/\\begin\{minipage\}(?:\{[^}]*\})?([\s\S]*?)\\end\{minipage\}/gi, '<div>$1</div>');

    // 4. Convert LaTeX formatting commands (\textbf{...}, \textit{...}, etc.) and strip stray layout/size commands
    text = convertLatexCommandsToHtml(text);

    // 5. Auto-format naked variables (e.g., v_A, t_B, x_1, 10^5, \frac) to LaTeX math mode ($...$)
    const formattedMath = autoFormatMathInText(text);

    // 6. Convert standard markdown & text styling outside math blocks and HTML tags
    const parts = formattedMath.split(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$|<[^>]+>)/g);
    let html = parts.map(part => {
      if (part.startsWith('$') || part.startsWith('<')) {
        return part;
      }
      let segment = part;
      // Markdown formatting
      segment = segment.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
      segment = segment.replace(/(?<!\\)\*(.*?)\*/g, '<i>$1</i>');
      // Unescape escaped special characters in plain text
      segment = segment.replace(/\\%/g, '%');
      segment = segment.replace(/\\&/g, '&');
      segment = segment.replace(/\\_/g, '_');
      segment = segment.replace(/\\#/g, '#');
      // Replace newlines with <br>
      segment = segment.replace(/\n/g, '<br>');
      return segment;
    }).join('');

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