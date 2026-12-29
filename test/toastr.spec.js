const { test, expect } = require('@playwright/test');
const path = require('path');
const file = name => path.join(__dirname, '..', name);

test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000); // toastr timers only move when a test calls runFor()
    await page.setContent('<!doctype html><body><main id="host"></main></body>');
    await page.addStyleTag({ path: file('toastr.css') });
    await page.addScriptTag({ path: file('toastr.js') });
    await page.evaluate(() => {
        window.log = [];
        toastr.options = { showDuration: 20, hideDuration: 40 };
    });
});

const toasts = page => page.locator('#toast-container > div');
const logged = page => page.evaluate(() => window.log);

test('four types keep the original classes and are announced', async ({ page }) => {
    const seen = await page.evaluate(() => ['info', 'success', 'warning', 'error'].map(type => {
        const toast = toastr[type]('Message', 'Title');
        return [toast.className, toast.getAttribute('role'), toast.getAttribute('aria-live')];
    }));
    expect(seen).toEqual([
        ['toast toast-info', 'status', 'polite'],
        ['toast toast-success', 'status', 'polite'],
        ['toast toast-warning', 'alert', 'assertive'],
        ['toast toast-error', 'alert', 'assertive']
    ]);
    await expect(page.locator('.toast-title').first()).toHaveText('Title');
    await expect(page.locator('.toast-message').first()).toHaveText('Message');
});

test('status toasts reveal their text to screen readers after insertion, alerts at once', async ({ page }) => {
    const parts = await page.evaluate(() => {
        toastr.options.closeButton = true;
        return ['info', 'success', 'warning', 'error'].map(type => toastr[type]('Message', 'Title').getAttribute('aria-atomic'));
    });
    expect(parts).toEqual(['false', 'false', null, null]);
    const status = page.getByRole('status').first();
    const alert = page.getByRole('alert').first();
    const all = '- text: Title Message';
    await expect(alert).toMatchAriaSnapshot(`- alert:\n  - button "Close"\n  ${all}`);
    await expect(page.locator('.toast [aria-hidden]')).toHaveCount(4);
    await expect(status.getByRole('button', { name: 'Close' })).toHaveCount(1);
    await expect(status).toMatchAriaSnapshot('- status:\n  - /children: equal\n  - button "Close"');
    await page.clock.runFor(100);
    await expect(page.locator('.toast [aria-hidden]')).toHaveCount(0);
    await expect(status).toMatchAriaSnapshot(`- status:\n  - button "Close"\n  ${all}`);
});

test('escapes HTML unless told not to, and accepts DOM nodes', async ({ page }) => {
    const html = await page.evaluate(() => {
        const read = toast => [...toast.children].map(part => part.innerHTML);
        const node = document.createElement('i');
        return [
            read(toastr.info('<img src=x onerror="window.hacked=1">', '<b>t</b>')),
            read(toastr.info('<b>m</b>', '', { escapeHtml: false })),
            read(toastr.info(node)),
            read(toastr.info(5))
        ];
    });
    expect(html).toEqual([
        ['&lt;b&gt;t&lt;/b&gt;', '&lt;img src=x onerror="window.hacked=1"&gt;'],
        ['<b>m</b>'], ['<i></i>'], ['5']
    ]);
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('order, position, target, container id, rtl and custom classes', async ({ page }) => {
    const result = await page.evaluate(() => {
        toastr.info('1');
        toastr.info('2');
        toastr.info('3', '', { newestOnTop: false });
        const order = toastr.getContainer().textContent;
        const custom = toastr.info('m', 't', {
            containerId: 'other', positionClass: 'toast-bottom-left', target: '#host', rtl: true,
            toastClass: 'a b', iconClass: 'c', titleClass: 'd', messageClass: 'e'
        });
        return [order, custom.parentNode.className, custom.parentNode.parentNode.id, custom.className,
            [...custom.children].map(part => part.className)];
    });
    expect(result).toEqual(['213', 'toast-bottom-left', 'host', 'a b c rtl', ['d', 'e']]);
});

test('hides after timeOut, runs callbacks and removes the empty container', async ({ page }) => {
    await page.evaluate(() => {
        toastr.subscribe(r => log.push(r.state + ' ' + r.map.type + ' ' + Boolean(r.endTime)));
        toastr.info('m', '', { timeOut: 60, onShown: () => log.push('shown'), onHidden: () => log.push('onHidden') });
    });
    await page.clock.runFor(59);
    expect(await logged(page)).toEqual(['visible info false', 'shown']);
    await page.clock.runFor(50);
    expect(await logged(page)).toEqual(['visible info false', 'shown', 'onHidden', 'hidden info true']);
    await expect(page.locator('#toast-container')).toHaveCount(0);
    expect(await page.evaluate(() => toastr.getContainer())).toBeNull();
});

test('timeOut 0 is sticky, also after hovering when extendedTimeOut is 0', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { timeOut: 0, extendedTimeOut: 0 }); });
    await toasts(page).hover();
    await page.mouse.move(0, 400);
    await page.clock.runFor(300);
    await expect(toasts(page)).toHaveCount(1);
});

