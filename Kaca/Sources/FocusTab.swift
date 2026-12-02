import SwiftUI
import AVFoundation
import UserNotifications

// MARK: - Pomodoro

enum PomoMode: String, CaseIterable, Identifiable {
    case focus, short, long
    var id: String { rawValue }

    var label: String {
        switch self {
        case .focus: return "Fokus"
        case .short: return "Istirahat"
        case .long: return "Istirahat panjang"
        }
    }

    var shortLabel: String {
        switch self {
        case .focus: return "Fokus"
        case .short: return "Pendek"
        case .long: return "Panjang"
        }
    }

    var tint: Color {
        switch self {
        case .focus: return Theme.red
        case .short: return Theme.blue
        case .long: return Theme.accentSoft
        }
    }

    var nsTint: NSColor {
        switch self {
        case .focus: return NSColor(hex: 0xFF453A)
        case .short: return NSColor(hex: 0x0A84FF)
        case .long: return NSColor(hex: 0x64D2FF)
        }
    }

    var caption: String {
        switch self {
        case .focus: return "fokus time"
        case .short: return "break time"
        case .long: return "long break"
        }
    }
}

@MainActor
final class PomodoroStore: ObservableObject {
    @Published private(set) var mode: PomoMode = .focus
    @Published private(set) var remaining: Int = 25 * 60
    @Published private(set) var isRunning = false
    @Published private(set) var sessionsToday = 0

    @Published var focusMinutes = Prefs.int("pomo.focus", 25) {
        didSet { Prefs.d.set(focusMinutes, forKey: "pomo.focus"); durationChanged(.focus) }
    }
    @Published var shortMinutes = Prefs.int("pomo.short", 5) {
        didSet { Prefs.d.set(shortMinutes, forKey: "pomo.short"); durationChanged(.short) }
    }
    @Published var longMinutes = Prefs.int("pomo.long", 15) {
        didSet { Prefs.d.set(longMinutes, forKey: "pomo.long"); durationChanged(.long) }
    }
    @Published var autoStart = Prefs.bool("pomo.auto", false) {
        didSet { Prefs.d.set(autoStart, forKey: "pomo.auto") }
    }

    /// Dipanggil saat sesi selesai (untuk animasi karakter).
    var onComplete: ((PomoMode) -> Void)?

    private var endDate: Date?
    private var ticker: Task<Void, Never>?
    private var askedNotification = false

    init() {
        remaining = focusMinutes * 60
        loadSessions()
    }

    func duration(_ m: PomoMode) -> Int {
        switch m {
        case .focus: return focusMinutes * 60
        case .short: return shortMinutes * 60
        case .long: return longMinutes * 60
        }
    }

    var total: Int { duration(mode) }
    var progress: Double { 1 - Double(remaining) / Double(max(total, 1)) }
    var timeString: String { String(format: "%02d:%02d", remaining / 60, remaining % 60) }
    var isPausedMidway: Bool { !isRunning && remaining < total }

    func toggle() { isRunning ? pause() : start() }

    func start() {
        guard !isRunning else { return }
        if remaining <= 0 { remaining = total }
        endDate = Date().addingTimeInterval(TimeInterval(remaining))
        isRunning = true
        startTicker()
        requestNotificationPermission()
    }

    func pause() {
        guard isRunning else { return }
        tick()
        isRunning = false
        ticker?.cancel()
        ticker = nil
        endDate = nil
    }

    func reset() {
        pause()
        remaining = total
    }

    func setMode(_ m: PomoMode) {
        pause()
        mode = m
        remaining = duration(m)
    }

    func skip() { finish(natural: false) }

    /// Tombol − / +: saat jalan menggeser sisa waktu, saat diam mengubah durasi mode.
    func adjust(minutes: Int) {
        if isRunning, let end = endDate {
            let newEnd = end.addingTimeInterval(TimeInterval(minutes * 60))
            if newEnd.timeIntervalSinceNow < 10 { return }
            endDate = newEnd
            tick()
            return
        }
        switch mode {
        case .focus: focusMinutes = min(max(focusMinutes + minutes, 1), 180)
        case .short: shortMinutes = min(max(shortMinutes + minutes, 1), 60)
        case .long: longMinutes = min(max(longMinutes + minutes, 1), 90)
        }
    }

