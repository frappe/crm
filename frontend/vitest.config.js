import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import { frameworkUIExportAliases } from './framework-ui.js'

export default defineConfig({
  plugins: [vue()],
  test: {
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
    // the field kit's source sits in frappe's ui folder, which has no node_modules: its imports come from here
    dedupe: [
      'vue',
      'frappe-ui',
      'reka-ui',
      '@vueuse/core',
      'dompurify',
      'cropperjs',
      'leaflet',
      'leaflet-draw',
      'leaflet.locatecontrol',
      'marked',
      'lowlight',
    ],
    alias: [
      { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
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
