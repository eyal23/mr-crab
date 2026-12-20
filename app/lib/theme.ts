import { useColorScheme } from 'react-native';

const light = {
  bg: '#F7F5F2',
  card: '#FFFFFF',
  text: '#1C1D21',
  textDim: '#6B6F78',
  textFaint: '#A0A4AC',
  border: '#E6E2DC',
  accent: '#EF5B47', // Money Manager's coral
  accentSoft: '#FDE9E5',
  income: '#2F6FED',
  expense: '#E5484D',
  ok: '#2E9E6A',
  warn: '#E2A400',
  chip: '#F0EDE8',
};
const dark: typeof light = {
  bg: '#111214',
  card: '#1B1C1F',
  text: '#F1F1F3',
  textDim: '#A4A7AE',
  textFaint: '#6D7079',
  border: '#2A2C30',
  accent: '#FF6E5A',
  accentSoft: '#3A211D',
  income: '#6B9BFF',
  expense: '#FF6B6E',
  ok: '#4CC38A',
  warn: '#F5C542',
  chip: '#26282C',
};
export type Palette = typeof light;

export function useC(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}
export const isDarkScheme = (s: string | null | undefined) => s === 'dark';
