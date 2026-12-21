<template>
  <!-- "N leads have no owner yet. Share them out the same way?" -->
  <PieceActions v-if="stage === 'share'" class="pt-4">
    <Button
      variant="solid"
      :label="__('Share them')"
      :loading="saving"
      @click="share"
    />
    <Button
      variant="ghost"
      :label="__('Leave them')"
      :disabled="saving"
      @click="leave"
    />
  </PieceActions>

  <div v-else class="pt-4">
    <RadioGroup
      v-model="draft.mode"
      size="md"
      padded
      class="fill-part -mx-2 rounded-4"
      :aria-label="__('Who gets new leads')"
    >
      <Radio value="turns" :label="__('Take turns')" />
      <Radio value="one" :label="__('All to one person')" />
      <Radio value="hand" :label="__('I\'ll assign by hand')" />
    </RadioGroup>

    <div v-if="draft.mode === 'turns'" class="mt-2 flex items-start">
      <span
        class="flex h-8 w-24 shrink-0 items-center text-base text-ink-gray-5"
      >
        {{ __('In the turns') }}
      </span>
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-5">
        <Checkbox
          v-for="person in shownPeople"
          :key="person.id"
          class="fill-part h-8 justify-center rounded-4"
          size="md"
          :label="labelOf(person)"
          :model-value="draft.turns.includes(person.id)"
          @update:model-value="toggle(person.id, $event)"
        />
        <Button
          v-if="hiddenCount"
          class="-ms-2"
          variant="ghost"
          :label="__('Show {0} more', [hiddenCount])"
          @click="showAll = true"
        />
      </div>
    </div>
    <div v-else-if="draft.mode === 'one'" class="mt-2 flex h-10 items-center">
      <span class="w-24 shrink-0 text-base text-ink-gray-5">
        {{ __('Goes to') }}
      </span>
      <Select
        v-model="draft.one"
        class="fill-part w-56 rounded-4"
        variant="ghost"
        :options="personOptions"
        :aria-label="__('Who gets new leads')"
      />
    </div>
    <p v-if="hasInvitees" class="mt-1 ps-24 text-p-base text-ink-gray-5">
      {{ __('People invited join when they accept.') }}
    </p>

    <p v-if="splitting" class="mt-2 text-p-base text-ink-gray-6">
      {{
        __(
          'Splitting by region or product comes later. After setup, add rules in Settings › Assignment rules.',
        )
      }}
    </p>

    <PieceActions class="mt-5">
      <Button
        variant="solid"
        :label="saveLabel"
        :loading="saving"
        :disabled="!canSave"
        @click="save"
      />
      <Button
        v-if="!splitting"
        variant="ghost"
        :label="__('Split by region or product')"
        :disabled="saving"
        @click="splitting = true"
      />
      <Button
        v-if="isChange"
        variant="ghost"
        :label="__('Keep it as it was')"
        :disabled="saving"
        @click="setup.cancelChange()"
      />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import {
  getOwnerLine,
  getPeople,
  getPicked,
  getRuleType,
  getPrefillDraft,
  getPendingShareUsers,
  getSavedDraft,
  splitPicks,
} from './owners'
import { sessionStore } from '@/stores/session'
import {
  Button,
  Checkbox,
  Radio,
  RadioGroup,
  Select,
  call,
  toast,
} from 'frappe-ui'
import { computed, inject, onBeforeUnmount, reactive, ref, watch } from 'vue'

// assign_unowned_leads gives out at most 100 a call; this caps a runaway loop
const MAX_SHARE_CALLS = 50
// a site with many users shows the people picked, then this many more
const SHOWN_PEOPLE = 8

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const isChange = Boolean(state.open?.change)
const me = sessionStore().user

const people = getPeople(setup.status.data, me)
const savedDraft = getSavedDraft(setup.status.data, people, me)
const draft = reactive({ ...savedDraft, turns: [...savedDraft.turns] })
const stage = ref('pick')
// Share them shares among the users the rule was saved with
let shareUsers = []
watch(
  () => state.open?.prefill,
  (prefill) =>
    prefill &&
    stage.value === 'pick' &&
    Object.assign(draft, getPrefillDraft(prefill, draft, people)),
  { immediate: true },
)
const splitting = ref(false)
const showAll = ref(people.length <= SHOWN_PEOPLE + 2)
const saving = ref(false)
let saved = false
const previewAtOpen = { ...setupPreview.owners }

