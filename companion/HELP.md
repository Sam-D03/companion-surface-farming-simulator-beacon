# Farming Simulator Beacon Light

In **Surfaces**, open **Farming Simulator Beacon Light** and fill in **Flash button location** and **Rotate button location**. Enter Companion's page/row/column address, such as `3/0/1`. Page numbers start at 1, and rows and columns start at 0. Leave a field blank to disable that mode.

Set each watched button's normal background to black (`#000000`), then use its feedback to set any other background colour when active. Flash takes priority if both buttons are active. When Flash clears, the beacon resumes Rotate if its button is still active. When both are black, the beacon switches off. The watched addresses stay fixed when a surface changes page.

On the Companion server, enable **Settings → Protocols → Satellite → Enable Button Subscriptions API**. This is a server-wide setting. The Satellite protocol also allows connected clients on that listener to send button presses when this setting is enabled. Use it on a listener accessible only to trusted clients. The beacon module only subscribes to colour updates.

## Companion and Satellite

- For USB connected directly to the Companion machine, import the module package in Companion, add a surface integration, then connect the beacon. The module monitors the local Companion Satellite TCP listener on port 16622 by default.
- For USB connected to a Windows machine running Companion Satellite, extract the package's module folder into Satellite's `resources/modules` folder, restart Satellite, and enable **Farming Simulator Beacon Light** in its surface plugins list. Set the two button locations on the Companion server. The module follows the connection in the standard Windows Satellite profile.
- Enable only one local application that controls the USB beacon. If Companion and Satellite run on the same PC, use the Satellite plugin for pass-through and leave the local Companion integration disabled.
- For a custom Satellite profile, set `FS_BEACON_SATELLITE_CONFIG` to its `config.json` before launching Satellite. For a non-default direct Companion Satellite listener, set `FS_BEACON_COMPANION_ENDPOINT` to its `tcp://host:port`, `ws://host:port`, or `wss://host:port` address before launching Companion.
