<template>
  <!-- renderWikiPage passes the page through DOMPurify. -->
  <!-- eslint-disable vue/no-v-html -->
  <div ref="copy" class="explore-copy" @click="onClick" v-html="html" />
  <!-- eslint-enable vue/no-v-html -->
  <Dialog v-model:open="zoomed" size="6xl" bare :title="__('Image')">
    <img
      :src="zoomedImage"
      alt=""
      referrerpolicy="no-referrer"
      class="max-h-[88vh] w-full rounded-7 bg-surface-gray-2 cursor-zoom-out object-contain"
      @click="zoomed = false"
    />
  </Dialog>
</template>

<script setup>
import { ref } from 'vue'
import { Dialog } from 'frappe-ui'
import './exploreCopy.css'

const props = defineProps({
  html: { type: String, required: true },
  entries: { type: Array, required: true },
})
const emit = defineEmits(['open'])

const copy = ref(null)
const zoomed = ref(false)
const zoomedImage = ref('')

defineExpose({ scrollTo })

function scrollTo(id) {
  copy.value
    ?.querySelector(`#${CSS.escape(id)}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function onClick(event) {
  if (event.target.tagName === 'IMG') return zoom(event.target.src)
  const link = event.target.closest('a')
  const href = link?.getAttribute('href')
  if (href?.startsWith('#')) {
    event.preventDefault()
    scrollTo(decodeURIComponent(href.slice(1)))
  } else if (props.entries.some((e) => e.id === link?.dataset.page)) {
    event.preventDefault()
    emit('open', link.dataset.page)
  }
}

function zoom(src) {
  zoomedImage.value = src
  zoomed.value = true
}
</script>
