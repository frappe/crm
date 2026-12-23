import { threadSubject } from '@/utils/inbox'
// the server's thread_subject (crm/api/inbox/items.py) checks the same cases
import cases from '../../../crm/tests/thread_subject_cases.json'

describe('threadSubject', () => {
  it.each(cases)('%j is thread %j', (subject, thread) => {
    expect(threadSubject(subject)).toBe(thread)
  })
})
