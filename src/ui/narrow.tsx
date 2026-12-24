import type { ReactNode } from "react";

/** One question on the page: sign in, pair a tablet, accept an invitation. */
export function Narrow({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md px-5 py-12 sm:py-20">
      <div className="border-t-4 border-ink pt-6">{children}</div>
    </div>
  );
}
