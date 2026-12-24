import { notFound } from "next/navigation";

/** Keeps the menu of the workshop around a wrong address inside it. */
export default function MissingPage() {
  notFound();
}
