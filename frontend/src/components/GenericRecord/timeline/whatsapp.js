/**
 * What a feed with WhatsApp rows provides: `{ messages, senderName }`, the
 * thread's useMessages controller and the customer's name.
 */
export const WHATSAPP_THREAD = Symbol('whatsappThread')

/** A whatsapp app message as a timeline row, which sorts by its time with the record's emails and calls. */
export function toWhatsAppRow(message) {
  return {
    type: 'whatsapp',
    key: `whatsapp-${message.name}`,
    name: message.name,
    timestamp: message.creation,
    data: message,
  }
}
