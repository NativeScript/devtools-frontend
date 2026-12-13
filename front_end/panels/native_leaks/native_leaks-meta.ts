// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import * as i18n from '../../core/i18n/i18n.js';
import * as UI from '../../ui/legacy/legacy.js';

import type * as NativeLeaks from './native_leaks.js';

const UIStrings = {
  /**
   * @description Title of the panel that lists native objects held from JavaScript and the reference cycles that leak them.
   */
  nativeLeaks: 'Native Leaks',
  /**
   * @description Command for showing the Native Leaks panel.
   */
  showNativeLeaks: 'Show Native Leaks',
} as const;
const str_ = i18n.i18n.registerUIStrings('panels/native_leaks/native_leaks-meta.ts', UIStrings);
const i18nLazyString = i18n.i18n.getLazilyComputedLocalizedString.bind(undefined, str_);

let loadedModule: (typeof NativeLeaks|undefined);

async function loadModule(): Promise<typeof NativeLeaks> {
  if (!loadedModule) {
    loadedModule = await import('./native_leaks.js');
  }
  return loadedModule;
}

UI.ViewManager.registerViewExtension({
  location: UI.ViewManager.ViewLocationValues.PANEL,
  id: 'native-leaks',
  title: i18nLazyString(UIStrings.nativeLeaks),
  commandPrompt: i18nLazyString(UIStrings.showNativeLeaks),
  order: 65,
  persistence: UI.ViewManager.ViewPersistence.PERMANENT,
  async loadView() {
    const NativeLeaks = await loadModule();
    return new NativeLeaks.NativeLeaksPanel.NativeLeaksPanel();
  },
});