    private func durationChanged(_ m: PomoMode) {
        if mode == m && !isRunning { remaining = duration(m) }
    }

    private func startTicker() {
        ticker?.cancel()
        ticker = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 250_000_000)
                guard let self else { return }
                self.tick()
            }
        }
    }

    private func tick() {
        guard let end = endDate else { return }
        let r = max(0, Int(ceil(end.timeIntervalSinceNow)))
        if r != remaining { remaining = r }
        if r == 0 && isRunning { finish(natural: true) }
    }

    private func finish(natural: Bool) {
        let finished = mode
        isRunning = false
        ticker?.cancel()
        ticker = nil
        endDate = nil
        if finished == .focus && natural {
            sessionsToday += 1
            saveSessions()
        }
        let next: PomoMode
        if finished == .focus {
            next = (sessionsToday > 0 && sessionsToday % 4 == 0) ? .long : .short
        } else {
            next = .focus
        }
        mode = next
        remaining = duration(next)

        if natural {
            NSSound(named: "Glass")?.play()
            onComplete?(finished)
            if finished == .focus {
                notify("Sesi fokus selesai 🎉", "Waktunya \(next.label.lowercased()) \(duration(next) / 60) menit.")
            } else {
                notify("Istirahat selesai", "Yuk lanjut fokus \(focusMinutes) menit lagi 💪")
            }
            if autoStart { start() }
        }
    }

    private func loadSessions() {
        let today = AppCal.dayKey.string(from: Date())
        if Prefs.d.string(forKey: "pomo.day") == today {
            sessionsToday = Prefs.d.integer(forKey: "pomo.count")
        } else {
            sessionsToday = 0
        }
    }

    private func saveSessions() {
        Prefs.d.set(AppCal.dayKey.string(from: Date()), forKey: "pomo.day")
        Prefs.d.set(sessionsToday, forKey: "pomo.count")
    }

    private func requestNotificationPermission() {
        guard !askedNotification, Bundle.main.bundleURL.pathExtension == "app" else { return }
        askedNotification = true
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func notify(_ title: String, _ body: String) {
        guard Bundle.main.bundleURL.pathExtension == "app" else { return }
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        c.sound = .default
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil)
        UNUserNotificationCenter.current().add(req) { _ in }
    }
}

// MARK: - Suara ambient (dibuat langsung oleh app, tanpa internet)

enum AmbientKind: Int, CaseIterable, Identifiable {
    case rain = 0, waves, fire, white, pink, brown
    var id: Int { rawValue }

    var label: String {
        switch self {
        case .rain: return "Hujan"
        case .waves: return "Ombak"
        case .fire: return "Api unggun"
        case .white: return "White noise"
        case .pink: return "Pink noise"
        case .brown: return "Brown noise"
        }
    }

    var icon: String {
        switch self {
        case .rain: return "cloud.rain.fill"
        case .waves: return "water.waves"
        case .fire: return "flame.fill"
        case .white: return "wind"
        case .pink: return "waveform"
        case .brown: return "waveform.path"
        }
    }
}

/// Generator noise real-time. Dipanggil dari thread audio — tanpa alokasi, tanpa lock.
final class NoiseGenerator {
    var kind: Int = 0
    var target: Float = 0
    var sampleRate: Float = 44_100

    private var gain: Float = 0
    private var seed: UInt32 = 0x9E37_79B9
    private var b0: Float = 0, b1: Float = 0, b2: Float = 0, b3: Float = 0, b4: Float = 0, b5: Float = 0, b6: Float = 0
    private var brownState: Float = 0
    private var lp: Float = 0
    private var lp2: Float = 0
    private var dropEnv: Float = 0
    private var crackEnv: Float = 0
    private var phase: Float = 0

