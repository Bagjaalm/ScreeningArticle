"use client";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { sb } from "@/lib/supabase";
import { useAuth } from "./auth";
import { Avatar, Logo } from "./ui";

export function AppHeader({ children }: { children?: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const name = (user?.user_metadata?.full_name as string) || user?.email || "";
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-stone-200 bg-white px-4">
      <Link href="/reviews"><Logo /></Link>
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
      {user && (
        <div className="flex items-center gap-2">
          <Avatar name={name} id={user.id} size={28} />
          <button
            title="Sign out"
            className="rounded p-1.5 text-stone-500 hover:bg-stone-100"
            onClick={async () => {
              await sb().auth.signOut();
              router.replace("/login");
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      )}
    </header>
  );
}
