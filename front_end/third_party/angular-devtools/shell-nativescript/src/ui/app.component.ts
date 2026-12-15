/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import {Component} from '@angular/core';

import {DevToolsComponent} from '../../../ng-devtools';

@Component({
  selector: 'app-root',
  template: '<ng-devtools />',
  styles: ':host { display: block; height: 100%; }',
  imports: [DevToolsComponent],
})
export class AppComponent {}
