// Package the existing transparent 72% artwork, leaving the macOS Dock inset.
import AppKit
let base = URL(fileURLWithPath: "apps/desktop/branding", isDirectory: true)
let art = NSImage(contentsOf: base.appendingPathComponent("icon.png"))!
let set = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".iconset")
try FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: set) }
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let px = size * scale
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let ctx = NSGraphicsContext(bitmapImageRep: bitmap)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = ctx
        ctx.imageInterpolation = .high
        let side = CGFloat(px)
        let inset = (side * 100 / 1024).rounded()
        art.draw(in: CGRect(x: inset, y: inset, width: side-2*inset, height: side-2*inset))
        NSGraphicsContext.restoreGraphicsState()
        precondition(bitmap.colorAt(x: 0, y: 0)!.alphaComponent == 0)
        let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x" : "") + ".png"
        let png = bitmap.representation(using: .png, properties: [:])!
        try png.write(to: set.appendingPathComponent(name))
        // Electron's development Dock icon needs the same inset as the packaged ICNS.
        if size == 256 && scale == 2 {
            try png.write(to: base.appendingPathComponent("MirageDock.png"))
        }
    }
}
let tool = Process()
tool.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
tool.arguments = ["-c", "icns", "-o", base.appendingPathComponent("icon.icns").path, set.path]
try tool.run()
tool.waitUntilExit()
exit(tool.terminationStatus)
