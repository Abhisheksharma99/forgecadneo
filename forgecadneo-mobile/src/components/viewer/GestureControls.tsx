import React, { useRef } from 'react';
import { PanResponder, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import * as THREE from 'three';

export interface GestureControlsProps {
  /** Camera to orbit. Mutated in place. */
  camera: THREE.PerspectiveCamera;
  /** Orbit target. Mutated in place (panning moves it). */
  target: THREE.Vector3;
  /** Called after every camera change so the owner can re-render the scene. */
  onChange: () => void;
  /** Called on a tap with normalized device coordinates (-1..1). */
  onTap?: (ndc: { x: number; y: number }) => void;
  enabled?: boolean;
}

const UP = new THREE.Vector3(0, 0, 1);
const ROTATE_SPEED = 0.008;
const MIN_POLAR = 0.05;
const MAX_POLAR = Math.PI - 0.05;
const TAP_MAX_DISTANCE = 8;
const TAP_MAX_DURATION_MS = 300;

interface Touch {
  x: number;
  y: number;
}

/**
 * Touch orbit controls for a Z-up CAD scene:
 * - one finger: orbit around the target
 * - two fingers: pinch to dolly, drag to pan
 * - tap: report normalized device coordinates
 */
export function GestureControls({ camera, target, onChange, onTap, enabled = true }: GestureControlsProps) {
  const size = useRef({ width: 1, height: 1 });
  const gesture = useRef({
    lastTouches: [] as Touch[],
    startTouch: null as Touch | null,
    startTime: 0,
    multiTouchSeen: false,
  });

  // Props change over time but the PanResponder is created once, so read them via a ref.
  const latest = useRef({ camera, target, onChange, onTap, enabled });
  latest.current = { camera, target, onChange, onTap, enabled };

  const readTouches = (event: GestureResponderEvent): Touch[] =>
    event.nativeEvent.touches.map((t) => ({ x: t.locationX, y: t.locationY }));

  const orbit = (dx: number, dy: number) => {
    const { camera: cam, target: tgt } = latest.current;
    const offset = new THREE.Vector3().subVectors(cam.position, tgt);
    const radius = offset.length();
    if (radius === 0) return;

    // Yaw around world Z.
    offset.applyAxisAngle(UP, -dx * ROTATE_SPEED);

    // Pitch around the camera's right axis, clamped away from the poles.
    const polar = Math.acos(THREE.MathUtils.clamp(offset.z / radius, -1, 1));
    const nextPolar = THREE.MathUtils.clamp(polar + dy * ROTATE_SPEED, MIN_POLAR, MAX_POLAR);
    const right = new THREE.Vector3().crossVectors(UP, offset);
    if (right.lengthSq() > 1e-12) {
      right.normalize();
      offset.applyAxisAngle(right, nextPolar - polar);
    }

    cam.position.copy(tgt).add(offset);
    cam.up.copy(UP);
    cam.lookAt(tgt);
  };

  const dolly = (scale: number) => {
    const { camera: cam, target: tgt } = latest.current;
    const offset = new THREE.Vector3().subVectors(cam.position, tgt);
    const radius = THREE.MathUtils.clamp(offset.length() * scale, cam.near * 4, cam.far / 4);
    offset.setLength(radius);
    cam.position.copy(tgt).add(offset);
  };

  const pan = (dx: number, dy: number) => {
    const { camera: cam, target: tgt } = latest.current;
    const distance = cam.position.distanceTo(tgt);
    const worldPerPixel = (2 * distance * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / size.current.height;

    cam.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const move = right.multiplyScalar(-dx * worldPerPixel).add(up.multiplyScalar(dy * worldPerPixel));

    cam.position.add(move);
    tgt.add(move);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.enabled,
      onMoveShouldSetPanResponder: () => latest.current.enabled,
      onPanResponderGrant: (event) => {
        const touches = readTouches(event);
        gesture.current.lastTouches = touches;
        gesture.current.startTouch = touches[0] ?? null;
        gesture.current.startTime = Date.now();
        gesture.current.multiTouchSeen = touches.length > 1;
      },
      onPanResponderMove: (event) => {
        const touches = readTouches(event);
        const previous = gesture.current.lastTouches;
        if (touches.length > 1) gesture.current.multiTouchSeen = true;

        if (touches.length === 1 && previous.length === 1) {
          orbit(touches[0].x - previous[0].x, touches[0].y - previous[0].y);
        } else if (touches.length >= 2 && previous.length >= 2) {
          const prevDistance = Math.hypot(previous[1].x - previous[0].x, previous[1].y - previous[0].y);
          const distance = Math.hypot(touches[1].x - touches[0].x, touches[1].y - touches[0].y);
          if (prevDistance > 0 && distance > 0) {
            dolly(prevDistance / distance);
          }
          const prevCenter = { x: (previous[0].x + previous[1].x) / 2, y: (previous[0].y + previous[1].y) / 2 };
          const center = { x: (touches[0].x + touches[1].x) / 2, y: (touches[0].y + touches[1].y) / 2 };
          pan(center.x - prevCenter.x, center.y - prevCenter.y);
        }

        gesture.current.lastTouches = touches;
        latest.current.onChange();
      },
      onPanResponderRelease: (event) => {
        const { startTouch, startTime, multiTouchSeen } = gesture.current;
        const end = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };
        const isTap =
          startTouch !== null &&
          !multiTouchSeen &&
          Date.now() - startTime < TAP_MAX_DURATION_MS &&
          Math.hypot(end.x - startTouch.x, end.y - startTouch.y) < TAP_MAX_DISTANCE;

        if (isTap && latest.current.onTap) {
          latest.current.onTap({
            x: (end.x / size.current.width) * 2 - 1,
            y: -(end.y / size.current.height) * 2 + 1,
          });
        }
        gesture.current.lastTouches = [];
        gesture.current.startTouch = null;
      },
      onPanResponderTerminate: () => {
        gesture.current.lastTouches = [];
        gesture.current.startTouch = null;
      },
    }),
  ).current;

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    size.current = { width: Math.max(1, width), height: Math.max(1, height) };
  };

  return <View style={StyleSheet.absoluteFill} onLayout={onLayout} {...panResponder.panHandlers} />;
}
