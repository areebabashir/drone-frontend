import React,{useEffect,useState} from 'react';
import {Activity,Radio,MapPin,BatteryCharging,Thermometer,Wind,ShieldAlert,Satellite,Plane,RefreshCw,Wifi,WifiOff,Target,Database,Navigation} from 'lucide-react';
import {ResponsiveContainer,AreaChart,Area,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts';
import Drone from './Drone.jsx';
const API=(import.meta.env.VITE_API_URL||'http://localhost:5000').replace(/\/$/,'');
const demo={deviceId:'RESCUE-X-ESP32',simulation:true,mode:'IDLE',latitude:33.6844,longitude:73.0479,altitudeM:0,batteryPct:100,waypoint:0,obstacleCm:121,temperatureC:28,humidityPct:65,thermalSimC:25,syntheticDetections:0,lastConfidenceSim:0,motorPWM:[0,0,0,0],motorRPMEstimated:[0,0,0,0]};
function metric(value,unit='',digits=1){return typeof value==='number'?`${value.toFixed(digits)}${unit}`:'—'}
function Card({icon:Icon,label,value,sub}){return <div className="metric"><div className="metric-top"><span>{label}</span><Icon size={17}/></div><strong>{value}</strong><small>{sub}</small></div>}
export default function App(){
 const [data,setData]=useState(null),[history,setHistory]=useState([]),[error,setError]=useState(''),[lastSeen,setLastSeen]=useState(null),[now,setNow]=useState(Date.now()),[mapStyle,setMapStyle]=useState('satellite'),[cameraMode,setCameraMode]=useState('follow');
 useEffect(()=>{
  let active=true,inFlight=false;
  const loadInitial=async()=>{
   try{
    const res=await fetch(`${API}/api/telemetry/history?limit=100`,{cache:'no-store'});
    if(!res.ok)throw new Error('API unavailable');
    const y=await res.json();
    if(!active)return;
    const items=y.items||[],latest=items[items.length-1]||null;
    setHistory(items);setData(latest);setLastSeen(latest?.receivedAt||null);setError('');
   }catch(e){if(active)setError(e.message)}
  };
  const pollLatest=async()=>{
   if(inFlight)return;
   inFlight=true;
   try{
    const res=await fetch(`${API}/api/telemetry/latest`,{cache:'no-store'});
    if(!res.ok)throw new Error('API unavailable');
    const x=await res.json();
    if(!active)return;
    const item=x.item||null;
    setData(item);setLastSeen(item?.receivedAt||null);setError('');
    if(item){
     setHistory(prev=>{
      const last=prev[prev.length-1];
      if(last&&((item._id&&last._id===item._id)||last.receivedAt===item.receivedAt))return prev;
      return [...prev,item].slice(-100);
     });
    }
   }catch(e){if(active)setError(e.message)}
   finally{inFlight=false}
  };
  loadInitial();
  const timer=setInterval(pollLatest,1000),clock=setInterval(()=>setNow(Date.now()),1000);
  return()=>{active=false;clearInterval(timer);clearInterval(clock)}
 },[]);
 const t=data||demo,stale=!lastSeen||now-new Date(lastSeen).getTime()>35000;
 const chart=history.map((x,i)=>({name:new Date(x.receivedAt).toLocaleTimeString(),alt:Number(x.altitudeM||0),battery:Number(x.batteryPct||0),i}));
 const targets=[];let lastCount=0;for(const x of history){if((x.syntheticDetections||0)>lastCount){targets.push(x);lastCount=x.syntheticDetections||0}}
 return <div className="app"><aside className="sidebar"><div className="logo"><div className="logo-mark">✦</div><div><b>RESCUE<span>-X</span></b><small>MISSION COMMAND</small></div></div><div className="nav-label">OPERATIONS</div><div className="nav-item active"><Activity size={17}/> Mission overview</div><div className="nav-item"><Plane size={17}/> 3D digital twin</div><div className="nav-item"><Satellite size={17}/> Live telemetry</div><div className="nav-item"><Target size={17}/> Search & rescue</div><div className="nav-label second">SYSTEM</div><div className="nav-item"><Database size={17}/> MongoDB history</div><div className="sidebar-bottom"><div className="sidebar-signal"><span className={stale?'dot red':'dot'}/> {stale?'AWAITING TELEMETRY':'DEVICE ONLINE'}</div><small>ESP32 · Wokwi simulation</small></div></aside>
 <main><header><div><div className="eyebrow">AUTONOMOUS SYSTEMS / OPERATIONS</div><h1>Mission Control <span>Center</span></h1><p>Live digital twin · Search & rescue telemetry</p></div><div className="header-right"><span className="live"><span className={stale?'dot red':'dot'}/>{stale?'OFFLINE / STALE':'LIVE FEED'}</span><span className="date">{new Date(now).toLocaleString()}</span></div></header>
 {error&&<div className="alert"><ShieldAlert size={18}/> Cannot reach backend: {error}. Check VITE_API_URL, CORS and deployment.</div>}
 {!data&&!error&&<div className="notice">No telemetry in MongoDB yet. Run Wokwi with API_URL and DEVICE_API_TOKEN configured. The 3D model is currently showing idle placeholder values.</div>}
 <section className="stats"><Card icon={Navigation} label="FLIGHT MODE" value={t.mode.replace('_',' ')} sub="Simulated mission state"/><Card icon={Plane} label="ALTITUDE" value={metric(t.altitudeM,' m')} sub="Virtual flight elevation"/><Card icon={BatteryCharging} label="BATTERY" value={metric(t.batteryPct,'%',1)} sub="Estimated capacity"/><Card icon={Target} label="SURVIVORS" value={t.syntheticDetections||0} sub="Synthetic detections"/></section>
 <section className="main-grid"><div className="panel viewer"><div className="panel-title"><div><span className="eyebrow">REAL-TIME VISUALIZATION</span><h2>Drone Digital Twin</h2></div><span className="chip">3D · INTERACTIVE</span></div><div className="canvas"><Drone data={t} history={history} mapStyle={mapStyle} cameraMode={cameraMode}/><div className="map-controls"><button type="button" className={mapStyle==='satellite'?'map-btn active':'map-btn'} onClick={()=>setMapStyle('satellite')}>Satellite</button><button type="button" className={mapStyle==='street'?'map-btn active':'map-btn'} onClick={()=>setMapStyle('street')}>Street Map</button><button type="button" className={mapStyle==='tactical'?'map-btn active':'map-btn'} onClick={()=>setMapStyle('tactical')}>Tactical</button><button type="button" className={cameraMode==='follow'?'map-btn active':'map-btn'} onClick={()=>setCameraMode(m=>m==='follow'?'overview':'follow')}>{cameraMode==='follow'?'Follow Drone':'Map Overview'}</button></div><div className="canvas-label">RESCUE-X / 3D SATELLITE FLIGHT MAP <small>WP {t.waypoint}/11 · {metric(t.latitude,'',5)}, {metric(t.longitude,'',5)} · Drag to orbit</small></div><div className="alt-tag">ALT {metric(t.altitudeM,'m')} · {t.mode.replace('_',' ')}</div></div><div className="viewer-foot"><span><span className="dot"/> TELEMETRY-DRIVEN MODEL</span><span>DEVICE: {t.deviceId}</span></div></div>
 <div className="panel motor-panel"><div className="panel-title"><div><span className="eyebrow">PROPULSION</span><h2>Motor Diagnostics</h2></div><span className="chip">4 MOTORS</span></div><div className="motors">{[0,1,2,3].map(i=><div className="motor" key={i}><div className="motor-top"><span>M{i+1} <small>{i<2?'FRONT':'REAR'} {i%2?'RIGHT':'LEFT'}</small></span><b>{t.motorRPMEstimated?.[i]||0} <small>RPM*</small></b></div><div className="bar"><div style={{width:`${Math.min(100,(t.motorPWM?.[i]||0)/255*100)}%`}}/></div><div className="motor-bottom"><span>PWM {t.motorPWM?.[i]||0}/255</span><span>{(t.motorPWM?.[i]||0)>0?'ACTIVE':'OFF'}</span></div></div>)}</div><div className="motor-note">* RPM is estimated from simulated PWM, not physically measured.</div><div className="mini-grid"><div><Thermometer size={16}/> <span>AMBIENT TEMP</span><b>{metric(t.temperatureC,'°C')}</b></div><div><Wind size={16}/> <span>HUMIDITY</span><b>{metric(t.humidityPct,'%')}</b></div><div><ShieldAlert size={16}/> <span>OBSTACLE</span><b>{metric(t.obstacleCm,' cm')}</b></div><div><Target size={16}/> <span>THERMAL SIM</span><b>{metric(t.thermalSimC,'°C')}</b></div></div></div></section>
 <section className="bottom-grid"><div className="panel chart-panel"><div className="panel-title"><div><span className="eyebrow">MISSION ANALYTICS</span><h2>Altitude & Battery History</h2></div><span className="chip">LAST 100</span></div><div className="chart">{chart.length?<ResponsiveContainer width="100%" height="100%"><AreaChart data={chart}><defs><linearGradient id="alt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#31c9ff" stopOpacity={.3}/><stop offset="100%" stopColor="#31c9ff" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#20364a" strokeDasharray="3 6"/><XAxis dataKey="name" tick={{fill:'#6f8aa3',fontSize:10}} minTickGap={40}/><YAxis tick={{fill:'#6f8aa3',fontSize:11}}/><Tooltip contentStyle={{background:'#0b1b2c',border:'1px solid #29435b',color:'#fff'}}/><Area dataKey="alt" stroke="#34caff" fill="url(#alt)" strokeWidth={2} name="Altitude (m)"/></AreaChart></ResponsiveContainer>:<div className="empty">Waiting for historical telemetry…</div>}</div><div className="chart-caption">Battery: {metric(t.batteryPct,'%')} · Records: {history.length}</div></div>
 <div className="panel gps-panel"><div className="panel-title"><div><span className="eyebrow">GEOLOCATION / SIMULATED</span><h2>Navigation & Rescue</h2></div><MapPin size={19} color="#42d7ff"/></div><div className="gps-grid"><div><span>LATITUDE</span><strong>{metric(t.latitude,'',6)}</strong></div><div><span>LONGITUDE</span><strong>{metric(t.longitude,'',6)}</strong></div><div><span>WAYPOINT</span><strong>{t.waypoint}</strong></div><div><span>CONFIDENCE*</span><strong>{metric((t.lastConfidenceSim||0)*100,'%')}</strong></div></div><div className="divider"/><div className="event-title">MISSION EVENTS</div><div className="events">{targets.length?targets.slice(-4).reverse().map((x,i)=><div className="event" key={x._id||i}><span className="event-icon"><Target size={16}/></span><div><b>Simulated survivor #{x.syntheticDetections}</b><small>WP {x.waypoint} · {metric(x.latitude,'',6)}, {metric(x.longitude,'',6)}</small></div></div>):<div className="empty small">No synthetic detections in recent history.</div>}</div><small className="disclaimer">* Confidence is a predefined simulation value, not a real AI prediction.</small></div></section>
 <footer>RESCUE-X © 2026 · EDUCATIONAL SIMULATOR · NOT A REAL AUTONOMOUS RESCUE VEHICLE <span>Data: {lastSeen?new Date(lastSeen).toLocaleTimeString():'Not received'}</span></footer></main></div>
}
