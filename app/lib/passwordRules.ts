export const passwordMinimum = 12;

/** Returns what is wrong with a new password, or null. Used by page and API. */
export function passwordProblem(password: unknown) {
  if (typeof password !== "string" || password.length < passwordMinimum) {
    return `Use at least ${passwordMinimum} characters.`;
  }
  // Supabase hashes with bcrypt, which cannot take more than 72 bytes.
  if (new TextEncoder().encode(password).length > 72) return "Use a shorter password.";
  return null;
}
