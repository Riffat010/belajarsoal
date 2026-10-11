import React from 'react';

interface AppLogoProps {
    className?: string;
    primaryColor?: string;
    secondaryColor?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({
    className = 'w-16 h-16',
    primaryColor = 'currentColor',
    secondaryColor = 'none'
}) => {
    return (
        <svg
            id="app-logo-svg"
            className={className}
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ color: primaryColor }}
        >
            {/* The outer circle / backdrop if secondary color is supplied */}
            {secondaryColor !== 'none' && (
                <rect x="2" y="2" width="20" height="20" rx="5" fill={secondaryColor} stroke="none" />
            )}
            
            {/* Minimalist Brain & Pencil outline - Material You Compatible Silhouette */}
            {/* Left cerebrum hemisphere (creative, organic waves) */}
            <path
                d="M12 5C10.5 5 9 6 8.5 7.5C8 9 8.5 10 7 11C6 11.5 5.5 12.5 5.5 13.5C5.5 15.5 7 17 9 17C9.5 17 10 16.5 10.5 16.5C11 16.5 11.5 17 12 17"
                strokeWidth="1.6"
            />
            {/* Right cerebrum hemisphere (logical, structured tech nodes or clean geo-lines) */}
            <path
                d="M12 5C13.5 5 15 6 15.5 7.5C16 9 15.5 10 17 11C18 11.5 18.5 12.5 18.5 13.5C18.5 15.5 17 17 15 17C14.5 17 14 16.5 13.5 16.5C13 16.5 12.5 17 12 17"
                strokeWidth="1.6"
            />
            {/* Pencil/Sprout running down the middle divider */}
            <path
                d="M12 5V14"
                strokeWidth="1.8"
                strokeDasharray="1 1"
            />
            {/* Laptop/Education/Cap base silhouette */}
            <path
                d="M9 19.5H15M10.5 21H13.5"
                strokeWidth="1.5"
            />
            {/* Sparkle energy elements on the sides (represented as micro stars or dots) */}
            <circle cx="7" cy="6" r="0.5" fill="currentColor" stroke="none" />
            <circle cx="17" cy="6" r="0.5" fill="currentColor" stroke="none" />
            <circle cx="4" cy="11" r="0.5" fill="currentColor" stroke="none" />
            <circle cx="20" cy="11" r="0.5" fill="currentColor" stroke="none" />
        </svg>
    );
};

export default AppLogo;
