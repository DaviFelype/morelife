declare function serve(options: { hostname: string; port: number }): void;

// ruleid: ts-no-bind-all
serve({ hostname: "0.0.0.0", port: 7400 });

// ok: ts-no-bind-all
serve({ hostname: "127.0.0.1", port: 7400 });
