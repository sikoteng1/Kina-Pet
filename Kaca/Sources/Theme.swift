import SwiftUI
import AppKit

// MARK: - Warna & animasi

enum Theme {
    // Palet gelap netral ala widget
    static let card = Color(hex: 0x1C1C1E)
    static let row = Color(hex: 0x2C2C2E)
    static let rowHover = Color(hex: 0x3A3A3C)
    static let sub = Color(hex: 0x8E8E93)

    /// Warna utama widget (bisa diganti di Pengaturan).
    static var accent: Color { Color(hex: AccentBox.shared.widget) }
    /// Versi lebih terang dari warna utama.
    static var accentSoft: Color { Color(nsColor: AccentBox.lighter(AccentBox.shared.widget)) }
    /// Teks yang terbaca di atas warna utama.
    static var onAccent: Color { AccentBox.isLight(AccentBox.shared.widget) ? Color(hex: 0x111113) : Color.white }
    /// Warna utama robot.
    static var robot: Color { Color(hex: AccentBox.shared.robot) }
    static var robotSoft: Color { Color(nsColor: AccentBox.lighter(AccentBox.shared.robot)) }
    static let mint = Color(hex: 0x30D158)        // hijau: selesai / baterai
    static let warm = Color(hex: 0xFF9F0A)
    static let blue = Color(hex: 0x0A84FF)
    static let red = Color(hex: 0xFF453A)
    static let yellow = Color(hex: 0xFFD60A)
    static let purple = Color(hex: 0xBF5AF2)
    static let ink = Color(hex: 0x0B1220)

    static let spring = Animation.spring(response: 0.38, dampingFraction: 0.82)
    static let snappy = Animation.spring(response: 0.28, dampingFraction: 0.86)
    static let liquid = Animation.spring(response: 0.5, dampingFraction: 0.78)
    /// Geser halaman: cepat di awal, mendarat lembut.
    static let page = Animation.spring(response: 0.36, dampingFraction: 0.9)
    static let soft = Animation.easeInOut(duration: 0.22)

    static let tabTransition = AnyTransition.asymmetric(
        insertion: .opacity.combined(with: .offset(y: 8)),
        removal: .opacity
    )

    /// Warna teks yang terbaca di atas warna latar tertentu.
    static func textOn(_ c: Color) -> Color {
        guard let ns = NSColor(c).usingColorSpace(.sRGB) else { return .white }
        let l = 0.2126 * ns.redComponent + 0.7152 * ns.greenComponent + 0.0722 * ns.blueComponent
        return l > 0.62 ? Color(hex: 0x111113) : .white
    }
}

// MARK: - Warna utama yang bisa diganti

/// Menyimpan warna utama widget & robot (aman dibaca dari mana saja).
final class AccentBox: @unchecked Sendable {
    static let shared = AccentBox()

    static let presets: [(name: String, hex: UInt32)] = [
        ("Biru", 0x0A84FF), ("Cyan", 0x22D3EE), ("Mint", 0x63E6BE), ("Hijau", 0x30D158),
        ("Kuning", 0xFFD60A), ("Oranye", 0xFF9F0A), ("Merah", 0xFF453A), ("Pink", 0xFF375F),
        ("Ungu", 0xBF5AF2), ("Indigo", 0x5E5CE6), ("Putih", 0xE5E5EA), ("Abu", 0x8E8E93)
    ]

    static let defaultWidget: UInt32 = 0x0A84FF
    static let defaultRobot: UInt32 = 0x22D3EE

    private let lock = NSLock()
    private var widgetHex: UInt32
    private var robotHex: UInt32

    private init() {
        widgetHex = UInt32(truncatingIfNeeded: Prefs.int("theme.widget", Int(AccentBox.defaultWidget)))
        robotHex = UInt32(truncatingIfNeeded: Prefs.int("theme.robot", Int(AccentBox.defaultRobot)))
    }

    var widget: UInt32 {
        lock.lock(); defer { lock.unlock() }
        return widgetHex
    }

    var robot: UInt32 {
        lock.lock(); defer { lock.unlock() }
        return robotHex
    }

    func setWidget(_ hex: UInt32) {
        lock.lock(); widgetHex = hex; lock.unlock()
        Prefs.d.set(Int(hex), forKey: "theme.widget")
    }

    func setRobot(_ hex: UInt32) {
        lock.lock(); robotHex = hex; lock.unlock()
        Prefs.d.set(Int(hex), forKey: "theme.robot")
    }

    static func lighter(_ hex: UInt32) -> NSColor {
        let c = NSColor(hex: hex)
        return c.blended(withFraction: 0.35, of: .white) ?? c
    }

