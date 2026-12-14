import type { BackgroundConfig } from '../../types/index';

/** A two-stop background, as the editor creates by default. */
export function defaultBackgroundForTests(): BackgroundConfig {
  return {
    type: 'gradient',
    bgType: 'custom',
    stops: [
      { offset: 0, color: '#0a9cff' },
      { offset: 1, color: '#0066d6' },
    ],
    angle: 90,
  };
}
