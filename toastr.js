/*!
 * toastr-vanilla: toastr without jQuery
 * Based on toastr (https://github.com/CodeSeven/toastr) by John Papa, Hans Fjällemark and Tim Ferrell.
 * MIT License, see LICENSE.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.toastr = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const VERTICAL = ['height', 'paddingTop', 'paddingBottom', 'marginTop', 'marginBottom'];
    // CSS properties each jQuery show/hide method animates to or from zero.
    const ANIMATED = {
        fadeIn: ['opacity'],
        fadeOut: ['opacity'],
        slideDown: VERTICAL,
        slideUp: VERTICAL,
        show: VERTICAL.concat('width', 'opacity'),
        hide: VERTICAL.concat('width', 'opacity')
    };

    // jQuery Easing plugin names, as curves fitted to the plugin's formulas. Bounce and Elastic do not fit one curve.
    const EASINGS = {
        easeInQuad: 'cubic-bezier(0.16, 0, 0.53, 0.06)',
        easeOutQuad: 'cubic-bezier(0.47, 0.94, 0.84, 1)',
        easeInOutQuad: 'cubic-bezier(0.48, 0.04, 0.52, 0.96)',
        easeInCubic: 'cubic-bezier(0.34, 0, 0.67, 0.01)',
        easeOutCubic: 'cubic-bezier(0.33, 0.99, 0.66, 1)',
        easeInOutCubic: 'cubic-bezier(0.66, 0, 0.34, 1)',
        easeInQuart: 'cubic-bezier(0.51, 0, 0.74, 0)',
        easeOutQuart: 'cubic-bezier(0.26, 1, 0.49, 1)',
        easeInOutQuart: 'cubic-bezier(0.77, 0, 0.23, 1)',
        easeInQuint: 'cubic-bezier(0.63, 0, 0.79, 0)',
        easeOutQuint: 'cubic-bezier(0.21, 1, 0.37, 1)',
        easeInOutQuint: 'cubic-bezier(0.84, 0, 0.16, 1)',
        easeInSine: 'cubic-bezier(0.26, 0.01, 0.49, 0.18)',
        easeOutSine: 'cubic-bezier(0.51, 0.82, 0.74, 0.99)',
        easeInOutSine: 'cubic-bezier(0.36, 0, 0.64, 1)',
        easeInExpo: 'cubic-bezier(0.68, 0, 0.85, 0)',
        easeOutExpo: 'cubic-bezier(0.15, 1, 0.32, 1)',
        easeInOutExpo: 'cubic-bezier(0.89, 0, 0.11, 1)',
        easeInCirc: 'cubic-bezier(0.54, 0, 1, 0.44)',
        easeOutCirc: 'cubic-bezier(0, 0.56, 0.46, 1)',
        easeInOutCirc: 'cubic-bezier(0.93, 0.2, 0.07, 0.8)',
        easeInBack: 'cubic-bezier(0.34, -0.01, 0.67, -0.55)',
        easeOutBack: 'cubic-bezier(0.33, 1.55, 0.66, 1.01)',
        easeInOutBack: 'cubic-bezier(0.74, -0.52, 0.26, 1.52)'
    };

    const hiders = new WeakMap(); // toast element -> function that hides it for clear()
    let container = null;
    let listener;
    let toastId = 0;
    let previousToast;

    const toastr = {
        clear,
        remove,
        getContainer,
        subscribe,
        error: (message, title, options) => notify('error', message, title, options),
        info: (message, title, options) => notify('info', message, title, options),
        success: (message, title, options) => notify('success', message, title, options),
        warning: (message, title, options) => notify('warning', message, title, options),
        options: {},
        version: '0.2.2'
    };

    return toastr;

    function subscribe(callback) {
        listener = callback;
    }

    function getContainer(options, create) {
        options = options || getOptions();
        container = document.getElementById(options.containerId);
        if (!container && create) {
            container = document.createElement('div');
            container.id = options.containerId;
            addClasses(container, options.positionClass);
            const target = unwrap(options.target);
            const parent = typeof target === 'string' ? document.querySelector(target) : target;
            if (parent) { parent.append(container); } // like toastr, show nothing if the target is missing
        }
        return container;
    }

    function clear(toast, clearOptions) {
        toast = unwrap(toast);
        const force = Boolean(clearOptions && clearOptions.force);
        const toasts = toast ? [toast] : Array.from((container || getContainer() || {}).children || []).reverse();
        toasts.forEach(function (element) {
            if (hiders.has(element) && (force || !hasFocus(element))) {
                hiders.get(element)(getOptions());
            }
        });
    }

    function remove(toast) {
        toast = unwrap(toast);
        const toasts = toast ? [toast] : Array.from((container || getContainer() || {}).children || []);
        toasts.forEach(removeToast);
    }

    function notify(type, message, title, override) {
        const options = extend(getOptions(), override);
        const map = {
            type: type,
            iconClass: getOptions().iconClasses[type],
            message: message,
            optionsOverride: override,
            title: title
        };

        if (options.preventDuplicates) {
            if (message === previousToast) { return; }
            previousToast = message;
        }

        getContainer(options, true);

        const toast = document.createElement('div');
        const response = {
            toastId: ++toastId,
            state: 'visible',
            startTime: new Date(),
            options: options,
            map: map
        };
        let hideTimer;
        let hiding = null;
        let timedOut = false; // hidden by the timer, so hovering or focus may still rescue it
        let progress = null;

        addClasses(toast, options.toastClass);
        addClasses(toast, (override && override.iconClass) || map.iconClass || options.iconClass);
        if (options.rtl) { toast.classList.add('rtl'); }
        const urgent = type === 'error' || type === 'warning';
        toast.setAttribute('role', urgent ? 'alert' : 'status');
        toast.setAttribute('aria-live', urgent ? 'assertive' : 'polite');

        const progressElement = options.progressBar && addPart(options.progressClass);
        if (options.closeButton) { addCloseButton(); }
        const texts = [];
        if (title) { texts.push(fill(addPart(options.titleClass), title, options.escapeHtml)); }
        if (message) { texts.push(fill(addPart(options.messageClass), message, options.escapeHtml)); }
        if (!urgent) { announceLater(toast, texts); }

        if (options.newestOnTop) {
            container.prepend(toast);
        } else {
            container.append(toast);
        }
        // Bootstrap 5 hides .toast elements by default
        if (getComputedStyle(toast).display === 'none') { toast.style.display = 'block'; }

        hiders.set(toast, function (clearOptions) {
            stopTimers();
            timedOut = false;
            if (hiding) { return; } // already closing
            hiding = animate(toast, 'hide', clearOptions, function () { removeToast(toast); });
        });

        animate(toast, 'show', options, options.onShown);
        startTimer(options.timeOut);

        if (options.closeOnHover) {
            toast.addEventListener('mouseenter', function () {
                stopTimers();
                rescue();
            });
            toast.addEventListener('mouseleave', function () {
                if (options.timeOut > 0 || options.extendedTimeOut > 0) {
                    startTimer(options.extendedTimeOut, true);
                }
            });
        }

        toast.addEventListener('focusin', rescue);
        // Focus inside keeps a toast open, so start its timer again when focus leaves.
        toast.addEventListener('focusout', function (event) {
            const canTimeOut = options.timeOut > 0 || options.extendedTimeOut > 0;
            const held = options.closeOnHover && toast.matches(':hover'); // mouseleave starts the timer instead
            if (canTimeOut && !hiding && !toast.contains(event.relatedTarget) && !held) {
                startTimer(options.extendedTimeOut, true);
            }
        });

        if (options.onclick) {
            toast.addEventListener('click', function (event) {
                options.onclick(event);
                hide(false);
            });
        } else if (options.tapToDismiss) {
            toast.addEventListener('click', function () { hide(true); });
        }

        publish(response);
        if (options.debug) { console.log(response); }

        return toast;

        function addPart(className) {
            const part = document.createElement('div');
            addClasses(part, className);
            toast.append(part);
            return part;
        }

        function addCloseButton() {
            let button = unwrap(options.closeHtml);
            if (typeof button === 'string') {
                const template = document.createElement('template');
                template.innerHTML = button.trim();
                button = template.content.firstElementChild;
            }
            if (!button) { return; }
            addClasses(button, options.closeClass);
            button.setAttribute('role', 'button');
            button.addEventListener('click', function (event) {
                event.stopPropagation();
                if (options.onCloseClick) { options.onCloseClick(event); }
                hide(true);
            });
            toast.append(button);
        }

        function startTimer(delay, allowZero) {
            clearTimeout(hideTimer);
            if (!(delay > 0) && !allowZero) { return; }
            hideTimer = setTimeout(function () { hide(false, true); }, delay);
            if (progressElement && progressElement.animate && delay > 0) {
                progress = progressElement.animate({ width: ['100%', '0%'] }, { duration: Number(delay), fill: 'forwards' });
            }
        }

        function stopTimers() {
            clearTimeout(hideTimer);
            if (progress) { progress.pause(); }
        }

        // Bring back a toast that is fading out because its time ran out.
        function rescue() {
            if (hiding && timedOut) {
                hiding.cancel();
                hiding = null;
            }
        }

        // byUser: closed by a click, so use the close* animation and ignore focus.
        function hide(byUser, byTimer) {
            if (hiding || !toast.isConnected || (hasFocus(toast) && !byUser)) { return; }
            stopTimers();
            timedOut = Boolean(byTimer);
            const animation = byUser ? {
                hideMethod: options.closeMethod === false ? options.hideMethod : options.closeMethod,
                hideDuration: options.closeDuration === false ? options.hideDuration : options.closeDuration,
                hideEasing: options.closeEasing === false ? options.hideEasing : options.closeEasing
            } : options;
            hiding = animate(toast, 'hide', animation, function () {
                if (!toast.isConnected) { return; } // remove() was called meanwhile
                removeToast(toast);
                if (options.onHidden) { options.onHidden(); }
                response.state = 'hidden';
                response.endTime = new Date();
                publish(response);
            });
        }
    }

    // direction is 'show' or 'hide'. Timers, not animation events, signal the end,
    // because browsers pause animation events in background tabs.
    function animate(element, direction, options, onDone) {
        const showing = direction === 'show';
        const canAnimate = Boolean(element.animate); // false in jsdom, which Jest uses
        const properties = ANIMATED[options[direction + 'Method']] || ANIMATED.fadeIn;
        const easing = EASINGS[options[direction + 'Easing']] || options[direction + 'Easing'];
        const reduced = canAnimate && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const duration = reduced ? 0 : toMilliseconds(options[direction + 'Duration']);
        const style = getComputedStyle(element);
        const natural = {};
        const zero = {};
        properties.forEach(function (property) {
            natural[property] = style[property];
            zero[property] = 0;
        });

        const animation = canAnimate && element.animate(showing ? [zero, natural] : [natural, zero], {
            duration: duration,
            easing: CSS.supports('transition-timing-function', easing) ? easing : 'cubic-bezier(0.37, 0, 0.63, 1)',
            fill: showing ? 'none' : 'forwards'
        });
        const timer = setTimeout(function () { if (onDone) { onDone(); } }, duration);
        return {
            cancel: function () {
                clearTimeout(timer);
                if (animation) { animation.cancel(); }
            }
        };
    }

    function removeToast(toast) {
        const parent = toast.parentNode;
        if (!parent) { return; }
        toast.remove();
        if (!parent.children.length) {
            parent.remove();
            previousToast = undefined;
        }
    }

    // Screen readers announce an alert when it is inserted, but a status only when its content changes later.
    // So insert the toast with its text hidden from them, then reveal it.
    function announceLater(toast, texts) {
        toast.setAttribute('aria-atomic', 'false'); // read only the text, not the close button
        texts.forEach(function (text) { text.setAttribute('aria-hidden', 'true'); });
        setTimeout(function () {
            texts.forEach(function (text) { text.removeAttribute('aria-hidden'); });
        }, 100);
    }

    function publish(response) {
        if (listener) { listener(response); }
    }

    function fill(element, content, escape) {
        if (content && content.jquery) {
            element.append(...Array.from(content));
        } else if (content instanceof Node) {
            element.append(content);
        } else if (escape) {
            element.textContent = content;
        } else {
            element.innerHTML = content;
        }
        return element;
    }

    function hasFocus(element) {
        return element.contains(document.activeElement);
    }

    function addClasses(element, names) {
        element.classList.add(...String(names || '').split(/\s+/).filter(Boolean));
    }

    // Accept jQuery objects from existing code.
    function unwrap(value) {
        return value && value.jquery ? value[0] : value;
    }

    function toMilliseconds(duration) {
        const named = { slow: 600, fast: 200 };
        return named[duration] || Math.max(0, Number(duration)) || 0;
    }

    // Like jQuery.extend: undefined values do not override.
    function extend(target, source) {
        Object.keys(source || {}).forEach(function (key) {
            if (source[key] !== undefined) { target[key] = source[key]; }
        });
        return target;
    }

    function getOptions() {
        return extend({
            tapToDismiss: true,
            toastClass: 'toast',
            containerId: 'toast-container',
            debug: false,

            showMethod: 'fadeIn',
            showDuration: 300,
            showEasing: 'swing',
            onShown: undefined,
            hideMethod: 'fadeOut',
            hideDuration: 1000,
            hideEasing: 'swing',
            onHidden: undefined,
            closeMethod: false,
            closeDuration: false,
            closeEasing: false,
            closeOnHover: true,

            timeOut: 5000, // Set timeOut and extendedTimeOut to 0 to make it sticky
            extendedTimeOut: 1000,
            iconClasses: {
                error: 'toast-error',
                info: 'toast-info',
                success: 'toast-success',
                warning: 'toast-warning'
            },
            iconClass: 'toast-info',
            positionClass: 'toast-top-right',
            titleClass: 'toast-title',
            messageClass: 'toast-message',
            escapeHtml: true, // Set to false only for HTML you wrote yourself
            target: 'body',
            closeHtml: '<button type="button" aria-label="Close">&times;</button>',
            closeClass: 'toast-close-button',
            newestOnTop: true,
            preventDuplicates: false,
            progressBar: false,
            progressClass: 'toast-progress',
            rtl: false
        }, toastr.options);
    }
}));
