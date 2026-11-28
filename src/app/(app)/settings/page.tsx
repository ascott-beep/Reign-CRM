import { redirect } from "next/navigation";

/** Round 6 U6: /settings used to land on Users (admin-only); it should default to My profile, which every signed-in person has. */
export default function SettingsIndexPage() {
  redirect("/settings/profile");
}
