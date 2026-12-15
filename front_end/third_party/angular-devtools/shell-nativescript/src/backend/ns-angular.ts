/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import type {ComponentTreeNode} from '../../../ng-devtools-backend/src/lib/shared/interfaces';

/** The subset of a NativeScript `ViewBase` the backend relies on. */
export interface NsView {
  nodeName?: string;
  eachChildView(callback: (child: NsView) => boolean | void): void;
  [key: string]: any;
}

type DebugFn = (...args: any[]) => any;

interface DebugApi {
  getComponent?: DebugFn;
  getDirectives?: DebugFn;
  getDirectiveMetadata?: DebugFn;
  getHostElement?: DebugFn;
  getOwningComponent?: DebugFn;
  getRootComponents?: DebugFn;
  [key: string]: unknown;
}

const g = globalThis as any;

export function isNsView(value: unknown): value is NsView {
  return (
    typeof value === 'object' && value !== null && typeof (value as any).eachChildView === 'function'
  );
}

/** Stands in for DOM `Node`/`Element`: NativeScript views are the app's nodes. */
export class ViewNode {
  static readonly ELEMENT_NODE = 1;
  static readonly TEXT_NODE = 3;
  static readonly COMMENT_NODE = 8;
  static [Symbol.hasInstance](value: unknown): boolean {
    return isNsView(value);
  }
}

/** Stands in for DOM classes that no NativeScript object should match. */
export class NoMatch {
  static [Symbol.hasInstance](): boolean {
    return false;
  }
}

// Angular's own discovery utils reference `Node` (dev-mode assertDomNode) and `Text`
// (getDirectives) as globals. They are defined only for the duration of a debug API call so
// that app code and libraries sniffing for a DOM never observe them.
const SCOPED_GLOBALS: [string, unknown][] = [
  ['Node', ViewNode],
  ['Text', NoMatch],
];
let scopeDepth = 0;
let installedGlobals: string[] = [];

function withDomGlobals<T>(fn: () => T): T {
  if (scopeDepth++ === 0) {
    installedGlobals = [];
    for (const [name, value] of SCOPED_GLOBALS) {
      if (!(name in g)) {
        g[name] = value;
        installedGlobals.push(name);
      }
    }
  }
  try {
    return fn();
  } finally {
    if (--scopeDepth === 0) {
      for (const name of installedGlobals) {
        delete g[name];
      }
      installedGlobals = [];
    }
  }
}

// These run app code (change detection, navigation) or register callbacks rather than inspect
// nodes, so they must see the app's real globals.
const UNSCOPED_APIS = new Set<PropertyKey>([
  'applyChanges',
  'enableProfiling',
  'ɵsetProfiler',
  'ɵnavigateByUrl',
  // An app's own (@nativescript/angular in dev mode) provides its own DOM stand-ins.
  'getComponentForest',
]);

let proxiedApi: DebugApi | undefined;
let debugApiProxy: DebugApi | undefined;
const scopedFunctions = new WeakMap<Function, Function>();

/**
 * `globalThis.ng` as seen by the backend: every node-inspecting function runs with the scoped
 * DOM globals, and `getComponentForest` walks the NativeScript view tree unless the app provides one.
 */
export function debugApi(): DebugApi | undefined {
  const real: DebugApi | undefined = g.ng;
  if (real === undefined || real === null) {
    return undefined;
  }
  if (real !== proxiedApi) {
    proxiedApi = real;
    debugApiProxy = new Proxy(real, {
      get(target, key) {
        const value = Reflect.get(target, key);
        if (key === 'getComponentForest' && typeof value !== 'function') {
          return getComponentForest;
        }
        if (typeof value !== 'function' || UNSCOPED_APIS.has(key)) {
          return value;
        }
        let scoped = scopedFunctions.get(value);
        if (!scoped) {
          scoped = (...args: unknown[]) =>
            withDomGlobals(() => (value as DebugFn).apply(target, args));
          scopedFunctions.set(value, scoped);
        }
        return scoped;
      },
      has(target, key) {
        return key === 'getComponentForest' || Reflect.has(target, key);
      },
    });
  }
  return debugApiProxy;
}

