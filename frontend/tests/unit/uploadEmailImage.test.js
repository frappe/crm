import { describe, it, expect, vi } from 'vitest'

const uploads = vi.hoisted(() => [])

vi.mock('frappe-ui', () => ({
  useFileUpload: () => ({
    upload: (file, options) => {
      uploads.push(options)
      return Promise.resolve({ file_url: `/files/${file.name}` })
    },
  }),
}))

vi.mock(
  'frappe-ui/editor',
  () => new Proxy({}, { get: () => ({}), has: () => true }),
)
vi.mock('@/components/editor/EditorMoreMenu.vue', () => ({ default: {} }))

import { uploadEmailImage, uploadFile } from '@/components/editor/config'

describe('uploadEmailImage', () => {
  it('uploads an inline email image as a public file', async () => {
    uploads.length = 0
    await uploadEmailImage(new File(['x'], 'pic.png'), 'CRM Lead', 'LEAD-1')
    expect(uploads[0].private).toBe(false)
  })

  it('leaves other editor uploads private by default', async () => {
    uploads.length = 0
    await uploadFile(new File(['x'], 'pic.png'), 'CRM Lead', 'LEAD-1')
    expect(uploads[0].private).toBe(true)
  })
})