test('hovering holds the toast, leaving starts extendedTimeOut', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { timeOut: 400, extendedTimeOut: 50 }); });
    await toasts(page).hover();
    await page.clock.runFor(600);
    await expect(toasts(page)).toHaveCount(1);
    await page.mouse.move(0, 400);
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
});

test('hovering does not hold the toast when closeOnHover is off', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { timeOut: 300, closeOnHover: false }); });
    await toasts(page).hover();
    await page.clock.runFor(400);
    await expect(toasts(page)).toHaveCount(0);
});

test('hovering rescues a toast that is timing out, but not one the user dismissed', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { timeOut: 50, hideDuration: 700 }); });
    await page.clock.runFor(250);
    await toasts(page).hover({ force: true });
    await page.clock.runFor(800);
    await expect(toasts(page)).toHaveCount(1);
    await expect(toasts(page)).toHaveCSS('opacity', '1');

    await toasts(page).click();
    await page.mouse.move(0, 400);
    await toasts(page).hover({ force: true });
    await page.clock.runFor(700);
    await expect(toasts(page)).toHaveCount(0);
});

test('clicking dismisses, tapToDismiss turns that off', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { tapToDismiss: false }); });
    await toasts(page).click();
    await page.clock.runFor(150);
    await expect(toasts(page)).toHaveCount(1);
    await page.evaluate(() => { toastr.remove(); toastr.info('m'); });
    await toasts(page).click();
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
});

test('onclick runs and then hides the toast', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { tapToDismiss: false, onclick: e => log.push(e.type) }); });
    await toasts(page).click();
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
    expect(await logged(page)).toEqual(['click']);
});

test('close button works by keyboard, uses the close options and skips onclick', async ({ page }) => {
    await page.evaluate(() => {
        toastr.info('m', '', {
            closeButton: true, hideDuration: 60000, closeDuration: 20, closeMethod: 'slideUp', closeEasing: 'linear',
            onCloseClick: () => log.push('close'), onclick: () => log.push('wrong')
        });
    });
    const button = page.getByRole('button', { name: 'Close' });
    await button.focus();
    await page.keyboard.press('Enter');
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
    expect(await logged(page)).toEqual(['close']);
});

test('custom closeHtml and closeClass', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { closeButton: true, closeHtml: ' <a href="#">bye</a> ', closeClass: 'x y' }); });
    await page.locator('a.x.y').click();
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
});

