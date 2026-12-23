export default function WorkspaceSkeleton() {
  return (
    <div className="shell" aria-busy="true">
      <div className="topbar" />
      <main className="content">
        <p className="sr-only" role="status">Loading your leads</p>
        <LeadRowsSkeleton />
      </main>
    </div>
  );
}

export function LeadRowsSkeleton() {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => <div key={i} />)}
    </div>
  );
}
