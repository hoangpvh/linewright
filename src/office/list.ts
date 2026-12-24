export function moved<T>(list: T[], index: number, by: 1 | -1): T[] {
  const next = [...list];
  const [taken] = next.splice(index, 1);
  next.splice(index + by, 0, taken!);
  return next;
}
