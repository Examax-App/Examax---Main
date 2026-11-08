// Dev only (macOS, PDFKit): renders every page of a PDF to PNG and writes each
// page's text layer with its line boxes in PDF points (origin top-left, y down),
// so a transcription can be checked character by character and crop regions
// measured. Called by scripts/cke/fetch.mts; output stays in .cke-cache/.
//
//   swift scripts/cke/render.swift <file.pdf> <out folder> <scale>
import AppKit
import Foundation
import PDFKit

let args = CommandLine.arguments
guard args.count == 4, let scale = Double(args[3]), scale > 0, let document = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
  FileHandle.standardError.write("usage: render.swift <file.pdf> <out folder> <scale>\n".data(using: .utf8)!)
  exit(2)
}
let out = URL(fileURLWithPath: args[2], isDirectory: true)
try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

struct Line: Codable { let text: String; let x: Double; let y: Double; let w: Double; let h: Double }
struct Page: Codable { let page: Int; let width: Double; let height: Double; let png: String; let pixelWidth: Int; let pixelHeight: Int; let lines: [Line] }
var pages: [Page] = []

for index in 0..<document.pageCount {
  guard let page = document.page(at: index) else { continue }
  let box = page.bounds(for: .mediaBox)
  let pixelWidth = Int((box.width * scale).rounded())
  let pixelHeight = Int((box.height * scale).rounded())

  guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixelWidth, pixelsHigh: pixelHeight, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
        let context = NSGraphicsContext(bitmapImageRep: rep) else { exit(1) }
  let cg = context.cgContext
  cg.setFillColor(NSColor.white.cgColor)
  cg.fill(CGRect(x: 0, y: 0, width: pixelWidth, height: pixelHeight))
  cg.interpolationQuality = .high
  cg.setShouldAntialias(true)
  cg.scaleBy(x: scale, y: scale)
  cg.translateBy(x: -box.origin.x, y: -box.origin.y)
  page.draw(with: .mediaBox, to: cg)

  let name = String(format: "page-%02d.png", index + 1)
  guard let png = rep.representation(using: .png, properties: [:]) else { exit(1) }
  try png.write(to: out.appendingPathComponent(name))

  var lines: [Line] = []
  if let selection = page.selection(for: box) {
    for line in selection.selectionsByLine() {
      let text = (line.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      if text.isEmpty { continue }
      let b = line.bounds(for: page)
      lines.append(Line(text: text, x: b.minX - box.minX, y: box.maxY - b.maxY, w: b.width, h: b.height))
    }
  }
  pages.append(Page(page: index + 1, width: box.width, height: box.height, png: name, pixelWidth: pixelWidth, pixelHeight: pixelHeight, lines: lines))
  try (page.string ?? "").write(to: out.appendingPathComponent(String(format: "page-%02d.txt", index + 1)), atomically: true, encoding: .utf8)
}

let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
try encoder.encode(pages).write(to: out.appendingPathComponent("pages.json"))
print("\(pages.count) pages at scale \(scale) → \(out.path)")
