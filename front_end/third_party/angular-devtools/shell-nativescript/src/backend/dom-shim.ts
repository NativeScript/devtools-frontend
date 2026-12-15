/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

/**
 * Injected into the backend bundle by esbuild (`inject`): each export replaces references to the
 * global of the same name inside the bundle only, so the app's `globalThis` gains no DOM globals.
 */

import {angularVersion, appRootHosts, debugApi, NoMatch, ViewNode} from './ns-angular';

const noop = () => {};

/** The highlighter builds its icons at module load; nothing ever draws them. */
class Path2DShim {}
const NG_VERSION_SELECTOR = '[ng-version]';

/** Answers the backend's `[ng-version]` probes (version, ivy) from the root host view. */
function versionElement() {
  const version = angularVersion();
  if (!version) {
    return null;
  }
  return {
    __ngContext__: appRootHosts()[0]?.['__ngContext__'],
    getAttribute: (name: string) => (name === 'ng-version' ? version : null),
    hasAttribute: (name: string) => name === 'ng-version',
  };
}

function querySelectorAll(selector: string): any[] {
  return selector === NG_VERSION_SELECTOR ? appRootHosts() : [];
}

const documentShim = {
  querySelector: (selector: string) =>
    selector === NG_VERSION_SELECTOR ? versionElement() : null,
  querySelectorAll,
  getElementById: () => null,
  documentElement: {querySelectorAll, clientWidth: 0, clientHeight: 0},
  body: {children: [], appendChild: noop, removeChild: noop},
  addEventListener: noop,
  removeEventListener: noop,
};

const windowOverrides: Record<PropertyKey, () => unknown> = {
  ng: () => debugApi(),
  document: () => documentShim,
  addEventListener: () => noop,
  removeEventListener: () => noop,
  devicePixelRatio: () => 1,
  scrollX: () => 0,
  scrollY: () => 0,
};

// Everything else reads and writes through to the real global, so `$ng0`-style console
// references land where the console can see them.
const windowShim = new Proxy({} as any, {
  get: (_, key) =>
    Object.hasOwn(windowOverrides, key) ? windowOverrides[key]() : (globalThis as any)[key],
  has: (_, key) => Object.hasOwn(windowOverrides, key) || key in globalThis,
  set: (_, key, value) => Reflect.set(globalThis, key, value),
  defineProperty: (_, key, descriptor) => Reflect.defineProperty(globalThis, key, descriptor),
  deleteProperty: (_, key) => Reflect.deleteProperty(globalThis, key),
});

export {
  documentShim as document,
  windowShim as window,
  ViewNode as Node,
  ViewNode as Element,
  ViewNode as HTMLElement,
  NoMatch as Text,
  NoMatch as Comment,
  Path2DShim as Path2D,
};
