// A doctype folder's RecordBodySkeleton.vue is its record body's skeleton. It
// ships with the record dialog, not with record.js, so the dialog's first frame
// already has the body's shape while record.js and the record load.
const files = import.meta.glob('./*/RecordBodySkeleton.vue', {
  eager: true,
  import: 'default',
})

const SKELETONS = Object.fromEntries(
  Object.entries(files).map(([path, component]) => [
    path.split('/')[1],
    component,
  ]),
)

/** `doctype`'s own record body skeleton, null without one. */
export function getRecordBodySkeleton(doctype) {
  // the folder name, as data/script.js finds record.js
  const folder = (doctype || '').toLowerCase().replaceAll(' ', '_')
  return Object.hasOwn(SKELETONS, folder) ? SKELETONS[folder] : null
}
