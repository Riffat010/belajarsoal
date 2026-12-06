import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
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

export type HighlightColor = 'yellow' | 'green' | 'blue';
export type HighlightTool = HighlightColor | 'erase' | null;

export interface TextHighlightSpan {
  start: number;
  end: number;
  color: HighlightColor;
}

export interface QuestionHighlights {
  textSpans: TextHighlightSpan[];
  mjxColors: Record<number, HighlightColor>;
}

export const EMPTY_HIGHLIGHTS: QuestionHighlights = {
  textSpans: [],
  mjxColors: {},
};

interface MathJaxComponentProps {
  content: string;
  highlights?: QuestionHighlights;
  activeHighlightTool?: HighlightTool;
  onHighlightsChange?: (next: QuestionHighlights) => void;
  applySelectionRef?: React.MutableRefObject<((tool: HighlightColor | 'erase') => boolean) | null>;
}

const getTopLevelMjxContainers = (root: HTMLElement): HTMLElement[] => {
  return Array.from(root.querySelectorAll('mjx-container')).filter(
    (el) => !el.parentElement?.closest('mjx-container')
  ) as HTMLElement[];
};

const getVisibleTextNodes = (root: HTMLElement): Text[] => {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('mjx-container, script, style, noscript')) {
        return NodeFilter.FILTER_REJECT;
      }
      return (node.nodeValue || '').length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    },
  });
  let curr = walker.nextNode();
  while (curr) {
    nodes.push(curr as Text);
    curr = walker.nextNode();
  }
  return nodes;
};

const mergeTextHighlightSpans = (
  existing: TextHighlightSpan[],
  rangesToUpdate: Array<{ start: number; end: number }>,
  color: HighlightColor | null
): TextHighlightSpan[] => {
  let spans = existing
    .filter((s) => s.end > s.start)
    .map((s) => ({ ...s }));

  for (const upd of rangesToUpdate) {
    if (upd.end <= upd.start) continue;
    const next: TextHighlightSpan[] = [];
    for (const s of spans) {
      if (s.end <= upd.start || s.start >= upd.end) {
        next.push(s);
      } else {
        if (s.start < upd.start) {
          next.push({ start: s.start, end: upd.start, color: s.color });
        }
        if (s.end > upd.end) {
          next.push({ start: upd.end, end: s.end, color: s.color });
        }
      }
    }
    if (color) {
      next.push({ start: upd.start, end: upd.end, color });
    }
    spans = next;
  }

  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TextHighlightSpan[] = [];
  for (const s of spans) {
    const prev = merged[merged.length - 1];
    if (prev && prev.color === s.color && prev.end >= s.start) {
      prev.end = Math.max(prev.end, s.end);
    } else {
      merged.push(s);
    }
  }
  return merged;
};

const clearHighlightDom = (root: HTMLElement) => {
  const marks = Array.from(root.querySelectorAll('mark[data-cbt-hl]'));
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  }
  if (marks.length > 0) {
    root.normalize();
  }

  const mjxContainers = getTopLevelMjxContainers(root);
  mjxContainers.forEach((el, idx) => {
    el.setAttribute('data-mjx-hl-idx', String(idx));
    el.removeAttribute('data-cbt-hl');
  });
};

