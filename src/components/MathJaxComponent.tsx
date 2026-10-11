import React, { useEffect, useRef, useState, useMemo } from 'react';
import { autoFormatMathInText } from '../utils/mathUtils';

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

  // Fungsi sederhana untuk parsing Markdown ke HTML (Bold & Italic)
  // Tanpa merusak format LaTeX ($...$)
  const processedContent = useMemo(() => {
    if (!content) return "";
    
    // Auto-format naked variables (e.g., v_A, t_B, x_1, 10^5, \frac) to LaTeX math mode ($...$)
    const formattedMath = autoFormatMathInText(content);

    // 1. Ganti Newline dengan <br>
    let html = formattedMath.replace(/\n/g, '<br>');

    // 2. Bold (**text**) -> <b>text</b>
    html = html.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');

    // 3. Italic (*text*) -> <i>text</i>
    html = html.replace(/(?<!\\)\*(.*?)\*/g, '<i>$1</i>');

    return html;
  }, [content]);

  // 1. Polling untuk memastikan MathJax sudah siap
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
    }, 500); 

    return () => clearInterval(interval);
  }, []);

  // 2. Typeset ulang saat konten berubah atau MathJax siap
  useEffect(() => {
    if (!processedContent || !isReady) return;

    const mathElement = contentRef.current;
    if (mathElement && window.MathJax && window.MathJax.typesetPromise) {
      // Reset konten HTML agar MathJax memproses ulang dari raw string
      mathElement.innerHTML = processedContent;
      window.MathJax.typesetPromise([mathElement])
        .catch((err: any) => console.warn('MathJax typesetting warning:', err));
    }
  }, [processedContent, isReady]);

  if (!content) return null;

  return (
    <span 
      ref={contentRef} 
      // Render awal (sebelum MathJax loaded)
      dangerouslySetInnerHTML={{ __html: processedContent }} 
      className="mathjax-content block w-full" 
    />
  );
};

export default React.memo(MathJaxComponent);