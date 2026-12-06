# Farming Simulator Beacon Light for Bitfocus Companion

Use Companion button feedback to flash or rotate the Farming Simulator 22 USB Beacon Light. The beacon appears under **Surfaces** in Companion and can connect directly or through Companion Satellite.

## Install

Download `farming-simulator-beacon-1.0.0.tgz` from the [GitHub release](https://github.com/Sam-D03/companion-surface-farming-simulator-beacon/releases/tag/v1.0.0).

- **Companion** — Import the `.tgz` from **Modules**, then add **Farming Simulator Beacon Light** as a surface integration.
- **Companion Satellite on Windows** — Extract the `.tgz` and copy its `farming-simulator-beacon` folder into `C:\Program Files\Companion Satellite\resources\modules`. Restart Satellite, then enable **Farming Simulator Beacon Light** in its surface plugins list.

Use one app to control the USB beacon at a time. Both workflows were tested on Windows with Companion 5.1.3, Satellite 3.4.0, and the USB beacon with vendor ID `340D` and product ID `1710`.

## Set the watched buttons

1. On the Companion server, turn on **Settings → Protocols → Satellite → Enable Button Subscriptions API**. Use the Satellite listener on a network accessible to trusted clients.
2. In **Surfaces**, open **Farming Simulator Beacon Light**. Enter one `page/row/column` address for **Flash** and another for **Rotate**. For example, `1/0/0` is the top-left button on page 1. Leave an address blank to disable that mode.
3. Give each watched button a black background and use feedback to change its background to any other colour when active.

Flash takes priority when both buttons are active. Rotate resumes if its button is still active after Flash clears. When both are black, the light switches off. The module keeps watching the same addresses as you navigate between pages.

See [module help](companion/HELP.md) for custom Companion ports and Satellite profiles.

## Build

Use Node.js 22.21 or later in the 22.x series.

```sh
npm ci
npm test
npm run package
```

The build generates an importable `.tgz` in the repository root.
