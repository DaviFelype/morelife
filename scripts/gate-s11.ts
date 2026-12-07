// Gate S11: Semgrep must reject SQL built from a string.
import { DatabaseSync } from "node:sqlite";

export function remove(category: string): void {
  new DatabaseSync(":memory:").exec(`DELETE FROM postings WHERE category = '${category}'`);
}
