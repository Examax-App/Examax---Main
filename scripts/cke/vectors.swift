// CKE pipeline, figures (dev only): prints a PDF page's own drawing as JSON paths, in PDF points with the
// origin at the top left (as pages.json and the crop regions), so a figure can be redrawn with its exact
// geometry (scripts/cke/figure-from-pdf.mts → <name>.fig.mjs → pnpm cke:figures).
//
//   swift scripts/cke/vectors.swift <file.pdf> <page>
//
// Output: [{ "d": "M x y L … C … Z", "stroke": bool, "fill": bool, "width": n, "even": bool, "gray": n }]
// Handles path construction (m l c v y h re), painting (S s f F f* B B* b b* n), the graphics state
// (q Q cm w), gray colour (g G, rg RG as luminance), and Form XObjects (Do), recursively.
import CoreGraphics
import Foundation

struct State { var ctm = CGAffineTransform.identity; var width: CGFloat = 1; var fillGray: CGFloat = 0; var strokeGray: CGFloat = 0; var clip: CGRect? = nil; var dash: [CGFloat] = [] }

final class Scan {
  var stack: [State] = [State()]
  var path = ""
  var current = CGPoint.zero
  /** The path's bounds in output coordinates, for a clip (W) set from it. */
  var bounds = CGRect.null
  var clipPending = false
  var out: [[String: Any]] = []
  let height: CGFloat
  init(height: CGFloat) { self.height = height }
  var state: State { get { stack[stack.count - 1] } set { stack[stack.count - 1] = newValue } }
  func pt(_ x: CGFloat, _ y: CGFloat) -> String {
    let p = CGPoint(x: x, y: y).applying(state.ctm)
    bounds = bounds.union(CGRect(x: p.x, y: height - p.y, width: 0, height: 0))
    return String(format: "%.2f %.2f", p.x, height - p.y)
  }
  func emit(stroke: Bool, fill: Bool, even: Bool = false) {
    // A clip (W) applies after this path is painted: the area it bounds, intersected with the clip in force.
    let newClip: CGRect? = clipPending && !bounds.isNull ? (state.clip.map { $0.intersection(bounds) } ?? bounds) : nil
    if !path.isEmpty && (stroke || fill) {
      let scale = sqrt(abs(state.ctm.a * state.ctm.d - state.ctm.b * state.ctm.c))
      var entry: [String: Any] = ["d": path.trimmingCharacters(in: .whitespaces), "stroke": stroke, "fill": fill, "width": Double(state.width * scale), "even": even, "gray": Double(fill ? state.fillGray : state.strokeGray)]
      if let clip = state.clip { entry["clip"] = [Double(clip.minX), Double(clip.minY), Double(clip.maxX), Double(clip.maxY)] }
      if stroke && !state.dash.isEmpty { entry["dash"] = state.dash.map { String(format: "%.2f", $0 * scale) }.joined(separator: " ") }
      out.append(entry)
    }
    if let newClip { state.clip = newClip }
    clipPending = false
    path = ""
    bounds = .null
  }
}

func numbers(_ s: CGPDFScannerRef, _ n: Int) -> [CGFloat] {
  var values = [CGFloat](repeating: 0, count: n)
  for i in stride(from: n - 1, through: 0, by: -1) { var v: CGPDFReal = 0; CGPDFScannerPopNumber(s, &v); values[i] = v }
  return values
}
func scan(_ info: UnsafeMutableRawPointer?) -> Scan { Unmanaged<Scan>.fromOpaque(info!).takeUnretainedValue() }

