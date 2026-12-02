import SwiftUI
import AppKit
import UniformTypeIdentifiers

// MARK: - Rak gambar ("seret sekali, tempel nanti")

struct ShelfItem: Identifiable, Codable, Equatable {
    var id = UUID()
    var fileName: String
    var added = Date()
}

@MainActor
final class ShelfStore: ObservableObject {
    @Published private(set) var items: [ShelfItem] = []

    static let dir: URL = Storage.dir.appendingPathComponent("Shelf", isDirectory: true)
    private static let imageExts: Set<String> = ["png", "jpg", "jpeg", "gif", "heic", "tif", "tiff", "webp", "bmp"]

    private var thumbs: [UUID: NSImage] = [:]

    init() {
        try? FileManager.default.createDirectory(at: Self.dir, withIntermediateDirectories: true)
        let saved = Storage.load([ShelfItem].self, "shelf.json") ?? []
        items = saved.filter { FileManager.default.fileExists(atPath: Self.dir.appendingPathComponent($0.fileName).path) }
    }

    func url(for item: ShelfItem) -> URL {
        Self.dir.appendingPathComponent(item.fileName)
    }

    static func isImageFile(_ u: URL) -> Bool {
        imageExts.contains(u.pathExtension.lowercased())
    }

    func add(imageData: Data, ext: String = "png") {
        let name = UUID().uuidString + "." + ext
        let u = Self.dir.appendingPathComponent(name)
        do {
            try imageData.write(to: u, options: .atomic)
            items.insert(ShelfItem(fileName: name), at: 0)
            save()
        } catch {
            NSLog("Kaca shelf: %@", error.localizedDescription)
        }
    }

    func add(fileURL: URL) {
        guard Self.isImageFile(fileURL), let data = try? Data(contentsOf: fileURL) else { return }
        add(imageData: data, ext: fileURL.pathExtension.lowercased())
    }

    /// Tempel dari clipboard (file gambar atau gambar hasil salin).
    @discardableResult
    func pasteFromClipboard() -> Bool {
        let pb = NSPasteboard.general
        if let urls = pb.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] {
            let images = urls.filter { Self.isImageFile($0) }
            if !images.isEmpty {
                images.forEach { add(fileURL: $0) }
                return true
            }
        }
        if let imgs = pb.readObjects(forClasses: [NSImage.self], options: nil) as? [NSImage],
           let img = imgs.first, let png = img.pngData() {
            add(imageData: png)
            return true
        }
        return false
    }

    func copyToClipboard(_ item: ShelfItem) {
        let pb = NSPasteboard.general
        pb.clearContents()
        let u = url(for: item)
        if let img = NSImage(contentsOf: u) {
            pb.writeObjects([img, u as NSURL])
        }
    }

    func remove(_ item: ShelfItem) {
        try? FileManager.default.removeItem(at: url(for: item))
        thumbs[item.id] = nil
        items.removeAll { $0.id == item.id }
        save()
    }

    func clear() {
        for it in items { try? FileManager.default.removeItem(at: url(for: it)) }
        thumbs.removeAll()
        items.removeAll()
        save()
    }

    func thumbnail(_ item: ShelfItem) -> NSImage? {
        if let t = thumbs[item.id] { return t }
        guard let img = NSImage(contentsOf: url(for: item)) else { return nil }
        let t = img.thumbnail(maxSide: 260)
        thumbs[item.id] = t
        return t
    }

    func handleDrop(_ providers: [NSItemProvider]) -> Bool {
        var accepted = false
        for p in providers {
            if p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                accepted = true
                _ = p.loadObject(ofClass: URL.self) { url, _ in
                    guard let url else { return }
                    Task { @MainActor in self.add(fileURL: url) }
                }
            } else if p.canLoadObject(ofClass: NSImage.self) {
                accepted = true
                _ = p.loadObject(ofClass: NSImage.self) { obj, _ in
                    guard let img = obj as? NSImage, let data = img.pngData() else { return }
                    Task { @MainActor in self.add(imageData: data) }
                }
            }
        }
        return accepted
    }

    private func save() {
        Storage.save(items, "shelf.json")
    }
}

extension NSImage {
    func pngData() -> Data? {
        guard let tiff = tiffRepresentation, let rep = NSBitmapImageRep(data: tiff) else { return nil }
        return rep.representation(using: .png, properties: [:])
    }

    func thumbnail(maxSide: CGFloat) -> NSImage {
        guard let cg = cgImage(forProposedRect: nil, context: nil, hints: nil) else { return self }
        let w = CGFloat(cg.width)
        let h = CGFloat(cg.height)
        let scale = min(1, maxSide / max(w, h))
        let tw = max(1, Int(w * scale))
        let th = max(1, Int(h * scale))
        guard let ctx = CGContext(data: nil, width: tw, height: th, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return self }
        ctx.interpolationQuality = .high
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: tw, height: th))
        guard let out = ctx.makeImage() else { return self }
        return NSImage(cgImage: out, size: NSSize(width: tw, height: th))
    }
}

// MARK: - Tampilan

