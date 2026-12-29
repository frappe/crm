<!-- Add existing: pick a record of `doctype` and point its `fieldname` at this record. A Dialog on a computer, a sheet with the phone picker on a phone. -->
<template>
  <SheetDialog v-model:open="open" :title="__('Add existing {0}', [label])">
    <div class="flex flex-col gap-3">
      <Link
        v-model="picked"
        :doctype="doctype"
        :filters="{ [fieldname]: ['!=', value] }"
        :placeholder="__('Search {0}', [label])"
      />
      <p v-if="linkedElsewhere" class="text-p-sm text-ink-amber-6">
        {{
          __('{0} is linked to {1}. Adding it here moves it from {1}.', [
            picked,
            linkedElsewhere,
          ])
        }}
      </p>
    </div>
    <template #actions>
      <Button
        class="w-full"
        variant="solid"
        :size="isPhone ? 'lg' : 'sm'"
        :label="linkedElsewhere ? __('Move here') : __('Add')"
        :disabled="!picked || checking"
        :loading="linking"
        @click="add"
      />
    </template>
  </SheetDialog>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import SheetDialog from '@/components/SheetDialog.vue'
import { isPhone, providePhonePickers } from '@/composables/phone'
import { useLinkExisting } from '@/data/linkedList'
import { Button } from 'frappe-ui'
import { watch } from 'vue'

const props = defineProps({
  // the doctype listed, its Link field that points here, and this record's name
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  value: { type: String, required: true },
  // what one record is called, translated
  label: { type: String, required: true },
})

const emit = defineEmits(['linked'])

const open = defineModel('open', { type: Boolean, default: false })

providePhonePickers()
// a record linked elsewhere moves only after the dialog says so, so Add waits for the check
const { picked, linkedElsewhere, checking, linking, link } =
  useLinkExisting(props)

watch(open, (isOpen) => isOpen || (picked.value = ''))

async function add() {
  if (!(await link())) return
  open.value = false
  emit('linked')
}
</script>
