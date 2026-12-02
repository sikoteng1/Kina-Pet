import SwiftUI
import EventKit
import Combine

// MARK: - Store (Apple Calendar via EventKit)

@MainActor
final class CalendarStore: ObservableObject {
    let store = EKEventStore()

    @Published private(set) var authorized = false
    @Published private(set) var denied = false
    @Published private(set) var monthEvents: [EKEvent] = []
    @Published private(set) var upcoming: [EKEvent] = []
    @Published private(set) var eventDays: Set<String> = []
    @Published var displayedMonth: Date = Date()
    @Published var selected: Date = AppCal.cal.startOfDay(for: Date())

    private var bag = Set<AnyCancellable>()

    init() {
        NotificationCenter.default.publisher(for: .EKEventStoreChanged, object: store)
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in self?.reload() }
            .store(in: &bag)
        NotificationCenter.default.publisher(for: .NSCalendarDayChanged)
            .receive(on: RunLoop.main)
            .sink { [weak self] _ in self?.reload() }
            .store(in: &bag)
        refreshAuth()
    }

    func refreshAuth() {
        let status = EKEventStore.authorizationStatus(for: .event)
        if #available(macOS 14.0, *) {
            authorized = status == .fullAccess
            denied = status == .denied || status == .restricted || status == .writeOnly
        } else {
            authorized = status == .authorized
            denied = status == .denied || status == .restricted
        }
        reload()
    }

    func requestAccess() {
        if denied {
            openPrivacySettings()
            return
        }
        Task { @MainActor in
            if #available(macOS 14.0, *) {
                _ = try? await store.requestFullAccessToEvents()
            } else {
                _ = try? await store.requestAccess(to: .event)
            }
            store.reset()
            refreshAuth()
        }
    }

    func openPrivacySettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars") {
            NSWorkspace.shared.open(url)
        }
    }

    func reload() {
        guard authorized else {
            monthEvents = []; upcoming = []; eventDays = []
            return
        }
        let cal = AppCal.cal
        let days = gridDays
        guard let first = days.first, let last = days.last,
              let end = cal.date(byAdding: .day, value: 1, to: last) else { return }
        let pred = store.predicateForEvents(withStart: first, end: end, calendars: nil)
        let evs = store.events(matching: pred).sorted { $0.startDate < $1.startDate }
        monthEvents = evs

        var keys = Set<String>()
        for ev in evs {
            guard let s = ev.startDate, let e = ev.endDate else { continue }
            var d = cal.startOfDay(for: s)
            var guardCount = 0
            while d < e && guardCount < 60 {
                keys.insert(AppCal.dayKey.string(from: d))
                guard let n = cal.date(byAdding: .day, value: 1, to: d) else { break }
                d = n
                guardCount += 1
            }
        }
        eventDays = keys

        let now = Date()
        if let weekAhead = cal.date(byAdding: .day, value: 7, to: now) {
            let upPred = store.predicateForEvents(withStart: now, end: weekAhead, calendars: nil)
            upcoming = store.events(matching: upPred)
                .filter { !$0.isAllDay && $0.endDate > now }
                .sorted { $0.startDate < $1.startDate }
        }
    }

    // MARK: Grid bulan

    var gridDays: [Date] {
        let cal = AppCal.cal
        guard let monthStart = cal.date(from: cal.dateComponents([.year, .month], from: displayedMonth)) else { return [] }
        let weekday = cal.component(.weekday, from: monthStart)
        let offset = (weekday - cal.firstWeekday + 7) % 7
        guard let gridStart = cal.date(byAdding: .day, value: -offset, to: monthStart) else { return [] }
        return (0..<42).compactMap { cal.date(byAdding: .day, value: $0, to: gridStart) }
    }

    var monthTitle: String {
        AppCal.monthYear.string(from: displayedMonth).capitalized(with: AppCal.locale)
    }

    func isInDisplayedMonth(_ d: Date) -> Bool {
        AppCal.cal.isDate(d, equalTo: displayedMonth, toGranularity: .month)
    }

    func hasEvents(on d: Date) -> Bool {
        eventDays.contains(AppCal.dayKey.string(from: d))
    }

    func events(on day: Date) -> [EKEvent] {
        let cal = AppCal.cal
        let s = cal.startOfDay(for: day)
        guard let e = cal.date(byAdding: .day, value: 1, to: s) else { return [] }
        return monthEvents.filter { $0.startDate < e && $0.endDate > s }
    }

    func shiftMonth(_ delta: Int) {
        if let d = AppCal.cal.date(byAdding: .month, value: delta, to: displayedMonth) {
            displayedMonth = d
            reload()
        }
    }

    func goToday() {
        displayedMonth = Date()
        selected = AppCal.cal.startOfDay(for: Date())
        reload()
    }

    func select(_ day: Date) {
        selected = day
        if !isInDisplayedMonth(day) {
            displayedMonth = day
            reload()
        }
    }

    func addEvent(title: String, day: Date, time: Date, minutes: Int, allDay: Bool) -> String? {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return "Judul acara masih kosong." }
        guard authorized else { return "Akses Kalender belum diizinkan." }
        let cal = AppCal.cal
        let hm = cal.dateComponents([.hour, .minute], from: time)
        var comps = cal.dateComponents([.year, .month, .day], from: day)
        comps.hour = hm.hour
        comps.minute = hm.minute
        guard let start = allDay ? cal.startOfDay(for: day) : cal.date(from: comps) else { return "Waktu tidak valid." }

        let ev = EKEvent(eventStore: store)
        ev.title = t
        ev.isAllDay = allDay
        ev.startDate = start
        ev.endDate = allDay ? start.addingTimeInterval(86_400 - 1) : start.addingTimeInterval(TimeInterval(max(minutes, 5) * 60))
        guard let target = store.defaultCalendarForNewEvents
                ?? store.calendars(for: .event).first(where: { $0.allowsContentModifications }) else {
            return "Tidak ada kalender yang bisa diubah."
        }
        ev.calendar = target
        do {
            try store.save(ev, span: .thisEvent, commit: true)
            reload()
            return nil
        } catch {
            return "Gagal menyimpan: \(error.localizedDescription)"
        }
    }

    func remove(_ ev: EKEvent) {
        try? store.remove(ev, span: .thisEvent, commit: true)
        reload()
    }
}

