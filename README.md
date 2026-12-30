# FlipperCast official catalog

Add **[https://gl0wa.github.io/flippercast-catalog/catalog.json](https://gl0wa.github.io/flippercast-catalog/catalog.json)** as a static HTTPS source in hybrid mode. Confirm publisher `gl0wa`, ID `io.github.gl0wa.official` and the [source repository](https://github.com/gl0wa/flippercast-catalog) before trusting it. This experimental catalog contains [declarative packages](https://github.com/gl0wa/flippercast-apps) for Signal Viewer, Sub-GHz Monitor, SD MP3 Player and Controller Hub. Hardware behavior is unverified here.

For **local mode**, transfer [public/](public/) from a reviewed commit or the offline artifact from a successful [main workflow](https://github.com/gl0wa/flippercast-catalog/actions/workflows/validate.yml?query=branch%3Amain). Keep the index and packages together. No online refresh or internet access is needed for bundled files. See [TV and phone integration](RECEIVER.md) for capability checks, installation and recovery.

## Verify and reproduce

Use Node 24.24.0, Git and npm. The SDK and its npm dependencies are pinned. The initial setup uses GitHub and the npm registry.

```sh
git clone https://github.com/gl0wa/flippercast-sdk .sdk
git -C .sdk checkout --detach "$(cat sdk.lock)"
(cd .sdk && npm ci --ignore-scripts && npm run build)
node catalog.mjs
node .sdk/bin/flippercast.js verify public/catalog.json
node --test catalog.test.mjs
```

The last three commands work offline. To rebuild after an approved change run `node catalog.mjs --write`. Run `BASE_SHA=$(git rev-parse origin/main) node catalog.mjs` with full Git history to check prior publications and source pins offline. After reviewing the sources, add `--sources` to compare package bytes with raw.githubusercontent.com.

## Trust and provenance

- [provenance.json](provenance.json) binds each basename to an upstream commit and file. Combine it with the manifest source in [catalog.json](public/catalog.json). The first snapshot uses [these source files](https://github.com/gl0wa/flippercast-apps/tree/9973e2cafdaf31dd4bfea07ed4ce529b67a4cda3/packages). The index records exact sizes and SHA-256 digests. A checksum cannot establish ownership.
- The [workflow](.github/workflows/validate.yml) checks package and catalog schemas, duplicate IDs, file membership, publisher and author continuity, version history and pinned provenance. PR jobs validate data offline after setup and have read-only permissions. Main also compares upstream bytes before publication. Only the separate Pages job on validated main gets deployment permissions.
- Compare [catalog.commit](https://gl0wa.github.io/flippercast-catalog/catalog.commit) with a trusted main commit. Run `sha256sum -c SHA256SUMS` from an extracted artifact. Check the workflow run and Git history independently of the download. Build metadata and hashes are public, unsigned evidence.
- No project backend, accounts for reading, analytics, external assets or runtime package dependencies. GitHub and selected catalog hosts may log network requests. Hybrid Cast uses proprietary Google services. No telemetry or media belong here.

## Publish

[Submit a package for review](CONTRIBUTING.md) or publish independently. The [Dice Roller catalog](https://gl0wa.github.io/flippercast-dice/catalog.json) is a separate example with [its own source](https://github.com/gl0wa/flippercast-dice). Add both as distinct sources to test coexistence. No entry in this repository is needed for independent distribution.

[MIT license](LICENSE). Each package must declare its own license.

## Phone import

Save the [catalogue QR image](catalog-qr.png) or enter `https://gl0wa.github.io/flippercast-catalog/catalog.json` manually. The QR contains only the public index URL. In the paired phone companion choose **Catalogues → + Add** and decode the image locally. Compare the address and publisher before enabling web import. For a disconnected network transfer the actual index and packages by file.

Forks should replace the QR image and printed URL together. Encode the new index URL as a plain QR Code with error correction level M, four quiet modules and a white background. This image was generated offline with ZXing Core 3.5.4. No generator script or hosted QR service runs on a device.
