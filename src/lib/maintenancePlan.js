export function due(date,months,calendar){
 if(!date||!months)return ""
 const [y,m,d]=date.split("-").map(Number)
 const end=new Date(Date.UTC(y,m+Number(months),0))
 if(!calendar)end.setUTCDate(Math.min(d,end.getUTCDate()))
 return end.toISOString().slice(0,10)
}
export function suggestions(a,setup,components){
 const rows=[]
 function add(code,item_name,interval_months,interval_hours,section,applicability_text){
 rows.push({code,item_name,interval_months,interval_hours,source_title:"14 CFR 91."+section,source_url:"https://www.ecfr.gov/current/title-14/section-91."+section,applicability_text,calendar_basis:"calendar_month",category:"inspection",item_type:"inspection",requirement_kind:"regulatory"})
 }
 if(setup.jurisdiction==="us"){
 if(setup.program==="annual"&&!/441|conquest ii/i.test(a.model)){
 add("annual","Annual inspection",12,null,409,"Eligible annual program only; check exceptions under 91.409(c).")
 if(setup.for_hire==="yes")add("100h","100-hour inspection",null,100,409,"Covered passenger or instruction operations. Verify time in service and adjust for any prior extension.")
 }
 if(setup.elt==="yes")add("elt","ELT inspection",12,null,207,"Required ELT only. Battery limits are separate.")
 if(setup.ifr==="yes")add("static","Altimeter, static and altitude reporting tests",24,null,411,"IFR in controlled airspace. Repairs can trigger earlier tests.")
 if(setup.transponder==="yes")add("xpdr","ATC transponder test",24,null,413,"Covered transponders; check installation and repair triggers.")
 }
 for(const c of components){
 const model=c.model.toUpperCase().replace(/[- ]/g,"")
 if(c.component_type!=="engine"||!/^(avco |textron )?lycoming( engines)?$/i.test(c.make.trim())||!/^(I?O|TIO|LIO)(235|320|360|390|540|580)[A-Z0-9]+$/.test(model)||!["screen","filter"].includes(c.oil_system))continue
 const screen=c.oil_system==="screen"
 rows.push({code:"oil:"+c.id,component_id:c.id,item_name:"Oil and "+(screen?"screen":"filter and suction-screen")+" service · "+(c.position||c.model)+" "+c.serial_number,interval_hours:screen||/^TIO540AF1[AB]/.test(model)?25:50,interval_months:4,category:"maintenance",item_type:"service",calendar_basis:"elapsed_month",requirement_kind:"manufacturer",source_title:"Lycoming SB 480F, Table 1",source_url:"https://www.lycoming.com/content/service-bulletin-no-480-f",applicability_text:"Routine service after break-in only. Verify direct drive, filtration, current instructions and earlier triggers including cylinder replacement and severe conditions."})
 }
 return rows
}
