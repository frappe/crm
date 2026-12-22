<template>
  <!-- "Is <domain> your website?" -->
  <div v-if="stage === 'ask'" class="pt-4">
    <div class="flex flex-wrap items-center gap-2 text-p-base text-ink-gray-8">
      <span>{{ question[0] }}</span>
      <TextInput
        v-model="domain"
        class="fill-part w-52 rounded-4"
        :placeholder="__('yourcompany.com')"
        :aria-label="__('Website')"
        :disabled="reading"
        @keydown.enter="readSite"
      />
      <span v-if="question[1]">{{ question[1] }}</span>
    </div>
    <PieceActions
      class="mt-5"
      :primary="{
        label: __('Yes, read it'),
        loading: reading,
        disabled: !domain.trim(),
        onClick: readSite,
      }"
      :disabled="reading"
    >
      <Button
        variant="ghost"
        :label="__('I don\'t have a website')"
        :disabled="reading"
        @click="skipWebsite"
      />
      <template v-if="reading" #hint>
        {{ __('Reading up to 3 pages') }}
      </template>
    </PieceActions>
  </div>

  <!-- Flow was told there is no website -->
  <div v-else-if="stage === 'none'" class="pt-4">
    <p class="text-p-base text-ink-gray-8">
      {{ __('No website, then. Your CRM keeps its own name and logo.') }}
    </p>
    <PieceActions
      class="mt-5"
      :primary="{ label: __('Skip this step'), onClick: skipWebsite }"
      no-leave
    >
      <Button
        variant="ghost"
        :label="__('I have a website')"
        @click="stage = 'ask'"
      />
    </PieceActions>
  </div>

  <!-- What I found: every value edits in place -->
  <div v-else class="pt-4">
    <div class="flex items-center gap-2">
      <h3 class="text-base font-semibold text-ink-gray-9">
        {{ isChange ? __('Your brand') : __('What I found') }}
      </h3>
      <span
        v-if="draft.website"
        class="ms-auto truncate text-base text-ink-gray-5"
      >
        {{ __('From {0}', [draft.website]) }}
      </span>
    </div>
    <div :class="ROW">
      <span :class="LABEL">{{ __('Brand name') }}</span>
      <TextInput
        v-model="draft.name"
        variant="ghost"
        class="fill-part min-w-0 flex-1 rounded-4"
        :placeholder="__('Your company')"
        :aria-label="__('Brand name')"
      />
    </div>
    <div :class="ROW">
      <span :class="LABEL">{{ __('Logo') }}</span>
      <FlowSetupBrandImage
        v-model="draft.logo"
        :name="draft.name"
        :options="draft.logoOptions"
        :another-label="__('Try another logo')"
        :aria-label="__('Change logo')"
        :hint="__('Shows in the sidebar')"
      />
    </div>
    <div :class="ROW">
      <span :class="LABEL">{{ __('Favicon') }}</span>
      <FlowSetupBrandImage
        v-model="draft.favicon"
        size="xs"
        :name="draft.name"
        :options="draft.faviconOptions"
        :another-label="__('Try another icon')"
        :aria-label="__('Change favicon')"
        :hint="__('Shows in the browser tab')"
      />
    </div>
    <template v-if="!isChange">
      <div :class="ROW">
        <span :class="LABEL">{{ __('Support email') }}</span>
        <TextInput
          v-model="draft.email"
          variant="ghost"
          class="min-w-0 flex-1"
          :placeholder="__('None found')"
          :aria-label="__('Support email')"
        />
      </div>
      <div :class="ROW">
        <span :class="LABEL">{{ __('Contact page') }}</span>
        <TextInput
          v-model="draft.contactUrl"
          variant="ghost"
          class="min-w-0 flex-1"
          :placeholder="__('None found')"
          :aria-label="__('Contact page')"
        />
      </div>
    </template>
    <PieceActions
      class="mt-5"
      :primary="{
        label: isChange ? __('Save changes') : __('Continue'),
        loading: saving,
        disabled: !draft.name.trim(),
        onClick: saveBrand,
      }"
      :disabled="saving"
    >
      <Button
        variant="ghost"
        :label="__('Read another website')"
        :disabled="saving"
        @click="stage = 'ask'"
      />
      <template v-if="!isChange" #hint>
        {{ __('Nothing is saved until you continue') }}
      </template>
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import FlowSetupBrandImage from '../FlowSetupBrandImage.vue'
import {
  getFoundDraft,
  getSavedDraft,
  getSiteChannels,
  getWebsiteDomain,
  hasFoundAnything,
  rememberSiteChannels,
  rememberSiteFacts,
} from '../website'
import { useStep } from '../useStep'
import { getSettings } from '@/stores/settings'
import { Button, TextInput, call, toast } from 'frappe-ui'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'

