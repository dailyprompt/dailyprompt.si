import { confirmSubscription } from "@/lib/subscriptions";

export async function POST(request: Request) {
  return confirmSubscription(request);
}