    static func isLight(_ hex: UInt32) -> Bool {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.62
    }

    /// "#FF8800" / "ff8800" / "F80" → UInt32
    static func parseHex(_ text: String) -> UInt32? {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if t.hasPrefix("#") { t.removeFirst() }
        if t.count == 3 { t = t.map { "\($0)\($0)" }.joined() }
        guard t.count == 6, let v = UInt32(t, radix: 16) else { return nil }
        return v
    }

    static func hexString(_ hex: UInt32) -> String {
        String(format: "#%06X", hex)
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }
}

extension NSColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        let r = CGFloat((hex >> 16) & 0xFF) / 255.0
        let g = CGFloat((hex >> 8) & 0xFF) / 255.0
        let b = CGFloat(hex & 0xFF) / 255.0
        self.init(srgbRed: r, green: g, blue: b, alpha: alpha)
    }
}

// MARK: - Komponen dasar

struct Card<Content: View>: View {
    var padding: CGFloat = 12
    @ViewBuilder let content: Content

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(Theme.row)
            )
    }
}

struct SectionTitle: View {
    let title: String
    var systemImage: String? = nil
    var tint: Color = Theme.accent

    var body: some View {
        HStack(spacing: 6) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(tint)
            }
            Text(title)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Color.secondary)
            Spacer(minLength: 0)
        }
    }
}

struct PillButtonStyle: ButtonStyle {
    var tint: Color = Theme.accent
    var filled: Bool = true

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 12, weight: .semibold))
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .foregroundStyle(filled ? Theme.textOn(tint) : tint)
            .background(Capsule().fill(filled ? tint : tint.opacity(0.16)))
            .contentShape(Capsule())
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .animation(Theme.snappy, value: configuration.isPressed)
    }
}

struct IconButton: View {
    let systemName: String
    var size: CGFloat = 26
    var tint: Color = Color.primary
    var active: Bool = false
    var help: String = ""
    let action: () -> Void

    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: size * 0.46, weight: .semibold))
                .foregroundStyle(active ? Theme.onAccent : tint.opacity(0.9))
                .frame(width: size, height: size)
                .background(
                    Circle().fill(active ? Theme.accent : (hovering ? Theme.rowHover : Theme.row))
                )
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .help(help)
    }
}

struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.92 : 1)
            .animation(Theme.snappy, value: configuration.isPressed)
    }
}

struct CheckCircle: View {
    let done: Bool
    var tint: Color = Theme.accent
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle()
                    .strokeBorder(done ? tint : Color.secondary.opacity(0.6), lineWidth: 1.6)
                Circle()
                    .fill(tint)
                    .scaleEffect(done ? 1 : 0.01)
                    .opacity(done ? 1 : 0)
                Image(systemName: "checkmark")
                    .font(.system(size: 9, weight: .heavy))
                    .foregroundStyle(Theme.onAccent)
                    .scaleEffect(done ? 1 : 0.3)
                    .opacity(done ? 1 : 0)
            }
            .frame(width: 18, height: 18)
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
    }
}

struct InputField: View {
    let placeholder: String
    @Binding var text: String
    var icon: String = "plus"
    var onSubmit: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: icon)
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(Theme.accent)
            TextField(placeholder, text: $text)
                .textFieldStyle(.plain)
                .font(.system(size: 13))
                .onSubmit(onSubmit)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(Theme.row)
        )
    }
}

/// Latar kaca blur khas macOS.
struct VisualEffectBackground: NSViewRepresentable {
    var material: NSVisualEffectView.Material = .popover

    func makeNSView(context: Context) -> NSVisualEffectView {
        let v = NSVisualEffectView()
        v.material = material
        v.blendingMode = .behindWindow
        v.state = .active
        return v
    }

    func updateNSView(_ nsView: NSVisualEffectView, context: Context) {
        nsView.material = material
    }
}

/// Versi kecil karakter Kaca (robot visor) untuk header.
struct MascotFace: View {
    var body: some View {
        Canvas { ctx, size in
            // koordinat desain sama dengan karakter (kanvas 100x124), dipotong ke area 84x92
            let s = min(size.width / 84.0, size.height / 92.0)
            let ox = (size.width - 84 * s) / 2
            let oy = (size.height - 92 * s) / 2
            func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + (x - 8) * s, y: oy + (y - 4) * s) }
            func r(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(origin: p(x, y), size: CGSize(width: w * s, height: h * s)) }