const ROW = 'flex min-h-10 items-center gap-3'
const LABEL = 'w-28 shrink-0 text-base text-ink-gray-5'

// left without saving: the preview shows the saved brand again
const step = useStep({
  fill: takeFill,
  path: (path) => path === 'no_website' && (stage.value = 'none'),
  restore: () => Object.assign(setupPreview.brand, savedBrand),
})
const { setup, state, preview: setupPreview, isChange } = step
const hasSavedBrand = isChange && step.isApplied
// the preview holds the saved brand until this piece drafts over it
const savedBrand = { website: '', ...setupPreview.brand }

const suggested = ref(
  state.open.prefill?.domain || setup.status.data?.suggested_website || '',
)
const domain = ref(suggested.value)
const stage = ref(getFirstStage())
// a review row starts from the drafted brand
const draft = reactive(step.review?.draft ?? getSavedDraft(savedBrand))
const reading = ref(false)
const saving = ref(false)
let alive = true
// a brand name Flow filled in before the site was read
let pendingName = ''

// asked with a suggested domain; with none it asks for one
const question = computed(() =>
  suggested.value
    ? __('Is {0} your website?')
        .split('{0}')
        .map((part) => part.trim())
    : [__('What is your website?')],
)

function getFirstStage() {
  if (step.isReview) return 'found'
  if (state.open.path === 'no_website') return 'none'
  return hasSavedBrand ? 'found' : 'ask'
}

async function readSite() {
  const url = domain.value.trim()
  if (!url || reading.value) return
  reading.value = true
  try {
    const found = await call('crm.api.setup.read_website', { url })
    // the user moved on to another step while the site was read
    if (alive) showFound(url, found)
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not read {0}', [url]))
  } finally {
    reading.value = false
  }
}

function showFound(url, found) {
  setup.say(
    'flow',
    suggested.value
      ? __('Is {0} your website?', [url])
      : __('What is your website?'),
  )
  setup.say('me', __('Yes, read it'))
  rememberSiteFacts(setup, url, found)
  Object.assign(draft, getFoundDraft(found, savedBrand))
  draft.website ||= getWebsiteDomain(url)
  // the Website form piece offers it for embedding
  setupPreview.brand.website = draft.website
  if (pendingName) draft.name = pendingName
  setup.say(
    'flow',
    hasFoundAnything(found)
      ? __('Here is what I found. Click any value to fix it.')
      : __("I couldn't read much on {0}. Fill in what you know.", [url]),
  )
  stage.value = 'found'
}

function skipWebsite() {
  setup.say('me', __("I don't have a website"))
  // no website: the saved brand stays, and nothing is offered for embedding
  Object.assign(setupPreview.brand, savedBrand, { website: '', contactUrl: '' })
  step.keep()
  step.skip(null)
}

async function saveBrand() {
  if (step.isReview) return step.review.save(draft)
  if (saving.value || state.busy) return
  // busy holds Change and the header still while the brand saves
  saving.value = state.busy = true
  try {
    keepSaved(
      await call('crm.api.setup.save_brand', {
        brand_name: draft.name.trim(),
        brand_logo: draft.logo,
        favicon: draft.favicon,
      }),
    )
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save. Try again.'))
    return
  } finally {
    saving.value = state.busy = false
  }
  step.finish({
    line: isChange ? __('Brand updated') : __('Brand saved'),
    applying: __('Setting your brand'),
  })
}

/* The saved brand goes into the preview, the real sidebar and tab, and ticks lead channels. */
function keepSaved(brand) {
  step.keep()
  // copied images are files now: a retry must not download them again
  Object.assign(draft, {
    logo: brand.brand_logo || '',
    favicon: brand.favicon || '',
  })
  Object.assign(setupPreview.brand, {
    name: brand.brand_name,
    logo: draft.logo,
    favicon: draft.favicon,
    website: draft.website || savedBrand.website,
    // the Website form piece copies a form from it
    contactUrl: draft.contactUrl.trim(),
  })
  if (!isChange) {
    setupPreview.channels = getSiteChannels(draft)
    rememberSiteChannels(setup, setupPreview.channels)
  }
  getSettings()._settings.reload()
}

// the draft brand shows in the preview's sidebar and tab while it is edited
const draftBrand = computed(() =>
  stage.value === 'found'
    ? { name: draft.name, logo: draft.logo, favicon: draft.favicon }
    : null,
)
watch(draftBrand, (brand) => brand && Object.assign(setupPreview.brand, brand))

// Flow fills the piece from what the user typed
function takeFill(prefill) {
  if (reading.value) return
  if (prefill.brand_name) {
    pendingName = prefill.brand_name
    if (stage.value === 'found') draft.name = pendingName
  }
  if (prefill.domain) {
    domain.value = suggested.value = prefill.domain
    stage.value = 'ask'
  }
}

onBeforeUnmount(() => (alive = false))
</script>
