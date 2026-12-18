import { createTheme } from '@mantine/core';

export const siteTheme = createTheme({
  fontFamily: "'Manrope', system-ui, sans-serif",
  headings: {
    fontFamily: "'Manrope', system-ui, sans-serif",
    fontWeight: '600',
  },
  primaryColor: 'gold',
  primaryShade: { light: 8, dark: 4 },
  defaultRadius: 'lg',
  respectReducedMotion: true,
  colors: {
    gold: ['#fffbea', '#fff3c4', '#ffe89e', '#f8da76', '#eec643', '#dbb735', '#bd9b24', '#987b14', '#725800', '#564200'],
    dark: ['#f4f4f3', '#d0d1d2', '#a4a5a6', '#7f8184', '#5a5c60', '#383a3e', '#2c2d2f', '#262729', '#222325', '#18191b'],
  },
});

// Один набор токенов для всех компонентов; AMOLED остаётся вариантом тёмной темы.
const schemeVariables = {
  '--mantine-color-body': 'var(--site-bg)',
  '--mantine-color-text': 'var(--site-text)',
  '--mantine-color-dimmed': 'var(--site-muted)',
  '--mantine-color-default': 'var(--site-surface)',
  '--mantine-color-default-hover': 'color-mix(in srgb, var(--site-text) 8%, var(--site-surface))',
  '--mantine-color-default-color': 'var(--site-text)',
  '--mantine-color-default-border': 'var(--site-border)',
  '--mantine-color-gold-text': 'var(--site-accent)',
  '--mantine-color-gold-light': 'color-mix(in srgb, var(--site-accent) 14%, var(--site-surface))',
  '--mantine-color-gold-light-hover': 'color-mix(in srgb, var(--site-accent) 20%, var(--site-surface))',
  '--mantine-color-gold-light-color': 'var(--site-accent)',
  '--mantine-color-gold-outline': 'var(--site-accent)',
};

export const siteCssVariables = () => ({
  variables: {},
  light: schemeVariables,
  dark: schemeVariables,
});
