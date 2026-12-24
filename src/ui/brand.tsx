import { product } from "@/config/product";

export function Brand({ size = "md" }: { size?: "md" | "sm" }) {
  return (
    <span
      className="inline-flex items-center gap-2 font-head font-bold tracking-tight"
      style={{ fontSize: size === "md" ? "1.5rem" : "1.25rem" }}
    >
      <svg
        viewBox="0 0 34 16"
        width={size === "md" ? 38 : 32}
        height={size === "md" ? 18 : 15}
        aria-hidden="true"
      >
        <path d="M0 8h34" stroke="currentColor" strokeWidth="2.5" />
        <rect x="3" y="2.5" width="11" height="11" fill="currentColor" />
        <path d="M25 0.5 32.5 8 25 15.5 17.5 8z" fill="#f2a900" />
      </svg>
      {product.name}
    </span>
  );
}
