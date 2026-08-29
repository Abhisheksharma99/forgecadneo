/**
 * AssemblyExplodeGizmo -- NX "Edit Explosion" style manual explode editing.
 *
 * In drag mode, the selected part gets a translation gizmo. Dragging moves
 * the part live; on release the offset is persisted as the part's
 * explodedPosition override (scaled to the full-explode pose), so the
 * hand-tuned layout survives the explode slider, animation playback, and
 * tracelines. Auto-explode remains for parts without overrides.
 *
 * Only active while the assembly is at least partially exploded -- editing
 * an explosion at 0% would have nothing to attach the offset to.
 */
import { useCallback, useEffect } from 'react';
import { TransformControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import toast from 'react-hot-toast';
import { useAssemblyStore } from './useAssemblyStore';
import {
  compileMotions,
  computePartPose,
  getPartObject,
  setDraggingPart,
} from './assemblyRuntime';

const MIN_EXPLODE_FOR_EDIT = 0.05;

export function AssemblyExplodeGizmo() {
  const interactionMode = useAssemblyStore((s) => s.interactionMode);
  const selectedPartId = useAssemblyStore((s) => s.selectedPartId);
  const explodeProgress = useAssemblyStore((s) => s.explodeProgress);
  const parts = useAssemblyStore((s) => s.parts);
  const updatePart = useAssemblyStore((s) => s.updatePart);
  const invalidate = useThree((s) => s.invalidate);

  const part = parts.find((p) => p.id === selectedPartId);
  const object = selectedPartId ? getPartObject(selectedPartId) : undefined;

  const active =
    interactionMode === 'drag' &&
    !!part &&
    !part.locked &&
    !!object &&
    explodeProgress >= MIN_EXPLODE_FOR_EDIT;

  // Nudge users who enter drag mode while fully assembled
  useEffect(() => {
    if (interactionMode === 'drag' && explodeProgress < MIN_EXPLODE_FOR_EDIT) {
      toast('Explode the assembly first, then drag parts to fine-tune the layout', {
        icon: '💡',
        id: 'explode-edit-hint',
      });
    }
  }, [interactionMode, explodeProgress]);

  // Never leave a stale dragging lock behind
  useEffect(() => {
    return () => setDraggingPart(null);
  }, []);

  const handleMouseDown = useCallback(() => {
    if (part) setDraggingPart(part.id);
  }, [part]);

  const handleMouseUp = useCallback(() => {
    setDraggingPart(null);
    if (!part || !object) return;

    const s = useAssemblyStore.getState();
    const progress = s.explodeProgress;
    if (progress < MIN_EXPLODE_FOR_EDIT) return;

    // Base pose = assembled transform + kinematic motion, WITHOUT explode.
    // Current pose = base + (explodedPosition - assembled) * progress
    // => explodedPosition = assembled + (current - base) / progress
    const compiled = compileMotions(s.motions.filter((m) => m.partId === part.id));
    const base = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
    computePartPose(
      part,
      undefined,
      compiled.get(part.id),
      { ...s.motionScope, t: s.motionTime },
      1,
      base,
    );

    const explodedPosition: [number, number, number] = [
      part.assembledPosition[0] + (object.position.x - base.position.x) / progress,
      part.assembledPosition[1] + (object.position.y - base.position.y) / progress,
      part.assembledPosition[2] + (object.position.z - base.position.z) / progress,
    ];
    updatePart(part.id, { explodedPosition });
  }, [part, object, updatePart]);

  if (!active) return null;

  return (
    <TransformControls
      object={object}
      mode="translate"
      size={0.7}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onChange={() => invalidate()}
    />
  );
}
