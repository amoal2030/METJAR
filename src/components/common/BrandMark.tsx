import React from 'react';

interface BrandMarkProps {
  size?: number;
}

/**
 * «موقعي الإلكتروني» mark approved by محمد 2026-12-29: a gold-and-ivory
 * storefront awning inside a gold browser window frame, on a charcoal
 * rounded square with a gold edge. No letter ميم. Black, ivory, and gold.
 */
const AWNING_SEGMENTS = [0, 1, 2, 3, 4].map((i) => {
  const topX = 7.2 + i * 4.32;
  const bottomX = 6 + i * 4.8;
  return {
    d: `M${topX} 12.6 L${topX + 4.32} 12.6 L${bottomX + 4.8} 16.6 A2.4 2.3 0 0 1 ${bottomX} 16.6 Z`,
    fill: i % 2 === 0 ? '#C9A227' : '#FAF7F0',
  };
});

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
      <rect x="0.7" y="0.7" width="34.6" height="34.6" rx="8.5" fill="#171512" stroke="#C9A227" strokeWidth="1.4" />
      {/* Browser window */}
      <rect x="7" y="7" width="22" height="22" rx="3.5" stroke="#C9A227" strokeWidth="1.7" />
      <circle cx="10.2" cy="9.8" r="0.95" fill="#C9A227" />
      <circle cx="13.3" cy="9.8" r="0.95" fill="#FAF7F0" />
      <circle cx="16.4" cy="9.8" r="0.95" fill="#C9A227" />
      {/* Storefront awning, empty below it */}
      {AWNING_SEGMENTS.map((segment) => (
        <path key={segment.d} d={segment.d} fill={segment.fill} />
      ))}
    </svg>
  );
};
