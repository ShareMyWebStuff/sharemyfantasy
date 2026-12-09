export function MemberAvatar({ username, size = "small" }: {
  username: string;
  size?: "small" | "large";
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-semibold text-secondary-foreground ${size === "large" ? "size-14 text-lg" : "size-8 text-xs"}`}
    >
      {username.slice(0, 2).toUpperCase()}
    </span>
  );
}
