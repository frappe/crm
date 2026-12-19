import { FileUploadHandler } from 'frappe-ui'
import { ref } from 'vue'

// what Data Import reads
export const SHEET_TYPES = ['.csv', '.xlsx', '.xls']

/* Uploads a sheet as a private file, with its progress in percent. */
export function useSheetUpload() {
  const uploading = ref(false)
  const progress = ref(0)
  const fileName = ref('')

  /* The uploaded file's URL; throws with a message the piece can show. */
  async function upload(file) {
    if (!isSheet(file.name)) {
      throw new Error(__('Use a CSV or Excel file'))
    }
    fileName.value = file.name
    progress.value = 0
    uploading.value = true
    const uploader = new FileUploadHandler()
    uploader.on('progress', ({ uploaded, total }) => {
      progress.value = total ? Math.floor((uploaded / total) * 100) : 0
    })
    try {
      const uploaded = await uploader.upload(file, { private: true })
      return uploaded.file_url
    } finally {
      uploading.value = false
    }
  }

  return { uploading, progress, fileName, upload }
}

export function isSheet(name) {
  const lower = String(name || '').toLowerCase()
  return SHEET_TYPES.some((extension) => lower.endsWith(extension))
}
