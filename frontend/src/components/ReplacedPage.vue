<!-- An app's page in place of a standard one (pageFiles/pages.js); its page file's `title` names the browser tab. With `standardRoute`, a right-click where the page has no menu of its own offers Open standard page. -->
<template>
  <ActionContextMenu v-if="standardRoute" :groups="menuGroups">
    <!-- a column, so the page fills the width as it does without the menu -->
    <div class="flex min-h-0 min-w-0 grow flex-col">
      <component :is="replacement.component" v-bind="pageProps" />
    </div>
  </ActionContextMenu>
  <component :is="replacement.component" v-else v-bind="pageProps" />
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { useTabTitle } from '@/composables/tabTitle'
import { standardPageItem } from '@/pageFiles/standardPage'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** getReplacement's answer. */
  replacement: { type: Object, required: true },
  /** What the page gets: `{ doctype, name, query }` or `{ doctype, viewType, view, query }`. */
  pageProps: { type: Object, required: true },
  /** The standard page's route (getStandardPage), for the right-click menu; none in a record dialog. */
  standardRoute: { type: Object, default: null },
})

const router = useRouter()

const menuGroups = computed(() => [
  { items: [standardPageItem(() => router.push(props.standardRoute))] },
])

useTabTitle(() => props.replacement.title)
</script>
