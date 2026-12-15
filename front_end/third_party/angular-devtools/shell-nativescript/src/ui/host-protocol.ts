/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

/** `source` tag of messages this UI posts to its parent frame. */
export const UI_SOURCE = 'ng-devtools-ui';

/** `source` tag of messages the hosting DevTools panel posts into this frame. */
export const HOST_SOURCE = 'ns-devtools-host';

/** Posts to the hosting panel; values are JSON-normalized so `URL`s and the like survive cloning. */
export function postToHost(message: {[key: string]: unknown}): void {
  window.parent.postMessage(JSON.parse(JSON.stringify({source: UI_SOURCE, ...message})), '*');
}