struct ShelfPage: View {
    @EnvironmentObject var shelf: ShelfStore
    @State private var targeted = false
    @State private var feedback: String?
    @Environment(\.isActivePage) private var isActive

    private let cols = Array(repeating: GridItem(.flexible(), spacing: 10), count: 3)

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            PageTitle(title: "Rak gambar")
            HStack(spacing: 8) {
                Text(feedback ?? "Seret sekali, tempel kapan saja")
                    .font(.system(size: 12))
                    .foregroundStyle(feedback == nil ? Theme.sub : Theme.mint)
                    .animation(Theme.snappy, value: feedback)
                Spacer()
                SoftPill(title: "Tempel", icon: "doc.on.clipboard") { paste() }
                    .keyboardShortcut(isActive ? KeyboardShortcut("v", modifiers: .command) : nil)
                if !shelf.items.isEmpty {
                    Menu {
                        Button("Hapus semua gambar", role: .destructive) {
                            withAnimation(Theme.spring) { shelf.clear() }
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                    .menuStyle(.borderlessButton)
                    .menuIndicator(.hidden)
                    .fixedSize()
                }
            }

            ZStack {
                if shelf.items.isEmpty {
                    DropZone(targeted: targeted)
                        .transition(.opacity)
                } else {
                    ScrollView {
                        LazyVGrid(columns: cols, spacing: 10) {
                            ForEach(shelf.items) { item in
                                ShelfThumb(item: item) { flash("Disalin — tinggal ⌘V di app lain") }
                                    .transition(.scale(scale: 0.8).combined(with: .opacity))
                            }
                        }
                        .padding(.vertical, 2)
                    }
                    .scrollIndicators(.hidden)
                    .overlay {
                        if targeted {
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .strokeBorder(Theme.accentSoft, style: StrokeStyle(lineWidth: 2, dash: [6, 5]))
                                .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Theme.accentSoft.opacity(0.08)))
                                .allowsHitTesting(false)
                        }
                    }
                }
            }
            .frame(maxHeight: .infinity)
            .onDrop(of: [UTType.fileURL, UTType.image], isTargeted: $targeted) { providers in
                let ok = shelf.handleDrop(providers)
                if ok { flash("Gambar disimpan ✓") }
                return ok
            }
        }
        .animation(Theme.spring, value: shelf.items)
        .animation(Theme.snappy, value: targeted)
    }

    @MainActor private func paste() {
        if shelf.pasteFromClipboard() {
            flash("Gambar ditempel ✓")
        } else {
            flash("Clipboard tidak berisi gambar")
        }
    }

    @MainActor private func flash(_ text: String) {
        withAnimation(Theme.snappy) { feedback = text }
        after(2.4) {
            if feedback == text { withAnimation(Theme.snappy) { feedback = nil } }
        }
    }
}

private struct DropZone: View {
    let targeted: Bool

    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: "tray.and.arrow.down")
                .font(.system(size: 26, weight: .regular))
                .foregroundStyle(Color.white.opacity(targeted ? 1 : 0.85))
                .scaleEffect(targeted ? 1.12 : 1)
            Text("Taruh / tempel gambar di sini (⌘V)")
                .font(.system(size: 12.5, weight: .medium))
                .foregroundStyle(Color.white.opacity(0.85))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(targeted ? Theme.accentSoft.opacity(0.08) : Color.clear)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(targeted ? Theme.accentSoft : Color.white.opacity(0.25),
                              style: StrokeStyle(lineWidth: targeted ? 2 : 1.2, dash: [6, 5]))
        )
    }
}

private struct ShelfThumb: View {
    let item: ShelfItem
    let onCopied: () -> Void
    @EnvironmentObject var shelf: ShelfStore
    @State private var hovering = false

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Group {
                if let img = shelf.thumbnail(item) {
                    Image(nsImage: img)
                        .resizable()
                        .scaledToFill()
                } else {
                    Theme.row
                }
            }
            .frame(minWidth: 0, maxWidth: .infinity)
            .frame(height: 96)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(Color.white.opacity(hovering ? 0.35 : 0.08), lineWidth: 1)
            )
            .scaleEffect(hovering ? 1.03 : 1)

            if hovering {
                HStack(spacing: 4) {
                    MiniRoundButton(icon: "doc.on.doc") {
                        shelf.copyToClipboard(item)
                        onCopied()
                    }
                    MiniRoundButton(icon: "xmark") {
                        withAnimation(Theme.spring) { shelf.remove(item) }
                    }
                }
                .padding(6)
                .transition(.opacity)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            shelf.copyToClipboard(item)
            onCopied()
        }
        .onDrag {
            NSItemProvider(contentsOf: shelf.url(for: item)) ?? NSItemProvider()
        }
        .onHover { h in
            withAnimation(Theme.snappy) { hovering = h }
        }
        .help("Klik untuk salin · seret ke app lain")
    }
}

private struct MiniRoundButton: View {
    let icon: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(Color.white)
                .frame(width: 22, height: 22)
                .background(Circle().fill(Color.black.opacity(0.6)))
        }
        .buttonStyle(PressableStyle())
    }
}
