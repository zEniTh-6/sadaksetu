import { redirect } from "next/navigation";

// The login page sends staff who are signed in to their first page.
export default function HomePage() {
  redirect("/login");
}
