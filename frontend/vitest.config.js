import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import path from 'path'
import {
  absentCodePackAliases,
  frameworkUIExportAliases,
} from './framework-ui.js'
import { appPages } from './app-pages.js'

export default defineConfig({
  // vueJsx: utils/dialogs.jsx draws createDialog's dialogs
  // appPages([]): no other app's folder, so tests do not depend on the bench
  plugins: [vue(), vueJsx(), appPages([])],
  test: {
    server: { deps: { inline: ['frappe-ui'] } },
    globals: true,
    environment: 'happy-dom',
    root: import.meta.dirname,
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.{js,ts}', 'src/**/*.test.{js,ts}'],
    server: {
      deps: {
        inline: ['frappe-ui'],
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      reportsDirectory: './coverage',
      include: [
        'src/utils/fieldTransforms.js',
        'src/utils/scriptHelpers.js',
        'src/utils/expressions.js',
        'src/utils/renderFieldLayoutDialog.js',
      ],
    },
  },
  resolve: {
    // the field kit's source sits in frappe's ui folder, which has no node_modules in CI:
    // its imports come from here, as vite.config.js's dedupe does for the build
    dedupe: [
      'vue',
      'vue-router',
      'frappe-ui',
      'reka-ui',
      '@vueuse/core',
      'dompurify',
      'cropperjs',
      'leaflet',
      'leaflet-draw',
      'leaflet.locatecontrol',
      'jsbarcode',
      'vuedraggable',
      '@vue-flow/core',
      '@vue-flow/background',
      '@tiptap/core',
      '@tiptap/pm',
      '@tiptap/vue-3',
      'prosemirror-model',
      'prosemirror-state',
      'prosemirror-view',
      'prosemirror-transform',
      '@codemirror/state',
      '@codemirror/view',
      '@codemirror/autocomplete',
      '@codemirror/commands',
      '@codemirror/language',
      '@codemirror/search',
      // the kit's Code field: JSON lint and the JSON and Markdown grammars
      '@codemirror/lang-json',
      '@codemirror/lang-markdown',
      '@codemirror/lint',
      // the grammars' parser and tags: a nested copy breaks highlighting ("tags is not iterable")
      '@lezer/common',
      '@lezer/highlight',
      '@lezer/lr',
      'marked',
      'lowlight',
    ],
    alias: [
      { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
      {
        find: '@pages',
        replacement: path.resolve(import.meta.dirname, '../crm/crm_pages'),
      },
      ...absentCodePackAliases(),
      {
        find: /^~icons\/.*/,
        replacement: path.resolve(import.meta.dirname, 'tests/stubs/icon.js'),
      },
      // the field kit itself, so side panel tests draw the real rows; ahead of the stubs below
      ...frameworkUIExportAliases().filter(({ find }) =>
        [
          '@framework/ui/FormLayout',
          '@framework/ui/fields',
          '@framework/ui/FileUpload',
        ].some((subpath) => find.test(subpath)),
      ),
      {
        find: /^@framework\/ui\/(.*)$/,
        replacement: path.resolve(
          import.meta.dirname,
          'tests/stubs/framework/$1',
        ),
      },
    ],
  },
})
