import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { eciToEcf, gstime } from "satellite.js";
import earthMap from "../assets/2k_earth_daymap.jpg";
import type { Language } from "../lib/i18n";
import { earthRadius, groundTrack, makeOrbit, stateAt, sunDirection, type Elements } from "./orbits";
import { markerIndices, orbitMarkerStride } from "./orbit-lod";
import { tr } from "./shared";
import type { Metadata } from "./satellite-api";
import { orbitRegimeColors } from "./orbit-regime-colors";

export const objectColors = { payload: "#67e8f9", rocket: "#fbbf24", debris: "#f87171", unknown: "#a5a8bf" } as const;
export type ObjectType = keyof typeof objectColors;
export const objectType = (metadata?: Metadata): ObjectType =>
  metadata?.objectType === "payload" || metadata?.objectType === "rocket" || metadata?.objectType === "debris" ? metadata.objectType : "unknown";
export type SceneLayers = { trajectory: boolean; track: boolean; labels: boolean; grid: boolean; equator: boolean; axis: boolean; atmosphere: boolean; sunlight: boolean; leo: boolean; meo: boolean; geo: boolean; velocity: boolean };
export type CameraMode = "free" | "earth" | "object" | "follow" | "top" | "reset" | "zoom-in" | "zoom-out";
export type OrbitEntry = { elements: Elements; orbit: ReturnType<typeof makeOrbit>; type: ObjectType };
export type MarkerHit = { object: Elements; type: ObjectType; altitude: number; x: number; y: number };
type Props = {
  entries: OrbitEntry[]; selected?: number; time: number; layers: SceneLayers; camera: { mode: CameraMode; nonce: number };
  isolate: boolean; comparePair: boolean; comparisonIds?: number[]; showSunDirection?: boolean; lang: Language; onSelect: (ids: number[]) => void; onHover: (hit: MarkerHit | null) => void;
  onCount: (count: number) => void; onPerformance: (ms: number) => void;
};

function globeVector({ x, y, z }: { x: number; y: number; z: number }, scale = earthRadius) {
  return new THREE.Vector3(x / scale, z / scale, -y / scale);
}

function markerTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(16, 16, 1, 16, 16, 16);
  gradient.addColorStop(0, "#fff"); gradient.addColorStop(.4, "#fff"); gradient.addColorStop(.64, "#ffffff66"); gradient.addColorStop(1, "#ffffff00");
  context.fillStyle = gradient; context.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

