<template>
  <slot />
</template>

<script setup>
import { ref } from 'vue'

const elapsed = ref(0)
const updatedTime = ref('0:00')
let timer = null

function start() {
  clearInterval(timer)
  timer = setInterval(() => {
    elapsed.value++
    updatedTime.value = getTime(elapsed.value)
  }, 1000)
}

function stop() {
  clearInterval(timer)
  const output = updatedTime.value
  elapsed.value = 0
  updatedTime.value = '0:00'
  return output
}

/** Formats a count of seconds as m:ss, or h:mm:ss from an hour. */
function getTime(totalSeconds = 0) {
  const total = parseInt(totalSeconds) || 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const seconds = String(total % 60).padStart(2, '0')
  if (!hours) return `${minutes}:${seconds}`
  return `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
}

defineExpose({ start, stop, getTime, updatedTime })
</script>
