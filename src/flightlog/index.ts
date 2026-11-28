// parseFlightLog(file) の入口。形式を判定してそれぞれの解析器に渡す。
import type { FlightRecord } from "./types";
import { sniff } from "./sniff";
import { parseGpx } from "./gpx";
import { parseDji } from "./dji-summary";
import { parseFlightRecordJsonFile } from "./flightrecord-json";

export type { FlightRecord } from "./types";
export { GpxParseError } from "./gpx";
export { NotDjiLogError } from "./dji-summary";
export { FlightRecordJsonError } from "./flightrecord-json";

export async function parseFlightLog(file: File): Promise<FlightRecord> {
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const format = sniff(header);
  if (format === "gpx") return parseGpx(file);
  if (format === "json") return parseFlightRecordJsonFile(file);
  return parseDji(file);
}
