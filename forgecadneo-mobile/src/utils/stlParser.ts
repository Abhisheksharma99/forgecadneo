/**
 * STL Parser for React Native
 * Parses both binary and ASCII STL files
 * Returns Three.js BufferGeometry compatible data
 */

export interface STLParseResult {
  positions: Float32Array;
  normals: Float32Array;
  boundingBox: {
    min: [number, number, number];
    max: [number, number, number];
  };
  triangleCount: number;
}

/**
 * Parse binary STL from ArrayBuffer
 */
export function parseBinarySTL(buffer: ArrayBuffer): STLParseResult {
  const view = new DataView(buffer);

  // Check if it's binary STL (minimum 84 bytes: 80 header + 4 triangle count)
  if (buffer.byteLength < 84) {
    throw new Error('Invalid STL file: too small for binary STL');
  }

  // Read triangle count (uint32 at offset 80)
  const triangleCount = view.getUint32(80, true); // little-endian

  // Calculate expected size: 84 + triangleCount * 50 bytes
  // Each triangle: 12 bytes normal + 36 bytes vertices (3 * 12) + 2 bytes attribute = 50 bytes
  const expectedSize = 84 + triangleCount * 50;

  if (buffer.byteLength < expectedSize) {
    console.warn(`STL file size (${buffer.byteLength}) smaller than expected (${expectedSize})`);
  }

  // Pre-allocate arrays
  const positions = new Float32Array(triangleCount * 9); // 3 vertices * 3 coords
  const normals = new Float32Array(triangleCount * 9);  // 3 vertices * 3 coords (face normal per vertex)

  // Bounding box
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  let offset = 84;
  for (let i = 0; i < triangleCount; i++) {
    // Read face normal (3 floats = 12 bytes)
    const nx = view.getFloat32(offset, true);
    const ny = view.getFloat32(offset + 4, true);
    const nz = view.getFloat32(offset + 8, true);
    offset += 12;

    // Read 3 vertices (3 * 3 floats = 36 bytes)
    for (let v = 0; v < 3; v++) {
      const x = view.getFloat32(offset, true);
      const y = view.getFloat32(offset + 4, true);
      const z = view.getFloat32(offset + 8, true);
      offset += 12;

      const idx = i * 9 + v * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;

      // Assign face normal to each vertex (flat shading)
      normals[idx] = nx;
      normals[idx + 1] = ny;
      normals[idx + 2] = nz;

      // Update bounding box
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }

    // Skip attribute byte count (2 bytes)
    offset += 2;
  }

  return {
    positions,
    normals,
    boundingBox: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    },
    triangleCount,
  };
}

/**
 * Parse ASCII STL from string
 */
export function parseASCIISTL(text: string): STLParseResult {
  const lines = text.split('\n');

  const positions: number[] = [];
  const normals: number[] = [];

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let triangleCount = 0;

  let currentNormal: [number, number, number] | null = null;
  let vertexCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('facet normal')) {
      // Parse normal: "facet normal nx ny nz"
      const parts = trimmed.split(/\s+/);
      if (parts.length >= 5) {
        currentNormal = [
          parseFloat(parts[2]),
          parseFloat(parts[3]),
          parseFloat(parts[4]),
        ];
      }
      vertexCount = 0;
    } else if (trimmed.startsWith('vertex')) {
      // Parse vertex: "vertex x y z"
      const parts = trimmed.split(/\s+/);
      if (parts.length >= 4 && currentNormal) {
        const x = parseFloat(parts[1]);
        const y = parseFloat(parts[2]);
        const z = parseFloat(parts[3]);

        positions.push(x, y, z);
        normals.push(currentNormal[0], currentNormal[1], currentNormal[2]);

        // Update bounding box
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;

        vertexCount++;

        if (vertexCount === 3) {
          triangleCount++;
          currentNormal = null;
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    boundingBox: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    },
    triangleCount,
  };
}

/**
 * Auto-detect STL format and parse
 */
export function parseSTL(data: ArrayBuffer | string): STLParseResult {
  if (typeof data === 'string') {
    // Check if it's ASCII STL
    if (data.trim().startsWith('solid')) {
      return parseASCIISTL(data);
    }
    throw new Error('Invalid ASCII STL format');
  }

  // For binary, check the header
  const view = new DataView(data);

  // Read first 80 bytes as text to check for "solid" keyword
  const header = new TextDecoder('ascii').decode(new Uint8Array(data, 0, 80));

  if (header.toLowerCase().startsWith('solid')) {
    // Some exporters write "solid" into a *binary* STL's 80-byte header, so the
    // keyword alone is not proof. If the byte length matches the triangle count
    // declared at offset 80 exactly, it is binary after all.
    const declaredTriangles = data.byteLength >= 84 ? view.getUint32(80, true) : 0;
    const looksBinary = data.byteLength === 84 + declaredTriangles * 50;
    if (!looksBinary) {
      const text = new TextDecoder('ascii').decode(new Uint8Array(data));
      return parseASCIISTL(text);
    }
  }

  // Assume binary STL
  return parseBinarySTL(data);
}

/**
 * Convert parse result to Three.js BufferGeometry attributes
 */
export function createGeometryAttributes(result: STLParseResult) {
  return {
    position: { array: result.positions, itemSize: 3 },
    normal: { array: result.normals, itemSize: 3 },
  };
}

/**
 * Calculate center and size from bounding box
 */
export function getBoundingBoxInfo(result: STLParseResult) {
  const { min, max } = result.boundingBox;
  const center = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
  const size = [
    max[0] - min[0],
    max[1] - min[1],
    max[2] - min[2],
  ];
  const maxDim = Math.max(...size);
  return { center, size, maxDim };
}