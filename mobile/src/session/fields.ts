// A number is often pasted with the country code or a leading zero.
export function cleanPhone(text: string): string {
  return text
    .replace(/\D/g, "")
    .replace(/^(91|0)(?=\d{10}$)/, "")
    .slice(0, 10);
}

// The same rules as the API, so that a mistake shows next to its field.
export function phoneProblem(phone: string): string | undefined {
  return /^[6-9]\d{9}$/.test(phone)
    ? undefined
    : "Enter a 10-digit Indian mobile number";
}

export function nameProblem(name: string): string | undefined {
  const { length } = name.trim();
  if (length < 2) {
    return "Enter your full name";
  }
  return length > 100 ? "Use at most 100 characters" : undefined;
}

export function passwordProblem(password: string): string | undefined {
  if (password.length < 8) {
    return "Use at least 8 characters";
  }
  if (new TextEncoder().encode(password).length > 72) {
    return "Use a shorter password";
  }
  return /\p{L}/u.test(password) && /\d/.test(password)
    ? undefined
    : "Use at least one letter and one digit";
}
