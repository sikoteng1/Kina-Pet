import SwiftUI

// MARK: - Akar panel: satu kartu widget, halaman digeser seperti carousel

struct HubRootView: View {
    @EnvironmentObject var hub: HubState
    @EnvironmentObject var actions: AppActions

    var body: some View {
        HubCard()
            // ganti warna widget → kartu digambar ulang dengan warna baru
            .id(actions.themeVersion)
            .tint(Theme.accent)
            .frame(width: HubMetrics.width, height: hub.cardHeight)
            .scaleEffect(hub.isOpen ? 1 : 0.88, anchor: hub.anchor)
            .opacity(hub.isOpen ? 1 : 0)
            .padding(HubMetrics.margin)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: hub.growsUp ? .bottom : .top)
    }
}

struct HubCard: View {
    @EnvironmentObject var hub: HubState

    private let pageWidth = HubMetrics.width - 36
    /// jarak geser halaman saat masuk/keluar
    private let slide: CGFloat = 34
    /// halaman tak aktif dipindah sejauh ini ke bawah (di luar jendela)
    private let parkOffset: CGFloat = 4000

    var body: some View {
        VStack(spacing: 12) {
            HubHeader()
            pager
            PagerFooter()
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 16)
        .background(Theme.card)
        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 30, style: .continuous)
                .strokeBorder(Color.white.opacity(0.07), lineWidth: 1)
        )
        .background(CardShadowBackground(radius: 30))
    }

    /// Semua halaman tetap hidup & ditumpuk di tempat yang sama. Saat pindah, hanya
    /// halaman lama & baru yang bergeser sedikit + memudar → kontrol AppKit di halaman lain
    /// tidak ikut dipindah tiap frame (itu sumber lag sebelumnya).
    private var pager: some View {
        let all = HubTab.allCases
        let activeIndex = all.firstIndex(of: hub.tab) ?? 0
        return ZStack(alignment: .topLeading) {
            ForEach(all.indices, id: \.self) { i in
                let t = all[i]
                let active = i == activeIndex
                let parked = !active && !hub.leaving.contains(t)
                pageView(t)
                    .frame(width: pageWidth,
                           height: HubMetrics.contentHeight(for: t, expanded: hub.expanded.contains(t)),
                           alignment: .top)
                    .environment(\.pageTab, t)
                    .environment(\.isActivePage, active)
                    // Halaman tersembunyi diparkir di luar jendela (tanpa animasi). Kontrol AppKit
                    // (scroll, kolom teks, YouTube) tetap bisa menangkap klik walau transparan.
                    .offset(y: parked ? parkOffset : 0)
                    .animation(nil, value: parked)
                    .offset(x: active ? 0 : (i < activeIndex ? -slide : slide))
                    .opacity(active ? 1 : 0)
                    .allowsHitTesting(active)
                    .accessibilityHidden(!active)
                    .zIndex(active ? 1 : 0)
            }
        }
        .frame(width: pageWidth, height: max(0, hub.cardHeight - HubMetrics.cardChrome), alignment: .topLeading)
        .clipped()
    }

    @ViewBuilder
    private func pageView(_ t: HubTab) -> some View {
        switch t {
        case .music: MusicPage()
        case .focus: FocusPage()
        case .tasks: TodoTab()
        case .notes: NotesPage()
        case .calc: CalcPage()
        case .calendar: CalendarTab()
        case .shelf: ShelfPage()
        case .system: SystemTab()
        case .settings: SettingsPage()
        }
    }
}

// MARK: - Info halaman lewat environment

private struct PageTabKey: EnvironmentKey {
    static let defaultValue: HubTab? = nil
}

private struct ActivePageKey: EnvironmentKey {
    static let defaultValue = true
}

extension EnvironmentValues {
    /// Halaman tempat view ini berada.
    var pageTab: HubTab? {
        get { self[PageTabKey.self] }
        set { self[PageTabKey.self] = newValue }
    }