    @inline(__always) private func white() -> Float {
        seed ^= seed << 13
        seed ^= seed >> 17
        seed ^= seed << 5
        return Float(seed) * (2.0 / 4_294_967_295.0) - 1.0
    }

    @inline(__always) private func pink(_ w: Float) -> Float {
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.96900 * b2 + w * 0.1538520
        b3 = 0.86650 * b3 + w * 0.3104856
        b4 = 0.55000 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.0168980
        let p = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362
        b6 = w * 0.115926
        return p * 0.11
    }

    @inline(__always) private func brown(_ w: Float) -> Float {
        brownState = (brownState + 0.02 * w) / 1.02
        return brownState * 3.5
    }

    func render(left: UnsafeMutablePointer<Float>, right: UnsafeMutablePointer<Float>?, frames: Int) {
        let k = kind
        let tgt = target
        let waveStep: Float = 1.0 / (max(sampleRate, 8000) * 9.0)
        for i in 0..<frames {
            gain += (tgt - gain) * 0.0004
            var s: Float = 0
            if gain > 0.00005 {
                let w = white()
                switch k {
                case 0: // hujan: desis + tetesan acak
                    let p = pink(w)
                    lp += 0.12 * (p - lp)
                    let hiss = (p - lp) * 1.5 + p * 0.3
                    if white() > 0.9992 { dropEnv = 0.35 + 0.5 * abs(white()) }
                    dropEnv *= 0.994
                    s = hiss * 0.6 + w * dropEnv * 0.45
                case 1: // ombak: brown noise dengan gelombang pelan
                    phase += waveStep
                    if phase > 1 { phase -= 1 }
                    let swell = 0.5 - 0.5 * cos(2 * Float.pi * phase)
                    let shaped = swell * swell
                    s = brown(w) * (0.25 + 0.75 * shaped) + pink(w) * 0.35 * shaped
                case 2: // api unggun: gemuruh + letupan
                    let b = brown(w)
                    lp2 += 0.02 * (b - lp2)
                    if white() > 0.9996 { crackEnv = 0.4 + 0.5 * abs(white()) }
                    if white() > 0.99985 { crackEnv = 1.0 }
                    crackEnv *= 0.985
                    s = lp2 * 1.4 + b * 0.25 + w * crackEnv * 0.7
                case 3:
                    s = w * 0.3
                case 4:
                    s = pink(w)
                default:
                    s = brown(w)
                }
                s = max(-1, min(1, s * gain))
            }
            left[i] = s
            right?[i] = s
        }
    }
}

final class AmbientEngine {
    private let engine = AVAudioEngine()
    private var node: AVAudioSourceNode?
    private let gen = NoiseGenerator()
    private var observer: NSObjectProtocol?
    private var stopWork: DispatchWorkItem?

    func play(kind: Int, volume: Float) {
        stopWork?.cancel()
        gen.kind = kind
        gen.target = volume
        if node == nil { setup() }
        if !engine.isRunning {
            do { try engine.start() } catch { NSLog("Kaca audio error: %@", String(describing: error)) }
        }
    }

    func setVolume(_ v: Float) { gen.target = v }

    func stop() {
        gen.target = 0
        stopWork?.cancel()
        let w = DispatchWorkItem { [weak self] in
            guard let self, self.gen.target == 0 else { return }
            self.engine.pause()
        }
        stopWork = w
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.9, execute: w)
    }

    private func setup() {
        let hw = engine.outputNode.inputFormat(forBus: 0)
        let sr = hw.sampleRate > 0 ? hw.sampleRate : 44_100
        guard let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2) else { return }
        gen.sampleRate = Float(sr)
        let g = gen
        let n = AVAudioSourceNode(format: format) { _, _, frameCount, abl -> OSStatus in
            let buffers = UnsafeMutableAudioBufferListPointer(abl)
            guard buffers.count > 0, let left = buffers[0].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
            let right = buffers.count > 1 ? buffers[1].mData?.assumingMemoryBound(to: Float.self) : nil
            g.render(left: left, right: right, frames: Int(frameCount))
            return noErr
        }
        engine.attach(n)
        engine.connect(n, to: engine.mainMixerNode, format: format)
        node = n
        observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange,
                                                          object: engine, queue: .main) { [weak self] _ in
            guard let self, self.gen.target > 0 else { return }
            try? self.engine.start()
        }
    }
}

