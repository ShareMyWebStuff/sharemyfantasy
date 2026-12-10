"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { requireEligibleMember } from "@/lib/members";
import { createMessageRepository, type Message } from "@/lib/messages/repository";
import { validateMessage, validateMessageReport } from "@/lib/messages/validation";

export type MessageActionState = { error?: string; ok?: true; message?: Message };

function refreshMessages(conversationId?: string) {
  revalidatePath("/messages");
  if (conversationId) revalidatePath(`/messages/${conversationId}`);
}

export async function openConversation(interestId: string): Promise<MessageActionState> {
  const { member } = await requireEligibleMember();
  let result;
  try { result = await createMessageRepository().openConversation(member.id, interestId); }
  catch { return { error: "We couldn't open the conversation. Please try again." }; }
  if (!result.ok) {
    if (result.reason === "blocked") return { error: "Contact is blocked between these members. A new acceptance cannot remove a block." };
    notFound();
  }
  refreshMessages(result.conversationId);
  redirect(`/messages/${result.conversationId}`);
}

export async function sendMessage(conversationId: string, _previous: MessageActionState, formData: FormData): Promise<MessageActionState> {
  let member;
  try { member = (await requireEligibleMember()).member; }
  catch (error) {
    // Deny the operation while retaining the controlled composer. Page reads
    // still follow the normal sign-in/onboarding redirects. Recognise Next's
    // installed redirect error, and preserve other framework control flow.
    if (!isRedirectError(error)) unstable_rethrow(error);
    return { error: "Sign in and complete member verification before sending. Your draft is still here." };
  }
  const checked = validateMessage({ body: formData.get("body"), clientToken: formData.get("clientToken") });
  if (!checked.ok) return { error: checked.error };
  let result;
  try { result = await createMessageRepository().sendMessage(member.id, conversationId, checked.value); }
  catch { return { error: "We couldn't send your message. Your draft is still here. Please try again." }; }
  if (!result.ok) {
    if (result.reason === "unavailable") notFound();
    if (result.reason === "blocked") return { error: "Contact is blocked. Neither member can send a message." };
    if (result.reason === "token_reused") return { error: "This send was already used for a different message. Reload the conversation, keeping a copy of your draft first." };
    return { error: "We couldn't send this message. Check its length and try again." };
  }
  refreshMessages(conversationId);
  return { ok: true, message: result.message };
}

export async function loadEarlierMessages(conversationId: string, cursor: string): Promise<{ messages: Message[]; nextCursor: string | null } | { error: string }> {
  const { member } = await requireEligibleMember();
  let thread;
  try { thread = await createMessageRepository().getConversation(member.id, conversationId, cursor); }
  catch { return { error: "We couldn't load earlier messages. Please try again." }; }
  if (!thread) notFound();
  return { messages: thread.messages, nextCursor: thread.nextCursor };
}

export async function blockMember(conversationId: string, _previous: MessageActionState, formData: FormData): Promise<MessageActionState> {
  const { member } = await requireEligibleMember();
  if (formData.get("confirm") !== "yes") return { error: "Confirm that you want to block this member." };
  let saved;
  try { saved = await createMessageRepository().blockMember(member.id, conversationId); }
  catch { return { error: "We couldn't block this member. Please try again." }; }
  if (!saved) notFound();
  refreshMessages(conversationId);
  revalidatePath("/invitations");
  redirect(`/messages/${conversationId}?notice=blocked`);
}

export async function reportMessage(conversationId: string, messageId: string, _previous: MessageActionState, formData: FormData): Promise<MessageActionState> {
  const { member } = await requireEligibleMember();
  const checked = validateMessageReport({ reason: formData.get("reason"), explanation: formData.get("explanation") });
  if (!checked.ok) return { error: checked.error };
  let result;
  try { result = await createMessageRepository().reportMessage(member.id, conversationId, messageId, checked.value); }
  catch { return { error: "We couldn't submit your report. Please try again." }; }
  if (!result.ok) {
    if (result.reason === "unavailable") notFound();
    return { error: "Check the reason and explanation, then try again." };
  }
  revalidatePath("/admin/message-reports");
  refreshMessages(conversationId);
  redirect(`/messages/${conversationId}?notice=reported`);
}
