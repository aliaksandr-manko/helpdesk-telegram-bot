import "dotenv/config";
import { parseConfig } from "./env.js";

export const config = parseConfig(process.env);
export type { AppConfig } from "./env.js";
