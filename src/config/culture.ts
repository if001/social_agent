import { readFile } from "node:fs/promises";

import { parse } from "yaml";

import { CultureFileSchema, type CultureFile } from "../domain/contracts.js";

export async function loadCultureFile(path: string): Promise<CultureFile> {
  return CultureFileSchema.parse(parse(await readFile(path, "utf8")));
}
