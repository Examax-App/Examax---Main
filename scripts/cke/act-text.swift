// CKE pipeline, requirements (dev only): the text layer of some pages of a legal act, one file per page, so the
// requirements taken from it can be checked against it (scripts/cke/requirements.mts).
//
//   swift scripts/cke/act-text.swift <act.pdf> <out folder> <first page> <last page>
import Foundation
import PDFKit

let args = CommandLine.arguments
guard args.count == 5, let first = Int(args[3]), let last = Int(args[4]), let document = PDFDocument(url: URL(fileURLWithPath: args[1])), first >= 1, last >= first, last <= document.pageCount else {
  FileHandle.standardError.write("usage: swift act-text.swift <act.pdf> <out folder> <first page> <last page>\n".data(using: .utf8)!)
  exit(2)
}
let out = URL(fileURLWithPath: args[2], isDirectory: true)
try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
for number in first...last {
  try (document.page(at: number - 1)?.string ?? "").write(to: out.appendingPathComponent(String(format: "page-%04d.txt", number)), atomically: true, encoding: .utf8)
}
print("pages \(first)–\(last) → \(out.path)")
