/** E-mail addresses as people type them. Pure, so a form and a service read them the same way. */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function isValidEmail(email: string) {
  return EMAIL.test(email);
}
