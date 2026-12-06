import { readFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { basename, join } from 'node:path'

const LOCAL_ENDPOINT = 'tcp://127.0.0.1:16622'
const HEARTBEAT_MS = 2000
const TIMEOUT_MS = 6500
const RETRY_MS = 3000

export const LOCATION_PATTERN = '^(?:[1-9][0-9]*/[0-9]+/[0-9]+)?$'

export function parseLocation(value) {
  if (typeof value !== 'string') return null
  const location = value.trim()
  if (!location || !new RegExp(LOCATION_PATTERN).test(location)) return null
  const components = location.split('/').map(Number)
  return components.every(Number.isSafeInteger) ? components.join('/') : null
}

function isNonBlack(color) {
  return /^#?[\da-f]{6}$/i.test(color ?? '') && Number.parseInt(color.replace(/^#/, ''), 16) !== 0
}

export function resolveEndpoint() {
  const override = process.env.FS_BEACON_COMPANION_ENDPOINT
  if (override) return new URL(override)

  const satelliteProcess = basename(process.argv[1] ?? '') === 'surface-entrypoint.mjs'
  const profile = process.env.FS_BEACON_SATELLITE_CONFIG ??
    (satelliteProcess && process.platform === 'win32' && process.env.APPDATA
      ? join(process.env.APPDATA, 'satellite', 'config.json')
      : undefined)
  if (!profile) return new URL(LOCAL_ENDPOINT)

  const config = JSON.parse(readFileSync(profile, 'utf8').replace(/^\uFEFF/, ''))
  if (config.remoteProtocol === 'ws') return new URL(config.remoteWsAddress)
  const host = config.remoteIp || '127.0.0.1'
  const address = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return new URL(`tcp://${address}:${config.remotePort || 16622}`)
}

function connect(endpoint, receive, ended) {
  if (endpoint.protocol === 'tcp:') {
    const socket = createConnection({
      host: endpoint.hostname.replace(/^\[|\]$/g, ''),
      port: Number(endpoint.port || 16622),
    })
    socket.setEncoding('utf8')
    socket.setNoDelay(true)
    socket.on('data', receive)
    socket.once('error', ended)
    socket.once('close', () => ended())
    return {
      send: (message) => socket.write(message),
      close: () => socket.destroy(),
    }
  }
  if (!['ws:', 'wss:'].includes(endpoint.protocol)) {
    throw new Error('Companion endpoint must use TCP, WS, or WSS')
  }
  const socket = new WebSocket(endpoint)
  socket.addEventListener('message', (event) => receive(event.data))
  socket.addEventListener('error', () => ended(new Error('Companion WebSocket error')))
  socket.addEventListener('close', () => ended())
  return {
    send: (message) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(message)
    },
    close: () => socket.close(),
  }
}

export class ButtonSubscriptions {
  #locations = new Map()
  #connection
  #heartbeat
  #retry
  #warning

  constructor(onEffect, endpoint = resolveEndpoint) {
    this.onEffect = onEffect
    this.endpoint = endpoint
  }

  watch(flash, rotate) {
    const locations = new Map(Object.entries({ flash, rotate }).filter(([, location]) => location))
    if (['flash', 'rotate'].every((mode) => locations.get(mode) === this.#locations.get(mode))) return
    this.stop()
    this.#locations = locations
    if (locations.size) this.#start()
  }

  stop() {
    clearInterval(this.#heartbeat)
    clearTimeout(this.#retry)
    const connection = this.#connection
    this.#connection = undefined
    connection?.close()
    this.#locations = new Map()
    this.onEffect('off')
  }

  #start() {
    const states = new Map()
    let lineBuffer = ''
    let subscribed = false
    const started = performance.now()
    let lastReceived = started
    let connection

    const send = (line) => connection.send(`${line}\n`)
    const end = (error) => {
      if (this.#connection === connection) this.#lostConnection(error)
    }
    const receive = (data) => {
      if (this.#connection !== connection || typeof data !== 'string') return
      lineBuffer += data
      let newline = lineBuffer.indexOf('\n')
      while (newline !== -1) {
        const line = lineBuffer.slice(0, newline).trimEnd()
        lineBuffer = lineBuffer.slice(newline + 1)
        lastReceived = performance.now()
        if (line.startsWith('CAPS ') && !subscribed) {
          if (!/\bSUBSCRIPTIONS=(?:1|true)(?:\s|$)/i.test(line)) {
            end(new Error('Enable Button Subscriptions API in Companion’s Satellite protocol settings'))
            return
          }
          subscribed = true
          for (const [mode, location] of this.#locations) {
            send(`ADD-SUB SUBID=${mode} LOCATION=${location} COLORS=hex`)
          }
        } else if (line === 'PING' || line.startsWith('PING ')) {
          send(`PONG${line.slice(4)}`)
        } else if (line.startsWith('ADD-SUB ERROR ')) {
          end(new Error(`Companion rejected a beacon button subscription: ${line}`))
          return
        } else if (subscribed && line.startsWith('SUB-STATE ')) {
          const mode = /\bSUBID="?([a-z]+)"?(?:\s|$)/.exec(line)?.[1]
          if (this.#locations.has(mode)) {
            const type = /\bTYPE="?([A-Z]+)"?(?:\s|$)/.exec(line)?.[1]
            const color = /\bCOLOR="?(#?[\da-f]{6})"?(?:\s|$)/i.exec(line)?.[1]
            states.set(mode, type === 'BUTTON' && isNonBlack(color))
            if (states.size === this.#locations.size) {
              this.#warning = undefined
              this.onEffect(states.get('flash') ? 'flash' : states.get('rotate') ? 'rotate' : 'off')
            }
          }
        }
        newline = lineBuffer.indexOf('\n')
      }
      if (lineBuffer.length > 16384) end(new Error('Invalid Companion Satellite message'))
    }

    try {
      connection = connect(this.endpoint(), receive, end)
      this.#connection = connection
      this.#heartbeat = setInterval(() => {
        const now = performance.now()
        const waitingForSnapshot = states.size < this.#locations.size
        if (now - lastReceived > TIMEOUT_MS || (waitingForSnapshot && now - started > TIMEOUT_MS)) {
          end(new Error('Companion subscription connection timed out'))
        } else {
          send('PING')
        }
      }, HEARTBEAT_MS).unref()
    } catch (error) {
      this.#lostConnection(error)
    }
  }

  #lostConnection(error) {
    const locations = this.#locations
    this.stop()
    this.#locations = locations
    const warning = error?.message
    if (warning && warning !== this.#warning) console.warn('Farming Simulator Beacon Light:', warning)
    this.#warning = warning
    if (locations.size) this.#retry = setTimeout(() => this.#start(), RETRY_MS).unref()
  }
}
