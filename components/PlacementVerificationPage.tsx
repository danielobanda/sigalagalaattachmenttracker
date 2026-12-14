"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type DocumentRow = { id:string; original_name:string; mime_type:string; document_type?:string|null; status:string; created_at:string; signedUrl?:string|null };
type PlacementRow = {
  id:string; status:string; start_date:string|null; end_date:string|null; documents:DocumentRow[];
  students?:{full_name?:string;admission_number?:string;course?:string;academic_year?:string}|null;
  organizations?:{name?:string;physical_address?:string}|null;
  contact?:{id:string;company_contact_name:string|null;company_contact_phone:string|null;institution_verified_at:string|null;verification_comment:string|null}|null;
};
type AuditRow = {id:string;placement_id:string;decision:"approve"|"reject";notes:string;verified_by:string;created_at:string};
export function PlacementVerificationPage() {
  const [rows,setRows]=useState<PlacementRow[]>([]);
  const [auditRows,setAuditRows]=useState<AuditRow[]>([]);
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [notice,setNotice]=useState("");
  const [query,setQuery]=useState("");
  const [view,setView]=useState<"review"|"approved"|"returned"|"history">("review");

  const load=useCallback(async()=>{
    setLoading(true); setNotice("");
    try {
      const response=await fetch("/api/admin/placement-verification",{cache:"no-store"});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"Placement register could not be loaded.");
      setRows(Array.isArray(result.placements)?result.placements:[]);
      setAuditRows(Array.isArray(result.records)?result.records:[]);
    } catch(error:any) { setNotice(error?.message||"Unable to load placement register."); }
    finally { setLoading(false); }
  },[]);
  useEffect(()=>{void load();},[load]);

  const counts=useMemo(()=>({
    review:rows.filter(r=>r.status==="pending").length,
    returned:rows.filter(r=>r.status==="rejected").length,
    approved:rows.filter(r=>r.status==="active"||r.status==="completed").length,
  }),[rows]);
  const visible=useMemo(()=>{
    const list=rows.filter(r=>{
      if(view==="review"&&r.status!=="pending") return false;
      if(view==="approved"&&!["active","completed"].includes(r.status)) return false;
      if(view==="returned"&&r.status!=="rejected") return false;
      const hay=[r.students?.full_name,r.students?.admission_number,r.students?.course,r.organizations?.name].join(" ").toLowerCase();
      return hay.includes(query.toLowerCase());
    });
    return list;
  },[rows,view,query]);

  async function decide(row:PlacementRow,decision:"approve"|"reject") {
    const enteredNote=(notes[row.id]||"").trim();
    const note=decision==="approve"?(enteredNote||"Placement approved after ILO document review."):enteredNote;
    if(!row.contact?.id){setNotice("Student placement submission is incomplete: workplace supervisor details are missing.");return;}
    if(decision==="reject"&&note.length<5){setNotice("Add at least five characters explaining what the student must correct before returning this placement.");return;}
    if(decision==="approve"&&!row.documents?.some(doc=>doc.document_type==="Acceptance Letter")){setNotice("The student must upload an Acceptance Letter before the placement can be approved.");return;}
    setBusy(row.id);setNotice(decision==="approve"?"Recording placement approval…":"Submitting placement for correction…");
    try {
      const response=await fetch("/api/admin/placement-verification",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({placementId:row.id,confirmationId:row.contact.id,decision,notes:note})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error||"The review decision could not be saved.");
      setNotice(decision==="approve"?"Placement documents reviewed. Placement approved.":"Placement returned to the student with the review note.");
      await load();
    } catch(error:any){setNotice(error?.message||"Unable to save review decision.");}
    finally{setBusy(null);}
  }

  const date=(value:string|null)=>value?new Date(value+"T00:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}):"Not recorded";
  return <main style={{display:"grid",gap:18}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:14,flexWrap:"wrap"}}>
      <div><div style={{fontSize:12,fontWeight:700,letterSpacing:1.2,color:"var(--muted-foreground,#64748b)"}}>ATTACHMENT OFFICE · ILO WORKSPACE</div><h1 style={{margin:"5px 0"}}>Placement Register & Document Review</h1><p style={{margin:0,maxWidth:760,color:"var(--muted-foreground,#64748b)"}}>Review student-submitted placement details and supporting documents. Employer phone calls are not part of this approval workflow.</p></div>
      <button className="primary" onClick={()=>void load()} disabled={loading}>{loading?"Refreshing…":"Refresh register"}</button>
    </header>
    <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))",gap:12}}>
      {([{label:"Awaiting document review",value:counts.review},{label:"Approved placements",value:counts.approved},{label:"Returned for correction",value:counts.returned},{label:"Total placement records",value:rows.length}] as const).map(item=><div className="panel" key={item.label} style={{padding:18}}><div style={{fontSize:12,color:"var(--muted-foreground,#64748b)"}}>{item.label}</div><div style={{fontSize:30,fontWeight:750,marginTop:5}}>{item.value}</div></div>)}
    </section>
    {notice&&<div className="panel" role="status" style={{borderLeft:"4px solid #2563eb"}}>{notice}</div>}
    <section className="panel" style={{padding:16}}>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
        {([{id:"review",label:"Awaiting review"},{id:"approved",label:"Approved"},{id:"returned",label:"Returned"},{id:"history",label:"Review history"}] as const).map(tab=><button key={tab.id} onClick={()=>setView(tab.id)} className={view===tab.id?"primary":""}>{tab.label}</button>)}
      </div>
      {view!=="history"&&<input aria-label="Search placements" placeholder="Search student, admission number, course or company…" value={query} onChange={e=>setQuery(e.target.value)} style={{width:"100%",maxWidth:520,marginBottom:14}}/>}
      {loading?<p>Loading placement records…</p>:view==="history"?(
        auditRows.length===0?<p>No review decisions recorded yet.</p>:<div style={{display:"grid",gap:10}}>{auditRows.map(a=><article key={a.id} style={{padding:"12px 0",borderBottom:"1px solid var(--border,#e2e8f0)"}}><div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><b>{a.decision==="approve"?"Placement approved":"Placement returned"}</b><small>{new Date(a.created_at).toLocaleString()}</small></div><p style={{margin:"6px 0"}}>{a.notes}</p><small>Placement reference: {a.placement_id}</small></article>)}</div>
      ):visible.length===0?<p>No matching placement records in this section.</p>:<div style={{display:"grid",gap:14}}>
        {visible.map(row=><article key={row.id} style={{border:"1px solid var(--border,#e2e8f0)",borderRadius:12,padding:16,background:"var(--card,transparent)"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"flex-start"}}>
            <div><div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"var(--muted-foreground,#64748b)"}}>{row.students?.admission_number||"ADMISSION NOT RECORDED"}</div><h3 style={{margin:"4px 0"}}>{row.students?.full_name||"Student record unavailable"}</h3><div style={{color:"var(--muted-foreground,#64748b)"}}>{row.students?.course||"Course not recorded"} · {row.students?.academic_year||"Academic year not recorded"}</div></div>
            <span className="pill">{row.status==="pending"?"Awaiting review":row.status==="rejected"?"Returned for correction":row.status==="completed"?"Completed":"Approved"}</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,margin:"16px 0",padding:"14px 0",borderTop:"1px solid var(--border,#e2e8f0)",borderBottom:"1px solid var(--border,#e2e8f0)"}}>
            <div><small>Attachment organisation</small><div><b>{row.organizations?.name||"Not provided"}</b></div></div>
            <div><small>Workplace location</small><div><b>{row.organizations?.physical_address||"Not provided"}</b></div></div>
            <div><small>Workplace supervisor</small><div><b>{row.contact?.company_contact_name||"Not provided"}</b></div><small>{row.contact?.company_contact_phone||"Contact not provided"}</small></div>
            <div><small>Three-month attachment period</small><div><b>{date(row.start_date)} – {date(row.end_date)}</b></div></div>
          </div>
          <h4 style={{margin:"0 0 9px"}}>Supporting documents & official stamps</h4>
          {!row.documents?.length?<p style={{fontSize:13,color:"#b45309"}}>No supporting documents have been uploaded. Do not approve until the required evidence is attached.</p>:<div style={{display:"grid",gap:8}}>{row.documents.map(doc=><div key={doc.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",padding:10,borderRadius:8,background:"var(--muted,rgba(148,163,184,.12))"}}><div><b>{doc.original_name}</b><div><small>{doc.status} · Uploaded {new Date(doc.created_at).toLocaleDateString("en-GB")}</small></div></div>{doc.signedUrl?<a href={doc.signedUrl} target="_blank" rel="noreferrer">Open document ↗</a>:<small>Preview unavailable</small>}</div>)}</div>}
          {row.contact?.verification_comment&&<p style={{fontSize:13,marginTop:10}}>Previous review note: {row.contact.verification_comment}</p>}
          {row.status==="pending"||row.status==="rejected"?<div style={{marginTop:16}}>
            <label style={{display:"block",fontWeight:650,marginBottom:6}}>ILO document review notes</label><textarea rows={3} value={notes[row.id]||""} onChange={e=>setNotes(old=>({...old,[row.id]:e.target.value}))} placeholder="Record the documents checked, stamp/signature observations, missing information or correction required…" style={{width:"100%"}}/>
            <div style={{display:"flex",gap:9,flexWrap:"wrap",marginTop:10}}><button type="button" className="primary" disabled={busy===row.id} onClick={()=>void decide(row,"approve")}>{busy===row.id?"Saving…":"Approve placement"}</button><button type="button" disabled={busy===row.id} onClick={()=>void decide(row,"reject")}>Return for correction</button></div>
          </div>:<div style={{marginTop:12,fontSize:13,color:"var(--muted-foreground,#64748b)"}}>Approved by the Attachment Office. This approval records a document review, not employer contact.</div>}
        </article>)}
      </div>}
    </section>
  </main>;
}
