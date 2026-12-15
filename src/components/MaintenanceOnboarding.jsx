import {useState,useEffect} from "react"
import {supabase as db} from "../supabaseClient"
import {suggestions,due} from "../lib/maintenancePlan"

const empty={component_type:"engine",position:"",make:"",model:"",serial_number:"",oil_system:"unknown"}
async function read(request){
 const {data,error}=await request
 if(error)throw error
 return data
}
export default function MaintenanceOnboarding({aircraft,company,onApproved}){
 const [setup,S]=useState(aircraft.maintenance_setup||{})
 const [parts,P]=useState([]),[rows,R]=useState([]),[events,E]=useState([])
 const [draft,D]=useState(empty),[reviews,V]=useState({}),[msg,M]=useState("")
 const [busy,B]=useState(true),[ready,A]=useState(false)
 const aid=aircraft.id,base={aircraft_id:aid,company_id:company?.id}
 async function refresh(){
 const [parts,rows,events]=await Promise.all(["aircraft_components","maintenance_proposals","aircraft_maintenance_events"].map(t=>read(db.from(t).select("*").eq("aircraft_id",aid))))
 P(parts);R(rows);E(events);V({})
 }
 async function run(fn){
 B(true);M("")
 try{await fn()}catch(e){M(e.message)}finally{B(false)}
 }
 useEffect(()=>{run(refresh)},[aid])
 const matches=suggestions(aircraft,setup,parts)
 const visible=rows.filter(p=>!p.plan_code||matches.some(t=>t.code===p.plan_code&&t.interval_hours==p.interval_hours&&t.item_name===p.item_name)||p.review_status!=="candidate")
 const chosen=visible.filter(p=>p.review_status==="candidate"&&reviews[p.id]?.selected)
 function choice(name,value,options,change){
 return <label key={name}>{name}<select className="input" value={value||""} onChange={e=>change(e.target.value)}><option value="">Choose…</option>{Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 }
 async function build(){
 if(!aircraft.make||!aircraft.model||!aircraft.serial_number)throw Error("Add make, model and serial in Aircraft Management first.")
 if(!setup.jurisdiction||!setup.program)throw Error("Select jurisdiction and inspection program.")
 if(draft.make||draft.model)throw Error("Save your component first.")
 if(setup.program==="annual"&&/441|conquest ii/i.test(aircraft.model))throw Error("Review selected inspection program for this aircraft.")
 await read(db.from("aircraft").update({maintenance_setup:setup}).eq("id",aid).select("id").single())
 const add=matches.filter(t=>!rows.some(p=>p.plan_code===t.code)).map(({code,...t})=>({...base,...t,plan_code:code,interval_type:t.interval_hours?(t.interval_months?"both":"hours"):"months"}))
 if(add.length)await read(db.from("maintenance_proposals").insert(add))
 await refresh();A(true);M(add.length+" new suggestions. Unanswered questions omit associated inspections.")
 }
 async function save(list,action){
 const items=list.map(p=>({id:p.id,...reviews[p.id],action}))
 await read(db.rpc("apply_plan_batch",{aid,items}))
 await refresh();onApproved?.();M("Saved. Review any missing history below.")
 }
 function card(p){
 const ev=events.find(e=>e.id===p.event_id)
 const r=reviews[p.id]||{}
 const edit=p.review_status==="approved"
 const change=(key,v)=>V({...reviews,[p.id]:{date:ev?.last_completed_date||"",tach:ev?.last_completed_tach??"",...r,[key]:v}})
 return <div className="card" key={p.id}>
 <label>{p.review_status==="candidate"&&<input type="checkbox" checked={!!r.selected} onChange={e=>change("selected",e.target.checked)}/>} <strong>{p.item_name}</strong> · {p.review_status}</label>
 <p>{p.category==="ad"?"AD · review separately":p.requirement_kind==="manufacturer"?"Manufacturer guidance":p.requirement_kind==="regulatory"?"Required if applicable":"Custom source"} · {[p.interval_hours&&p.interval_hours+" h",p.interval_months&&p.interval_months+" months"].filter(Boolean).join(" or ")}</p>
 <details><summary>View details</summary>{p.applicability_text} {/^https?:\/\//i.test(p.source_url)&&<a style={{color:"#7dd3fc"}} href={p.source_url} target="_blank" rel="noreferrer">{p.source_title}</a>} {p.review_reason}</details>
 {ev&&<p>{ev.status} · {ev.history_status==="unknown"&&"History needed · "}{ev.due_date} {ev.due_tach!=null&&"Due tach "+ev.due_tach}</p>}
 {edit&&ev?.status==="active"&&<button className="secondary-button" onClick={()=>change("selected",!r.selected)}>Edit history</button>}
 {r.selected&&<>
 <p>Leave unknown history blank. Both limits apply when shown; whichever comes first.</p>
 <div className="form-grid">
 {p.interval_type!=="hours"&&<label>Last completed date<input className="input" type="date" value={r.date||""} onChange={e=>change("date",e.target.value)}/>Next: {due(r.date,p.interval_months,p.calendar_basis==="calendar_month")||"Unknown"}</label>}
 {p.interval_type!=="months"&&<label>Last completed tach<input className="input" type="number" min="0" step="any" value={r.tach??""} onChange={e=>change("tach",e.target.value)}/>Next: {r.tach===""?"Unknown":Number(r.tach)+Number(p.interval_hours)}</label>}
 </div>
 <label><input type="checkbox" checked={!!r.confirmed} onChange={e=>change("confirmed",e.target.checked)}/> I verified source, serial applicability and any aircraft tach basis.</label>
 {edit?<button className="secondary-button" onClick={()=>run(()=>save([p],"history"))}>Update history</button>:<>
 <input className="input" placeholder="Review notes (required for AD or exclusion)" onChange={e=>change("reason",e.target.value)}/>
 <button className="secondary-button" disabled={!r.reason?.trim()} onClick={()=>run(()=>save([p],"reject"))}>Exclude with reason</button></>}
 </>}
 </div>
 }
 return <fieldset disabled={busy||!company?.id} style={{border:0,minWidth:0}}>
 <h3>Build my maintenance plan · {aircraft.tail_number}</h3>
 <p>{aircraft.make} {aircraft.model} · S/N {aircraft.serial_number||"needed"}</p>
 <div className="form-grid">{Object.entries({jurisdiction:"Jurisdiction",program:"Inspection program",ifr:"IFR in controlled airspace?",elt:"Required ELT?",transponder:"ATC transponder used?",for_hire:"Covered passenger for hire or paid instruction with aircraft provided?"}).map(([k,n])=>choice(n,setup[k],k==="jurisdiction"?{us:"United States",other:"Other"}:k==="program"?{annual:"Eligible Part 91 annual",progressive:"Progressive","91_409f":"91.409(f)",other:"Other / approved program"}:{yes:"Yes",no:"No",unknown:"Not sure"},v=>{S({...setup,[k]:v});A(false);V({})}))}</div>
 {parts.map(c=><p key={c.id}>{c.position} {c.make} {c.model} · {c.serial_number} · {matches.some(t=>t.component_id===c.id)?"Oil template available":"No component template"} <button className="secondary-button" onClick={()=>D(c)}>Edit</button></p>)}
 <details open={!!draft.id}><summary>Add or edit installed equipment</summary>
 <div className="form-grid">{choice("Type",draft.component_type,{engine:"Engine",propeller:"Propeller",appliance:"Equipment / Avionics",stc:"STC"},v=>D({...draft,component_type:v}))}
 {["position","make","model","serial_number"].map(k=><input className="input" key={k} placeholder={k.replace("_"," ")} value={draft[k]} onChange={e=>D({...draft,[k]:e.target.value})}/>)}
 {draft.component_type==="engine"&&choice("Oil system",draft.oil_system,{filter:"Full-flow filter",screen:"Pressure screen",unknown:"Unknown"},v=>D({...draft,oil_system:v}))}</div>
 <button className="secondary-button" disabled={!draft.make.trim()||!draft.model.trim()} onClick={()=>run(async()=>{
 const t=db.from("aircraft_components")
 await read(draft.id?t.update({...draft,...base}).eq("id",draft.id):t.insert({...draft,...base}))
 D(empty);A(false);await refresh()
 })}>Save component</button><button onClick={()=>D(empty)}>Cancel</button></details>
 <p>Starter coverage: FAA periodic inspections and selected Lycoming oil services. No automatic AD, Continental, propeller or airframe manual search. Verify your program and existing events before adding items.</p>
 <button className="primary-button" onClick={()=>run(build)}>Build suggested checklist</button>
 <p role="status">{msg}</p>
 {ready&&visible.filter(p=>p.review_status==="candidate").map(card)}
 {ready&&<button className="primary-button" disabled={!chosen.length} onClick={()=>run(()=>save(chosen,"save"))}>Save maintenance plan ({chosen.length})</button>}
 <details><summary>Add a custom recurring service or AD</summary>
 <form onSubmit={e=>{
 e.preventDefault()
 const form=e.currentTarget,f=Object.fromEntries(new FormData(form))
 run(async()=>{
 if(!f.interval_hours&&!f.interval_months)throw Error("Enter a verified interval.")
 if(!/^https?:\/\//i.test(f.source_url))throw Error("Enter a source URL.")
 await read(db.from("maintenance_proposals").insert({...base,...f,component_id:f.component_id||null,item_type:f.category==="ad"?"compliance":"service",interval_hours:f.interval_hours||null,interval_months:f.interval_months||null,interval_type:f.interval_hours?(f.interval_months?"both":"hours"):"months"}))
 form.reset();await refresh();M("Added for review. Build checklist to review.")
 })
 }}>
 <select className="input" name="component_id"><option value="">Airframe</option>{parts.map(c=><option key={c.id} value={c.id}>{c.position} {c.model}</option>)}</select>
 <select className="input" name="category"><option value="maintenance">Service</option><option value="ad">AD candidate</option></select>
 {["item_name","source_title","source_url","applicability_text","interval_hours","interval_months"].map(k=><input key={k} className="input" name={k} placeholder={k.replace("_"," ")} required={!k.startsWith("interval")} type={k.startsWith("interval")?"number":"text"} min="0.1" step={k==="interval_months"?"any":"any"}/>)}
 <select className="input" name="calendar_basis"><option value="elapsed_month">Elapsed months</option><option value="calendar_month">End of calendar month</option></select>
 <button className="secondary-button">Add candidate</button></form></details>
 <h4>Saved plan and exclusions</h4>{visible.filter(p=>p.review_status!=="candidate").map(card)}
 </fieldset>
}
