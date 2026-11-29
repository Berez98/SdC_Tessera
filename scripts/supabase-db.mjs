import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const projectRoot = new URL("../", import.meta.url);

export function getConfiguration(env = process.env) {
  const ref = env.SUPABASE_PROJECT_REF?.trim();
  const token = env.SUPABASE_ACCESS_TOKEN?.trim();

  if (!ref || !/^[a-z0-9]{20}$/.test(ref)) {
    throw new Error("SUPABASE_PROJECT_REF deve contenere il ref del progetto (20 caratteri).");
  }
  if (!token) {
    throw new Error("Configura SUPABASE_ACCESS_TOKEN in .env.local; non inserirlo in chat.");
  }
  if (!env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new Error("Configura NEXT_PUBLIC_SUPABASE_URL in .env.local.");
  }

  const projectUrl = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
  if (
    projectUrl.protocol !== "https:" ||
    projectUrl.hostname !== `${ref}.supabase.co`
  ) {
    throw new Error("Project ref e URL Supabase non coincidono: nessuna richiesta eseguita.");
  }

  return { ref, token };
}

export async function managementRequest(config, endpoint, query) {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${config.ref}/${endpoint}`,
    {
      method: query === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: query === undefined
        ? undefined
        : JSON.stringify({ query, read_only: false }),
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    },
  );

  if (!response.ok) {
    const detail = (await response.text()).replaceAll(config.token, "[REDACTED]");
    throw new Error(
      `Supabase Management API HTTP ${response.status}: ${detail.slice(0, 1000)}`,
    );
  }

  return response.json();
}

export function extractTypes(data) {
  if (
    typeof data !== "object" ||
    data === null ||
    typeof data.types !== "string" ||
    !/\bexport (type|interface) Database\b/.test(data.types) ||
    !/\bprofiles\b/.test(data.types) ||
    !/\bis_admin\b/.test(data.types)
  ) {
    throw new Error(
      "Risposta tipi inattesa o schema auth-and-roles assente; nessun file scritto.",
    );
  }

  return data.types;
}

async function main() {
  const command = process.argv[2];
  if (!["migrate", "verify", "types"].includes(command)) {
    throw new Error("Comando richiesto: migrate, verify oppure types.");
  }
  const config = getConfiguration();

  if (command === "types") {
    const types = extractTypes(
      await managementRequest(config, "types/typescript?included_schemas=public"),
    );
    const output = new URL("lib/supabase/database.types.ts", projectRoot);
    const temporary = new URL("lib/supabase/database.types.ts.tmp", projectRoot);
    await mkdir(new URL("lib/supabase/", projectRoot), { recursive: true });
    await writeFile(temporary, types, "utf8");
    await rename(temporary, output);
    console.log("Tipi generati dal database in lib/supabase/database.types.ts.");
    return;
  }

  const sqlPath = command === "migrate"
    ? "supabase/migrations/20261129180654_auth_and_roles.sql"
    : "supabase/tests/auth_and_roles.sql";
  const query = await readFile(new URL(sqlPath, projectRoot), "utf8");
  await managementRequest(config, "database/query", query);
  console.log(
    command === "migrate"
      ? "Migration auth-and-roles applicata."
      : "Test SQL completati senza errori; fixture annullate con ROLLBACK.",
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
