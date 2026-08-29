/**
 * AssemblyScene -- Orchestrates all assembly parts within the R3F Canvas.
 *
 * PERFORMANCE ARCHITECTURE: the per-frame animation path is fully imperative.
 * The frame loop reads store state via getState() (no React subscriptions to
 * the clocks), computes each part's pose (explode lerp + kinematic motion) and
 * writes transforms directly onto the groups registered in assemblyRuntime.
 * React only re-renders on discrete events (selection, view mode, part list).
 *
 * The canvas runs in frameloop="demand": this loop calls invalidate() only
 * while something is actually animating (playback, motion, or springs still
 * settling), so an idle viewer costs zero CPU/GPU.
 *
 * Responsibilities:
 * - Render all AssemblyPartMesh components inside a model-space group
 *   (OpenSCAD is Z-up; the group rotates model space into three.js Y-up world)
 * - Advance the assemble/explode playback clock and the motion clock
 * - Apply spring-smoothed poses to registered part objects
 * - Render exploded-view tracelines and part-to-part measurements
 * - Handle click-on-empty-space to deselect
 */
import { useCallback, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AssemblyPartMesh } from './AssemblyPartMesh';
import { AssemblyTracelines } from './AssemblyTracelines';
import { AssemblyMeasurement } from './AssemblyMeasurement';
import { AssemblyMotionTraces } from './AssemblyMotionTraces';
import { AssemblyExplodeGizmo } from './AssemblyExplodeGizmo';
import { useAssemblyStore, EASING_FUNCTIONS } from './useAssemblyStore';
import { computeExplodeLayout } from './explodeLayout';
import {
  compileMotions,
  computePartPose,
  getDraggingPart,
  getPartObject,
  stepAssembleProgress,
  type PartPose,
} from './assemblyRuntime';

/** Spring factor -- exponential decay toward target, frame-rate independent */
const SPRING_FACTOR = 0.001;

/** Squared distance below which a spring is considered settled (mm^2) */
const SETTLE_EPSILON_SQ = 1e-6;

const _pose: PartPose = {
  position: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
};

export function AssemblyScene() {
  // Reactive subscriptions ONLY for values that change on discrete user
  // actions -- never per-frame.
  const parts = useAssemblyStore((s) => s.parts);
  const geometries = useAssemblyStore((s) => s.geometries);
  const motions = useAssemblyStore((s) => s.motions);
  const explodeDistance = useAssemblyStore((s) => s.explodeDistance);
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const setSelectedPart = useAssemblyStore((s) => s.setSelectedPart);
  const setMeasurementPending = useAssemblyStore((s) => s.setMeasurementPending);

  const invalidate = useThree((s) => s.invalidate);

  // Precomputed, changes only when parts/geometries/motions change
  const explodeLayout = useMemo(
    () => computeExplodeLayout(parts, geometries, explodeDistance),
    [parts, geometries, explodeDistance],
  );

  const compiledMotions = useMemo(() => compileMotions(motions), [motions]);

  const maxStep = useMemo(
    () => Math.max(...parts.map((p) => p.assemblyStep), 0),
    [parts],
  );

  // True while any spring is still converging -- keeps demand frames flowing
  const unsettledRef = useRef(false);

  useFrame((_, rawDelta) => {
    const s = useAssemblyStore.getState();
    // Demand-mode frames can be far apart; clamp so springs/clocks stay stable
    const delta = Math.min(rawDelta, 0.1);

    // ---- Advance clocks ----
    if (s.isMotionPlaying) {
      s.setMotionTime(s.motionTime + delta * s.motionSpeed);
    }

    if (s.isPlaying) {
      const newTime = s.playbackTime + delta * s.playbackSpeed;
      if (newTime >= s.totalDuration) {
        s.setPlaybackTime(s.totalDuration);
        s.setExplodeProgress(0); // fully assembled
        s.pause();
      } else {
        s.setPlaybackTime(newTime);
        // Sync explode progress for the explode slider UI
        const globalT = newTime / s.totalDuration;
        const easingFn = EASING_FUNCTIONS[s.animationEasing];
        s.setExplodeProgress(1 - easingFn(globalT));
      }
    }

    // ---- Compute + apply poses imperatively ----
    const usePlayback = s.isPlaying || s.playbackTime > 0;
    const globalT = Math.max(0, Math.min(1, s.playbackTime / s.totalDuration));
    const easingFn = EASING_FUNCTIONS[s.animationEasing];
    const scope = s.motions.length > 0 ? { ...s.motionScope, t: s.motionTime } : s.motionScope;

    const lerpFactor = 1 - Math.pow(SPRING_FACTOR, delta);
    let unsettled = false;

    const draggingId = getDraggingPart();

    for (const part of s.parts) {
      // The explode-edit gizmo owns this part's transform while dragging
      if (part.id === draggingId) continue;
      const object = getPartObject(part.id);
      if (!object) continue;

      const assembleProgress = usePlayback
        ? stepAssembleProgress(part.assemblyStep, maxStep, globalT, easingFn)
        : 1 - s.explodeProgress;

      computePartPose(
        part,
        explodeLayout.get(part.id),
        compiledMotions.get(part.id),
        scope,
        assembleProgress,
        _pose,
      );

      // During motion playback, track exactly (springs would lag the
      // kinematics and visually break joint closure). Otherwise spring.
      if (s.isMotionPlaying) {
        object.position.copy(_pose.position);
        object.quaternion.copy(_pose.quaternion);
      } else {
        object.position.lerp(_pose.position, lerpFactor);
        object.quaternion.slerp(_pose.quaternion, lerpFactor);
        if (object.position.distanceToSquared(_pose.position) > SETTLE_EPSILON_SQ) {
          unsettled = true;
        }
      }
    }

    unsettledRef.current = unsettled;

    // ---- Self-sustaining demand frames while anything animates ----
    if (s.isPlaying || s.isMotionPlaying || unsettled) {
      invalidate();
    }
  });

  // ---- Click on empty space to deselect / cancel measurement ----
  const handleMiss = useCallback(() => {
    if (interactionMode === 'measure') {
      setMeasurementPending(null);
    } else if (interactionMode === 'select' || interactionMode === 'drag') {
      setSelectedPart(null);
    }
  }, [interactionMode, setSelectedPart, setMeasurementPending]);

  return (
    // Model-space group: OpenSCAD Z-up -> three.js Y-up. Everything inside
    // (parts, tracelines, measurements) works in OpenSCAD coordinates.
    <group rotation={[-Math.PI / 2, 0, 0]} onPointerMissed={handleMiss}>
      {parts.map((part) => (
        <AssemblyPartMesh key={part.id} part={part} />
      ))}
      <AssemblyTracelines />
      <AssemblyMotionTraces />
      <AssemblyMeasurement />
      <AssemblyExplodeGizmo />
    </group>
  );
}
