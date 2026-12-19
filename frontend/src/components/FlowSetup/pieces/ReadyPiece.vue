<template>
  <!-- crm#4312 builds Ready and the "Open your CRM" hand-over -->
  <div class="flex items-center gap-2 pt-4">
    <Button
      variant="solid"
      :label="__('Open your CRM')"
      :loading="complete.loading"
      @click="complete.submit()"
    />
  </div>
</template>

<script setup>
import { Button, createResource } from 'frappe-ui'
import { useRouter } from 'vue-router'

const router = useRouter()

const complete = createResource({
  url: 'crm.api.setup.complete_setup',
  onSuccess() {
    window.crm_setup_pending = false
    router.replace({ name: 'Home' })
  },
})
</script>
