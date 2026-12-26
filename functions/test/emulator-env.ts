const emulatorHost = /^(?:127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/;
const emulatorVariables = ["FIRESTORE_EMULATOR_HOST", "FIREBASE_AUTH_EMULATOR_HOST"] as const;

export function emulatorEnvProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  for (const name of emulatorVariables) {
    const value = env[name] ?? "";
    if (value === "") {
      problems.push(
        `${name} is not set: run the tests with make test or make verify-phase, which start the emulators on a demo project`,
      );
      continue;
    }
    const port = emulatorHost.exec(value)?.[1];
    if (port === undefined || Number(port) > 65_535) {
      problems.push(
        `${name} must be a loopback host (127.0.0.1, localhost or [::1]) with a port from 1 to 65535, got: ${value}`,
      );
    }
  }
  const project =
    [env["GOOGLE_CLOUD_PROJECT"], env["GCLOUD_PROJECT"]].find(
      (value) => value !== undefined && value !== "",
    ) ?? "";
  if (project === "") {
    problems.push(
      "GOOGLE_CLOUD_PROJECT and GCLOUD_PROJECT are not set: the tests must run on a demo-* project",
    );
  } else if (!project.startsWith("demo-")) {
    problems.push(`the project id must start with demo-, got: ${project}`);
  }
  return problems;
}
