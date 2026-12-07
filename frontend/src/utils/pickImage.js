import { validateIsImageFile } from '@/utils'
import { FileUploadHandler, toast } from 'frappe-ui'

/**
 * Pick an image file and upload it, as a record's image tile does where it
 * is not on screen (the palette's Change image). Resolves to the file's URL,
 * or null when no image was picked or the upload failed.
 */
export async function pickImage() {
  const file = await pickFile('image/*')
  if (!file) return null
  const error = validateIsImageFile(file)
  if (error) {
    toast.error(error)
    return null
  }
  try {
    const uploaded = await new FileUploadHandler().upload(file, {})
    return uploaded.file_url
  } catch (uploadError) {
    toast.error(uploadError.message || __('Could not upload the image'))
    return null
  }
}

function pickFile(accept) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), {
      type: 'file',
      accept,
    })
    input.addEventListener('change', () => resolve(input.files[0] || null))
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
