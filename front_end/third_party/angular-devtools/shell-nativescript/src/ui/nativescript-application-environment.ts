/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import {ApplicationEnvironment, Environment} from '../../../ng-devtools';

export class NativeScriptApplicationEnvironment extends ApplicationEnvironment {
  override frameSelectorEnabled = false;

  override get environment(): Environment {
    return {production: true};
  }
}
