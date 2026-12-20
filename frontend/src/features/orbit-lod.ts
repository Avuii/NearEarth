// Distances are measured in Earth radii from the camera target.
export function orbitMarkerStride(objectCount: number, cameraDistance: number) {
  if (objectCount <= 200) return 1;
  if (cameraDistance < 5) return 1;
  if (cameraDistance < 12) return 2;
  if (cameraDistance < 30) return 4;
  return 8;
}

export function markerIndices(count: number, stride: number, selectedIndex: number) {
  const indices: number[] = [];
  for (let index = 0; index < count; index += stride) indices.push(index);
  if (selectedIndex >= 0 && selectedIndex < count && selectedIndex % stride !== 0)
    indices.push(selectedIndex);
  return indices;
}
