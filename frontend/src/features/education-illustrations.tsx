import type { Language } from "../lib/i18n";
import { IllustrationFrame, Earth, Sun, Rock, Satellite, OrbitPath, Vector, Text, LocalText, Dot, Flow, color } from "./illustration-symbols";

function Disc({x=120,y=67,r=28,fill="#9ca3af",bands=false,ring=false}: {x?:number;y?:number;r?:number;fill?:string;bands?:boolean;ring?:boolean}) {
  return <g transform={`translate(${x} ${y}) scale(${r/28})`}>
    {ring&&<ellipse rx="47" ry="12" transform="rotate(-19)" fill="none" stroke="#a8a095" strokeWidth="5" opacity=".8"/>}
    <circle r="28" fill={fill} stroke="#b6c1cc" strokeWidth=".7"/>
    {bands&&<g fill="none" stroke="#e8d1ad" opacity=".55"><path d="M-21 -18Q0 -11 21 -18M-27 -6Q0 1 27 -6M-27 8Q0 15 27 8M-18 20Q0 24 18 20" strokeWidth="5"/></g>}
    <path d="M0 -28A28 28 0 0 1 0 28C18 10 18 -10 0 -28Z" fill="#06101c" opacity=".25"/>
    {ring&&<path d="M-44 12Q0 24 44 -16" fill="none" stroke="#beb5a4" strokeWidth="4"/>}
  </g>;
}

function Belt({outer=false}: {outer?:boolean}) {
  return <g><Sun r={13}/>{[25,42,66,92].map(r=><OrbitPath key={r} rx={r} ry={r*.52} angle={0} stroke={color.muted}/>)}
    {Array.from({length:36},(_,i)=>{const a=i*2.39996; const r=(outer?83:52)+(i%4)*3;return <Dot key={i} x={120+Math.cos(a)*r} y={67+Math.sin(a)*r*.52} r={1.2} fill="#b1a99c"/>;})}
    <Disc x={162} y={67} r={5} fill="#c87953"/><Disc x={212} y={67} r={10} fill="#bba17b" bands/>
  </g>;
}

