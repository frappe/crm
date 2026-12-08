import { WEBSITE_COLUMN } from '@/doctypes/listColumns'
import { ACTIVITY_TABS } from '@/doctypes/salesActivities'

// A deal card draws its website as the list does, counts its emails,
// comments, notes and tasks, and adds a note, task or call from "+"
export class CRMDeal {
  onRender() {
    this.columns = [WEBSITE_COLUMN]
    this.counts = ['emails', 'comments', 'notes', 'tasks']
    this.activityTabs = ACTIVITY_TABS
  }
}
