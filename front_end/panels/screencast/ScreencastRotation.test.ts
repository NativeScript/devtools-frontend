// Copyright 2026 The NativeScript Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import {assert} from 'chai';

import * as Common from '../../core/common/common.js';
import {describeWithEnvironment} from '../../testing/EnvironmentHelpers.js';

import * as Screencast from './screencast.js';

const {
  deviceKeyForTargetId,
  GLOBAL_DEVICE_KEY,
  RotationStore,
  rotatedSize,
  rotationTransform,
  turnRotation,
} = Screencast.ScreencastRotation;
type Rotation = Screencast.ScreencastRotation.Rotation;
const LEFT = Screencast.ScreencastRotation.TurnDirection.LEFT;
const RIGHT = Screencast.ScreencastRotation.TurnDirection.RIGHT;

function apply([a, b, c, d, e, f]: number[], x: number, y: number): {x: number, y: number} {
  return {x: a * x + c * y + e, y: b * x + d * y + f};
}

describe('ScreencastRotation', () => {
  it('turns right clockwise through every quarter and back to upright', () => {
    const seen: Rotation[] = [];
    let rotation: Rotation = 0;
    for (let i = 0; i < 4; i++) {
      rotation = turnRotation(rotation, RIGHT);
      seen.push(rotation);
    }
    assert.deepEqual(seen, [90, 180, 270, 0]);
  });

  it('turns left counter-clockwise through every quarter and back to upright', () => {
    const seen: Rotation[] = [];
    let rotation: Rotation = 0;
    for (let i = 0; i < 4; i++) {
      rotation = turnRotation(rotation, LEFT);
      seen.push(rotation);
    }
    assert.deepEqual(seen, [270, 180, 90, 0]);
  });

  it('undoes a turn with a turn the other way', () => {
    for (const rotation of [0, 90, 180, 270] as Rotation[]) {
      assert.strictEqual(turnRotation(turnRotation(rotation, RIGHT), LEFT), rotation);
    }
  });

  it('swaps the size for quarter turns only', () => {
    assert.deepEqual(rotatedSize(393, 852, 0), {width: 393, height: 852});
    assert.deepEqual(rotatedSize(393, 852, 90), {width: 852, height: 393});
    assert.deepEqual(rotatedSize(393, 852, 180), {width: 393, height: 852});
    assert.deepEqual(rotatedSize(393, 852, 270), {width: 852, height: 393});
  });

  it('draws the turned image exactly over the turned size, starting at the origin', () => {
    const width = 393, height = 852;
    for (const rotation of [0, 90, 180, 270] as Rotation[]) {
      const matrix = rotationTransform(width, height, rotation);
      const corners = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => apply(matrix, x, y));
      const size = rotatedSize(width, height, rotation);
      assert.deepEqual(Math.min(...corners.map(p => p.x)), 0, `rotation ${rotation}`);
      assert.deepEqual(Math.min(...corners.map(p => p.y)), 0, `rotation ${rotation}`);
      assert.deepEqual(Math.max(...corners.map(p => p.x)), size.width, `rotation ${rotation}`);
      assert.deepEqual(Math.max(...corners.map(p => p.y)), size.height, `rotation ${rotation}`);
    }
  });

  it('turns the frame clockwise by the rotation', () => {
    const width = 393, height = 852;
    // The frame's top-left corner goes to the top-right after a clockwise quarter turn, and so on.
    assert.deepEqual(apply(rotationTransform(width, height, 90), 0, 0), {x: height, y: 0});
    assert.deepEqual(apply(rotationTransform(width, height, 180), 0, 0), {x: width, y: height});
    assert.deepEqual(apply(rotationTransform(width, height, 270), 0, 0), {x: 0, y: width});
    // A point on the frame's left edge lands on the top edge after 90°.
    assert.deepEqual(apply(rotationTransform(width, height, 90), 0, 100), {x: height - 100, y: 0});
  });

  it('keys rotations by the device of a shell target id', () => {
    const udid = 'C67ADF66-B7EC-4A40-9CFF-346FAEFCC4A4';
    assert.strictEqual(deviceKeyForTargetId(`ios-simulator:${udid}:org.nativescript.recipebox#3`),
                       `ios-simulator:${udid}`);
    assert.strictEqual(deviceKeyForTargetId(`ios-simulator:${udid}:org.example.other`), `ios-simulator:${udid}`);
    assert.strictEqual(deviceKeyForTargetId('android:192.168.1.20:5555:org.nativescript.recipebox#1'),
                       'android:192.168.1.20:5555');
  });

  it('falls back to one global key for ids it cannot read a device from', () => {
    assert.strictEqual(deviceKeyForTargetId('page'), GLOBAL_DEVICE_KEY);
    assert.strictEqual(deviceKeyForTargetId('F7C3A1B2'), GLOBAL_DEVICE_KEY);
    assert.strictEqual(deviceKeyForTargetId(''), GLOBAL_DEVICE_KEY);
  });
});

describeWithEnvironment('ScreencastRotation.RotationStore', () => {
  function makeSetting(value: Record<string, number> = {}): Common.Settings.Setting<Record<string, number>> {
    const setting = Common.Settings.Settings.instance().createSetting<Record<string, number>>(
        'ns-screencast-rotation-test', {}, Common.Settings.SettingStorageType.SESSION);
    setting.set(value);
    return setting;
  }

  it('keeps one rotation per device', () => {
    const setting = makeSetting();
    const store = new RotationStore(setting);
    assert.strictEqual(store.get('ios-simulator:A'), 0);
    store.set('ios-simulator:A', 90);
    store.set('ios-simulator:B', 270);
    assert.strictEqual(store.get('ios-simulator:A'), 90);
    assert.strictEqual(store.get('ios-simulator:B'), 270);
    assert.deepEqual(setting.get(), {'ios-simulator:A': 90, 'ios-simulator:B': 270});
  });

  it('drops a device turned back upright', () => {
    const setting = makeSetting({'ios-simulator:A': 180});
    const store = new RotationStore(setting);
    store.set('ios-simulator:A', 0);
    assert.deepEqual(setting.get(), {});
  });

  it('reads stored values that are not a quarter turn as upright', () => {
    const store = new RotationStore(makeSetting({a: 45, b: -90, c: 360}));
    assert.strictEqual(store.get('a'), 0);
    assert.strictEqual(store.get('b'), 0);
    assert.strictEqual(store.get('c'), 0);
  });

  it('is backed by the ns-screencast-rotation setting by default', () => {
    new RotationStore().set('ios-simulator:A', 90);
    assert.deepEqual(Common.Settings.Settings.instance().createSetting('ns-screencast-rotation', {}).get(),
                     {'ios-simulator:A': 90});
  });
});
