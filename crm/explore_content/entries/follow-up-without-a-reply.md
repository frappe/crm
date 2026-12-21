---
{
  "id": "follow-up-without-a-reply",
  "kind": "guide",
  "title": "Follow up when a lead hasn't replied",
  "summary": "Create a workflow that alerts the owner after three days without a reply.",
  "locale": "en",
  "keywords": [
    "send reminder if no response",
    "nudge",
    "automatic follow up",
    "reply",
    "three days"
  ],
  "related": [
    "workflow-automations",
    "response-deadlines"
  ],
  "action": "workflow-automations",
  "docs": "https://docs.frappe.io/crm/automations/getting-started",
  "topic": "automation"
}
---

## Build the workflow

1. Open **Workflow Automations** and create a workflow for leads with an event that fits your outreach process.
2. Add a **Wait for reply** block with a three-day timeout.
3. On the timeout path, add a notification for the lead owner and include enough context for them to follow up.
4. Use the workflow's test run to verify the branches before enabling it.

You need access to Workflow Automations. Start with a test lead so you can check each path before using the workflow in production.
