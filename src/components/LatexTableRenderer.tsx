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
        <div className={`w-full overflow-x-auto overflow-y-hidden py-2 ${className}`}>
            <div className="inline-block min-w-full align-middle">
                <div className="overflow-hidden rounded-[14px] border border-[#455230]/12 dark:border-[#D6DEC5]/12 bg-[#F4F4E6] dark:bg-[#252D1C]">
                    <table className="min-w-full border-collapse text-xs sm:text-sm tabular-nums">
                        {headerRow.length > 0 && (
                            <thead className="bg-[#E5E7D3]/85 dark:bg-[#161A11]/75 border-b border-[#455230]/12 dark:border-[#D6DEC5]/12">
                                <tr>
                                    {headerRow.map((cell, colIdx) => (
                                        <th
                                            key={colIdx}
                                            className={`border-r last:border-r-0 border-[#455230]/10 dark:border-[#D6DEC5]/10 px-3.5 py-2.5 font-semibold text-[#455230] dark:text-[#D6DEC5] ${getAlignClass(
                                                colIdx
                                            )}`}
                                        >
                                            <MathJaxComponent content={cell} />
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                        )}
                        <tbody className="divide-y divide-[#455230]/10 dark:divide-[#D6DEC5]/10">
                            {bodyRows.map((row, rowIdx) => (
                                <tr
                                    key={rowIdx}
                                    className={
                                        rowIdx % 2 === 1
                                            ? 'bg-[#EBEBD8]/50 dark:bg-[#161A11]/40 hover:bg-[#637545]/8 dark:hover:bg-[#7B8E5C]/15 transition-colors duration-150'
                                            : 'bg-[#F4F4E6] dark:bg-[#252D1C] hover:bg-[#637545]/8 dark:hover:bg-[#7B8E5C]/15 transition-colors duration-150'
                                    }
                                >
                                    {row.map((cell, colIdx) => (
                                        <td
                                            key={colIdx}
                                            className={`border-r last:border-r-0 border-[#455230]/10 dark:border-[#D6DEC5]/10 px-3.5 py-2.5 text-[#455230] dark:text-[#D6DEC5] ${getAlignClass(
                                                colIdx
                                            )}`}
                                        >
                                            <MathJaxComponent content={cell} />
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default React.memo(LatexTableRenderer);
