import { execFileSync } from "node:child_process";

// The `name@version` key -> `resolution` value of every entry of the packages: section of a pnpm-lock.yaml (peer
// suffixes are not part of a package key).
function lockedEntries(text) {
  const entries = new Map();
  let inPackages = false;
  let current;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      inPackages = line === "packages:";
    }
    if (!inPackages) {
      continue;
    }
    const key = /^ {2}'?([^'\s].*?)'?:$/.exec(line)?.[1];
    if (key !== undefined) {
      current = key;
      entries.set(key, "");
    } else if (current !== undefined) {
      const resolution = /^ {4}resolution: (.*)$/.exec(line)?.[1];
      if (resolution !== undefined) {
        entries.set(current, resolution);
      }
    }
  }
  return entries;
}

// The `name@version` keys of the packages: section of a pnpm-lock.yaml.
export function lockedPackages(text) {
  return new Set(lockedEntries(text).keys());
}

// The workspace lockfile reduced to the importer `importer` (renamed to "."), still holding every package.
export function lockOfImporter(text, importer) {
  const lines = text.split("\n");
  const start = lines.indexOf("importers:");
  const end = lines.findIndex(
    (line, index) => index > start && /^\S/.test(line),
  );
  if (start < 0 || end < 0) {
    throw new Error("pnpm-lock.yaml has no importers section");
  }
  const block = [];
  let keep = false;
  for (const line of lines.slice(start + 1, end)) {
    const header = /^ {2}(\S.*):$/.exec(line);
    if (header !== null) {
      keep = header[1] === importer;
    }
    if (keep) {
      block.push(header === null ? line : "  .:");
    }
  }
  if (block.length === 0) {
    throw new Error(
      `pnpm-lock.yaml has no importer ${importer}: run pnpm install`,
    );
  }
  return [
    ...lines.slice(0, start + 1),
    "",
    ...block,
    "",
    ...lines.slice(end),
  ].join("\n");
}

// Throws unless the deploy lockfile is a non-empty subset of the workspace lockfile with the same resolution per package
// and holds every deployed package (`dependencies`: name -> exact version) at its pinned version.
export function assertDeployedLocked(
  workspaceText,
  deployedText,
  dependencies,
) {
  const workspace = lockedEntries(workspaceText);
  const deployed = lockedEntries(deployedText);
  if (deployed.size === 0) {
    throw new Error("dist/functions/pnpm-lock.yaml holds no packages");
  }
  const absent = Object.entries(dependencies)
    .map(([name, version]) => `${name}@${version}`)
    .filter((key) => !deployed.has(key));
  if (absent.length > 0) {
    throw new Error(
      `dist/functions/pnpm-lock.yaml lacks the deployed packages: ${absent.join(", ")}`,
    );
  }
  const missing = [...deployed.keys()].filter((key) => !workspace.has(key));
  if (missing.length > 0) {
    throw new Error(
      `dist/functions/pnpm-lock.yaml holds packages the workspace lockfile does not: ${missing.join(", ")}`,
    );
  }
  const differing = [...deployed].filter(
    ([key, resolution]) =>
      resolution === "" || workspace.get(key) !== resolution,
  );
  if (differing.length > 0) {
    throw new Error(
      `dist/functions/pnpm-lock.yaml resolves packages differently from the workspace lockfile: ${differing.map(([key]) => key).join(", ")}`,
    );
  }
}

// Prunes the lockfile of dir to its package.json closure, offline; the release-age check is off (INVENTORY FN5).
export function pruneLockfile(dir, env = process.env) {
  execFileSync(
    "pnpm",
    [
      "install",
      "--lockfile-only",
      "--offline",
      "--ignore-workspace",
      "--config.minimum-release-age=0", // forja baseline
    ],
    { cwd: dir, env, stdio: "pipe", timeout: 60_000, killSignal: "SIGKILL" },
  );
}