const applyHighlightsToElement = (root: HTMLElement, highlights?: QuestionHighlights) => {
  clearHighlightDom(root);
  if (!highlights) return;

  const mjxContainers = getTopLevelMjxContainers(root);
  mjxContainers.forEach((el, idx) => {
    const color = highlights.mjxColors?.[idx];
    if (color) {
      el.setAttribute('data-cbt-hl', color);
    }
  });

  const spans = [...(highlights.textSpans || [])].sort((a, b) => a.start - b.start);
  if (spans.length === 0) return;

  const textNodes = getVisibleTextNodes(root);
  let cursor = 0;

  for (const textNode of textNodes) {
    const len = (textNode.nodeValue || '').length;
    const nodeStart = cursor;
    const nodeEnd = cursor + len;
    cursor = nodeEnd;

    const overlapping = spans.filter((s) => s.end > nodeStart && s.start < nodeEnd);
    if (overlapping.length === 0) continue;

    // Build fragment with plain + highlighted slices so wrapping never breaks surrounding HTML
    const raw = textNode.nodeValue || '';
    const fragment = document.createDocumentFragment();
    let localPos = 0;

    for (const s of overlapping) {
      const sliceStart = Math.max(0, s.start - nodeStart);
      const sliceEnd = Math.min(len, s.end - nodeStart);
      if (sliceEnd <= sliceStart) continue;

      if (sliceStart > localPos) {
        fragment.appendChild(document.createTextNode(raw.slice(localPos, sliceStart)));
      }

      const mark = document.createElement('mark');
      mark.setAttribute('data-cbt-hl', s.color);
      mark.setAttribute('data-hl-start', String(nodeStart + sliceStart));
      mark.setAttribute('data-hl-end', String(nodeStart + sliceEnd));
      mark.textContent = raw.slice(sliceStart, sliceEnd);
      fragment.appendChild(mark);

      localPos = sliceEnd;
    }

    if (localPos < len) {
      fragment.appendChild(document.createTextNode(raw.slice(localPos)));
    }

    textNode.parentNode?.replaceChild(fragment, textNode);
  }
};

interface Point2D {
  x: number;
  y: number;
}

const isPointInRect = (pt: Point2D, rect: DOMRect, pad: number = 2): boolean => {
  return (
    pt.x >= rect.left - pad &&
    pt.x <= rect.right + pad &&
    pt.y >= rect.top - pad &&
    pt.y <= rect.bottom + pad
  );
};

const extractSelectionTargets = (
  root: HTMLElement,
  range: Range,
  dragStart?: Point2D | null,
  dragEnd?: Point2D | null
): { textRanges: Array<{ start: number; end: number }>; mjxIndices: number[] } => {
  const textRanges: Array<{ start: number; end: number }> = [];
  const mjxIndicesSet = new Set<number>();

  if (!range.collapsed) {
    const textNodes = getVisibleTextNodes(root);
    let cursor = 0;
    const nodeRange = document.createRange();

    for (const node of textNodes) {
      const len = (node.nodeValue || '').length;
      nodeRange.selectNodeContents(node);

      const endsAfterStart = range.compareBoundaryPoints(Range.START_TO_END, nodeRange) > 0;
      const startsBeforeEnd = range.compareBoundaryPoints(Range.END_TO_START, nodeRange) < 0;

      if (endsAfterStart && startsBeforeEnd) {
        const localStart = range.startContainer === node ? range.startOffset : 0;
        const localEnd = range.endContainer === node ? range.endOffset : len;
        if (localEnd > localStart) {
          textRanges.push({
            start: cursor + localStart,
            end: cursor + localEnd,
          });
        }
      }

      cursor += len;
    }
  }

  const mjxContainers = getTopLevelMjxContainers(root);
  const mjxRange = document.createRange();
  const hasDragMove =
    !!dragStart &&
    !!dragEnd &&
    Math.hypot(dragEnd.x - dragStart.x, dragEnd.y - dragStart.y) > 4;

  mjxContainers.forEach((mjxEl, idx) => {
    if (!range.collapsed) {
      mjxRange.selectNode(mjxEl);
      const endsAfterStart = range.compareBoundaryPoints(Range.START_TO_END, mjxRange) > 0;
      const startsBeforeEnd = range.compareBoundaryPoints(Range.END_TO_START, mjxRange) < 0;
      if (endsAfterStart && startsBeforeEnd) {
        mjxIndicesSet.add(idx);
        return;
      }
    }

    if (hasDragMove && dragStart && dragEnd) {
      const rect = mjxEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (isPointInRect(dragStart, rect) || isPointInRect(dragEnd, rect)) {
        mjxIndicesSet.add(idx);
        return;
      }

      // Handle collapsed selection when dragging horizontally across one or more MathJax expressions
      if (range.collapsed) {
        const minX = Math.min(dragStart.x, dragEnd.x);
        const maxX = Math.max(dragStart.x, dragEnd.x);
        const minY = Math.min(dragStart.y, dragEnd.y);
        const maxY = Math.max(dragStart.y, dragEnd.y);
        const sameLineBand = rect.bottom >= minY - 4 && rect.top <= maxY + 4;
        const horizontalOverlap = rect.right >= minX && rect.left <= maxX;
        if (sameLineBand && horizontalOverlap) {
          mjxIndicesSet.add(idx);
        }
      }
    }
  });

  return {
    textRanges,
    mjxIndices: Array.from(mjxIndicesSet).sort((a, b) => a - b),
  };
};

