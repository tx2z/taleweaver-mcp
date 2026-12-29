// The top-level sections of a pnpm-lock.yaml: name -> its lines, header first. The packages are in its last YAML document: pnpm 12
// writes one before it that locks pnpm itself.
function sectionsOf(text) {
  const sections = new Map();
  let lines;
  for (const line of text.split(/^---$/m).at(-1).split("\n")) {
    const name = /^(\S[^:]*):/.exec(line)?.[1];
    if (name !== undefined) {
      lines = [];
      sections.set(name, lines);
    }
    lines?.push(line);
  }
  return sections;
}

// The entries of a section: key -> its lines without blank ones, header first.
function entriesOf(sections, name) {
  const lines = sections.get(name);
  if (lines === undefined) {
    throw new Error(`pnpm-lock.yaml has no ${name} section`);
  }
  const entries = new Map();
  let entry;
  for (const line of lines.slice(1)) {
    const key = /^ {2}(\S.*?):(?: \{\})?$/.exec(line)?.[1];
    if (key !== undefined) {
      entry = [];
      entries.set(unquoted(key), entry);
    }
    if (line !== "") {
      entry?.push(line);
    }
  }
  return entries;
}

function unquoted(value) {
  return value.replace(/^'(.*)'$/, "$1");
}

// The snapshot keys a snapshot entry depends on. An aliased dependency holds the whole key as its version.
function edgesOf(entry, snapshots) {
  const edges = [];
  let group;
  for (const line of entry.slice(1)) {
    group = /^ {4}(\S+):/.exec(line)?.[1] ?? group;
    const dependency = /^ {6}(\S+): (.+)$/.exec(line);
    if (
      dependency === null ||
      (group !== "dependencies" && group !== "optionalDependencies")
    ) {
      continue;
    }
    const version = unquoted(dependency[2]);
    const key = `${unquoted(dependency[1])}@${version}`;
    edges.push({
      key: snapshots.has(version) ? version : key,
      optional: group === "optionalDependencies",
    });
  }
  return edges;
}

// The snapshot keys reachable from `roots` -> whether every path to the key goes through an optional dependency.
function closureOf(roots, snapshots) {
  const closure = new Map();
  const pending = roots.map((key) => ({ key, optional: false }));
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { key, optional } = next;
    const known = closure.get(key);
    if (known === false || known === optional) {
      continue;
    }
    const entry = snapshots.get(key);
    if (entry === undefined) {
      throw new Error(`pnpm-lock.yaml has no snapshot of ${key}`);
    }
    if (/\(patch_hash=|@(file|link):/.test(key)) {
      throw new Error(
        `${key} is patched or local: the deploy install cannot reproduce it`,
      );
    }
    closure.set(key, optional);
    for (const edge of edgesOf(entry, snapshots)) {
      pending.push({ key: edge.key, optional: optional || edge.optional });
    }
  }
  return closure;
}

// The `name@version` keys of the packages: section of a pnpm-lock.yaml.
export function lockedPackages(text) {
  return new Set(entriesOf(sectionsOf(text), "packages").keys());
}

function withOptionalFlag(entry, optional) {
  const [header, ...body] = entry.filter(
    (line) => line !== "    optional: true",
  );
  if (optional) {
    return [header.replace(/ \{\}$/, ""), ...body, "    optional: true"];
  }
  return body.length === 0 && !header.endsWith(" {}")
    ? [`${header} {}`]
    : [header, ...body];
}

// The lockfile of a package that has only `dependencies` (name -> exact version), cut from the workspace lockfile text: the
// versions its importer `importer` locks and everything they need, optional dependencies included. It reads nothing but
// the text, so the result is the same on every machine.
export function deployLockfile(text, importer, dependencies) {
  const sections = sectionsOf(text);
  const snapshots = entriesOf(sections, "snapshots");
  const importerLines = entriesOf(sections, "importers").get(importer);
  if (importerLines === undefined) {
    throw new Error(
      `pnpm-lock.yaml has no importer ${importer}: run pnpm install`,
    );
  }
  const importerBlock = ["  .:", "    dependencies:"];
  const roots = [];
  for (const [name, pin] of Object.entries(dependencies).sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const at = importerLines.findIndex(
      (line) =>
        /^ {6}\S/.test(line) && unquoted(line.trim().slice(0, -1)) === name,
    );
    const version = unquoted(
      /^ {8}version: (.+)$/.exec(importerLines[at + 2] ?? "")?.[1] ?? "",
    );
    if (at < 0 || version.replace(/\(.*$/, "") !== pin) {
      throw new Error(
        `pnpm-lock.yaml does not lock ${name}@${pin}: run pnpm install`,
      );
    }
    importerBlock.push(
      importerLines[at],
      `        specifier: ${pin}`,
      importerLines[at + 2],
    );
    roots.push(`${name}@${version}`);
  }
  const closure = closureOf(roots, snapshots);
  const packageKeys = new Set(
    [...closure.keys()].map((key) => key.replace(/\(.*$/, "")),
  );
  const packages = [...entriesOf(sections, "packages")].filter(([key]) =>
    packageKeys.has(key),
  );
  if (packages.length !== packageKeys.size) {
    throw new Error("pnpm-lock.yaml lacks a package its snapshots name");
  }
  return [
    ...(sections.get("lockfileVersion") ?? []),
    ...(sections.get("settings") ?? []),
    "importers:",
    "",
    ...importerBlock,
    "",
    "packages:",
    "",
    ...packages.flatMap(([, entry]) => [...entry, ""]),
    "snapshots:",
    "",
    ...[...snapshots]
      .filter(([key]) => closure.has(key))
      .flatMap(([key, entry]) => [
        ...withOptionalFlag(entry, closure.get(key)),
        "",
      ]),
  ].join("\n");
}
