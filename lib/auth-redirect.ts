export const NIMEWAVE_AUTH_REDIRECT_URL = "nimewave://auth";
// Legacy alias, keep for compatibility with older imports; value is NimeWave.
export const ANIRAKU_AUTH_REDIRECT_URL = NIMEWAVE_AUTH_REDIRECT_URL;

export function signUpVerificationNotice(email: string) {
  const destination = email.trim() || "your email address";
  return `We sent a confirmation email to ${destination}. Open it and select Confirm email address to finish setting up your account. If it is not there after a few minutes, please check Spam or Junk.`;
}

export function verificationResentNotice(email: string) {
  const destination = email.trim() || "your email address";
  return `We sent another confirmation email to ${destination}. Please use that email to finish setting up your account.`;
}

export function readCallbackValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