// MARK: - Tampilan

struct CalendarTab: View {
    @EnvironmentObject var store: CalendarStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            PageTitle(title: "Kalender")
            calendarBody
        }
    }

    private var calendarBody: some View {
        ScrollView {
            VStack(spacing: 10) {
                Card(padding: 10) { MonthGrid() }
                if !store.authorized { CalendarAccessCard() }
                DayEventsCard()
            }
            .padding(.bottom, 4)
        }
        .scrollIndicators(.hidden)
    }
}

private struct MonthGrid: View {
    @EnvironmentObject var store: CalendarStore
    @Namespace private var ns
    private let cols = Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 6) {
                Text(store.monthTitle)
                    .font(.system(size: 15, weight: .bold, design: .default))
                Spacer()
                Button("Hari ini") {
                    withAnimation(Theme.snappy) { store.goToday() }
                }
                .buttonStyle(PillButtonStyle(filled: false))
                IconButton(systemName: "chevron.left", size: 24) {
                    withAnimation(Theme.snappy) { store.shiftMonth(-1) }
                }
                IconButton(systemName: "chevron.right", size: 24) {
                    withAnimation(Theme.snappy) { store.shiftMonth(1) }
                }
            }
            LazyVGrid(columns: cols, spacing: 2) {
                ForEach(AppCal.weekdaySymbols, id: \.self) { s in
                    Text(s)
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(Color.secondary)
                        .frame(height: 16)
                }
                ForEach(store.gridDays, id: \.self) { day in
                    DayCell(day: day, ns: ns)
                }
            }
        }
    }
}

