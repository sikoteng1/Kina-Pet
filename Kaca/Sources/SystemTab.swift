import SwiftUI
import IOKit.ps
import Darwin

// MARK: - Pembacaan sistem (CPU, RAM, baterai, disk)

struct BatteryInfo: Equatable {
    var percent: Int
    var charging: Bool
    var onAC: Bool
}

private let kacaHostPort: mach_port_t = mach_host_self()

enum SysProbe {
    static func cpuTicks() -> (used: UInt64, total: UInt64)? {
        var info = host_cpu_load_info()
        var count = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info>.stride / MemoryLayout<integer_t>.stride)
        let kr = withUnsafeMutablePointer(to: &info) { ptr -> kern_return_t in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { p in
                host_statistics(kacaHostPort, HOST_CPU_LOAD_INFO, p, &count)
            }
        }
        guard kr == KERN_SUCCESS else { return nil }
        let user = UInt64(info.cpu_ticks.0)
        let system = UInt64(info.cpu_ticks.1)
        let idle = UInt64(info.cpu_ticks.2)
        let nice = UInt64(info.cpu_ticks.3)
        return (user + system + nice, user + system + idle + nice)
    }

    /// Mendekati "Memory Used" di Activity Monitor (app + wired + compressed).
    static func memoryUsed() -> UInt64? {
        var stats = vm_statistics64()
        var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.stride / MemoryLayout<integer_t>.stride)
        let kr = withUnsafeMutablePointer(to: &stats) { ptr -> kern_return_t in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { p in
                host_statistics64(kacaHostPort, HOST_VM_INFO64, p, &count)
            }
        }
        guard kr == KERN_SUCCESS else { return nil }
        let page = UInt64(getpagesize())
        let internalPages = UInt64(stats.internal_page_count)
        let purgeable = UInt64(stats.purgeable_count)
        let app = internalPages > purgeable ? internalPages - purgeable : 0
        let wired = UInt64(stats.wire_count)
        let compressed = UInt64(stats.compressor_page_count)
        return (app + wired + compressed) * page
    }

    static func battery() -> BatteryInfo? {
        guard let blob = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
              let listRef = IOPSCopyPowerSourcesList(blob)?.takeRetainedValue() else { return nil }
        let list = listRef as NSArray as [AnyObject]
        for ps in list {
            guard let descRef = IOPSGetPowerSourceDescription(blob, ps)?.takeUnretainedValue(),
                  let desc = descRef as? [String: Any] else { continue }
            let cap = desc[kIOPSCurrentCapacityKey] as? Int ?? 0
            let maxCap = desc[kIOPSMaxCapacityKey] as? Int ?? 100
            let charging = desc[kIOPSIsChargingKey] as? Bool ?? false
            let state = desc[kIOPSPowerSourceStateKey] as? String ?? ""
            let pct = Int((Double(cap) / Double(max(maxCap, 1)) * 100).rounded())
            return BatteryInfo(percent: pct, charging: charging, onAC: state == kIOPSACPowerValue)
        }
        return nil
    }

    static func disk() -> (free: Double, total: Double)? {
        let url = URL(fileURLWithPath: "/")
        guard let v = try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey, .volumeTotalCapacityKey]),
              let free = v.volumeAvailableCapacityForImportantUsage,
              let total = v.volumeTotalCapacity else { return nil }
        return (Double(free), Double(total))
    }
}

@MainActor
final class SystemMonitor: ObservableObject {
    @Published private(set) var cpu: Double = 0
    @Published private(set) var cpuHistory: [Double] = []
    @Published private(set) var memUsed: Double = 0
    let memTotal = Double(ProcessInfo.processInfo.physicalMemory)
    @Published private(set) var battery: BatteryInfo?
    @Published private(set) var diskFree: Double = 0
    @Published private(set) var diskTotal: Double = 1
    @Published private(set) var uptime: TimeInterval = 0
    @Published private(set) var thermal: ProcessInfo.ThermalState = .nominal

    /// Diset false saat panel ditutup supaya tidak membaca sistem di latar.
    var active = true
    private var lastTicks: (used: UInt64, total: UInt64)?
    private var task: Task<Void, Never>?
    private var watchers = 0

