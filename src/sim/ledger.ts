/** Every treasury change goes through here, so income and spending can be explained. */
import type { Country } from "./admin";

export function gold(c: Country, source: string, amount: number): void {
  c.treasury += amount;
  const l = (c.ledger ??= {});
  l[source] = (l[source] ?? 0) + amount;
}
