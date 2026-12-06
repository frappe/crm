// An old-format class script on CRM Deal, kept next to the page script. It
// replaces the header store, as old scripts do; page script items stay.
class CRMDeal {
  onRender() {
    this.header = [
      {
        label: 'Old class button',
        onClick: () => toast.success('The class script still runs'),
      },
    ]
  }
}
