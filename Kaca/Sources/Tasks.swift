import SwiftUI
import UserNotifications

// MARK: - Prioritas

enum Priority: Int, Codable, CaseIterable, Identifiable {
    case none = 0, low = 1, medium = 2, high = 3

    var id: Int { rawValue }

    var label: String {
        switch self {
        case .none: return "Tanpa"
        case .low: return "Rendah"
        case .medium: return "Sedang"
        case .high: return "Tinggi"
        }
    }

    var color: Color {
        switch self {
        case .none: return Color(hex: 0x94A3B8)
        case .low: return Theme.blue
        case .medium: return Color(hex: 0xFBBF24)
        case .high: return Color(hex: 0xF87171)
        }
    }

    var icon: String { self == .none ? "flag" : "flag.fill" }
}

// MARK: - Proyek

struct Project: Identifiable, Codable, Equatable, Hashable {
    var id = UUID()
    var name: String
    var colorIndex: Int = 0
    var icon: String = "folder.fill"
    var created = Date()

    var color: Color { ProjectStyle.color(colorIndex) }
}

enum ProjectStyle {
    static let hexes: [UInt32] = [0x22D3EE, 0x60A5FA, 0xA78BFA, 0x34D399, 0xFBBF24, 0xFB923C, 0xF87171, 0x94A3B8]
    static let icons = ["folder.fill", "briefcase.fill", "house.fill", "book.fill", "graduationcap.fill",
                        "chevron.left.forwardslash.chevron.right", "paintbrush.fill", "cart.fill", "dumbbell.fill", "star.fill"]

    static func color(_ i: Int) -> Color {
        let n = hexes.count
        return Color(hex: hexes[((i % n) + n) % n])
    }
}

// MARK: - Tugas

struct TodoItem: Identifiable, Codable, Equatable {
    var id: UUID
    var title: String
    var done: Bool
    var priority: Priority
    var projectID: UUID?
    var due: Date?
    var hasTime: Bool
    var notes: String
    var created: Date
    var completedAt: Date?

    init(id: UUID = UUID(), title: String, done: Bool = false, priority: Priority = .none,
         projectID: UUID? = nil, due: Date? = nil, hasTime: Bool = false, notes: String = "",
         created: Date = Date(), completedAt: Date? = nil) {
        self.id = id
        self.title = title
        self.done = done
        self.priority = priority
        self.projectID = projectID
        self.due = due
        self.hasTime = hasTime
        self.notes = notes
        self.created = created
        self.completedAt = completedAt
    }

    private enum CodingKeys: String, CodingKey {
        case id, title, done, priority, projectID, due, hasTime, notes, created, completedAt, important
    }

    // Kompatibel dengan data versi lama (field `important`).
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        done = try c.decodeIfPresent(Bool.self, forKey: .done) ?? false
        if let p = try c.decodeIfPresent(Priority.self, forKey: .priority) {
            priority = p
        } else {
            priority = (try c.decodeIfPresent(Bool.self, forKey: .important) ?? false) ? .high : .none
        }
        projectID = try c.decodeIfPresent(UUID.self, forKey: .projectID)
        due = try c.decodeIfPresent(Date.self, forKey: .due)
        hasTime = try c.decodeIfPresent(Bool.self, forKey: .hasTime) ?? false
        notes = try c.decodeIfPresent(String.self, forKey: .notes) ?? ""
        created = try c.decodeIfPresent(Date.self, forKey: .created) ?? Date()
        completedAt = try c.decodeIfPresent(Date.self, forKey: .completedAt)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(title, forKey: .title)
        try c.encode(done, forKey: .done)
        try c.encode(priority, forKey: .priority)
        try c.encodeIfPresent(projectID, forKey: .projectID)
        try c.encodeIfPresent(due, forKey: .due)
        try c.encode(hasTime, forKey: .hasTime)
        try c.encode(notes, forKey: .notes)
        try c.encode(created, forKey: .created)
        try c.encodeIfPresent(completedAt, forKey: .completedAt)
    }
}

// MARK: - Cakupan & pengelompokan

enum TaskScope: Hashable {
    case all, today, upcoming, inbox
    case project(UUID)

    static let smart: [TaskScope] = [.today, .all, .upcoming, .inbox]

    var title: String {
        switch self {
        case .all: return "Semua"
        case .today: return "Hari ini"
        case .upcoming: return "Terjadwal"
        case .inbox: return "Inbox"
        case .project: return "Proyek"
        }
    }