export function EarthOrbitScene(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const current = useRef(props);
  const [unavailable, setUnavailable] = useState(false);
  current.current = props;
  useEffect(() => {
    const mount = host.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
    catch { setUnavailable(true); return; }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02040a);
    const camera = new THREE.PerspectiveCamera(42, 1, .015, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 1.08; controls.maxDistance = 95;
    camera.position.set(2.8, 1.5, 3.4); controls.update();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.domElement.setAttribute("aria-label", "Earth orbit visualization");
    mount.appendChild(renderer.domElement);
    const resize = new ResizeObserver(() => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix(); renderer.setSize(mount.clientWidth, mount.clientHeight);
    });
    resize.observe(mount);
    const earthTexture = new THREE.TextureLoader().load(earthMap);
    earthTexture.colorSpace = THREE.SRGBColorSpace;
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.MeshStandardMaterial({ map: earthTexture, roughness: 1 }));
    const ambient = new THREE.AmbientLight(0x9ebfff, .45);
    const sunlight = new THREE.DirectionalLight(0xfff4dd, 2.6);
    const sunArrow = new THREE.ArrowHelper(new THREE.Vector3(-1,0,0), new THREE.Vector3(), .65, 0xfbbf24, .12, .07);
    const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.025, 48, 24), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: .14, side: THREE.BackSide, depthWrite: false }));
    const grid = new THREE.GridHelper(12, 24, 0x25445a, 0x193044);
    const makeCircle = (radius: number, color: number) => new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(Array.from({ length: 180 }, (_, i) => new THREE.Vector3(radius * Math.cos(i * Math.PI / 90), 0, radius * Math.sin(i * Math.PI / 90)))),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: .55 }));
    const equator = makeCircle(1.012, 0x67e8f9);
    const axis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,-1.45,0), new THREE.Vector3(0,1.45,0)]), new THREE.LineBasicMaterial({ color: 0x94a3b8 }));
    const leo = makeCircle(1 + 2000 / earthRadius, new THREE.Color(orbitRegimeColors.LEO).getHex());
    const meo = makeCircle(1 + 20200 / earthRadius, new THREE.Color(orbitRegimeColors.MEO).getHex());
    const geo = makeCircle(1 + 35786 / earthRadius, new THREE.Color(orbitRegimeColors.GEO).getHex());
    scene.add(earth, ambient, sunlight, sunArrow, atmosphere, grid, equator, axis, leo, meo, geo);
    const sprite = markerTexture();
    const geometry = new THREE.BufferGeometry();
    let coordinates = new THREE.BufferAttribute(new Float32Array(0), 3);
    let colors = new THREE.BufferAttribute(new Float32Array(0), 3);
    const material = new THREE.PointsMaterial({ map: sprite, vertexColors: true, size: 7, sizeAttenuation: false, transparent: true, alphaTest: .05, depthWrite: false });
    const points = new THREE.Points(geometry, material); points.frustumCulled = false;
    const highlight = new THREE.Mesh(new THREE.SphereGeometry(.027, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const hoverMarker = new THREE.Mesh(new THREE.SphereGeometry(.022, 12, 8), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    hoverMarker.visible = false;
    const orbitLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfde047 }));
    const trackLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x22d3ee }));
    const comparison = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf472b6 }));
    const separationLine = new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xcbd5e1,transparent:true,opacity:.85}));
    separationLine.visible=false;
    const velocity = new THREE.ArrowHelper(new THREE.Vector3(1,0,0), new THREE.Vector3(), .23, 0x86efac, .06, .035);
    scene.add(points, highlight, hoverMarker, orbitLine, trackLine, comparison, velocity, separationLine);
    const rendered: { entry: OrbitEntry; position: THREE.Vector3; altitude: number }[] = [];
    const projected = new THREE.Vector3();
    const ray = new THREE.Ray();
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1);
    const surface = new THREE.Vector3();
    const isOccluded = (position: THREE.Vector3) => {
      ray.origin.copy(camera.position); ray.direction.copy(position).sub(camera.position).normalize();
      return !!ray.intersectSphere(sphere, surface) && camera.position.distanceTo(surface) + .008 < camera.position.distanceTo(position);
    };
    const candidates = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const hits = rendered.flatMap(row => {
        projected.copy(row.position).project(camera);
        const px = (projected.x + 1) * rect.width / 2, py = (1 - projected.y) * rect.height / 2;
        const distance = Math.hypot(px - x, py - y);
        return distance <= Math.max(8, material.size) && projected.z < 1 && !isOccluded(row.position) ? [{ row, distance }] : [];
      });
      return hits.sort((a,b) => a.distance - b.distance || a.row.entry.elements.noradId - b.row.entry.elements.noradId);
    };
    let down: { x: number; y: number } | null = null;
    let lastHover = 0;
    const clearHover = () => { hoverMarker.visible = false; current.current.onHover(null); };
    const onDown = (event: PointerEvent) => { if (event.button === 0) down = { x: event.clientX, y: event.clientY }; clearHover(); };
    const onUp = (event: PointerEvent) => {
      if (event.button !== 0 || !down) return;
      const click = Math.hypot(down.x - event.clientX, down.y - event.clientY) <= 5; down = null;
      if (!click) return;
      const hits = candidates(event);
      if (hits.length) current.current.onSelect(hits.map(hit => hit.row.entry.elements.noradId));
    };
    const onMove = (event: PointerEvent) => {
      if (event.buttons || performance.now() - lastHover < 65) return;
      lastHover = performance.now();
      const hit = candidates(event)[0]?.row;
      if (!hit) { clearHover(); return; }
      const rect = renderer.domElement.getBoundingClientRect();
      hoverMarker.visible = true; hoverMarker.position.copy(hit.position);
      current.current.onHover({ object: hit.entry.elements, type: hit.entry.type, altitude: hit.altitude, x: event.clientX - rect.left, y: event.clientY - rect.top });
    };
    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerleave", clearHover);
    const replaceGeometry = (line: THREE.Line, vertices: THREE.Vector3[]) => {
      line.geometry.dispose(); line.geometry = new THREE.BufferGeometry().setFromPoints(vertices);
    };
    let previousEntries: OrbitEntry[] | undefined;
    let previousTime = NaN, previousTrack = NaN, previousStride = 0, previousCount = -1;
    let previousId: number | undefined, previousIsolate = false, previousCamera = -1;
    let focusMode: CameraMode = "free";
    let desiredPosition: THREE.Vector3 | undefined;
    let desiredTarget: THREE.Vector3 | undefined;
    let lastPerformance = 0;
    let visible=true;
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});
    observer.observe(mount);
    const color = new THREE.Color();
    renderer.setAnimationLoop(() => {
      if (!visible || !mount.clientWidth || !mount.clientHeight) return;
      const now = current.current;
      const start = performance.now();
      const entriesChanged = now.entries !== previousEntries;
      const stride = orbitMarkerStride(now.entries.length, camera.position.distanceTo(controls.target));
      if (entriesChanged || now.time !== previousTime || now.selected !== previousId || stride !== previousStride || now.isolate !== previousIsolate) {
        if (coordinates.count < now.entries.length) {
          coordinates = new THREE.BufferAttribute(new Float32Array(now.entries.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
          colors = new THREE.BufferAttribute(new Float32Array(now.entries.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute("position", coordinates); geometry.setAttribute("color", colors);
        }
        const angle = gstime(new Date(now.time));
        sunlight.position.copy(globeVector(eciToEcf(sunDirection(now.time), angle), 1));
        sunArrow.position.copy(sunlight.position).multiplyScalar(2.2);
        sunArrow.setDirection(sunlight.position.clone().negate().normalize());
        rendered.length = 0; highlight.visible = false;
        const selectedIndex = now.entries.findIndex(entry => entry.elements.noradId === now.selected);
        const indices = now.isolate ? selectedIndex >= 0 ? [selectedIndex] : [] : markerIndices(now.entries.length, stride, selectedIndex);
        for (const index of indices) {
          const entry = now.entries[index];
          const state = stateAt(entry.orbit, now.time);
          if (!state) continue;
          const point = globeVector(state.fixed);
          coordinates.setXYZ(rendered.length, point.x, point.y, point.z);
          color.set(now.comparePair?(entry.elements.noradId===now.comparisonIds?.[0]?"#67e8f9":"#c4b5fd"):objectColors[entry.type]); colors.setXYZ(rendered.length, color.r, color.g, color.b);
          rendered.push({ entry, position: point, altitude: state.altitude });
          if (index === selectedIndex) {
            highlight.visible = true; highlight.position.copy(point);
            highlight.material.color.set(now.comparePair?(entry.elements.noradId===now.comparisonIds?.[0]?"#67e8f9":"#c4b5fd"):"#fde047");
            velocity.position.copy(point); velocity.setDirection(globeVector(eciToEcf(state.velocity, angle), 1).normalize());
          }
        }
        geometry.setDrawRange(0, rendered.length); coordinates.needsUpdate = colors.needsUpdate = true;
        if (previousCount !== rendered.length) { previousCount = rendered.length; now.onCount(rendered.length); }
        if (entriesChanged || now.selected !== previousId || now.time !== previousTrack) {
          const selected = now.entries[selectedIndex];
          const samples = selected ? groundTrack(selected.orbit, now.time, .25) : [];
          const states = samples.flatMap(sample => sample.state ? [sample.state] : []);
          replaceGeometry(orbitLine, states.map(state => globeVector(eciToEcf(state.position, angle))));
          replaceGeometry(trackLine, states.map(state => globeVector(state.fixed).normalize().multiplyScalar(1.008)));
          orbitLine.material.color.set(now.comparePair?(now.selected===now.comparisonIds?.[0]?"#67e8f9":"#c4b5fd"):"#fde047");
          if (now.comparePair) {
            const other = now.entries.find(entry => entry.elements.noradId !== now.selected);
            comparison.material.color.set(now.selected===now.comparisonIds?.[0]?"#c4b5fd":"#67e8f9");
            const pair=now.entries.map(entry=>stateAt(entry.orbit,now.time));
            replaceGeometry(separationLine,pair.length===2&&pair[0]&&pair[1]?[globeVector(pair[0].fixed),globeVector(pair[1].fixed)]:[]);
            replaceGeometry(comparison, other ? groundTrack(other.orbit, now.time, .25).flatMap(sample => sample.state ? [globeVector(eciToEcf(sample.state.position, angle))] : []) : []);
          }
          previousTrack = now.time;
        }
        previousEntries = now.entries; previousTime = now.time; previousId = now.selected; previousStride = stride; previousIsolate = now.isolate;
        if (start - lastPerformance > 1500) { lastPerformance = start; now.onPerformance(performance.now() - start); }
      }
      if (now.camera.nonce !== previousCamera) {
        previousCamera = now.camera.nonce; focusMode = now.camera.mode;
        desiredPosition = desiredTarget = undefined;
        if (focusMode === "reset" || focusMode === "earth" || focusMode === "top") {
          desiredTarget = new THREE.Vector3();
          desiredPosition = focusMode === "top" ? new THREE.Vector3(0, 4.5, .001) : new THREE.Vector3(2.8, 1.5, 3.4);
        } else if (focusMode === "object" && highlight.visible) {
          desiredTarget = highlight.position.clone();
          desiredPosition = camera.position.clone().sub(controls.target).add(desiredTarget);
        } else if(focusMode==="zoom-in"||focusMode==="zoom-out"){
          const offset=camera.position.clone().sub(controls.target);
          const distance=THREE.MathUtils.clamp(offset.length()*(focusMode==="zoom-in"?.8:1.25),controls.minDistance,controls.maxDistance);
          desiredTarget=controls.target.clone();
          desiredPosition=offset.normalize().multiplyScalar(distance).add(desiredTarget);
        }
      }
      if (focusMode === "follow" && highlight.visible) {
        const delta = highlight.position.clone().sub(controls.target).multiplyScalar(.18);
        camera.position.add(delta); controls.target.add(delta);
      } else if (desiredTarget && desiredPosition) {
        controls.target.lerp(desiredTarget, .18); camera.position.lerp(desiredPosition, .18);
        if (camera.position.distanceTo(desiredPosition) < .008) { controls.target.copy(desiredTarget); camera.position.copy(desiredPosition); desiredTarget = desiredPosition = undefined; }
      }
      const layers = now.layers;
      orbitLine.visible = layers.trajectory && highlight.visible;
      trackLine.visible = layers.track && highlight.visible;
      comparison.visible = now.comparePair && layers.trajectory && !now.isolate;
      separationLine.visible=now.comparePair&&!now.isolate&&separationLine.geometry.getAttribute("position")?.count===2;
      velocity.visible = layers.velocity && highlight.visible;
      grid.visible = layers.grid; equator.visible = layers.equator; axis.visible = layers.axis;
      atmosphere.visible = layers.atmosphere; sunlight.visible = layers.sunlight; ambient.intensity = layers.sunlight ? .45 : 2;
      sunArrow.visible = !!now.showSunDirection && layers.sunlight;
      leo.visible = layers.leo; meo.visible = layers.meo; geo.visible = layers.geo;
      material.size = THREE.MathUtils.clamp(9 - Math.log2(Math.max(1, camera.position.distanceTo(controls.target))), 4, 8);
      controls.update(); camera.updateMatrixWorld();
      if (label.current) {
        projected.copy(highlight.position).project(camera);
        const show = layers.labels && highlight.visible && projected.z < 1 && Math.abs(projected.x) < .92 && Math.abs(projected.y) < .92 && !isOccluded(highlight.position);
        label.current.style.visibility = show ? "visible" : "hidden";
        label.current.style.color=now.comparePair?(now.selected===now.comparisonIds?.[0]?"#67e8f9":"#c4b5fd"):"#fde047";
        if (show) label.current.style.transform = `translate(${(projected.x + 1) * mount.clientWidth / 2 + 8}px, ${(1 - projected.y) * mount.clientHeight / 2 - 22}px)`;
      }
      renderer.render(scene, camera);
    });
    return () => {
      resize.disconnect(); observer.disconnect(); renderer.setAnimationLoop(null);
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", clearHover);
      controls.dispose();
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
          object.geometry.dispose();
          for (const item of Array.isArray(object.material) ? object.material : [object.material]) item.dispose();
        }
      });
      earthTexture.dispose(); sprite.dispose(); renderer.dispose(); canvas.remove();
    };
  }, []);
  return <div ref={host} className="explorer-scene" style={{ backgroundColor: "#02040a" }}>
    {unavailable && <p role="status" className="p-5">{tr(props.lang, "3D view requires WebGL.", "Widok 3D wymaga WebGL.")}</p>}
    <span ref={label} className="explorer-object-label">{props.entries.find(entry => entry.elements.noradId === props.selected)?.elements.name}</span>
  </div>;
}
