"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {Building2,CalendarDays,MapPin,ShieldCheck,Upload,FileText,ExternalLink} from "lucide-react";

type Row=Record<string,any>;
type DocumentRow={id:string;original_name:string;document_type:string;mime_type:string;created_at:string;object_path:string};
function threeMonthEnd(start:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)) return "";
 const [year,month,day]=start.split("-").map(Number);
 const targetLastDay=new Date(Date.UTC(year,month+3,0)).getUTCDate();
 const target=Date.UTC(year,month-1+3,Math.min(day,targetLastDay));
 return new Date(target-86400000).toISOString().slice(0,10);
}
function statusLabel(status:string,verified:boolean){
 if(verified||["active","completed"].includes(status)) return "Approved";
 if(status==="rejected") return "Returned / Rejected";
 if(status==="pending") return "Pending review";
 return "Not submitted";
}
export function StudentPlacementPage(){
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[notice,setNotice]=useState("");
 const [student,setStudent]=useState<Row|null>(null),[placement,setPlacement]=useState<Row|null>(null),[verified,setVerified]=useState(false),[reviewNote,setReviewNote]=useState("");
 const [documents,setDocuments]=useState<DocumentRow[]>([]);
 const [documentType,setDocumentType]=useState("Acceptance Letter");
 const [file,setFile]=useState<File|null>(null);
 const [company,setCompany]=useState(""),[location,setLocation]=useState(""),[postalAddress,setPostalAddress]=useState(""),[orgTelephone,setOrgTelephone]=useState(""),[orgEmail,setOrgEmail]=useState(""),[startDate,setStartDate]=useState(""),[endDate,setEndDate]=useState("");
 async function load(){
  setLoading(true); const db=createClient(); const {data:auth}=await db.auth.getUser();
  if(!auth.user){setNotice("Please sign in again.");setLoading(false);return}
  const {data:st,error}=await db.from("students").select("id,full_name,admission_number,course").eq("profile_id",auth.user.id).maybeSingle();
  if(error||!st){setNotice("Your student register record is not linked. Contact the Registrar.");setLoading(false);return}
  setStudent(st);
  const {data:pl}=await db.from("placements").select("*,organizations(name,physical_address,postal_address,contact_phone,contact_email)").eq("student_id",st.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
  setPlacement(pl||null);
  if(pl){
   setCompany(pl.organizations?.name||"");setLocation(pl.organizations?.physical_address||"");setPostalAddress(pl.organizations?.postal_address||"");setOrgTelephone(pl.organizations?.contact_phone||"");setOrgEmail(pl.organizations?.contact_email||"");setStartDate(pl.start_date||"");setEndDate(pl.end_date||"");
   const [{data:conf},{data:docs}]=await Promise.all([
    db.from("student_placement_confirmations").select("*").eq("student_id",st.id).eq("placement_id",pl.id).order("created_at",{ascending:false}).limit(1).maybeSingle(),
    db.from("attachment_documents").select("id,original_name,document_type,mime_type,created_at,object_path").eq("student_id",st.id).eq("placement_id",pl.id).order("created_at",{ascending:false})
   ]);
   setVerified(!!conf?.institution_verified_at);setReviewNote(conf?.verification_comment||"");setDocuments(docs||[]);
  } else {setCompany("");setLocation("");setPostalAddress("");setOrgTelephone("");setOrgEmail("");setStartDate("");setEndDate("");setVerified(false);setReviewNote("");setDocuments([])}
  setLoading(false);
 }
 useEffect(()=>{void load()},[]);
 async function submit(){
  if(!company.trim()||!location.trim()||!postalAddress.trim()||!orgTelephone.trim()||!orgEmail.trim()||!startDate){setNotice("Complete the organisation name, telephone, email, postal and physical addresses, and attachment start date.");return}
  const calculatedEndDate=threeMonthEnd(startDate);
  if(!calculatedEndDate){setNotice("Choose a valid attachment start date.");return}
  if(endDate!==calculatedEndDate)setEndDate(calculatedEndDate);
  setBusy(true);setNotice("");
  try{const response=await fetch("/api/student/placement-submission",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({company,companyLocation:location,companyPostalAddress:postalAddress,companyTelephone:orgTelephone,companyEmail:orgEmail,startDate,endDate})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||"Placement submission failed.");
   setNotice("Placement details submitted. Upload your acceptance letter and supporting documents below.");await load();
  }catch(e:any){setNotice(e.message||"Could not submit placement.")}finally{setBusy(false)}
 }
 async function uploadDocument(){
  const studentRecord=student;
  if(!placement?.id||!studentRecord?.id){setNotice("Submit your placement details first, then upload the acceptance letter.");return}
  if(!file){setNotice("Choose a document to upload.");return}
  const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type)){setNotice("Upload a PDF, JPG, PNG or WEBP file.");return}
  if(file.size>10*1024*1024){setNotice("Each document must be 10 MB or smaller.");return}
  setUploading(true);setNotice("");
  try{
   const db=createClient();const {data:auth}=await db.auth.getUser();if(!auth.user)throw new Error("Please sign in again.");
   const safeName=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-120);
   const objectPath=auth.user.id+"/"+placement.id+"/"+Date.now()+"-"+safeName;
   const {error:storageError}=await db.storage.from("attachment-documents").upload(objectPath,file,{contentType:file.type,upsert:false});
   if(storageError)throw storageError;
   const {error:rowError}=await db.from("attachment_documents").insert({student_id:studentRecord.id,placement_id:placement.id,uploaded_by:auth.user.id,bucket_id:"attachment-documents",object_path:objectPath,original_name:file.name,mime_type:file.type,size_bytes:file.size,document_type:documentType,status:"submitted"});
   if(rowError){await db.storage.from("attachment-documents").remove([objectPath]);throw rowError}
   setFile(null);const picker=document.getElementById("placement-document-file") as HTMLInputElement|null;if(picker)picker.value="";
   setNotice("Document uploaded successfully.");await load();
  }catch(e:any){setNotice(e.message||"Document upload failed. Please try again.");}
  finally{setUploading(false)}
 }
 async function openDocument(doc:DocumentRow){
  const db=createClient();const {data,error}=await db.storage.from("attachment-documents").createSignedUrl(doc.object_path,300);
  if(error||!data?.signedUrl){setNotice("Could not open this document.");return}
  window.open(data.signedUrl,"_blank","noopener,noreferrer");
 }
 if(loading)return <div className="loading">Loading your placement details…</div>;
 const currentStatus=statusLabel(placement?.status||"",verified);
 const acceptanceUploaded=documents.some(d=>d.document_type==="Acceptance Letter");
 const locked=verified;
 return <div className="studentPlacementPage">
  <div className="pageHeading"><div><h1>Attachment Placement</h1><p>Record your workplace, upload official documents and track the ILO decision.</p></div></div>
  {notice&&<div className="complianceNotice" role="status">{notice}</div>}
  <section className="panel"><div className="panelTitle"><div><b>Placement submission status</b><small>Your submission is reviewed by the Industrial Liaison Office (ILO).</small></div><span className={"pill "+(verified||["active","completed"].includes(placement?.status)?"green":placement?.status==="rejected"?"red":placement?"amber":"red")}>{currentStatus}</span></div>
   <div className="complianceDetails"><div><small>STUDENT</small><b>{student?.full_name||"—"}</b></div><div><small>ADMISSION NUMBER</small><b>{student?.admission_number||"—"}</b></div><div><small>COURSE</small><b>{student?.course||"—"}</b></div></div>
   {placement?.status==="rejected"&&<div className="complianceNotice" style={{marginTop:14}}><b>ILO feedback:</b> {reviewNote||"Your submission was returned. Review the details and documents, make corrections, then resubmit."}</div>}
   {verified&&<div className="complianceNotice" style={{marginTop:14}}><ShieldCheck size={16}/> Your placement has been approved by the Attachment Office.</div>}
  </section>
  <section className="panel formPanel"><div className="panelTitle"><div><b>Organisation and workstation details</b><small>Enter the organisation contact and physical location. No supervisor account or supervisor contact form is required.</small></div><Building2/></div>
   <div className="formGrid">
    <label>Attachment company / organisation<input value={company} disabled={locked} onChange={e=>setCompany(e.target.value)} placeholder="Company or organisation name"/></label>
    <label>Company location / physical address<input value={location} disabled={locked} onChange={e=>setLocation(e.target.value)} placeholder="Town, street or physical address"/></label>
    <label>Organisation postal address<input value={postalAddress} disabled={locked} onChange={e=>setPostalAddress(e.target.value)} placeholder="P.O. Box and postal code"/></label>
    <label>Organisation telephone<input value={orgTelephone} disabled={locked} onChange={e=>setOrgTelephone(e.target.value)} placeholder="Official organisation telephone" inputMode="tel"/></label>
    <label>Organisation email<input type="email" value={orgEmail} disabled={locked} onChange={e=>setOrgEmail(e.target.value)} placeholder="Official organisation email"/></label>
    <label>Attachment start date<input type="date" value={startDate} disabled={locked} onChange={e=>{setStartDate(e.target.value);setEndDate(threeMonthEnd(e.target.value));}}/></label>
    <label>Calculated attachment end date<input type="date" value={endDate} readOnly disabled/><small>Automatically fixed to exactly three calendar months (inclusive).</small></label>
   </div>
   {!locked&&<button className="primary" disabled={busy} onClick={()=>void submit()}><CalendarDays size={15}/>{busy?"Submitting…":placement?.status==="rejected"?"Resubmit corrected placement":"Save / submit placement details"}</button>}
  </section>
  {placement&&<section className="panel formPanel">
   <div className="panelTitle"><div><b>Upload placement documents</b><small>Acceptance letter is required for ILO approval. You may also attach other official supporting documents.</small></div><Upload/></div>
   <div className="formGrid">
    <label>Document type<select value={documentType} disabled={locked} onChange={e=>setDocumentType(e.target.value)}><option>Acceptance Letter</option><option>Official Stamped Placement Letter</option><option>Other Supporting Document</option></select></label>
    <label>Choose file<input id="placement-document-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" disabled={locked} onChange={e=>setFile(e.target.files?.[0]||null)}/><small>PDF or clear image · Maximum 10 MB per file.</small></label>
   </div>
   {!locked&&<button className="primary" disabled={uploading||!file} onClick={()=>void uploadDocument()}><Upload size={15}/>{uploading?"Uploading…":"Upload document"}</button>}
   <div style={{marginTop:18}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginBottom:10}}><b>My uploaded documents ({documents.length})</b><span className={"pill "+(acceptanceUploaded?"green":"amber")}>{acceptanceUploaded?"Acceptance letter uploaded":"Acceptance letter required"}</span></div>
    {documents.length===0?<p className="profileHelp">No documents uploaded yet. Upload your acceptance letter to complete your placement submission.</p>:<div style={{display:"grid",gap:9}}>{documents.map(doc=><div key={doc.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",padding:12,border:"1px solid var(--border,#e2e8f0)",borderRadius:10}}><div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}><FileText size={20}/><div style={{minWidth:0}}><b style={{display:"block",overflowWrap:"anywhere"}}>{doc.original_name}</b><small>{doc.document_type} · Uploaded {new Date(doc.created_at).toLocaleDateString("en-GB")}</small></div></div><button type="button" onClick={()=>void openDocument(doc)}><ExternalLink size={14}/> View</button></div>)}</div>}
   </div>
  </section>}
  <p className="profileHelp"><MapPin size={14}/> Students find their own attachment opportunities. The school reviews the submitted placement details and official documents; routine employer phone calls are not required.</p>
 </div>
}
