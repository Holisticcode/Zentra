// Colours for light and dark mode. The accent is the company's own brand colour from Zentra (Config → Company),
// so every company's app looks like theirs. Everything else is a calm, cool neutral set that lets it stand out.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

export const DEFAULT_BRAND = '#5B47E0';

const base = {
  light: {
    bg: '#F3F4F9', surface: '#FFFFFF', surface2: '#ECEEF5', line: '#E2E5EE',
    ink: '#0E1124', ink2: '#4B5168', ink3: '#8A90A6',
    ok: '#12A26B', warn: '#E58A0B', danger: '#E5484D', info: '#0B84D8',
    shadow: 'rgba(17, 22, 52, 0.08)',
  },
  dark: {
    bg: '#090B14', surface: '#131628', surface2: '#1B1F35', line: '#252A44',
    ink: '#F1F2F8', ink2: '#B4B8CC', ink3: '#7A7F96',
    ok: '#2CC48A', warn: '#F5A524', danger: '#FF6369', info: '#3BA4F0',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
};

export type Colors = (typeof base)['light'] & { brand: string; brandSoft: string; brandInk: string; onBrand: string };
type Theme = { c: Colors; dark: boolean };
const Ctx = createContext<Theme>({ c: { ...base.light, brand: DEFAULT_BRAND, brandSoft: '#ECE9FC', brandInk: DEFAULT_BRAND, onBrand: '#fff' }, dark: false });

/** Mixes a hex colour with white (amount > 0) or black (amount < 0). */
export function mix(hex: string, amount: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount)));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
}
/** Same colour with transparency, for soft backgrounds. */
export const alpha = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
const luminance = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function ThemeProvider({ brand, children }: { brand?: string | null; children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  const value = useMemo<Theme>(() => {
    const b = /^#[0-9a-f]{6}$/i.test(brand ?? '') ? brand! : DEFAULT_BRAND;
    const p = dark ? base.dark : base.light;
    // Keep the accent readable on the background: lighten it in dark mode if it's very dark.
    const accent = dark && luminance(b) < 0.08 ? mix(b, 0.35) : b;
    return {
      dark,
      c: { ...p, brand: accent, brandSoft: dark ? alpha(accent, 0.18) : mix(accent, 0.88), brandInk: dark ? mix(accent, 0.45) : mix(accent, -0.15), onBrand: luminance(accent) > 0.55 ? '#0E1124' : '#FFFFFF' },
    };
  }, [brand, dark]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
