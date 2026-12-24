const APP_ROLE = "linewright_app";

/** A pooler hands the connection to somebody else after each transaction, so LISTEN and advisory locks get lost. */
export function assertOwnerAddress(address: string): void {
  const { protocol, hostname, password } = new URL(address);
  if (!protocol.startsWith("postgres") || !password)
    throw new Error("This is not the full address of a database");
  if (hostname.includes("-pooler"))
    throw new Error("This is the pooled address. Switch connection pooling off and copy it again");
}

/** The same database for the role that cannot bypass row-level security. */
export function appAddress(ownerAddress: string, password: string): string {
  const url = new URL(ownerAddress);
  url.username = APP_ROLE;
  url.password = password;
  url.search = "?sslmode=verify-full";
  return url.toString();
}
