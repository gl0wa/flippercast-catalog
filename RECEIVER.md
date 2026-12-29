# Receiver and phone integration

Use `https://gl0wa.github.io/flippercast-catalog/catalog.json` in hybrid mode only, after source approval. GitHub Pages serves static JSON. The official publisher is `gl0wa`, the ID is `io.github.gl0wa.official` and the source is `https://github.com/gl0wa/flippercast-catalog`.

For cold offline startup, copy the **whole** [public](public/) directory from one reviewed commit into bundled resources or onto SD. Load `catalog.json` and resolve release basenames beside it. Preserve bytes, including final LF. Never fall back to Pages. For removable storage, stage and verify a new snapshot before switching. Keep the last working snapshot for rollback.

| Basename | View | Required permission |
| --- | --- | --- |
| signal.fcp.json | Signal Viewer, 2.4 GHz Wi-Fi | signal.wifi |
| subghz.fcp.json | Sub-GHz Monitor, receive only | signal.subghz |
| player.fcp.json | SD MP3 Player | player.sd |
| controller.fcp.json | Controller Hub, two players | controller.input |

Both modes use the same packages. Split radio views let Wi-Fi work on hosts without Sub-GHz. Dispatch by verified `main.type` and `main.bands`, never by ID. Test against the SDK capabilities fixture, which lacks `signal.subghz`. Keep that entry visible with the incompatibility reason.

1. Bound the raw index to 256 KiB and use SDK `parse("catalog", bytes)`. Show publisher, source, permissions and `compatibility(manifest, capabilities)` before approval. Treat names and descriptions as text. Never follow metadata URLs.
2. Scope installs by approved origin and catalog identity. Confirm source, publisher, ID conflicts, privilege changes and downgrades separately. A digest only binds bytes to the chosen index.
3. Enforce same-directory basenames, no redirects and a 16 KiB package cap. Pass raw bytes and the release to SDK `verifyPackage` before committing a staged install. On stale caches or corruption, refresh the index explicitly and retry. Never bypass verification.
4. Compare a separate [Dice source](https://github.com/gl0wa/flippercast-dice) alongside this snapshot. Show its own publisher and approvals. Do not mix the indexes.