private struct DayCell: View {
    let day: Date
    let ns: Namespace.ID
    @EnvironmentObject var store: CalendarStore
    @EnvironmentObject var todos: TodoStore

    var body: some View {
        let cal = AppCal.cal
        let inMonth = store.isInDisplayedMonth(day)
        let isToday = cal.isDateInToday(day)
        let isSelected = cal.isDate(day, inSameDayAs: store.selected)
        let hasEvents = store.hasEvents(on: day) || todos.hasTasks(on: day)
        let fg: Color = isSelected ? Theme.onAccent : (inMonth ? Color.primary : Color.secondary.opacity(0.5))
        let dot: Color = isSelected ? Theme.onAccent : Theme.blue

        Button {
            withAnimation(Theme.snappy) { store.select(day) }
        } label: {
            VStack(spacing: 2) {
                Text("\(cal.component(.day, from: day))")
                    .font(.system(size: 12, weight: (isToday || isSelected) ? .bold : .regular, design: .default))
                    .foregroundStyle(fg)
                Circle()
                    .fill(dot)
                    .frame(width: 4, height: 4)
                    .opacity(hasEvents ? 1 : 0)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 34)
            .background {
                if isSelected {
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .fill(Theme.accent)
                        .matchedGeometryEffect(id: "selected-day", in: ns)
                } else if isToday {
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .strokeBorder(Theme.accent.opacity(0.7), lineWidth: 1.2)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

private struct CalendarAccessCard: View {
    @EnvironmentObject var store: CalendarStore

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 8) {
                SectionTitle(title: "Hubungkan Kalender Mac", systemImage: "lock.open.fill", tint: Theme.blue)
                Text(store.denied
                     ? "Akses Kalender ditolak. Buka Pengaturan Sistem › Privasi & Keamanan › Kalender, lalu aktifkan Kaca."
                     : "Izinkan Kaca membaca & menambah acara di Apple Calendar (termasuk Google Calendar yang sudah ditambahkan ke Mac).")
                    .font(.system(size: 12))
                    .foregroundStyle(Color.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Button(store.denied ? "Buka Pengaturan Sistem" : "Izinkan akses") {
                    store.requestAccess()
                }
                .buttonStyle(PillButtonStyle(tint: Theme.blue))
            }
        }
    }
}

private struct DayEventsCard: View {
    @EnvironmentObject var store: CalendarStore
    @EnvironmentObject var todos: TodoStore
    @State private var taskDraft = ""
    @State private var adding = false
    @State private var title = ""
    @State private var time = Date()
    @State private var minutes = 60
    @State private var allDay = false
    @State private var error: String?

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(AppCal.dayLong.string(from: store.selected))
                        .font(.system(size: 13, weight: .bold, design: .default))
                    Spacer()
                    if store.authorized {
                        Button {
                            withAnimation(Theme.spring) {
                                adding.toggle()
                                error = nil
                                time = defaultTime()
                            }
                        } label: {
                            Label(adding ? "Batal" : "Acara", systemImage: adding ? "xmark" : "plus")
                        }
                        .buttonStyle(PillButtonStyle(filled: !adding))
                    }
                }

                if adding {
                    addForm
                        .transition(.opacity.combined(with: .move(edge: .top)))
                }

                let evs = store.events(on: store.selected)
                if evs.isEmpty {
                    Text(store.authorized ? "Tidak ada acara di hari ini." : "Acara akan tampil di sini setelah Kalender terhubung.")
                        .font(.system(size: 12))
                        .foregroundStyle(Color.secondary)
                        .padding(.vertical, 4)
                } else {
                    ForEach(evs, id: \.self) { ev in
                        EventRow(event: ev)
                            .contextMenu {
                                Button("Hapus acara") {
                                    withAnimation(Theme.spring) { store.remove(ev) }
                                }
                            }
                    }
                }

                DayTasksSection(day: store.selected, draft: $taskDraft)

                Button {
                    NSWorkspace.shared.open(URL(fileURLWithPath: "/System/Applications/Calendar.app"))
                } label: {
                    Label("Buka aplikasi Kalender", systemImage: "arrow.up.right.square")
                        .font(.system(size: 11))
                }
                .buttonStyle(.plain)
                .foregroundStyle(Color.secondary)
                .padding(.top, 2)
            }
        }
    }

    private var addForm: some View {
        VStack(alignment: .leading, spacing: 8) {
            InputField(placeholder: "Judul acara", text: $title, icon: "pencil") { save() }
            HStack(spacing: 8) {
                Toggle("Seharian", isOn: $allDay)
                    .toggleStyle(.switch)
                    .controlSize(.mini)
                    .font(.system(size: 12))
                if !allDay {
                    DatePicker("", selection: $time, displayedComponents: .hourAndMinute)
                        .labelsHidden()
                        .datePickerStyle(.field)
                        .frame(width: 70)
                    Picker("", selection: $minutes) {
                        Text("15 mnt").tag(15)
                        Text("30 mnt").tag(30)
                        Text("1 jam").tag(60)
                        Text("1,5 jam").tag(90)
                        Text("2 jam").tag(120)
                    }
                    .labelsHidden()
                    .frame(width: 84)
                }
                Spacer(minLength: 0)
                Button("Simpan") { save() }
                    .buttonStyle(PillButtonStyle())
            }
            if let error {
                Text(error)
                    .font(.system(size: 11))
                    .foregroundStyle(Color.red)
            }
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color.primary.opacity(0.05)))
    }

    private func defaultTime() -> Date {
        let cal = AppCal.cal
        let now = Date()
        let next = cal.date(bySetting: .minute, value: 0, of: now.addingTimeInterval(3600)) ?? now
        return next
    }

    private func save() {
        if let msg = store.addEvent(title: title, day: store.selected, time: time, minutes: minutes, allDay: allDay) {
            withAnimation(Theme.snappy) { error = msg }
        } else {
            withAnimation(Theme.spring) {
                adding = false
                title = ""
                error = nil
            }
        }
    }
}

