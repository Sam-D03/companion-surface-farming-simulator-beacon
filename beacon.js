export const VENDOR_ID = 0x340d
export const PRODUCT_ID = 0x1710

// The same HID reports used by ED Beacon Companion for this hardware.
const REPORTS = {
  off: [0x00, 0xff, 0x00, 0x00, 0x64, 0x00, 0x32, 0x9e, 0xd7, 0x0d],
  rotate: [0x00, 0xff, 0x01, 0x66, 0xc8, 0xff, 0xad, 0x52, 0x81, 0xd6],
  flash: [0x00, 0xff, 0x07, 0xff, 0x50, 0xff, 0x1c, 0x8e, 0xb0, 0xb8],
}

export class Beacon {
  #effect
  #refresh
  #stopTimers = []
  #device

  constructor(device, onError) {
    this.#device = device
    this.onError = onError
  }

  setEffect(effect) {
    if (!this.#device) return false
    if (this.#effect === effect) return true
    this.#effect = effect
    this.#clearTimers()
    if (!this.#write(effect)) return false

    if (effect === 'off') {
      this.#stopTimers = [100, 500].map((delay) =>
        setTimeout(() => this.#write('off'), delay).unref(),
      )
    } else {
      this.#refresh = setInterval(() => this.#write(effect), 4000).unref()
    }
    console.info(`Farming Simulator Beacon Light: ${effect}`)
    return true
  }

  close() {
    this.#clearTimers()
    const device = this.#device
    if (!device) return
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!this.#write('off')) return
    }
    this.#release()
  }

  #write(effect) {
    try {
      const report = REPORTS[effect]
      const bytes = this.#device.write([...report])
      if (bytes < report.length) throw new Error(`Incomplete beacon report (${bytes} bytes)`)
      return true
    } catch (error) {
      this.#clearTimers()
      this.#release()
      this.onError(error)
      return false
    }
  }

  #release() {
    const device = this.#device
    this.#device = undefined
    try {
      device?.close()
    } catch (error) {
      console.warn('Could not close the beacon USB handle:', error.message)
    }
  }

  #clearTimers() {
    clearInterval(this.#refresh)
    for (const timer of this.#stopTimers) clearTimeout(timer)
    this.#stopTimers = []
  }
}
