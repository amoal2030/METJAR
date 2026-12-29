import { StoreThemePalette } from '../types/metjar';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function luminance({ r, g, b }: RgbColor): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function saturation({ r, g, b }: RgbColor): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === min) return 0;
  const l = (max + min) / 2;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

function colorDistance(a: RgbColor, b: RgbColor): number {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

function darken(c: RgbColor, factor: number): RgbColor {
  return { r: c.r * (1 - factor), g: c.g * (1 - factor), b: c.b * (1 - factor) };
}

function lighten(c: RgbColor, factor: number): RgbColor {
  return {
    r: c.r + (255 - c.r) * factor,
    g: c.g + (255 - c.g) * factor,
    b: c.b + (255 - c.b) * factor,
  };
}

/**
 * Extracts dominant brand colors from an uploaded logo image without altering the original file.
 * Returns 3 harmonious palette proposals for the merchant to accept, cycle, or tweak manually.
 */
export async function extractPalettesFromLogo(imageDataUrl: string): Promise<StoreThemePalette[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 64;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(getFallbackPalettes());
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets = new Map<string, { color: RgbColor; count: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 140) continue; // skip transparent pixels
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // Quantize to 24-step grid
          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          const existing = buckets.get(key);
          if (existing) {
            existing.count += 1;
          } else {
            buckets.set(key, { color: { r: qr, g: qg, b: qb }, count: 1 });
          }
        }

        const sorted = Array.from(buckets.values())
          .filter((item) => {
            const lum = luminance(item.color);
            return lum > 0.06 && lum < 0.94;
          })
          .sort((a, b) => {
            const scoreA = a.count * (1 + saturation(a.color) * 2);
            const scoreB = b.count * (1 + saturation(b.color) * 2);
            return scoreB - scoreA;
          });

        const distinct: RgbColor[] = [];
        for (const candidate of sorted) {
          if (distinct.every((c) => colorDistance(c, candidate.color) > 48)) {
            distinct.push(candidate.color);
          }
          if (distinct.length >= 4) break;
        }

        if (distinct.length === 0) {
          resolve(getFallbackPalettes());
          return;
        }

        const c1 = distinct[0];
        const c2 = distinct[1] ?? darken(c1, 0.45);
        const c3 = distinct[2] ?? lighten(c1, 0.25);

        const primaryDark = luminance(c2) < luminance(c1) ? c2 : darken(c1, 0.55);
        const accentBright = saturation(c1) >= saturation(c2) ? c1 : c2;

        const proposal1: StoreThemePalette = {
          primary: rgbToHex(primaryDark),
          secondary: rgbToHex(accentBright),
          accent: rgbToHex(c3),
          surface: '#FAF7F0',
          acceptedFromLogo: false,
        };

        const proposal2: StoreThemePalette = {
          primary: rgbToHex(c1),
          secondary: rgbToHex(c2),
          accent: '#C9A227',
          surface: '#FAF7F0',
          acceptedFromLogo: false,
        };

        const proposal3: StoreThemePalette = {
          primary: '#171512',
          secondary: rgbToHex(accentBright),
          accent: rgbToHex(lighten(accentBright, 0.2)),
          surface: '#FFFFFF',
          acceptedFromLogo: false,
        };

        resolve([proposal1, proposal2, proposal3]);
      } catch {
        resolve(getFallbackPalettes());
      }
    };
    img.onerror = () => resolve(getFallbackPalettes());
    img.src = imageDataUrl;
  });
}

function getFallbackPalettes(): StoreThemePalette[] {
  return [
    {
      // موقعي الإلكتروني identity: black / white / gold
      primary: '#171512',
      secondary: '#8A6508',
      accent: '#C9A227',
      surface: '#FAF7F0',
      acceptedFromLogo: false,
    },
    {
      primary: '#8A6508',
      secondary: '#171512',
      accent: '#C9A227',
      surface: '#FFFFFF',
      acceptedFromLogo: false,
    },
    {
      primary: '#24211C',
      secondary: '#8A6508',
      accent: '#C9A227',
      surface: '#FAF7F0',
      acceptedFromLogo: false,
    },
  ];
}