/// Tugas yang jatuh tempo di hari terpilih (+ tambah cepat untuk hari itu).
private struct DayTasksSection: View {
    let day: Date
    @Binding var draft: String
    @EnvironmentObject var todos: TodoStore

    var body: some View {
        let list = todos.tasks(on: day)
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Image(systemName: "checklist")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(Theme.mint)
                Text("TUGAS")
                    .font(.system(size: 10.5, weight: .bold))
                    .tracking(0.6)
                    .foregroundStyle(Color.secondary)
                Rectangle().fill(Color.primary.opacity(0.07)).frame(height: 1)
            }
            .padding(.top, 6)
            ForEach(list) { t in
                HStack(spacing: 8) {
                    PriorityCheck(done: t.done, priority: t.priority) {
                        withAnimation(Theme.spring) { todos.toggle(t) }
                    }
                    Text(t.title)
                        .strikethrough(t.done, color: Color.secondary)
                        .font(.system(size: 12.5))
                        .foregroundStyle(t.done ? Color.secondary : Color.primary)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    if t.hasTime, let d = t.due {
                        Text(AppCal.time.string(from: d))
                            .font(.system(size: 11).monospacedDigit())
                            .foregroundStyle(Color.secondary)
                    }
                    if let p = todos.project(t.projectID) {
                        Circle().fill(p.color).frame(width: 7, height: 7)
                    }
                }
                .padding(.vertical, 2)
                .transition(.opacity)
            }
            InputField(placeholder: "Tambah tugas untuk hari ini…", text: $draft) {
                add()
            }
        }
        .animation(Theme.spring, value: list.map(\.id))
    }

    @MainActor private func add() {
        let p = QuickParse.parse(draft, projects: todos.projects)
        let due = p.due ?? AppCal.cal.startOfDay(for: day)
        withAnimation(Theme.spring) {
            _ = todos.add(p.title, priority: p.priority ?? .none, projectID: p.projectID,
                          due: due, hasTime: p.due != nil ? p.hasTime : false)
        }
        draft = ""
    }
}