    /// true kalau halaman ini sedang tampil (dipakai untuk shortcut keyboard).
    var isActivePage: Bool {
        get { self[ActivePageKey.self] }
        set { self[ActivePageKey.self] = newValue }
    }
}

// MARK: - Bayangan kartu murah (CALayer + shadowPath, tanpa render offscreen)

struct CardShadowBackground: NSViewRepresentable {
    var radius: CGFloat = 30

    func makeNSView(context: Context) -> ShadowCardView {
        let v = ShadowCardView()
        v.radius = radius
        return v
    }

    func updateNSView(_ nsView: ShadowCardView, context: Context) {
        nsView.radius = radius
    }
}

final class ShadowCardView: NSView {
    var radius: CGFloat = 30 {
        didSet { needsLayout = true }
    }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        if let l = layer {
            l.backgroundColor = NSColor(hex: 0x1C1C1E).cgColor
            l.cornerRadius = radius
            l.cornerCurve = .continuous
            l.masksToBounds = false
            l.shadowColor = NSColor.black.cgColor
            l.shadowOpacity = 0.5
            l.shadowRadius = 16
            l.shadowOffset = .zero
        }
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) tidak dipakai")
    }

    override func layout() {
        super.layout()
        guard let l = layer else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        l.cornerRadius = radius
        l.shadowPath = CGPath(roundedRect: bounds, cornerWidth: radius, cornerHeight: radius, transform: nil)
        CATransaction.commit()
    }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

// MARK: - Header: equalizer · baterai · tanggal & jam · tutup

struct HubHeader: View {
    @EnvironmentObject var hub: HubState
    @EnvironmentObject var actions: AppActions
    @EnvironmentObject var yt: YouTubeController
    @EnvironmentObject var ambient: AmbientStore

    var body: some View {
        HStack(spacing: 0) {
            Button {
                hub.go(to: .music)
            } label: {
                EqualizerIcon(active: yt.isPlaying || ambient.current != nil)
                    .frame(width: 30, height: 30)
                    .contentShape(Rectangle())
            }
            .buttonStyle(PressableStyle())
            .help("Musik")

            Spacer(minLength: 6)

            TimelineView(.everyMinute) { ctx in
                HStack(spacing: 9) {
                    BatteryRing()
                    Text(AppCal.headerDate.string(from: ctx.date))
                        .font(.system(size: 13.5))
                        .foregroundStyle(Color.white.opacity(0.85))
                    Text(AppCal.headerTime.string(from: ctx.date))
                        .font(.system(size: 13.5, weight: .bold).monospacedDigit())
                        .foregroundStyle(Color.white)
                }
            }

            Spacer(minLength: 6)

            CircleButton(icon: "xmark", size: 30, help: "Tutup (Esc)") { actions.close() }
        }
        .frame(height: 30)
    }
}

struct EqualizerIcon: View {
    let active: Bool

    var body: some View {
        Group {
            if active {
                TimelineView(.periodic(from: .now, by: 0.2)) { ctx in
                    bars(ctx.date.timeIntervalSinceReferenceDate)
                }
            } else {
                bars(nil)
            }
        }
    }

    private func bars(_ t: Double?) -> some View {
        HStack(spacing: 2.4) {
            ForEach(0..<3, id: \.self) { i in
                Capsule()
                    .fill(active ? Theme.accentSoft : Color.white.opacity(0.92))
                    .frame(width: 2.8, height: height(i, t))
                    .animation(.easeInOut(duration: 0.2), value: height(i, t))
            }
        }
    }

    private func height(_ i: Int, _ t: Double?) -> CGFloat {
        let base: [CGFloat] = [6, 11, 7]
        guard let t else { return base[i] }
        let v = sin(t * (5.0 + Double(i) * 1.7) + Double(i) * 1.3)
        return 5 + CGFloat((v + 1) / 2) * 10
    }
}

