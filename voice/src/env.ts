import { fileURLToPath } from "node:url";
import { config } from "dotenv";

export const repoRoot = new URL("../../", import.meta.url);

export function loadEnv(): void {
  config({ path: fileURLToPath(new URL(".env", repoRoot)), quiet: true });
}

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in the repository .env file.`);
  return value;
}