test('focus inside a toast keeps it open until focus leaves', async ({ page }) => {
    await page.evaluate(() => {
        const link = '<button type="button"><a href="#">x</a></button>';
        toastr.info('m', '', { closeButton: true, closeHtml: link, timeOut: 100, extendedTimeOut: 100 });
        document.querySelector('.toast button').focus();
    });
    await page.clock.runFor(400);
    await expect(toasts(page)).toHaveCount(1);
    await page.evaluate(() => document.querySelector('.toast a').focus()); // still inside
    await page.clock.runFor(400);
    await expect(toasts(page)).toHaveCount(1);
    await page.evaluate(() => document.activeElement.blur());
    await page.clock.runFor(50);
    await expect(toasts(page)).toHaveCount(1);
    await page.clock.runFor(150);
    await expect(toasts(page)).toHaveCount(0);
});

test('losing focus under the pointer closes the toast only when closeOnHover is off', async ({ page }) => {
    for (const [closeOnHover, left] of [[false, 0], [true, 1]]) {
        await page.evaluate(value => {
            toastr.info('m', '', { closeButton: true, closeOnHover: value, timeOut: 100, extendedTimeOut: 100 });
            document.querySelector('.toast button').focus();
        }, closeOnHover);
        await toasts(page).hover();
        await page.clock.runFor(400);
        await expect(toasts(page)).toHaveCount(1);
        await page.evaluate(() => document.activeElement.blur());
        await page.clock.runFor(200);
        await expect(toasts(page)).toHaveCount(left);
        await page.mouse.move(0, 400);
        await page.clock.runFor(200);
        await expect(toasts(page)).toHaveCount(0);
    }
});

test('focus rescues a toast that is timing out, but not one that was dismissed', async ({ page }) => {
    const show = closeOnHover => page.evaluate(value => {
        toastr.info('m', '', {
            closeButton: true, closeOnHover: value, timeOut: 50, extendedTimeOut: 100, hideDuration: 700
        });
    }, closeOnHover);
    const focus = () => page.evaluate(() => document.querySelector('.toast button').focus());

    for (const closeOnHover of [true, false]) {
        await show(closeOnHover);
        await page.clock.runFor(250); // timed out and fading
        await focus();
        await page.clock.runFor(800);
        await expect(toasts(page)).toHaveCount(1);
        await expect(toasts(page)).toHaveCSS('opacity', '0.8'); // the resting value in toastr.css
        await page.evaluate(() => document.activeElement.blur());
        await page.clock.runFor(900);
        await expect(toasts(page)).toHaveCount(0);
    }

    for (const dismiss of [() => document.querySelector('.toast').click(), () => toastr.clear()]) {
        await show(true);
        await page.evaluate(dismiss);
        await focus();
        await page.clock.runFor(800);
        await expect(toasts(page)).toHaveCount(0);
    }
});

test('losing focus does not close a sticky toast', async ({ page }) => {
    await page.evaluate(() => {
        toastr.info('m', '', { closeButton: true, timeOut: 0, extendedTimeOut: 0 });
        document.querySelector('.toast button').focus();
        document.activeElement.blur();
    });
    await page.clock.runFor(5000);
    await expect(toasts(page)).toHaveCount(1);
});

test('clear hides one or all toasts and respects focus unless forced', async ({ page }) => {
    await page.evaluate(() => {
        window.a = toastr.info('a', '', { closeButton: true });
        window.b = toastr.info('b');
        toastr.info('c');
        a.querySelector('button').focus();
        toastr.clear(b);
    });
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(2);
    await page.evaluate(() => toastr.clear());
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(1);
    await page.evaluate(() => toastr.clear(a, { force: true }));
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
});

test('clear lets a toast that is already closing finish', async ({ page }) => {
    await page.evaluate(() => {
        toastr.info('m', '', { timeOut: 50, hideDuration: 300, onHidden: () => log.push('onHidden') });
    });
    await page.clock.runFor(150); // timed out and fading
    await page.evaluate(() => toastr.clear());
    await toasts(page).hover({ force: true }); // cleared, so hovering no longer rescues it
    await page.clock.runFor(150);
    await page.evaluate(() => toastr.clear());
    await page.clock.runFor(100);
    await expect(toasts(page)).toHaveCount(0);
    expect(await logged(page)).toEqual(['onHidden']);
});