    var icon: String {
        switch self {
        case .all: return "square.stack.fill"
        case .today: return "sun.max.fill"
        case .upcoming: return "calendar"
        case .inbox: return "tray.fill"
        case .project: return "folder.fill"
        }
    }

    var projectID: UUID? {
        if case .project(let id) = self { return id }
        return nil
    }
}

enum DueBucket: Int, CaseIterable, Identifiable {
    case overdue, today, tomorrow, week, later, noDate

    var id: Int { rawValue }

    var title: String {
        switch self {
        case .overdue: return "Terlambat"
        case .today: return "Hari ini"
        case .tomorrow: return "Besok"
        case .week: return "7 hari ke depan"
        case .later: return "Nanti"
        case .noDate: return "Tanpa tanggal"
        }
    }

    var icon: String {
        switch self {
        case .overdue: return "exclamationmark.circle.fill"
        case .today: return "sun.max.fill"
        case .tomorrow: return "sunrise.fill"
        case .week: return "calendar"
        case .later: return "calendar.badge.clock"
        case .noDate: return "tray"
        }
    }

    var tint: Color {
        switch self {
        case .overdue: return Priority.high.color
        case .today: return Theme.accent
        case .tomorrow: return Theme.warm
        case .week: return Theme.blue
        case .later: return Color(hex: 0xA78BFA)
        case .noDate: return Color(hex: 0x94A3B8)
        }
    }
}

struct TaskSection: Identifiable {
    let bucket: DueBucket
    let items: [TodoItem]
    var id: Int { bucket.rawValue }
}

// MARK: - Tanggal jatuh tempo

enum Due {
    static var cal: Calendar { AppCal.cal }

    static func today(_ now: Date = Date()) -> Date { cal.startOfDay(for: now) }

    static func days(_ n: Int, from now: Date = Date()) -> Date {
        cal.date(byAdding: .day, value: n, to: today(now)) ?? today(now)
    }

    /// Hari berikutnya dengan weekday tertentu (1 = Minggu ... 7 = Sabtu), selalu setelah hari ini.
    static func next(weekday: Int, from now: Date = Date()) -> Date {
        let wd = cal.component(.weekday, from: now)
        var diff = (weekday - wd + 7) % 7
        if diff == 0 { diff = 7 }
        return days(diff, from: now)
    }

    static func combine(day: Date, timeFrom: Date?) -> Date {
        let d = cal.startOfDay(for: day)
        guard let t = timeFrom else { return d }
        let hm = cal.dateComponents([.hour, .minute], from: t)
        return cal.date(bySettingHour: hm.hour ?? 9, minute: hm.minute ?? 0, second: 0, of: d) ?? d
    }

    /// Jam yang masuk akal saat pengguna menyalakan "atur jam".
    static func suggestedTime(for day: Date, now: Date = Date()) -> Date {
        if cal.isDate(day, inSameDayAs: now) {
            let next = now.addingTimeInterval(3600)
            let h = cal.component(.hour, from: next)
            return cal.date(bySettingHour: min(h, 23), minute: 0, second: 0, of: day) ?? day
        }
        return cal.date(bySettingHour: 9, minute: 0, second: 0, of: day) ?? day
    }

    static func bucket(_ due: Date?, now: Date = Date()) -> DueBucket {
        guard let d = due else { return .noDate }
        let diff = cal.dateComponents([.day], from: today(now), to: cal.startOfDay(for: d)).day ?? 0
        if diff < 0 { return .overdue }
        if diff == 0 { return .today }
        if diff == 1 { return .tomorrow }
        if diff <= 7 { return .week }
        return .later
    }

    static func isOverdue(_ item: TodoItem, now: Date = Date()) -> Bool {
        guard let d = item.due, !item.done else { return false }
        return item.hasTime ? d < now : d < today(now)
    }

    static func label(_ d: Date, hasTime: Bool, now: Date = Date()) -> String {
        let diff = cal.dateComponents([.day], from: today(now), to: cal.startOfDay(for: d)).day ?? 0
        var s: String
        switch diff {
        case 0: s = "Hari ini"
        case 1: s = "Besok"
        case -1: s = "Kemarin"
        case 2...6: s = AppCal.weekday.string(from: d)
        default:
            s = cal.component(.year, from: d) == cal.component(.year, from: now)
                ? AppCal.dayMonth.string(from: d)
                : AppCal.dayMonthYear.string(from: d)
        }
        if hasTime { s += " " + AppCal.time.string(from: d) }
        return s
    }
}