            var stem = Path()
            stem.move(to: p(50, 27)); stem.addLine(to: p(50, 14))
            ctx.stroke(stem, with: .color(Color(hex: 0x64748B)), style: StrokeStyle(lineWidth: 2.6 * s, lineCap: .round))
            ctx.fill(Path(ellipseIn: r(46, 8, 8, 8)), with: .color(Theme.robotSoft))

            let shell = Path(roundedRect: r(16, 26, 68, 66), cornerRadius: 24 * s, style: .continuous)
            ctx.fill(shell, with: .linearGradient(Gradient(colors: [Color(hex: 0x3A475C), Color(hex: 0x111827)]),
                                                 startPoint: p(50, 26), endPoint: p(50, 92)))
            ctx.stroke(shell, with: .color(Theme.robot.opacity(0.7)), lineWidth: 1.6 * s)

            var visor = Path()
            visor.move(to: p(23, 49))
            visor.addQuadCurve(to: p(31, 42), control: p(23, 42))
            visor.addLine(to: p(69, 42))
            visor.addQuadCurve(to: p(77, 49), control: p(77, 42))
            visor.addLine(to: p(75.5, 56))
            visor.addQuadCurve(to: p(66, 63), control: p(74, 63))
            visor.addLine(to: p(57, 63))
            visor.addQuadCurve(to: p(50, 57.5), control: p(52.5, 63))
            visor.addQuadCurve(to: p(43, 63), control: p(47.5, 63))
            visor.addLine(to: p(34, 63))
            visor.addQuadCurve(to: p(24.5, 56), control: p(26, 63))
            visor.closeSubpath()
            ctx.fill(visor, with: .color(Color(hex: 0x05070A)))
            ctx.fill(visor, with: .linearGradient(Gradient(colors: [Theme.robot.opacity(0.5), Theme.robot.opacity(0)]),
                                                  startPoint: p(23, 42), endPoint: p(48, 63)))

            var glint = Path()
            glint.move(to: p(30, 46)); glint.addLine(to: p(36, 46))
            ctx.stroke(glint, with: .color(Color.white.opacity(0.85)), style: StrokeStyle(lineWidth: 2 * s, lineCap: .round))

            var mouth = Path()
            mouth.move(to: p(42, 74))
            mouth.addQuadCurve(to: p(59, 71.5), control: p(50, 78.5))
            ctx.stroke(mouth, with: .color(Color(hex: 0xE2E8F0)), style: StrokeStyle(lineWidth: 2.6 * s, lineCap: .round))
        }
    }
}

/// Latar kartu: abu gelap solid seperti widget.
struct PanelBackground: View {
    var body: some View {
        Theme.card
    }
}

// MARK: - Format tanggal (Bahasa Indonesia)

enum AppCal {
    static let locale = Locale(identifier: "id_ID")

    static let cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "id_ID")
        c.firstWeekday = 2 // Senin
        c.timeZone = TimeZone.current
        return c
    }()

    static func formatter(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = locale
        f.dateFormat = format
        return f
    }

    static let monthYear = formatter("MMMM yyyy")
    static let dayLong = formatter("EEEE, d MMMM")
    static let dayShort = formatter("EEE, d MMM")
    static let time = formatter("HH:mm")
    static let dayKey = formatter("yyyy-MM-dd")
    static let weekday = formatter("EEEE")
    static let headerDate = formatter("EEE d MMM yyyy")
    static let headerTime = formatter("HH.mm")
    static let dayMonth = formatter("d MMM")
    static let dayMonthYear = formatter("d MMM yyyy")
    static let weekdaySymbols = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]

    static func greeting(for date: Date) -> String {
        let h = cal.component(.hour, from: date)
        switch h {
        case 4..<11: return "Selamat pagi"
        case 11..<15: return "Selamat siang"
        case 15..<18: return "Selamat sore"
        default: return "Selamat malam"
        }
    }

    static func relative(_ date: Date, from now: Date = Date()) -> String {
        let mins = Int((date.timeIntervalSince(now) / 60).rounded())
        if mins <= 0 { return "sedang berlangsung" }
        if mins < 60 { return "\(mins) menit lagi" }
        let hours = mins / 60
        if hours < 24 { return "\(hours) jam lagi" }
        return dayShort.string(from: date)
    }
}

// MARK: - Util

/// Jalankan sesuatu di main actor setelah jeda (aman untuk Swift Concurrency).
@MainActor
func after(_ seconds: Double, _ work: @escaping @MainActor () -> Void) {
    Task { @MainActor in
        try? await Task.sleep(nanoseconds: UInt64(max(0, seconds) * 1_000_000_000))
        work()
    }
}
