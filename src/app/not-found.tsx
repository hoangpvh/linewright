import Link from "next/link";
import { product } from "@/config/product";
import { Brand } from "@/ui/brand";
import { Missing } from "@/ui/missing";

export default function NotFound() {
  return (
    <>
      <header className="bg-steel px-5 py-3 text-on-steel">
        <Link href="/" aria-label={product.name} className="inline-block no-underline">
          <Brand />
        </Link>
      </header>
      <main>
        <Missing />
      </main>
    </>
  );
}
