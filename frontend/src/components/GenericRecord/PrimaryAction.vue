<!-- A script's primary header button (`primary: true`): solid, with its `tooltip` also while it is disabled. -->
<template>
  <div class="inline-flex">
    <Tooltip :text="action.tooltip" :disabled="!action.tooltip">
      <div class="inline-flex">
        <Button
          variant="solid"
          :label="action.label"
          :iconLeft="action.icon"
          :disabled="Boolean(action.disabled)"
          @click="action.onClick?.(() => {})"
        />
      </div>
    </Tooltip>
  </div>
</template>

<script setup>
import { Button, Tooltip } from 'frappe-ui'

defineProps({
  /** `{ label, icon, tooltip, disabled, onClick }` */
  action: { type: Object, required: true },
})
</script>
