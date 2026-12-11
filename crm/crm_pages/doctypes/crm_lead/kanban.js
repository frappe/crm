import { WEBSITE_COLUMN } from '@pages/doctypes/listColumns'

// A lead card draws its website as the list does, counts its emails,
// comments, notes and tasks, and adds a note, task or call from "+"
export default {
  columns: { website: WEBSITE_COLUMN },
  counts: ['emails', 'comments', 'notes', 'tasks'],
  cardActions: ['note', 'task', 'call'],
}
