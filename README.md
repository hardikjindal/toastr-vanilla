# toastr-vanilla

**toastr-vanilla is a replacement for [toastr.js](https://github.com/CodeSeven/toastr) that does not need jQuery.** It shows the same toast notifications with the same methods, options and CSS classes, in 5 kB of plain JavaScript (gzipped) with no dependencies.

**[Try the demo](https://hardikjindal.github.io/toastr-vanilla/demo/)**

> New project, version 0.2.1. Not affiliated with the original toastr project.

## Why

toastr was archived in December 2026. Its last version, 3.0.0, escapes HTML by default, but npm still serves 2.1.4, which does not. This project keeps the same API, escapes HTML by default and drops jQuery.

Starting a new app? A newer toast library may suit you better. This one is for apps that already use toastr.

## Use

Install from npm:

```
npm install toastr-vanilla
```

Or copy `toastr.js` and `toastr.css` into your project, or install from GitHub with `npm install github:hardikjindal/toastr-vanilla#v0.2.1`.

```html
<link rel="stylesheet" href="toastr.css">
<script src="toastr.js"></script>
<script>
  toastr.options.closeButton = true;
  toastr.success('Saved', 'Profile');
</script>
```

With a bundler, `import toastr from 'toastr-vanilla'` and `import 'toastr-vanilla/toastr.css'`. TypeScript types are included: `ToastrOptions` from `@types/toastr` is `toastr.Options` here.

The default colours match toastr, but white text on them is hard to read. For colours that meet WCAG AA contrast, load `toastr-contrast.css` after `toastr.css`.

## Moving from toastr 2.x

Swap the script and stylesheet, then check these differences:

| Area | What changed |
|---|---|
| **HTML in messages** | Escaped by default. If you pass HTML you wrote yourself, set `escapeHtml: false`. Never do that with text from users |
| Return value | `toastr.info()` and `getContainer()` return a DOM element, not a jQuery object. `getContainer()` returns `null` when there is none. If you still have jQuery, wrap it: `$(toastr.info('Hi'))` |
| Easing | `swing`, `linear` or any CSS easing. The jQuery Easing plugin's Quad, Cubic, Quart, Quint, Sine, Expo, Circ and Back names, such as `easeOutBack`, play as close CSS curves. Its Bounce and Elastic names fall back to `swing` |
| Show and hide methods | `fadeIn`, `fadeOut`, `slideDown`, `slideUp`, `show`, `hide`. Any other name fades |
| `remove(toast)` | Removes a visible toast. In toastr it had no effect |
| `remove()` before a toast closes | `onHidden` and the `hidden` event do not run. In toastr they still ran |
| `preventDuplicates` after `remove()` | The same message can show again. In toastr it stayed blocked |
| `clear(toast)` when the toast has focus | Leaves all toasts alone. In toastr it cleared the others |
| Keyboard focus | A toast closes after focus leaves it, unless the pointer still holds it open. In toastr it stayed open |
| Hovering or focusing a toast while it fades out after `timeOut` | The toast comes back. In toastr it vanished |
| Progress bar with `rtl: true` | Shrinks towards the right edge. In toastr it always shrank towards the left |
| Scripts inside HTML messages | `<script>` tags do not run |
| Accessibility | Toasts have a `status` or `alert` role. The text of info and success toasts has `aria-hidden` for the first 100 ms, so that screen readers announce it when it appears. The close button is labelled "Close", and show and hide animations are skipped when the user prefers reduced motion. The progress bar still moves |

## Common edits

`toastr.success()` and the other methods return the toast's DOM element, not a jQuery object (or `undefined` when `preventDuplicates` suppresses a duplicate). Common jQuery edits translate like this:

Before (jQuery):

```js
const $toast = toastr.success('Saved <a href="/item">View</a>');
$toast.on('click', 'a', function () { /* ... */ });
$toast.addClass('my-toast');
```

After (DOM element):

```js
// escapeHtml: false is needed for the link to be rendered as HTML;
// by default the message is escaped and shown as plain text.
const toast = toastr.success('Saved <a href="/item">View</a>', '', { escapeHtml: false });
toast?.querySelector('a')?.addEventListener('click', () => { /* ... */ });
toast?.classList.add('my-toast');
```

The `?.` guards cover the `preventDuplicates` case, where the method returns `undefined` and there is no element to edit:

```js
toastr.options.preventDuplicates = true;
const toast = toastr.success('Saved'); // undefined if an identical toast is already showing
toast?.classList.add('my-toast');
```

To dismiss a specific toast later, keep the returned element and pass it to `toastr.clear()`:

```js
const toast = toastr.info('Uploading...', '', { timeOut: 0, extendedTimeOut: 0 });
// later, when the upload finishes:
toastr.clear(toast);
```

## Questions

**How do I use toastr without jQuery?**
Replace `toastr.js` and `toastr.css` with the files from this project and remove jQuery if nothing else needs it. Calls such as `toastr.success('Saved')` stay the same. Check the table above for the differences.

**Is toastr still maintained?**
No. The original repository was archived in December 2026.

**Is toastr 2.1.4 safe to use?**
It inserts messages as HTML by default. If a message contains text from users, that allows cross-site scripting (XSS) unless you set `toastr.options.escapeHtml = true`. toastr-vanilla escapes by default.

**Does it work with React, Vue or Angular?**
It is plain JavaScript, so you can call it from any framework in the browser. There are no framework wrappers.

## Browsers

Tested in current Chrome, Edge, Firefox and WebKit, the engine behind Safari. Internet Explorer is not supported. NVDA 2026.3 announces all four toast types in Chrome, checked in its speech log. Other screen readers, and NVDA in other browsers, are not yet tested.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. Based on toastr by John Papa, Hans Fjällemark and Tim Ferrell.
