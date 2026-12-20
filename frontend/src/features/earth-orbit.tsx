import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { eciToEcf, gstime } from "satellite.js";
import earthMap from "../assets/2k_earth_daymap.jpg";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { earthRadius, groundTrack, makeOrbit, stateAt, sunDirection, type Elements } from "./orbits";
import { formatUtc, inputClass, panelClass, tr } from "./shared";
import { markerIndices, orbitMarkerStride } from "./orbit-lod";

function globeVector({ x, y, z }: { x: number; y: number; z: number }, scale = earthRadius) {
  return new THREE.Vector3(x / scale, z / scale, -y / scale);
}

export function EarthOrbit({ objects, initialId, lang, initialTime, catalogTotal }: {
  objects: Elements[]; initialId?: number; lang: Language; initialTime?: number; catalogTotal?: number;
}) {
  const [selected, select] = useState(initialId ?? objects[0]?.noradId);
  const [time, setTime] = useState(() => initialTime ?? Date.now());
  const [speed, setSpeed] = useState(initialTime ? 0 : 1);
  const [follow, setFollow] = useState(false);
  const [track, setTrack] = useState(true);
  const [orbits, setOrbits] = useState(true);
  const [webgl, setWebgl] = useState(true);
  const [markerCount, setMarkerCount] = useState(0);
  const mount = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => {});
  const frame = useRef({ selected, time, follow, track, orbits, select });
  useEffect(() => { frame.current = { selected, time, follow, track, orbits, select }; },
    [selected, time, follow, track, orbits]);

  const entries = useMemo(() => objects.map(elements => ({ elements, orbit: makeOrbit(elements) })), [objects]);
  const active = entries.find(entry => entry.elements.noradId === selected);
  const state = active ? stateAt(active.orbit, time) : null;
  useEffect(() => {
    if (!speed) return;
    let previous = Date.now();
    const id = window.setInterval(() => {
      const next = Date.now();
      setTime(value => value + (next - previous) * speed);
      previous = next;
    }, 500);
    return () => window.clearInterval(id);
  }, [speed]);

  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
    catch { setWebgl(false); return; }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02040a);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.015, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.08;
    controls.maxDistance = 95;
    reset.current = () => {
      camera.position.set(2.8, 1.5, 3.4);
      controls.target.set(0, 0, 0);
      controls.update();
    };
    reset.current();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.domElement.setAttribute("aria-label", "Earth orbit visualization");
    host.appendChild(renderer.domElement);
    const resize = new ResizeObserver(() => {
      camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    });
    resize.observe(host);

    const texture = new THREE.TextureLoader().load(earthMap);
    texture.colorSpace = THREE.SRGBColorSpace;
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }));
    scene.add(earth, new THREE.AmbientLight(0x9ebfff, 0.45));
    const sunlight = new THREE.DirectionalLight(0xfff4dd, 2.6);
    scene.add(sunlight);
    const pointsGeometry = new THREE.BufferGeometry();
    const coordinates = new THREE.BufferAttribute(new Float32Array(entries.length * 3), 3);
    pointsGeometry.setAttribute("position", coordinates);
    const points = new THREE.Points(pointsGeometry, new THREE.PointsMaterial({
      color: 0x67e8f9, size: 4, sizeAttenuation: false,
    }));
    points.frustumCulled = false;
    scene.add(points);
    const highlight = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    scene.add(highlight);
    const orbitLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfde047 }));
    const trackLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x22d3ee }));
    const comparison = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf472b6 }));
    const comparePair = initialTime !== undefined && entries.length === 2;
    scene.add(orbitLine, trackLine, comparison);
    const ray = new THREE.Raycaster();
    const cursor = new THREE.Vector2();
    ray.params.Points = { threshold: 0.055 };
    let clickStart = new THREE.Vector2();
    const validIds: number[] = [];
    const pointerDown = (event: PointerEvent) => { clickStart = new THREE.Vector2(event.clientX, event.clientY); };
    const pointerUp = (event: PointerEvent) => {
      if (clickStart.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 4) return;
      const rect = renderer.domElement.getBoundingClientRect();
      cursor.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      ray.setFromCamera(cursor, camera);
      const hit = ray.intersectObject(points).find(item => (item.index ?? Infinity) < validIds.length);
      const surface = ray.intersectObject(earth)[0];
      if (hit?.index !== undefined && (!surface || hit.distance < surface.distance))
        frame.current.select(validIds[hit.index]);
    };
    renderer.domElement.addEventListener("pointerdown", pointerDown);
    renderer.domElement.addEventListener("pointerup", pointerUp);

    let previousTime = NaN;
    let previousId: number | undefined;
    let previousTrack = NaN;
    let previousStride = 0;
    let previousMarkerCount = -1;
    renderer.setAnimationLoop(() => {
      const now = frame.current;
      const stride = orbitMarkerStride(entries.length, camera.position.distanceTo(controls.target));
      if (now.time !== previousTime || now.selected !== previousId || stride !== previousStride) {
        const angle = gstime(new Date(now.time));
        sunlight.position.copy(globeVector(eciToEcf(sunDirection(now.time), angle), 1));
        validIds.length = 0;
        highlight.visible = false;
        const selectedIndex = entries.findIndex(entry => entry.elements.noradId === now.selected);
        for (const index of markerIndices(entries.length, stride, selectedIndex)) {
          const entry = entries[index];
          const position = stateAt(entry.orbit, now.time);
          if (!position) continue;
          const point = globeVector(position.fixed);
          coordinates.setXYZ(validIds.length, point.x, point.y, point.z);
          validIds.push(entry.elements.noradId);
          if (entry.elements.noradId === now.selected) {
            highlight.visible = true;
            highlight.position.copy(point);
          }
        }
        pointsGeometry.setDrawRange(0, validIds.length);
        coordinates.needsUpdate = true;
        pointsGeometry.computeBoundingSphere();
        if (previousMarkerCount !== validIds.length) {
          previousMarkerCount = validIds.length;
          setMarkerCount(validIds.length);
        }
        if (now.selected !== previousId || !Number.isFinite(previousTrack) || Math.abs(now.time - previousTrack) >= 15000) {
          const entry = entries.find(row => row.elements.noradId === now.selected);
          const samples = entry ? groundTrack(entry.orbit, now.time, 0.25) : [];
          const valid = samples.flatMap(sample => sample.state ? [sample.state] : []);
          orbitLine.geometry.dispose();
          trackLine.geometry.dispose();
          orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(valid.map(sample =>
            globeVector(eciToEcf(sample.position, angle))));
          trackLine.geometry = new THREE.BufferGeometry().setFromPoints(valid.map(sample =>
            globeVector(sample.fixed).normalize().multiplyScalar(1.008)));
          if (comparePair) {
            const other = entries.find(row => row.elements.noradId !== now.selected);
            const otherSamples = other ? groundTrack(other.orbit, now.time, 0.25) : [];
            comparison.geometry.dispose();
            comparison.geometry = new THREE.BufferGeometry().setFromPoints(otherSamples.flatMap(sample =>
              sample.state ? [globeVector(eciToEcf(sample.state.position, angle))] : []));
          }
          previousTrack = now.time;
        }
        previousTime = now.time;
        previousId = now.selected;
        previousStride = stride;
      }
      orbitLine.visible = now.orbits && highlight.visible;
      trackLine.visible = now.track && highlight.visible;
      comparison.visible = comparePair && now.orbits;
      if (now.follow && highlight.visible) {
        const delta = highlight.position.clone().sub(controls.target);
        camera.position.add(delta);
        controls.target.copy(highlight.position);
      } else if (controls.target.lengthSq() > 0) {
        camera.position.sub(controls.target);
        controls.target.set(0, 0, 0);
      }
      controls.update();
      renderer.render(scene, camera);
    });
    return () => {
      resize.disconnect();
      renderer.setAnimationLoop(null);
      renderer.domElement.removeEventListener("pointerdown", pointerDown);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      controls.dispose();
      for (const object of [earth, points, highlight, orbitLine, trackLine, comparison]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      texture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      reset.current = () => {};
    };
  }, [entries, initialTime]);

  return <Card className={panelClass}>
    <div className="flex flex-wrap items-center gap-3">
      <select aria-label={tr(lang, "Selected orbital object", "Wybrany obiekt orbitalny")} className={inputClass}
        value={selected ?? ""} onChange={event => select(Number(event.target.value))}>
        {objects.map(object => <option key={object.noradId} value={object.noradId}>{object.name} · {object.noradId}</option>)}
      </select>
      <select aria-label={tr(lang, "Simulation speed", "Prędkość symulacji")} className={inputClass}
        value={speed} onChange={event => setSpeed(Number(event.target.value))}>
        <option value={0}>{tr(lang, "Paused", "Pauza")}</option>
        <option value={1}>1×</option><option value={30}>30×</option><option value={120}>120×</option>
      </select>
      <Button size="sm" variant="outline" onClick={() => { setTime(Date.now()); setSpeed(1); }}>{tr(lang, "Now", "Teraz")}</Button>
      <Button size="sm" variant="outline" onClick={() => { setSpeed(0); setTime(time - 900000); }}>−15 min</Button>
      <Button size="sm" variant="outline" onClick={() => { setSpeed(0); setTime(time + 900000); }}>+15 min</Button>
      <Button size="sm" variant="outline" onClick={() => { setFollow(false); reset.current(); }}>{tr(lang, "Reset camera", "Reset kamery")}</Button>
    </div>
    <div ref={mount} className={webgl ? "h-[350px] overflow-hidden rounded-lg border border-white/5 bg-[#02040a] sm:h-[480px]" : "hidden"} />
    {!webgl && <p role="status">{tr(lang, "3D view requires WebGL.", "Widok 3D wymaga WebGL.")}</p>}
    <div className="flex flex-wrap gap-4 text-sm">
      <label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} /> {tr(lang, "Follow object", "Śledź obiekt")}</label>
      <label><input type="checkbox" checked={orbits} onChange={event => setOrbits(event.target.checked)} /> {tr(lang, "Trajectory", "Trajektoria")}</label>
      <label><input type="checkbox" checked={track} onChange={event => setTrack(event.target.checked)} /> {tr(lang, "Ground track", "Ślad naziemny")}</label>
      <time className="text-muted-foreground">{formatUtc(time)}</time>
    </div>
    <p className="text-sm text-muted-foreground">{state
      ? `${active?.elements.name} · ${state.latitude.toFixed(2)}°, ${state.longitude.toFixed(2)}° · ${state.altitude.toFixed(1)} km · ${state.speed.toFixed(3)} km/s`
      : tr(lang, "Position unavailable. Propagation is limited to seven days around the element epoch.", "Pozycja niedostępna. Propagacja jest ograniczona do siedmiu dni od epoki elementów.")}</p>
    <p className="text-xs text-muted-foreground">{tr(lang, "Position and tracks are SGP4 estimates. The yellow marker represents the selected object.", "Pozycja i ślady to szacunki SGP4. Żółty znacznik wskazuje wybrany obiekt.")}</p>
    {catalogTotal !== undefined && <p className="text-xs text-muted-foreground" aria-live="off">
      {tr(lang, "Rendered markers", "Renderowane znaczniki")} {markerCount.toLocaleString(lang)} / {objects.length.toLocaleString(lang)}
      {" · "}{tr(lang, "Filtered catalog", "Katalog po filtrowaniu")} {catalogTotal.toLocaleString(lang)}
      {" · "}{tr(lang, "Zoom in for more detail.", "Przybliż, aby zwiększyć szczegółowość.")}
    </p>}
    {initialTime !== undefined && objects.length === 2 && <p className="text-xs text-pink-300">
      {tr(lang, "Comparison trajectory", "Trajektoria porównawcza")} · {objects.find(item => item.noradId !== selected)?.name}
    </p>}
  </Card>;
}
