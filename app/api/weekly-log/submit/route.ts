import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key||!service) return NextResponse.json({error:"Weekly log service is not configured."},{status:503});
  const session=createServerClient(url,key,{cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});
  const {data:{user},error}=await session.auth.getUser();
  if(error||!user) return NextResponse.json({error:"Sign in to submit your weekly log."},{status:401});
  const body=await request.json(); const week=Number(body.weekNumber);
  if(!Number.isInteger(week)||week<1||week>12) return NextResponse.json({error:"Choose a valid week."},{status:400});
  const admin=createSupabaseClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:student}=await admin.from("students").select("id").eq("profile_id",user.id).maybeSingle();
  if(!student) return NextResponse.json({error:"Student record not found."},{status:403});
  const {data:placement}=await admin.from("placements").select("id,start_date,end_date,status").eq("student_id",student.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(!placement||placement.status!=="active") return NextResponse.json({error:"Only an institution-approved active placement can submit weekly logs."},{status:409});
  const {data:rows,error:rowsError}=await admin.from("weekly_logs").select("id,student_confirmed,status,activity").eq("student_id",student.id).eq("placement_id",placement.id).eq("week_number",week);
  if(rowsError) return NextResponse.json({error:"Could not load weekly entries."},{status:500});
  if(!rows?.length) return NextResponse.json({error:"Add at least one daily entry before submitting."},{status:400});
  if(rows.some((r:any)=>r.status!=="draft"&&r.status!=="rejected")) return NextResponse.json({error:"This week has already been submitted or approved."},{status:409});
  if(rows.some((r:any)=>!r.student_confirmed||!r.activity?.trim())) return NextResponse.json({error:"Confirm every entry and describe the work before submission."},{status:400});
  const {error:updateError}=await admin.from("weekly_logs").update({status:"submitted",submitted_at:new Date().toISOString(),supervisor_comment:null,supervisor_name:null,reviewed_at:null}).in("id",rows.map((r:any)=>r.id));
  if(updateError) return NextResponse.json({error:"Could not submit the weekly report."},{status:500});
  return NextResponse.json({ok:true,submitted:rows.length});
}
