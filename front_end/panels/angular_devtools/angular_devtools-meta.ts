// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import * as i18n from '../../core/i18n/i18n.js';
import * as UI from '../../ui/legacy/legacy.js';

import type * as AngularDevTools from './angular_devtools.js';

const UIStrings = {
  /**
   * @description Title of the Angular DevTools panel. "Angular" is a product name.
   */
  angular: 'Angular',
  /**
   * @description Command for showing the Angular DevTools panel.
   */
  showAngular: 'Show Angular',
} as const;
const str_ = i18n.i18n.registerUIStrings('panels/angular_devtools/angular_devtools-meta.ts', UIStrings);
const i18nLazyString = i18n.i18n.getLazilyComputedLocalizedString.bind(undefined, str_);

let loadedModule: (typeof AngularDevTools|undefined);

async function loadModule(): Promise<typeof AngularDevTools> {
  if (!loadedModule) {
    loadedModule = await import('./angular_devtools.js');
  }
  return loadedModule;
}

UI.ViewManager.registerViewExtension({
  location: UI.ViewManager.ViewLocationValues.PANEL,
  id: 'angular-devtools',
  title: i18nLazyString(UIStrings.angular),
  commandPrompt: i18nLazyString(UIStrings.showAngular),
  order: 35,
  persistence: UI.ViewManager.ViewPersistence.PERMANENT,
  async loadView() {
    const AngularDevTools = await loadModule();
    return new AngularDevTools.AngularDevToolsPanel.AngularDevToolsPanel();
  },
});