const personOptions = people.map((person) => ({
  label: labelOf(person),
  value: person.id,
}))
const picked = computed(() => getPicked(draft))
// picked when the piece opened (or by Flow since), so a person unticked keeps their place
const pickedAtOpen = new Set(draft.turns)
const isPinned = (id) => pickedAtOpen.has(id) || draft.turns.includes(id)
const shownPeople = computed(() => {
  if (showAll.value) return people
  const others = people.filter((person) => !isPinned(person.id))
  const extra = new Set(
    others.slice(0, SHOWN_PEOPLE).map((person) => person.id),
  )
  return people.filter((person) => isPinned(person.id) || extra.has(person.id))
})
const hiddenCount = computed(() => people.length - shownPeople.value.length)
const hasInvitees = computed(() =>
  picked.value.some((id) => people.find((p) => p.id === id)?.invited),
)
const canSave = computed(() => draft.mode === 'hand' || picked.value.length)
const saveLabel = computed(() => {
  if (isChange) return __('Save changes')
  return draft.mode === 'hand' ? __('Continue') : __('Turn on')
})

watch(
  () => [draft.mode, picked.value],
  () => {
    setupPreview.owners = { mode: draft.mode, users: [...picked.value] }
  },
  { immediate: true, deep: true },
)

// a reload between Turn on and the share question asks it again, from the fresh status
watch(
  () => setup.status.fetched || Boolean(setup.status.error),
  (isFresh) => {
    const data = setup.status.data
    if (!isFresh || isChange || saved) return
    shareUsers = getPendingShareUsers(data)
    if (!shareUsers.length) return
    const freshPeople = getPeople(data, me)
    Object.assign(draft, getSavedDraft(data, freshPeople, me))
    saved = true
    setup.say('ok', getOwnerLine(draft, freshPeople))
    setup.say('flow', getShareQuestion(data.unowned_leads))
    stage.value = 'share'
  },
  { immediate: true },
)

function labelOf(person) {
  return person.invited ? __('{0} (invited)', [person.name]) : person.name
}

function toggle(id, on) {
  draft.turns = on
    ? people
        .map((person) => person.id)
        .filter((entry) => entry === id || draft.turns.includes(entry))
    : draft.turns.filter((entry) => entry !== id)
}

async function save() {
  if (saving.value) return
  saving.value = true
  const { users, invitees } = splitPicks(picked.value, people)
  const line = getOwnerLine(draft, people)
  try {
    await call('crm.api.setup.owners.save_lead_owner_rule', {
      users,
      rule: getRuleType(setup.status.data),
      invitees,
    })
    saved = true
    const count = setup.status.data?.unowned_leads ?? 0
    const applying = __('Turning on the rule')
    if (isChange || !users.length || !count) {
      await setup.finishPiece('owners', { line, applying })
      return
    }
    shareUsers = users
    // the cached status takes the rule, so a reload asks the share question again
    setup.status.reload().catch(() => {})
    await setup.sayDone(line, { applying })
    setup.say('flow', getShareQuestion(count))
    stage.value = 'share'
  } catch (failure) {
    showError(failure)
  } finally {
    saving.value = false
  }
}

function getShareQuestion(count) {
  return count === 1
    ? __('1 lead has no owner yet. Share it out the same way?')
    : __('{0} leads have no owner yet. Share them out the same way?', [
        count.toLocaleString(),
      ])
}

/* Only users get leads now; people invited get new ones once they join. */
async function share() {
  if (saving.value) return
  saving.value = true
  const users = shareUsers
  try {
    let assigned = 0
    let remaining = 0
    // a lead that fails stays unowned, so later calls name it again
    const failed = new Set()
    for (let calls = 0; calls < MAX_SHARE_CALLS; calls++) {
      const result = await call('crm.api.setup.owners.assign_unowned_leads', {
        users,
      })
      assigned += result.assigned
      result.failed.forEach((lead) => failed.add(lead))
      remaining = result.remaining
      if (!result.assigned || remaining <= 0) break
    }
    await setup.finishPiece('owners', {
      line: getSharedLine(assigned, failed.size + Math.max(remaining, 0)),
      applying: assigned ? __('Assigning owners') : undefined,
    })
  } catch (failure) {
    showError(failure)
  } finally {
    saving.value = false
  }
}

/* `left`: leads that could not take an owner, or that were past the last call. */
function getSharedLine(assigned, left) {
  const line =
    assigned === 1
      ? __('1 lead shared out')
      : __('{0} leads shared out', [assigned.toLocaleString()])
  if (!left) return line
  return left === 1
    ? __('{0} · 1 still has no owner', [line])
    : __('{0} · {1} still have no owner', [line, left.toLocaleString()])
}

function leave() {
  setup.finishPiece('owners', {
    line: __('Leads with no owner stay as they are'),
  })
}

function showError(failure) {
  toast.error(failure?.messages?.[0] || __('Could not save. Try again.'))
}

// left without saving: the preview goes back to what it showed
onBeforeUnmount(() => {
  if (saved) return
  setupPreview.owners = previewAtOpen
})
</script>
