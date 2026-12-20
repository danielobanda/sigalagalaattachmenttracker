import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
export const runtime = "nodejs";
function adminClient(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)throw new Error("Supervisor review is not configured.");return createSupabaseClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}})}
function distanceMeters(a:number,b:number,c:number,d:number){const rad=(x:number)=>x*Math.PI/180;const R=6371000;const dLat=rad(c-a),dLon=rad(d-b);const h=Math.sin(dLat/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
async function resolveToken(token:string){if(!token||token.length<32||token.length>100)return null;const db=adminClient();const hash=createHash("sha256").update(token).digest("hex");const {data}=await db.from("supervisor_placement_qr_tokens").select("id,student_id,placement_id,created_by,expires_at,revoked_at").eq("token_hash",hash).maybeSingle();if(!data||data.revoked_at||!data.created_by||new Date(data.expires_at).getTime()<=Date.now())return null;const {data:issuer}=await db.from("profiles").select("role,is_active").eq("id",data.created_by).maybeSingle();if(!issuer?.is_active||!["admin","ilo","hod","dilo"].includes(issuer.role))return null;return {db,token:data}}
export async function GET(_request:NextRequest,context:{params:Promise<{token:string}>}){try{const {token}=await context.params;const found=await resolveToken(token);if(!found)return NextResponse.json({error:"This supervisor link is invalid or expired."},{status:410});const {db,token:qr}=found;const [{data:student},{data:placement},{data:rows,error},{data:checkins, error:checkinError}]=await Promise.all([db.from("students").select("full_name,admission_number,course").eq("id",qr.student_id).maybeSingle(),db.from("placements").select("start_date,end_date,status,organizations(name,physical_address)").eq("id",qr.placement_id).maybeSingle(),db.from("weekly_logs").select("id,week_number,entry_date,time_in,time_out,activity,learnings,challenges,status").eq("student_id",qr.student_id).eq("placement_id",qr.placement_id).eq("status","submitted").order("week_number").order("entry_date"),db.from("attendance_checkins").select("checked_in_at,latitude,longitude").eq("student_id",qr.student_id).eq("placement_id",qr.placement_id)]);if(error||checkinError)return NextResponse.json({error:"Could not load submitted weekly logs and attendance evidence."},{status:500});const attendanceEvidence=(checkins||[]).map((item:any)=>{const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(item.checked_in_at));const weekNumber=placement?.start_date?Math.min(12,Math.floor((Date.parse(date+"T00:00:00Z")-Date.parse(placement.start_date+"T00:00:00Z"))/604800000)+1):0;return{date,week_number:weekNumber,checked_in_at:item.checked_in_at,latitude:item.latitude,longitude:item.longitude}});return NextResponse.json({student,placement,entries:rows||[],attendanceEvidence},{headers:{"Cache-Control":"no-store"}})}catch{return NextResponse.json({error:"Unable to load this weekly report."},{status:500})}}
export async function POST(request:NextRequest,context:{params:Promise<{token:string}>}){
 try{
  const {token}=await context.params;
  const found=await resolveToken(token);
  if(!found)return NextResponse.json({error:"This supervisor link is invalid or expired."},{status:410});
  const {db,token:qr}=found;
  const body=await request.json();
  const week=Number(body.weekNumber),decision=body.decision;
  const name=typeof body.supervisorName==="string"?body.supervisorName.trim():"";
  const comment=typeof body.comment==="string"?body.comment.trim():"";
  const lat=Number(body.supervisorLatitude),lon=Number(body.supervisorLongitude),accuracy=Number(body.supervisorAccuracy);
  if(!Number.isInteger(week)||week<1||week>12||!["approved","rejected"].includes(decision)||name.length<2||name.length>120||comment.length>1000)return NextResponse.json({error:"Provide your name, a valid decision and a comment of at most 1,000 characters."},{status:400});
  const {data:placement}=await db.from("placements").select("start_date,end_date,status").eq("id",qr.placement_id).eq("student_id",qr.student_id).maybeSingle();
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(!placement||!["active","completed"].includes(placement.status)||today<placement.start_date)return NextResponse.json({error:"This review link is outside the approved attachment period."},{status:409});
  const {data:rows,error}=await db.from("weekly_logs").select("id,status,entry_date").eq("student_id",qr.student_id).eq("placement_id",qr.placement_id).eq("week_number",week);
  if(error||!rows?.length||rows.some((r:any)=>r.status!=="submitted"))return NextResponse.json({error:"This week is no longer awaiting review."},{status:409});
  let locationVerifiedAt:string|null=null;
  if(decision==="approved"){
   if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat < -90||lat > 90||lon < -180||lon > 180||!Number.isFinite(accuracy)||accuracy>250)return NextResponse.json({error:"Capture a more accurate workplace GPS location (accuracy must be 250 metres or better) before approving."},{status:400});
   const dates=[...new Set(rows.map((r:any)=>r.entry_date as string))].sort();
   const first=dates[0],last=new Date(dates[dates.length-1]+"T00:00:00Z");last.setUTCDate(last.getUTCDate()+1);
   const startBound=first+"T00:00:00+03:00",endBound=last.toISOString().slice(0,10)+"T00:00:00+03:00";
   const {data:checkins,error:checkinError}=await db.from("attendance_checkins").select("checked_in_at,latitude,longitude").eq("student_id",qr.student_id).eq("placement_id",qr.placement_id).gte("checked_in_at",startBound).lt("checked_in_at",endBound);
   if(checkinError)return NextResponse.json({error:"Could not verify GPS attendance."},{status:500});
   const evidence=(checkins||[]).filter((x:any)=>x.latitude!==null&&x.longitude!==null);
   for(const day of dates){
    const dayChecks=evidence.filter((x:any)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(x.checked_in_at))===day);
    if(!dayChecks.length)return NextResponse.json({error:"GPS attendance evidence is missing for "+day+"."},{status:409});
    const nearest=Math.min(...dayChecks.map((x:any)=>distanceMeters(lat,lon,Number(x.latitude),Number(x.longitude))));
    if(nearest>250)return NextResponse.json({error:"Your current GPS location is more than 250 metres from the student's recorded workstation check-in on "+day+". Approval is blocked."},{status:409});
   }
   locationVerifiedAt=new Date().toISOString();
  }
  const {error:updateError}=await db.from("weekly_logs").update({status:decision,supervisor_name:name,supervisor_comment:comment||null,reviewed_at:new Date().toISOString(),supervisor_latitude:decision==="approved"?lat:null,supervisor_longitude:decision==="approved"?lon:null,supervisor_location_accuracy:decision==="approved"?accuracy:null,location_verified_at:locationVerifiedAt}).in("id",rows.map((r:any)=>r.id));
  if(updateError)return NextResponse.json({error:"The weekly review could not be saved."},{status:500});
  return NextResponse.json({ok:true,decision,weekNumber:week,locationVerified:decision==="approved"});
 }catch{return NextResponse.json({error:"Unable to save the supervisor decision."},{status:500})}
}
