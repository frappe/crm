import { defineStep, toEditedPart } from './defineStep'
import { definePiece } from '../pieceLoader'
import { getSavedDraft } from '../website'

export default defineStep({
  key: 'website',
  section: 'website',
  piece: definePiece(() => import('../pieces/WebsitePiece.vue')),
  say: {
    // the piece asks it, with the suggested domain in place
    ask: () => [],
    asked: () => [__('What is your website?')],
    back: () => __('Back to your website.'),
    change: () => __('Changing your company details.'),
    skipped: () => __('No website'),
  },
  result: (status) =>
    status.brand?.brand_name
      ? __('Brand saved · {0}', [status.brand.brand_name])
      : __('Brand saved'),
  preview: { scene: 'brand' },
  toFlow: (preview) => ({ brand_name: preview.brand.name }),
  // the piece keeps its draft in a reactive of its own (website.js getSavedDraft), not in useStep
  draft: {
    part: 'brand',
    label: () => __('Brand'),
    icon: 'lucide-globe',
    toPiece: ({ values }) =>
      getSavedDraft({
        name: values.brand_name,
        logo: values.brand_logo,
        favicon: values.favicon,
      }),
    toPart: (draft, part) =>
      toEditedPart(part, {
        brand_name: draft.name.trim(),
        brand_logo: draft.logo,
        favicon: draft.favicon,
      }),
    line: ({ values }) => values.brand_name || __('Your brand'),
  },
})
