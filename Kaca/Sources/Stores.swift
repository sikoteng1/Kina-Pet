import Foundation
import SwiftUI
import Combine

// MARK: - Penyimpanan lokal (~/Library/Application Support/Kaca)

enum Storage {
    static let dir: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let d = base.appendingPathComponent("Kaca", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()

    static func load<T: Decodable>(_ type: T.Type, _ name: String) -> T? {
        let url = dir.appendingPathComponent(name)
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }

    static func save<T: Encodable>(_ value: T, _ name: String) {
        let url = dir.appendingPathComponent(name)
        if let data = try? JSONEncoder().encode(value) {
            try? data.write(to: url, options: .atomic)
        }
    }
}

enum Prefs {
    static let d = UserDefaults.standard

    static func int(_ key: String, _ def: Int) -> Int {
        d.object(forKey: key) == nil ? def : d.integer(forKey: key)
    }
    static func double(_ key: String, _ def: Double) -> Double {
        d.object(forKey: key) == nil ? def : d.double(forKey: key)
    }
    static func bool(_ key: String, _ def: Bool) -> Bool {
        d.object(forKey: key) == nil ? def : d.bool(forKey: key)
    }
}

// MARK: - Halaman widget

enum HubTab: String, CaseIterable, Identifiable {
    case music, focus, tasks, notes, calc, calendar, shelf, system, settings

    var id: String { rawValue }

    var icon: String {
        switch self {
        case .music: return "music.note"
        case .focus: return "timer"
        case .tasks: return "checklist"
        case .notes: return "note.text"
        case .calc: return "plus.forwardslash.minus"
        case .calendar: return "calendar"
        case .shelf: return "photo.on.rectangle.angled"
        case .system: return "cpu"
        case .settings: return "gearshape.fill"
        }
    }

    var title: String {
        switch self {
        case .music: return "Musik"
        case .focus: return "Fokus"
        case .tasks: return "Tugas"
        case .notes: return "Catatan"
        case .calc: return "Kalkulator"
        case .calendar: return "Kalender"
        case .shelf: return "Rak gambar"
        case .system: return "Sistem"
        case .settings: return "Pengaturan"
        }
    }

    /// Halaman yang punya tombol perbesar.
    var expandable: Bool {
        switch self {
        case .music, .tasks, .notes, .shelf: return true
        default: return false
        }
    }
}

// MARK: - Status panel

@MainActor
final class HubState: ObservableObject {
    @Published var isOpen = false
    @Published var tab: HubTab = HubTab(rawValue: Prefs.d.string(forKey: "hub.page") ?? "") ?? .tasks {
        didSet { Prefs.d.set(tab.rawValue, forKey: "hub.page") }
    }
    @Published var expanded: Set<HubTab> = []
    @Published var opensToRight = true
    /// true kalau robot di separuh bawah layar → kartu menempel di bawah & tumbuh ke atas
    @Published var growsUp = false
    /// Halaman yang baru ditinggalkan & masih memudar. Halaman tak aktif lainnya "diparkir"
    /// jauh di luar jendela supaya kontrol AppKit di dalamnya tidak menangkap klik halaman aktif.
    @Published private(set) var leaving: Set<HubTab> = []
    private var leaveTask: Task<Void, Never>?

    var anchor: UnitPoint {
        switch (opensToRight, growsUp) {
        case (true, false): return .topLeading
        case (false, false): return .topTrailing
        case (true, true): return .bottomLeading
        case (false, true): return .bottomTrailing
        }
    }
    var isExpanded: Bool { expanded.contains(tab) }
    var cardHeight: CGFloat { HubMetrics.cardHeight(for: tab, expanded: isExpanded) }

    func go(to target: HubTab) {
        guard target != tab else { return }
        switchPage(to: target)
    }

    func step(_ d: Int) {
        let all = HubTab.allCases
        let i = all.firstIndex(of: tab) ?? 0
        let n = (i + d + all.count) % all.count
        switchPage(to: all[n])
    }

    private func switchPage(to target: HubTab) {
        leaving.insert(tab)
        leaving.remove(target)
        withAnimation(Theme.page) { tab = target }
        leaveTask?.cancel()
        leaveTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 400_000_000)
            guard let self, !Task.isCancelled else { return }
            var t = Transaction()
            t.disablesAnimations = true
            withTransaction(t) { self.leaving.removeAll() }
        }
    }

    func toggleExpanded(_ t: HubTab? = nil) {
        let target = t ?? tab
        withAnimation(Theme.liquid) {
            if expanded.contains(target) { expanded.remove(target) } else { expanded.insert(target) }
        }
    }
}

