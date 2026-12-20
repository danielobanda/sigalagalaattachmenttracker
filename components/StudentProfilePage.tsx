"use client";
import { useEffect, useState } from "react";
import { Save, UserRound } from "lucide-react";
type FormData={fullName:string;admissionNumber:string;idNumber:string;phone:string;campus:string;yearOfStudy:string;postalAddress:string;traineeEmail:string;course:string;department:string};
const blank:FormData={fullName:"",admissionNumber:"",idNumber:"",phone:"",campus:"",yearOfStudy:"",postalAddress:"",traineeEmail:"",course:"",department:""};
export function StudentProfilePage(){
 const [form,setForm]=useState<FormData>(blank),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[complete,setComplete]=useState(false);
 useEffect(()=>{(async()=>{try{await fetch("/api/student/resolve-account",{method:"POST",headers:{"Content-Type":"application/json"}});const r=await fetch("/api/student/profile",{cache:"no-store"});const j=await r.json();if(!r.ok)throw new Error(j.error||"Could not load profile.");const s=j.student||{};setForm({fullName:s.full_name||"",admissionNumber:s.admission_number||"",idNumber:s.id_number||"",phone:s.phone||"",campus:s.campus||"",yearOfStudy:s.year_of_study||"",postalAddress:s.postal_address||"",traineeEmail:s.email||"",course:s.course||"",department:s.departments?.name||""});setComplete(!!j.profileComplete)}catch(e:any){setNotice(e.message||"Could not load your profile.")}finally{setLoading(false)}})()},[]);
 function change(key:keyof FormData,value:string){setForm(current=>({...current,[key]:value}))}
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice("");try{const r=await fetch("/api/student/profile",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(form)});const j=await r.json();if(!r.ok)throw new Error(j.error||"Profile update failed.");setNotice(j.message||"Profile saved.");setComplete(Boolean(form.fullName.trim()&&form.admissionNumber.trim()&&form.idNumber.trim()&&form.phone.trim()&&form.campus.trim()&&form.yearOfStudy.trim()&&form.postalAddress.trim()&&form.traineeEmail.trim()&&form.course.trim()&&form.department.trim()))}catch(e:any){setNotice(e.message||"Profile update failed.")}finally{setBusy(false)}}
 if(loading)return <div className="loading">Loading your student profile…</div>;
 return <div><div className="pageHeading"><div><h1>Student Profile</h1><p>Maintain your personal and academic attachment information.</p></div><span className={"pill "+(complete?"green":"amber")}>Profile: {complete?"Complete":"Incomplete"}</span></div>{notice&&<div className="complianceNotice" role="status">{notice}</div>}
 <form className="panel formPanel" onSubmit={save}><div className="profileTop"><div className="photoCircle"><UserRound/></div><div><b>{form.fullName||"Student"}</b><small>STUDENT RECORD</small></div></div>
 <div className="profileSection"><h3>Personal information</h3><div className="formGrid">
 <label>Full name<input required minLength={3} value={form.fullName} onChange={e=>change("fullName",e.target.value)}/></label>
 <label>Registration number<input value={form.admissionNumber} readOnly disabled/></label>
 <label>National ID number<input required inputMode="numeric" maxLength={12} value={form.idNumber} onChange={e=>change("idNumber",e.target.value)} placeholder="Enter ID number"/></label>
 <label>Mobile number<input required inputMode="tel" value={form.phone} onChange={e=>change("phone",e.target.value)} placeholder="07xx xxx xxx"/></label>
 <label>Postal address<input required value={form.postalAddress} onChange={e=>change("postalAddress",e.target.value)} placeholder="P.O. Box and postal code"/></label>
 <label>Trainee email<input required type="email" value={form.traineeEmail} onChange={e=>change("traineeEmail",e.target.value)} placeholder="name@example.com"/></label>
 </div></div>
 <div className="profileSection"><h3>Academic information</h3><div className="formGrid">
 <label>Campus<input required value={form.campus} onChange={e=>change("campus",e.target.value)} placeholder="Campus name"/></label>
 <label>Year of study<input required value={form.yearOfStudy} onChange={e=>change("yearOfStudy",e.target.value)} placeholder="e.g. Year 2"/></label>
 <label>Course / programme<input value={form.course} readOnly disabled/></label>
 <label>Department<input value={form.department} readOnly disabled/></label>
 </div><small className="profileHelp">Registration number, course and department are taken from the official student register. Contact the Registrar if they need correction.</small></div>
 <button className="primary" type="submit" disabled={busy}><Save size={15}/>{busy?"Saving…":"Save profile"}</button>
 </form></div>
}
