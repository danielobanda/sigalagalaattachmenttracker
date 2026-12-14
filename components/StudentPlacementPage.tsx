"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {Building2,CalendarDays,MapPin,ShieldCheck} from "lucide-react";

type Row=Record<string,any>;
function threeMonthEnd(start:string){
 if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(start)) return "";
 const [year,month,day]=start.split("-").map(Number);
 const targetLastDay=new Date(Date.UTC(year,month+3,0)).getUTCDate();
 const target=Date.UTC(year,month-1+3,Math.min(day,targetLastDay));
 return new Date(target-86400000).toISOString().slice(0,10);
}
export function StudentPlacementPage(){
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [student,setStudent]=useState<Row|null>(null),[placement,setPlacement]=useState<Row|null>(null),[verified,setVerified]=useState(false);
 const [company,setCompany]=useState(""),[location,setLocation]=useState(""),[supervisor,setSupervisor]=useState(""),[phone,setPhone]=useState(""),[startDate,setStartDate]=useState(""),[endDate,setEndDate]=useState("");
 async function load(){
  setLoading(true); const db=createClient(); const {data:auth}=await db.auth.getUser();
  if(!auth.user){setNotice("Please sign in again.");setLoading(false);return}
  const {data:st,error}=await db.from("students").select("id,full_name,admission_number,course").eq("profile_id",auth.user.id).maybeSingle();
  if(error||!st){setNotice("Your student register record is not linked. Contact the Registrar.");setLoading(false);return}
  setStudent(st);
  const {data:pl}=await db.from("placements").select("*,organizations(name,physical_address)").eq("student_id",st.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
  setPlacement(pl||null);
  if(pl){setCompany(pl.organizations?.name||"");setLocation(pl.organizations?.physical_address||"");setStartDate(pl.start_date||"");setEndDate(pl.end_date||"");
   const {data:conf}=await db.from("student_placement_confirmations").select("*").eq("student_id",st.id).eq("placement_id",pl.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
   setSupervisor(conf?.company_contact_name||"");setPhone(conf?.company_contact_phone||"");setVerified(!!conf?.institution_verified_at);
  } else {setCompany("");setLocation("");setSupervisor("");setPhone("");setStartDate("");setEndDate("");setVerified(false)}
  setLoading(false);
 }
 useEffect(()=>{void load()},[]);
 async function submit(){
  if(!company.trim()||!location.trim()||!supervisor.trim()||!phone.trim()||!startDate||!endDate){setNotice("Complete all required placement and supervisor fields.");return}
  if(!threeMonthEnd(startDate)){setNotice("Choose a valid attachment start date.");return}
  setBusy(true);setNotice("");
  try{const response=await fetch("/api/student/placement-submission",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({company,companyLocation:location,supervisor,supervisorPhone:phone,startDate,endDate})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||"Placement submission failed.");
   setNotice("Placement submitted. It will remain pending until the Attachment Office (ILO) verifies it.");await load();
  }catch(e:any){setNotice(e.message||"Could not submit placement.")}finally{setBusy(false)}
 }
 if(loading)return <div className="loading">Loading your placement details…</div>;
 return <div className="studentPlacementPage">
  <div className="pageHeading"><div><h1>Attachment Placement</h1><p>Record the workplace where you secured your own attachment opportunity.</p></div></div>
  {notice&&<div className="complianceNotice" role="status">{notice}</div>}
  <section className="panel"><div className="panelTitle"><div><b>Placement status</b><small>College verification is completed by the Industrial Liaison Office (ILO).</small></div><span className={"pill "+(verified?"green":placement?"amber":"red")}>{verified?"Verified":placement?.status||"Not submitted"}</span></div>
   <div className="complianceDetails"><div><small>STUDENT</small><b>{student?.full_name||"—"}</b></div><div><small>ADMISSION NUMBER</small><b>{student?.admission_number||"—"}</b></div><div><small>COURSE</small><b>{student?.course||"—"}</b></div></div>
  </section>
  <section className="panel formPanel"><div className="panelTitle"><div><b>Workplace and supervisor details</b><small>Enter accurate details so the Attachment Office can contact your workplace.</small></div><Building2/></div>
   {verified&&<div className="complianceNotice"><ShieldCheck size={16}/> Your placement has been verified. Contact the Attachment Office if any correction is required.</div>}
   <div className="formGrid">
    <label>Attachment company / organisation<input value={company} disabled={verified} onChange={e=>setCompany(e.target.value)} placeholder="Company or organisation name"/></label>
    <label>Company location / physical address<input value={location} disabled={verified} onChange={e=>setLocation(e.target.value)} placeholder="Town, street or physical address"/></label>
    <label>Workplace supervisor full name<input value={supervisor} disabled={verified} onChange={e=>setSupervisor(e.target.value)} placeholder="Supervisor's full name"/></label>
    <label>Supervisor phone number<input value={phone} disabled={verified} onChange={e=>setPhone(e.target.value)} placeholder="e.g. 07xx xxx xxx" inputMode="tel"/></label>
    <label>Attachment start date<input type="date" value={startDate} disabled={verified} onChange={e=>{setStartDate(e.target.value);setEndDate(threeMonthEnd(e.target.value));}}/></label>
    <label>Calculated attachment end date<input type="date" value={endDate} readOnly disabled/><small>Automatically fixed to exactly three calendar months (inclusive).</small></label>
   </div>
   {!verified&&<button className="primary" disabled={busy} onClick={()=>void submit()}><CalendarDays size={15}/>{busy?"Submitting…":placement?"Update placement submission":"Submit placement for ILO verification"}</button>}
  </section>
  <p className="profileHelp"><MapPin size={14}/> Students find their own attachment opportunities. The school does not assign companies. The ILO verifies the submitted workplace details before the placement is approved.</p>
 </div>
}
