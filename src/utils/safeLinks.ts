/** Safe tel:/mailto: hrefs from organization/customer input. */
export function safeTelHref(phone: string | null | undefined): string | undefined {
  const clean = (phone ?? '').replace(/[\s()-]/g, '');
  return /^\+?\d{7,15}$/.test(clean) ? `tel:${clean}` : undefined;
}

export function safeMailtoHref(email: string | null | undefined): string | undefined {
  const clean = (email ?? '').trim();
  return /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(clean)
    ? `mailto:${encodeURIComponent(clean)}`
    : undefined;
}
