"use client";

import AuthGuard from "@/components/AuthGuard";
import Workspace from "@/components/Workspace";

export default function DashboardPage() {
  return <AuthGuard>{userId => <Workspace key={userId} userId={userId} />}</AuthGuard>;
}
