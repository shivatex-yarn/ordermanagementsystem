import { ExecutiveDashboard } from "@/components/dashboard/executive-dashboard";

/** The Division head's own dashboard: the executive view, limited to their divisions. */
export default function HeadDashboard() {
  return <ExecutiveDashboard forHead />;
}
