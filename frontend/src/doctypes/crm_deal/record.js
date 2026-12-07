import { whatsAppTab } from '@/components/Activities/whatsAppTab'

export class CRMDeal {
  onRender() {
    this.tabs = [whatsAppTab]
    // CRMDeal.get_additional_activities adds these rows to the deal's timeline
    this.activityTabs = ['calls', 'tasks', 'notes']
  }
}
