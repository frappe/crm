<template>
  <div class="chat-page flex h-full flex-col overflow-hidden">
    <LayoutHeader>
      <template #left-header>
        <Breadcrumbs :items="breadcrumbs" />
      </template>
      <template #right-header>
        <ChatActions :actions="actions" />
      </template>
    </LayoutHeader>

    <div class="min-h-0 flex-1">
      <div v-if="error" class="flex flex-col items-start gap-3 p-5">
        <ErrorMessage :message="error" />
        <Button :label="__('Try again')" @click="retry" />
      </div>
      <FlowChat
        v-else
        :path="flowPath(session)"
        :asked="session"
        @navigate="onNavigate"
        @title="onTitle"
        @actions="actions = $event"
      />
    </div>
  </div>
</template>

<script setup>
import ChatActions from '@/components/ChatActions.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import { loadRecentChats, noteChatTitle } from '@/components/FlowChat/askFlow'
import { getSettings } from '@/stores/settings'
import { chatRoute, flowPath, loadFlowChat } from '@/utils/chat'
import { Breadcrumbs, Button, ErrorMessage, usePageMeta } from 'frappe-ui'
import { computed, defineAsyncComponent, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const { brand } = getSettings()

const title = ref(null)
const actions = ref([])
const error = ref('')

const session = computed(() => route.params.session || undefined)

// A failed download waits here, so Try again loads the chat without a reload of the page.
let loadAgain = null

const FlowChat = defineAsyncComponent({
  loader: loadFlowChat,
  onError(failure, retry) {
    error.value = failure.message
    loadAgain = retry
  },
})

function retry() {
  error.value = ''
  loadAgain?.()
}

const breadcrumbs = computed(() =>
  [
    { label: __('Chat'), route: { name: 'Chat' } },
    title.value && { label: title.value },
  ].filter(Boolean),
)

function onNavigate(path) {
  // a chat created after the user left must not pull them back
  if (route.name !== 'Chat') return
  const to = chatRoute(path, session.value)
  if (!to) return
  router.replace(to)
  // a chat was started or deleted
  loadRecentChats()
}

function onTitle(value) {
  title.value = value
  noteChatTitle(session.value, value)
}

usePageMeta(() => ({ title: title.value || __('Chat'), icon: brand.favicon }))
</script>

<style scoped>
/* Mounts once per visit: chats switch inside the page, so only an arrival fades. */
.chat-page {
  animation: chat-page-in 180ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .chat-page {
    animation: none;
  }
}

@keyframes chat-page-in {
  from {
    opacity: 0;
  }
}
</style>
