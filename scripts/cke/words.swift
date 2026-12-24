// CKE pipeline, requirements (dev only): every word of a PDF with its place on the page, in PDF points from the top
// left. PDFKit's plain text runs neighbouring table cells together; by place each word goes to its own cell
// (scripts/cke/table-cells.mts).
//
//   swift scripts/cke/words.swift <file.pdf>      → [[{ "t", "x", "y", "w", "h" }]], one list per page
import Foundation
import PDFKit

guard CommandLine.arguments.count == 2, let document = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else {
  FileHandle.standardError.write("usage: swift words.swift <file.pdf>\n".data(using: .utf8)!)
  exit(2)
}
let word = try! NSRegularExpression(pattern: "\\S+")
var pages: [[[String: Any]]] = []
for index in 0..<document.pageCount {
  let page = document.page(at: index)!
  let text = page.string ?? ""
  let height = page.bounds(for: .mediaBox).height
  var found: [[String: Any]] = []
  for match in word.matches(in: text, range: NSRange(location: 0, length: (text as NSString).length)) {
    for part in page.selection(for: match.range)?.selectionsByLine() ?? [] {
      let own = (part.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let box = part.bounds(for: page)
      if !own.isEmpty { found.append(["t": own, "x": Double(box.minX), "y": Double(height - box.maxY), "w": Double(box.width), "h": Double(box.height)]) }
    }
  }
  pages.append(found)
}
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: pages))
