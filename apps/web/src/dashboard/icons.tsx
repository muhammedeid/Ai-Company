const paths={
projects:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
planner:'M3 20h18M5 17h14M5 14 3 5l5 4 4-6 4 6 5-4-2 9Z',
board:'M3 4h7v16H3z M14 4h7v9h-7z',
team:'M3 20v-2a6 5 0 0 1 12 0v2 M9 10a3.5 3.5 0 1 1 0-7 3.5 3.5 0 1 1 0 7 M16 4a3 3 0 0 1 0 6m1 4q4 0 4 6',
approvals:'M5 3h14v18H5z M8 12l3 3 5-6',
settings:'M3 7h4m4 0h10M3 17h10m4 0h4 M7 5h4v4H7z M13 15h4v4h-4z',
lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',
moon:'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
sun:'M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10M12 2v1m0 18v1M2 12h1m18 0h1M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
refresh:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
todo:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18',
doing:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18 M12 7v10l4-5z',
waiting:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18 M10 9v6m4-6v6',
done:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18 M8 12l3 3 5-6'}
export function Icon({name}:{name:keyof typeof paths}){
 return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
export function Mark(){
 return <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#65eed1"/><path d="M6 29 17 9h6L12 29zm11 0 8-15 9 15h-7l-2-4-2 4z" fill="#102a34"/></svg>
}
export function Network(){
 return <svg className="network" viewBox="0 0 420 250" fill="none" aria-hidden="true">
 <path stroke="#66dfc2" strokeDasharray="4 6" d="M84 80H32v117h92m204-127h54v115h-85M210 24v201"/>
 <path stroke="#65eed1" strokeWidth="2" d="M90 75v47h230V75M210 122v67M90 183v-61m230 61v-61"/>
 {[90,320].map((x,i)=><g key={x} transform={'translate('+x+' 66)'}>
 <circle r="39" fill={i?'#bfcafa':'#a3f7de'}/>
 <path d="M-28 26q28-40 56 0a38 38 0 0 1-56 0" fill="#087565"/>
 <circle cy="-5" r="15" fill={i?'#bb734c':'#ffce9d'}/>
 <path d={i?'M-16-5q-5-22 14-18 22-4 18 20L5-13z':'M-16-3q-6-22 16-21 21 2 15 22L5-15z'} fill="#162837"/>
 </g>)}
 <rect x="166" y="78" width="88" height="88" rx="26" fill="#60e8c7" stroke="#163f46" strokeWidth="8"/>
 <path d="m192 122 12 12 24-26" stroke="#12343b" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
 {[90,210,320].map(x=><g key={x}><rect x={x-41} y="179" width="82" height="42" rx="12" fill="#28545a"/><path d={'M'+(x-23)+' 195h46m-46 11h26'} stroke="#84e8cf" strokeWidth="4" strokeLinecap="round"/></g>)}
 </svg>
}