test('remove deletes one or all toasts at once and cancels their callbacks', async ({ page }) => {
    const counts = await page.evaluate(() => {
        const options = { timeOut: 30, onHidden: () => log.push('onHidden') };
        const a = toastr.info('a', '', options);
        toastr.info('b', '', options);
        const count = () => document.querySelectorAll('#toast-container > div').length;
        toastr.remove(a);
        const one = count();
        toastr.remove();
        return [one, count(), document.querySelectorAll('#toast-container').length];
    });
    expect(counts).toEqual([1, 0, 0]);
    await page.clock.runFor(200);
    expect(await logged(page)).toEqual([]);
});

test('clear and remove are safe with no toasts', async ({ page }) => {
    await page.evaluate(() => { toastr.clear(); toastr.remove(); toastr.clear(null); });
});

test('preventDuplicates compares with the previous toast only', async ({ page }) => {
    const returned = await page.evaluate(() => {
        toastr.options.preventDuplicates = true;
        return ['a', 'a', 'b', 'a'].map(message => Boolean(toastr.info(message)));
    });
    expect(returned).toEqual([true, false, true, true]);
    expect(await page.evaluate(() => { toastr.remove(); return Boolean(toastr.info('a')); })).toBe(true);
});

test('undefined options do not replace defaults', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { timeOut: undefined }); });
    await page.clock.runFor(200);
    await expect(toasts(page)).toHaveCount(1);
});

test('progress bar runs for timeOut and pauses on hover', async ({ page }) => {
    await page.evaluate(() => { toastr.info('m', '', { progressBar: true, timeOut: 60000 }); });
    const bar = () => page.locator('.toast-progress').evaluate(element => {
        const [animation] = element.getAnimations();
        return [animation.playState, animation.effect.getTiming().duration,
            animation.effect.getKeyframes().map(frame => frame.width)];
    });
    expect(await bar()).toEqual(['running', 60000, ['100%', '0%']]);
    await toasts(page).hover();
    expect((await bar())[0]).toBe('paused');
});

test('progress bar shrinks towards the side where the text starts', async ({ page }) => {
    const edges = rtl => page.evaluate(value => {
        const toast = toastr.info('m', '', { progressBar: true, timeOut: 60000, rtl: value });
        const [animation] = toast.querySelector('.toast-progress').getAnimations();
        animation.currentTime = 30000;
        const outer = toast.getBoundingClientRect();
        const inner = toast.querySelector('.toast-progress').getBoundingClientRect();
        return { left: inner.left - outer.left, right: outer.right - inner.right, half: outer.width / 2 };
    }, rtl);
    const ltr = await edges(false);
    expect(ltr.left).toBeCloseTo(0);
    expect(ltr.right).toBeCloseTo(ltr.half);
    const rtl = await edges(true);
    expect(rtl.right).toBeCloseTo(0);
    expect(rtl.left).toBeCloseTo(rtl.half);
});

for (const [show, hide, properties] of [
    ['fadeIn', 'fadeOut', ['opacity']],
    ['slideDown', 'slideUp', ['height', 'marginBottom', 'marginTop', 'paddingBottom', 'paddingTop']],
    ['show', 'hide', ['height', 'marginBottom', 'marginTop', 'opacity', 'paddingBottom', 'paddingTop', 'width']],
    ['pluginIn', 'pluginOut', ['opacity']]
]) {
    test(`${show} and ${hide} animate the right properties`, async ({ page }) => {
        const [shown, hidden] = await page.evaluate(([showMethod, hideMethod]) => {
            const toast = toastr.info('m', '', { showMethod, showDuration: 60000, showEasing: 'swing' });
            const read = animation => {
                const [from, to] = animation.effect.getKeyframes();
                const names = Object.keys(from).filter(key => !/offset|easing|composite/i.test(key)).sort();
                return { names, from: parseFloat(from[names[0]]), to: parseFloat(to[names[0]]),
                    timing: [animation.effect.getTiming().duration, animation.effect.getTiming().easing] };
            };
            const first = read(toast.getAnimations()[0]);
            toast.getAnimations()[0].finish();
            Object.assign(toastr.options, { hideMethod, hideDuration: 'slow', hideEasing: 'ease-in' });
            toastr.clear(toast);
            return [first, read(toast.getAnimations()[0])];
        }, [show, hide]);
        expect(shown.names).toEqual(properties);
        expect(hidden.names).toEqual(properties);
        expect(shown.from).toBe(0);
        expect(shown.to).toBeGreaterThan(0);
        expect(hidden.from).toBeGreaterThan(0);
        expect(hidden.to).toBe(0);
        expect(shown.timing).toEqual([60000, 'cubic-bezier(0.37, 0, 0.63, 1)']);
        expect(hidden.timing).toEqual([600, 'ease-in']);
    });
}

