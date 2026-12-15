/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import {Events, MessageBus, Parameters} from '../../../protocol';

import {HOST_SOURCE, postToHost} from './host-protocol';

type Listener = (event: MessageEvent) => void;

/** Carries backend protocol messages between this frame and the hosting DevTools panel. */
export class HostMessageBus extends MessageBus<Events> {
  private listeners: Listener[] = [];

  override on<E extends keyof Events>(topic: E, cb: Events[E]): () => void {
    const listener = (event: MessageEvent) => {
      if (event.source === window.parent && isHostMessage(event, topic)) {
        (cb as (...args: unknown[]) => void)(...(event.data.args ?? []));
      }
    };
    window.addEventListener('message', listener);
    this.listeners.push(listener);
    return () => this.remove(listener);
  }

  override once<E extends keyof Events>(topic: E, cb: Events[E]): void {
    const unsubscribe = this.on(topic, ((...args: unknown[]) => {
      unsubscribe();
      (cb as (...args: unknown[]) => void)(...args);
    }) as Events[E]);
  }

  override emit<E extends keyof Events>(topic: E, args?: Parameters<Events[E]>): boolean {
    postToHost({topic, args});
    return true;
  }

  override destroy(): void {
    for (const listener of [...this.listeners]) {
      this.remove(listener);
    }
  }

  private remove(listener: Listener): void {
    window.removeEventListener('message', listener);
    this.listeners = this.listeners.filter((l) => l !== listener);
  }
}

function isHostMessage(event: MessageEvent, topic: PropertyKey): boolean {
  return event.data?.source === HOST_SOURCE && event.data.topic === topic;
}