@MainActor
final class AmbientStore: ObservableObject {
    @Published private(set) var current: AmbientKind?
    @Published var volume: Double = Prefs.double("amb.volume", 0.5) {
        didSet {
            Prefs.d.set(volume, forKey: "amb.volume")
            if current != nil { engine.setVolume(Float(volume * volume)) }
        }
    }
    @Published private(set) var sleepMinutes = 0
    @Published private(set) var sleepEnd: Date?

    private let engine = AmbientEngine()
    private var sleepTask: Task<Void, Never>?

    func toggle(_ k: AmbientKind) {
        if current == k {
            stop()
        } else {
            current = k
            engine.play(kind: k.rawValue, volume: Float(volume * volume))
        }
    }

    func stop() {
        current = nil
        engine.stop()
        setSleep(0)
    }

    func setSleep(_ minutes: Int) {
        sleepTask?.cancel()
        sleepTask = nil
        sleepMinutes = minutes
        guard minutes > 0 else { sleepEnd = nil; return }
        sleepEnd = Date().addingTimeInterval(TimeInterval(minutes * 60))
        sleepTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(minutes) * 60 * 1_000_000_000)
            guard !Task.isCancelled, let self else { return }
            self.current = nil
            self.engine.stop()
            self.sleepMinutes = 0
            self.sleepEnd = nil
        }
    }
}

// MARK: - Halaman Fokus

struct FocusPage: View {
    @EnvironmentObject var pomo: PomodoroStore

    var body: some View {
        VStack(spacing: 14) {
            HStack(alignment: .center, spacing: 16) {
                FocusRing(progress: 1 - pomo.progress, tint: pomo.mode.tint, running: pomo.isRunning)
                    .frame(width: 100, height: 100)
                VStack(alignment: .leading, spacing: 6) {
                    Text(pomo.mode.caption)
                        .font(.system(size: 12.5))
                        .foregroundStyle(Theme.sub)
                    HStack(spacing: 8) {
                        StepButton(icon: "minus") { withAnimation(Theme.snappy) { pomo.adjust(minutes: -1) } }
                        Text(pomo.timeString)
                            .font(.system(size: 44, weight: .bold).monospacedDigit())
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                            .fixedSize()
                        StepButton(icon: "plus") { withAnimation(Theme.snappy) { pomo.adjust(minutes: 1) } }
                        Spacer(minLength: 0)
                        CircleButton(icon: "arrow.clockwise", size: 28, help: "Ulangi") {
                            withAnimation(Theme.snappy) { pomo.reset() }
                        }
                    }
                    HStack(spacing: 6) {
                        ModePill(icon: "cup.and.saucer", title: "break", active: pomo.mode != .focus) {
                            withAnimation(Theme.liquid) { pomo.setMode(pomo.mode == .short ? .long : .short) }
                        }
                        Button {
                            withAnimation(Theme.snappy) { pomo.toggle() }
                        } label: {
                            Image(systemName: pomo.isRunning ? "pause.fill" : "play.fill")
                                .font(.system(size: 14, weight: .bold))
                                .foregroundStyle(Color.white)
                                .frame(width: 66, height: 32)
                                .background(Capsule().fill(pomo.mode.tint))
                                .shadow(color: pomo.mode.tint.opacity(0.5), radius: 8, x: 0, y: 3)
                        }
                        .buttonStyle(PressableStyle())
                        ModePill(icon: "lock", title: "fokus", active: pomo.mode == .focus) {
                            withAnimation(Theme.liquid) { pomo.setMode(.focus) }
                        }
                    }
                }
            }

            Rectangle()
                .fill(Color.white.opacity(0.06))
                .frame(height: 1)

            AmbientStrip()
        }
        .animation(Theme.liquid, value: pomo.mode)
    }
}

