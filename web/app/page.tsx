import { redirect } from "next/navigation";

// Until the dashboard has a first screen.
export default function HomePage() {
  redirect("/design-system");
}