function attempt<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

interface NsCoreWindowInfo {
  rootView: unknown;
  modals: unknown[];
}

/** Every window's root view and the modals over it, from core's dev-mode `nscore` global. */
function rootViews(): NsView[] {
  const windows: NsCoreWindowInfo[] = attempt(() => g.nscore?.getWindows()) ?? [];
  return windows.flatMap((window) => [window.rootView, ...(window.modals ?? [])]).filter(isNsView);
}

/**
 * Host views of bootstrapped root components. NativeScript keeps the bootstrap host (e.g.
 * `AppHostView`) outside the visual tree; the root view is its content.
 */
export function appRootHosts(): NsView[] {
  const ng = debugApi();
  if (!ng?.getRootComponents || !ng.getHostElement) {
    return [];
  }
  const hosts = new Set<NsView>();
  for (const view of rootViews()) {
    for (const component of attempt(() => ng.getRootComponents!(view)) ?? []) {
      const host = attempt(() => ng.getHostElement!(component));
      if (isNsView(host)) {
        hosts.add(host);
      }
    }
  }
  return [...hosts];
}

export function angularVersion(): string | null {
  for (const host of appRootHosts()) {
    const version = host['ng-version'];
    if (typeof version === 'string' && version) {
      return version;
    }
  }
  return null;
}

function componentName(ng: DebugApi, component: any): string {
  return (
    attempt(() => ng.getDirectiveMetadata?.(component)?.name) ??
    component?.constructor?.name ??
    'Component'
  );
}

function tagName(view: NsView): string {
  return view.nodeName ?? view.constructor?.name ?? 'View';
}

function describeView(ng: DebugApi, view: NsView): ComponentTreeNode | null {
  const component = attempt(() => ng.getComponent?.(view)) ?? null;
  const directives: any[] = attempt(() => ng.getDirectives?.(view)) ?? [];
  if (!component && !directives.length) {
    return null;
  }
  return {
    children: [],
    component: component
      ? {instance: component, name: componentName(ng, component), isElement: false}
      : null,
    directives: directives.map((instance) => ({instance, name: instance.constructor.name})),
    tagName: tagName(view),
    nativeElement: view as any,
    hydration: undefined,
    static: false,
    controlFlowBlock: null,
  };
}

function walk(ng: DebugApi, view: NsView, out: ComponentTreeNode[], visited: Set<NsView>): void {
  if (visited.has(view)) {
    return;
  }
  visited.add(view);
  const node = describeView(ng, view);
  if (node) {
    out.push(node);
  }
  const target = node ? node.children : out;
  attempt(() =>
    view.eachChildView((child) => {
      walk(ng, child, target, visited);
      return true;
    }),
  );
}

function getComponentForest(): ComponentTreeNode[] {
  const ng = debugApi();
  if (!ng) {
    return [];
  }
  const forest: ComponentTreeNode[] = [];
  for (const root of rootViews()) {
    const visited = new Set<NsView>();
    let nodes: ComponentTreeNode[] = [];
    walk(ng, root, nodes, visited);

    // Re-parent the tree under owning components whose hosts sit outside the visual tree.
    let owner = attempt(() => ng.getOwningComponent?.(root));
    while (owner) {
      const host = attempt(() => ng.getHostElement?.(owner));
      if (!isNsView(host) || visited.has(host)) {
        break;
      }
      visited.add(host);
      nodes = [
        {
          children: nodes,
          component: {instance: owner, name: componentName(ng, owner), isElement: false},
          directives: (attempt(() => ng.getDirectives?.(host)) ?? []).map((instance: any) => ({
            instance,
            name: instance.constructor.name,
          })),
          tagName: tagName(host),
          nativeElement: host as any,
          hydration: undefined,
          static: false,
          controlFlowBlock: null,
        },
      ];
      owner = attempt(() => ng.getOwningComponent?.(host));
    }
    forest.push(...nodes);
  }
  return forest;
}
