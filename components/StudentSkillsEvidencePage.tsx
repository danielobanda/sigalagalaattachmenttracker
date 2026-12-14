"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
type SkillRow={skill:string;count:number;dates:string[]};
export function StudentSkillsEvidencePage(){
 const [loading,setLoading]=useState(true),[course,setCourse]=useState(""),[skills,setSkills]=useState<SkillRow[]>([]),[total,setTotal]=useState(0);
 useEffect(()=>{(async()=>{const db=createClient();const {data:auth}=await db.auth.getUser();if(!auth.user){setLoading(false);return}
  const {data:st}=await db.from("students").select("id,course").eq("profile_id",auth.user.id).maybeSingle();if(!st){setLoading(false);return}setCourse(st.course||"");
  const {data:rows}=await db.from("logbook_entries").select("id,entry_date,skills").eq("student_id",st.id).eq("status","approved").order("entry_date",{ascending:false});
  const counts=new Map<string,{count:number;dates:string[]}>();(rows||[]).forEach((row:any)=>{(Array.isArray(row.skills)?row.skills:[]).forEach((skill:any)=>{const name=String(skill).trim();if(!name)return;const v=counts.get(name)||{count:0,dates:[]};v.count++;v.dates.push(row.entry_date);counts.set(name,v)})});
  setTotal(rows?.length||0);setSkills(Array.from(counts.entries()).map(([skill,v])=>({skill,...v})).sort((a,b)=>b.count-a.count));setLoading(false)
 })()},[]);
 if(loading)return <div className="loading">Loading verified skills evidence…</div>;
 return <div><div className="pageHeading"><div><h1>Skills & Progress</h1><p>Only skills recorded in approved logbook entries appear here. No estimated percentages or preset competencies are used.</p></div></div>
 <section className="panel"><div className="panelTitle"><div><b>Verified practical experience</b><small>{course||"Course not recorded"} · {total} approved logbook entr{total===1?"y":"ies"}</small></div></div>
 {skills.length?skills.map(s=><div className="compactRow" key={s.skill}><div><b>{s.skill}</b><small>Supported by {s.count} approved logbook entr{ s.count===1?"y":"ies"} · latest {s.dates[0]}</small></div><span className="pill green">Evidence recorded</span></div>):<div className="empty">No approved skill evidence is available yet. Submit your daily logbooks and ask your workplace supervisor to review them. Approved entries will appear here.</div>}
 </section></div>
}
