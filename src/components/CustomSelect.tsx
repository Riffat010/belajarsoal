import React, { useState, useRef, useEffect } from 'react';

interface CustomSelectProps {
    options: string[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}

const CustomSelect: React.FC<CustomSelectProps> = ({ options, value, onChange, placeholder = "Select an option" }) => {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleOutsideClick = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, []);

    const handleSelect = (option: string) => {
        onChange(option);
        setIsOpen(false);
    };

    return (
        <div className="relative" ref={containerRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="w-full px-4 py-3 bg-[#E5E7D3]/75 dark:bg-[#161A11]/75 border-2 border-transparent rounded-2xl text-left focus:outline-none focus:ring-2 focus:ring-[#637545]/50 dark:focus:ring-[#7B8E5C]/60 focus:border-transparent transition-colors flex justify-between items-center"
            >
                <span className={value ? 'text-[#455230] dark:text-[#D6DEC5]' : 'text-[#637545]/60 dark:text-[#D6DEC5]/45'}>
                    {value || placeholder}
                </span>
                <svg className={`h-5 w-5 text-[#637545] dark:text-[#7B8E5C] transition-transform duration-200 ${isOpen ? 'transform rotate-180' : ''}`} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
            </button>
            {isOpen && (
                <div className="custom-select-options absolute z-10 mt-1 w-full bg-[#F4F4E6] dark:bg-[#252D1C] shadow-lg rounded-2xl max-h-60 overflow-auto animate-fade-in">
                    {options.map((option) => (
                        <div
                            key={option}
                            onClick={() => handleSelect(option)}
                            className="px-4 py-2.5 text-[#455230] dark:text-[#D6DEC5] hover:bg-[#E5E7D3] dark:hover:bg-[#7B8E5C]/30 cursor-pointer transition-colors"
                        >
                            {option}
                        </div>
                    ))}
                </div>
            )}
             {/* Hidden input to satisfy `required` attribute on the form */}
             <input type="text" value={value} required readOnly className="opacity-0 absolute w-0 h-0" style={{top: "-9999px", left: "-9999px"}} />
        </div>
    );
};

export default CustomSelect;