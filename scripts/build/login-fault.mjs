/* Loaded into a build's server by login.mts's instructions: the calls to Supabase's LOGIN_FAULT_FILE names fail ("<how many times> <status, or 0 for a lost connection> <path>"). */
import { readFileSync, writeFileSync } from "node:fs";
const file = process.env.LOGIN_FAULT_FILE;
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (file) {
    const [times, status, path] = readFileSync(file, "utf8").split(" ");
    if (Number(times) > 0 && new URL(url, "http://localhost").pathname === path) {
      writeFileSync(file, `${times - 1} ${status} ${path}`);
      if (status === "0") throw new TypeError("fetch failed");
      return Response.json({ message: "down" }, { status: Number(status) });
    }
  }
  return real(input, init);
};
