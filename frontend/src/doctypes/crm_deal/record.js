import { getWhatsAppTab } from '@/components/Activities/whatsAppTab'

export class CRMDeal {
  onRender() {
    this.tabs = [getWhatsAppTab(this.router)]
    // CRMDeal.get_additional_activities adds these rows to the deal's timeline
    this.activityTabs = ['calls', 'tasks', 'notes']
  }
}
