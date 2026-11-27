import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid, Stars, Line } from '@react-three/drei';
import * as THREE from 'three';

const HOME_LAT = 33.6844;
const HOME_LON = 73.0479;
const STEP_LAT = 0.00012;
const STEP_LON = 0.00015;
const CELL_SCALE = 2.6;

function toWorld(lat, lon, alt = 0) {
  const x = (((Number(lon) || HOME_LON) - HOME_LON) / STEP_LON - 1.5) * CELL_SCALE;
  const z = -(((Number(lat) || HOME_LAT) - HOME_LAT) / STEP_LAT - 1.0) * CELL_SCALE;
  const y = 0.35 + Math.min(Math.max(Number(alt) || 0, 0), 30) * 0.22;
  return [x, y, z];
}

function modeColor(mode) {
  if (mode === 'EMERGENCY' || mode === 'OBSTACLE_HOLD') return '#ff4d6d';
  if (mode === 'RETURNING') return '#f5b700';
  if (mode === 'TAKEOFF' || mode === 'SEARCHING' || mode === 'LANDING') return '#23dfff';
  return '#3a556e';
}

function Prop({ x, z, active, speed }) {
  const spin = useRef();
  useFrame((_, dt) => {
    if (spin.current) {
      spin.current.rotation.y += dt * (active ? Math.max(2, speed / 650) : 0);
    }
  });
  return (
    <group position={[x, 0, z]}>
      <mesh>
        <cylinderGeometry args={[0.28, 0.3, 0.12, 20]} />
        <meshStandardMaterial color="#15253b" metalness={0.8} roughness={0.28} />
      </mesh>
      <group ref={spin} position={[0, 0.12, 0]}>
        <mesh>
          <boxGeometry args={[1.25, 0.035, 0.16]} />
          <meshStandardMaterial color="#5de5ff" emissive="#0879a3" emissiveIntensity={active ? 0.85 : 0.25} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[1.25, 0.035, 0.16]} />
          <meshStandardMaterial color="#5de5ff" emissive="#0879a3" emissiveIntensity={active ? 0.85 : 0.25} />
        </mesh>
      </group>
    </group>
  );
}

function Craft({ data }) {
  const body = useRef();
  const groundRing = useRef();
  const dropLine = useRef();
  const yawRef = useRef(0);
  const initialized = useRef(false);

  const active = (data?.motorPWM || []).some((n) => n > 0);
  const beacon = modeColor(data?.mode);
  const initialPos = useMemo(() => toWorld(HOME_LAT, HOME_LON, 0), []);

  useFrame((state, dt) => {
    if (!body.current) return;
    const [tx, ty, tz] = toWorld(data?.latitude, data?.longitude, data?.altitudeM);

    if (!initialized.current) {
      body.current.position.set(tx, ty, tz);
      initialized.current = true;
    } else {
      body.current.position.x = THREE.MathUtils.damp(body.current.position.x, tx, 2.6, dt);
      body.current.position.y = THREE.MathUtils.damp(body.current.position.y, ty, 2.8, dt);
      body.current.position.z = THREE.MathUtils.damp(body.current.position.z, tz, 2.6, dt);
    }

    const dx = tx - body.current.position.x;
    const dz = tz - body.current.position.z;
    const horizDist = Math.hypot(dx, dz);

    let targetPitch = 0;
    let targetRoll = active ? Math.sin(state.clock.elapsedTime * 1.1) * 0.02 : 0;

    if (horizDist > 0.05 && active) {
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - yawRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yawRef.current += diff * (1 - Math.exp(-4.5 * dt));
      targetPitch = -Math.min(0.24, horizDist * 0.12);
      targetRoll = THREE.MathUtils.clamp(diff * 0.22, -0.22, 0.22);
    }

    body.current.rotation.order = 'YXZ';
    body.current.rotation.y = yawRef.current;
    body.current.rotation.x = THREE.MathUtils.damp(body.current.rotation.x, targetPitch, 4, dt);
    body.current.rotation.z = THREE.MathUtils.damp(body.current.rotation.z, targetRoll, 4, dt);

    if (groundRing.current) {
      groundRing.current.position.set(body.current.position.x, 0.02, body.current.position.z);
    }
    if (dropLine.current) {
      const h = Math.max(0.01, body.current.position.y);
      dropLine.current.position.set(body.current.position.x, h / 2, body.current.position.z);
      dropLine.current.scale.set(1, h, 1);
    }
  });

  return (
    <>
      <group ref={body} position={initialPos}>
        <mesh castShadow>
          <boxGeometry args={[1.45, 0.32, 1.0]} />
          <meshStandardMaterial color="#1d3554" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.21, 0]}>
          <boxGeometry args={[0.72, 0.15, 0.58]} />
          <meshStandardMaterial color={beacon} emissive={beacon} emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[0, -0.2, -0.48]} rotation={[0.3, 0, 0]}>
          <sphereGeometry args={[0.17, 16, 16]} />
          <meshStandardMaterial color="#090f1c" metalness={0.8} />
        </mesh>
        {[
          [-1.35, -1.1],
          [1.35, -1.1],
          [-1.35, 1.1],
          [1.35, 1.1],
        ].map(([x, z], i) => (
          <group key={i}>
            <mesh position={[x / 2, -0.02, z / 2]} rotation={[0, Math.atan2(x, z), 0]}>
              <boxGeometry args={[0.16, 0.1, 2.2]} />
              <meshStandardMaterial color="#314760" metalness={0.5} />
            </mesh>
            <group position={[x, 0.11, z]}>
              <Prop x={0} z={0} active={active} speed={data?.motorRPMEstimated?.[i] || 0} />
            </group>
          </group>
        ))}
        <pointLight position={[0, 0.35, 0]} color={beacon} intensity={1.8} distance={6} />
      </group>

      <mesh ref={groundRing} rotation={[-Math.PI / 2, 0, 0]} position={[initialPos[0], 0.02, initialPos[2]]}>
        <ringGeometry args={[0.55, 0.72, 32]} />
        <meshBasicMaterial color={beacon} transparent opacity={0.55} />
      </mesh>
      <mesh ref={dropLine} position={[initialPos[0], 0.18, initialPos[2]]}>
        <cylinderGeometry args={[0.018, 0.018, 1, 8]} />
        <meshBasicMaterial color={beacon} transparent opacity={0.35} />
      </mesh>
    </>
  );
}

