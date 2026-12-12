import React from 'react';

interface BrandMarkProps {
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 32 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="9" fill="#10243A" />
      <path
        d="M9 24.5V12.5L14.5 18L18 13.5L21.5 18L27 12.5V24.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9 27.5H27" stroke="#08C99B" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="18" cy="9.5" r="2" fill="#1764FF" />
    </svg>
  );
};
