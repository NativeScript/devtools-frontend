/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import {ApplicationOperations, Frame} from '../../../ng-devtools';
import {DirectivePosition, ElementPosition, SignalNodePosition} from '../../../protocol';

import {postToHost} from './host-protocol';

const STORAGE_KEY = 'ng-devtools-nativescript';

/**
 * Forwards navigation-style operations to the hosting panel, which decides what they mean for a
 * NativeScript app. Settings persist in this frame's `localStorage`.
 */
export class HostApplicationOperations extends ApplicationOperations {
  override viewSource(position: ElementPosition, target: Frame, directiveIndex?: number): void {
    this.forward('viewSource', [position, target, directiveIndex]);
  }

  override selectDomElement(position: ElementPosition, target: Frame): void {
    this.forward('selectDomElement', [position, target]);
  }

  override inspect(directivePosition: DirectivePosition, objectPath: string[], target: Frame): void {
    this.forward('inspect', [directivePosition, objectPath, target]);
  }

  override inspectSignal(position: SignalNodePosition, target: Frame): void {
    this.forward('inspectSignal', [position, target]);
  }

  override viewSourceFromRouter(name: string, type: string, target: Frame): void {
    this.forward('viewSourceFromRouter', [name, type, target]);
  }

  override setSignalBreakpoint(position: SignalNodePosition, target: Frame): Promise<boolean> {
    this.forward('setSignalBreakpoint', [position, target]);
    return Promise.resolve(false);
  }

  override removeSignalBreakpoint(position: SignalNodePosition, target: Frame): Promise<boolean> {
    this.forward('removeSignalBreakpoint', [position, target]);
    return Promise.resolve(false);
  }

  override getActiveSignalBreakpoints(): Promise<SignalNodePosition[]> {
    return Promise.resolve([]);
  }

  override onSignalBreakpointsCleared(): () => void {
    return () => {};
  }

  override async setStorageItems(items: {[key: string]: unknown}): Promise<void> {
    this.write({...this.read(), ...items});
  }

  override async getStorageItems(keys: string[]): Promise<{[key: string]: unknown}> {
    const stored = this.read();
    return Object.fromEntries(keys.filter((key) => key in stored).map((key) => [key, stored[key]]));
  }

  override async removeStorageItems(keys: string[]): Promise<void> {
    const stored = this.read();
    for (const key of keys) {
      delete stored[key];
    }
    this.write(stored);
  }

  private forward(operation: string, args: unknown[]): void {
    console.info(`[ng-devtools] forwarding ${operation} to host`, args);
    postToHost({operation, args});
  }

  private read(): {[key: string]: unknown} {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    } catch {
      return {};
    }
  }

  private write(items: {[key: string]: unknown}): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (error) {
      console.error('[ng-devtools] unable to persist settings', error);
    }
  }
}
