// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import * as Common from '../../core/common/common.js';

/**
 * Clockwise degrees the screencast is turned by. A simulator's framebuffer keeps the device's
 * native portrait shape whatever the interface orientation, and reports no rotation, so the user
 * turns the preview by hand until the app's interface is upright.
 */
export type Rotation = 0|90|180|270;

const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

export const GLOBAL_DEVICE_KEY = '*';

export const enum TurnDirection {
  LEFT = -1,
  RIGHT = 1,
}

/** Turns by a quarter: counter-clockwise for LEFT, clockwise for RIGHT, as Simulator.app does. */
export function turnRotation(rotation: Rotation, direction: TurnDirection): Rotation {
  const index = ROTATIONS.indexOf(rotation) + direction;
  return ROTATIONS[(index + ROTATIONS.length) % ROTATIONS.length];
}

export function isQuarterTurn(rotation: Rotation): boolean {
  return rotation === 90 || rotation === 270;
}

/** The size of a `width` × `height` box once turned by `rotation`. */
export function rotatedSize(width: number, height: number, rotation: Rotation): {width: number, height: number} {
  return isQuarterTurn(rotation) ? {width: height, height: width} : {width, height};
}

/**
 * The `CanvasRenderingContext2D.transform()` arguments that turn a `width` × `height` image by
 * `rotation` about the origin and move it back so it starts at the origin again.
 */
export function rotationTransform(width: number, height: number,
                                  rotation: Rotation): [number, number, number, number, number, number] {
  switch (rotation) {
    case 90:
      return [0, 1, -1, 0, height, 0];
    case 180:
      return [-1, 0, 0, -1, width, height];
    case 270:
      return [0, -1, 1, 0, 0, width];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

/**
 * The device part of a NativeScript DevTools target id. The shell names app targets
 * `<platform>:<device>:<app>` and their page targets add `#<n>`, which changes when the app
 * restarts. Android serials may themselves contain colons.
 */
export function deviceKeyForTargetId(targetId: string): string {
  const match = /^([^:#]+):(.+):[^:#]+(?:#\d+)?$/.exec(targetId);
  return match ? `${match[1]}:${match[2]}` : GLOBAL_DEVICE_KEY;
}

function asRotation(value: unknown): Rotation {
  return ROTATIONS.includes(value as Rotation) ? value as Rotation : 0;
}

/** One setting maps each device key to its rotation; devices left upright have no entry. */
export class RotationStore {
  readonly #setting: Common.Settings.Setting<Record<string, number>>;

  constructor(setting?: Common.Settings.Setting<Record<string, number>>) {
    this.#setting = setting ?? Common.Settings.Settings.instance().createSetting('ns-screencast-rotation', {});
  }

  get(deviceKey: string): Rotation {
    return asRotation(this.#setting.get()[deviceKey]);
  }

  set(deviceKey: string, rotation: Rotation): void {
    const rotations = {...this.#setting.get()};
    if (rotation) {
      rotations[deviceKey] = rotation;
    } else {
      delete rotations[deviceKey];
    }
    this.#setting.set(rotations);
  }
}
