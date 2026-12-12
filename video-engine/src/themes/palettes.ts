import type { ThemeId } from '../schema/timeline';

export interface ThemePalette {
  id: ThemeId;
  primary: string;
  secondary: string;
  accent: string;
  cream: string;
  navy: string;
  textDark: string;
  textLight: string;
  warmGlow: string;
  sparkleColors: [string, string, string];
  waveColors: [string, string, string];
  barColors: [string, string, string];
  airmailColors: [string, string];
}

export const PALETTES: Record<ThemeId, ThemePalette> = {
  'blue-letter': {
    id: 'blue-letter',
    primary: '#1B49C8',
    secondary: '#7CC8F8',
    accent: '#FF7A5C',
    cream: '#FAF7F0',
    navy: '#162C5B',
    textDark: '#1E2A4A',
    textLight: '#FFFFFF',
    warmGlow: '#FFD993',
    sparkleColors: ['#FFFFFF', '#7CC8F8', '#FF8E72'],
    waveColors: ['#1B49C8', '#7CC8F8', '#FAF7F0'],
    barColors: ['#1B49C8', '#7CC8F8', '#FF9F84'],
    airmailColors: ['#E0635A', '#3B6FD8'],
  },
  'warm-retreat': {
    id: 'warm-retreat',
    primary: '#D9822B',
    secondary: '#EFC98E',
    accent: '#5C8D76',
    cream: '#FBF6EE',
    navy: '#2B3548',
    textDark: '#2E2A24',
    textLight: '#FFFDF8',
    warmGlow: '#FFE1A8',
    sparkleColors: ['#FFFDF8', '#F2C572', '#8BBFA6'],
    waveColors: ['#D9822B', '#EFC98E', '#FBF6EE'],
    barColors: ['#D9822B', '#5C8D76', '#F4D19B'],
    airmailColors: ['#D9822B', '#5C8D76'],
  },
  'sunny-travel': {
    id: 'sunny-travel',
    primary: '#1C7ED6',
    secondary: '#4ECDC4',
    accent: '#FF8E72',
    cream: '#FAF9F5',
    navy: '#153250',
    textDark: '#17304A',
    textLight: '#FFFFFF',
    warmGlow: '#FFE29A',
    sparkleColors: ['#FFFFFF', '#74E3DA', '#FF9F87'],
    waveColors: ['#1C7ED6', '#4ECDC4', '#FAF9F5'],
    barColors: ['#1C7ED6', '#4ECDC4', '#FF8E72'],
    airmailColors: ['#FF8E72', '#1C7ED6'],
  },
  'autumn-memory': {
    id: 'autumn-memory',
    primary: '#C65D3B',
    secondary: '#E2A84B',
    accent: '#63785B',
    cream: '#F7F1E5',
    navy: '#2E3830',
    textDark: '#332820',
    textLight: '#FFFDF8',
    warmGlow: '#F5C478',
    sparkleColors: ['#FFFDF8', '#E2A84B', '#D97B58'],
    waveColors: ['#C65D3B', '#E2A84B', '#F7F1E5'],
    barColors: ['#C65D3B', '#E2A84B', '#63785B'],
    airmailColors: ['#C65D3B', '#63785B'],
  },
};

export function getPalette(theme: ThemeId): ThemePalette {
  return PALETTES[theme] ?? PALETTES['blue-letter'];
}