let table = CGPDFOperatorTableCreate()!
CGPDFOperatorTableSetCallback(table, "q") { _, i in let s = scan(i); s.stack.append(s.state) }
CGPDFOperatorTableSetCallback(table, "Q") { _, i in let s = scan(i); if s.stack.count > 1 { s.stack.removeLast() } }
CGPDFOperatorTableSetCallback(table, "cm") { sc, i in let s = scan(i); let v = numbers(sc, 6); s.state.ctm = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5]).concatenating(s.state.ctm) }
CGPDFOperatorTableSetCallback(table, "w") { sc, i in scan(i).state.width = numbers(sc, 1)[0] }
CGPDFOperatorTableSetCallback(table, "g") { sc, i in scan(i).state.fillGray = numbers(sc, 1)[0] }
CGPDFOperatorTableSetCallback(table, "G") { sc, i in scan(i).state.strokeGray = numbers(sc, 1)[0] }
CGPDFOperatorTableSetCallback(table, "rg") { sc, i in let v = numbers(sc, 3); scan(i).state.fillGray = 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2] }
CGPDFOperatorTableSetCallback(table, "RG") { sc, i in let v = numbers(sc, 3); scan(i).state.strokeGray = 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2] }
CGPDFOperatorTableSetCallback(table, "m") { sc, i in let s = scan(i); let v = numbers(sc, 2); s.path += "M \(s.pt(v[0], v[1])) "; s.current = CGPoint(x: v[0], y: v[1]) }
CGPDFOperatorTableSetCallback(table, "l") { sc, i in let s = scan(i); let v = numbers(sc, 2); s.path += "L \(s.pt(v[0], v[1])) "; s.current = CGPoint(x: v[0], y: v[1]) }
CGPDFOperatorTableSetCallback(table, "c") { sc, i in let s = scan(i); let v = numbers(sc, 6); s.path += "C \(s.pt(v[0], v[1])) \(s.pt(v[2], v[3])) \(s.pt(v[4], v[5])) "; s.current = CGPoint(x: v[4], y: v[5]) }
CGPDFOperatorTableSetCallback(table, "v") { sc, i in let s = scan(i); let v = numbers(sc, 4); s.path += "C \(s.pt(s.current.x, s.current.y)) \(s.pt(v[0], v[1])) \(s.pt(v[2], v[3])) "; s.current = CGPoint(x: v[2], y: v[3]) }
CGPDFOperatorTableSetCallback(table, "y") { sc, i in let s = scan(i); let v = numbers(sc, 4); s.path += "C \(s.pt(v[0], v[1])) \(s.pt(v[2], v[3])) \(s.pt(v[2], v[3])) "; s.current = CGPoint(x: v[2], y: v[3]) }
CGPDFOperatorTableSetCallback(table, "h") { _, i in scan(i).path += "Z " }
CGPDFOperatorTableSetCallback(table, "re") { sc, i in let s = scan(i); let v = numbers(sc, 4); s.path += "M \(s.pt(v[0], v[1])) L \(s.pt(v[0] + v[2], v[1])) L \(s.pt(v[0] + v[2], v[1] + v[3])) L \(s.pt(v[0], v[1] + v[3])) Z " }
CGPDFOperatorTableSetCallback(table, "S") { _, i in scan(i).emit(stroke: true, fill: false) }
CGPDFOperatorTableSetCallback(table, "s") { _, i in let s = scan(i); s.path += "Z "; s.emit(stroke: true, fill: false) }
CGPDFOperatorTableSetCallback(table, "f") { _, i in scan(i).emit(stroke: false, fill: true) }
CGPDFOperatorTableSetCallback(table, "F") { _, i in scan(i).emit(stroke: false, fill: true) }
CGPDFOperatorTableSetCallback(table, "f*") { _, i in scan(i).emit(stroke: false, fill: true, even: true) }
CGPDFOperatorTableSetCallback(table, "B") { _, i in scan(i).emit(stroke: true, fill: true) }
CGPDFOperatorTableSetCallback(table, "B*") { _, i in scan(i).emit(stroke: true, fill: true, even: true) }
CGPDFOperatorTableSetCallback(table, "b") { _, i in let s = scan(i); s.path += "Z "; s.emit(stroke: true, fill: true) }
CGPDFOperatorTableSetCallback(table, "b*") { _, i in let s = scan(i); s.path += "Z "; s.emit(stroke: true, fill: true, even: true) }
CGPDFOperatorTableSetCallback(table, "n") { _, i in scan(i).emit(stroke: false, fill: false) }
CGPDFOperatorTableSetCallback(table, "W") { _, i in scan(i).clipPending = true }
CGPDFOperatorTableSetCallback(table, "d") { sc, i in
  var phase: CGPDFReal = 0
  CGPDFScannerPopNumber(sc, &phase)
  var array: CGPDFArrayRef? = nil
  var dash: [CGFloat] = []
  if CGPDFScannerPopArray(sc, &array), let array {
    for k in 0..<CGPDFArrayGetCount(array) { var v: CGPDFReal = 0; CGPDFArrayGetNumber(array, k, &v); dash.append(v) }
  }
  scan(i).state.dash = dash
}
CGPDFOperatorTableSetCallback(table, "W*") { _, i in scan(i).clipPending = true }

