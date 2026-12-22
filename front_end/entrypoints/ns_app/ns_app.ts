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
import * as i18n from '../../core/i18n/i18n.js';
import type * as ProtocolClient from '../../core/protocol_client/protocol_client.js';
import * as Root from '../../core/root/root.js';
import * as SDK from '../../core/sdk/sdk.js';
import type * as Sources from '../../panels/sources/sources.js';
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

// Attaching a native debugger stops the app briefly and locks out Xcode and Android Studio, so it
// is off until asked for. The proxy serves the debugger as an extra target next to the app.
Common.Settings.registerSettingExtension({
  category: Common.Settings.SettingCategory.SOURCES,
  storageType: Common.Settings.SettingStorageType.SYNCED,
  title: i18n.i18n.lockedLazyString('Native debugging (Java, Kotlin, Swift, Objective-C)'),
  settingName: 'ns-native-debugging',
  settingType: Common.Settings.SettingType.BOOLEAN,
  defaultValue: false,
  options: [
    {value: true, title: i18n.i18n.lockedLazyString('Enable native debugging')},
    {value: false, title: i18n.i18n.lockedLazyString('Disable native debugging')},
  ],
});

Common.Runnable.registerEarlyInitializationRunnable(() => ({
  run: async () => {
    const setting = Common.Settings.Settings.instance().moduleSetting<boolean>('ns-native-debugging');
    const send = (target: SDK.Target.Target, enabled: boolean): void => {
      void target.router()?.connection.send(
          'NativeScript.setNativeDebugging' as ProtocolClient.CDPConnection.Command, {enabled} as never, undefined);
    };
    SDK.TargetManager.TargetManager.instance().observeTargets({
      targetAdded: (target: SDK.Target.Target) => {
        // The proxy starts with native debugging off, so only an enabled setting needs sending.
        if (target.type() === SDK.Target.Type.TAB && setting.get()) {
          send(target, true);
        }
      },
      targetRemoved: () => {},
    });
    setting.addChangeListener(() => {
      const root = SDK.TargetManager.TargetManager.instance().rootTarget();
      if (root?.type() === SDK.Target.Type.TAB) {
        send(root, setting.get());
      }
    });
  },
}));

// The proxy follows the app's native log (logcat, os_log) for the Console; turning this off stops
// that stream rather than hiding its lines. The Console settings pane shows it too.
Common.Settings.registerSettingExtension({
  category: Common.Settings.SettingCategory.CONSOLE,
  storageType: Common.Settings.SettingStorageType.SYNCED,
  title: i18n.i18n.lockedLazyString('Show native logs'),
  settingName: 'ns-native-logs',
  settingType: Common.Settings.SettingType.BOOLEAN,
  defaultValue: true,
  options: [
    {value: true, title: i18n.i18n.lockedLazyString('Show native logs')},
    {value: false, title: i18n.i18n.lockedLazyString('Hide native logs')},
  ],
});

Common.Runnable.registerEarlyInitializationRunnable(() => ({
  run: async () => {
    const setting = Common.Settings.Settings.instance().moduleSetting<boolean>('ns-native-logs');
    // Shells that predate the command answer it with an error, which is dropped here.
    const send = (target: SDK.Target.Target, enabled: boolean): void => {
      void target.router()?.connection.send(
          'NativeScript.setNativeLogs' as ProtocolClient.CDPConnection.Command, {enabled} as never, undefined);
    };
    SDK.TargetManager.TargetManager.instance().observeTargets({
      targetAdded: (target: SDK.Target.Target) => {
        if (target.type() === SDK.Target.Type.TAB) {
          send(target, setting.get());
        }
      },
      targetRemoved: () => {},
    });
    setting.addChangeListener(() => {
      const root = SDK.TargetManager.TargetManager.instance().rootTarget();
      if (root?.type() === SDK.Target.Type.TAB) {
        send(root, setting.get());
      }
    });
  },
}));

// Browser entrypoints get the Page navigator from browser_debugger, which needs a main frame; this
// one lists the app's scripts and, while native debugging is on, its native sources.
UI.ViewManager.registerViewExtension({
  location: UI.ViewManager.ViewLocationValues.NAVIGATOR_VIEW,
  id: 'navigator-network',
  title: i18n.i18n.lockedLazyString('Page'),
  commandPrompt: i18n.i18n.lockedLazyString('Show Page'),
  order: 2,
  persistence: UI.ViewManager.ViewPersistence.PERMANENT,
  async loadView(universe) {
    const SourcesModule: typeof Sources = await import('../../panels/sources/sources.js');
    return SourcesModule.SourcesNavigator.NetworkNavigatorView.instance({
      forceNew: null,
      networkProjectManager: universe.networkProjectManager,
    });
  },
});

// @ts-expect-error Exposed for legacy layout tests
self.runtime = Root.Runtime.Runtime.instance({forceNew: true});
new Main.MainImpl.MainImpl();