private struct FocusRing: View {
    let progress: Double
    let tint: Color
    let running: Bool

    var body: some View {
        ZStack {
            Circle()
                .stroke(tint.opacity(0.22), lineWidth: 9)
            Circle()
                .trim(from: 0, to: max(0.001, progress))
                .stroke(tint, style: StrokeStyle(lineWidth: 9, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .shadow(color: tint.opacity(0.8), radius: running ? 10 : 5)
                .animation(.linear(duration: 0.3), value: progress)
            Image(systemName: "stopwatch")
                .font(.system(size: 34, weight: .regular))
                .foregroundStyle(Color.white)
        }
        .padding(5)
    }
}

private struct StepButton: View {
    let icon: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 10, weight: .heavy))
                .foregroundStyle(Color.white)
                .frame(width: 22, height: 22)
                .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(hovering ? Theme.rowHover : Theme.row))
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
    }
}

private struct ModePill: View {
    let icon: String
    let title: String
    let active: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 10.5, weight: .semibold))
                Text(title)
                    .font(.system(size: 12.5, weight: .medium))
            }
            .foregroundStyle(Color.white.opacity(active ? 0.95 : 0.4))
            .padding(.horizontal, 10)
            .frame(height: 32)
            .background(Capsule().fill(hovering ? Theme.rowHover : Theme.row))
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
    }
}

private struct AmbientStrip: View {
    @EnvironmentObject var ambient: AmbientStore
    @EnvironmentObject var pomo: PomodoroStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("SUARA FOKUS")
                    .font(.system(size: 10.5, weight: .bold))
                    .tracking(0.6)
                    .foregroundStyle(Theme.sub)
                Spacer()
                HStack(spacing: 4) {
                    Text("Sesi hari ini")
                        .font(.system(size: 11))
                        .foregroundStyle(Theme.sub)
                    ForEach(0..<max(4, pomo.sessionsToday), id: \.self) { i in
                        Circle()
                            .fill(i < pomo.sessionsToday ? Theme.red : Color.white.opacity(0.15))
                            .frame(width: 6, height: 6)
                    }
                }
            }
            HStack(spacing: 0) {
                ForEach(AmbientKind.allCases) { k in
                    SoundButton(kind: k, selected: ambient.current == k) {
                        withAnimation(Theme.snappy) { ambient.toggle(k) }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            HStack(spacing: 8) {
                Image(systemName: "speaker.fill")
                    .font(.system(size: 10))
                    .foregroundStyle(Theme.sub)
                Slider(value: $ambient.volume, in: 0...1)
                    .controlSize(.mini)
                    .tint(Color.white)
                Image(systemName: "speaker.wave.3.fill")
                    .font(.system(size: 10))
                    .foregroundStyle(Theme.sub)
                Menu {
                    ForEach([0, 15, 30, 60], id: \.self) { m in
                        Button(m == 0 ? "Tanpa timer" : "Matikan setelah \(m) menit") { ambient.setSleep(m) }
                    }
                } label: {
                    Label(ambient.sleepMinutes == 0 ? "Timer" : "\(ambient.sleepMinutes)m", systemImage: "moon.zzz")
                        .font(.system(size: 11))
                }
                .menuStyle(.borderlessButton)
                .menuIndicator(.hidden)
                .fixedSize()
                .disabled(ambient.current == nil)
                .opacity(ambient.current == nil ? 0.4 : 1)
            }
        }
    }
}

private struct SoundButton: View {
    let kind: AmbientKind
    let selected: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Image(systemName: kind.icon)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(selected ? Color(hex: 0x111113) : Color.white.opacity(0.85))
                .frame(width: 38, height: 38)
                .background(Circle().fill(selected ? Theme.accentSoft : (hovering ? Theme.rowHover : Theme.row)))
                .shadow(color: selected ? Theme.accentSoft.opacity(0.5) : Color.clear, radius: 8)
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .help(kind.label)
    }
}
