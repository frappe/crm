<template>
  <!-- the form on the customer's own site, as the embed code draws it (no card) -->
  <div v-if="site" class="h-full bg-surface-base px-8 pt-5">
    <div class="flex h-10 items-center gap-6 text-base">
      <span class="flex items-center gap-2 font-medium text-ink-gray-9">
        <BrandLogo :model-value="brand" class="h-6 max-w-12 shrink-0" />
        {{ brand.name || site }}
      </span>
      <span class="ms-auto text-ink-gray-5">{{ __('Products') }}</span>
      <span class="text-ink-gray-5">{{ __('Pricing') }}</span>
      <span class="text-ink-gray-9">{{ __('Contact') }}</span>
    </div>
    <div class="w-[30rem] pt-10">
      <PreviewFormBody :form />
    </div>
  </div>

  <!-- the public page at /crm-form/<route>, as crm/www/crm_form.html draws it -->
  <div v-else class="h-full bg-surface-gray-2 px-6 pt-10">
    <div
      class="w-[35rem] rounded-[14px] border border-outline-gray-2 bg-surface-base p-7 shadow-sm"
    >
      <PreviewFormBody :form />
    </div>
  </div>
</template>

<script setup>
import PreviewFormBody from './PreviewFormBody.vue'
import BrandLogo from '@/components/BrandLogo.vue'

defineProps({
  form: { type: Object, required: true },
  brand: { type: Object, required: true },
  /** The site the form is embedded on; unset shows the public page. */
  site: { type: String, default: '' },
})
</script>
