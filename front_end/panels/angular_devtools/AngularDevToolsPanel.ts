// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import type * as Common from '../../core/common/common.js';
import * as SDK from '../../core/sdk/sdk.js';
import type * as Protocol from '../../generated/protocol.js';
import * as UI from '../../ui/legacy/legacy.js';

/** The prebuilt Angular DevTools UI in third_party, served with this frontend. */
const UI_URL = new URL('../../third_party/angular-devtools/package/index.html', import.meta.url).href;
/** The app-side backend, injected into Angular apps that don't import it. */
const BACKEND_URL = new URL('../../third_party/angular-devtools/package/ns-backend.js', import.meta.url).href;
/** Installed by the CDP host; the app-side backend sends `{topic, args}` JSON through it. */
const SEND_BINDING = '__nsNgDevtoolsSend';
/** Defined by the app-side backend; receives `{topic, args}` JSON. */
const RECEIVE_FUNCTION = '__nsNgDevtoolsReceive';
/** An Angular app in dev mode on a `@nativescript/core` that publishes `nscore`. */
const CAN_INJECT_EXPRESSION =
    `typeof globalThis.ng?.getComponent === 'function' && typeof globalThis.nscore?.getWindows === 'function'`;
const UI_SOURCE = 'ng-devtools-ui';
const HOST_SOURCE = 'ns-devtools-host';
const BACKEND_WAIT_MS = 5000;
/** Angular may bootstrap long after the app starts, e.g. when it starts paused. */
const LATE_BACKEND_WAIT_MS = 60_000;
const BACKEND_POLL_MS = 250;
const LATE_BACKEND_POLL_MS = 1000;

interface UiMessage {
  source?: string;
  topic?: string;
  args?: unknown[];
  operation?: string;
}

/**
 * Hosts the Angular DevTools UI in an iframe and relays its message bus to the backend running in
 * the inspected NativeScript app: iframe → app through `Runtime.evaluate`, app → iframe through a
 * `Runtime.addBinding` binding.
 */
export class AngularDevToolsPanel extends UI.Panel.Panel implements SDK.TargetManager.Observer {
  readonly #iframe: HTMLIFrameElement;
  #target: SDK.Target.Target|null = null;
  #attachGeneration = 0;
  #loadCount = 0;

  constructor() {
    super('angular-devtools');
    this.#iframe = document.createElement('iframe');
    this.#iframe.title = 'Angular DevTools';
    this.#iframe.style.cssText = 'flex: auto; width: 100%; height: 100%; border: 0;';
    this.contentElement.style.display = 'flex';
    this.contentElement.appendChild(this.#iframe);
    window.addEventListener('message', this.#onUiMessage);
    SDK.TargetManager.TargetManager.instance().observeTargets(this);
  }

  targetAdded(target: SDK.Target.Target): void {
    if (target === SDK.TargetManager.TargetManager.instance().primaryPageTarget()) {
      void this.#attach(target);
    }
  }

  targetRemoved(target: SDK.Target.Target): void {
    if (target !== this.#target) {
      return;
    }
    target.model(SDK.RuntimeModel.RuntimeModel)?.removeEventListener(SDK.RuntimeModel.Events.BindingCalled, this.#onBindingCalled);
    this.#target = null;
    this.#attachGeneration++;
  }

  async #attach(target: SDK.Target.Target): Promise<void> {
    const generation = ++this.#attachGeneration;
    this.#target = target;
    target.model(SDK.RuntimeModel.RuntimeModel)?.addEventListener(SDK.RuntimeModel.Events.BindingCalled, this.#onBindingCalled);
    await target.runtimeAgent().invoke_addBinding({name: SEND_BINDING});

    // The UI stops polling for Angular after ~10s, so it is (re)loaded only once the backend of
    // this process is up, or the wait has run out (e.g. not an Angular app).
    const ready = await this.#waitForBackend(target, generation, BACKEND_WAIT_MS, BACKEND_POLL_MS);
    this.#loadUi(generation);
    if (!ready && await this.#waitForBackend(target, generation, LATE_BACKEND_WAIT_MS, LATE_BACKEND_POLL_MS)) {
      this.#loadUi(generation);
    }
  }

  #loadUi(generation: number): void {
    if (generation === this.#attachGeneration) {
      this.#iframe.src = `${UI_URL}?t=${generation}-${++this.#loadCount}`;
    }
  }

  async #waitForBackend(target: SDK.Target.Target, generation: number, timeoutMs: number, pollMs: number):
      Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    let injected = false;
    while (generation === this.#attachGeneration && Date.now() < deadline) {
      if (await this.#evaluatesToTrue(target, `typeof globalThis.${RECEIVE_FUNCTION} === 'function'`)) {
        return true;
      }
      if (!injected && await this.#evaluatesToTrue(target, CAN_INJECT_EXPRESSION)) {
        injected = true;
        await this.#injectBackend(target);
        continue;
      }
      await new Promise(resolve => setTimeout(resolve, pollMs));
    }
    return false;
  }

  async #injectBackend(target: SDK.Target.Target): Promise<void> {
    const response = await fetch(BACKEND_URL);
    if (!response.ok) {
      console.error(`[angular-devtools] no backend to inject: ${response.status}`);
      return;
    }
    const result = await target.runtimeAgent().invoke_evaluate({
      expression: `${await response.text()}\n//# sourceURL=ns-angular-devtools-backend.js`,
      silent: true,
    });
    if (result.exceptionDetails) {
      console.error('[angular-devtools] backend injection failed', result.exceptionDetails);
    }
  }

  async #evaluatesToTrue(target: SDK.Target.Target, expression: string): Promise<boolean> {
    const response = await target.runtimeAgent().invoke_evaluate({expression, returnByValue: true, silent: true});
    return response.result?.value === true;
  }

  #onBindingCalled = (event: Common.EventTarget.EventTargetEvent<Protocol.Runtime.BindingCalledEvent>): void => {
    if (event.data.name !== SEND_BINDING || !this.#iframe.contentWindow) {
      return;
    }
    let message: {topic: string, args?: unknown[]};
    try {
      message = JSON.parse(event.data.payload);
    } catch {
      return;
    }
    this.#iframe.contentWindow.postMessage({source: HOST_SOURCE, topic: message.topic, args: message.args ?? []}, '*');
  };

  #onUiMessage = (event: MessageEvent<UiMessage>): void => {
    if (event.source !== this.#iframe.contentWindow || event.data?.source !== UI_SOURCE) {
      return;
    }
    const {topic, args, operation} = event.data;
    if (operation) {
      console.info(`[angular-devtools] operation not supported yet: ${operation}`);
      return;
    }
    if (!topic || !this.#target) {
      return;
    }
    const payload = JSON.stringify({topic, args: args ?? []});
    void this.#target.runtimeAgent().invoke_evaluate({
      expression: `globalThis.${RECEIVE_FUNCTION}?.(${JSON.stringify(payload)})`,
      silent: true,
    });
  };
}
