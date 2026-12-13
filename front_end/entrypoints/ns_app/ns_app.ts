// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

// DevTools for NativeScript apps: V8 plus the DOM/CSS/Network domains that @nativescript/core
// implements. Browser-only panels (Lighthouse, Security, Recorder, …) are not imported at all;
// Application shows only the app's key-value settings, as local storage.
import '../shell/shell.js';
import '../../panels/application/application-meta.js';
import '../../panels/elements/elements-meta.js';
import '../../panels/mobile_throttling/mobile_throttling-meta.js';
import '../../panels/network/network-meta.js';
import '../../panels/timeline/timeline-meta.js';
import '../../panels/angular_devtools/angular_devtools-meta.js';
import '../../panels/native_leaks/native_leaks-meta.js';
import '../inspector_main/inspector_main-meta.js';
import '../../panels/screencast/screencast-meta.js';

import * as Common from '../../core/common/common.js';
import * as Root from '../../core/root/root.js';
import * as SDK from '../../core/sdk/sdk.js';
import * as UI from '../../ui/legacy/legacy.js';
import * as Main from '../main/main.js';

// Registered by the shared shell or inspector_main, but meaningless without a browser page or a
// Google account.
for (const viewId of [
       'freestyler',
       'rendering',
       'network.blocked-urls',
       'network.config',
     ]) {
  UI.ViewManager.maybeRemoveViewExtension(viewId);
}

// Without a main frame, nothing reports the page's storage key, so it is asked for directly. The
// Universe that MainImpl creates replaces the TargetManager, so this waits for early initialization.
Common.Runnable.registerEarlyInitializationRunnable(() => ({
  run: async () => {
    SDK.TargetManager.TargetManager.instance().observeModels(SDK.StorageKeyManager.StorageKeyManager, {
      modelAdded: async (manager: SDK.StorageKeyManager.StorageKeyManager) => {
        if (!manager.target().hasAllCapabilities(SDK.Target.Capability.STORAGE)) {
          return;
        }
        const {storageKey} = await manager.target().storageAgent().invoke_getStorageKey({});
        if (storageKey) {
          manager.setMainStorageKey(storageKey);
          manager.updateStorageKeys(new Set([storageKey]));
        }
      },
      modelRemoved: () => {},
    });
  },
}));

// @ts-expect-error Exposed for legacy layout tests
self.runtime = Root.Runtime.Runtime.instance({forceNew: true});
new Main.MainImpl.MainImpl();