function FlightTrail({ history }) {
  const { pathPoints, survivorPoints } = useMemo(() => {
    if (!Array.isArray(history) || !history.length) {
      return { pathPoints: [], survivorPoints: [] };
    }
    // Start trail from the most recent TAKEOFF/IDLE reset so previous missions do not overlap
    let startIdx = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].mode === 'TAKEOFF' && (i === 0 || history[i - 1].mode !== 'TAKEOFF')) {
        startIdx = i;
        break;
      }
    }
    const slice = history.slice(startIdx);
    const pts = [];
    const surv = [];
    let lastCount = 0;

    for (const item of slice) {
      const p = toWorld(item.latitude, item.longitude, item.altitudeM);
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 0.05) {
        pts.push(p);
      }
      if ((item.syntheticDetections || 0) > lastCount) {
        surv.push([p[0], 0.08, p[2]]);
        lastCount = item.syntheticDetections || 0;
      }
    }
    return { pathPoints: pts, survivorPoints: surv };
  }, [history]);

  const homePos = useMemo(() => toWorld(HOME_LAT, HOME_LON, 0), []);

  return (
    <>
      {/* Home launch pad */}
      <group position={[homePos[0], 0.01, homePos[2]]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.85, 1.02, 32]} />
          <meshBasicMaterial color="#2ed3ff" transparent opacity={0.45} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.85, 32]} />
          <meshBasicMaterial color="#0e2942" transparent opacity={0.55} />
        </mesh>
      </group>

      {/* Live Wokwi flight path */}
      {pathPoints.length >= 2 && (
        <Line points={pathPoints} color="#31c9ff" lineWidth={2.2} transparent opacity={0.8} />
      )}

      {/* Synthetic survivor detection markers */}
      {survivorPoints.map((p, i) => (
        <mesh key={i} position={p} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.35, 0.52, 24]} />
          <meshBasicMaterial color="#ff5c7a" transparent opacity={0.85} />
        </mesh>
      ))}
    </>
  );
}

export default function Drone({ data, history = [] }) {
  return (
    <Canvas shadows camera={{ position: [9.5, 7.5, 10.5], fov: 44 }} dpr={[1, 1.7]}>
      <color attach="background" args={['#081423']} />
      <ambientLight intensity={1.4} />
      <directionalLight position={[6, 11, 5]} intensity={2.4} castShadow />
      <Stars radius={70} depth={35} count={400} factor={2} fade />
      <Grid
        args={[100, 100]}
        position={[0, -0.02, 0]}
        cellSize={1.3}
        sectionSize={2.6}
        cellColor="#1b3d58"
        sectionColor="#2a5b79"
        fadeDistance={36}
        infiniteGrid
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <shadowMaterial transparent opacity={0.22} />
      </mesh>
      <FlightTrail history={history} />
      <Craft data={data} />
      <OrbitControls
        target={[0, 1.2, 0]}
        enablePan={false}
        minDistance={5}
        maxDistance={24}
        maxPolarAngle={Math.PI / 2.05}
      />
    </Canvas>
  );
}