    func start() {
        watchers += 1
        guard task == nil else { return }
        task = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                if let self, self.active { self.sample() }
                try? await Task.sleep(nanoseconds: 2_000_000_000)
            }
        }
    }

    func stop() {
        watchers = max(0, watchers - 1)
        if watchers == 0 {
            task?.cancel()
            task = nil
        }
    }

    private func sample() {
        if let t = SysProbe.cpuTicks() {
            if let last = lastTicks, t.total > last.total {
                let used = Double(t.used &- last.used)
                let total = Double(t.total &- last.total)
                cpu = min(1, max(0, used / max(total, 1)))
                cpuHistory.append(cpu)
                if cpuHistory.count > 40 { cpuHistory.removeFirst(cpuHistory.count - 40) }
            }
            lastTicks = t
        }
        if let m = SysProbe.memoryUsed() { memUsed = Double(m) }
        let b = SysProbe.battery()
        if b != battery { battery = b }
        if let d = SysProbe.disk() { diskFree = d.free; diskTotal = d.total }
        uptime = ProcessInfo.processInfo.systemUptime
        let th = ProcessInfo.processInfo.thermalState
        if th != thermal { thermal = th }
    }

    static func bytes(_ v: Double) -> String {
        let gb = v / 1_073_741_824
        if gb >= 100 { return String(format: "%.0f GB", gb) }
        return String(format: "%.1f GB", gb)
    }

    var thermalLabel: (String, Color) {
        switch thermal {
        case .nominal: return ("Normal", Theme.mint)
        case .fair: return ("Agak hangat", Color.yellow)
        case .serious: return ("Panas", Color.orange)
        case .critical: return ("Sangat panas", Color.red)
        @unknown default: return ("-", Color.secondary)
        }
    }

    var uptimeLabel: String {
        let mins = Int(uptime / 60)
        let d = mins / 1440, h = (mins % 1440) / 60, m = mins % 60
        if d > 0 { return "\(d) hari \(h) jam" }
        if h > 0 { return "\(h) jam \(m) mnt" }
        return "\(m) menit"
    }
}

// MARK: - Cuaca (Open-Meteo, gratis tanpa API key)

private struct GeoResponse: Decodable {
    struct Result: Decodable {
        let name: String
        let latitude: Double
        let longitude: Double
        let country: String?
    }
    let results: [Result]?
}

private struct ForecastResponse: Decodable {
    struct Current: Decodable {
        let temperature_2m: Double
        let relative_humidity_2m: Double?
        let weather_code: Int
        let wind_speed_10m: Double?
        let apparent_temperature: Double?
    }
    struct Daily: Decodable {
        let temperature_2m_max: [Double]?
        let temperature_2m_min: [Double]?
        let precipitation_probability_max: [Double?]?
    }
    let current: Current
    let daily: Daily?
}

private enum WeatherError: Error { case notFound }

@MainActor
final class WeatherStore: ObservableObject {
    @Published private(set) var city: String = Prefs.d.string(forKey: "wx.city") ?? "Jakarta"
    @Published private(set) var temp: Double?
    @Published private(set) var feels: Double?
    @Published private(set) var code: Int = 0
    @Published private(set) var wind: Double?
    @Published private(set) var humidity: Double?
    @Published private(set) var high: Double?
    @Published private(set) var low: Double?
    @Published private(set) var rainChance: Double?
    @Published private(set) var place = ""
    @Published private(set) var loading = false
    @Published private(set) var error: String?
    private var lastFetch: Date?

