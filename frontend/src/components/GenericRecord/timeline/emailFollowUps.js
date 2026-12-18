import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { followUpPresets } from '@/utils/task'
import { toast } from 'frappe-ui'
import { computed } from 'vue'

/**
 * An email row's follow-up menu groups: "Follow up in" presets and the task
 * form. `record` is a ref of `{ doctype, name }`, `email` a ref of the email's data.
 */
export function useEmailFollowUps(record, email, changed) {
  const { addFollowUp, recordCreated } = useAddFollowUp('email')

  const followUpFields = () => ({
    doctype: record.value.doctype,
    docname: record.value.name,
    title: __('Follow up on: {0}', [email.value.subject]),
  })

  async function followUp(dueDate) {
    try {
      await addFollowUp({ ...followUpFields(), dueDate })
      changed()
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not add the follow-up'))
    }
  }

  return computed(() => [
    {
      label: __('Follow up in'),
      items: followUpPresets().map((preset) => ({
        label: preset.label,
        icon: 'lucide-calendar-clock',
        onClick: () => followUp(preset.date),
      })),
    },
    {
      items: [
        {
          label: __('Follow up with more options…'),
          icon: 'lucide-list-plus',
          onClick: () =>
            openFollowUpForm({
              ...followUpFields(),
              afterInsert: () => {
                recordCreated(record.value.doctype)
                changed()
              },
            }),
        },
      ],
    },
  ])
}
