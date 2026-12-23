import Link from "next/link";
import { Phone } from "lucide-react";
import StatusPill from "@/components/StatusPill";

const SAMPLE_LEADS = [
  { name: "Ananya Sharma", phone: "98765 43210", status: "Positive" },
  { name: "Rohan Kapoor", phone: "91234 56780", status: "Not Picked" },
  { name: "Meera Patel", phone: "99887 76655", status: "Negative" },
];

export default function Home() {
  return (
    <div className="landing">
      <header data-ui="H1">
        <span className="brand">LeadTrack</span>
        <Link href="/login">Sign in</Link>
      </header>
      <main>
        <div className="landing-copy" data-ui="H2">
          <h1>Call every lead. Know where each one stands.</h1>
          <p>Upload your list, call from your phone and mark each call Positive, Negative or Not Picked.</p>
          <div className="landing-actions">
            <Link href="/login?mode=signup" className="button call-colour">Create account</Link>
            <Link href="/login" className="button on-navy">Sign in</Link>
          </div>
        </div>
        <ul className="sample-leads" aria-label="Sample leads" data-ui="H3">
          {SAMPLE_LEADS.map(lead => (
            <li key={lead.name}>
              <div><strong>{lead.name}</strong><span className="phone">{lead.phone}</span><StatusPill status={lead.status} /></div>
              <span className="call-button" aria-hidden="true"><Phone size={20} /></span>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
