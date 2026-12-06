import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { Beacon } from '../beacon.js'
import { ButtonSubscriptions, parseLocation } from '../button-subscriptions.js'

test('absolute location uses page, row, column and rejects invalid input', () => {
  assert.equal(parseLocation(' 2/00/3 '), '2/0/3')
  for (const value of ['', '0/0/0', '1/-1/0', '1/0', '1/0/0\nPING', '1/9007199254740992/0', null]) {
    assert.equal(parseLocation(value), null, String(value))
  }
})

test('USB output changes modes, deduplicates unchanged states and turns off on close', () => {
  const reports = []
  let closed = false
  const device = {
    write: (packet) => reports.push(packet) && packet.length,
    close: () => { closed = true },
  }
  const beacon = new Beacon(device, (err) => { throw err })
  beacon.setEffect('off')
  beacon.setEffect('rotate')
  beacon.setEffect('rotate')
  beacon.setEffect('flash')
  beacon.close()
  assert.deepEqual(reports.map((packet) => packet[2]), [0, 1, 7, 0, 0, 0])
  assert.ok(closed)
})

test('subscriptions arbitrate independent colours and clear the beacon after a connection loss', { timeout: 7000 }, async () => {
  const received = []
  const effects = []
  const sockets = new Set()
  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => received.push(chunk))
    socket.write('BEGIN ApiVersion=1.14.0\r\nCAPS SUBSCRIPTIONS=1\r\n')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const client = new ButtonSubscriptions((effect) => effects.push(effect), () =>
    new URL(`tcp://127.0.0.1:${server.address().port}`),
  )
  const waitFor = async (condition) => {
    for (let attempt = 0; attempt < 100 && !condition(); attempt++) await delay(10)
    assert.ok(condition())
  }
  try {
    client.watch('1/0/0', '12/2/1')
    await waitFor(() => received.join('').includes('ADD-SUB SUBID=rotate LOCATION=12/2/1 COLORS=hex'))
    assert.match(received.join(''), /ADD-SUB SUBID=flash LOCATION=1\/0\/0 COLORS=hex/)
    const [socket] = sockets
    socket.write('SUB-STATE SUBID=rotate TYPE=BUTTON COLOR=#000001\nSUB-ST')
    await delay(20)
    assert.deepEqual(effects, ['off'])
    socket.write('ATE SUBID=flash TYPE=BUTTON COLOR=#000000 TEXTCOLOR=#ffffff\r\n')
    await waitFor(() => effects.at(-1) === 'rotate')
    socket.write('SUB-STATE SUBID=flash TYPE="BUTTON" COLOR="#ff0000"\n')
    await waitFor(() => effects.at(-1) === 'flash')
    socket.write('SUB-STATE SUBID=flash TYPE=BUTTON COLOR=000000\n')
    await waitFor(() => effects.at(-1) === 'rotate')
    socket.destroy()
    await waitFor(() => effects.at(-1) === 'off')
    assert.deepEqual(effects, ['off', 'rotate', 'flash', 'rotate', 'off'])
  } finally {
    client.stop()
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => server.close(resolve))
  }
})
