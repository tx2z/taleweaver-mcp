import {
  Timestamp,
  type DocumentData,
  type FirestoreDataConverter,
} from "firebase-admin/firestore";
import type { z } from "zod";

/**
 * Validates every document written to and read from Firestore with its zod schema. Date fields are stored as
 * Firestore Timestamps (which TTL policies need) and read back as Dates.
 */
export function timestampConverter<S extends z.ZodType<DocumentData>>(
  schema: S,
): FirestoreDataConverter<z.output<S>> {
  return {
    toFirestore: (model: z.output<S>): DocumentData => schema.parse(model),
    fromFirestore(snapshot): z.output<S> {
      const data: Record<string, unknown> = snapshot.data();
      const fields = Object.entries(data).map(([name, value]): [string, unknown] => [
        name,
        value instanceof Timestamp ? value.toDate() : value,
      ]);
      return schema.parse(Object.fromEntries(fields));
    },
  };
}
