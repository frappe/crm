import { FileUploadHandler, call } from 'frappe-ui'

/*
 * A screenshot of the site's own form, for `crm.api.setup.read_form_image`:
 * what it takes, and the private upload the API deletes once read.
 */

// what read_form_image reads; keep in step with form_image.IMAGE_TYPES and IMAGE_MAX_BYTES
export const SHOT_TYPES = ['.png', '.jpg', '.jpeg', '.webp']
export const SHOT_MAX_BYTES = 5_000_000

/* Why the file can't be read as a screenshot; '' when it can. */
export function getShotProblem(file) {
  const name = String(file?.name || '').toLowerCase()
  if (!SHOT_TYPES.some((extension) => name.endsWith(extension)))
    return __('Use a PNG, JPG or WebP image of the form')
  if (file.size > SHOT_MAX_BYTES) return __('Use an image under 5 MB')
  return ''
}

export async function uploadShot(file) {
  const uploaded = await new FileUploadHandler().upload(file, { private: true })
  return uploaded.file_url
}

/* A Stop after the upload: the read that would delete the upload never runs, so delete it. */
export function discardShot(fileUrl) {
  call('crm.api.setup.discard_form_image', { file_url: fileUrl }).catch(
    () => {},
  )
  return null
}

/* An image pasted from the clipboard, such as a fresh screenshot; null for text. */
export function getPastedImage(event) {
  const files = [...(event.clipboardData?.files ?? [])]
  return files.find((file) => file.type.startsWith('image/')) ?? null
}
