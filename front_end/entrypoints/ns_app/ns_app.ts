// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

// DevTools for NativeScript apps: V8 plus the DOM/CSS/Network domains that @nativescript/core
// implements. Browser-only panels (Lighthouse, Security, Recorder, Application, …) are not
// imported at all.
import '../shell/shell.js';
import '../../panels/elements/elements-meta.js';
import '../../panels/mobile_throttling/mobile_throttling-meta.js';
import '../../panels/network/network-meta.js';
import '../../panels/timeline/timeline-meta.js';
import '../../panels/angular_devtools/angular_devtools-meta.js';
import '../../panels/native_leaks/native_leaks-meta.js';
import '../inspector_main/inspector_main-meta.js';
import '../../panels/screencast/screencast-meta.js';

import * as Root from '../../core/root/root.js';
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

// @ts-expect-error Exposed for legacy layout tests
self.runtime = Root.Runtime.Runtime.instance({forceNew: true});
new Main.MainImpl.MainImpl();
