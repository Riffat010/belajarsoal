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
        <div className={`w-full overflow-x-auto overflow-y-hidden py-2.5 ${className}`}>
            <table className="min-w-[280px] max-w-full border-collapse mx-auto text-xs sm:text-sm rounded-2xl overflow-hidden shadow-[0_2px_12px_rgba(69,82,48,0.05)] bg-[#F4F4E6] dark:bg-[#12544F]">
                {headerRow.length > 0 && (
                    <thead className="bg-[#E5E7D3] dark:bg-[#092328]/70">
                        <tr>
                            {headerRow.map((cell, colIdx) => (
                                <th
                                    key={colIdx}
                                    className={`border border-[#9BA685]/25 dark:border-[#2A835F]/25 px-3.5 py-2.5 font-bold text-[#455230] dark:text-[#EAF5EC] ${getAlignClass(colIdx)}`}
                                >
                                    <MathJaxComponent content={cell} />
                                </th>
                            ))}
                        </tr>
                    </thead>
                )}
                <tbody className="divide-y divide-[#9BA685]/20 dark:divide-[#2A835F]/20">
                    {bodyRows.map((row, rowIdx) => (
                        <tr 
                            key={rowIdx} 
                            className={rowIdx % 2 === 1 ? 'bg-[#EBEBD8]/65 dark:bg-[#092328]/35 hover:bg-[#637545]/10 dark:hover:bg-[#2A835F]/25 transition-colors' : 'bg-[#F4F4E6] dark:bg-[#12544F] hover:bg-[#637545]/10 dark:hover:bg-[#2A835F]/25 transition-colors'}
                        >
                            {row.map((cell, colIdx) => (
                                <td
                                    key={colIdx}
                                    className={`border border-[#9BA685]/20 dark:border-[#2A835F]/20 px-3.5 py-2.5 text-[#455230] dark:text-[#EAF5EC] ${getAlignClass(colIdx)}`}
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
