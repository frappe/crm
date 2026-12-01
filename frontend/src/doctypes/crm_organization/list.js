import { website } from '@/utils'

export class CRMOrganization {
  onRender() {
    // the host only, as the Organizations page showed it
    this.columns = [
      { fieldname: 'website', format: (value) => website(value) || '' },
    ]
  }
}
