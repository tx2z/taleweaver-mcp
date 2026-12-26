import { randomUUID } from "node:crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { describe, expect, it, onTestFinished } from "vitest";
import * as z from "zod/mini";

const projectId = "demo-taleweaver-api";
const lookupSchema = z.object({ users: z.array(z.object({ localId: z.string() })) });

describe("Admin SDK Auth in the Auth emulator", () => {
  it("creates a user, reads it back through the emulator and deletes it", async () => {
    const auth = getAuth(getApps()[0] ?? initializeApp({ projectId }));
    const uid = randomUUID();
    const email = `${uid}@example.com`;

    await auth.createUser({ uid, email });
    let deleted = false;
    onTestFinished(async () => {
      if (!deleted) await auth.deleteUser(uid);
    });
    expect((await auth.getUser(uid)).email).toBe(email);

    const response = await fetch(
      `http://${process.env["FIREBASE_AUTH_EMULATOR_HOST"] ?? ""}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
        body: JSON.stringify({ localId: [uid] }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    expect(response.status).toBe(200);
    expect(lookupSchema.parse(await response.json()).users).toEqual([{ localId: uid }]);

    await auth.deleteUser(uid);
    deleted = true;
    await expect(auth.getUser(uid)).rejects.toMatchObject({ code: "auth/user-not-found" });
  });
});
