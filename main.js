import { HID } from 'node-hid'
import { Beacon, PRODUCT_ID, VENDOR_ID } from './beacon.js'
import { ButtonSubscriptions, LOCATION_PATTERN, parseLocation } from './button-subscriptions.js'

const PRODUCT_NAME = 'Farming Simulator Beacon Light'
const surfaces = new Set()
const configFields = [
  {
    id: 'flashLocation',
    type: 'textinput',
    label: 'Flash button location',
    default: '',
    regex: LOCATION_PATTERN,
    tooltip: 'Page/row/column (for example 1/0/0). Leave blank to disable Flash.',
  },
  {
    id: 'rotateLocation',
    type: 'textinput',
    label: 'Rotate button location',
    default: '',
    regex: LOCATION_PATTERN,
    tooltip: 'Page/row/column (for example 2/0/0). Leave blank to disable Rotate.',
  },
]

class BeaconSurface {
  productName = PRODUCT_NAME
  #beacon
  #ready = false
  #flash
  #rotate
  #buttons = new ButtonSubscriptions((effect) => this.#beacon?.setEffect(effect))

  constructor(surfaceId, path, context) {
    this.surfaceId = surfaceId
    this.path = path
    this.context = context
  }

  async init() {
    const device = new HID(this.path)
    this.#beacon = new Beacon(device, (error) => this.context.disconnect(error))
    if (!this.#beacon.setEffect('off')) throw new Error('Could not initialize the beacon over USB')
    surfaces.add(this)
  }

  async ready() {
    this.#ready = true
    this.#buttons.watch(this.#flash, this.#rotate)
  }

  async updateConfig(config) {
    this.#flash = parseLocation(config.flashLocation)
    this.#rotate = parseLocation(config.rotateLocation)
    if (this.#ready) this.#buttons.watch(this.#flash, this.#rotate)
  }

  async showStatus() {
    this.#ready = false
    this.#buttons.stop()
  }

  async close() {
    await this.showStatus()
    this.#beacon?.close()
    this.#beacon = undefined
    surfaces.delete(this)
  }

  // The surface has no keys or display. The two absolute addresses drive its output.
  async setBrightness() {}
  async blank() {}
  async draw() {}
}

export default {
  async init() {},

  async destroy() {
    await Promise.all([...surfaces].map((surface) => surface.close()))
  },

  checkSupportsHidDevice(device) {
    if (device.vendorId !== VENDOR_ID || device.productId !== PRODUCT_ID) return null
    if (device.usagePage !== undefined && device.usagePage !== 0xffff) return null
    return {
      surfaceId: `farming-simulator-beacon:${device.serialNumber || device.path}`,
      description: PRODUCT_NAME,
      pluginInfo: { path: device.path },
    }
  },

  async openSurface(surfaceId, { path }, context) {
    return {
      surface: new BeaconSurface(surfaceId, path, context),
      registerProps: {
        brightness: false,
        surfaceLayout: { stylePresets: { default: {} }, controls: {} },
        pincodeMap: null,
        configFields,
        location: null,
      },
    }
  },
}
