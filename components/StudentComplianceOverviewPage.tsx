"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {createClient} from "@/lib/supabase/client";
import {BookOpen,ClipboardCheck,FileText,ShieldCheck} from "lucide-react";
type Row=Record<string,any>;
export function StudentComplianceOverviewPage(){
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[data,setData]=useState({placement:"Not submitted",verified:false,documents:0,attendance:0,logs:0,approved:0});
 useEffect(()=>{(async()=>{const db=createClient();const {data:auth}=await db.auth.getUser();if(!auth.user){setError("Please sign in again.");setLoading(false);return}
  const {data:st}=await db.from("students").select("id").eq("profile_id",auth.user.id).maybeSingle();if(!st){setError("Your student record is not linked to this account.");setLoading(false);return}
  const [pl,docs,checks,logs]=await Promise.all([
   db.from("placements").select("id,status").eq("student_id",st.id).order("created_at",{ascending:false}).limit(1).maybeSingle(),
   db.from("attachment_documents").select("id",{count:"exact",head:true}).eq("student_id",st.id),
   db.from("attendance_checkins").select("id",{count:"exact",head:true}).eq("student_id",st.id),
   db.from("logbook_entries").select("id,status").eq("student_id",st.id)
  ]);
  let verified=false;if(pl.data){const {data:c}=await db.from("student_placement_confirmations").select("institution_verified_at").eq("student_id",st.id).eq("placement_id",pl.data.id).not("institution_verified_at","is",null).limit(1).maybeSingle();verified=!!c?.institution_verified_at}
  setData({placement:pl.data?.status||"Not submitted",verified,documents:docs.count||0,attendance:checks.count||0,logs:logs.data?.length||0,approved:(logs.data||[]).filter((x:Row)=>x.status==="approved").length});setLoading(false)
 })()},[]);
 if(loading)return <div className="loading">Loading your compliance summary…</div>;
 return <div><div className="pageHeading"><div><h1>Attachment Compliance</h1><p>A read-only summary of your attachment requirements and outstanding actions.</p></div></div>
 {error&&<div className="complianceNotice">{error}</div>}
 <div className="statGrid"><div className="metric"><span>Placement verification</span><div><b>{data.verified?"Verified":data.placement}</b><i><ShieldCheck/></i></div></div><div className="metric"><span>Supporting documents</span><div><b>{data.documents}</b><i><FileText/></i></div></div><div className="metric"><span>Attendance records</span><div><b>{data.attendance}</b><i><ClipboardCheck/></i></div></div><div className="metric"><span>Approved logbooks</span><div><b>{data.approved} / {data.logs}</b><i><BookOpen/></i></div></div></div>
 <section className="panel"><div className="panelTitle"><div><b>Compliance checklist</b><small>This page monitors completion; enter or submit records in their dedicated sections.</small></div></div>
 {[{title:"Workplace placement",desc:data.verified?"The ILO has verified your workplace.":"Submit your workplace details and wait for ILO verification.",done:data.verified,href:"/placement",action:"Open placement"},{title:"Daily attendance",desc:data.attendance+" attendance check-in record(s) saved.",done:data.attendance>0,href:"/logbook",action:"Open attendance"},{title:"Daily learning logbook",desc:data.logs+" logbook entr"+(data.logs===1?"y":"ies")+" submitted; "+data.approved+" approved.",done:data.logs>0,href:"/logbook",action:"Open logbook"},{title:"Supporting documents",desc:data.documents+" document(s) uploaded.",done:data.documents>0,href:"/documents",action:"Manage documents"}].map(x=><div className="compactRow" key={x.title}><div><b>{x.done?"✓ ":"○ "}{x.title}</b><small>{x.desc}</small></div><Link className="smallAction" href={x.href}>{x.action} →</Link></div>)}
 </section></div>
}
