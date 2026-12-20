import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RotateCcw } from "lucide-react";
import earthMap from "../assets/2k_earth_daymap.jpg";
import type { Language } from "../lib/i18n";
import { earthRadius } from "./orbits";
import { orbitState, pointAtAnomaly, siderealDaySeconds, type OrbitalModel } from "./orbital-simulation";
import { tr } from "./shared";

export type OrbitView = "3d" | "2d" | "top";
export type OrbitLayers = { reference: boolean; rotation: boolean; grid: boolean; labels: boolean; velocity: boolean; trail: boolean };
type Props = { model: OrbitalModel; elapsed: number; layers: OrbitLayers; view: OrbitView; onView: (view: OrbitView) => void; lang: Language };

const segments = 180;
const tau = Math.PI * 2;

export function OrbitalViewport(props: Props) {
  const { model, elapsed, layers, view, onView, lang } = props;
  const host = useRef<HTMLDivElement>(null);
  const perigeeLabel = useRef<HTMLSpanElement>(null);
  const apogeeLabel = useRef<HTMLSpanElement>(null);
  const satelliteLabel = useRef<HTMLSpanElement>(null);
  const reset = useRef<() => void>(() => {});
  const current = useRef(props);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => { current.current = props; }, [props]);

  useEffect(() => {
    const mount = host.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
    catch { setUnavailable(true); return; }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080d16);
    const perspective = new THREE.PerspectiveCamera(42, 1, 0.001, 100);
    const orthographic = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.001, 100);
    let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective;
    let controls = new OrbitControls(camera, renderer.domElement);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.setAttribute("aria-label", "Orbital laboratory visualization");
    mount.appendChild(renderer.domElement);

    const texture = new THREE.TextureLoader().load(earthMap);
    texture.colorSpace = THREE.SRGBColorSpace;
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }));
    const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.025, 48, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false }));
    const light = new THREE.DirectionalLight(0xfff4dd, 2.4);
    light.position.set(-3, 2, 4);
    scene.add(earth, atmosphere, new THREE.AmbientLight(0x9ebfff, 0.34), light);

    const grid = new THREE.GridHelper(2.5, 12, 0x264f62, 0x182b3b);
    const gridMaterial = grid.material as THREE.LineBasicMaterial;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.6;
    const plane = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.4, 96),
      new THREE.MeshBasicMaterial({ color: 0x155e75, side: THREE.DoubleSide, transparent: true, opacity: 0.045, depthWrite: false }));
    plane.rotation.x = -Math.PI / 2;
    scene.add(grid, plane);
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x22d3ee }));
    const reference = new THREE.Line(new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0x8394a7, dashSize: 0.022, gapSize: 0.017 }));
    const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.65 }));
    scene.add(line, reference, trail);
    const makePoint = (color: number, radius: number) => new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12),
      new THREE.MeshBasicMaterial({ color }));
    const satellite = makePoint(0x67e8f9, 0.025);
    const halo = makePoint(0x22d3ee, 0.045);
    (halo.material as THREE.MeshBasicMaterial).transparent = true;
    (halo.material as THREE.MeshBasicMaterial).opacity = 0.16;
    const peri = makePoint(0xfbbf24, 0.014);
    const apo = makePoint(0xa78bfa, 0.014);
    const rotationMarker = makePoint(0x7dd3fc, 0.025);
    rotationMarker.position.set(1.015, 0, 0);
    earth.add(rotationMarker);
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.25, 0x86efac, 0.05, 0.025);
    scene.add(satellite, halo, peri, apo, arrow);
    const trailPositions = new THREE.BufferAttribute(new Float32Array(41 * 3), 3);
    trail.geometry.setAttribute("position", trailPositions);
    trail.frustumCulled = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const stars = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i++) {
      const azimuth = i * 2.399963;
      const y = 1 - 2 * (i + 0.5) / 180;
      const r = Math.sqrt(1 - y * y);
      stars.set([9 * r * Math.cos(azimuth), 9 * y, 9 * r * Math.sin(azimuth)], i * 3);
    }
    const starsGeometry = new THREE.BufferGeometry();
    starsGeometry.setAttribute("position", new THREE.BufferAttribute(stars, 3));
    const starsMaterial = new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, color: 0x577084, transparent: true, opacity: 0.5 });
    const starsObject = new THREE.Points(starsGeometry, starsMaterial);
    scene.add(starsObject);
    let scale = 1;
    let inclination = 0;
    let previousModel: OrbitalModel | undefined;
    let previousView: OrbitView | undefined;
    let previousElapsed = NaN;
    let previousTrail = false;
    const vector = (point: { x: number; y: number }) =>
      new THREE.Vector3(point.x * scale, point.y * scale * Math.sin(inclination), -point.y * scale * Math.cos(inclination));
    const setGeometry = (target: THREE.Line, points: THREE.Vector3[]) => {
      target.geometry.dispose();
      target.geometry = new THREE.BufferGeometry().setFromPoints(points);
    };
    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      const aspect = width / height;
      perspective.aspect = aspect;
      perspective.updateProjectionMatrix();
      const halfHeight = Math.max(1.4, 1.4 / aspect);
      orthographic.left = -halfHeight * aspect;
      orthographic.right = halfHeight * aspect;
      orthographic.top = halfHeight;
      orthographic.bottom = -halfHeight;
      orthographic.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();
    const configureCamera = (mode: OrbitView) => {
      controls.dispose();
      camera = mode === "3d" ? perspective : orthographic;
      camera.up.set(0, 1, 0);
      camera.zoom = 1;
      const distance = Math.max(3.2, 3.2 / perspective.aspect);
      if (mode === "3d") camera.position.set(distance * 0.25, distance * 0.83, distance * 0.48);
      else if (mode === "top") {
        camera.up.set(0, 0, -1);
        camera.position.set(0, 5, 0);
      } else {
        camera.up.set(0, Math.sin(inclination), -Math.cos(inclination));
        camera.position.set(0, 5 * Math.cos(inclination), 5 * Math.sin(inclination));
      }
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.enablePan = false;
      controls.enableRotate = mode === "3d";
      controls.minDistance = 1.2;
      controls.maxDistance = 25;
      controls.minZoom = 0.55;
      controls.maxZoom = 8;
      controls.update();
    };
    reset.current = () => configureCamera(current.current.view);
    const badgePosition = (element: HTMLSpanElement | null, position: THREE.Vector3, visible: boolean, offsetY: number) => {
      if (!element) return;
      const projected = position.clone().project(camera);
      const show = visible && Math.abs(projected.x) < 0.93 && Math.abs(projected.y) < 0.93 && projected.z < 1;
      element.style.visibility = show ? "visible" : "hidden";
      if (show) element.style.transform = `translate(${(projected.x + 1) * mount.clientWidth / 2 + 9}px, ${(1 - projected.y) * mount.clientHeight / 2 + offsetY}px)`;
    };
    renderer.setAnimationLoop(() => {
      const next = current.current;
      const changed = next.model !== previousModel;
      if (changed) {
        scale = 1 / (next.model.apogee + earthRadius);
        inclination = next.model.inclination * Math.PI / 180;
        earth.scale.setScalar(earthRadius * scale);
        atmosphere.scale.copy(earth.scale);
        const samples = Array.from({ length: segments + 1 }, (_, index) => vector(pointAtAnomaly(next.model, index / segments * tau)));
        setGeometry(line, samples);
        setGeometry(reference, Array.from({ length: segments + 1 }, (_, i) =>
          vector({ x: next.model.radius * Math.cos(i / segments * tau), y: next.model.radius * Math.sin(i / segments * tau) })));
        reference.computeLineDistances();
        peri.position.copy(samples[0]);
        apo.position.copy(samples[segments / 2]);
        previousModel = next.model;
      }
      if (next.view !== previousView || (changed && next.view === "2d")) {
        configureCamera(next.view);
        previousView = next.view;
      }
      if (changed || previousElapsed !== next.elapsed || previousTrail !== next.layers.trail) {
        const state = orbitState(next.model, next.elapsed);
        satellite.position.copy(vector(state.position));
        halo.position.copy(satellite.position);
        arrow.position.copy(satellite.position);
        arrow.setDirection(vector(state.velocity).normalize());
        if (next.layers.trail) {
          for (let i = 0; i <= 40; i++) {
            const point = vector(orbitState(next.model, next.elapsed - next.model.period / 4 * (1 - i / 40)).position);
            trailPositions.setXYZ(i, point.x, point.y, point.z);
          }
          trailPositions.needsUpdate = true;
        }
        previousElapsed = next.elapsed;
        previousTrail = next.layers.trail;
      }
      earth.rotation.y = next.layers.rotation ? next.elapsed / siderealDaySeconds * tau : 0;
      rotationMarker.visible = next.layers.rotation;
      halo.scale.setScalar(reducedMotion.matches ? 1 : 1 + 0.12 * Math.sin(performance.now() / 360));
      reference.visible = next.layers.reference;
      grid.visible = plane.visible = next.layers.grid;
      arrow.visible = next.layers.velocity;
      trail.visible = next.layers.trail;
      peri.visible = apo.visible = next.layers.labels;
      controls.update();
      camera.updateMatrixWorld();
      badgePosition(perigeeLabel.current, peri.position, next.layers.labels, -25);
      badgePosition(apogeeLabel.current, apo.position, next.layers.labels, -25);
      badgePosition(satelliteLabel.current, satellite.position, next.layers.labels, 5);
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
          object.geometry.dispose();
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
        }
      });
      texture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      reset.current = () => {};
    };
  }, []);

  const state = orbitState(model, elapsed);
  return <section className="lab-viewport">
    <div className="lab-viewport-header">
      <div>
        <h2 className="font-medium text-sm tracking-wide text-slate-200">{tr(lang, "Orbital view", "Widok orbitalny")}</h2>
        <p className="mt-1 flex items-center gap-2 text-[10px] uppercase tracking-wider text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />{tr(lang, "Two-body model", "Model dwóch ciał")}</p>
      </div>
      <div className="flex flex-wrap gap-1">
        {(["3d", "2d", "top"] as const).map(mode => <button key={mode} type="button" className={"lab-view-button" + (view === mode ? " active" : "")}
          aria-pressed={view === mode} onClick={() => onView(mode)}>{mode === "top" ? tr(lang, "Top", "Z góry") : mode.toUpperCase()}</button>)}
        <button type="button" className="lab-view-button" title={tr(lang, "Reset camera", "Resetuj kamerę")} aria-label={tr(lang, "Reset camera", "Resetuj kamerę")} onClick={() => reset.current()}>
          <RotateCcw className="h-4 w-4" /></button>
      </div>
    </div>
    <div className="lab-scene" ref={host}>
      {unavailable && <p className="grid h-full place-items-center p-4 text-sm text-muted-foreground">{tr(lang, "This view requires WebGL.", "Ten widok wymaga WebGL.")}</p>}
      {!unavailable && <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <span ref={perigeeLabel} className="lab-scene-label text-amber-300">{tr(lang, "Perigee", "Perygeum")}</span>
        <span ref={apogeeLabel} className="lab-scene-label text-violet-300">{tr(lang, "Apogee", "Apogeum")}</span>
        <span ref={satelliteLabel} className="lab-scene-label text-cyan-200">SAT-01</span>
      </div>}
    </div>
    <div className="lab-legend">
      <span><i className="bg-cyan-400" />{tr(lang, "Elliptical orbit", "Orbita eliptyczna")}</span>
      {layers.reference && <span><i className="border-t border-dashed border-slate-400" />{tr(lang, "Reference orbit", "Orbita referencyjna")}</span>}
      {layers.velocity && <span><i className="bg-emerald-300" />{tr(lang, "Velocity direction", "Kierunek prędkości")}</span>}
      <span className="ml-auto font-mono text-cyan-200">{state.altitude.toFixed(0)} km</span>
    </div>
  </section>;
}
