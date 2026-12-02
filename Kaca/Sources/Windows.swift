import AppKit

/// Jendela transparan tempat karakter melayang.
@MainActor
final class MascotWindow: NSPanel {
    init(contentRect: NSRect) {
        super.init(contentRect: contentRect,
                   styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered,
                   defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        level = NSWindow.Level(rawValue: NSWindow.Level.floating.rawValue + 1) // selalu di atas panel
        collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        isMovableByWindowBackground = false
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        animationBehavior = .none
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// Panel utama (kartu kaca blur) yang muncul di samping karakter.
@MainActor
final class HubPanel: NSPanel {
    var onEscape: (() -> Void)?

    init(contentRect: NSRect) {
        super.init(contentRect: contentRect,
                   styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView],
                   backing: .buffered,
                   defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false // bayangan digambar oleh SwiftUI supaya ikut animasi
        level = .floating
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        isMovableByWindowBackground = false
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        animationBehavior = .none
        becomesKeyOnlyIfNeeded = false
    }

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    override func cancelOperation(_ sender: Any?) {
        onEscape?()
    }
}

enum HubMetrics {
    static let width: CGFloat = 372
    static let margin: CGFloat = 26
    /// header + footer + padding di luar area isi
    static let chrome: CGFloat = 128
    /// ruang yang benar-benar dipakai header/footer/padding (16+30+12 + 12+30+16)
    static let cardChrome: CGFloat = 116

    static func contentHeight(for tab: HubTab, expanded: Bool) -> CGFloat {
        switch tab {
        case .music: return expanded ? 470 : 150
        case .focus: return 226
        case .tasks: return expanded ? 540 : 400
        case .notes: return expanded ? 440 : 250
        case .calc: return 458
        case .calendar: return 410
        case .shelf: return expanded ? 400 : 220
        case .system: return 330
        case .settings: return 420
        }
    }

    static func cardHeight(for tab: HubTab, expanded: Bool) -> CGFloat {
        contentHeight(for: tab, expanded: expanded) + chrome
    }

    static var maxCardHeight: CGFloat {
        HubTab.allCases.map { cardHeight(for: $0, expanded: true) }.max() ?? 680
    }

    static func panelSize(cardHeight: CGFloat) -> CGSize {
        CGSize(width: width + margin * 2, height: cardHeight + margin * 2)
    }
}
