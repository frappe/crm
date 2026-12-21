import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'
import { getFormToOpen, isLinkLater } from '../pieces/form/savedForm'

export default defineStep({
  key: 'form',
  kind: 'branch',
  section: 'leads',
  label: () => __('Website form'),
  short: () => __('Form'),
  // kept a form of the site's own: linking it is what is left
  todo: () =>
    isLinkLater()
      ? __('Link your website form')
      : __('Put a form on your website'),
  // the first frame is the question: does the site have a form already?
  piece: definePiece(() => import('../pieces/FormPiece.vue'), {
    height: 140,
  }),
  say: {
    ask: () => [
      __(
        'Website form: a contact form on your site whose entries land in the CRM as leads.',
      ),
    ],
    back: () => __('Back to your web form.'),
    change: () => __('Changing your web form.'),
    skipped: () =>
      isLinkLater()
        ? __('Using your own form · link it later')
        : __('Web form skipped for now'),
  },
  result: (status) => {
    const form = (status.forms ?? []).findLast(
      (entry) => entry.name === getFormToOpen(status.forms)?.name,
    )
    return form?.route
      ? __('Form published · /crm-form/{0}', [form.route])
      : __('Form published')
  },
  preview: { scene: 'form', wide: true },
  toFlow: (preview) => ({
    title: preview.form.title,
    fields: [...preview.form.fields],
  }),
})
