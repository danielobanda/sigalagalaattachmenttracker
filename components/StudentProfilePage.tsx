"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {User,GraduationCap,Save} from "lucide-react";
export function StudentProfilePage(){
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [profile,setProfile]=useState({name:"",admission:"",course:"",email:"",phone:""});
 useEffect(()=>{(async()=>{const db=createClient();const {data:auth}=await db.auth.getUser();if(!auth.user){setNotice("Please sign in again.");setLoading(false);return}
  const [p,s]=await Promise.all([db.from("profiles").select("full_name,phone,contact_email").eq("id",auth.user.id).maybeSingle(),db.from("students").select("full_name,admission_number,course,phone,email").eq("profile_id",auth.user.id).maybeSingle()]);
  setProfile({name:s.data?.full_name||p.data?.full_name||"",admission:s.data?.admission_number||"",course:s.data?.course||"",email:s.data?.email||p.data?.contact_email||auth.user.email||"",phone:s.data?.phone||p.data?.phone||""});setLoading(false)
 })()},[]);
 async function save(){setBusy(true);setNotice("");try{const response=await fetch("/api/profile/contact",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({phone:profile.phone})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Contact update failed.");setNotice("Your contact number has been updated.")}catch(e:any){setNotice(e.message||"Could not update contact details.")}finally{setBusy(false)}}
 if(loading)return <div className="loading">Loading your profile…</div>;
 return <div><div className="pageHeading"><div><h1>My Profile</h1><p>Your official student identity and contact information.</p></div></div>{notice&&<div className="complianceNotice" role="status">{notice}</div>}
 <section className="panel formPanel"><div className="profileTop"><div className="photoCircle"><User/></div><div><b>{profile.name||"Student"}</b><small>STUDENT PROFILE</small></div></div>
 <div className="profileSection"><h3>Personal information</h3><p>Official names and email addresses are controlled by the institution. You can update your personal contact number.</p><div className="formGrid"><label>Full name<input value={profile.name} disabled/></label><label>Personal phone number<input value={profile.phone} inputMode="tel" onChange={e=>setProfile({...profile,phone:e.target.value})} placeholder="Enter your phone number"/></label><label>Email address<input value={profile.email} disabled/></label></div><button className="primary" disabled={busy||profile.phone.trim().length<9} onClick={()=>void save()}><Save size={15}/>{busy?"Saving…":"Save contact number"}</button></div>
 <div className="profileSection"><h3>Academic information</h3><p>These details are read from the official student register. Contact the Registrar if a correction is required.</p><div className="formGrid"><label>Admission number<input value={profile.admission} disabled/></label><label>Course / programme<input value={profile.course} disabled/></label></div></div>
 </section></div>
}
