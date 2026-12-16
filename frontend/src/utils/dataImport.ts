import type { DataImportDoc } from '@framework/ui/components/DataImport'

export type ImportListQuery = {
  import?: string
  import_field?: string
  import_user?: string
  import_from?: string
  import_to?: string
}

// the URL keys of a list filtered to one import's records
export const importQueryKeys: (keyof ImportListQuery)[] = [
  'import',
  'import_field',
  'import_user',
  'import_from',
  'import_to',
]

// "Go to list" shows only what one import touched: records its user created
// (or, for updates, changed) between making the import and its last finish.
export function importListQuery(
  dataImport: Partial<DataImportDoc>,
): ImportListQuery {
  const { name, owner, creation, modified, import_type } = dataImport
  return {
    import: name,
    import_field:
      import_type === 'Insert New Records' ? 'creation' : 'modified',
    import_user: owner,
    import_from: creation,
    import_to: modified,
  }
}

export function importListFilters(query: ImportListQuery) {
  const { import_field, import_user, import_from, import_to } = query
  if (!query.import || !import_user || !import_from || !import_to) return {}
  const range = ['between', [import_from, import_to]]
  if (import_field === 'modified') {
    return { modified_by: import_user, modified: range }
  }
  return { owner: import_user, creation: range }
}

export function withoutImportQuery(query: Record<string, unknown>) {
  const rest = { ...query }
  for (const key of importQueryKeys) delete rest[key]
  return rest
}
