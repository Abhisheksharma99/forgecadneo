import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { Renderer } from 'expo-three';
import * as THREE from 'three';
import {
  MATERIAL_PRESETS,
  useViewerStore,
  type CameraPreset,
  type MaterialPreset,
  type SectionPlane,
  type ViewMode,
} from '@/src/stores/useViewerStore';
import { GestureControls } from './GestureControls';

export interface ThreeCanvasHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  /** Re-frame the model keeping the current viewing direction. */
  fitToModel: () => void;
}

export interface ThreeCanvasProps {
  /** Processed, centered geometry to display (null shows an empty scene). */
  geometry: THREE.BufferGeometry | null;
}

const BACKGROUND = 0x0a0a0f;
const UP = new THREE.Vector3(0, 0, 1);

/** Viewing directions for a Z-up CAD scene (camera position relative to the model center). */
const PRESET_DIRECTIONS: Record<CameraPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(1, -1, 0.8).normalize(),
  top: new THREE.Vector3(0, -0.0001, 1).normalize(),
  bottom: new THREE.Vector3(0, -0.0001, -1).normalize(),
  front: new THREE.Vector3(0, -1, 0),
  back: new THREE.Vector3(0, 1, 0),
  left: new THREE.Vector3(-1, 0, 0),
  right: new THREE.Vector3(1, 0, 0),
};

function createMaterial(mode: ViewMode, preset: MaterialPreset, clippingPlane: THREE.Plane | null): THREE.Material {
  const config = MATERIAL_PRESETS[preset];
  let material: THREE.Material;

  switch (mode) {
    case 'wireframe':
      material = new THREE.MeshBasicMaterial({ color: config.color, wireframe: true, transparent: true, opacity: 0.8 });
      break;
    case 'xray':
      material = new THREE.MeshPhysicalMaterial({
        color: config.color,
        metalness: config.metalness,
        roughness: config.roughness,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      break;
    case 'ghosted':
      material = new THREE.MeshPhysicalMaterial({
        color: config.color,
        metalness: config.metalness,
        roughness: config.roughness,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
      });
      break;
    case 'solid':
      material = new THREE.MeshPhysicalMaterial({
        color: config.color,
        metalness: config.metalness,
        roughness: config.roughness,
        transmission: config.transmission ?? 0,
        transparent: config.transparent ?? false,
        opacity: config.opacity ?? 1,
        clearcoat: preset === 'ceramic' ? 0.5 : 0,
        clearcoatRoughness: 0.1,
        side: clippingPlane ? THREE.DoubleSide : THREE.FrontSide,
      });
      break;
  }

  if (clippingPlane) {
    material.clippingPlanes = [clippingPlane];
  }
  return material;
}

/** Clip everything beyond `offset` (-1..1 of the half extent) along the plane normal. */
function createClippingPlane(plane: SectionPlane, offset: number, box: THREE.Box3): THREE.Plane | null {
  if (plane === 'none') return null;
  const center = box.getCenter(new THREE.Vector3());
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);

  switch (plane) {
    case 'xy':
      return new THREE.Plane(new THREE.Vector3(0, 0, -1), center.z + offset * half.z);
    case 'yz':
      return new THREE.Plane(new THREE.Vector3(-1, 0, 0), center.x + offset * half.x);
    case 'zx':
      return new THREE.Plane(new THREE.Vector3(0, -1, 0), center.y + offset * half.y);
  }
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((m: THREE.Material) => m.dispose());
    }
  });
}

/**
 * Owns the three.js scene, camera and renderer. Store-driven appearance
 * (view mode, material, section, grid, measurement) is applied via effects;
 * camera framing is exposed through the imperative handle.
 */
