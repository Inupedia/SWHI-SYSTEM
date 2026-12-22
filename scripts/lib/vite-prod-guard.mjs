import path from 'node:path';

const DEFAULT_FORBIDDEN_PATTERNS = [
  /(?:^|\/)src\/(?:mocks|fixtures|__mocks__)\//,
  /(?:^|\/)src\/features\/ComponentShowcase\.tsx$/,
];

/**
 * Vite/Rollup build-time guard that fails `vite build` (production mode) if any
 * mock/fixture/showcase source file enters the production bundle graph.
 */
export function createProdMockGuardPlugin(options = {}) {
  const extraPatterns = options.extraForbiddenPatterns ?? [];
  const patterns = [...DEFAULT_FORBIDDEN_PATTERNS, ...extraPatterns];
  let isProdBuild = false;

  return {
    name: 'swhi-prod-mock-guard',
    enforce: 'pre',
    configResolved(config) {
      isProdBuild = config.command === 'build' && config.mode === 'production';
    },
    load(id) {
      if (!isProdBuild) return null;
      const cleanId = id.split(/[?#]/, 1)[0].split(path.sep).join('/');
      for (const re of patterns) {
        if (re.test(cleanId)) {
          this.error(
            `[swhi-prod-mock-guard] Production build must not bundle dev/test fixture module: ${cleanId}`
          );
        }
      }
      return null;
    },
  };
}
