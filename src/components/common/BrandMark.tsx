import React from 'react';

interface BrandMarkProps {
  size?: number;
}

/**
 * «موقعي الإلكتروني» mark (محمد 2026-12-29, replacing the old crown):
 * a gold browser window — a website — holding a white Arabic ميم whose
 * tail drops like a storefront door line. Black, white, and gold.
 */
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
      <rect width="36" height="36" rx="9" fill="#171512" />
      {/* Browser window */}
      <rect x="7" y="7.5" width="22" height="21" rx="3.5" stroke="#C9A227" strokeWidth="2" />
      <path d="M7 12.5H29" stroke="#C9A227" strokeWidth="2" />
      <circle cx="10.2" cy="10" r="1" fill="#C9A227" />
      <circle cx="13.4" cy="10" r="1" fill="#FAF7F0" />
      {/* ميم: loop + descending tail */}
      <circle cx="18" cy="19" r="3.4" stroke="#FFFFFF" strokeWidth="2.3" />
      <path
        d="M18 22.4V26.2"
        stroke="#FFFFFF"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
};
