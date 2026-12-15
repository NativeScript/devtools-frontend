/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import {Events, MessageBus, Parameters} from '../../../protocol';

export const SEND_BINDING = '__nsNgDevtoolsSend';

type Listener = (...args: unknown[]) => void;

/** Replies sent when a request handler throws, so the UI never waits on a missing answer. */
const FALLBACK_REPLIES: {[topic: string]: (args: any[]) => [string, unknown[]]} = {
  getNestedProperties: ([position, propPath]) => [
    'nestedProperties',
    [position, {props: {}}, propPath],
  ],
};

function jsonReplacer(_key: string, value: unknown) {
  return typeof value === 'bigint' ? value.toString() : value;
}

/**
 * Talks to the DevTools panel over CDP: outgoing messages call the `Runtime.addBinding`
 * binding, incoming ones are delivered to `dispatch` by the panel's `Runtime.evaluate`.
 */
export class CdpMessageBus extends MessageBus<Events> {
  private listeners = new Map<string, Set<Listener>>();

  override on<E extends keyof Events>(topic: E, cb: Events[E]): () => void {
    const listeners = this.listeners.get(topic as string) ?? new Set<Listener>();
    listeners.add(cb as Listener);
    this.listeners.set(topic as string, listeners);
    return () => listeners.delete(cb as Listener);
  }

  override once<E extends keyof Events>(topic: E, cb: Events[E]): void {
    const unsubscribe = this.on(topic, ((...args: unknown[]) => {
      unsubscribe();
      (cb as Listener)(...args);
    }) as Events[E]);
  }

  override emit<E extends keyof Events>(topic: E, args?: Parameters<Events[E]>): boolean {
    const send = (globalThis as any)[SEND_BINDING];
    if (typeof send !== 'function') {
      return false;
    }
    try {
      send(JSON.stringify({topic, args}, jsonReplacer));
      return true;
    } catch (error) {
      console.error(`[ng-devtools] failed to send "${String(topic)}"`, error);
      return false;
    }
  }

  override destroy(): void {
    this.listeners.clear();
  }

  dispatch(topic: string, args: unknown[]): void {
    for (const listener of [...(this.listeners.get(topic) ?? [])]) {
      try {
        listener(...args);
      } catch (error) {
        console.error(`[ng-devtools] handler for "${topic}" threw`, error);
        const fallback = FALLBACK_REPLIES[topic]?.(args);
        if (fallback) {
          this.emit(fallback[0] as keyof Events, fallback[1] as any);
        }
      }
    }
  }
}
