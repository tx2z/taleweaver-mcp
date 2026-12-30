import type {
  DocumentData,
  FirestoreDataConverter,
  QueryDocumentSnapshot,
} from "firebase-admin/firestore";
import type { z } from "zod";

/**
 * Validates every document read from Firestore, and every one written with `set` or `create`, with the zod schema that
 * owns its shape. Firestore does not run converters on `update`, so its callers pass typed fields.
 */
export function converter<S extends z.ZodType<DocumentData>>(
  schema: S,
): FirestoreDataConverter<z.output<S>> {
  return {
    toFirestore(model: z.output<S>): DocumentData {
      // Firestore rejects `undefined` values; the JSON round trip drops them before validation.
      const withoutUndefined: unknown = JSON.parse(JSON.stringify(model));
      return schema.parse(withoutUndefined);
    },
    fromFirestore(snapshot: QueryDocumentSnapshot): z.output<S> {
      return schema.parse(snapshot.data());
    },
  };
}
