import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

const BUSINESS_APP_RESTRICTED_PATHS = [
  { name: 'antd', message: 'First-party apps must consume UI through @swhi/system-ui.' },
  { name: 'element-plus', message: 'First-party apps must consume UI through @swhi/system-ui.' },
  { name: 'lucide-react', message: 'First-party apps must consume UI through @swhi/system-ui.' },
  { name: 'sonner', message: 'First-party apps must consume UI through @swhi/system-ui.' },
  { name: 'motion', message: 'First-party apps must consume UI through @swhi/system-ui.' },
  { name: 'framer-motion', message: 'First-party apps must consume UI through @swhi/system-ui.' },
  {
    name: '@swhi/system-ui',
    importNames: ['SearchField', 'GlassSearchField'],
    message: 'Business apps must use SearchInput from @swhi/system-ui (SearchField is deprecated; GlassSearchField is desktop-shell only).',
  },
  {
    name: '@swhi/system-ui/desktop-themes',
    message: 'Desktop shell wallpapers and chrome are exclusive to apps/system to prevent bundling unused theme WebP assets into business apps.',
  },
];

const BUSINESS_APP_RESTRICTED_PATTERNS = [
  {
    group: ['../../*/src/*', '../../../*/src/*', '**/packages/*/src/*', '**/apps/*/src/*'],
    message: 'Cross-package deep src imports are forbidden; use package public exports.',
  },
  {
    group: ['@mui/*', '@tauri-apps/*', '@radix-ui/*', '@animate-ui/*', '@base-ui/*', '@ui-sdk/*', '@dnd-kit/*'],
    message: 'First-party apps must consume UI through @swhi/system-ui, not third-party UI packages.',
  },
  {
    group: ['@swhi/system-ui/patterns/*'],
    message: 'Deep @swhi/system-ui/patterns/* imports are forbidden in business apps; import from root @swhi/system-ui.',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'infra/app-factory/ms-playwright/**',
      // Auto-generated OpenAPI TypeScript definitions
      'packages/api-client/src/generated/**',
      // Verbatim upstream vendor liquid-glass engine & components (validated by scripts/check-liquid-glass.mjs)
      'packages/system-ui/src/vendor/liquid-glass/**',
      // Repo-external App Factory runtime state, tool caches and generated apps
      '.factory-dev/**',
      '.factory-runtime/**',
      '.tools/**',
      // Vendored/read-only template & app distribution copies (not hand-written source)
      'services/app-factory/engineering/templates/**',
      'infra/app-factory/template/**',
      'infra/app-factory/skills/**',
      'infra/app-factory/hidden-tests/**',
      'infra/app-factory/distribution/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.es2022,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../../*/src/*', '../../../*/src/*', '**/packages/*/src/*', '**/apps/*/src/*'],
              message: 'Cross-package deep src imports are forbidden; use package public exports.',
            },
            {
              group: ['antd', '@mui/*', 'element-plus', '@tauri-apps/*'],
              message: 'Forbidden third-party UI/native dependency per ADR-002, ADR-007 & ADR-008.',
            },
          ],
        },
      ],
    },
  },
  // Node scripts and config files
  {
    files: [
      'scripts/**/*.{js,mjs,ts}',
      'packages/*/scripts/**/*.{js,mjs,ts}',
      '*.config.{js,mjs,ts}',
      'apps/*/vite.config.ts',
      'examples/*/vite.config.ts',
    ],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['services/app-factory/**/*.{cjs,js,mjs}', 'tests/**/*.{cjs,js,mjs}'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  // Pure headless packages: no React or DOM libraries
  {
    files: ['packages/system-contracts/src/**/*.ts', 'packages/system-core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'system-contracts and system-core must not depend on React.' },
            { name: 'react-dom', message: 'system-contracts and system-core must not depend on react-dom.' },
            { name: 'zustand', message: 'Use zustand/vanilla in system-core to stay React-free.' },
          ],
          patterns: [
            {
              group: ['@swhi/system-ui', '@swhi/system-sdk', '@swhi/system-runtime', '@tauri-apps/*'],
              message: 'Invalid upward or forbidden dependency from contracts/core.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'DOM globals are forbidden in system-core/contracts.' },
        { name: 'document', message: 'DOM globals are forbidden in system-core/contracts.' },
        { name: 'localStorage', message: 'Browser storage is forbidden in system-core/contracts.' },
        { name: 'sessionStorage', message: 'Browser storage is forbidden in system-core/contracts.' },
      ],
    },
  },
  // Shared OpenAPI client package: framework-agnostic, headless-pure, zero internal workspace deps
  {
    files: ['packages/api-client/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'api-client must be framework-agnostic.' },
            { name: 'react-dom', message: 'api-client must be framework-agnostic.' },
          ],
          patterns: [
            {
              group: ['@swhi/*', '@tauri-apps/*'],
              message: 'api-client must remain a leaf package with zero internal workspace dependencies.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'DOM globals are forbidden in api-client.' },
        { name: 'document', message: 'DOM globals are forbidden in api-client.' },
        { name: 'localStorage', message: 'Browser storage is forbidden in api-client.' },
        { name: 'sessionStorage', message: 'Browser storage is forbidden in api-client.' },
      ],
    },
  },
  // SDK package: framework-agnostic, no Core or UI
  {
    files: ['packages/system-sdk/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'system-sdk must be framework-agnostic.' },
            { name: 'react-dom', message: 'system-sdk must be framework-agnostic.' },
          ],
          patterns: [
            {
              group: ['@swhi/system-core', '@swhi/system-ui', '@swhi/system-runtime', '@tauri-apps/*'],
              message: 'system-sdk may only depend on @swhi/system-contracts.',
            },
          ],
        },
      ],
    },
  },
  // System UI: no Core, SDK, or Runtime
  {
    files: ['packages/system-ui/src/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@swhi/system-core', '@swhi/system-sdk', '@swhi/system-runtime', '@tauri-apps/*'],
              message: 'system-ui must not depend on core, sdk, or runtime.',
            },
          ],
        },
      ],
    },
  },
  // React apps
  {
    files: [
      'apps/system/src/**/*.{ts,tsx}',
      'apps/files/src/**/*.{ts,tsx}',
      'apps/message/src/**/*.{ts,tsx}',
      'apps/production-management/src/**/*.{ts,tsx}',
      'apps/app-factory/src/**/*.{ts,tsx}',
      'apps/dev-diagnostics/src/**/*.{ts,tsx}',
      'examples/sdk-test-app/src/**/*.{ts,tsx}',
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  // SDK Test App strict isolation: only SDK, no system internals
  {
    files: ['examples/sdk-test-app/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@swhi/system-core', '@swhi/system-runtime', '@swhi/system', '../../apps/*'],
              message: 'sdk-test-app must integrate exclusively via @swhi/system-sdk.',
            },
          ],
        },
      ],
    },
  },
  // First-party apps compose @swhi/system-ui. Third-party UI libraries stay inside that package.
  {
    files: ['apps/system/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'antd', message: 'First-party apps must consume UI through @swhi/system-ui.' },
            { name: 'element-plus', message: 'First-party apps must consume UI through @swhi/system-ui.' },
            { name: 'lucide-react', message: 'First-party apps must consume UI through @swhi/system-ui.' },
            { name: 'sonner', message: 'First-party apps must consume UI through @swhi/system-ui.' },
            { name: 'motion', message: 'First-party apps must consume UI through @swhi/system-ui.' },
            { name: 'framer-motion', message: 'First-party apps must consume UI through @swhi/system-ui.' },
            {
              name: '@swhi/system-ui',
              importNames: ['SearchField'],
              message: 'SearchField is deprecated; use SearchInput or GlassSearchField.',
            },
          ],
          patterns: [
            {
              group: ['../../*/src/*', '../../../*/src/*', '**/packages/*/src/*', '**/apps/*/src/*'],
              message: 'Cross-package deep src imports are forbidden; use package public exports.',
            },
            {
              group: ['@mui/*', '@tauri-apps/*', '@radix-ui/*', '@animate-ui/*', '@base-ui/*', '@ui-sdk/*', '@dnd-kit/*'],
              message: 'First-party apps must consume UI through @swhi/system-ui, not third-party UI packages.',
            },
          ],
        },
      ],
    },
  },
  // Business apps: compose @swhi/system-ui root barrel; forbid deep pattern imports, desktop-themes, SearchField, and GlassSearchField.
  {
    files: ['apps/message/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: BUSINESS_APP_RESTRICTED_PATHS,
          patterns: BUSINESS_APP_RESTRICTED_PATTERNS,
        },
      ],
    },
  },
  // Non-chat business apps additionally forbid themed-emoji (90 WebP stickers reserved for apps/message & apps/system).
  {
    files: [
      'apps/files/src/**/*.{ts,tsx}',
      'apps/production-management/src/**/*.{ts,tsx}',
      'apps/app-factory/src/**/*.{ts,tsx}',
      'apps/dev-diagnostics/src/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...BUSINESS_APP_RESTRICTED_PATHS,
            {
              name: '@swhi/system-ui/themed-emoji',
              message: 'Themed chat emoji assets are reserved for apps/message and apps/system.',
            },
          ],
          patterns: BUSINESS_APP_RESTRICTED_PATTERNS,
        },
      ],
    },
  },
  // Platform API: Node backend, no frontend packages
  {
    files: ['services/platform-api/src/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'platform-api must not import React.' },
            { name: 'react-dom', message: 'platform-api must not import react-dom.' },
          ],
          patterns: [
            {
              group: ['@swhi/system-ui', '@swhi/system-core', '@swhi/system-sdk', '@swhi/system-runtime'],
              message: 'platform-api may only import @swhi/system-contracts.',
            },
          ],
        },
      ],
    },
  }
);