    func setCity(_ name: String) {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return }
        city = n
        Prefs.d.set(n, forKey: "wx.city")
        refresh()
    }

    func refreshIfNeeded() {
        if let last = lastFetch, Date().timeIntervalSince(last) < 1800 { return }
        if loading { return }
        refresh()
    }

    func refresh() {
        loading = true
        error = nil
        let q = city
        Task { @MainActor in
            do {
                var g = URLComponents(string: "https://geocoding-api.open-meteo.com/v1/search")!
                g.queryItems = [
                    URLQueryItem(name: "name", value: q),
                    URLQueryItem(name: "count", value: "1"),
                    URLQueryItem(name: "language", value: "id"),
                    URLQueryItem(name: "format", value: "json")
                ]
                let (gd, _) = try await URLSession.shared.data(from: g.url!)
                let geo = try JSONDecoder().decode(GeoResponse.self, from: gd)
                guard let r = geo.results?.first else { throw WeatherError.notFound }

                var f = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
                f.queryItems = [
                    URLQueryItem(name: "latitude", value: String(r.latitude)),
                    URLQueryItem(name: "longitude", value: String(r.longitude)),
                    URLQueryItem(name: "current", value: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m"),
                    URLQueryItem(name: "daily", value: "temperature_2m_max,temperature_2m_min,precipitation_probability_max"),
                    URLQueryItem(name: "forecast_days", value: "1"),
                    URLQueryItem(name: "timezone", value: "auto")
                ]
                let (fd, _) = try await URLSession.shared.data(from: f.url!)
                let wx = try JSONDecoder().decode(ForecastResponse.self, from: fd)
                self.temp = wx.current.temperature_2m
                self.feels = wx.current.apparent_temperature
                self.code = wx.current.weather_code
                self.wind = wx.current.wind_speed_10m
                self.humidity = wx.current.relative_humidity_2m
                self.high = wx.daily?.temperature_2m_max?.first
                self.low = wx.daily?.temperature_2m_min?.first
                self.rainChance = wx.daily?.precipitation_probability_max?.first ?? nil
                self.place = r.name
                self.lastFetch = Date()
            } catch WeatherError.notFound {
                self.error = "Kota \"\(q)\" tidak ditemukan"
            } catch {
                self.error = "Cuaca offline"
            }
            self.loading = false
        }
    }

    static func label(for code: Int) -> String {
        switch code {
        case 0: return "Cerah"
        case 1, 2: return "Cerah berawan"
        case 3: return "Berawan"
        case 45, 48: return "Berkabut"
        case 51...57: return "Gerimis"
        case 61...67: return "Hujan"
        case 71...77: return "Salju"
        case 80...82: return "Hujan lokal"
        case 85, 86: return "Hujan salju"
        case 95...99: return "Badai petir"
        default: return "—"
        }
    }

    static func symbol(for code: Int) -> String {
        switch code {
        case 0: return "sun.max.fill"
        case 1, 2: return "cloud.sun.fill"
        case 3: return "cloud.fill"
        case 45, 48: return "cloud.fog.fill"
        case 51...57: return "cloud.drizzle.fill"
        case 61...67: return "cloud.rain.fill"
        case 71...77, 85, 86: return "cloud.snow.fill"
        case 80...82: return "cloud.heavyrain.fill"
        case 95...99: return "cloud.bolt.rain.fill"
        default: return "cloud.fill"
        }
    }
}

// MARK: - Tampilan

struct SystemTab: View {
    @EnvironmentObject var sys: SystemMonitor
    @EnvironmentObject var weather: WeatherStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            PageTitle(title: "Sistem")
            systemBody
        }
        .onAppear {
            sys.start()
            weather.refreshIfNeeded()
        }
        .onDisappear { sys.stop() }
    }

    private var systemBody: some View {
        ScrollView {
            VStack(spacing: 10) {
                WeatherCard()
                HStack(spacing: 10) {
                    Card {
                        GaugeTile(title: "CPU", value: sys.cpu, detail: "\(Int((sys.cpu * 100).rounded()))%", tint: Theme.accent)
                    }
                    Card {
                        GaugeTile(title: "RAM", value: sys.memUsed / max(sys.memTotal, 1),
                                  detail: "\(SystemMonitor.bytes(sys.memUsed)) / \(SystemMonitor.bytes(sys.memTotal))",
                                  tint: Theme.blue)
                    }
                }
                Card {
                    VStack(alignment: .leading, spacing: 6) {
                        SectionTitle(title: "Riwayat CPU (80 detik)", systemImage: "waveform.path.ecg")
                        Sparkline(values: sys.cpuHistory, tint: Theme.accent)
                            .frame(height: 44)
                    }
                }
                Card {
                    VStack(spacing: 8) {
                        if let b = sys.battery {
                            InfoRow(icon: b.charging ? "battery.100.bolt" : batteryIcon(b.percent),
                                    title: "Baterai",
                                    value: "\(b.percent)%" + (b.charging ? " · mengisi" : (b.onAC ? " · terhubung" : "")),
                                    tint: b.percent <= 20 && !b.onAC ? Color.red : Theme.mint,
                                    progress: Double(b.percent) / 100)
                        }
                        InfoRow(icon: "internaldrive.fill",
                                title: "Penyimpanan",
                                value: "\(SystemMonitor.bytes(sys.diskFree)) kosong",
                                tint: Theme.warm,
                                progress: 1 - sys.diskFree / max(sys.diskTotal, 1))
                        InfoRow(icon: "thermometer.medium",
                                title: "Suhu Mac",
                                value: sys.thermalLabel.0,
                                tint: sys.thermalLabel.1,
                                progress: nil)
                        InfoRow(icon: "clock.arrow.circlepath",
                                title: "Menyala sejak",
                                value: sys.uptimeLabel,
                                tint: Color.secondary,
                                progress: nil)
                    }
                }
            }
            .padding(.bottom, 4)
        }
        .scrollIndicators(.hidden)
    }

    private func batteryIcon(_ p: Int) -> String {
        switch p {
        case 0..<13: return "battery.0"
        case 13..<38: return "battery.25"
        case 38..<63: return "battery.50"
        case 63..<88: return "battery.75"
        default: return "battery.100"
        }
    }
}