// MARK: - Store

@MainActor
final class TodoStore: ObservableObject {
    @Published var items: [TodoItem] = [] {
        didSet { scheduleSave() }
    }
    @Published var projects: [Project] = [] {
        didSet { scheduleProjectSave() }
    }
    @Published private(set) var lastDeleted: TodoItem?

    private var lastDeletedIndex = 0
    private var undoTask: Task<Void, Never>?
    private var saveTask: Task<Void, Never>?
    private var projectSaveTask: Task<Void, Never>?
    private var askedNotification = false

    init() {
        let savedProjects = Storage.load([Project].self, "projects.json")
        let savedItems = Storage.load([TodoItem].self, "todos.json")
        if let savedProjects {
            projects = savedProjects
        } else {
            projects = [
                Project(name: "Kerja", colorIndex: 0, icon: "briefcase.fill"),
                Project(name: "Pribadi", colorIndex: 3, icon: "house.fill")
            ]
        }
        if let savedItems {
            items = savedItems
        } else {
            let work = projects.first?.id
            items = [
                TodoItem(title: "Klik robot Kaca untuk membuka panel", priority: .medium, due: Due.today()),
                TodoItem(title: "Coba ketik: Rapat klien besok jam 10 !tinggi #kerja", priority: .high, projectID: work),
                TodoItem(title: "Seret robot ke mana saja di layar", priority: .low)
            ]
        }
    }

    // MARK: Query

    func project(_ id: UUID?) -> Project? {
        guard let id else { return nil }
        return projects.first { $0.id == id }
    }

    func inScope(_ item: TodoItem, _ scope: TaskScope, now: Date = Date()) -> Bool {
        switch scope {
        case .all: return true
        case .inbox: return item.projectID == nil
        case .project(let id): return item.projectID == id
        case .upcoming: return item.due != nil
        case .today:
            guard let d = item.due else { return false }
            return d < Due.days(1, from: now)
        }
    }

    func pending(_ scope: TaskScope) -> [TodoItem] {
        items.filter { !$0.done && inScope($0, scope) }.sorted(by: TodoStore.order)
    }

    func completed(_ scope: TaskScope) -> [TodoItem] {
        items.filter { $0.done && inScope($0, scope) }
            .sorted { ($0.completedAt ?? $0.created) > ($1.completedAt ?? $1.created) }
    }

    func count(_ scope: TaskScope) -> Int {
        items.reduce(0) { $0 + ((!$1.done && inScope($1, scope)) ? 1 : 0) }
    }

    func sections(_ scope: TaskScope, now: Date = Date()) -> [TaskSection] {
        var groups: [DueBucket: [TodoItem]] = [:]
        for it in items where !it.done && inScope(it, scope, now: now) {
            groups[Due.bucket(it.due, now: now), default: []].append(it)
        }
        return DueBucket.allCases.compactMap { b in
            guard let list = groups[b], !list.isEmpty else { return nil }
            return TaskSection(bucket: b, items: list.sorted(by: TodoStore.order))
        }
    }

    func tasks(on day: Date) -> [TodoItem] {
        items.filter { item in
            guard let d = item.due else { return false }
            return AppCal.cal.isDate(d, inSameDayAs: day)
        }
        .sorted(by: TodoStore.order)
    }

    func hasTasks(on day: Date) -> Bool {
        items.contains { item in
            guard !item.done, let d = item.due else { return false }
            return AppCal.cal.isDate(d, inSameDayAs: day)
        }
    }

    /// Selesai hari ini & tersisa untuk "Hari ini".
    var todayProgress: (done: Int, total: Int) {
        let cal = AppCal.cal
        let doneToday = items.filter { $0.done && ($0.completedAt.map { cal.isDateInToday($0) } ?? false) }.count
        let left = count(.today)
        return (doneToday, doneToday + left)
    }

    nonisolated static func order(_ a: TodoItem, _ b: TodoItem) -> Bool {
        if a.priority != b.priority { return a.priority.rawValue > b.priority.rawValue }
        switch (a.due, b.due) {
        case let (x?, y?) where x != y: return x < y
        case (.some, .none): return true
        case (.none, .some): return false
        default: return a.created > b.created
        }
    }

