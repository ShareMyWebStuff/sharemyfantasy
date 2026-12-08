import "server-only";
import { APIError } from "better-auth/api";
import { Resend } from "resend";

export async function sendSignInCode(email: string, code: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!key || !from) throw deliveryError();
  try {
    const { error } = await new Resend(key).emails.send({
      from,
      to: email,
      subject: "Your sign-in code",
      text: `Your sign-in code is ${code}. It expires in 5 minutes and can be used once. If you did not request this code, you can ignore this email.`,
    });
    if (error) throw deliveryError();
  } catch {
    // Do not log provider exceptions: they can include recipients or bodies.
    throw deliveryError();
  }
}

function deliveryError() {
  return new APIError("SERVICE_UNAVAILABLE", {
    code: "EMAIL_DELIVERY_FAILED",
    message: "Unable to send a code right now. Please try again later.",
  });
}