struct BatteryRing: View {
    var body: some View {
        let b = SysProbe.battery()
        let pct = Double(b?.percent ?? 100) / 100
        let charging = (b?.charging ?? false) || (b?.onAC ?? (b == nil))
        let color: Color = pct <= 0.2 && !charging ? Theme.red : (pct <= 0.4 && !charging ? Theme.warm : Theme.mint)
        ZStack {
            Circle()
                .stroke(Color.white.opacity(0.12), lineWidth: 2.6)
            Circle()
                .trim(from: 0, to: max(0.02, pct))
                .stroke(color, style: StrokeStyle(lineWidth: 2.6, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if charging {
                Image(systemName: "bolt.fill")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(color)
            }
        }
        .frame(width: 22, height: 22)
        .help(b.map { "Baterai \($0.percent)%" + ($0.charging ? " · mengisi" : "") } ?? "Tersambung listrik")
    }
}

struct CircleButton: View {
    let icon: String
    var size: CGFloat = 30
    var help: String = ""
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: size * 0.42, weight: .bold))
                .foregroundStyle(Color.white.opacity(0.92))
                .frame(width: size, height: size)
                .background(Circle().fill(hovering ? Theme.rowHover : Theme.row))
                .contentShape(Circle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .help(help)
    }
}

// MARK: - Footer: panah + titik halaman

struct PagerFooter: View {
    @EnvironmentObject var hub: HubState
    @Namespace private var ns

