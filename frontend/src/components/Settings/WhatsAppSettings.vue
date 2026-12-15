<template>
  <WhatsAppSettingsPanel
    ref="panel"
    v-model:dirty="dirty"
    v-model:builder-open="disableSettingModalOutsideClick"
    :show-append-actions="false"
  >
    <template #account-settings="{ controller }">
      <WhatsAppNewSenders :controller="controller" />
    </template>
  </WhatsAppSettingsPanel>
</template>

<script setup>
import WhatsAppNewSenders from '@/components/Settings/WhatsAppNewSenders.vue'
import { disableSettingModalOutsideClick } from '@/composables/settings'
import { useBroadcast } from '@/composables/useBroadcast'
import { WhatsAppSettings as WhatsAppSettingsPanel } from '@whatsapp/ui'
import { onUnmounted, ref, useTemplateRef } from 'vue'

const panel = useTemplateRef('panel')
const dirty = ref(false)
const { on } = useBroadcast()

onUnmounted(() => (disableSettingModalOutsideClick.value = false))

// The template picker on a document opens this page straight onto a new template.
on('whatsapp_template_page', (data) => {
  panel.value?.newTemplate(data?.reference_doctype || '')
})
</script>
