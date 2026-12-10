import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AuthShell } from "@/components/brand/auth-shell";
import { LoginForm } from "./login-form";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (session?.user) redirect("/dashboard");
  const { error } = await searchParams;

  return (
    <AuthShell>
      <LoginForm error={error} />
    </AuthShell>
  );
}
