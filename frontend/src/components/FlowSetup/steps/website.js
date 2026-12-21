import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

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
})