    // MARK: Ubah tugas

    @discardableResult
    func add(_ title: String, priority: Priority = .none, projectID: UUID? = nil,
             due: Date? = nil, hasTime: Bool = false, notes: String = "") -> TodoItem? {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return nil }
        let item = TodoItem(title: t, priority: priority, projectID: projectID, due: due, hasTime: hasTime, notes: notes)
        items.insert(item, at: 0)
        syncReminder(item)
        return item
    }

    func update(_ item: TodoItem) {
        guard let i = items.firstIndex(where: { $0.id == item.id }) else { return }
        if items[i] == item { return }
        items[i] = item
        syncReminder(item)
    }

    func toggle(_ item: TodoItem) {
        guard let i = items.firstIndex(where: { $0.id == item.id }) else { return }
        items[i].done.toggle()
        items[i].completedAt = items[i].done ? Date() : nil
        syncReminder(items[i])
    }

    func setPriority(_ item: TodoItem, _ p: Priority) {
        var it = item
        it.priority = p
        update(it)
    }

    func setDue(_ item: TodoItem, _ date: Date?, hasTime: Bool = false) {
        var it = item
        it.due = date
        it.hasTime = date == nil ? false : hasTime
        update(it)
    }

    func setProject(_ item: TodoItem, _ id: UUID?) {
        var it = item
        it.projectID = id
        update(it)
    }

    func remove(_ item: TodoItem) {
        guard let i = items.firstIndex(where: { $0.id == item.id }) else { return }
        lastDeleted = items[i]
        lastDeletedIndex = i
        items.remove(at: i)
        cancelReminder(item.id)
        undoTask?.cancel()
        undoTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            guard let self, !Task.isCancelled else { return }
            self.lastDeleted = nil
        }
    }

    func undoDelete() {
        guard let d = lastDeleted else { return }
        undoTask?.cancel()
        items.insert(d, at: min(lastDeletedIndex, items.count))
        lastDeleted = nil
        syncReminder(d)
    }

    func dismissUndo() {
        undoTask?.cancel()
        lastDeleted = nil
    }

    func clearDone(_ scope: TaskScope) {
        items.removeAll { $0.done && inScope($0, scope) }
    }

    // MARK: Proyek

    @discardableResult
    func addProject(name: String, colorIndex: Int, icon: String) -> Project? {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return nil }
        let p = Project(name: n, colorIndex: colorIndex, icon: icon)
        projects.append(p)
        return p
    }

    func updateProject(_ p: Project) {
        guard let i = projects.firstIndex(where: { $0.id == p.id }) else { return }
        var np = p
        np.name = p.name.trimmingCharacters(in: .whitespacesAndNewlines)
        if np.name.isEmpty { np.name = projects[i].name }
        projects[i] = np
    }

    func deleteProject(_ p: Project) {
        var copy = items
        for i in copy.indices where copy[i].projectID == p.id {
            copy[i].projectID = nil
        }
        items = copy
        projects.removeAll { $0.id == p.id }
    }

    func progress(_ scope: TaskScope) -> (done: Int, total: Int) {
        let all = items.filter { inScope($0, scope) }
        return (all.filter { $0.done }.count, all.count)
    }

    // MARK: Simpan

    func saveNow() {
        saveTask?.cancel()
        projectSaveTask?.cancel()
        Storage.save(items, "todos.json")
        Storage.save(projects, "projects.json")
    }

    private func scheduleSave() {
        saveTask?.cancel()
        let snapshot = items
        saveTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 400_000_000)
            if Task.isCancelled { return }
            Storage.save(snapshot, "todos.json")
        }
    }

    private func scheduleProjectSave() {
        projectSaveTask?.cancel()
        let snapshot = projects
        projectSaveTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 300_000_000)
            if Task.isCancelled { return }
            Storage.save(snapshot, "projects.json")
        }
    }

    // MARK: Pengingat (notifikasi saat jam tugas tiba)

    private func syncReminder(_ item: TodoItem) {
        guard Bundle.main.bundleURL.pathExtension == "app" else { return }
        let center = UNUserNotificationCenter.current()
        let id = "task-" + item.id.uuidString
        center.removePendingNotificationRequests(withIdentifiers: [id])
        guard !item.done, item.hasTime, let due = item.due, due > Date() else { return }
        if !askedNotification {
            askedNotification = true
            center.requestAuthorization(options: [.alert, .sound]) { _, _ in }
        }
        let c = UNMutableNotificationContent()
        c.title = item.title
        c.body = "⏰ " + Due.label(due, hasTime: true) + (project(item.projectID).map { " · " + $0.name } ?? "")
        c.sound = .default
        let comps = AppCal.cal.dateComponents([.year, .month, .day, .hour, .minute], from: due)
        let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
        center.add(UNNotificationRequest(identifier: id, content: c, trigger: trigger)) { _ in }
    }

    private func cancelReminder(_ id: UUID) {
        guard Bundle.main.bundleURL.pathExtension == "app" else { return }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["task-" + id.uuidString])
    }
}

