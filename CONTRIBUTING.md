# Submit to the official catalog

GitHub contributions require an account and are public. Keep personal data, credentials, device IDs, captures, media and SD contents out of files and reports. Nothing is submitted automatically.

1. Create a single UTF-8 `.fcp.json` with the [SDK](https://github.com/gl0wa/flippercast-sdk). Use a stable ID in a namespace you control and a public repository you own. Include a redistribution license and the smallest permissions your view needs. Test both supported and missing capabilities. The package limit is 16 KiB. No executable content, URLs for assets, archives or bundled media. Use visible display text without bidirectional control characters.
2. Commit the exact package bytes in your public GitHub repository. Record the full 40-character commit and relative file path. For automatic source comparison this catalog accepts GitHub sources and simple filenames only. A maintainer can review other hosting through a policy change. Never point to a branch or mutable tag.
3. [Fork](https://github.com/gl0wa/flippercast-catalog/fork) and create a branch. Add the package in `public/` under a unique lowercase basename. Add a matching key to [provenance.json](provenance.json) with `revision` and `path`. Use the same two-space formatting and a final LF. Follow the [setup instructions](README.md#verify-and-reproduce), then run these commands from the root.

   ```sh
   node catalog.mjs --write
   BASE_SHA=$(git rev-parse origin/main) node catalog.mjs
   node --test catalog.test.mjs
   git diff -- public/catalog.json provenance.json
   ```

4. Review the diff, commit your files, push your branch and [open a PR](https://github.com/gl0wa/flippercast-catalog/compare). Include upstream ownership, license, test results, permission rationale, limitations and any changes since the prior version. For help, [open a public submission issue](https://github.com/gl0wa/flippercast-catalog/issues/new?title=Package%20submission&body=Public%20repository%20and%20commit%3A%0AApp%20ID%20and%20version%3A%0ALicense%3A%0APermissions%20and%20tests%3A%0A) instead. A maintainer still needs a reviewed PR for inclusion.

## Review and updates

The [code owner](.github/CODEOWNERS) must review submissions before merge. Check the upstream project and contributor authority, ID conflicts, rights, metadata, exact source revision and bytes, requested capabilities, offline operation, public CI and all workflow changes. Run the trusted validator from main on proposed data with full Git history. Set `BASE_SHA` to the current official main commit. PR validation is offline after setup. Once you have reviewed the repository and pin, use `node catalog.mjs --sources` to compare upstream bytes before approval. Never run contributor scripts with privileged tokens. Green CI alone does not grant publication.

Use one current release per ID. Each published version fixes the release record, exact package bytes, source commit and path. Bump the stable version and provide a new pin for any change. Keep the author and upstream repository unchanged for the life of an ID. Ownership changes need a new identity and fresh user approval. Mention permission expansion prominently. To withdraw a broken release, remove the package and pin and regenerate the index. To restore known-good behavior publish it under a higher version. Keep prior snapshots for explicit local rollback, warn about downgrade risk and reverify the selected snapshot. Never silently replace another source's install.

## Independent hosts

Start from [Dice Roller](https://github.com/gl0wa/flippercast-dice) or fork this catalog. Give the index a new ID, publisher, source and name, replace the packages and pins, adapt the tests, owner and links, then regenerate and verify. Serve the index and basenames together on static HTTPS with browser CORS for public GETs, or distribute the directory over trusted local storage. For GitHub Pages select GitHub Actions as source. Share the direct catalog URL or a QR encoding it. No central approval or project backend is needed.
