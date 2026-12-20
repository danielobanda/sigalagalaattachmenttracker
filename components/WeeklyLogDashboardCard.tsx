"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
function todayNairobi(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}
export function WeeklyLogDashboardCard(){
 const [status,setStatus]=useState("Loading…");
 useEffect(()=>{let active=true;(async()=>{const db=createClient();const {data:{user}}=await db.auth.getUser();if(!user)return;let student:any=null;const {data:s}=await db.from("students").select("id").eq("profile_id",user.id).maybeSingle();student=s;if(!student){const r=await fetch("/api/student/resolve-account",{method:"POST",headers:{"Content-Type":"application/json"}});const j=await r.json();student=j.student}if(!student?.id)return;const {data:p}=await db.from("placements").select("id,start_date").eq("student_id",student.id).order("created_at",{ascending:false}).limit(1).maybeSingle();if(!p?.id||!p.start_date){if(active)setStatus("Placement required");return}const today=todayNairobi();const week=Math.floor((Date.parse(today+"T00:00:00Z")-Date.parse(p.start_date+"T00:00:00Z"))/604800000)+1;if(week<1||week>12){if(active)setStatus("Outside logbook period");return}const {data:rows}=await db.from("weekly_logs").select("status").eq("student_id",student.id).eq("placement_id",p.id).eq("week_number",week);const list=rows||[];const next=list.some(x=>x.status==="approved")?"Approved":list.some(x=>x.status==="submitted")?"Awaiting supervisor":list.some(x=>x.status==="rejected")?"Returned for correction":list.length?"Draft saved":"Not started";if(active)setStatus("Week "+week+" · "+next)})();return()=>{active=false}},[]);
 return <section style={{background:"#fff",border:"1px solid #e7ebf1",borderRadius:14,padding:20,margin:"0 0 18px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,flexWrap:"wrap",boxShadow:"0 3px 12px rgba(15,23,42,.03)"}}>
  <div style={{display:"flex",alignItems:"center",gap:13}}><div style={{width:42,height:42,borderRadius:11,background:"#eef4f0",color:"#1d4f38",display:"grid",placeItems:"center"}}><BookOpen size={21}/></div><div><b style={{display:"block",fontSize:15,color:"#172033"}}>Weekly Training Log</b><span style={{fontSize:12,color:"#64748b"}}>This Week: {status}</span></div></div>
  <Link href="/weekly-log" style={{display:"inline-flex",alignItems:"center",gap:7,padding:"10px 14px",borderRadius:8,background:"#174b35",color:"#fff",textDecoration:"none",fontSize:12,fontWeight:700}}>Go to Weekly Log <ChevronRight size={15}/></Link>
 </section>
}
