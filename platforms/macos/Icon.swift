// Draws the app icon at build time: swift Icon.swift <folder.iconset>
import AppKit

func draw(_ size: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(size) / 1024
    let tile = NSBezierPath(roundedRect: NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s), xRadius: 185 * s, yRadius: 185 * s)
    NSGradient(starting: NSColor(red: 0.16, green: 0.22, blue: 0.36, alpha: 1), ending: NSColor(red: 0.07, green: 0.10, blue: 0.18, alpha: 1))!.draw(in: tile, angle: -90)
    // Four rising steps, the last one lit: the way through a course.
    for i in 0..<4 {
        let h = CGFloat(130 + i * 120) * s
        let bar = NSBezierPath(roundedRect: NSRect(x: CGFloat(250 + i * 140) * s, y: 270 * s, width: 104 * s, height: h), xRadius: 26 * s, yRadius: 26 * s)
        (i == 3 ? NSColor(red: 1, green: 0.66, blue: 0.36, alpha: 1) : NSColor(white: 1, alpha: 0.28 + CGFloat(i) * 0.16)).setFill()
        bar.fill()
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}
let folder = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] {
    try draw(base).write(to: folder.appendingPathComponent("icon_\(base)x\(base).png"))
    try draw(base * 2).write(to: folder.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
