import {NextRequest,NextResponse} from "next/server";
import {createServerClient} from "@supabase/ssr";
import {createClient as createSupabaseClient} from "@supabase/supabase-js";
export const runtime="nodejs";
async function getCtx(request:NextRequest){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key||!service)return{response:NextResponse.json({error:"Assessment service is not configured."},{status:503})};const session=createServerClient(url,key,{cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});const {data:{user},error}=await session.auth.getUser();if(error||!user)return{response:NextResponse.json({error:"Sign in to access assessments."},{status:401})};const db=createSupabaseClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});const {data:actor}=await db.from("profiles").select("id,role,department_id,is_active,full_name").eq("id",user.id).maybeSingle();if(!actor?.is_active)return{response:NextResponse.json({error:"Your account is inactive."},{status:403})};return{db,user,actor}}
async function signAssessmentRows(db:any,rows:any[]){return await Promise.all(rows.map(async row=>{if(!row.stamp_url)return row;const {data}=await db.storage.from("attachment-documents").createSignedUrl(row.stamp_url,3600);return{...row,stamp_url_signed:data?.signedUrl||null}}))}
export async function GET(request:NextRequest){try{const c=await getCtx(request);if("response"in c)return c.response;if(c.actor.role==="student"){const {data:student}=await c.db.from("students").select("id").eq("profile_id",c.user.id).maybeSingle();if(!student)return NextResponse.json({error:"Student record not found."},{status:404});const {data:placements}=await c.db.from("placements").select("id,start_date,end_date,status,organizations(name)").eq("student_id",student.id).order("created_at",{ascending:false});const ids=(placements||[]).map((p:any)=>p.id);const {data:assessments}=ids.length?await c.db.from("assessments").select("*").in("placement_id",ids).order("created_at",{ascending:false}):{data:[]};const signedAssessments=await signAssessmentRows(c.db,assessments||[]);return NextResponse.json({mode:"student",placements:placements||[],assessments:signedAssessments},{headers:{"Cache-Control":"no-store"}})}
 if(!["admin","ilo","hod","dilo"].includes(c.actor.role))return NextResponse.json({error:"Your role cannot access college assessments."},{status:403});const {data:all,error}=await c.db.from("placements").select("id,start_date,end_date,status,academic_supervisor_id,students(id,full_name,admission_number,course,department_id),organizations(name)").order("created_at",{ascending:false});if(error)return NextResponse.json({error:"Could not load assigned students."},{status:500});const placements=(all||[]).map((p:any)=>({...p,student:Array.isArray(p.students)?p.students[0]:p.students})).filter((p:any)=>["admin","ilo"].includes(c.actor.role)||p.academic_supervisor_id===c.user.id);const ids=placements.map((p:any)=>p.id);const {data:assessments}=ids.length?await c.db.from("assessments").select("*").in("placement_id",ids).order("created_at",{ascending:false}):{data:[]};const signedAssessments=await signAssessmentRows(c.db,assessments||[]);return NextResponse.json({mode:"college",placements,assessments:signedAssessments},{headers:{"Cache-Control":"no-store"}})
 }catch{return NextResponse.json({error:"Unable to load assessments."},{status:500})}}
export async function POST(request:NextRequest){
 try{
  const c=await getCtx(request);if("response"in c)return c.response;
  if(!["admin","ilo","hod","dilo"].includes(c.actor.role))return NextResponse.json({error:"Only authorised college staff can submit college assessments."},{status:403});
  const body=await request.json();
  const placementId=typeof body.placementId==="string"?body.placementId:"";
  const signature=typeof body.signature==="string"?body.signature.trim():"";
  const comments=typeof body.comment==="string"?body.comment.trim():"";
  const scores=body.scores||{};
  const keys=["attendance","punctuality","skills","attitude","report_quality"];
  const stampUrl=typeof body.stampUrl==="string"?body.stampUrl.slice(0,500):null;
  const stampName=typeof body.stampName==="string"?body.stampName.slice(0,180):"";
  const stampMimeType=typeof body.stampMimeType==="string"?body.stampMimeType:"";
  const stampSize=Number(body.stampSize)||0;
  if(!placementId||signature.length<2||signature.length>160||comments.length>3000||keys.some(k=>!Number.isInteger(scores[k])||scores[k]<0||scores[k]>20))return NextResponse.json({error:"Enter a signature and a score from 0 to 20 for each assessment category."},{status:400});
  if(!stampUrl)return NextResponse.json({error:"Upload the official college assessor stamp."},{status:400});
  if(stampUrl&&(!stampUrl.startsWith(c.user.id+"/")||stampUrl.includes("..")||!["image/png","image/jpeg","image/webp"].includes(stampMimeType)||stampSize<1||stampSize>5*1024*1024||!stampName))return NextResponse.json({error:"Upload a valid image stamp up to 5 MB."},{status:400});
  const {data:placement}=await c.db.from("placements").select("id,student_id,academic_supervisor_id").eq("id",placementId).maybeSingle();
  if(!placement)return NextResponse.json({error:"Placement not found."},{status:404});
  if(!["admin","ilo"].includes(c.actor.role)&&placement.academic_supervisor_id!==c.user.id)return NextResponse.json({error:"You can assess only students assigned to you."},{status:403});
  const total=keys.reduce((sum,k)=>sum+scores[k],0);
  if(stampUrl){
   const {error:docError}=await c.db.from("attachment_documents").insert({student_id:placement.student_id,placement_id:placementId,uploaded_by:c.user.id,bucket_id:"attachment-documents",object_path:stampUrl,original_name:stampName,mime_type:stampMimeType,size_bytes:stampSize,document_type:"College Assessment Stamp"});
   if(docError)return NextResponse.json({error:"Stamp image metadata could not be saved."},{status:500});
  }
  const payload={placement_id:placementId,assessment_type:"college",assessor_type:"college",assessor_name:c.actor.full_name,assessor_id:c.user.id,scores_json:scores,total_score:total,score:total,comments,signature,assessment_date:typeof body.assessmentDate==="string"?body.assessmentDate:new Date().toISOString().slice(0,10),assessed_at:new Date().toISOString(),stamp_url:stampUrl};
  const {data:existing}=await c.db.from("assessments").select("id").eq("placement_id",placementId).eq("assessor_type","college").maybeSingle();
  const result=existing?await c.db.from("assessments").update(payload).eq("id",existing.id).select("id").single():await c.db.from("assessments").insert(payload).select("id").single();
  if(result.error)return NextResponse.json({error:"College assessment could not be saved."},{status:500});
  return NextResponse.json({ok:true,totalScore:total});
 }catch{return NextResponse.json({error:"Unable to save college assessment."},{status:500})}
}
