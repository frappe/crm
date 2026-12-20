<template>
  <!-- the form on the customer's own site, as the embed code draws it (?embed=1: no card) -->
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
    <div class="w-[26rem] pt-10">
      <PreviewFormBody :form />
    </div>
  </div>

  <!-- the public page at /crm-form/<route>: crm_form.html's page and card, centred in the part of the window left of its faded edge (`lane`) -->
  <div v-else class="h-full bg-surface-gray-2 pt-12">
    <div class="px-4" :style="lane > 0 ? { width: `${lane}px` } : null">
      <div
        class="mx-auto w-[560px] max-w-full rounded-[14px] border border-outline-gray-2 bg-surface-base px-7 pb-[26px] pt-7 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_rgba(0,0,0,0.05)]"
      >
        <PreviewFormBody :form />
      </div>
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
  /** How wide the part of the window left of its fade is, in the page's pixels: the card centres in it. */
  lane: { type: Number, default: 0 },
})
</script>
