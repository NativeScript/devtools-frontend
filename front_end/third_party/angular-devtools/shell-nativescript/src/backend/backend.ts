/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

/**
 * Angular DevTools backend for NativeScript apps.
 *
 * Contract with the host (the DevTools panel, over CDP):
 * - incoming: the host evaluates `globalThis.__nsNgDevtoolsReceive(json)`, json = `{topic, args}`;
 * - outgoing: the backend calls the `__nsNgDevtoolsSend` binding (`Runtime.addBinding`) with the
 *   same shape, and drops messages while the binding is absent;
 * - the app's views come from `globalThis.nscore`, which `@nativescript/core` publishes in
 *   development builds.
 */

import {initializeMessageBus} from '../../../ng-devtools-backend';

import {CdpMessageBus} from './cdp-message-bus';
import {appRootHosts, debugApi} from './ns-angular';

const RECEIVE_FUNCTION = '__nsNgDevtoolsReceive';

// The highlighter, inspector and overlays draw on a DOM canvas, which NativeScript lacks.
// `shutdown` destroys the bus for good, while panels re-attach to the same app process.
const IGNORED_TOPICS = new Set([
  'shutdown',
  'inspectorStart',
  'inspectorEnd',
  'createHighlightOverlay',
  'removeHighlightOverlay',
]);
const IGNORED_CONFIG_KEYS = ['cdHighlighting', 'hydrationOverlays'];

function withoutCanvasFeatures(topic: string, args: unknown[]): unknown[] {
  if (topic !== 'setConfig' || typeof args[0] !== 'object' || args[0] === null) {
    return args;
  }
  const config = {...(args[0] as Record<string, unknown>)};
  for (const key of IGNORED_CONFIG_KEYS) {
    delete config[key];
  }
  return [config, ...args.slice(1)];
}

const g = globalThis as any;

function angularIsReady(): boolean {
  return typeof debugApi()?.getComponent === 'function' && appRootHosts().length > 0;
}

function install(): void {
  const bus = new CdpMessageBus();
  let initialized = false;

  const handle = (json: string) => {
    let message: {topic?: unknown; args?: unknown};
    try {
      message = JSON.parse(json);
    } catch (error) {
      console.error('[ng-devtools] dropped malformed message', error);
      return;
    }
    if (typeof message?.topic !== 'string' || IGNORED_TOPICS.has(message.topic)) {
      return;
    }
    // The backend's feature detection runs once at initialization, so wait for a bootstrapped
    // app; the UI keeps polling `queryNgAvailability` until then.
    if (!initialized) {
      if (!angularIsReady()) {
        return;
      }
      initialized = true;
      try {
        initializeMessageBus(bus);
      } catch (error) {
        console.error('[ng-devtools] backend initialization failed', error);
      }
    }
    const args = Array.isArray(message.args) ? message.args : [];
    bus.dispatch(message.topic, withoutCanvasFeatures(message.topic, args));
  };

  // Deferred so backend work never runs inside the inspector's `Runtime.evaluate` dispatch.
  g[RECEIVE_FUNCTION] = (json: string) => {
    setTimeout(() => handle(json), 0);
  };
}

if (typeof g[RECEIVE_FUNCTION] !== 'function') {
  install();
}
