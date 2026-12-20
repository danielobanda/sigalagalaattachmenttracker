import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
export const runtime = "nodejs";
async function context(request:NextRequest){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key||!service) return {response:NextResponse.json({error:"Student profile service is not configured."},{status:503})};
 const session=createServerClient(url,key,{cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});
 const {data:{user},error}=await session.auth.getUser();
 if(error||!user) return {response:NextResponse.json({error:"Sign in to access your profile."},{status:401})};
 const admin=createSupabaseClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
 const {data:actor}=await admin.from("profiles").select("role,is_active").eq("id",user.id).maybeSingle();
 if(!actor?.is_active||actor.role!=="student") return {response:NextResponse.json({error:"Only active student accounts can edit student profiles."},{status:403})};
 const {data:student,error:studentError}=await admin.from("students").select("id,profile_id,full_name,admission_number,id_number,phone,campus,year_of_study,postal_address,email,course,department_id,departments(name)").eq("profile_id",user.id).maybeSingle();
 if(studentError||!student) return {response:NextResponse.json({error:"Your student register record could not be found. Contact the Registrar."},{status:404})};
 return {admin,user,student};
}
export async function GET(request:NextRequest){try{const c=await context(request);if("response"in c)return c.response;const s=c.student;const complete=Boolean(s.full_name?.trim()&&s.admission_number?.trim()&&s.id_number?.trim()&&s.phone?.trim()&&s.campus?.trim()&&s.year_of_study?.trim()&&s.postal_address?.trim()&&s.email?.trim()&&s.course?.trim()&&s.department_id);return NextResponse.json({student:s,profileComplete:complete},{headers:{"Cache-Control":"no-store"}})}catch{return NextResponse.json({error:"Unable to load your student profile."},{status:500})}}
export async function PATCH(request:NextRequest){try{const c=await context(request);if("response"in c)return c.response;const body=await request.json();const fullName=typeof body.fullName==="string"?body.fullName.trim():"";const idNumber=typeof body.idNumber==="string"?body.idNumber.trim():"";const phone=typeof body.phone==="string"?body.phone.trim():"";const campus=typeof body.campus==="string"?body.campus.trim():"";const year=typeof body.yearOfStudy==="string"?body.yearOfStudy.trim():"";const postal=typeof body.postalAddress==="string"?body.postalAddress.trim():"";const email=typeof body.traineeEmail==="string"?body.traineeEmail.trim().toLowerCase():"";
 if(fullName.length<3||fullName.length>160||idNumber.length<6||idNumber.length>12||!/^[0-9]+$/.test(idNumber)||phone.replace(/\D/g,"").length<9||phone.replace(/\D/g,"").length>15||campus.length<2||campus.length>120||year.length<1||year.length>40||postal.length<3||postal.length>160||email.length>180||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return NextResponse.json({error:"Check the name, ID number, mobile number, campus, year of study, postal address and trainee email."},{status:400});
 const {error}=await c.admin.from("students").update({full_name:fullName,id_number:idNumber,phone,campus,year_of_study:year,postal_address:postal,email}).eq("id",c.student.id).eq("profile_id",c.user.id);
 if(error)return NextResponse.json({error:"Your profile could not be saved. "+error.message},{status:500});
 await c.admin.from("profiles").update({full_name:fullName,phone,contact_email:email}).eq("id",c.user.id);
 return NextResponse.json({ok:true,message:"Student profile saved."},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Unable to save your student profile."},{status:500})}}
