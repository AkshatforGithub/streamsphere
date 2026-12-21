"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useDemoUser } from "@/lib/session";

export default function Index() {
  const user = useDemoUser();
  const router = useRouter();
  useEffect(() => {
    if (user !== undefined) router.replace(user ? homeFor(user) : "/login");
  }, [user, router]);
  return null;
}