// MARK: - Ketik cepat (bahasa alami)

/// Contoh: "Kirim proposal besok jam 14 !tinggi #kerja"
struct ParsedTask: Equatable {
    var title: String
    var due: Date?
    var hasTime = false
    var priority: Priority?
    var projectID: UUID?

    var hasTokens: Bool { due != nil || priority != nil || projectID != nil }
}

enum QuickParse {
    static func parse(_ input: String, projects: [Project], now: Date = Date()) -> ParsedTask {
        var s = " " + input + " "
        var result = ParsedTask(title: input)
        let cal = AppCal.cal
        let today = cal.startOfDay(for: now)

        // Prioritas: !tinggi !sedang !rendah, !!! !! !, p1 p2 p3
        if let m = match(#"(?<!\S)(!tinggi|!sedang|!rendah|!!!|!!|!|p1|p2|p3)(?!\S)"#, s) {
            switch (group(m, 1, s) ?? "").lowercased() {
            case "!tinggi", "!!!", "p1": result.priority = .high
            case "!sedang", "!!", "p2": result.priority = .medium
            default: result.priority = .low
            }
            s = remove(m, s)
        }

        // Proyek: #nama
        if let m = match(#"(?<!\S)#([\p{L}\p{N}_\-]+)(?!\S)"#, s), let tok = group(m, 1, s)?.lowercased() {
            func norm(_ x: String) -> String { x.lowercased().replacingOccurrences(of: " ", with: "") }
            if let p = projects.first(where: { norm($0.name) == tok }) ?? projects.first(where: { norm($0.name).hasPrefix(tok) }) {
                result.projectID = p.id
                s = remove(m, s)
            }
        }

        // Jam: "jam 14", "pukul 9.30", "14:00", "jam 7 malam"
        var hour: Int?
        var minute = 0
        let timeMatch = match(#"(?<!\S)(?:jam|pukul|pkl)\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s+(pagi|siang|sore|malam))?(?!\S)"#, s)
            ?? match(#"(?<!\S)(\d{1,2})[:.](\d{2})(?:\s+(pagi|siang|sore|malam))?(?!\S)"#, s)
        if let m = timeMatch, let h = Int(group(m, 1, s) ?? ""), h < 24 {
            var hh = h
            let mm = Int(group(m, 2, s) ?? "") ?? 0
            if let period = group(m, 3, s)?.lowercased() {
                if (period == "sore" || period == "malam") && hh < 12 { hh += 12 }
                if period == "siang" && hh < 6 { hh += 12 }
                if period == "pagi" && hh == 12 { hh = 0 }
            }
            if mm < 60 {
                hour = hh
                minute = mm
                s = remove(m, s)
            }
        }

        // Tanggal
        var day: Date?
        if let m = match(#"(?<!\S)(hari\s*ini|sekarang)(?!\S)"#, s) {
            day = today; s = remove(m, s)
        } else if let m = match(#"(?<!\S)(besok|bsk)(?!\S)"#, s) {
            day = Due.days(1, from: now); s = remove(m, s)
        } else if let m = match(#"(?<!\S)lusa(?!\S)"#, s) {
            day = Due.days(2, from: now); s = remove(m, s)
        } else if let m = match(#"(?<!\S)minggu\s+depan(?!\S)"#, s) {
            day = Due.next(weekday: 2, from: now); s = remove(m, s)
        } else if let m = match(#"(?<!\S)bulan\s+depan(?!\S)"#, s) {
            day = cal.date(byAdding: .month, value: 1, to: today); s = remove(m, s)
        } else if let m = match(#"(?<!\S)(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?!\S)"#, s),
                  let d = Int(group(m, 1, s) ?? ""), let mo = Int(group(m, 2, s) ?? "") {
            let yearText = group(m, 3, s)
            var y = yearText.flatMap { Int($0) } ?? cal.component(.year, from: now)
            if y < 100 { y += 2000 }
            if let date = makeDate(y, mo, d, cal) {
                day = (yearText == nil && date < today) ? cal.date(byAdding: .year, value: 1, to: date) : date
                s = remove(m, s)
            }
        } else if let m = match(#"(?<!\S)(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|agt|ags|sep|sept|okt|nov|des)(?:\s+(\d{4}))?(?!\S)"#, s),
                  let d = Int(group(m, 1, s) ?? ""), let name = group(m, 2, s)?.lowercased() {
            let months = ["jan": 1, "feb": 2, "mar": 3, "apr": 4, "mei": 5, "jun": 6, "jul": 7,
                          "agu": 8, "agt": 8, "ags": 8, "sep": 9, "okt": 10, "nov": 11, "des": 12]
            let yearText = group(m, 3, s)
            if let mo = months[String(name.prefix(3))] {
                let y = yearText.flatMap { Int($0) } ?? cal.component(.year, from: now)
                if let date = makeDate(y, mo, d, cal) {
                    day = (yearText == nil && date < today) ? cal.date(byAdding: .year, value: 1, to: date) : date
                    s = remove(m, s)
                }
            }
        } else if let m = match(#"(?<!\S)(?:tgl|tanggal)\s*(\d{1,2})(?!\S)"#, s), let d = Int(group(m, 1, s) ?? "") {
            let y = cal.component(.year, from: now)
            let mo = cal.component(.month, from: now)
            if let date = makeDate(y, mo, d, cal) {
                day = date < today ? cal.date(byAdding: .month, value: 1, to: date) : date
                s = remove(m, s)
            }
        } else if let m = match(#"(?<!\S)(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)(?!\S)"#, s),
                  let name = group(m, 1, s)?.lowercased() {
            let map = ["minggu": 1, "senin": 2, "selasa": 3, "rabu": 4, "kamis": 5, "jumat": 6, "jum'at": 6, "sabtu": 7]
            if let wd = map[name] {
                day = Due.next(weekday: wd, from: now)
                s = remove(m, s)
            }
        }

        if let hour {
            let base = day ?? today
            var date = cal.date(bySettingHour: hour, minute: minute, second: 0, of: base) ?? base
            if day == nil && date < now {
                date = cal.date(byAdding: .day, value: 1, to: date) ?? date
            }
            result.due = date
            result.hasTime = true
        } else if let day {
            result.due = cal.startOfDay(for: day)
        }

        result.title = s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        return result
    }

    private static func makeDate(_ y: Int, _ m: Int, _ d: Int, _ cal: Calendar) -> Date? {
        guard (1...12).contains(m), (1...31).contains(d) else { return nil }
        guard let date = cal.date(from: DateComponents(year: y, month: m, day: d)) else { return nil }
        return cal.component(.month, from: date) == m ? date : nil
    }

    private static func match(_ pattern: String, _ s: String) -> NSTextCheckingResult? {
        guard let re = RegexCache.shared.get(pattern) else { return nil }
        return re.firstMatch(in: s, options: [], range: NSRange(s.startIndex..., in: s))
    }

    private static func group(_ m: NSTextCheckingResult, _ i: Int, _ s: String) -> String? {
        guard i < m.numberOfRanges else { return nil }
        let r = m.range(at: i)
        guard r.location != NSNotFound, let rr = Range(r, in: s) else { return nil }
        return String(s[rr])
    }

    private static func remove(_ m: NSTextCheckingResult, _ s: String) -> String {
        guard let r = Range(m.range, in: s) else { return s }
        var t = s
        t.replaceSubrange(r, with: " ")
        return t
    }
}

/// Regex dikompilasi sekali saja (parser dipanggil di setiap ketikan).
private final class RegexCache: @unchecked Sendable {
    static let shared = RegexCache()
    private var cache: [String: NSRegularExpression] = [:]
    private let lock = NSLock()

    func get(_ pattern: String) -> NSRegularExpression? {
        lock.lock()
        defer { lock.unlock() }
        if let r = cache[pattern] { return r }
        let r = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
        cache[pattern] = r
        return r
    }
}
