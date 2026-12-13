import type { CustomPaletteOverride, ThemeId } from '../schema/timeline';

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
  'cinema-teal': {
    id: 'cinema-teal',
    primary: '#0E4D5C',
    secondary: '#E09F5A',
    accent: '#D86C4A',
    cream: '#121820',
    navy: '#0A1016',
    textDark: '#F2EDE4',
    textLight: '#FFFDF8',
    warmGlow: '#F0B673',
    sparkleColors: ['#FFFDF8', '#E09F5A', '#7AB8C7'],
    waveColors: ['#0E4D5C', '#E09F5A', '#1B2A36'],
    barColors: ['#E09F5A', '#0E4D5C', '#D86C4A'],
    airmailColors: ['#E09F5A', '#0E4D5C'],
  },
  'film-kodak': {
    id: 'film-kodak',
    primary: '#B85428',
    secondary: '#E6B24A',
    accent: '#4F6D5A',
    cream: '#F4ECDD',
    navy: '#211B17',
    textDark: '#2A211B',
    textLight: '#FDF8EE',
    warmGlow: '#F6CA70',
    sparkleColors: ['#FDF8EE', '#E6B24A', '#D97B48'],
    waveColors: ['#B85428', '#E6B24A', '#F4ECDD'],
    barColors: ['#E6B24A', '#B85428', '#4F6D5A'],
    airmailColors: ['#B85428', '#4F6D5A'],
  },
  'neon-pulse': {
    id: 'neon-pulse',
    primary: '#6D28D9',
    secondary: '#06B6D4',
    accent: '#EC4899',
    cream: '#0D0B18',
    navy: '#06050D',
    textDark: '#F5F3FF',
    textLight: '#FFFFFF',
    warmGlow: '#F472B6',
    sparkleColors: ['#22D3EE', '#F472B6', '#A78BFA'],
    waveColors: ['#6D28D9', '#06B6D4', '#EC4899'],
    barColors: ['#22D3EE', '#EC4899', '#A78BFA'],
    airmailColors: ['#EC4899', '#06B6D4'],
  },
  'editorial-mono': {
    id: 'editorial-mono',
    primary: '#1E1E1E',
    secondary: '#A39B8F',
    accent: '#B8432F',
    cream: '#F7F5F0',
    navy: '#141414',
    textDark: '#171717',
    textLight: '#FAF9F6',
    warmGlow: '#DDD6C8',
    sparkleColors: ['#171717', '#B8432F', '#A39B8F'],
    waveColors: ['#1E1E1E', '#A39B8F', '#F7F5F0'],
    barColors: ['#1E1E1E', '#B8432F', '#8D8478'],
    airmailColors: ['#B8432F', '#1E1E1E'],
  },
  'city-night': {
    id: 'city-night',
    primary: '#1E3A8A',
    secondary: '#38BDF8',
    accent: '#F43F5E',
    cream: '#0B1120',
    navy: '#050814',
    textDark: '#E2E8F0',
    textLight: '#FFFFFF',
    warmGlow: '#FB7185',
    sparkleColors: ['#38BDF8', '#FB7185', '#A5B4FC'],
    waveColors: ['#1E3A8A', '#38BDF8', '#0B1120'],
    barColors: ['#38BDF8', '#F43F5E', '#818CF8'],
    airmailColors: ['#F43F5E', '#38BDF8'],
  },
  'minimal-sand': {
    id: 'minimal-sand',
    primary: '#7D6A58',
    secondary: '#D6C7B2',
    accent: '#4E5D52',
    cream: '#FAF8F5',
    navy: '#2C2620',
    textDark: '#2E2822',
    textLight: '#FFFFFF',
    warmGlow: '#E8DAC6',
    sparkleColors: ['#7D6A58', '#D6C7B2', '#4E5D52'],
    waveColors: ['#7D6A58', '#D6C7B2', '#FAF8F5'],
    barColors: ['#7D6A58', '#4E5D52', '#C4B39D'],
    airmailColors: ['#7D6A58', '#4E5D52'],
  },
  'pastel-wes': {
    id: 'pastel-wes',
    primary: '#D97B8C',
    secondary: '#86BBD8',
    accent: '#E3B261',
    cream: '#FBF2EB',
    navy: '#3B3447',
    textDark: '#3A2E39',
    textLight: '#FFFDF9',
    warmGlow: '#F7D08A',
    sparkleColors: ['#FFFFFF', '#F7D08A', '#86BBD8'],
    waveColors: ['#D97B8C', '#86BBD8', '#FBF2EB'],
    barColors: ['#D97B8C', '#E3B261', '#86BBD8'],
    airmailColors: ['#D97B8C', '#86BBD8'],
  },
  'vivid-adventure': {
    id: 'vivid-adventure',
    primary: '#FF5A36',
    secondary: '#2563EB',
    accent: '#10B981',
    cream: '#F8FAFC',
    navy: '#0F172A',
    textDark: '#0F172A',
    textLight: '#FFFFFF',
    warmGlow: '#FBBF24',
    sparkleColors: ['#FF5A36', '#FBBF24', '#38BDF8'],
    waveColors: ['#FF5A36', '#2563EB', '#10B981'],
    barColors: ['#FF5A36', '#10B981', '#2563EB'],
    airmailColors: ['#FF5A36', '#2563EB'],
  },
};

export function getPalette(theme: ThemeId | string): ThemePalette {
  return (PALETTES as Record<string, ThemePalette>)[theme] ?? PALETTES['blue-letter'];
}

export function resolvePalette(
  theme: ThemeId | string,
  custom?: CustomPaletteOverride
): ThemePalette {
  const base = getPalette(theme);
  if (!custom) {
    return base;
  }
  return {
    id: base.id,
    primary: custom.primary ?? base.primary,
    secondary: custom.secondary ?? base.secondary,
    accent: custom.accent ?? base.accent,
    cream: custom.cream ?? base.cream,
    navy: custom.navy ?? base.navy,
    textDark: custom.textDark ?? base.textDark,
    textLight: custom.textLight ?? base.textLight,
    warmGlow: custom.warmGlow ?? base.warmGlow,
    sparkleColors: custom.sparkleColors ?? base.sparkleColors,
    waveColors: custom.waveColors ?? base.waveColors,
    barColors: custom.barColors ?? base.barColors,
    airmailColors: custom.airmailColors ?? base.airmailColors,
  };
}

