// Checked by "npm test", never run: code that apps moving from toastr are likely to contain.
import toastr from '../toastr';

declare const $toast: { jquery: string; length: number };

const settings = { showMethod: 'fadeIn', hideMethod: 'pluginOut', timeOut: 1000 };
toastr.options = settings;
toastr.options.closeButton = true;

const options: toastr.Options = { closeMethod: false, target: $toast, closeHtml: $toast };
const toast: HTMLElement | undefined = toastr.success('Saved', undefined, options);
toastr.info($toast, $toast);
toastr.info(document.createElement('b'), 5);
toastr.clear(toast, { force: true });
toastr.clear($toast);
toastr.remove($toast);
toastr.subscribe(response => response.map.type === 'error' && response.endTime?.getTime());

// @ts-expect-error a plain object is not a message
toastr.info({ text: 'Saved' });
// @ts-expect-error misspelled option
toastr.info('Saved', '', { timeout: 1000 });
