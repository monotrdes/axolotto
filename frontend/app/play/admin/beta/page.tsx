import CampaignAdmin from "@/components/campaign/CampaignAdmin";
import { CampaignAuthProvider } from "@/components/campaign/CampaignAuthProvider";
import "@/components/campaign/campaign.css";
import "@/components/campaign/campaign-v3.css";

export default function CampaignAdminPage() {
  return <CampaignAuthProvider><CampaignAdmin /></CampaignAuthProvider>;
}
