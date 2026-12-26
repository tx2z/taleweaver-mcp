import { setGlobalOptions } from "firebase-functions/v2";
import { createMcpFunction } from "./shell/mcp.js";

setGlobalOptions({ region: "europe-west1", maxInstances: 10, timeoutSeconds: 60 });

export const mcp = createMcpFunction();
