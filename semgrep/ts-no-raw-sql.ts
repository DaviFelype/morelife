declare const db: {
  exec(sql: string): void;
  prepare(sql: string): { all(...values: unknown[]): unknown[] };
};
declare const sql: { raw(text: string): unknown };
declare const category: string;

// ruleid: ts-no-raw-sql
db.exec(`DELETE FROM postings WHERE category = '${category}'`);

// ruleid: ts-no-raw-sql
db.prepare("SELECT * FROM accounts WHERE name = '" + category + "'");

// ruleid: ts-no-raw-sql
sql.raw(category);

// ok: ts-no-raw-sql
db.prepare("SELECT * FROM accounts WHERE name = ?").all(category);

// ok: ts-no-raw-sql
db.exec("PRAGMA journal_mode = WAL");

// ok: ts-no-raw-sql
/^[a-z]+$/.exec(`${category}`);