private struct WeatherCard: View {
    @EnvironmentObject var weather: WeatherStore

    var body: some View {
        Card {
            HStack(spacing: 12) {
                Image(systemName: WeatherStore.symbol(for: weather.code))
                    .symbolRenderingMode(.multicolor)
                    .font(.system(size: 34))
                    .frame(width: 44)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(weather.temp.map { "\(Int($0.rounded()))°C" } ?? "--")
                            .font(.system(size: 26, weight: .bold, design: .default))
                        Text(weather.temp == nil ? "" : WeatherStore.label(for: weather.code))
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(Color.secondary)
                    }
                    Text(detailLine)
                        .font(.system(size: 11))
                        .foregroundStyle(Color.secondary)
                        .lineLimit(2)
                }
                Spacer(minLength: 0)
                IconButton(systemName: "arrow.clockwise", size: 26, help: "Perbarui cuaca") {
                    weather.refresh()
                }
                .rotationEffect(.degrees(weather.loading ? 360 : 0))
                .animation(weather.loading ? .linear(duration: 0.9).repeatForever(autoreverses: false) : .default, value: weather.loading)
            }
        }
    }

    private var detailLine: String {
        if let e = weather.error { return e }
        var parts: [String] = [weather.place.isEmpty ? weather.city : weather.place]
        if let hi = weather.high, let lo = weather.low { parts.append("↑\(Int(hi.rounded()))° ↓\(Int(lo.rounded()))°") }
        if let r = weather.rainChance { parts.append("hujan \(Int(r))%") }
        if let h = weather.humidity { parts.append("lembap \(Int(h))%") }
        return parts.joined(separator: " · ")
    }
}

private struct GaugeTile: View {
    let title: String
    let value: Double
    let detail: String
    let tint: Color

    var body: some View {
        VStack(spacing: 6) {
            ZStack {
                Circle()
                    .trim(from: 0.12, to: 0.88)
                    .stroke(Color.primary.opacity(0.08), style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(90))
                Circle()
                    .trim(from: 0.12, to: 0.12 + 0.76 * min(max(value, 0), 1))
                    .stroke(tint, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(90))
                    .animation(Theme.spring, value: value)
                Text("\(Int((min(max(value, 0), 1) * 100).rounded()))%")
                    .font(.system(size: 17, weight: .bold, design: .default).monospacedDigit())
            }
            .frame(width: 78, height: 78)
            Text(title)
                .font(.system(size: 12, weight: .semibold))
            Text(detail)
                .font(.system(size: 10.5))
                .foregroundStyle(Color.secondary)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct Sparkline: View {
    let values: [Double]
    let tint: Color

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            let n = max(values.count, 2)
            let step = w / CGFloat(n - 1)
            ZStack {
                Path { p in
                    for (i, v) in values.enumerated() {
                        let pt = CGPoint(x: CGFloat(i) * step, y: h - CGFloat(v) * h)
                        if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                    }
                }
                .stroke(tint, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                Path { p in
                    guard !values.isEmpty else { return }
                    p.move(to: CGPoint(x: 0, y: h))
                    for (i, v) in values.enumerated() {
                        p.addLine(to: CGPoint(x: CGFloat(i) * step, y: h - CGFloat(v) * h))
                    }
                    p.addLine(to: CGPoint(x: CGFloat(values.count - 1) * step, y: h))
                    p.closeSubpath()
                }
                .fill(LinearGradient(colors: [tint.opacity(0.3), tint.opacity(0.02)], startPoint: .top, endPoint: .bottom))
            }
        }
        .overlay {
            if values.count < 2 {
                Text("Mengumpulkan data…")
                    .font(.system(size: 11))
                    .foregroundStyle(Color.secondary)
            }
        }
    }
}

private struct InfoRow: View {
    let icon: String
    let title: String
    let value: String
    let tint: Color
    let progress: Double?

    var body: some View {
        VStack(spacing: 5) {
            HStack(spacing: 8) {
                Image(systemName: icon)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(tint)
                    .frame(width: 18)
                Text(title)
                    .font(.system(size: 12.5))
                Spacer()
                Text(value)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Color.secondary)
            }
            if let progress {
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.primary.opacity(0.08))
                        Capsule().fill(tint).frame(width: g.size.width * CGFloat(min(max(progress, 0), 1)))
                    }
                }
                .frame(height: 5)
                .animation(Theme.spring, value: progress)
            }
        }
    }
}
