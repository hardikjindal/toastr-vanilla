# Contributing

Bug reports, fixes and small improvements are welcome. For a new option or a change in behaviour, open an issue first.

## Set up

You need Node 22 or later and Google Chrome.

```
npm install
npm test
```

Set `TEST_BROWSER` to `msedge`, `firefox` or `webkit` to test another browser. In PowerShell, run `$env:TEST_BROWSER='firefox'` first. Firefox and WebKit also need `npx playwright install firefox webkit` once. Open `demo/index.html` in a browser to try changes by hand. There is no build step.

## Before you open a pull request

- **Stay compatible with toastr.** This project replaces it in existing apps. If behaviour must differ, add it to the table in the README.
- **Add a test** in `test/toastr.spec.js` that fails without your change. Tests use a paused clock, so move time with `page.clock.runFor()`.
- **Update `toastr.d.ts`** if options or methods change.
- **Add no dependencies** without agreeing on it in an issue.
- **Keep the pull request to one change.**

Only submit code you have the right to share. It is released under the MIT license.

## Releasing

For maintainers. Release after any change that users can see, so the README matches what they install.

1. Run `npm version <version> --no-git-tag-version`. Change the version in `toastr.js` and twice in `README.md`. A test checks that they match.
2. Merge to `main` and wait for CI to pass.
3. Create a GitHub release with the tag `v<version>` and list the changes.
4. Run `npm publish` from that tag.

## Security

See [SECURITY.md](SECURITY.md).
