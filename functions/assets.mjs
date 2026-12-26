import { cpSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

function fail(path, reason) {
  return new Error(`deploy asset ${path}: ${reason}`);
}

// The raw deployAssets field of the kit package.json as a list of entries: absent means none.
export function parseDeployAssets(value) {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || entry === "")) {
    throw new Error("deployAssets in package.json must be an array of non-empty strings");
  }
  return value;
}

// The key two bundle names collide on: the same name ignoring case (approximating case folding) and Unicode normalisation.
function nameKey(name) {
  return name.normalize("NFC").toLowerCase().toUpperCase().toLowerCase();
}

function errorCode(error) {
  return error instanceof Error && "code" in error ? String(error.code) : "unknown";
}

// readdir of a directory the entry walks through: a missing or non-directory path is "not found".
function namesIn(dir, entry, options) {
  try {
    return readdirSync(dir, options);
  } catch (error) {
    const code = errorCode(error);
    throw fail(entry, code === "ENOENT" || code === "ENOTDIR" ? "not found" : `cannot be read (${code})`);
  }
}

function lstatOf(path, entry) {
  try {
    return lstatSync(path);
  } catch (error) {
    throw fail(entry, `cannot be read (${errorCode(error)})`);
  }
}

// Refuses a hidden, symlinked or special item anywhere below dir; names are relative to the entry, "/"-separated.
function checkTree(dir, entry, prefix = "") {
  const where = `${entry}/${prefix}`.replace(/\/$/, "");
  for (const item of namesIn(dir, where, { withFileTypes: true })) {
    const name = `${entry}/${prefix}${item.name}`;
    if (item.name.startsWith(".")) {
      throw fail(name, "is hidden");
    }
    if (item.isSymbolicLink()) {
      throw fail(name, "is a symlink");
    }
    if (item.isDirectory()) {
      checkTree(join(dir, item.name), entry, `${prefix}${item.name}/`);
    } else if (!item.isFile()) {
      throw fail(name, "is not a file or folder");
    }
  }
}

// Checks one entry and returns its base name: a relative path inside repoRoot whose segments exist with exactly this
// spelling, with no hidden name, symlink or special file on the way or below it.
function checkEntry(repoRoot, entry) {
  const segments = entry.split("/");
  if (
    entry.includes("\\") ||
    segments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw fail(entry, "not a relative path inside the repository");
  }
  let path = repoRoot;
  let leaf = null;
  for (const [index, segment] of segments.entries()) {
    const prefix = segments.slice(0, index + 1).join("/");
    if (segment.startsWith(".")) {
      throw fail(prefix, "is hidden");
    }
    if (!namesIn(path, entry).includes(segment)) {
      throw fail(entry, "not found");
    }
    path = join(path, segment);
    leaf = lstatOf(path, entry);
    if (leaf.isSymbolicLink()) {
      throw fail(prefix, "is a symlink");
    }
  }
  if (leaf?.isDirectory()) {
    checkTree(path, entry);
  } else if (!leaf?.isFile()) {
    throw fail(entry, "is not a file or folder");
  }
  return segments.at(-1);
}

// The path of the first symlink at or below path, named from name, or null.
function symlinkAt(path, name) {
  const stat = lstatOf(path, name);
  if (stat.isSymbolicLink()) {
    return name;
  }
  if (!stat.isDirectory()) {
    return null;
  }
  for (const item of namesIn(path, name)) {
    const found = symlinkAt(join(path, item), `${name}/${item}`);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

// Copies each entry (a file or folder path relative to repoRoot) into outDir under its base name. Every entry is checked
// before the first copy; an entry whose destination exists in outDir (or is another entry's), ignoring case, is refused.
// Hard links are not detected.
export function copyAssets(repoRoot, outDir, entries) {
  const taken = new Set(readdirSync(outDir).map(nameKey));
  const copies = entries.map((entry) => {
    const base = checkEntry(repoRoot, entry);
    if (taken.has(nameKey(base))) {
      throw fail(entry, "already exists in the bundle");
    }
    taken.add(nameKey(base));
    return [entry, join(repoRoot, entry), join(outDir, base)];
  });
  for (const [entry, from, to] of copies) {
    cpSync(from, to, { recursive: true, errorOnExist: true, force: false });
    const link = symlinkAt(to, entry);
    if (link !== null) {
      throw fail(link, "is a symlink");
    }
  }
}
