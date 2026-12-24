import { z } from "zod";
import { CODE_PATTERN, normalizeCode } from "@/domain/codes";

/** Messages are keys of the `validation` namespace. They are translated when the form is refused. */
export const text = (max = 80) => z.string("required").trim().min(1, "required").max(max, "too_long");
export const optionalText = (max = 200) => z.string().trim().max(max, "too_long").default("");
export const code = () =>
  z
    .string("required")
    .transform(normalizeCode)
    .pipe(z.string().min(1, "required").regex(CODE_PATTERN, "code"));
export const optionalCode = () =>
  z
    .string()
    .default("")
    .transform(normalizeCode)
    .pipe(z.union([z.literal(""), z.string().regex(CODE_PATTERN, "code")], "code"));
export const id = () => z.uuid("choose");
export const optionalId = () => z.union([z.literal("").transform(() => null), z.uuid(), z.null()], "choose");
export const whole = (min: number, max: number) =>
  z
    .union([z.number(), z.string().trim().min(1, "required").transform(Number)], "required")
    .pipe(z.number("whole").int("whole").min(min, "too_small").max(max, "too_big"));

const DECIMAL = /^\d{1,8}([.,]\d{1,6})?$/;
export const decimal = ({ above, below = 100_000_000 }: { above?: number; below?: number } = {}) =>
  z
    .string("required")
    .trim()
    .min(1, "required")
    .regex(DECIMAL, "decimal")
    .transform((value) => value.replace(",", "."))
    .refine((value) => above === undefined || Number(value) > above, "above_zero")
    .refine((value) => Number(value) < below, "too_big_plain");
export const day = () => z.string("required").regex(/^\d{4}-\d{2}-\d{2}$/, "date");

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const clock = () =>
  z
    .string("required")
    .regex(CLOCK, "time")
    .transform((value) => {
      const [hours, minutes] = value.split(":").map(Number) as [number, number];
      return hours * 60 + minutes;
    });
export const optionalClock = () => z.union([z.literal("").transform(() => null), clock()], "time");
