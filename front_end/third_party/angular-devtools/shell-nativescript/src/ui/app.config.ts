/**
 * @license
 * Copyright Google LLC All Rights Reserved.
 *
 * Use of this source code is governed by an MIT-style license that can be
 * found in the LICENSE file at https://angular.dev/license
 */

import {ApplicationConfig} from '@angular/core';

import {ApplicationEnvironment, ApplicationOperations, provideSettings} from '../../../ng-devtools';
import {FrameManager} from '../../../ng-devtools/src/lib/application-services/frame_manager';
import {Events, MessageBus, PriorityAwareMessageBus} from '../../../protocol';

import {HostApplicationOperations} from './host-application-operations';
import {HostMessageBus} from './host-message-bus';
import {NativeScriptApplicationEnvironment} from './nativescript-application-environment';

export const appConfig: ApplicationConfig = {
  providers: [
    {provide: FrameManager, useFactory: () => FrameManager.initialize(null)},
    {provide: ApplicationOperations, useClass: HostApplicationOperations},
    {provide: ApplicationEnvironment, useClass: NativeScriptApplicationEnvironment},
    {
      provide: MessageBus,
      useFactory: (): MessageBus<Events> => new PriorityAwareMessageBus(new HostMessageBus()),
    },
    provideSettings(),
  ],
};