/// Diset saat kursor di atas area yang bisa digeser horizontal (chip proyek, YouTube)
/// → swipe trackpad tidak memindah halaman. Sengaja bukan ObservableObject (tanpa render ulang).
@MainActor
final class SwipeGate {
    static let shared = SwipeGate()
    var blocked = false
}

/// Jembatan dari SwiftUI ke AppDelegate (AppKit).
@MainActor
final class AppActions: ObservableObject {
    var close: () -> Void = {}
    var quit: () -> Void = {}
    var setMascotVisible: (Bool) -> Void = { _ in }
    var setMascotScale: (Double) -> Void = { _ in }
    var setLaunchAtLogin: (Bool) -> Bool = { _ in false }
    var launchAtLoginEnabled: () -> Bool = { false }

    var setWidgetColor: (UInt32) -> Void = { _ in }
    var setRobotColor: (UInt32) -> Void = { _ in }
    /// Naik setiap warna widget diganti → panel digambar ulang dengan warna baru.
    @Published var themeVersion = 0
    @Published var widgetHex: UInt32 = AccentBox.shared.widget
    @Published var robotHex: UInt32 = AccentBox.shared.robot

    @Published var mascotVisible = Prefs.bool("mascot.visible", true)
    @Published var mascotScale = Prefs.double("mascot.scale", 1.0)
}

// MARK: - Catatan

struct Note: Identifiable, Codable, Equatable {
    var id: UUID
    var name: String
    var text: String
    var updated: Date

    init(id: UUID = UUID(), name: String = "Catatan hari ini", text: String = "", updated: Date = Date()) {
        self.id = id
        self.name = name
        self.text = text
        self.updated = updated
    }

    private enum CodingKeys: String, CodingKey { case id, name, text, updated }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        text = try c.decodeIfPresent(String.self, forKey: .text) ?? ""
        updated = try c.decodeIfPresent(Date.self, forKey: .updated) ?? Date()
        if let n = try c.decodeIfPresent(String.self, forKey: .name) {
            name = n
        } else {
            let first = text.split(separator: "\n", omittingEmptySubsequences: true).first.map(String.init) ?? ""
            let t = first.trimmingCharacters(in: .whitespaces)
            name = t.isEmpty ? "Catatan" : String(t.prefix(28))
        }
    }

    var title: String {
        let n = name.trimmingCharacters(in: .whitespaces)
        return n.isEmpty ? "Tanpa judul" : n
    }

    var wordCount: Int { text.split { $0.isWhitespace || $0.isNewline }.count }
}

@MainActor
final class NotesStore: ObservableObject {
    @Published var notes: [Note] = [] {
        didSet { scheduleSave() }
    }
    @Published var selectedID: UUID?
    private var saveTask: Task<Void, Never>?

    init() {
        let loaded = Storage.load([Note].self, "notes.json") ?? []
        notes = loaded.isEmpty ? [Note(name: "Catatan hari ini", text: "Tulis apa saja di sini — tersimpan otomatis.")] : loaded
        selectedID = notes.first?.id
    }

    var selected: Note? { notes.first { $0.id == selectedID } ?? notes.first }

    var selectedText: String {
        get { selected?.text ?? "" }
        set { mutateSelected { $0.text = newValue } }
    }

    var selectedName: String {
        get { selected?.name ?? "" }
        set { mutateSelected { $0.name = newValue } }
    }

    private func mutateSelected(_ change: (inout Note) -> Void) {
        guard let id = selected?.id, let i = notes.firstIndex(where: { $0.id == id }) else { return }
        change(&notes[i])
        notes[i].updated = Date()
    }

    func add() {
        let n = Note(name: "Catatan " + AppCal.dayMonth.string(from: Date()))
        notes.insert(n, at: 0)
        selectedID = n.id
    }

    func delete(_ note: Note) {
        notes.removeAll { $0.id == note.id }
        if notes.isEmpty { notes = [Note()] }
        selectedID = notes.first?.id
    }

    /// Simpan catatan aktif sebagai .txt ke folder Downloads.
    func exportSelected() -> URL? {
        guard let n = selected else { return nil }
        let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? FileManager.default.homeDirectoryForCurrentUser
        let safe = n.title.components(separatedBy: CharacterSet(charactersIn: "/:\\?%*|\"<>")).joined(separator: "-")
        let url = dir.appendingPathComponent("\(safe) \(AppCal.dayKey.string(from: Date())).txt")
        let body = n.title + "\n\n" + n.text
        do {
            try body.write(to: url, atomically: true, encoding: .utf8)
            return url
        } catch {
            return nil
        }
    }

    func saveNow() {
        saveTask?.cancel()
        Storage.save(notes, "notes.json")
    }

    private func scheduleSave() {
        saveTask?.cancel()
        let snapshot = notes
        saveTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 600_000_000)
            if Task.isCancelled { return }
            Storage.save(snapshot, "notes.json")
        }
    }
}
