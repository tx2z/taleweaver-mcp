import { emulatorEnvProblems } from "./emulator-env";

const problems = emulatorEnvProblems(process.env);
if (problems.length > 0) {
  throw new Error(problems.join("\n"));
}
