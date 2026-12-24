"use client";

import { useEffect } from "react";
import { reportError } from "@/monitoring/report";
import "./globals.css";

/** The last resort when even the page frame failed, so it cannot know the language and says it in both. */
export default function GlobalError({ error }: { error: Error }) {
  useEffect(() => reportError(error), [error]);
  return (
    <html lang="en">
      <body>
        <main className="mx-auto max-w-md px-5 py-20">
          <h1 className="border-t-4 border-ink pt-6 text-4xl">Something went wrong</h1>
          <p className="mt-4 text-ink-2">Our side failed. Reload the page to try again.</p>
          <p lang="vi" className="mt-2 text-ink-2">
            Hệ thống gặp lỗi. Hãy tải lại trang để thử lại.
          </p>
          <button
            type="button"
            className="mt-6 min-h-11 rounded bg-ink px-5 font-semibold text-white"
            onClick={() => window.location.reload()}
          >
            Reload <span lang="vi">/ Tải lại</span>
          </button>
        </main>
      </body>
    </html>
  );
}
