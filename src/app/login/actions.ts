"use server";

import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { configuredOAuthProviders } from "@/lib/oauth-providers";

export type LoginState = { error?: string };

export async function loginAction(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const email = formData.get("email");
  const password = formData.get("password");

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo: "/dashboard",
    });
    return {};
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") {
        return { error: "Invalid email or password." };
      }
      return { error: "Sign in failed. Please try again." };
    }
    // NEXT_REDIRECT is thrown by signIn() on success — rethrow so Next can handle it.
    throw error;
  }
}

/** Round 11 A4: the button always shows now, so a click on an unconfigured provider needs its own graceful landing instead of signIn() erroring out. */
export async function signInWithProviderAction(provider: "google" | "microsoft-entra-id") {
  const providers = configuredOAuthProviders();
  if (provider === "google" && !providers.google) redirect("/login?error=GoogleNotConfigured");
  if (provider === "microsoft-entra-id" && !providers.microsoft) redirect("/login?error=MicrosoftNotConfigured");
  await signIn(provider, { redirectTo: "/dashboard" });
}