test('jQuery Easing names become CSS curves, and names without one use swing', async ({ page }) => {
    const swing = 'cubic-bezier(0.37, 0, 0.63, 1)';
    const names = ['Quad', 'Cubic', 'Quart', 'Quint', 'Sine', 'Expo', 'Circ', 'Back']
        .flatMap(curve => ['easeIn' + curve, 'easeOut' + curve, 'easeInOut' + curve]);
    const used = await page.evaluate(names => names.map(showEasing => toastr
        .info('m', '', { showDuration: 60000, showEasing }).getAnimations()[0].effect.getTiming().easing),
    [...names, 'easeOutBounce', 'easeInElastic', 'unknown', 'constructor']);
    expect(used.splice(names.length)).toEqual([swing, swing, swing, swing]);
    expect(used).not.toContain(swing);
    expect(new Set(used).size).toBe(names.length);
    expect(used[names.indexOf('easeOutBack')]).toBe('cubic-bezier(0.33, 1.55, 0.66, 1.01)');

    const closing = await page.evaluate(() => {
        const toast = toastr.info('m', '', { showDuration: 0, closeDuration: 60000, closeEasing: 'easeInQuad' });
        toast.click();
        return toast.getAnimations().map(animation => animation.effect.getTiming().easing);
    });
    expect(closing).toContain('cubic-bezier(0.16, 0, 0.53, 0.06)');
});

test('skips animation when the user prefers reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { toastr.info('m', '', { showDuration: 60000, hideDuration: 60000, timeOut: 200 }); });
    await expect(toasts(page)).toHaveCSS('opacity', '0.8');
    await page.clock.runFor(250);
    await expect(toasts(page)).toHaveCount(0);
});

test('toastr-contrast.css gives text a contrast of at least 4.5', async ({ page }) => {
    await page.addStyleTag({ path: file('toastr-contrast.css') });
    const measure = () => page.evaluate(() => ['info', 'success', 'warning', 'error'].map(type => {
        const luminance = color => color.match(/\d+/g).slice(0, 3).map(value => value / 255)
            .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
            .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
        const toast = document.querySelector('.toast-' + type);
        const back = luminance(getComputedStyle(toast).backgroundColor);
        const parts = [toast, toast.querySelector('a'), toast.querySelector('button')];
        return {
            opaque: parts.every(part => getComputedStyle(part).opacity === '1'),
            contrast: Math.min(...parts.map(part => (luminance(getComputedStyle(part).color) + 0.05) / (back + 0.05)))
        };
    }));
    await page.evaluate(() => {
        for (const type of ['info', 'success', 'warning', 'error']) {
            toastr[type]('<a href="#">link</a>', 'Title', { closeButton: true, escapeHtml: false, showDuration: 0 });
        }
    });
    const check = async () => {
        for (const { opaque, contrast } of await measure()) {
            expect(opaque).toBe(true);
            expect(contrast).toBeGreaterThanOrEqual(4.5);
        }
    };
    await check();
    await page.locator('.toast-warning a').hover();
    await check();
    await page.locator('.toast-warning button').hover();
    await check();
});

