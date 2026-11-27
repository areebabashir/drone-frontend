import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';

const HOME_LAT = 33.6844;
const HOME_LON = 73.0479;
const STEP_LAT = 0.00012;
const STEP_LON = 0.00015;
const WAYPOINTS = 12;

// Center of Wokwi's 4x3 rescue grid (Islamabad sector)
const CENTER_LAT = HOME_LAT + STEP_LAT;
const CENTER_LON = HOME_LON + STEP_LON * 1.5;

const MAP_ZOOM = 18;
const GRID_TILES = 3; // 3x3 tiles = 768x768 px
const TILE_PX = 256;
const TILE_WORLD = 24; // 24 world units per tile -> 1 Wokwi step ≈ 2.6 world units
const MAP_WORLD_SIZE = GRID_TILES * TILE_WORLD;

function latLonToTileFloat(lat, lon, z = MAP_ZOOM) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return [x, y];
}

const [CENTER_TX, CENTER_TY] = latLonToTileFloat(CENTER_LAT, CENTER_LON, MAP_ZOOM);
const BASE_TX = Math.floor(CENTER_TX);
const BASE_TY = Math.floor(CENTER_TY);
// Offset so the stitched 3x3 tile plane aligns pixel-for-pixel with CENTER_LAT / CENTER_LON at world (0, 0)
const MAP_OFFSET_X = (BASE_TX + 0.5 - CENTER_TX) * TILE_WORLD;
const MAP_OFFSET_Z = (BASE_TY + 0.5 - CENTER_TY) * TILE_WORLD;

function toWorld(lat, lon, alt = 0) {
  const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : HOME_LAT;
  const safeLon = Number.isFinite(Number(lon)) ? Number(lon) : HOME_LON;
  const [tx, ty] = latLonToTileFloat(safeLat, safeLon, MAP_ZOOM);
  const x = (tx - CENTER_TX) * TILE_WORLD;
  const z = (ty - CENTER_TY) * TILE_WORLD;
  const y = 0.35 + Math.min(Math.max(Number(alt) || 0, 0), 30) * 0.24;
  return [x, y, z];
}

function waypointCoords() {
  const list = [];
  for (let wp = 0; wp < WAYPOINTS; wp++) {
    const row = Math.floor(wp / 4);
    let col = wp % 4;
    if (row % 2 === 1) col = 3 - col;
    const lat = HOME_LAT + row * STEP_LAT;
    const lon = HOME_LON + col * STEP_LON;
    const [x, , z] = toWorld(lat, lon, 0);
    list.push({ wp, x, z, lat, lon });
  }
  return list;
}

const PLANNED_WAYPOINTS = waypointCoords();

function modeColor(mode) {
  if (mode === 'EMERGENCY' || mode === 'OBSTACLE_HOLD') return '#ff4d6d';
  if (mode === 'RETURNING') return '#f5b700';
  if (mode === 'TAKEOFF' || mode === 'SEARCHING' || mode === 'LANDING') return '#23dfff';
  return '#56c2e6';
}

