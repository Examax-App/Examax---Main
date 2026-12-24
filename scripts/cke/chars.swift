// CKE pipeline, figures (dev only): every character of a PDF page with its box, in PDF points with the origin at
// the top left (as pages.json), so a redrawn figure's labels sit exactly where CKE printed them.
//
//   swift scripts/cke/chars.swift <file.pdf> <page>
//
// Output: [{ "c": "x", "x": n, "y": n, "w": n, "h": n }] — y is the box's top.
import Foundation
import PDFKit

let args = CommandLine.arguments
guard args.count == 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])), let number = Int(args[2]), let page = doc.page(at: number - 1) else {
  FileHandle.standardError.write("usage: swift chars.swift <file.pdf> <page>\n".data(using: .utf8)!)
  exit(1)
}
let height = page.bounds(for: .mediaBox).height
let length = (page.string ?? "" as String).utf16.count
var out: [[String: Any]] = []
// One-character selections keep each character with its own box (page.string's indices and characterBounds
// drift apart around embedded images).
for index in 0..<length {
  guard let selection = page.selection(for: NSRange(location: index, length: 1)), let c = selection.string, !c.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, c != "\u{FFFC}" else { continue }
  let box = selection.bounds(for: page)
  if box.width <= 0 || box.height <= 0 { continue }
  out.append(["c": c, "x": Double(box.minX), "y": Double(height - box.maxY), "w": Double(box.width), "h": Double(box.height)])
}
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: out))