export const ThreeCanvas = forwardRef<ThreeCanvasHandle, ThreeCanvasProps>(function ThreeCanvas({ geometry }, ref) {
  const viewMode = useViewerStore((s) => s.viewMode);
  const materialPreset = useViewerStore((s) => s.materialPreset);
  const sectionPlane = useViewerStore((s) => s.sectionPlane);
  const sectionOffset = useViewerStore((s) => s.sectionOffset);
  const measureMode = useViewerStore((s) => s.measureMode);
  const measurePoints = useViewerStore((s) => s.measurePoints);
  const addMeasurePoint = useViewerStore((s) => s.addMeasurePoint);
  const showGrid = useViewerStore((s) => s.showGrid);
  const showAxes = useViewerStore((s) => s.showAxes);
  const autoRotate = useViewerStore((s) => s.autoRotate);

  const [three] = useState(() => ({
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(50, 1, 0.1, 10000),
    target: new THREE.Vector3(),
    helpers: new THREE.Group(),
    measure: new THREE.Group(),
  }));
  const rendererRef = useRef<Renderer | null>(null);
  const glRef = useRef<ExpoWebGLRenderingContext | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const boundsRef = useRef(new THREE.Box3());
  const frameRef = useRef<number | null>(null);
  const [ready, setReady] = useState(false);

  const render = useCallback(() => {
    const renderer = rendererRef.current;
    const gl = glRef.current;
    if (!renderer || !gl) return;
    renderer.render(three.scene, three.camera);
    gl.endFrameEXP();
  }, [three]);

  const frameModel = useCallback(
    (direction: THREE.Vector3) => {
      const { camera, target } = three;
      const box = boundsRef.current;
      if (box.isEmpty()) return;

      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-3);
      const distance = (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov) / 2)) * 1.15;

      target.copy(center);
      camera.position.copy(center).add(direction.clone().normalize().multiplyScalar(distance));
      camera.near = Math.max(radius / 100, 0.01);
      camera.far = radius * 100;
      camera.up.copy(UP);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      render();
    },
    [three, render],
  );

  useImperativeHandle(
    ref,
    () => ({
      setCameraPreset: (preset) => frameModel(PRESET_DIRECTIONS[preset]),
      fitToModel: () => {
        const direction = new THREE.Vector3().subVectors(three.camera.position, three.target);
        frameModel(direction.lengthSq() > 0 ? direction : PRESET_DIRECTIONS.iso);
      },
    }),
    [frameModel, three],
  );

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    glRef.current = gl;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;

    const renderer = new Renderer({ gl, width, height, clearColor: BACKGROUND, antialias: true });
    renderer.localClippingEnabled = true;
    rendererRef.current = renderer;

    const { scene, camera, helpers, measure } = three;
    scene.background = new THREE.Color(BACKGROUND);
    camera.aspect = width / height;
    camera.up.copy(UP);
    camera.updateProjectionMatrix();

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 0.8);
    key.position.set(5, -10, 7);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.3);
    fill.position.set(-5, 5, -5);
    scene.add(fill);

    scene.add(helpers);
    scene.add(measure);
    setReady(true);
  };

  // Swap the displayed mesh when the geometry changes.
  useEffect(() => {
    if (!ready) return;
    const { scene, helpers } = three;

    if (meshRef.current) {
      scene.remove(meshRef.current);
      disposeObject(meshRef.current);
      meshRef.current = null;
    }
    helpers.clear();
    gridRef.current = null;
    axesRef.current = null;

    if (!geometry) {
      boundsRef.current.makeEmpty();
      render();
      return;
    }

    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
    boundsRef.current.copy(box);

    const mesh = new THREE.Mesh(geometry, createMaterial(viewMode, materialPreset, createClippingPlane(sectionPlane, sectionOffset, box)));
    meshRef.current = mesh;
    scene.add(mesh);

    // Ground grid in the XY plane (Z-up) just under the model, sized to it.
    const size = box.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z) * 2.5;
    const grid = new THREE.GridHelper(extent, 20, 0x374151, 0x1f2937);
    grid.rotation.x = Math.PI / 2;
    grid.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z - extent * 0.002);
    grid.visible = showGrid;
    helpers.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(extent / 2);
    axes.position.copy(grid.position);
    axes.visible = showAxes;
    helpers.add(axes);
    axesRef.current = axes;

    frameModel(PRESET_DIRECTIONS.iso);
    // Only re-run when the geometry itself changes; appearance has its own effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, geometry]);

  // Appearance: view mode, material preset, section plane.
  useEffect(() => {
    const mesh = meshRef.current;
    if (!ready || !mesh) return;
    const material = mesh.material as THREE.Material;
    material.dispose();
    mesh.material = createMaterial(viewMode, materialPreset, createClippingPlane(sectionPlane, sectionOffset, boundsRef.current));
    render();
  }, [ready, viewMode, materialPreset, sectionPlane, sectionOffset, render]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
    if (axesRef.current) axesRef.current.visible = showAxes;
    render();
  }, [showGrid, showAxes, render]);

  // Measurement markers and connecting line.
  useEffect(() => {
    if (!ready) return;
    const { measure } = three;
    measure.children.forEach(disposeObject);
    measure.clear();

    if (measurePoints.length > 0) {
      const radius = Math.max(boundsRef.current.getSize(new THREE.Vector3()).length() * 0.006, 0.05);
      const sphereGeometry = new THREE.SphereGeometry(radius, 16, 16);
      for (const point of measurePoints) {
        const marker = new THREE.Mesh(sphereGeometry, new THREE.MeshBasicMaterial({ color: 0xef4444, depthTest: false }));
        marker.position.set(...point);
        marker.renderOrder = 10;
        measure.add(marker);
      }
      if (measurePoints.length === 2) {
        const lineGeometry = new THREE.BufferGeometry().setFromPoints(measurePoints.map((p) => new THREE.Vector3(...p)));
        const line = new THREE.Line(lineGeometry, new THREE.LineBasicMaterial({ color: 0xef4444, depthTest: false }));
        line.renderOrder = 10;
        measure.add(line);
      }
    }
    render();
  }, [ready, measurePoints, three, render]);

  // Auto-rotate loop; otherwise the scene renders on demand.
  useEffect(() => {
    if (!ready || !autoRotate) return;
    const { camera, target } = three;
    const tick = () => {
      const offset = new THREE.Vector3().subVectors(camera.position, target);
      offset.applyAxisAngle(UP, 0.005);
      camera.position.copy(target).add(offset);
      camera.lookAt(target);
      render();
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [ready, autoRotate, three, render]);

  // Dispose GPU resources on unmount.
  useEffect(() => {
    return () => {
      if (meshRef.current) disposeObject(meshRef.current);
      three.helpers.children.forEach(disposeObject);
      three.measure.children.forEach(disposeObject);
      rendererRef.current?.dispose();
    };
  }, [three]);

  const handleTap = useCallback(
    (ndc: { x: number; y: number }) => {
      const mesh = meshRef.current;
      if (!measureMode || !mesh) return;
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), three.camera);
      const hit = raycaster.intersectObject(mesh, false)[0];
      if (hit) addMeasurePoint([hit.point.x, hit.point.y, hit.point.z]);
    },
    [measureMode, three, addMeasurePoint],
  );

  return (
    <View style={styles.container}>
      <GLView style={StyleSheet.absoluteFill} onContextCreate={onContextCreate} />
      <GestureControls camera={three.camera} target={three.target} onChange={render} onTap={handleTap} enabled={ready} />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0f',
  },
});
