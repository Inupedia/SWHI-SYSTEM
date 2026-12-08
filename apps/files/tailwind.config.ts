import type { Config } from 'tailwindcss';
import swhiPreset from '../../packages/system-ui/tailwind.preset.js';

const config: Config = {
  presets: [swhiPreset as Partial<Config>],
  content: [
    './index.html',
    './src/**/*.{ts,tsx}',
    '../../packages/system-ui/src/**/*.{ts,tsx}',
  ],
  plugins: [],
};

export default config;
