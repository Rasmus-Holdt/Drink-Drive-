export const colors = {
  bg: '#07080A',
  bgRaised: '#0C0E11',
  surface: '#121418',
  surface2: '#191C21',
  surface3: '#22262C',
  border: '#24282F',
  borderStrong: '#343A43',
  lime: '#C6FF3D',
  limeSoft: '#A6E022',
  limeGlow: 'rgba(198,255,61,0.16)',
  limeTint: 'rgba(198,255,61,0.08)',
  onLime: '#0A0C06',
  text: '#FFFFFF',
  textMuted: '#A3A9B2',
  textFaint: '#626973',
  danger: '#FF5A60',
  dangerTint: 'rgba(255,90,96,0.12)',
  amber: '#FFB547',
  amberTint: 'rgba(255,181,71,0.12)',
  sky: '#5AC8FA',
  gold: '#FFD84D',
  silver: '#D6DCE4',
  bronze: '#E09A5B',
} as const;

export const fonts = {
  display: 'Unbounded_800ExtraBold',
  displaySemi: 'Unbounded_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
  mono: 'JetBrainsMono_700Bold',
  monoRegular: 'JetBrainsMono_500Medium',
} as const;

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Player avatar palette — chosen to stay legible on charcoal. */
export const avatarColors = [
  '#C6FF3D',
  '#5AC8FA',
  '#FF7AB6',
  '#FFB547',
  '#9C8CFF',
  '#4DE0B5',
  '#FF6B5A',
  '#F2F2F2',
] as const;
