// Writes firebase.emulators.json at the repository root: the web Hosting config of web/firebase.json and the
// functions and Firestore config of functions/firebase.json in one emulator suite, so Hosting rewrites reach the
// local function. Emulator-only: no predeploy, no deploy target.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const read = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));

const [hosting] = read("web/firebase.json").hosting;
const { functions, firestore } = read("functions/firebase.json");
const {
  target: _target,
  predeploy: _hostingPredeploy,
  ...hostingRest
} = hosting;
const [codebase] = functions;
const { predeploy: _functionsPredeploy, ...codebaseRest } = codebase;

const config = {
  hosting: { ...hostingRest, public: `web/${hosting.public}` },
  functions: [{ ...codebaseRest, source: `functions/${codebase.source}` }],
  firestore: {
    rules: `functions/${firestore.rules}`,
    indexes: `functions/${firestore.indexes}`,
  },
  emulators: {
    auth: { host: "127.0.0.1", port: 9299 },
    firestore: { host: "127.0.0.1", port: 8280 },
    functions: { host: "127.0.0.1", port: 5081 },
    hosting: { host: "127.0.0.1", port: 5080 },
    hub: { host: "127.0.0.1", port: 4400 },
    logging: { host: "127.0.0.1", port: 4500 },
    ui: { enabled: true, host: "127.0.0.1", port: 4300 },
    singleProjectMode: true,
  },
};

writeFileSync(
  join(root, "firebase.emulators.json"),
  `${JSON.stringify(config, null, 2)}\n`,
);