const illustrations = {
  "basics-neo": <><Sun x={83} r={13}/><OrbitPath x={83} rx={56} ry={28}/><OrbitPath x={135} rx={87} ry={26} angle={-30} stroke={color.gold}/><Earth x={139} y={50} r={10}/><Rock x={173} y={41} r={9}/></>,
  "basics-ld": <><Earth x={58} r={27}/><Disc x={183} r={10}/><Vector x1={88} y1={67} x2={169} y2={67} both/><Text x={129} y={56}>1 LD</Text></>,
  "basics-close-approach": <><Earth r={25}/><path d="M20 28Q120 9 218 31" fill="none" stroke={color.cyan}/><Rock x={121} y={20} r={8}/><Vector x1={120} y1={29} x2={120} y2={40} both/><Dot x={120} y={20}/></>,
  "basics-neows": <><g fill="#132f40" stroke={color.cyan}>{[35,57,79].map(y=><g key={y}><rect x="25" y={y} width="85" height="20" rx="4"/><circle cx="36" cy={y+10} r="2"/><path d={`M45 ${y+10}h48`}/></g>)}</g><Vector x1={115} y1={67} x2={145} y2={67}/><Rock x={182} r={20}/><Text x={70} y={115}>API / JSON</Text></>,
  "risk-pha": <><Earth x={78} y={76} r={20}/><OrbitPath x={78} y={76} rx={54} ry={31} stroke={color.muted}/><OrbitPath x={131} y={53} rx={80} ry={22} stroke={color.gold}/><Rock x={180} y={31} r={14}/><Vector x1={166} y1={12} x2={194} y2={12} both/><Text x={180} y={65}>H / MOID</Text></>,
  "risk-alert": <><path d="M120 25c-18 0-23 14-23 32v9l-10 15h66l-10-15v-9c0-18-5-32-23-32Z" fill="#542d35" stroke={color.red} strokeWidth="2"/><circle cx="120" cy="90" r="5" fill={color.red}/><g className="edu-pulse" fill="none" stroke={color.red}><circle cx="120" cy="60" r="44"/><circle cx="120" cy="60" r="52" opacity=".5"/></g></>,
  "risk-radar-rings": <><g fill="none" stroke={color.muted}>{[18,34,50].map(r=><circle key={r} cx="120" cy="67" r={r}/>)}</g><path d="M120 67 154 30" stroke={color.cyan}/><path d="M120 67 170 67A50 50 0 0 0 154 30Z" fill="#164e63" opacity=".45"/><Earth r={10}/><Dot x={149} y={43}/><Dot x={90} y={84} fill={color.gold}/></>,
  "risk-risk-reading": <>{[45,120,195].map((x,i)=><rect key={x} x={x-30} y="35" width="60" height="58" rx="7" stroke="#334d5e" fill="#10212a"/>)}<Vector x1={29} y1={64} x2={61} y2={64} both/><Vector x1={101} y1={75} x2={139} y2={51}/><Rock x={195} y={64} r={17}/><Text x={45} y={105}>d</Text><Text x={120} y={105}>v</Text><Text x={195} y={105}>D</Text></>,
  "measurements-ld": <><Earth x={40} y={49} r={20}/><Disc x={200} y={49} r={6}/><path d="M40 75v20M200 65v30" stroke={color.muted}/><Vector x1={40} y1={88} x2={200} y2={88} both/><Text y={82}>384 400 km</Text></>,
  "measurements-au": <><Sun x={38} y={57} r={25}/><Earth x={198} y={57} r={12}/><Vector x1={38} y1={96} x2={198} y2={96} both/><Text x={118} y={89}>1 AU</Text></>,
  "measurements-light-year": <><Sun x={29} r={12}/><path d="M45 67H215" stroke={color.muted} strokeDasharray="4 5"/><g className="edu-flow"><Dot x={65} y={67} fill={color.gold}/><path d="m55 67 10-7 10 7-10 7Z" fill={color.gold}/></g><LocalText x={120} y={90} en="c × 1 yr" pl="c × 1 rok"/></>,
  "measurements-relative-velocity": <><Earth x={65} y={85} r={15}/><Rock x={152} y={42} r={14}/><Vector x1={65} y1={65} x2={121} y2={65}/><Vector x1={152} y1={22} x2={197} y2={22}/><Text x={95} y={55}>v₁</Text><Text x={180} y={15}>v₂</Text><Text y={107}>Δv = v₂ − v₁</Text></>,
  "measurements-diameter": <><Rock r={34}/><Vector x1={86} y1={104} x2={154} y2={104} both/><path d="M86 68v42M154 68v42" stroke={color.muted} strokeDasharray="3 3"/><Text y={96}>D</Text></>,
  "measurements-absolute-magnitude": <><Sun x={26} r={12}/><Disc x={105} y={42} r={16} fill="#d0d5da"/><Disc x={105} y={94} r={16} fill="#465464"/><path d="M42 67 88 42M42 67 88 94M122 42 204 67M122 94 204 67" stroke={color.muted} strokeDasharray="3 3"/><Dot x={204} y={67}/><Text x={166} y={30}>H₁</Text><Text x={166} y={101}>H₂</Text></>,
  "measurements-miss-distance": <><Earth x={103} y={87} r={20}/><path d="M21 33H217" stroke={color.cyan}/><Rock x={157} y={33} r={10}/><Vector x1={103} y1={33} x2={103} y2={87} both dash/><path d="M103 42h9v-9" fill="none" stroke={color.cyan}/><Text x={122} y={57}>d min</Text></>,
  "measurements-orbital-period": <><Earth r={18}/><circle cx="120" cy="67" r="45" fill="none" stroke={color.cyan}/><g className="edu-orbit"><Satellite x={165} y={67} s={.35}/></g><Text y={71}>T</Text><Text x={180} y={112}>360°</Text></>,
  "measurements-eccentricity": <><OrbitPath rx={47} ry={47} angle={0} stroke={color.muted} dash/><OrbitPath rx={87} ry={36} angle={0}/><Dot x={41} y={67} fill={color.gold}/><Dot x={199} y={67} fill={color.gold}/><Text y={115}>e = 0 / e &gt; 0</Text></>,
  "measurements-inclination": <><Earth r={19}/><OrbitPath angle={0} rx={85} ry={17} stroke={color.muted}/><OrbitPath angle={-42} rx={75} ry={21}/><path d="M120 67H196M120 67 176 16M150 67A30 30 0 0 0 142 47" fill="none" stroke={color.gold}/><Text x={160} y={55}>i</Text></>,
  "measurements-albedo": <><Sun x={30} r={13}/><Rock x={145} r={26}/><Vector x1={50} y1={59} x2={112} y2={59}/><Vector x1={130} y1={41} x2={91} y2={12}/><Vector x1={146} y1={38} x2={175} y2={12}/><Text x={182} y={100}>A</Text></>,
  "measurements-estimated-range": <><Rock x={120} y={43} r={22}/><path d="M37 81H203M37 73v16M203 73v16" stroke={color.cyan} strokeWidth="2"/><rect x="68" y="76" width="104" height="10" rx="5" fill="#23536a"/><Dot x={120} y={81}/><Text x={38} y={104}>min</Text><Text x={202} y={104}>max</Text></>,
  "asteroids-asteroid": <><OrbitPath rx={45} ry={45} angle={0} stroke={color.muted} dash/><Rock r={35} spin/></>,
  "asteroids-belt": <Belt/>,
  "asteroids-composition": <><Rock x={45} y={60} r={22}/><Rock x={120} y={60} r={22} kind="carbon"/><Rock x={195} y={60} r={22} kind="metal"/><Text x={45} y={98}>S</Text><Text x={120} y={98}>C</Text><Text x={195} y={98}>M</Text></>,
  "asteroids-metal-rich": <><Rock x={87} r={35} kind="metal"/><path d="M132 45H202M132 67H202M132 89H202" stroke={color.muted}/><Text x={168} y={39}>Fe / Ni</Text><Text x={168} y={84}>Psyche?</Text></>,
  "asteroids-rubble-piles": <><g transform="translate(120 67)">{[[-20,-15,21],[14,-22,17],[24,12,22],[-13,21,24],[0,0,20]].map(([x,y,r])=><Rock key={x} x={x} y={y} r={r}/>)}</g><OrbitPath rx={56} ry={53} angle={0} dash stroke={color.muted}/></>,
  "asteroids-ceres": <><Rock x={98} r={41} kind="ceres"/><path d="M109 51 149 29h56" fill="none" stroke={color.cyan}/><Text x={177} y={23}>Occator</Text></>,
  "asteroids-vesta": <><Rock x={94} r={40} kind="vesta"/><path d="M95 89 153 103h62" fill="none" stroke={color.cyan}/><Text x={183} y={97}>Rheasilvia</Text></>,
  "asteroids-apophis": <><Earth x={104} y={84} r={27}/><path d="M15 28Q103 6 225 48" fill="none" stroke={color.cyan} strokeDasharray="5 3"/><Rock x={168} y={29} r={13}/><Text x={167} y={61}>2029</Text></>,
  "asteroids-bennu": <><Rock x={89} r={37} kind="bennu"/><Satellite x={176} y={42} s={.65} angle={-20}/><path d="M169 57 115 79" stroke={color.cyan} strokeDasharray="3 3"/><Text x={173} y={96}>OSIRIS-REx</Text></>,
  "asteroids-chelyabinsk": <><path d="M0 130Q120 55 240 130" fill="#17344c" stroke="#5795b3"/><path d="M30 20 153 73 125 48Z" fill="#f3a347" opacity=".55"/><g className="edu-pulse"><circle cx="149" cy="68" r="13" fill="#f7c778"/><circle cx="149" cy="68" r="22" fill="none" stroke={color.gold}/></g></>,
  "asteroids-meteorite": <><path d="M0 105 55 91 96 101 145 89 240 110V135H0Z" fill="#273447"/><Rock x={129} y={82} r={13}/><path d="M129 16v43" stroke={color.gold} strokeDasharray="5 4"/><path d="M103 97Q128 113 158 97" fill="none" stroke="#a3a8b1"/></>,
  "asteroids-tracking": <><g transform="translate(45 81) rotate(-35)"><path d="M-18 12H18L10 5H-10Z" fill="#4a6478"/><rect x="-7" y="-25" width="14" height="32" fill="#8da5b5"/><path d="M-13 -25H13" stroke={color.cyan} strokeWidth="5"/></g><path d="M64 61 197 30M64 61 173 79" stroke={color.cyan} strokeDasharray="4 4"/><Rock x={186} y={51} r={13}/><Dot x={170} y={28}/><Dot x={200} y={70}/></>,
  "solarSystem-sun": <><Sun r={36}/><g stroke={color.gold} opacity=".7">{Array.from({length:12},(_,i)=><path key={i} d="M120 22V12" transform={`rotate(${i*30} 120 67)`}/>)}</g></>,
  "solarSystem-mercury": <><Disc r={34} fill="#8c8d89"/>{[[105,47,7],[135,69,11],[110,89,6],[133,42,4]].map(([x,y,r])=><circle key={x+","+y} cx={x} cy={y} r={r} fill="#4e565d" stroke="#adb0aa" strokeWidth=".7"/>)}</>,
  "solarSystem-venus": <><Disc r={36} fill="#c39b61" bands/><path d="M89 53Q110 36 148 47M87 72Q111 86 149 70" fill="none" stroke="#e2bb82" strokeWidth="3" opacity=".7"/></>,
  "solarSystem-earth": <><Earth r={38}/><path d="M90 110 150 24" stroke={color.blue} strokeDasharray="4 4"/><OrbitPath rx={45} ry={15} angle={-20} stroke={color.muted}/></>,
  "solarSystem-moon": <><Disc x={90} r={34} fill="#9cabb8"/><circle cx="78" cy="59" r="9" fill="#586b7a"/><circle cx="101" cy="80" r="12" fill="#647585"/><path d="M161 44A23 23 0 1 0 161 90A15 23 0 0 1 161 44" fill="#a3b3bd"/></>,
  "solarSystem-mars": <><Disc r={35} fill="#b9603b"/><path d="M89 69 102 62 110 68 123 61 147 67" fill="none" stroke="#713e35" strokeWidth="4"/><path d="M105 34Q120 25 134 34" stroke="#e7d5c9" strokeWidth="6"/></>,
  "solarSystem-belt": <><Belt/><Text x={162} y={56}>Mars</Text><LocalText x={208} y={91} en="Jupiter" pl="Jowisz"/></>,
  "solarSystem-jupiter": <><Disc r={41} fill="#b99772" bands/><ellipse cx="136" cy="81" rx="15" ry="7" fill="#a65343" stroke="#cb8e6e"/></>,
  "solarSystem-saturn": <Disc r={34} fill="#c3ab80" bands ring/>,
  "solarSystem-uranus": <><g transform="rotate(74 120 67)"><Disc r={34} fill="#75b9bc" ring/></g><path d="M68 81 172 53" stroke={color.muted} strokeDasharray="4 4"/></>,
  "solarSystem-neptune": <><Disc r={35} fill="#3c70a9"/><ellipse cx="133" cy="69" rx="13" ry="7" fill="#234673"/><path d="M88 53Q118 44 149 54M92 83Q117 91 148 80" fill="none" stroke="#97bee0" opacity=".7"/></>,
  "solarSystem-dwarf-planets": <><Rock x={45} y={61} r={21} kind="ceres"/><Disc x={120} y={61} r={26} fill="#ac968a"/><Disc x={192} y={61} r={20} fill="#a5aebc"/><Text x={45} y={103}>Ceres</Text><LocalText x={120} y={103} en="Pluto" pl="Pluton"/><Text x={192} y={103}>Eris</Text></>,
  "solarSystem-kuiper-belt": <><Belt outer/><OrbitPath rx={101} ry={55} angle={0} stroke={color.cyan} dash/><Text x={201} y={114}>KBO</Text></>,
  "spaceObjects-asteroid": <><path d="M20 101Q110 22 219 30" fill="none" stroke={color.muted} strokeDasharray="4 4"/><Rock x={139} y={51} r={25} spin/><Vector x1={163} y1={42} x2={206} y2={30}/></>,
  "spaceObjects-comet": <><path d="M24 96Q106 42 174 44 102 65 24 96Z" fill="#4297b3" opacity=".3"/><path d="M25 79Q110 42 174 44" stroke="#7ee2ef" fill="none"/><Rock x={176} y={45} r={12} kind="carbon"/><circle cx="176" cy="45" r="19" fill="none" stroke="#70d9e8" opacity=".4"/><Sun x={222} y={20} r={10}/></>,
  "spaceObjects-meteoroid": <><path d="M30 98 155 45" stroke={color.muted} strokeDasharray="5 5"/><Rock x={155} y={45} r={8}/><Vector x1={165} y1={40} x2={207} y2={23}/></>,
  "spaceObjects-dwarf-planet": <><Disc r={32} fill="#a28d83"/><path d="M107 53q12-14 23 0 13 0 5 17l-15 13-14-15q-6-8 1-15" fill="#d0b9a2"/><OrbitPath rx={78} ry={48} angle={-15} stroke={color.muted} dash/></>,
  "spaceObjects-black-hole": <><ellipse cx="120" cy="67" rx="67" ry="20" transform="rotate(-15 120 67)" fill="none" stroke="#ab7bc8" strokeWidth="8" opacity=".6"/><ellipse cx="120" cy="67" rx="36" ry="36" fill="#05070c" stroke="#f6bf7c" strokeWidth="2"/><path d="M55 84Q120 102 184 50" fill="none" stroke="#f8a657" strokeWidth="4"/></>,
  "spaceObjects-gas-giant": <><Disc x={101} r={40} fill="#bda37f" bands/><path d="M101 27A40 40 0 0 1 101 107L101 67Z" fill="#524558"/><path d="M101 42A25 25 0 0 1 101 92L101 67Z" fill="#b98553"/><path d="M101 55A12 12 0 0 1 101 79L101 67Z" fill="#e1c48b"/><path d="M132 47h57M128 66h61M110 76l50 23h29" stroke={color.muted}/></>,
  "spaceObjects-star": <><Sun r={26}/><circle cx="120" cy="67" r="13" fill="#fff1ba"/><g stroke={color.gold}>{[0,60,120,180,240,300].map(a=><path key={a} d="M120 35q-12-10 0-19" transform={`rotate(${a} 120 67)`} fill="none"/>)}</g></>,
  "spaceObjects-moon": <><Disc x={99} y={67} r={30} fill="#7e8ba6"/><OrbitPath x={99} rx={75} ry={36} angle={-20}/><Disc x={166} y={39} r={11}/><path d="M99 67 166 39" stroke={color.muted} strokeDasharray="3 4"/></>,
  "spaceObjects-nebula": <><g fill="none" strokeWidth="13" strokeLinecap="round" opacity=".34"><path d="M40 93Q80 13 125 68T204 39" stroke="#a38de4"/><path d="M38 52Q91 100 137 37T201 90" stroke="#45a9ba"/></g>{[61,92,122,152,180].map((x,i)=><Dot key={x} x={x} y={35+i*16%70} r={2} fill="#dbeafe"/>)}</>,
  "spaceObjects-galaxy": <><g transform="translate(120 67) rotate(-18) scale(1 .55)" fill="none" stroke="#9bb6de">{[0,120,240].map(a=><path key={a} d="M0 0Q35-35 65-10T20 83Q-67 88-86 10" transform={`rotate(${a})`} strokeWidth="5" opacity=".55"/>)}</g><Dot x={120} y={67} r={6} fill="#f7d8a5"/></>,
  "spaceObjects-pulsar": <><path d="M109 56 56 8 122 48ZM132 78 184 126 119 86Z" fill="#9e8ce8" opacity=".55"/><Disc r={15} fill="#9ca5e2"/><OrbitPath rx={37} ry={13} angle={-32} stroke={color.violet}/><path d="M120 20v94" stroke={color.muted} strokeDasharray="3 3"/></>,
  "spaceObjects-quasar": <><path d="M113 57 100 5 140 5 127 57M113 77 100 129 140 129 127 77" fill="#8bbaf0" opacity=".5"/><ellipse cx="120" cy="67" rx="61" ry="15" fill="#ac7e54" stroke={color.gold}/><ellipse cx="120" cy="67" rx="23" ry="7" fill="#101321"/><Dot x={120} y={67} r={5} fill="#fde68a"/></>,
  "spaceObjects-dark-matter": <><ellipse cx="120" cy="67" rx="80" ry="42" stroke={color.violet} strokeDasharray="4 4" fill="#8b75bd" fillOpacity=".08"/><ellipse cx="120" cy="67" rx="29" ry="12" fill="#a9b5ce"/><path d="M27 29Q120 3 213 30M27 105Q120 133 213 105" fill="none" stroke={color.violet}/><Text y={71} fill="#243044">?</Text></>,
  "topic-neo": <><Sun x={55} r={12}/><OrbitPath x={55} rx={40} ry={29} stroke={color.muted}/><Earth x={95} r={11}/><path d="M20 108Q131 7 221 66" fill="none" stroke={color.cyan}/><Rock x={168} y={42} r={10}/><Text x={159} y={77}>NEO</Text></>,
  "topic-pha": <><Earth x={85} y={77} r={18}/><Rock x={169} y={36} r={14}/><path d="M18 45Q121 11 219 45" fill="none" stroke={color.gold}/><Vector x1={85} y1={45} x2={85} y2={76} both/><Text x={153} y={91}>MOID / H</Text></>,
  "topic-constellations": <><Earth r={26}/><OrbitPath rx={75} ry={31} angle={-35}/><OrbitPath rx={75} ry={31} angle={35} stroke={color.blue}/><Satellite x={59} y={91} s={.43}/><Satellite x={180} y={91} s={.43}/><Satellite x={179} y={39} s={.43}/><Satellite x={65} y={36} s={.43}/></>,
  "topic-debris": <><Earth r={23}/><OrbitPath rx={81} ry={39} angle={-20} stroke={color.muted}/><Satellite x={184} y={33} s={.48} angle={32}/><g fill="#a4b2c0">{[[44,56],[70,92],[160,103],[191,63],[113,20],[157,30]].map(([x,y])=><path key={x} d={`M${x} ${y}l7 3-4 5-6-3Z`}/>)}</g><rect x="48" y="44" width="23" height="9" rx="3" transform="rotate(35 48 44)" fill="#788c9a"/></>,
  "topic-conjunction": <><path d="M19 97Q120 15 221 49M19 29Q120 113 221 60" fill="none" stroke={color.cyan}/><circle cx="127" cy="62" r="19" fill="none" stroke={color.gold} strokeDasharray="4 3"/><Satellite x={97} y={50} s={.4} angle={30}/><Satellite x={153} y={74} s={.4} angle={-20}/><Text x={127} y={100}>TCA</Text></>,
  "topic-ssa": <><Earth x={120} y={77} r={25}/><OrbitPath x={120} y={77} rx={78} ry={31}/><path d="M108 54 43 15M108 54 186 14" stroke={color.cyan} strokeDasharray="4 4"/><g className="edu-pulse"><Dot x={43} y={15}/><Dot x={186} y={14}/><Dot x={194} y={62}/></g><Satellite x={194} y={62} s={.32}/></>,
  "topic-regimes": <><Earth x={80} r={15}/><OrbitPath x={80} rx={26} ry={21} angle={0}/><OrbitPath x={80} rx={46} ry={35} angle={0} stroke={color.blue}/><OrbitPath x={80} rx={66} ry={12} angle={0} stroke={color.gold}/><OrbitPath x={128} rx={91} ry={37} angle={-18} stroke={color.violet}/><Text x={54} y={40}>LEO</Text><Text x={108} y={28}>MEO</Text><Text x={147} y={80}>GEO</Text><Text x={205} y={26}>HEO</Text></>,
  "topic-elements": <><Earth x={75} r={15}/><OrbitPath x={123} rx={77} ry={36} angle={0}/><Vector x1={123} y1={67} x2={200} y2={67} both/><Dot x={46} y={67} fill={color.gold}/><Dot x={200} y={67} fill={color.gold}/><Text x={46} y={95}>rₚ</Text><Text x={200} y={95}>rₐ</Text><Text x={160} y={59}>a</Text></>,
  "topic-sgp4": <><Earth r={17}/><OrbitPath rx={83} ry={35} angle={-10}/>{[[41,77],[83,34],[162,32],[202,57]].map(([x,y],i)=><g key={x}><Dot x={x} y={y}/><Text x={x} y={y-10}>t{i}</Text></g>)}<Text y={115}>TLE → SGP4</Text></>,
  "topic-drag": <><path d="M15 129Q120 3 225 129" fill="#19384e" stroke={color.blue}/><path d="M3 128Q120-25 237 128" fill="none" stroke="#42769a" strokeDasharray="3 3"/><Satellite x={137} y={48} s={.65}/><Vector x1={156} y1={29} x2={210} y2={29}/><Vector x1={118} y1={29} x2={65} y2={29}/><Text x={183} y={19}>v</Text><Text x={88} y={19}>Fᴅ</Text></>,
  "topic-flare": <><Sun x={58} r={38}/><path d="M79 40Q120 5 94 65M89 49Q114 25 99 72" fill="none" stroke={color.gold} strokeWidth="2"/><g className="edu-pulse" stroke={color.gold}><path d="M105 61H218M104 61 206 25M104 61 206 95" strokeDasharray="3 5"/><circle cx="94" cy="58" r="5" fill="#fff2b0"/></g><LocalText x={174} y={112} en="X-ray" pl="Prom. X"/></>,
  "topic-cme": <><Sun x={48} r={35}/><g className="edu-cme" fill="none" stroke="#e8a05b" strokeWidth="2"><path d="M81 43Q195-5 192 67Q196 134 81 88" fill="#af6b38" fillOpacity=".18"/><path d="M83 47Q166 15 166 67Q166 111 83 84M87 55Q137 39 139 67Q136 92 87 78"/></g><Vector x1={153} y1={67} x2={220} y2={67}/></>,
  "topic-wind": <><Sun x={31} r={23}/><Flow x={58} y={40} width={110} rows={3}/><Earth x={201} r={20}/></>,
  "topic-geomagnetic": <><Flow x={15} y={30} width={51} rows={3}/><Earth x={97} r={23}/><g fill="none" stroke={color.green}>{[0,1,2].map(i=><path key={i} d={`M${97-i*3} ${39-i*7}C${18-i*5} ${5-i*3} 36 125 ${97-i*3} ${96+i*7}C175 ${115+i*4} 200 ${95+i*2} 224 87M97 ${39-i*7}Q183 ${25-i*4} 224 47`} opacity={.8-i*.15}/>)}</g><Text x={189} y={110}>Kp</Text></>,
  "topic-noaa-scales": <>{["R","S","G"].map((letter,i)=><g key={letter}><Text x={25} y={38+i*32}>{letter}</Text>{[1,2,3,4,5].map((level,j)=><g key={level}><rect x={45+j*34} y={24+i*32} width="29" height="20" rx="3" fill={["#294c58","#346375","#786b3e","#ab673a","#9c4450"][j]}/><Text x={59+j*34} y={38+i*32} fill="#e0e9f1">{level}</Text></g>)}</g>)}</>,
  "topic-aurora": <><Earth r={39}/><g className="edu-aurora" transform="rotate(-12 120 67)"><ellipse cx="120" cy="46" rx="32" ry="14" fill="none" stroke="#5eead4" strokeWidth="4" opacity=".55"/><path d="M89 46Q98 25 108 41T129 39T151 46" fill="none" stroke="#9ceec7" strokeWidth="2"/><path d="M89 48Q104 56 120 53T151 48" fill="none" stroke="#76e5bf" strokeWidth="3"/></g><Vector x1={160} y1={13} x2={146} y2={32}/><Vector x1={82} y1={13} x2={95} y2={32}/></>,
};

export type IllustrationId = keyof typeof illustrations;

export function EducationIllustration({id,label,lang}: {id:IllustrationId;label:string;lang:Language}) {
  return <IllustrationFrame id={id} label={label} lang={lang}>{illustrations[id]}</IllustrationFrame>;
}
