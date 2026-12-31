export interface User {
  id: number;
  role: "CITIZEN" | "CONTRACTOR" | "OFFICER" | "ADMIN";
  fullName: string;
}

export function homePath(user: User): string {
  return user.role === "ADMIN" ? "/overview" : "/review";
}
