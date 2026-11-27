// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import type * as Common from '../../core/common/common.js';
import * as SDK from '../../core/sdk/sdk.js';
import type * as Protocol from '../../generated/protocol.js';
import * as UI from '../../ui/legacy/legacy.js';

/** Served by the NativeScript DevTools shell next to this frontend. */
const UI_URL = '/angular-devtools/index.html';
/** Installed by the CDP host; the app-side backend sends `{topic, args}` JSON through it. */
const SEND_BINDING = '__nsNgDevtoolsSend';
/** Defined by the app-side backend; receives `{topic, args}` JSON. */
const RECEIVE_FUNCTION = '__nsNgDevtoolsReceive';
const UI_SOURCE = 'ng-devtools-ui';
const HOST_SOURCE = 'ns-devtools-host';
const BACKEND_WAIT_MS = 5000;
const BACKEND_POLL_MS = 250;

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
    const deadline = Date.now() + BACKEND_WAIT_MS;
    while (generation === this.#attachGeneration && Date.now() < deadline && !(await this.#backendReady(target))) {
      await new Promise(resolve => setTimeout(resolve, BACKEND_POLL_MS));
    }
    if (generation === this.#attachGeneration) {
      this.#iframe.src = `${UI_URL}?t=${generation}`;
    }
  }

  async #backendReady(target: SDK.Target.Target): Promise<boolean> {
    const response = await target.runtimeAgent().invoke_evaluate({
      expression: `typeof globalThis.${RECEIVE_FUNCTION} === 'function'`,
      returnByValue: true,
      silent: true,
    });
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
