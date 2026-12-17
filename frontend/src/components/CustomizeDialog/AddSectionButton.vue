<!-- A quiet "Add section" after the last section: the New section action (CREATE_ACTIONS), so the trigger can move without touching what it does. -->
<template>
  <Button
    v-if="action"
    variant="ghost"
    icon-left="lucide-plus"
    :label="__('Add section')"
    class="-ml-2 self-start !text-ink-gray-6"
    @click.stop="action.onClick"
  />
</template>

<script setup>
import { Button } from 'frappe-ui'
import { computed, inject } from 'vue'
import { CREATE_ACTIONS } from './keys'

const actions = inject(CREATE_ACTIONS)
const action = computed(() =>
  actions.value.find((item) => item.key === 'newSection'),
)
</script>
