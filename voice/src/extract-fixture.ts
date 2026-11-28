import { callRecords, elder } from "@care/shared/fixtures";
import { loadEnv } from "./env.js";
import { guardEvidence } from "./evidence.js";
import { extractCall } from "./extract.js";

loadEnv();
const { transcript, startedAt } = callRecords[4];
const extraction = await extractCall({ transcript, elder, callDate: startedAt.slice(0, 10) });
console.log(JSON.stringify(guardEvidence(extraction, transcript), null, 2));