function tileUrl(style, z, x, y) {
  if (style === 'street') {
    return `https://a.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`;
  }
  if (style === 'tactical') {
    return `https://a.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
  }
  // Esri World Imagery real satellite photography (CORS enabled)
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

function drawBaseGrid(ctx, size) {
  ctx.fillStyle = '#142a40';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(72, 210, 255, 0.22)';
  ctx.lineWidth = 1;
  const step = size / 16;
  for (let i = 0; i <= 16; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
}

function drawTacticalOverlay(ctx, size, style) {
  // Subtle grid lines over the real map without darkening satellite photography
  ctx.strokeStyle = style === 'street' ? 'rgba(15, 65, 110, 0.14)' : 'rgba(65, 215, 255, 0.14)';
  ctx.lineWidth = 1;
  const step = size / 12;
  for (let i = 1; i < 12; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
}

function RealMapGround({ mapStyle }) {
  const { canvas, texture } = useMemo(() => {
    const size = GRID_TILES * TILE_PX;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    drawBaseGrid(ctx, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return { canvas: c, texture: tex };
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  useEffect(() => {
    let cancelled = false;
    const size = GRID_TILES * TILE_PX;
    const ctx = canvas.getContext('2d');
    drawBaseGrid(ctx, size);
    texture.needsUpdate = true;

    const half = Math.floor(GRID_TILES / 2);
    const tiles = [];
    for (let dy = -half; dy <= half; dy++) {
      for (let dx = -half; dx <= half; dx++) {
        tiles.push({ dx, dy, tx: BASE_TX + dx, ty: BASE_TY + dy });
      }
    }

    const loaded = new Array(tiles.length).fill(null);

    const repaint = () => {
      if (cancelled) return;
      drawBaseGrid(ctx, size);
      tiles.forEach((t, idx) => {
        const img = loaded[idx];
        if (img) {
          ctx.drawImage(img, (t.dx + half) * TILE_PX, (t.dy + half) * TILE_PX, TILE_PX, TILE_PX);
        }
      });
      drawTacticalOverlay(ctx, size, mapStyle);
      texture.needsUpdate = true;
    };

    tiles.forEach((t, idx) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loaded[idx] = img;
        repaint();
      };
      img.onerror = () => {
        repaint();
      };
      img.src = tileUrl(mapStyle, MAP_ZOOM, t.tx, t.ty);
    });

    return () => {
      cancelled = true;
    };
  }, [mapStyle, canvas, texture]);

  return (
    <group>
      {/* Real stitched satellite / street / tactical map plane — unlit so map colors stay crisp & bright */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[MAP_OFFSET_X, -0.02, MAP_OFFSET_Z]}
      >
        <planeGeometry args={[MAP_WORLD_SIZE, MAP_WORLD_SIZE]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {/* Soft shadow receiver for the drone's real shadow on the map */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[MAP_WORLD_SIZE, MAP_WORLD_SIZE]} />
        <shadowMaterial transparent opacity={0.42} />
      </mesh>
    </group>
  );
}

function SectorWaypoints({ currentWaypoint, active }) {
  const pulse = useRef();
  const routePoints = useMemo(
    () => PLANNED_WAYPOINTS.map((w) => [w.x, 0.04, w.z]),
    []
  );
  const home = PLANNED_WAYPOINTS[0];
  const current = PLANNED_WAYPOINTS[Math.min(Math.max(Number(currentWaypoint) || 0, 0), WAYPOINTS - 1)];

  useFrame((state) => {
    if (pulse.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 3.5) * 0.22;
      pulse.current.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      {/* Planned search-and-rescue lawn-mower corridor */}
      <Line
        points={routePoints}
        color="#38d4ff"
        lineWidth={1.3}
        dashed
        dashSize={0.35}
        gapSize={0.22}
        transparent
        opacity={0.45}
      />

      {/* Home Helipad (WP0) */}
      <group position={[home.x, 0.02, home.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.92, 32]} />
          <meshBasicMaterial color="#092136" transparent opacity={0.78} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[0.78, 0.94, 32]} />
          <meshBasicMaterial color="#36e6ad" transparent opacity={0.85} />
        </mesh>
        {/* H bars */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.24, 0.015, 0]}>
          <planeGeometry args={[0.12, 0.65]} />
          <meshBasicMaterial color="#36e6ad" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.24, 0.015, 0]}>
          <planeGeometry args={[0.12, 0.65]} />
          <meshBasicMaterial color="#36e6ad" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
          <planeGeometry args={[0.52, 0.12]} />
          <meshBasicMaterial color="#36e6ad" />
        </mesh>
      </group>

      {/* Waypoint nodes WP1..WP11 */}
      {PLANNED_WAYPOINTS.slice(1).map((w) => {
        const visited = w.wp <= (Number(currentWaypoint) || 0) && active;
        const isTarget = w.wp === (Number(currentWaypoint) || 0);
        return (
          <group key={w.wp} position={[w.x, 0.025, w.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.2, 0.3, 20]} />
              <meshBasicMaterial
                color={isTarget ? '#ffcf33' : visited ? '#36e6ad' : '#4ecbff'}
                transparent
                opacity={isTarget ? 0.95 : visited ? 0.8 : 0.45}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.1, 16]} />
              <meshBasicMaterial
                color={isTarget ? '#ffcf33' : visited ? '#36e6ad' : '#4ecbff'}
                transparent
                opacity={0.75}
              />
            </mesh>
          </group>
        );
      })}

      {/* Pulsing highlight ring on active waypoint */}
      <mesh
        ref={pulse}
        position={[current.x, 0.03, current.z]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.45, 0.56, 28]} />
        <meshBasicMaterial color="#38d4ff" transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

function Prop({ x, z, active, speed }) {
  const spin = useRef();
  useFrame((_, dt) => {
    if (spin.current) {
      spin.current.rotation.y += dt * (active ? Math.max(4, speed / 420) : 0);
    }
  });
  return (
    <group position={[x, 0, z]}>
      <mesh>
        <cylinderGeometry args={[0.2, 0.22, 0.1, 18]} />
        <meshStandardMaterial color="#15253b" metalness={0.85} roughness={0.25} />
      </mesh>
      <group ref={spin} position={[0, 0.1, 0]}>
        <mesh>
          <boxGeometry args={[1.05, 0.03, 0.12]} />
          <meshStandardMaterial
            color="#6ceaff"
            emissive="#0990c2"
            emissiveIntensity={active ? 0.95 : 0.25}
          />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[1.05, 0.03, 0.12]} />
          <meshStandardMaterial
            color="#6ceaff"
            emissive="#0990c2"
            emissiveIntensity={active ? 0.95 : 0.25}
          />
        </mesh>
      </group>
      {/* Translucent spinning rotor blur disc when active */}
      {active && (
        <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.15, 0.55, 24]} />
          <meshBasicMaterial color="#58e1ff" transparent opacity={0.18} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function Craft({ data, dronePosRef }) {
  const body = useRef();
  const groundRing = useRef();
  const dropLine = useRef();
  const scanCone = useRef();
  const yawRef = useRef(0);
  const initialized = useRef(false);

  const active = (data?.motorPWM || []).some((n) => n > 0);
  const alt = Number(data?.altitudeM || 0);
  const thermalHot = Number(data?.thermalSimC || 25) > 30;
  const beacon = modeColor(data?.mode);
  const scanColor = thermalHot ? '#ff5c7a' : beacon;
  const initialPos = useMemo(() => toWorld(HOME_LAT, HOME_LON, 0), []);

  useFrame((state, dt) => {
    if (!body.current) return;
    const [tx, ty, tz] = toWorld(data?.latitude, data?.longitude, data?.altitudeM);

    if (!initialized.current) {
      body.current.position.set(tx, ty, tz);
      initialized.current = true;
    } else {
      body.current.position.x = THREE.MathUtils.damp(body.current.position.x, tx, 2.2, dt);
      body.current.position.y = THREE.MathUtils.damp(body.current.position.y, ty, 2.5, dt);
      body.current.position.z = THREE.MathUtils.damp(body.current.position.z, tz, 2.2, dt);
    }

    dronePosRef.current.copy(body.current.position);

    const dx = tx - body.current.position.x;
    const dz = tz - body.current.position.z;
    const horizDist = Math.hypot(dx, dz);

    let targetPitch = 0;
    let targetRoll = active ? Math.sin(state.clock.elapsedTime * 1.4) * 0.025 : 0;

    if (horizDist > 0.04 && active) {
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - yawRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yawRef.current += diff * (1 - Math.exp(-4.5 * dt));
      targetPitch = -Math.min(0.26, horizDist * 0.14);
      targetRoll = THREE.MathUtils.clamp(diff * 0.25, -0.24, 0.24);
    }

    body.current.rotation.order = 'YXZ';
    body.current.rotation.y = yawRef.current;
    body.current.rotation.x = THREE.MathUtils.damp(body.current.rotation.x, targetPitch, 4, dt);
    body.current.rotation.z = THREE.MathUtils.damp(body.current.rotation.z, targetRoll, 4, dt);

    const px = body.current.position.x;
    const py = body.current.position.y;
    const pz = body.current.position.z;

    if (groundRing.current) {
      groundRing.current.position.set(px, 0.04, pz);
      const pulse = active ? 1 + Math.sin(state.clock.elapsedTime * 4) * 0.1 : 1;
      groundRing.current.scale.set(pulse, pulse, 1);
    }
    if (dropLine.current) {
      const h = Math.max(0.02, py);
      dropLine.current.position.set(px, h / 2, pz);
      dropLine.current.scale.set(1, h, 1);
    }
    if (scanCone.current) {
      const showScan = active && py > 0.6;
      scanCone.current.visible = showScan;
      if (showScan) {
        const coneH = Math.max(0.3, py - 0.12);
        const radius = Math.min(2.2, coneH * 0.42);
        scanCone.current.position.set(px, coneH / 2 + 0.02, pz);
        scanCone.current.scale.set(radius, coneH, radius);
      }
    }
  });

  return (
    <>
      <group ref={body} position={initialPos}>
        {/* Main fuselage */}
        <mesh castShadow>
          <boxGeometry args={[1.15, 0.26, 0.85]} />
          <meshStandardMaterial color="#1a314f" metalness={0.65} roughness={0.28} />
        </mesh>
        {/* Top canopy beacon */}
        <mesh position={[0, 0.17, 0]} castShadow>
          <boxGeometry args={[0.58, 0.12, 0.48]} />
          <meshStandardMaterial color={beacon} emissive={beacon} emissiveIntensity={0.75} />
        </mesh>
        {/* Front heading LED nose bar (-Z is forward) */}
        <mesh position={[0, 0.02, -0.45]}>
          <boxGeometry args={[0.45, 0.06, 0.05]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        {/* Gimbal thermal camera */}
        <mesh position={[0, -0.17, -0.35]} rotation={[0.3, 0, 0]}>
          <sphereGeometry args={[0.14, 16, 16]} />
          <meshStandardMaterial color="#090f1c" metalness={0.85} roughness={0.2} />
        </mesh>
        {/* 4 Arms + Rotors + Port/Starboard Nav LEDs */}
        {[
          [-1.05, -0.88, '#ff4d6d'],
          [1.05, -0.88, '#36e6ad'],
          [-1.05, 0.88, '#ff4d6d'],
          [1.05, 0.88, '#36e6ad'],
        ].map(([x, z, led], i) => (
          <group key={i}>
            <mesh position={[x / 2, -0.02, z / 2]} rotation={[0, Math.atan2(x, z), 0]} castShadow>
              <boxGeometry args={[0.13, 0.08, 1.75]} />
              <meshStandardMaterial color="#2e4661" metalness={0.55} />
            </mesh>
            <mesh position={[x, -0.04, z]}>
              <sphereGeometry args={[0.06, 10, 10]} />
              <meshBasicMaterial color={active ? led : '#30485e'} />
            </mesh>
            <group position={[x, 0.09, z]}>
              <Prop x={0} z={0} active={active} speed={data?.motorRPMEstimated?.[i] || 0} />
            </group>
          </group>
        ))}
        <pointLight position={[0, 0.35, 0]} color={beacon} intensity={2} distance={7} />
      </group>

      {/* Thermal/camera scan cone projecting onto the map */}
      <mesh ref={scanCone} visible={false}>
        <coneGeometry args={[1, 1, 24, 1, true]} />
        <meshBasicMaterial
          color={scanColor}
          transparent
          opacity={thermalHot ? 0.24 : 0.12}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Ground reticle directly beneath the drone on the map */}
      <mesh ref={groundRing} rotation={[-Math.PI / 2, 0, 0]} position={[initialPos[0], 0.04, initialPos[2]]}>
        <ringGeometry args={[0.5, 0.66, 32]} />
        <meshBasicMaterial color={beacon} transparent opacity={0.8} />
      </mesh>

      {/* Vertical altitude tether from map surface to drone */}
      <mesh ref={dropLine} position={[initialPos[0], 0.18, initialPos[2]]}>
        <cylinderGeometry args={[0.02, 0.02, 1, 8]} />
        <meshBasicMaterial color={beacon} transparent opacity={0.5} />
      </mesh>
    </>
  );
}

function FlightTrail({ history }) {
  const { airPoints, groundPoints, survivorPoints } = useMemo(() => {
    if (!Array.isArray(history) || !history.length) {
      return { airPoints: [], groundPoints: [], survivorPoints: [] };
    }
    let startIdx = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].mode === 'TAKEOFF' && (i === 0 || history[i - 1].mode !== 'TAKEOFF')) {
        startIdx = i;
        break;
      }
    }
    const slice = history.slice(startIdx);
    const air = [];
    const ground = [];
    const surv = [];
    let lastCount = 0;

    for (const item of slice) {
      const p = toWorld(item.latitude, item.longitude, item.altitudeM);
      const prev = air[air.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 0.04) {
        air.push(p);
        ground.push([p[0], 0.05, p[2]]);
      }
      if ((item.syntheticDetections || 0) > lastCount) {
        surv.push([p[0], 0.06, p[2]]);
        lastCount = item.syntheticDetections || 0;
      }
    }
    return { airPoints: air, groundPoints: ground, survivorPoints: surv };
  }, [history]);

  return (
    <group>
      {/* 3D aerial flight trail */}
      {airPoints.length >= 2 && (
        <Line points={airPoints} color="#34d3ff" lineWidth={2.6} transparent opacity={0.92} />
      )}
      {/* Projected ground track on map */}
      {groundPoints.length >= 2 && (
        <Line points={groundPoints} color="#36e6ad" lineWidth={1.6} transparent opacity={0.55} />
      )}
      {/* Survivor thermal detection beacons on map */}
      {survivorPoints.map((p, i) => (
        <group key={i} position={p}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.35, 0.56, 28]} />
            <meshBasicMaterial color="#ff4d6d" transparent opacity={0.95} />
          </mesh>
          <mesh position={[0, 0.8, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 1.6, 10]} />
            <meshBasicMaterial color="#ff4d6d" transparent opacity={0.65} />
          </mesh>
          <mesh position={[0, 1.65, 0]}>
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshBasicMaterial color="#ff758f" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CameraRig({ dronePosRef, cameraMode }) {
  const controlsRef = useRef();
  const desiredTarget = useRef(new THREE.Vector3(0, 1.0, 0));

  useFrame((_, dt) => {
    if (!controlsRef.current) return;
    if (cameraMode === 'follow') {
      desiredTarget.current.set(
        dronePosRef.current.x,
        Math.max(0.6, dronePosRef.current.y * 0.7),
        dronePosRef.current.z
      );
    } else {
      desiredTarget.current.set(0, 0.8, 0);
    }
    controlsRef.current.target.lerp(desiredTarget.current, 1 - Math.exp(-3.2 * dt));
    controlsRef.current.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan
      minDistance={4.5}
      maxDistance={28}
      maxPolarAngle={Math.PI / 2.12}
    />
  );
}

export default function Drone({ data, history = [], mapStyle = 'satellite', cameraMode = 'follow' }) {
  const dronePosRef = useRef(new THREE.Vector3(...toWorld(HOME_LAT, HOME_LON, 0)));
  const active = (data?.motorPWM || []).some((n) => n > 0);

  return (
    <Canvas shadows camera={{ position: [7.5, 8.5, 9.5], fov: 45 }} dpr={[1, 1.75]}>
      <color attach="background" args={['#0d1f35']} />
      <fog attach="fog" args={['#0d1f35', 38, 75]} />
      <ambientLight intensity={1.35} />
      <directionalLight
        position={[12, 18, 10]}
        intensity={2.2}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
      />
      <RealMapGround mapStyle={mapStyle} />
      <SectorWaypoints currentWaypoint={data?.waypoint || 0} active={active} />
      <FlightTrail history={history} />
      <Craft data={data} dronePosRef={dronePosRef} />
      <CameraRig dronePosRef={dronePosRef} cameraMode={cameraMode} />
    </Canvas>
  );
}
