import type { Message } from "@/lib/messages/repository";

/** Merge overlapping bounded pages and confirmed sends without duplicate rows. */
export function mergeMessageHistory(...pages: ReadonlyArray<ReadonlyArray<Message>>): Message[] {
  const messages = new Map<string, Message>();
  for (const page of pages) for (const message of page) messages.set(message.id, message);
  return [...messages.values()].sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime() ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}
