import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import path from 'path'
import { VitePWA } from 'vite-plugin-pwa'
import frappeui from 'frappe-ui/vite'
import { whatsappUISource } from './whatsapp-ui.js'
import {
  absentCodePackAliases,
  frameworkUIExportAliases,
} from './framework-ui.js'

// https://vitejs.dev/config/
export default defineConfig(() => {
  const config = {
    plugins: [
      vue(),
      vueJsx(),
      VitePWA({
        registerType: 'autoUpdate',
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
        },
        manifest: {
          display: 'standalone',
          name: 'Frappe CRM',
          short_name: 'Frappe CRM',
          start_url: '/crm',
          description:
            'Modern & 100% Open-source CRM tool to supercharge your sales operations',
          icons: [
            {
              src: '/assets/crm/manifest/manifest-icon-192.maskable.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/assets/crm/manifest/manifest-icon-192.maskable.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/assets/crm/manifest/manifest-icon-512.maskable.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/assets/crm/manifest/manifest-icon-512.maskable.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
        // ahead of '@framework/ui': the exact subpaths its package.json exports
        ...frameworkUIExportAliases(),
        ...absentCodePackAliases(),
        // ahead of '@framework/ui': the island lives outside ui/src
        {
          find: '@framework/ui/island',
          replacement: path.resolve(
            import.meta.dirname,
            '../../frappe/ui/island',
          ),
        },
        // Flow's chat, compiled from frappe's source as @framework/ui is: the Chat page
        // imports it, so it shares CRM's Vue, router and frappe-ui
        {
          find: '@framework/flow',
          replacement: path.resolve(
            import.meta.dirname,
            '../../frappe/flow/frontend/src',
          ),
        },
        {
          find: '@flow/ui-core',
          replacement: path.resolve(
            import.meta.dirname,
            '../../frappe/flow/harness/ui/core/src',
          ),
        },
        // Flow imports frappe-ui components by path, which frappe-ui's `exports` hides
        {
          find: 'frappe-ui/src',
          replacement: path.resolve(
            import.meta.dirname,
            'node_modules/frappe-ui/src',
          ),
        },
        // point at the package src dir (not index.ts) so subpath imports like
        // `@whatsapp/ui/components/Messages` resolve to a real file
        { find: '@whatsapp/ui', replacement: whatsappUISource() },
        // same shape for @framework/ui: its account form pieces (Grid, Link) are
        // what @whatsapp/ui's AccountForm is built on
        {
          find: '@framework/ui',
          replacement: path.resolve(import.meta.dirname, '../../frappe/ui/src'),
        },
      ],
      // ensure the linked @whatsapp/ui package reuses the host app's single copy of each peer:
      // the symlinked source has no node_modules of its own, so dedupe resolves its imports
      // (`dompurify`, and the peers below) to the host's copy.
      // `reka-ui` is what frappe-ui builds on and it passes state through provide/inject,
      // so a second copy silently breaks context across a linked package's components.
      // the editor packages must resolve to one copy each: tiptap imports
      // `@tiptap/pm/model` while prosemirror-state/transform/tables import bare
      // `prosemirror-model`, so a nested install of either throws "multiple
      // versions of prosemirror-model were loaded" on mention insert. Unlike
      // optimizeDeps (dev-only) this also applies to the production build.
      // @framework/ui is aliased to frappe's ui/src, so its own direct deps
      // (leaflet, cropperjs, vuedraggable, marked, @codemirror/view) must also
      // come from here: a bench
      // build never installs apps/frappe/ui/node_modules.
      dedupe: [
        'vue',
        'vue-router',
        'frappe-ui',
        'reka-ui',
        // frappe's own node_modules has an old @vueuse/core without the exports frappe-ui needs
        '@vueuse/core',
        'dompurify',
        'cropperjs',
        'leaflet',
        'leaflet-draw',
        'leaflet.locatecontrol',
        // ConditionBuilder's drag handles; resolved from the host for the same reason
        'vuedraggable',
        // AutomationCanvas's flow editor; resolved from the host for the same reason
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
        // the kit's Text Editor read view highlights code blocks with it (lazy)
        'lowlight',
        // Flow's chat: a bench build never installs apps/frappe/flow/node_modules
        '@codemirror/lang-python',
        '@lobehub/icons-static-svg',
        'highlight.js',
        'socket.io-client',
      ],
    },
    optimizeDeps: {
      include: [
        'tailwind.config.js',
        // pre-bundled together so prosemirror-state/view share the model and
        // transform the editor loads, instead of carrying their own copies
        'prosemirror-model',
        'prosemirror-state',
        'prosemirror-transform',
        'prosemirror-view',
        'lowlight',
        'interactjs',
        // frappe-ui's code editor imports these as source; bundled together they
        // share one @codemirror/state, which CodeMirror checks with instanceof
        '@codemirror/state',
        '@codemirror/view',
        '@codemirror/autocomplete',
        '@codemirror/commands',
        '@codemirror/language',
        '@codemirror/search',
      ],
      // frappe-ui ships source: pre-bundling it bundles the editor's scripts but
      // leaves its .vue files outside, so the editor code loads twice
      exclude: ['frappe-ui'],
    },
    server: {
      fs: {
        // allow the bench `apps/` dir so Vite can serve linked local packages
        // (@whatsapp/ui, @framework/ui) that live in sibling app repos
        allow: [path.resolve(import.meta.dirname, '../..')],
      },
    },
  }

  config.plugins.unshift(
    frappeui({
      // the public web form and booking pages are server-rendered by Frappe,
      // so dev must hand them to the web server instead of the SPA fallback
      frappeProxy: {
        source: '^/(desk|app|login|api|assets|files|private|crm-form|crm-book)',
      },
      lucideIcons: true,
      jinjaBootData: true,
      // its esbuild helper breaks Vite 8's dependency scan
      codeLanguages: false,
      buildConfig: {
        indexHtmlPath: '../crm/www/crm.html',
        emptyOutDir: true,
        sourcemap: true,
      },
    }),
  )

  return config
})