const MathJaxComponent: React.FC<MathJaxComponentProps> = ({
  content,
  highlights,
  activeHighlightTool = null,
  onHighlightsChange,
  applySelectionRef,
}) => {
  const contentRef = useRef<HTMLSpanElement>(null);
  const [isReady, setIsReady] = useState(false);
  const latestHighlightsRef = useRef<QuestionHighlights>(highlights || EMPTY_HIGHLIGHTS);
  const dragStartRef = useRef<Point2D | null>(null);
  const dragStartInsideRef = useRef(false);

  latestHighlightsRef.current = highlights || EMPTY_HIGHLIGHTS;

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

  const applyHighlightToolToRange = useCallback(
    (
      tool: HighlightColor | 'erase',
      range: Range,
      dragStart?: Point2D | null,
      dragEnd?: Point2D | null
    ): boolean => {
      const root = contentRef.current;
      if (!root || !onHighlightsChange) return false;

      if (!range.intersectsNode(root) && !dragStart && !dragEnd) {
        return false;
      }

      const { textRanges, mjxIndices } = extractSelectionTargets(root, range, dragStart, dragEnd);
      if (textRanges.length === 0 && mjxIndices.length === 0) {
        return false;
      }

      const current = latestHighlightsRef.current || EMPTY_HIGHLIGHTS;
      const nextColor = tool === 'erase' ? null : tool;
      const nextTextSpans =
        textRanges.length > 0
          ? mergeTextHighlightSpans(current.textSpans, textRanges, nextColor)
          : current.textSpans;

      const nextMjxColors = { ...current.mjxColors };
      for (const idx of mjxIndices) {
        if (nextColor) {
          nextMjxColors[idx] = nextColor;
        } else {
          delete nextMjxColors[idx];
        }
      }

      onHighlightsChange({
        textSpans: nextTextSpans,
        mjxColors: nextMjxColors,
      });
      return true;
    },
    [onHighlightsChange]
  );

  // Expose imperative hook so clicking a color swatch while text is already selected applies immediately
  useEffect(() => {
    if (!applySelectionRef) return;
    applySelectionRef.current = (tool: HighlightColor | 'erase') => {
      const root = contentRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);
      if (range.collapsed || !range.intersectsNode(root)) return false;
      const applied = applyHighlightToolToRange(tool, range, null, null);
      if (applied) {
        sel.removeAllRanges();
      }
      return applied;
    };
    return () => {
      if (applySelectionRef) {
        applySelectionRef.current = null;
      }
    };
  }, [applySelectionRef, applyHighlightToolToRange]);

  const handleMouseDown = (e: React.MouseEvent<HTMLSpanElement>) => {
    if (!onHighlightsChange) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    dragStartInsideRef.current = true;
  };

  const processHighlightPointerUp = useCallback(
    (clientX: number, clientY: number, targetEl: HTMLElement | null) => {
      const root = contentRef.current;
      if (!root || !onHighlightsChange || !activeHighlightTool) {
        dragStartRef.current = null;
        dragStartInsideRef.current = false;
        return;
      }

      const dragStart = dragStartInsideRef.current ? dragStartRef.current : null;
      const dragEnd: Point2D = { x: clientX, y: clientY };
      dragStartRef.current = null;
      dragStartInsideRef.current = false;

      const dragDist = dragStart ? Math.hypot(dragEnd.x - dragStart.x, dragEnd.y - dragStart.y) : 0;
      const sel = window.getSelection();
      const hasNonCollapsedSelection = !!(sel && sel.rangeCount > 0 && !sel.getRangeAt(0).collapsed);

      // 1. Click without drag while stabilo / eraser is active -> toggle/erase clicked formula or highlight mark
      if (!hasNonCollapsedSelection && dragDist <= 4) {
        const clickedMjx = targetEl?.closest('mjx-container') as HTMLElement | null;
        if (clickedMjx && root.contains(clickedMjx)) {
          const mjxList = getTopLevelMjxContainers(root);
          const topMjx = clickedMjx.parentElement?.closest('mjx-container')
            ? (clickedMjx.parentElement.closest('mjx-container') as HTMLElement)
            : clickedMjx;
          const idx = mjxList.indexOf(topMjx);
          if (idx !== -1) {
            const current = latestHighlightsRef.current || EMPTY_HIGHLIGHTS;
            const nextMjxColors = { ...current.mjxColors };
            if (activeHighlightTool === 'erase' || nextMjxColors[idx] === activeHighlightTool) {
              delete nextMjxColors[idx];
            } else {
              nextMjxColors[idx] = activeHighlightTool;
            }
            onHighlightsChange({
              textSpans: current.textSpans,
              mjxColors: nextMjxColors,
            });
            return;
          }
        }

        if (activeHighlightTool === 'erase') {
          const clickedMark = targetEl?.closest('mark[data-cbt-hl]') as HTMLElement | null;
          if (clickedMark && root.contains(clickedMark)) {
            const startAttr = Number(clickedMark.getAttribute('data-hl-start'));
            const endAttr = Number(clickedMark.getAttribute('data-hl-end'));
            if (Number.isFinite(startAttr) && Number.isFinite(endAttr) && endAttr > startAttr) {
              const current = latestHighlightsRef.current || EMPTY_HIGHLIGHTS;
              onHighlightsChange({
                textSpans: mergeTextHighlightSpans(current.textSpans, [{ start: startAttr, end: endAttr }], null),
                mjxColors: current.mjxColors,
              });
            }
          }
        }
        return;
      }

      // 2. Drag selection across text and/or MathJax formulas
      const activeRange =
        sel && sel.rangeCount > 0
          ? sel.getRangeAt(0)
          : (() => {
              const r = document.createRange();
              r.selectNodeContents(root);
              r.collapse(true);
              return r;
            })();

      const applied = applyHighlightToolToRange(activeHighlightTool, activeRange, dragStart, dragEnd);
      if (applied && sel) {
        sel.removeAllRanges();
      }
    },
    [activeHighlightTool, applyHighlightToolToRange, onHighlightsChange]
  );

  useEffect(() => {
    if (!onHighlightsChange || !activeHighlightTool) return;
    const onWindowMouseUp = (ev: MouseEvent) => {
      if (!dragStartInsideRef.current) return;
      processHighlightPointerUp(ev.clientX, ev.clientY, ev.target as HTMLElement | null);
    };
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => {
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, [activeHighlightTool, onHighlightsChange, processHighlightPointerUp]);

  const handleMouseUp = (e: React.MouseEvent<HTMLSpanElement>) => {
    processHighlightPointerUp(e.clientX, e.clientY, e.target as HTMLElement | null);
  };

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

  // 2. Retypeset on content change with typesetClear, cancellation guard, overflow detection, and highlight restoration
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
        applyHighlightsToElement(mathElement, latestHighlightsRef.current);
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

  // 3. Re-apply DOM highlights immediately when highlights state changes without re-running MathJax
  useEffect(() => {
    const mathElement = contentRef.current;
    if (!mathElement || !isReady) return;
    applyHighlightsToElement(mathElement, highlights);
  }, [highlights, isReady]);

  if (!content) return null;

  const toolClass = onHighlightsChange
    ? `cbt-highlightable ${
        activeHighlightTool === 'erase'
          ? 'cbt-stabilo-erase'
          : activeHighlightTool
            ? 'cbt-stabilo-active'
            : ''
      }`
    : '';

  return (
    <span
      ref={contentRef}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      dangerouslySetInnerHTML={{ __html: processedContent }}
      className={`mathjax-content block w-full min-w-0 ${toolClass}`}
    />
  );
};

export default React.memo(MathJaxComponent);