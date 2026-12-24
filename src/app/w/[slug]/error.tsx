"use client";

import { Failure } from "@/ui/failure";

export default function OfficeError({ error, reset }: { error: Error; reset: () => void }) {
  return <Failure error={error} retry={reset} />;
}
