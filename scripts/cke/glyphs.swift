// Dev only (macOS, CoreText): turns short labels into SVG path outlines, so a
// redrawn CKE figure carries its letters and numbers as drawing, not <text>
// (lib/cke/svg.ts allows no text). Used by scripts/cke/draw.ts.
//
//   echo '[{"text":"A","fonts":["/path/KaTeX_Math-Italic.ttf"],"size":11}]' | swift scripts/cke/glyphs.swift
//
// Reads a JSON array of {text, fonts, size} on stdin and writes a JSON array of
// {d, advance}: the outline with its origin on the baseline at the left edge,
// y pointing down (SVG), and the advance width, both in the given size's units.
// Each character comes from the first font in `fonts` that has it (Inter ships
// its Polish letters in a separate subset file).
import CoreText
import Foundation

struct Request: Decodable { let text: String; let fonts: [String]; let size: Double }
struct Result: Encodable { let d: String; let advance: Double }

func f(_ v: CGFloat) -> String { String(format: "%.2f", Double(v)) }

let input = FileHandle.standardInput.readDataToEndOfFile()
let requests = try JSONDecoder().decode([Request].self, from: input)
var fonts: [String: CTFont] = [:]
var results: [Result] = []

func load(_ path: String, _ size: Double) -> CTFont {
  let key = "\(path)@\(size)"
  if let font = fonts[key] { return font }
  guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(URL(fileURLWithPath: path) as CFURL) as? [CTFontDescriptor], let descriptor = descriptors.first else {
    FileHandle.standardError.write("glyphs: cannot load \(path)\n".data(using: .utf8)!)
    exit(1)
  }
  // Variable fonts (Inter) default to their lightest instance: pin the regular weight (wght = 400).
  let wght = NSNumber(value: 0x7767_6874)
  let regular = CTFontDescriptorCreateCopyWithVariation(descriptor, wght, 400)
  let font = CTFontCreateWithFontDescriptor(regular, CGFloat(size), nil)
  fonts[key] = font
  return font
}

for request in requests {
  let candidates = request.fonts.map { load($0, request.size) }
  var d = ""
  var penX: CGFloat = 0
  for character in request.text {
    let units = Array(String(character).utf16)
    var glyphs = [CGGlyph](repeating: 0, count: units.count)
    guard let font = candidates.first(where: { CTFontGetGlyphsForCharacters($0, units, &glyphs, units.count) }) else {
      FileHandle.standardError.write("glyphs: no font has \"\(character)\"\n".data(using: .utf8)!)
      exit(1)
    }
    var advance = CGSize.zero
    CTFontGetAdvancesForGlyphs(font, .horizontal, [glyphs[0]], &advance, 1)
    if let path = CTFontCreatePathForGlyph(font, glyphs[0], nil) {
      // Font units have y up; SVG has y down. Flip and shift by the pen position.
      let shift = penX
      path.applyWithBlock { element in
        let points = element.pointee.points
        func p(_ i: Int) -> String { "\(f(points[i].x + shift)) \(f(-points[i].y))" }
        switch element.pointee.type {
        case .moveToPoint: d += "M\(p(0))"
        case .addLineToPoint: d += "L\(p(0))"
        case .addQuadCurveToPoint: d += "Q\(p(0)) \(p(1))"
        case .addCurveToPoint: d += "C\(p(0)) \(p(1)) \(p(2))"
        case .closeSubpath: d += "Z"
        @unknown default: break
        }
      }
    }
    penX += advance.width
  }
  results.append(Result(d: d, advance: Double(penX)))
}

let output = try JSONEncoder().encode(results)
FileHandle.standardOutput.write(output)
