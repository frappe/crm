import { defineStore } from 'pinia'
import { getCurrentInstance } from 'vue'

export const globalStore = defineStore('crm-global', () => {
  const app = getCurrentInstance()
  const { $dialog, $socket } = app.appContext.config.globalProperties

  let callMethod = () => {}

  function setMakeCall(value) {
    callMethod = value
  }

  /** Call `number`; `medium` (Twilio or Exotel) skips the choice of medium. */
  function makeCall(number, medium = null) {
    callMethod(number, medium)
  }

  return {
    $dialog,
    $socket,
    makeCall,
    setMakeCall,
  }
})