test('stays visible next to Bootstrap 5 styles', async ({ page }) => {
    await page.addStyleTag({ content: '.toast:not(.show) { display: none; }' });
    await page.evaluate(() => { toastr.info('m'); });
    await expect(toasts(page)).toBeVisible();
});

test('keeps the layout set by custom styles', async ({ page }) => {
    await page.addStyleTag({ content: '#toast-container > .toast { display: flex; }' });
    await page.evaluate(() => { toastr.info('m'); });
    await expect(toasts(page)).toHaveCSS('display', 'flex');
});

test('bad options never throw, because a toast must not break the page', async ({ page }) => {
    const shown = await page.evaluate(() => {
        toastr.info('m', '', { target: '#missing', timeOut: 10, progressBar: true });
        toastr.info('m', '', { closeButton: true, closeHtml: 'no element' });
        const count = document.querySelectorAll('#toast-container > div').length;
        toastr.remove();
        const body = document.body;
        body.remove();
        toastr.info('before the body exists');
        document.documentElement.append(body);
        toastr.info('after');
        return [count, document.querySelector('#toast-container').textContent];
    });
    await page.clock.runFor(200);
    expect(shown).toEqual([1, 'after']);
});

test('works without browser animation support, as in jsdom', async ({ page }) => {
    await page.evaluate(() => {
        delete Element.prototype.animate;
        delete window.matchMedia;
        delete window.CSS;
        toastr.info('m', '', { progressBar: true, timeOut: 60, onShown: () => log.push('shown'), onHidden: () => log.push('onHidden') });
    });
    await expect(toasts(page)).toHaveText('m');
    await page.clock.runFor(150);
    await expect(toasts(page)).toHaveCount(0);
    expect(await logged(page)).toEqual(['shown', 'onHidden']);
});

test('accepts jQuery-style wrapped elements', async ({ page }) => {
    await page.evaluate(() => {
        const wrap = element => ({ jquery: '3.7.1', 0: element, length: 1 });
        const toast = toastr.info(wrap(document.createElement('i')), '', { target: wrap(document.getElementById('host')) });
        log.push(toast.querySelector('.toast-message').innerHTML, toast.parentNode.parentNode.id);
        toastr.remove(wrap(toast));
    });
    expect(await logged(page)).toEqual(['<i></i>', 'host']);
    await expect(toasts(page)).toHaveCount(0);
});

test('shows every element of a jQuery-style message', async ({ page }) => {
    await page.evaluate(() => {
        const [one, two] = ['one', 'two'].map(text => Object.assign(document.createElement('p'), { textContent: text }));
        toastr.info({ jquery: '3.7.1', 0: one, 1: two, length: 2 });
    });
    await expect(page.locator('.toast-message > p')).toHaveText(['one', 'two']);
});

test('every file states the same version', () => {
    const { version } = require('../package.json');
    const readme = require('fs').readFileSync(file('README.md'), 'utf8');
    expect(require('../toastr.js').version).toBe(version);
    expect(readme).toContain(`version ${version}.`);
    expect(readme).toContain(`toastr-vanilla#v${version}`);
});

test('can be imported without a DOM', () => {
    expect(typeof require('../toastr.js').success).toBe('function');
});

test('the demo shows a toast that matches the code it prints', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(require('url').pathToFileURL(file('demo/index.html')).href);
    await page.getByLabel('Type').selectOption('error');
    await page.getByLabel('Close button').check();
    await page.getByLabel('Position').selectOption('toast-bottom-left');
    await page.getByRole('button', { name: 'Show toast' }).click();
    await expect(page.locator('#toast-container.toast-bottom-left > .toast-error')).toContainText('Your changes are saved');
    await expect(page.locator('#code')).toHaveText(
        'toastr.options.positionClass = "toast-bottom-left";\ntoastr.options.closeButton = true;\n' +
        'toastr.error("Your changes are saved", "Profile");');
    await page.getByLabel('Accessible colours').check();
    await expect(page.locator('.toast-error')).toHaveCSS('opacity', '1');
    expect(errors).toEqual([]);
});