    var body: some View {
        HStack(spacing: 0) {
            CircleButton(icon: "arrow.left", size: 30, help: "Sebelumnya (⌥⌘←)") { hub.step(-1) }
                .keyboardShortcut(.leftArrow, modifiers: [.command, .option])
            Spacer()
            HStack(spacing: 5) {
                ForEach(HubTab.allCases) { t in
                    Button {
                        hub.go(to: t)
                    } label: {
                        ZStack {
                            if t == hub.tab {
                                Capsule()
                                    .fill(Color.white)
                                    .frame(width: 30, height: 5)
                                    .matchedGeometryEffect(id: "pager-dot", in: ns)
                            } else {
                                Circle()
                                    .fill(Color.white.opacity(0.32))
                                    .frame(width: 5, height: 5)
                            }
                        }
                        .frame(height: 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .help(t.title)
                }
            }
            Spacer()
            CircleButton(icon: "arrow.right", size: 30, help: "Berikutnya (⌥⌘→)") { hub.step(1) }
                .keyboardShortcut(.rightArrow, modifiers: [.command, .option])
        }
        .frame(height: 30)
    }
}

// MARK: - Komponen judul halaman

/// Judul besar + tombol perbesar/kecilkan (seperti "Catatan hari ini ⤢").
struct PageTitle<Accessory: View>: View {
    let title: String
    @ViewBuilder var accessory: Accessory
    @Environment(\.pageTab) private var pageTab

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Text(title)
                .font(.system(size: 23, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            accessory
            Spacer(minLength: 4)
            if let t = pageTab, t.expandable {
                ExpandButton()
            }
        }
    }
}

extension PageTitle where Accessory == EmptyView {
    init(title: String) {
        self.init(title: title) { EmptyView() }
    }
}

struct ExpandButton: View {
    @EnvironmentObject var hub: HubState
    @Environment(\.pageTab) private var pageTab
    @State private var hovering = false

    var body: some View {
        let target = pageTab ?? hub.tab
        let expanded = hub.expanded.contains(target)
        Button {
            hub.toggleExpanded(target)
        } label: {
            Image(systemName: expanded ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right")
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(Color.white.opacity(0.9))
                .frame(width: 28, height: 28)
                .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(hovering ? Theme.rowHover : Theme.row))
                .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .help(expanded ? "Perkecil" : "Perbesar")
    }
}

// MARK: - Halaman Pengaturan

struct SettingsPage: View {
    @EnvironmentObject var actions: AppActions
    @EnvironmentObject var pomodoro: PomodoroStore
    @EnvironmentObject var weather: WeatherStore

    @State private var launchAtLogin = false
    @State private var cityDraft = ""
    @AppStorage("anim.genie") private var genieOn = true
    @AppStorage("hub.pinned") private var pinned = false
    @Environment(\.isActivePage) private var isActive

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            PageTitle(title: "Pengaturan")
            ScrollView {
                VStack(spacing: 10) {
                    Card {
                        VStack(alignment: .leading, spacing: 12) {
                            SectionTitle(title: "Tema warna", systemImage: "paintpalette.fill")
                            ColorRow(title: "Widget", selected: actions.widgetHex) { actions.setWidgetColor($0) }
                            ColorRow(title: "Robot", selected: actions.robotHex) { actions.setRobotColor($0) }
                            HStack(spacing: 10) {
                                MascotFace()
                                    .frame(width: 28, height: 30)
                                    .id(actions.robotHex)
                                Text("Contoh tombol")
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundStyle(Theme.onAccent)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 6)
                                    .background(Capsule().fill(Theme.accent))
                                Spacer()
                                Button("Samakan") { actions.setRobotColor(actions.widgetHex) }
                                    .buttonStyle(PillButtonStyle(tint: Theme.sub, filled: false))
                                    .help("Robot pakai warna widget")
                                Button("Reset") {
                                    actions.setWidgetColor(AccentBox.defaultWidget)
                                    actions.setRobotColor(AccentBox.defaultRobot)
                                }
                                .buttonStyle(PillButtonStyle(tint: Theme.sub, filled: false))
                            }
                        }
                    }

                    Card {
                        VStack(alignment: .leading, spacing: 10) {
                            SectionTitle(title: "Umum", systemImage: "sparkles")
                            Toggle("Buka otomatis saat Mac menyala", isOn: Binding(
                                get: { launchAtLogin },
                                set: { v in launchAtLogin = actions.setLaunchAtLogin(v) }
                            ))
                            Toggle("Tutup panel saat klik di luar", isOn: Binding(
                                get: { !pinned },
                                set: { v in pinned = !v }
                            ))
                            Toggle("Animasi genie saat buka/tutup", isOn: $genieOn)
                            Toggle("Tampilkan robot di layar", isOn: Binding(
                                get: { actions.mascotVisible },
                                set: { v in actions.setMascotVisible(v) }
                            ))
                            HStack {
                                Text("Ukuran robot")
                                Spacer()
                                Picker("", selection: Binding(
                                    get: { actions.mascotScale },
                                    set: { v in actions.setMascotScale(v) }
                                )) {
                                    Text("Kecil").tag(0.8)
                                    Text("Sedang").tag(1.0)
                                    Text("Besar").tag(1.25)
                                }
                                .pickerStyle(.segmented)
                                .labelsHidden()
                                .frame(width: 170)
                            }
                        }
                        .font(.system(size: 12.5))
                        .toggleStyle(.switch)
                        .controlSize(.small)
                    }

                    Card {
                        VStack(alignment: .leading, spacing: 10) {
                            SectionTitle(title: "Pomodoro", systemImage: "timer", tint: Theme.red)
                            Stepper("Fokus: \(pomodoro.focusMinutes) menit", value: $pomodoro.focusMinutes, in: 5...90, step: 5)
                            Stepper("Istirahat pendek: \(pomodoro.shortMinutes) menit", value: $pomodoro.shortMinutes, in: 1...30)
                            Stepper("Istirahat panjang: \(pomodoro.longMinutes) menit", value: $pomodoro.longMinutes, in: 5...60, step: 5)
                            Toggle("Mulai sesi berikutnya otomatis", isOn: $pomodoro.autoStart)
                                .toggleStyle(.switch)
                                .controlSize(.small)
                        }
                        .font(.system(size: 12.5))
                    }

                    Card {
                        VStack(alignment: .leading, spacing: 8) {
                            SectionTitle(title: "Cuaca", systemImage: "cloud.sun.fill", tint: Theme.mint)
                            InputField(placeholder: "Nama kota, mis. Bandung", text: $cityDraft, icon: "mappin.and.ellipse") {
                                weather.setCity(cityDraft)
                            }
                            Text("Tekan Enter untuk menyimpan. Sekarang: \(weather.city)")
                                .font(.system(size: 11))
                                .foregroundStyle(Theme.sub)
                        }
                    }

                    Card {
                        VStack(alignment: .leading, spacing: 6) {
                            SectionTitle(title: "Pintasan", systemImage: "keyboard")
                            shortcutRow("⌃ ⌥ K", "Buka / tutup panel dari mana saja")
                            shortcutRow("⌥⌘ ← / →", "Pindah halaman widget")
                            shortcutRow("Esc", "Tutup panel")
                            shortcutRow("Klik kanan robot", "Menu cepat")
                            shortcutRow("Kalkulator", "Ketik angka · Enter = · ⌫ hapus · C bersihkan")
                            shortcutRow("⌘C / ⌘V", "Salin hasil / tempel angka di Kalkulator")
                        }
                    }

                    Button {
                        actions.quit()
                    } label: {
                        Label("Keluar dari Kaca", systemImage: "power")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PillButtonStyle(tint: Theme.red, filled: false))

                    Text("Kaca · gratis & berjalan lokal di Mac kamu")
                        .font(.system(size: 10.5))
                        .foregroundStyle(Theme.sub)
                        .frame(maxWidth: .infinity)
                }
                .padding(.bottom, 4)
            }
            .scrollIndicators(.hidden)
        }
        .onAppear {
            launchAtLogin = actions.launchAtLoginEnabled()
            cityDraft = weather.city
        }
        .onChange(of: isActive) { active in
            if active { launchAtLogin = actions.launchAtLoginEnabled() }
        }
    }

