<template>
  <header
    class="flex h-12 shrink-0 items-center gap-2 border-b border-outline-gray-1 px-5"
  >
    <div class="flex flex-1 items-center">
      <Dropdown :options="menu">
        <Button
          variant="ghost"
          :label="brandName"
          icon-right="lucide-chevron-down"
        >
          <template #prefix>
            <BrandLogo :model-value="brandLogo" class="size-4" />
          </template>
        </Button>
      </Dropdown>
    </div>
    <nav class="flex items-center gap-0.5" :aria-label="__('Setup steps')">
      <template v-for="(step, index) in steps" :key="step.key">
        <span
          v-if="index"
          class="lucide-chevron-right size-3.5 shrink-0 text-ink-gray-4"
          aria-hidden="true"
        />
        <Button
          variant="ghost"
          size="sm"
          :label="step.label"
          :disabled="!step.action"
          :tooltip="step.tooltip"
          :aria-current="step.current ? 'step' : undefined"
          :class="step.current ? '!font-medium !text-ink-gray-9' : ''"
          @click="setup.switchToStep(step.key)"
        >
          <template #prefix>
            <span
              class="size-4 shrink-0 transition-colors duration-200 motion-reduce:transition-none"
              :class="
                step.done
                  ? 'lucide-circle-check text-ink-green-5'
                  : 'lucide-circle text-ink-gray-4'
              "
              aria-hidden="true"
            />
          </template>
        </Button>
      </template>
    </nav>
    <div class="flex flex-1 items-center justify-end">
      <Button
        v-if="!setup.isCompleted.value"
        variant="ghost"
        :label="__('Set up myself')"
        :disabled="state.busy"
        @click="setup.setUpMyself()"
      />
    </div>
  </header>
</template>

<script setup>
import BrandLogo from '@/components/BrandLogo.vue'
import { SECTIONS } from './steps'
import { Button, Dropdown, createResource, useColorScheme } from 'frappe-ui'
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const router = useRouter()
const { resolvedColorScheme, setColorScheme } = useColorScheme()

// the draft brand: the real one is saved only by the website piece
const brandName = computed(() => setupPreview.brand.name || __('Frappe CRM'))
const brandLogo = computed(() => ({ logo: setupPreview.brand.logo }))

/*
 * Done steps light up. A step switches as its line in the chat does: a done step
 * opens its Change, the step a Change set aside goes back to it; the open step
 * and steps not reached yet do nothing.
 */
const TOOLTIPS = { change: () => __('Change'), back: () => __('Go back') }
const steps = computed(() =>
  SECTIONS.filter((section) => section.header !== false).map((section) => {
    const current = setup.openSection.value === section.key
    const action = setup.getStepSwitch(section.key)
    return {
      key: section.key,
      label: section.label(),
      current,
      done: section.key === 'ready' ? current : setup.isDone(section.key),
      action,
      tooltip: TOOLTIPS[action]?.(),
    }
  }),
)

// a site that keeps a restart page (a published Web Page at this route) gets a row that opens it
const RESTART_PAGE = 'restart-setup-testing'
const restartPage = createResource({
  url: 'frappe.client.get_count',
  params: {
    doctype: 'Web Page',
    filters: { route: RESTART_PAGE, published: 1 },
  },
  auto: true,
})
const restartRow = {
  label: __('Restart setup'),
  icon: 'lucide-rotate-ccw',
  onClick: () => window.location.assign(`/${RESTART_PAGE}`),
}

const menu = computed(() => {
  const dark = resolvedColorScheme.value === 'dark'
  const backToStart = {
    label: __('Back to start'),
    icon: 'lucide-undo-2',
    disabled: state.busy,
    onClick: () => setup.backToStart(),
  }
  return [
    ...(setup.isCompleted.value ? [] : [backToStart]),
    {
      label: __('Finish later'),
      icon: 'lucide-clock',
      onClick: () => router.push({ name: 'Home' }),
    },
    {
      label: dark ? __('Switch to light mode') : __('Switch to dark mode'),
      icon: dark ? 'lucide-sun' : 'lucide-moon',
      onClick: () => setColorScheme(dark ? 'light' : 'dark'),
    },
    ...(restartPage.data ? [restartRow] : []),
  ]
})
</script>
