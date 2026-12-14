<template>
  <WhatsAppSubpage
    v-if="panel && panel.view.kind !== 'home'"
    :title="panel.title"
    @back="panel.back()"
  />
  <WhatsAppSettingsPanel
    ref="panel"
    v-model:dirty="dirty"
    v-model:builder-open="disableSettingModalOutsideClick"
    class="px-4 py-4 sm:px-6 sm:py-8"
    :headless="isPhone"
    :actions-target="isPhone ? '#settings-phone-actions' : undefined"
    app="crm"
    :show-append-actions="false"
  >
    <template #header="{ title, dirty: unsaved }">
      <h2 class="flex gap-2 text-2xl-semibold leading-none h-5 text-ink-gray-8">
        {{ title }}
        <Badge
          v-if="unsaved"
          :label="__('Not Saved')"
          variant="subtle"
          theme="amber"
        />
      </h2>
      <p class="text-p-base text-ink-gray-6">
        {{ __('Manage WhatsApp templates, Flows and accounts for your CRM.') }}
      </p>
    </template>
    <template #account-settings="{ controller }">
      <WhatsAppNewSenders :controller="controller" />
    </template>
  </WhatsAppSettingsPanel>
</template>

<script setup>
import WhatsAppNewSenders from '@/components/Settings/WhatsAppNewSenders.vue'
import {
  useSettingsSaveBar,
  useSettingsSubpage,
} from '@/components/Settings/settingsPhone'
import { isPhone } from '@/composables/phone'
import { disableSettingModalOutsideClick } from '@/composables/settings'
import { useBroadcast } from '@/composables/useBroadcast'
import { WhatsAppSettings as WhatsAppSettingsPanel } from '@whatsapp/ui'
import { Badge } from 'frappe-ui'
import { defineComponent, onUnmounted, ref, useTemplateRef } from 'vue'

const panel = useTemplateRef('panel')
const dirty = ref(false)
const { on } = useBroadcast()

// A template or account page is a subpage on a phone; it registers while it is open.
const WhatsAppSubpage = defineComponent({
  props: { title: { type: String, default: '' } },
  emits: ['back'],
  setup(props, { emit }) {
    useSettingsSubpage({ title: () => props.title, back: () => emit('back') })
    return () => null
  },
})

useSettingsSaveBar({
  isDirty: () => dirty.value,
  saving: () => Boolean(panel.value?.saving),
  save: () => panel.value?.save(),
  discard: () => panel.value?.discard(),
})

onUnmounted(() => (disableSettingModalOutsideClick.value = false))

// The template picker on a document opens this page straight onto a new template.
on('whatsapp_template_page', (data) => {
  panel.value?.newTemplate(data?.reference_doctype || '')
})
</script>
