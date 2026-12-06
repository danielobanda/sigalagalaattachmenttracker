import { SupervisorWorkReview } from "@/components/SupervisorWorkReview";

export default async function VerifyWorkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SupervisorWorkReview token={token} />;
}
