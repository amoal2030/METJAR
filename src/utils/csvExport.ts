/**
 * Exports tabular data to UTF-8 BOM CSV for full Arabic & Excel compatibility.
 * Cells that a spreadsheet could interpret as a formula (=, +, -, @,
 * tab/CR prefixes, including after spaces) are neutralized with a
 * leading apostrophe so customer/product names can never execute.
 */
export function buildCsv(headers: string[], rows: (string | number)[][]): string {
  const escapeCell = (value: string | number) => {
    let str = String(value ?? '');
    if (/^[\s]*[=+\-@\t\r]/.test(str)) str = `'${str}`;
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return (
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((row) => row.map(escapeCell).join(','))].join('\n')
  );
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const blob = new Blob([buildCsv(headers, rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
