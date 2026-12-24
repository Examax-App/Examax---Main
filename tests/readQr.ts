import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Reads the QR codes in a picture with macOS's own reader (Vision): what a phone's camera would open. */
const READER = `import Vision
import Foundation
let request = VNDetectBarcodesRequest()
request.symbologies = [.qr]
try VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1])).perform([request])
for code in request.results ?? [] { print(code.payloadStringValue ?? "") }
`;
export const canReadQr = process.platform === "darwin";
export function readQr(picture: string) {
  const script = join(tmpdir(), "examax-read-qr.swift");
  writeFileSync(script, READER);
  return execFileSync("swift", [script, picture], { encoding: "utf8", timeout: 120_000 }).trim().split("\n").filter(Boolean);
}