    private func shortcutRow(_ key: String, _ text: String) -> some View {
        HStack(spacing: 8) {
            Text(key)
                .font(.system(size: 11, weight: .semibold))
                .padding(.horizontal, 7)
                .padding(.vertical, 3)
                .background(RoundedRectangle(cornerRadius: 6).fill(Theme.rowHover))
            Text(text)
                .font(.system(size: 12))
                .foregroundStyle(Theme.sub)
        }
    }
}

// MARK: - Pemilih warna

private struct ColorRow: View {
    let title: String
    let selected: UInt32
    let onPick: (UInt32) -> Void
    @State private var hexDraft = ""

    private let cols = Array(repeating: GridItem(.flexible(), spacing: 6), count: 6)

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text(title)
                    .font(.system(size: 12.5, weight: .medium))
                Spacer()
                Circle()
                    .fill(Color(hex: selected))
                    .frame(width: 12, height: 12)
                TextField(AccentBox.hexString(selected), text: $hexDraft)
                    .textFieldStyle(.plain)
                    .font(.system(size: 11.5).monospaced())
                    .frame(width: 70)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Theme.rowHover))
                    .onSubmit {
                        if let v = AccentBox.parseHex(hexDraft) { onPick(v) }
                        hexDraft = ""
                    }
                    .help("Ketik kode warna, mis. #FF8800, lalu Enter")
            }
            LazyVGrid(columns: cols, spacing: 8) {
                ForEach(AccentBox.presets.indices, id: \.self) { i in
                    let p = AccentBox.presets[i]
                    Swatch(hex: p.hex, name: p.name, selected: p.hex == selected) { onPick(p.hex) }
                }
            }
        }
    }
}

private struct Swatch: View {
    let hex: UInt32
    let name: String
    let selected: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle()
                    .fill(Color(hex: hex))
                    .frame(width: 26, height: 26)
                    .shadow(color: Color(hex: hex).opacity(selected ? 0.6 : 0), radius: 6)
                Circle()
                    .strokeBorder(Color.white.opacity(selected ? 0.95 : (hovering ? 0.4 : 0)), lineWidth: 2)
                    .frame(width: 33, height: 33)
                Image(systemName: "checkmark")
                    .font(.system(size: 10, weight: .heavy))
                    .foregroundStyle(AccentBox.isLight(hex) ? Color(hex: 0x111113) : Color.white)
                    .opacity(selected ? 1 : 0)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 34)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .animation(Theme.snappy, value: selected)
        .help(name)
    }
}
