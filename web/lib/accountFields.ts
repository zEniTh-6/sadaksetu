import { messages } from "@/messages";

const { accountFields } = messages;

// The same rules as in the API, so that a mistake shows next to its field.
export function nameError(name: string): string | undefined {
  return name.trim().length < 2 ? accountFields.nameWrong : undefined;
}

export function phoneError(phone: string): string | undefined {
  return /^[6-9]\d{9}$/.test(phone) ? undefined : accountFields.phoneWrong;
}

export function passwordError(password: string): string | undefined {
  const isGood =
    password.length >= 8 && /\p{L}/u.test(password) && /\d/.test(password);
  return isGood ? undefined : accountFields.passwordWrong;
}
