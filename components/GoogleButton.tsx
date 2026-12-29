"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Props = {
  label?: string;
  className?: string;
  next?: string;
};

export default function GoogleButton({
  label = "Začít zdarma přes Google",
  className = "btn-primary w-full",
  next = "/dashboard",
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin() {
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const safeNext = next.startsWith("/") ? next : "/dashboard";
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (authError) throw authError;
    } catch (err) {
      setLoading(false);
      setError(err instanceof Error ? err.message : "Přihlášení se nepovedlo.");
    }
  }

  return (
    <div className={className.includes("w-full") ? "w-full" : ""}>
      <button type="button" onClick={handleLogin} disabled={loading} className={className}>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
        )}
        {loading ? "Přesměrovávám na Google…" : label}
      </button>
      {error && (
        <p className="mt-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
