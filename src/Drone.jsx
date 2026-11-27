import React,{useRef} from 'react';
import {Canvas,useFrame} from '@react-three/fiber';
import {OrbitControls,Grid,Environment,Stars,Text} from '@react-three/drei';
import * as THREE from 'three';
function Prop({x,z,active,speed}){
 const spin=useRef();
 useFrame((_,dt)=>{if(spin.current)spin.current.rotation.y+=dt*(active?Math.max(2,speed/650):0)});
 return <group position={[x,0,z]}><mesh><cylinderGeometry args={[.28,.3,.12,20]}/><meshStandardMaterial color="#15253b" metalness={.8} roughness={.28}/></mesh><group ref={spin} position={[0,.12,0]}><mesh><boxGeometry args={[1.25,.035,.16]}/><meshStandardMaterial color="#5de5ff" emissive="#0879a3" emissiveIntensity={.7}/></mesh><mesh rotation={[0,Math.PI/2,0]}><boxGeometry args={[1.25,.035,.16]}/><meshStandardMaterial color="#5de5ff" emissive="#0879a3" emissiveIntensity={.7}/></mesh></group></group>
}
function Craft({data}){
 const body=useRef();const alt=Number(data?.altitudeM||0);const active=(data?.motorPWM||[]).some(n=>n>0);
 useFrame((state,dt)=>{if(!body.current)return;const y=.8+Math.min(alt,30)*.13;body.current.position.y=THREE.MathUtils.damp(body.current.position.y,y,2.2,dt);body.current.rotation.z=THREE.MathUtils.damp(body.current.rotation.z,active?Math.sin(state.clock.elapsedTime*.5)*.025:0,2,dt)});
 return <group ref={body} position={[0,.8,0]}><mesh castShadow><boxGeometry args={[1.55,.34,1.05]}/><meshStandardMaterial color="#1d3554" metalness={.6} roughness={.3}/></mesh><mesh position={[0,.22,0]}><boxGeometry args={[.75,.16,.62]}/><meshStandardMaterial color="#00b9e7" emissive="#005c82" emissiveIntensity={.5}/></mesh><mesh position={[0,-.22,-.52]} rotation={[.3,0,0]}><sphereGeometry args={[.18,16,16]}/><meshStandardMaterial color="#090f1c" metalness={.8}/></mesh>{[[-1.5,-1.2],[1.5,-1.2],[-1.5,1.2],[1.5,1.2]].map(([x,z],i)=><group key={i}><mesh position={[x/2,-.02,z/2]} rotation={[0,Math.atan2(x,z),0]}><boxGeometry args={[.18,.11,2.4]}/><meshStandardMaterial color="#314760" metalness={.5}/></mesh><group position={[x,.12,z]}><Prop x={0} z={0} active={active} speed={data?.motorRPMEstimated?.[i]||0}/></group></group>)}<pointLight position={[0,.3,0]} color="#23dfff" intensity={1.5} distance={5}/></group>
}
export default function Drone({data}){return <Canvas shadows camera={{position:[7,5,8],fov:43}} dpr={[1,1.7]}><color attach="background" args={['#081423']}/><ambientLight intensity={1.4}/><directionalLight position={[5,9,4]} intensity={2.4} castShadow/><Stars radius={70} depth={35} count={400} factor={2} fade/><Grid args={[100,100]} position={[0,-.08,0]} cellSize={1} sectionSize={5} cellColor="#1b3d58" sectionColor="#2a5b79" fadeDistance={30} infiniteGrid/><mesh rotation={[-Math.PI/2,0,0]} position={[0,-.1,0]} receiveShadow><planeGeometry args={[80,80]}/><shadowMaterial transparent opacity={.22}/></mesh><Craft data={data}/><OrbitControls enablePan={false} minDistance={4} maxDistance={19} maxPolarAngle={Math.PI/2.05}/></Canvas>}
