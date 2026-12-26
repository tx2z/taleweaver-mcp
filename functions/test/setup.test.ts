import { spawn } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emulatorEnvProblems } from "./emulator-env";

const root = join(import.meta.dirname, "..");
const spawnBoundMs = 40_000;
const innerBoundSeconds = 40;

const valid = {
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  GCLOUD_PROJECT: "demo-test",
};

const notSet =
  "is not set: run the tests with make test or make verify-phase, which start the emulators on a demo project";
const badHost = (name: string, value: string) =>
  `${name} must be a loopback host (127.0.0.1, localhost or [::1]) with a port from 1 to 65535, got: ${value}`;

describe("emulatorEnvProblems", () => {
  it("accepts a loopback host with a port and a demo project", () => {
    expect(emulatorEnvProblems(valid)).toEqual([]);
  });

  describe.each(["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST"])("%s", (name) => {
    it.each([undefined, ""])("refuses the value %j as not set", (value) => {
      expect(emulatorEnvProblems({ ...valid, [name]: value })).toEqual([`${name} ${notSet}`]);
    });

    it.each([
      "127.0.0.1",
      "127.0.0.1:",
      "127.0.0.1:0",
      "127.0.0.1:70000",
      "127.0.0.1:65536",
      "127.0.0.1:080",
      "localhost:00",
      "[::1]",
      "auth.example.com:9099",
      "127.0.0.1.example.com:80",
      "localhost.example.com:80",
      "http://127.0.0.1:80",
      "evil127.0.0.1:80",
    ])("refuses %s", (value) => {
      expect(emulatorEnvProblems({ ...valid, [name]: value })).toEqual([badHost(name, value)]);
    });

    it.each(["127.0.0.1:1", "127.0.0.1:9099", "localhost:9099", "[::1]:9099", "127.0.0.1:65535"])(
      "accepts %s",
      (value) => {
        expect(emulatorEnvProblems({ ...valid, [name]: value })).toEqual([]);
      },
    );
  });

  it("reports both variables when both are wrong", () => {
    expect(
      emulatorEnvProblems({
        ...valid,
        FIRESTORE_EMULATOR_HOST: "x:1",
        FIREBASE_AUTH_EMULATOR_HOST: "",
      }),
    ).toEqual([badHost("FIRESTORE_EMULATOR_HOST", "x:1"), `FIREBASE_AUTH_EMULATOR_HOST ${notSet}`]);
  });

  describe("project id", () => {
    it("refuses when neither variable is set", () => {
      expect(emulatorEnvProblems({ ...valid, GCLOUD_PROJECT: undefined })).toEqual([
        "GOOGLE_CLOUD_PROJECT and GCLOUD_PROJECT are not set: the tests must run on a demo-* project",
      ]);
    });

    it("refuses a project that is not demo-*, from either variable", () => {
      const message = "the project id must start with demo-, got: my-prod";
      expect(emulatorEnvProblems({ ...valid, GCLOUD_PROJECT: "my-prod" })).toEqual([message]);
      expect(emulatorEnvProblems({ ...valid, GOOGLE_CLOUD_PROJECT: "my-prod" })).toEqual([message]);
    });

    it("lets GOOGLE_CLOUD_PROJECT decide over GCLOUD_PROJECT", () => {
      expect(
        emulatorEnvProblems({
          ...valid,
          GOOGLE_CLOUD_PROJECT: "my-prod",
          GCLOUD_PROJECT: "demo-x",
        }),
      ).toEqual(["the project id must start with demo-, got: my-prod"]);
    });

    it("treats an empty GOOGLE_CLOUD_PROJECT as unset", () => {
      expect(
        emulatorEnvProblems({ ...valid, GOOGLE_CLOUD_PROJECT: "", GCLOUD_PROJECT: "demo-x" }),
      ).toEqual([]);
    });

    it("accepts demo-x", () => {
      expect(emulatorEnvProblems({ ...valid, GCLOUD_PROJECT: "demo-x" })).toEqual([]);
    });
  });
});

interface Spawned {
  status: number | null;
  signal: NodeJS.Signals | null;
  error: Error | undefined;
  output: string;
}

function plainVitestRun(): Promise<Spawned> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key, value]) =>
        value !== undefined &&
        !key.startsWith("VITEST") &&
        !key.endsWith("_EMULATOR_HOST") &&
        key !== "GOOGLE_CLOUD_PROJECT",
    ),
  );
  return new Promise((resolve) => {
    const child = spawn(
      "perl",
      [
        "-e",
        "alarm shift; exec @ARGV",
        String(innerBoundSeconds),
        "pnpm",
        "exec",
        "vitest",
        "run",
        "test/rules.test.ts",
      ],
      { cwd: root, env, detached: true },
    );
    const killGroup = () => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // The process group is already gone.
      }
    };
    process.once("exit", killGroup);
    let output = "";
    let error: Error | undefined;
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("error", (spawnError) => {
      error = spawnError;
    });
    const timer = setTimeout(killGroup, spawnBoundMs);
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      process.removeListener("exit", killGroup);
      resolve({ status, signal, error, output });
    });
  });
}

describe("test setup", () => {
  it("is a vitest setup file: a plain run exits 1 with the guard message and runs no test", async () => {
    const result = await plainVitestRun();
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    expect(result.status).toBe(1);
    expect(result.output).toContain(`FIRESTORE_EMULATOR_HOST ${notSet}`);
    expect(result.output).toContain(`FIREBASE_AUTH_EMULATOR_HOST ${notSet}`);
    expect(result.output).not.toMatch(/Tests\s+\d+ passed/);
  }, 50_000);
});