var resourcesStack: [CGPDFDictionaryRef] = []
CGPDFOperatorTableSetCallback(table, "Do") { sc, i in
  let s = scan(i)
  var name: UnsafePointer<Int8>? = nil
  guard CGPDFScannerPopName(sc, &name), let name, let resources = resourcesStack.last else { return }
  var xobjects: CGPDFDictionaryRef? = nil
  guard CGPDFDictionaryGetDictionary(resources, "XObject", &xobjects), let xobjects else { return }
  var stream: CGPDFStreamRef? = nil
  guard CGPDFDictionaryGetStream(xobjects, name, &stream), let stream, let dict = CGPDFStreamGetDictionary(stream) else { return }
  var subtype: UnsafePointer<Int8>? = nil
  guard CGPDFDictionaryGetName(dict, "Subtype", &subtype), let subtype, String(cString: subtype) == "Form" else { return }
  s.stack.append(s.state)
  var matrix: CGPDFArrayRef? = nil
  if CGPDFDictionaryGetArray(dict, "Matrix", &matrix), let matrix {
    var m = [CGFloat](repeating: 0, count: 6)
    for k in 0..<6 { var v: CGPDFReal = 0; CGPDFArrayGetNumber(matrix, k, &v); m[k] = v }
    s.state.ctm = CGAffineTransform(a: m[0], b: m[1], c: m[2], d: m[3], tx: m[4], ty: m[5]).concatenating(s.state.ctm)
  }
  var inner: CGPDFDictionaryRef? = nil
  let pushed = CGPDFDictionaryGetDictionary(dict, "Resources", &inner) && inner != nil
  if pushed { resourcesStack.append(inner!) }
  let content = CGPDFContentStreamCreateWithStream(stream, dict, CGPDFScannerGetContentStream(sc))
  let scanner = CGPDFScannerCreate(content, table, i)
  CGPDFScannerScan(scanner)
  if pushed { resourcesStack.removeLast() }
  s.stack.removeLast()
}

let args = CommandLine.arguments
guard args.count == 3, let doc = CGPDFDocument(URL(fileURLWithPath: args[1]) as CFURL), let pageNumber = Int(args[2]), let page = doc.page(at: pageNumber) else {
  FileHandle.standardError.write("usage: swift vectors.swift <file.pdf> <page>\n".data(using: .utf8)!)
  exit(1)
}
let box = page.getBoxRect(.mediaBox)
let state = Scan(height: box.height)
if let resources = page.dictionary.flatMap({ d -> CGPDFDictionaryRef? in var r: CGPDFDictionaryRef? = nil; return CGPDFDictionaryGetDictionary(d, "Resources", &r) ? r : nil }) { resourcesStack.append(resources) }
let content = CGPDFContentStreamCreateWithPage(page)
let info = Unmanaged.passUnretained(state).toOpaque()
let scanner = CGPDFScannerCreate(content, table, info)
CGPDFScannerScan(scanner)
let data = try JSONSerialization.data(withJSONObject: state.out)
FileHandle.standardOutput.write(data)
