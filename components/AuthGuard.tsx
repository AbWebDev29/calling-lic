"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import WorkspaceSkeleton from "./WorkspaceSkeleton";

// Reads the stored session instead of calling the auth server on every load.
// Row level security still checks the token on each query.
export default function AuthGuard({ children }: { children: (userId: string) => React.ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
      if (!session) router.replace("/login");
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  return userId ? children(userId) : <WorkspaceSkeleton />;
}
