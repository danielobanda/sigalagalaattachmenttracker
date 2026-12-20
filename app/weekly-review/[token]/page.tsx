import { WeeklySupervisorReview } from "@/components/WeeklySupervisorReview";
export default async function Page({params}:{params:Promise<{token:string}>}) { const {token}=await params; return <WeeklySupervisorReview token={token}/>; }
