import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import boundaries from 'eslint-plugin-boundaries'

// Layer elements from CLAUDE.md section 4, matched by folder. The first matching
// descriptor wins, so narrow folders come before the broad ones they overlap.
// Parentheses in route-group folders are escaped because micromatch reads them
// as glob groups.
const elements = [
  // Payload generates /admin and /api; these routes must import the Payload config.
  { type: 'payload-routes', pattern: 'src/app/\\(payload\\)', partialMatch: false },
  { type: 'app', pattern: 'src/app', partialMatch: false },
  { type: 'components', pattern: 'src/components', partialMatch: false },
  { type: 'lib', pattern: 'src/lib', partialMatch: false },
  { type: 'collections', pattern: 'src/collections', partialMatch: false },
  { type: 'globals', pattern: 'src/globals', partialMatch: false },
  { type: 'access', pattern: 'src/access', partialMatch: false },
  { type: 'domain', pattern: 'src/domain', partialMatch: false },
  { type: 'shared', pattern: 'src/shared', partialMatch: false },
  { type: 'migrations', pattern: 'src/migrations', partialMatch: false },
  { type: 'scripts', pattern: 'scripts', partialMatch: false },
]

// Single files are classified by file category rather than as folder elements.
const files = [
  { pattern: 'src/payload.config.ts', category: 'config' },
  { pattern: 'src/payload-types.ts', category: 'payload-types' },
  { pattern: 'src/instrumentation.ts', category: 'instrumentation' },
  // TODO(P3.9): remove once the home page reads data through src/lib/queries.
  { pattern: 'src/app/\\(frontend\\)/page.tsx', category: 'legacy-home' },
]

const fileCategories = new Set(files.map((file) => file.category))
const select = (name) =>
  fileCategories.has(name) ? { file: { categories: name } } : { element: { type: name } }

const allow = (from, to) => ({
  from: select(from),
  allow: { to: to.map(select) },
})

const allowTypeOnly = (from, to) => ({
  from: select(from),
  allow: { to: to.map(select), dependency: { kind: 'type' } },
})

const layerPolicies = [
  allow('app', ['app', 'components', 'lib', 'shared', 'payload-types']),
  allow('payload-routes', ['payload-routes', 'config']),
  allow('legacy-home', ['config']),
  // Components render ready-made props: no fetching (lib) and no computation (domain).
  allow('components', ['components', 'shared']),
  allowTypeOnly('components', ['payload-types']),
  allow('lib', ['lib', 'config', 'domain', 'shared', 'payload-types']),
  allow('collections', ['collections', 'globals', 'access', 'domain', 'shared', 'payload-types']),
  allow('globals', ['collections', 'globals', 'access', 'domain', 'shared', 'payload-types']),
  allow('access', ['access', 'domain', 'shared', 'payload-types']),
  allow('domain', ['domain', 'shared']),
  allow('shared', ['shared']),
  allow('instrumentation', ['shared']),
  allow('config', ['collections', 'globals', 'access', 'shared']),
  allow('scripts', ['domain', 'shared', 'config', 'payload-types']),
]

const frameworkPackages = [
  'next',
  'next/*',
  'react',
  'react-dom',
  'payload',
  'payload/*',
  '@payloadcms/*',
]
const nodeBuiltins = [
  'fs',
  'fs/*',
  'path',
  'os',
  'http',
  'https',
  'net',
  'child_process',
  'crypto',
  'node:*',
]

export default defineConfig([
  globalIgnores([
    '.next/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'blob-report/**',
    'src/payload-types.ts',
    'src/app/(payload)/admin/importMap.js',
    'src/migrations/**',
  ]),
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': 'allow-with-description' }],
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: false,
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      // CMS content is rendered through the Lexical serializer, never as raw HTML.
      'react/no-danger': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx,js,jsx,mjs,cjs}', 'scripts/**/*.{ts,tsx,js,mjs,cjs}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': elements,
      'boundaries/files': files,
      'boundaries/include': ['src/**/*', 'scripts/**/*'],
      'import/resolver': {
        typescript: { alwaysTryTypes: true, project: './tsconfig.json' },
        node: true,
      },
    },
    rules: {
      'boundaries/dependencies': [2, { default: 'disallow', policies: layerPolicies }],
      'boundaries/no-unknown-files': 2,
      'boundaries/no-unknown-dependencies': 2,
    },
  },
  {
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...frameworkPackages, ...nodeBuiltins],
              message: 'src/domain is pure game logic: no framework, Payload or I/O imports.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/shared/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: frameworkPackages,
              message: 'src/shared must stay framework-free so every layer can import it.',
            },
          ],
        },
      ],
    },
  },
])
