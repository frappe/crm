import RecordBodySkeleton from '@/components/GenericRecord/RecordBodySkeleton.vue'

// A doctype folder's RecordBodySkeleton.vue is its record body's skeleton. It
// ships with the record dialog, not with record.js, so the dialog's first frame
// already has the body's shape while record.js and the record load.
const modules = import.meta.glob(
  '../../../crm/crm_pages/doctypes/*/RecordBodySkeleton.vue',
  { eager: true },
)

const SKELETONS = Object.fromEntries(
  Object.entries(modules).map(([path, module]) => [
    path.split('/').at(-2),
    module,
  ]),
)

/**
 * `doctype`'s record body skeleton, `{ component, hasPhoneMain }`. The
 * component takes `record`: the record once loaded, else the list row it was
 * opened from, else null. `hasPhoneMain(record, { canWrite })` says whether
 * the body will have a main button, so a phone sheet's footer keeps its place;
 * the file's own `hasPhoneMain` export, else never. Without a file of its own,
 * the default skeleton, and `isOwn` is false.
 */
export function getRecordBodySkeleton(doctype) {
  // the folder name, as data/script.js finds record.js
  const folder = (doctype || '').toLowerCase().replaceAll(' ', '_')
  const module = Object.hasOwn(SKELETONS, folder) ? SKELETONS[folder] : null
  return {
    component: module?.default || RecordBodySkeleton,
    hasPhoneMain: module?.hasPhoneMain || (() => false),
    isOwn: Boolean(module),
  }
}
