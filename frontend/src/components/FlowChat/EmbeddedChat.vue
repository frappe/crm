<!-- Flow's chat on the Chat page, compiled from frappe's source into CRM's own Vue tree. Flow
     shows the conversation only; the page gives the route as `path`, hears `navigate`, and fills
     its header from `title` and `actions`. -->
<template>
  <div class="h-full" data-flow-embedded>
    <FlowApp
      embedded
      :asked="asked"
      @title="emit('title', $event)"
      @actions="emit('actions', $event)"
    />
  </div>
</template>

<script setup>
import FlowApp from '@framework/flow/App.vue'
import { routes } from '@framework/flow/router.js'
// the chat's own classes only: Flow's window-wide rules would restyle CRM's menus and dialogs
import '@flow/ui-core/chat.css'
import '@framework/flow/lists.css'
import { onMounted, provide, shallowReactive, watch } from 'vue'
import {
  START_LOCATION,
  createMemoryHistory,
  createRouter,
  routeLocationKey,
  routerKey,
  routerViewLocationKey,
} from 'vue-router'

const props = defineProps({
  path: { type: String, default: '/' },
  // the chat the page asked for, when that is the route
  asked: { type: String, default: null },
})
const emit = defineEmits(['navigate', 'title', 'actions'])

const router = createRouter({ history: createMemoryHistory(), routes })
provideRouter(router)
router.replace(props.path)
router.afterEach(
  (to, from, failure) => failure || emit('navigate', to.fullPath),
)
watch(
  () => props.path,
  (path) => path !== router.currentRoute.value.fullPath && router.replace(path),
)

// Flow's launcher keeps its panel away while a chat is on the page
onMounted(() => window.dispatchEvent(new CustomEvent('flow-embedded')))

// Flow's routes are its own, not CRM's. What `router.install` gives a whole app goes to this
// subtree only, so `useRouter` and `useRoute` inside Flow get the chat's router.
function provideRouter(router) {
  const route = {}
  for (const key in START_LOCATION)
    Object.defineProperty(route, key, {
      get: () => router.currentRoute.value[key],
      enumerable: true,
    })
  provide(routerKey, router)
  provide(routeLocationKey, shallowReactive(route))
  provide(routerViewLocationKey, router.currentRoute)
}
</script>
