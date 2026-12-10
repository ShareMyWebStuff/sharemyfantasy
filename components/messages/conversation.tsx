"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadEarlierMessages, sendMessage, type MessageActionState } from "@/app/(member)/messages/actions";
import { Button } from "@/components/ui/button";
import type { ConversationThread, Message } from "@/lib/messages/repository";
import { MESSAGE_LIMIT, normalizeMessageText } from "@/lib/messages/validation";
import { mergeMessageHistory } from "./message-history";

type HistoryState = { source: Message[]; earlier: Message[]; confirmed: Message[]; nextCursor: string | null };

export function Conversation({ thread, initialClientToken }: { thread: ConversationThread; initialClientToken: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [clientToken, setClientToken] = useState(initialClientToken);
  const [history, setHistory] = useState<HistoryState>({ source: thread.messages, earlier: [], confirmed: [], nextCursor: thread.nextCursor });
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [refreshing, startRefresh] = useTransition();

  // A refresh returns a fresh bounded recent page. Reset only pagination;
  // composer text and its retry token stay in this account/thread's state.
  if (history.source !== thread.messages) {
    setHistory({ source: thread.messages, earlier: [], confirmed: [], nextCursor: thread.nextCursor });
  }

  const [state, action, sending] = useActionState<MessageActionState, FormData>(async (_previous, data) => {
    try {
      // Keep the previous result (which can contain a saved message) local.
      // Only FormData carries the submitted body across the action boundary.
      const result = await sendMessage(thread.id, {}, data);
      if (result.ok && result.message) {
        const saved = result.message;
        setHistory((current) => ({ ...current, confirmed: mergeMessageHistory(current.confirmed, [saved]) }));
        const submitted = data.get("body");
        const submittedBody = typeof submitted === "string" ? normalizeMessageText(submitted) : "";
        if (saved.body === submittedBody) setBody((current) => normalizeMessageText(current) === submittedBody ? "" : current);
        setClientToken(crypto.randomUUID());
        router.refresh();
      }
      return result;
    } catch {
      return { error: "We couldn't send your message. Your draft is still here; check your connection and try again." };
    }
  }, {});

  async function loadEarlier() {
    const cursor = history.nextCursor;
    if (!cursor || loadingEarlier || refreshing) return;
    const source = history.source;
    setHistoryError("");
    setLoadingEarlier(true);
    try {
      const result = await loadEarlierMessages(thread.id, cursor);
      if ("error" in result) { setHistoryError(result.error); return; }
      setHistory((current) => current.source === source ? {
        ...current, earlier: mergeMessageHistory(result.messages, current.earlier), nextCursor: result.nextCursor,
      } : current);
    } catch { setHistoryError("Earlier messages could not be loaded. Please try again."); }
    finally { setLoadingEarlier(false); }
  }

  const messages = mergeMessageHistory(history.earlier, thread.messages, history.confirmed);
  return <>
    <div className="mt-5 flex flex-wrap items-center gap-4">
      <Button type="button" variant="outline" disabled={refreshing || sending || loadingEarlier} onClick={() => { setHistoryError(""); startRefresh(() => router.refresh()); }} className="h-11 px-4">{refreshing ? "Refreshing…" : "Refresh"}</Button>
      <p className="text-xs leading-6 text-muted-foreground">Refresh to check for replies. Anything you are typing stays here.</p>
    </div>
    <section aria-labelledby="message-history-heading" className="mt-6">
      <h2 id="message-history-heading" className="text-lg font-semibold">Messages</h2>
      {history.nextCursor ? <Button type="button" variant="outline" disabled={loadingEarlier || refreshing || sending} onClick={loadEarlier} className="mt-4 h-11 px-4">{loadingEarlier ? "Loading…" : "Load earlier messages"}</Button> : null}
      {historyError ? <p role="alert" className="mt-3 text-sm leading-6 text-destructive">{historyError}</p> : null}
      {messages.length ? <ol aria-label="Message history" className="mt-5 space-y-4">{messages.map((message) => <li key={message.id} id={`message-${message.id}`} className={`max-w-full rounded-xl border border-border p-4 sm:p-5 ${message.mine ? "ml-5 bg-secondary/50 sm:ml-12" : "mr-5 bg-card sm:mr-12"}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="break-words text-sm font-semibold">{message.mine ? "You" : thread.other.username}</p>
          <time dateTime={message.createdAt.toISOString()} className="text-xs leading-6 text-muted-foreground">{message.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time>
        </div>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7">{message.body}</p>
        {!message.mine ? <Link href={`/messages/${thread.id}/report/${message.id}`} prefetch={false} aria-label={`Report message sent ${message.createdAt.toLocaleString("en-GB", { timeZone: "Europe/London" })}`} className="mt-3 inline-block rounded text-xs underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Report message</Link> : null}
      </li>)}</ol> : <p className="mt-5 text-sm leading-6 text-muted-foreground">No messages yet. Either of you can send the first message.</p>}
    </section>

    <section aria-labelledby="compose-message-heading" className="mt-8 border-t border-border pt-6">
      <h2 id="compose-message-heading" className="text-lg font-semibold">Send a message</h2>
      {!thread.canSend ? <p role="status" className="mt-3 text-sm leading-6 font-medium">{thread.blocked ? "Messaging is blocked in both directions. You can still read the history and report a received message." : "Messages cannot be sent to this member right now. Existing history remains available."}</p> : null}
      <form action={action} aria-busy={sending} className="mt-4 space-y-3">
        <input type="hidden" name="clientToken" value={clientToken} />
        <label htmlFor="message-body" className="block text-sm font-medium">Message</label>
        <textarea id="message-body" name="body" rows={5} value={body} onChange={(event) => setBody(event.target.value)} maxLength={MESSAGE_LIMIT} required disabled={sending || !thread.canSend} aria-describedby="message-help message-feedback" aria-invalid={Boolean(state.error)} className="block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:opacity-60" />
        <p id="message-help" className="text-xs leading-6 text-muted-foreground">Plain text, up to {MESSAGE_LIMIT.toLocaleString("en-GB")} characters. {body.length.toLocaleString("en-GB")} / {MESSAGE_LIMIT.toLocaleString("en-GB")}</p>
        <div id="message-feedback" aria-live="polite">
          {state.error ? <p role="alert" className="text-sm leading-6 text-destructive">{state.error}</p> : null}
          {state.ok && !state.error ? <p role="status" className="text-sm leading-6 font-medium">Message sent.</p> : null}
        </div>
        <Button type="submit" disabled={sending || !thread.canSend} className="h-11 px-5">{sending ? "Sending…" : "Send"}</Button>
      </form>
    </section>
  </>;
}
