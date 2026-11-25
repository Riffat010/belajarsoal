import React, { useMemo } from 'react';
import MathJaxComponent from './MathJaxComponent';
import { parseLatexTable } from '../utils/mathUtils';

interface LatexTableRendererProps {
    latexCode: string;
    className?: string;
}

const LatexTableRenderer: React.FC<LatexTableRendererProps> = ({ latexCode, className = '' }) => {
    const parsed = useMemo(() => {
        if (!latexCode || typeof latexCode !== 'string') return null;
        return parseLatexTable(latexCode);
    }, [latexCode]);

    if (!parsed || parsed.rows.length === 0) {
        // Fallback for math arrays or other custom LaTeX math table formats
        return (
            <div className={`overflow-x-auto py-2 flex justify-center text-center ${className}`}>
                <div className="max-w-full mathjax-table text-xs sm:text-sm">
                    <MathJaxComponent content={latexCode.startsWith('$$') ? latexCode : `$$ ${latexCode} $$`} />
                </div>
            </div>
        );
    }

    const { alignments, rows } = parsed;
    const headerRow = rows[0] || [];
    const bodyRows = rows.slice(1);

    const getAlignClass = (idx: number) => {
        const align = alignments[idx] || 'center';
        if (align === 'left') return 'text-left';
        if (align === 'right') return 'text-right';
        return 'text-center';
    };

    return (
        <div className={`w-full overflow-x-auto py-2.5 flex justify-center ${className}`}>
            <table className="min-w-[280px] max-w-full border-collapse border border-slate-300 dark:border-slate-600 mx-auto text-xs sm:text-sm rounded-xl overflow-hidden shadow-sm bg-white dark:bg-slate-800">
                {headerRow.length > 0 && (
                    <thead className="bg-slate-100 dark:bg-slate-700/80 border-b-2 border-slate-300 dark:border-slate-600">
                        <tr>
                            {headerRow.map((cell, colIdx) => (
                                <th
                                    key={colIdx}
                                    className={`border border-slate-300 dark:border-slate-600 px-3.5 py-2 font-bold text-slate-800 dark:text-slate-100 ${getAlignClass(colIdx)}`}
                                >
                                    <MathJaxComponent content={cell} />
                                </th>
                            ))}
                        </tr>
                    </thead>
                )}
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                    {bodyRows.map((row, rowIdx) => (
                        <tr 
                            key={rowIdx} 
                            className={rowIdx % 2 === 1 ? 'bg-slate-50/70 dark:bg-slate-900/40 hover:bg-blue-50/40 dark:hover:bg-slate-700/40 transition-colors' : 'bg-white dark:bg-slate-800 hover:bg-blue-50/40 dark:hover:bg-slate-700/40 transition-colors'}
                        >
                            {row.map((cell, colIdx) => (
                                <td
                                    key={colIdx}
                                    className={`border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-slate-700 dark:text-slate-200 ${getAlignClass(colIdx)}`}
                                >
                                    <MathJaxComponent content={cell} />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default React.memo(LatexTableRenderer);
