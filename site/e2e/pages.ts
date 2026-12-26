import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";

const distDir = process.env["DIST"];
if (!distDir) {
  throw new Error("DIST is not set: run the tests through make e2e");
}
const dist = resolve(import.meta.dirname, "..", distDir);

export interface BuiltPage {
  /** URL path of the page, with a slash at both ends. */
  readonly path: string;
  readonly lang: string;
  readonly noindex: boolean;
  readonly canonical: string | undefined;
  /** The `hreflang` value of every alternate link of the page, `x-default` included. */
  readonly hreflangs: readonly string[];
}

async function indexFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return indexFiles(path);
      }
      return entry.name === "index.html" ? [path] : [];
    }),
  );
  return nested.flat();
}

/** The pages (every `index.html`) of the build output, read from the files, sorted by path. */
export async function builtPages(): Promise<BuiltPage[]> {
  const files = await indexFiles(dist).catch(() => {
    throw new Error(`${dist} is missing: run make build first`);
  });
  const pages: BuiltPage[] = [];
  for (const file of files.toSorted()) {
    const dir = relative(dist, dirname(file));
    const html = await readFile(file, "utf8");
    const alternates = (html.match(/<link\b[^>]*>/g) ?? []).filter(
      (tag) => tag.includes('rel="alternate"') && tag.includes("hreflang="),
    );
    pages.push({
      path: dir === "" ? "/" : `/${dir}/`,
      lang: /<html\b[^>]*\slang="([^"]+)"/.exec(html)?.[1] ?? "",
      noindex: html.includes('<meta name="robots" content="noindex">'),
      canonical: /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1],
      hreflangs: alternates.flatMap((tag) => /hreflang="([^"]+)"/.exec(tag)?.[1] ?? []),
    });
  }
  return pages;
}
