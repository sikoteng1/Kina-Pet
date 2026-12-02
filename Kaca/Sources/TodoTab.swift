import SwiftUI

// MARK: - Tab Tugas (proyek · tanggal · prioritas)

enum ProjectEditorMode: Equatable {
    case new
    case edit(Project)

    var project: Project? {
        if case .edit(let p) = self { return p }
        return nil
    }
}

struct TodoTab: View {
    @EnvironmentObject var store: TodoStore
    @State private var scope: TaskScope = .today
    @State private var editingID: UUID?
    @State private var projectEditor: ProjectEditorMode?
    @State private var showDone = false

    var body: some View {
        ZStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 10) {
                PageTitle(title: "Aktivitas") {
                    Button {
                        withAnimation(Theme.spring) { projectEditor = .new }
                    } label: {
                        Image(systemName: "square.and.pencil")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Color.white.opacity(0.85))
                    }
                    .buttonStyle(PressableStyle())
                    .help("Buat proyek baru")
                }
                ScopeBar(scope: $scope,
                         onNewProject: { openProjectEditor(.new) },
                         onEditProject: { p in openProjectEditor(.edit(p)) })
                ScopeHeader(scope: scope) { p in openProjectEditor(.edit(p)) }
                QuickAddBar(scope: scope)
                TaskListView(scope: scope, showDone: $showDone) { item in
                    withAnimation(Theme.spring) { editingID = item.id }
                }
            }

            if store.lastDeleted != nil {
                UndoToast()
                    .padding(.bottom, 2)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .zIndex(1)
            }

            if let id = editingID, store.items.contains(where: { $0.id == id }) {
                TaskDetailPage(itemID: id) {
                    withAnimation(Theme.spring) { editingID = nil }
                }
                .transition(.move(edge: .trailing).combined(with: .opacity))
                .zIndex(2)
            }

            if let mode = projectEditor {
                ProjectEditorPage(mode: mode,
                                  onSaved: { p in
                                      withAnimation(Theme.spring) {
                                          projectEditor = nil
                                          scope = .project(p.id)
                                      }
                                  },
                                  onClose: { withAnimation(Theme.spring) { projectEditor = nil } })
                    .transition(.move(edge: .trailing).combined(with: .opacity))
                    .zIndex(3)
            }
        }
        .animation(Theme.spring, value: store.lastDeleted?.id)
        .animation(Theme.spring, value: scope)
        .onChange(of: store.projects) { _ in
            if let id = scope.projectID, store.project(id) == nil {
                withAnimation(Theme.spring) { scope = .today }
            }
        }
    }

    private func openProjectEditor(_ mode: ProjectEditorMode) {
        withAnimation(Theme.spring) { projectEditor = mode }
    }
}

// MARK: - Pilihan daftar (Semua / Hari ini / ... / proyek)

private struct ScopeBar: View {
    @Binding var scope: TaskScope
    let onNewProject: () -> Void
    let onEditProject: (Project) -> Void
    @EnvironmentObject var store: TodoStore
    @Namespace private var ns

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(TaskScope.smart, id: \.self) { s in
                        ScopeChip(icon: s.icon, title: s.title, tint: Theme.accent,
                                  count: store.count(s), selected: scope == s, ns: ns) {
                            withAnimation(Theme.snappy) { scope = s }
                        }
                        .id(s)
                    }

                    Rectangle()
                        .fill(Color.primary.opacity(0.12))
                        .frame(width: 1, height: 18)
                        .padding(.horizontal, 2)

                    ForEach(store.projects) { p in
                        ScopeChip(icon: p.icon, title: p.name, tint: p.color,
                                  count: store.count(.project(p.id)), selected: scope == .project(p.id), ns: ns) {
                            withAnimation(Theme.snappy) { scope = .project(p.id) }
                        }
                        .id(TaskScope.project(p.id))
                        .contextMenu {
                            Button("Ubah proyek…") { onEditProject(p) }
                        }
                    }

                    Button(action: onNewProject) {
                        HStack(spacing: 4) {
                            Image(systemName: "plus")
                                .font(.system(size: 10, weight: .bold))
                            Text("Proyek")
                                .font(.system(size: 12, weight: .semibold))
                        }
                        .foregroundStyle(Color.secondary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .overlay(
                            Capsule().strokeBorder(Color.secondary.opacity(0.45), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                        )
                        .contentShape(Capsule())
                    }
                    .buttonStyle(PressableStyle())
                    .help("Buat proyek baru")
                }
                .padding(.vertical, 2)
                .padding(.horizontal, 1)
            }
            .scrollIndicators(.hidden)
            .onHover { h in SwipeGate.shared.blocked = h }
            .onChange(of: scope) { s in
                withAnimation(Theme.snappy) { proxy.scrollTo(s, anchor: .center) }
            }
        }
    }
}

private struct ScopeChip: View {
    let icon: String
    let title: String
    let tint: Color
    let count: Int
    let selected: Bool
    let ns: Namespace.ID
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.system(size: 10.5, weight: .bold))
                    .foregroundStyle(tint)
                Text(title)
                    .font(.system(size: 12, weight: .semibold))
                    .lineLimit(1)
                if count > 0 {
                    Text("\(count)")
                        .font(.system(size: 10, weight: .bold).monospacedDigit())
                        .padding(.horizontal, 5)
                        .padding(.vertical, 1)
                        .background(Capsule().fill(selected ? Color.black.opacity(0.08) : Color.white.opacity(0.08)))
                }
            }
            .foregroundStyle(selected ? Color(hex: 0x111113) : Color.white.opacity(hovering ? 0.95 : 0.7))
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background {
                if selected {
                    Capsule()
                        .fill(Color.white)
                        .matchedGeometryEffect(id: "scope-chip", in: ns)
                } else {
                    Capsule().fill(hovering ? Theme.rowHover : Theme.row)
                }
            }
            .contentShape(Capsule())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
    }
}

/// Baris "29  Hari ini ........ 1 dari 2 tugas" (atau info proyek).
private struct ScopeHeader: View {
    let scope: TaskScope
    let onEditProject: (Project) -> Void
    @EnvironmentObject var store: TodoStore

    var body: some View {
        let prog = progress
        HStack(alignment: .lastTextBaseline, spacing: 10) {
            if let p = store.project(scope.projectID) {
                Image(systemName: p.icon)
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(Theme.textOn(p.color))
                    .frame(width: 26, height: 26)
                    .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(p.color))
                    .alignmentGuide(.lastTextBaseline) { d in d[.bottom] - 7 }
                Text(p.name)
                    .font(.system(size: 19, weight: .bold))
                    .lineLimit(1)
                Button {
                    onEditProject(p)
                } label: {
                    Image(systemName: "slider.horizontal.3")
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(Theme.sub)
                }
                .buttonStyle(PressableStyle())
                .help("Ubah proyek")
            } else {
                Text(dayNumber)
                    .font(.system(size: 13, weight: .medium).monospacedDigit())
                    .foregroundStyle(Theme.sub)
                Text(headline)
                    .font(.system(size: 19, weight: .bold))
            }
            Spacer(minLength: 4)
            Text("\(prog.done) dari \(prog.total) tugas")
                .font(.system(size: 11.5))
                .foregroundStyle(Theme.sub)
                .monospacedDigit()
        }
        .padding(.horizontal, 2)
        .animation(Theme.snappy, value: prog.done)
    }

    private var dayNumber: String { "\(AppCal.cal.component(.day, from: Date()))" }

    private var headline: String {
        switch scope {
        case .today: return "Hari ini"
        case .all: return "Semua tugas"
        case .upcoming: return "Terjadwal"
        case .inbox: return "Inbox"
        case .project: return "Proyek"
        }
    }

    private var progress: (done: Int, total: Int) {
        if scope == .today { return store.todayProgress }
        return store.progress(scope)
    }
}

// MARK: - Tambah cepat

private enum PickerKind: Equatable { case date, priority, project }

private struct QuickAddBar: View {
    let scope: TaskScope
    @EnvironmentObject var store: TodoStore

    @State private var text = ""
    @State private var pickedDue: Date?
    @State private var pickedHasTime = false
    @State private var dueTouched = false
    @State private var pickedPriority: Priority?
    @State private var pickedProject: UUID?
    @State private var projectTouched = false
    @State private var openPicker: PickerKind?
    @FocusState private var focused: Bool

    private var parsed: ParsedTask { QuickParse.parse(text, projects: store.projects) }

    private var effDue: Date? {
        if dueTouched { return pickedDue }
        if let d = parsed.due { return d }
        if scope == .today { return Due.today() }
        return nil
    }

    private var effHasTime: Bool {
        if dueTouched { return pickedHasTime }
        if parsed.due != nil { return parsed.hasTime }
        return false
    }

    private var effPriority: Priority { pickedPriority ?? parsed.priority ?? .none }

    private var effProject: UUID? {
        if projectTouched { return pickedProject }
        if let p = parsed.projectID { return p }
        return scope.projectID
    }

    var body: some View {
        let project = store.project(effProject)
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 8) {
                Image(systemName: "plus.circle.fill")
                    .font(.system(size: 15))
                    .foregroundStyle(Theme.accent)
                TextField("Tambah tugas…  coba: rapat besok jam 10 !tinggi", text: $text)
                    .textFieldStyle(.plain)
                    .font(.system(size: 13))
                    .focused($focused)
                    .onSubmit(submit)
                if !text.isEmpty {
                    Button(action: submit) {
                        Image(systemName: "return")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(Theme.onAccent)
                            .frame(width: 22, height: 22)
                            .background(Circle().fill(Theme.accent))
                    }
                    .buttonStyle(PressableStyle())
                    .help("Tambah (Enter)")
                    .transition(.scale.combined(with: .opacity))
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .background(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(focused ? Theme.rowHover : Theme.row)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(Color.white.opacity(focused ? 0.18 : 0), lineWidth: 1)
            )
            .animation(Theme.snappy, value: focused)
            .animation(Theme.snappy, value: text.isEmpty)

            HStack(spacing: 6) {
                TokenPill(icon: effHasTime ? "clock" : "calendar",
                          title: effDue.map { Due.label($0, hasTime: effHasTime) } ?? "Tanggal",
                          tint: effDue.map { Due.bucket($0).tint },
                          active: openPicker == .date) { toggle(.date) }
                TokenPill(icon: effPriority.icon,
                          title: effPriority == .none ? "Prioritas" : effPriority.label,
                          tint: effPriority == .none ? nil : effPriority.color,
                          active: openPicker == .priority) { toggle(.priority) }
                TokenPill(icon: project?.icon ?? "tray.fill",
                          title: project?.name ?? "Inbox",
                          tint: project?.color,
                          active: openPicker == .project) { toggle(.project) }
                Spacer(minLength: 0)
            }

            if let kind = openPicker {
                pickerView(kind)
                    .padding(10)
                    .background(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .fill(Theme.row)
                    )
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .animation(Theme.spring, value: openPicker)
    }

    @ViewBuilder
    private func pickerView(_ kind: PickerKind) -> some View {
        switch kind {
        case .date:
            DuePicker(due: dueBinding, hasTime: hasTimeBinding) { closePicker() }
        case .priority:
            PriorityPicker(priority: priorityBinding) { closePicker() }
        case .project:
            ProjectPicker(projectID: projectBinding) { closePicker() }
        }
    }

    private var dueBinding: Binding<Date?> {
        Binding(
            get: { effDue },
            set: { v in
                if !dueTouched {
                    pickedHasTime = effHasTime
                    dueTouched = true
                }
                pickedDue = v
                if v == nil { pickedHasTime = false }
            }
        )
    }

    private var hasTimeBinding: Binding<Bool> {
        Binding(
            get: { effHasTime },
            set: { v in
                if !dueTouched {
                    pickedDue = effDue
                    dueTouched = true
                }
                pickedHasTime = v
            }
        )
    }

    private var priorityBinding: Binding<Priority> {
        Binding(get: { effPriority }, set: { pickedPriority = $0 })
    }

    private var projectBinding: Binding<UUID?> {
        Binding(get: { effProject }, set: { v in
            projectTouched = true
            pickedProject = v
        })
    }

    @MainActor private func toggle(_ k: PickerKind) {
        withAnimation(Theme.spring) { openPicker = openPicker == k ? nil : k }
    }

    @MainActor private func closePicker() {
        withAnimation(Theme.spring) { openPicker = nil }
        focused = true
    }

    @MainActor private func submit() {
        let title = parsed.title
        guard !title.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        let due = effDue
        let hasTime = effHasTime
        let priority = effPriority
        let projectID = effProject
        withAnimation(Theme.spring) {
            _ = store.add(title, priority: priority, projectID: projectID, due: due, hasTime: hasTime)
            openPicker = nil
        }
        text = ""
        pickedDue = nil
        pickedHasTime = false
        dueTouched = false
        pickedPriority = nil
        pickedProject = nil
        projectTouched = false
        focused = true
    }
}

private struct TokenPill: View {
    let icon: String
    let title: String
    var tint: Color?
    var active = false
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        let base = tint ?? Color.primary
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 10, weight: .bold))
                Text(title)
                    .font(.system(size: 11.5, weight: .medium))
                    .lineLimit(1)
                Image(systemName: "chevron.down")
                    .font(.system(size: 7, weight: .bold))
                    .opacity(0.6)
                    .rotationEffect(.degrees(active ? 180 : 0))
            }
            .foregroundStyle(tint ?? Theme.sub)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(Capsule().fill(tint == nil ? (active || hovering ? Theme.rowHover : Theme.row) : base.opacity(active ? 0.22 : (hovering ? 0.16 : 0.1))))
            .overlay(Capsule().strokeBorder(base.opacity(active ? 0.45 : 0), lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .animation(Theme.snappy, value: title)
        .animation(Theme.snappy, value: active)
    }
}

// MARK: - Daftar tugas

private struct TaskListView: View {
    let scope: TaskScope
    @Binding var showDone: Bool
    let onOpen: (TodoItem) -> Void
    @EnvironmentObject var store: TodoStore
    @State private var showOverdue = true

    private var rowTransition: AnyTransition {
        .asymmetric(insertion: .move(edge: .top).combined(with: .opacity),
                    removal: .opacity.combined(with: .scale(scale: 0.96, anchor: .top)))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if scope == .today {
                    todayContent
                } else {
                    groupedContent
                }
            }
            .padding(.bottom, 52)
        }
        .scrollIndicators(.hidden)
        .animation(Theme.spring, value: store.items)
        .animation(Theme.spring, value: showDone)
        .animation(Theme.spring, value: showOverdue)
    }

    // Tampilan "Hari ini": tugas terlambat (bisa dilipat) + tugas hari ini + yang sudah selesai (hijau)
    @ViewBuilder private var todayContent: some View {
        let overdue = store.sections(.today).first { $0.bucket == .overdue }?.items ?? []
        let today = store.sections(.today).first { $0.bucket == .today }?.items ?? []
        let doneToday = store.items
            .filter { $0.done && ($0.completedAt.map { AppCal.cal.isDateInToday($0) } ?? false) }
            .sorted { ($0.completedAt ?? $0.created) > ($1.completedAt ?? $1.created) }

        if !overdue.isEmpty {
            OverdueHeader(count: overdue.count, expanded: $showOverdue)
            if showOverdue {
                ForEach(overdue) { item in
                    TaskRow(item: item, onOpen: onOpen).transition(rowTransition)
                }
            }
        }
        if overdue.isEmpty && today.isEmpty && doneToday.isEmpty {
            TasksEmptyState(scope: scope)
                .padding(.top, 28)
                .transition(.opacity)
        }
        ForEach(today) { item in
            TaskRow(item: item, onOpen: onOpen).transition(rowTransition)
        }
        ForEach(doneToday) { item in
            TaskRow(item: item, onOpen: onOpen).transition(rowTransition)
        }
    }

    @ViewBuilder private var groupedContent: some View {
        let sections = store.sections(scope)
        let done = store.completed(scope)
        let firstID = sections.first?.id
        if sections.isEmpty {
            TasksEmptyState(scope: scope)
                .padding(.top, done.isEmpty ? 28 : 12)
                .padding(.bottom, 6)
                .transition(.opacity)
        }
        ForEach(sections) { sec in
            BucketHeader(bucket: sec.bucket, count: sec.items.count)
                .padding(.top, sec.id == firstID ? 2 : 8)
            ForEach(sec.items) { item in
                TaskRow(item: item, showProject: scope.projectID == nil, onOpen: onOpen)
                    .transition(rowTransition)
            }
        }
        if !done.isEmpty {
            DoneHeader(count: done.count, expanded: $showDone) {
                withAnimation(Theme.spring) { store.clearDone(scope) }
            }
            .padding(.top, 10)
            if showDone {
                ForEach(done) { item in
                    TaskRow(item: item, showProject: scope.projectID == nil, onOpen: onOpen)
                        .transition(rowTransition)
                }
            }
        }
    }
}

/// Baris lipat "① Belum selesai sebelumnya ⌃".
private struct OverdueHeader: View {
    let count: Int
    @Binding var expanded: Bool
    @State private var hovering = false

    var body: some View {
        Button {
            withAnimation(Theme.spring) { expanded.toggle() }
        } label: {
            HStack(spacing: 10) {
                Text("\(count)")
                    .font(.system(size: 11, weight: .bold).monospacedDigit())
                    .foregroundStyle(Theme.onAccent)
                    .frame(minWidth: 20, minHeight: 20)
                    .background(Circle().fill(Theme.accent))
                Text("Belum selesai sebelumnya")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(Color.white)
                Spacer()
                Image(systemName: "chevron.up")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(Theme.sub)
                    .rotationEffect(.degrees(expanded ? 0 : 180))
            }
            .padding(.horizontal, 12)
            .frame(height: 42)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(hovering ? Theme.rowHover : Theme.row))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
    }
}

private struct BucketHeader: View {
    let bucket: DueBucket
    let count: Int

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: bucket.icon)
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(bucket.tint)
            Text(bucket.title.uppercased())
                .font(.system(size: 10.5, weight: .bold))
                .tracking(0.6)
                .foregroundStyle(bucket == .overdue ? bucket.tint : Theme.sub)
            Text("\(count)")
                .font(.system(size: 10.5, weight: .semibold).monospacedDigit())
                .foregroundStyle(Color.secondary.opacity(0.7))
            Rectangle()
                .fill(Color.primary.opacity(0.07))
                .frame(height: 1)
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 2)
    }
}

private struct DoneHeader: View {
    let count: Int
    @Binding var expanded: Bool
    let onClear: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Button {
                withAnimation(Theme.spring) { expanded.toggle() }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9, weight: .bold))
                        .rotationEffect(.degrees(expanded ? 90 : 0))
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 10.5))
                        .foregroundStyle(Theme.mint)
                    Text("SELESAI")
                        .font(.system(size: 10.5, weight: .bold))
                        .tracking(0.6)
                    Text("\(count)")
                        .font(.system(size: 10.5, weight: .semibold).monospacedDigit())
                        .opacity(0.7)
                }
                .foregroundStyle(Color.secondary)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Rectangle()
                .fill(Color.primary.opacity(0.07))
                .frame(height: 1)
            if expanded {
                Button("Bersihkan", action: onClear)
                    .buttonStyle(PillButtonStyle(tint: Color.secondary, filled: false))
                    .transition(.opacity)
            }
        }
        .padding(.horizontal, 4)
    }
}

private struct TasksEmptyState: View {
    let scope: TaskScope

    var body: some View {
        VStack(spacing: 10) {
            ZStack {
                Circle()
                    .fill(Theme.accent.opacity(0.10))
                    .frame(width: 62, height: 62)
                Image(systemName: scope == .today ? "sun.max.fill" : "checkmark.seal.fill")
                    .font(.system(size: 25))
                    .foregroundStyle(Theme.accent)
            }
            Text(scope == .today ? "Hari ini bebas tugas" : "Semua beres!")
                .font(.system(size: 14, weight: .semibold))
            Text("Ketik di kolom atas untuk menambah.\nContoh: “kirim laporan jumat jam 9 !tinggi”")
                .font(.system(size: 11.5))
                .foregroundStyle(Color.secondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }
}

// MARK: - Baris tugas

struct TaskRow: View {
    let item: TodoItem
    var showProject = true
    let onOpen: (TodoItem) -> Void
    @EnvironmentObject var store: TodoStore
    @State private var hovering = false
    @State private var completing = false

    var body: some View {
        let isDone = item.done || completing
        HStack(alignment: .center, spacing: 11) {
            PriorityCheck(done: isDone, priority: item.priority) { complete() }
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(Color.white.opacity(item.done ? 0.85 : 1))
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                TaskMetaLine(item: item, showProject: showProject)
            }
            Spacer(minLength: 4)
            if let due = item.due {
                Text(rightLabel(due))
                    .font(.system(size: 12, weight: .semibold).monospacedDigit())
                    .foregroundStyle(dueColor(due))
            }
            Image(systemName: "chevron.right")
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(Theme.sub)
                .frame(width: hovering ? 12 : 0)
                .opacity(hovering ? 1 : 0)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 11)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(isDone ? Color(hex: 0x1F4D2A) : (hovering ? Theme.rowHover : Theme.row))
        )
        .overlay(alignment: .leading) {
            if item.priority == .high && !isDone {
                Capsule()
                    .fill(item.priority.color)
                    .frame(width: 3)
                    .padding(.vertical, 12)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { onOpen(item) }
        .onHover { h in
            withAnimation(.easeOut(duration: 0.15)) { hovering = h }
        }
        .contextMenu {
            TaskMenuItems(item: item, store: store, onOpen: onOpen)
        }
        .animation(Theme.snappy, value: completing)
    }

    /// Jam untuk tugas berjam ("17.00"), atau label hari singkat.
    private func rightLabel(_ due: Date) -> String {
        if item.hasTime && AppCal.cal.isDateInToday(due) { return AppCal.headerTime.string(from: due) }
        return Due.label(due, hasTime: item.hasTime).replacingOccurrences(of: ":", with: ".")
    }

    private func dueColor(_ due: Date) -> Color {
        if item.done || completing { return Color.white.opacity(0.85) }
        if Due.isOverdue(item) { return Theme.red }
        return Color.white.opacity(0.85)
    }

    @MainActor private func complete() {
        if item.done {
            withAnimation(Theme.spring) { store.toggle(item) }
            return
        }
        withAnimation(Theme.snappy) { completing = true }
        if let s = NSSound(named: "Pop") {
            s.volume = 0.35
            s.play()
        }
        let target = item
        after(0.45) {
            withAnimation(Theme.spring) { store.toggle(target) }
            completing = false
        }
    }
}

struct TaskMetaLine: View {
    let item: TodoItem
    var showProject = true
    @EnvironmentObject var store: TodoStore

    var body: some View {
        let project = showProject ? store.project(item.projectID) : nil
        let hasNotes = !item.notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if project != nil || hasNotes || (item.priority != .none && !item.done) {
            HStack(spacing: 9) {
                if item.priority != .none && !item.done {
                    Label(item.priority.label, systemImage: "flag.fill")
                        .foregroundStyle(item.priority.color)
                }
                if let project {
                    HStack(spacing: 4) {
                        Circle().fill(project.color).frame(width: 6, height: 6)
                        Text(project.name).lineLimit(1)
                    }
                    .foregroundStyle(Theme.sub)
                }
                if hasNotes {
                    Image(systemName: "text.alignleft")
                        .foregroundStyle(Theme.sub)
                }
            }
            .font(.system(size: 10.5, weight: .medium))
            .labelStyle(CompactLabelStyle())
        }
    }
}

struct CompactLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon
                .font(.system(size: 9, weight: .bold))
            configuration.title
        }
    }
}

struct PriorityCheck: View {
    let done: Bool
    let priority: Priority
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        let ring: Color = priority == .none ? Color.white.opacity(0.55) : priority.color
        Button(action: action) {
            ZStack {
                Circle()
                    .fill(ring.opacity(done ? 0 : 0.08))
                Circle()
                    .strokeBorder(ring, lineWidth: 1.6)
                    .opacity(done ? 0 : 1)
                Circle()
                    .fill(Theme.mint)
                    .scaleEffect(done ? 1 : 0.01)
                    .opacity(done ? 1 : 0)
                Image(systemName: "checkmark")
                    .font(.system(size: 9.5, weight: .heavy))
                    .foregroundStyle(done ? Color.white : ring)
                    .scaleEffect(done ? 1 : (hovering ? 0.85 : 0.3))
                    .opacity(done ? 1 : (hovering ? 0.85 : 0))
            }
            .frame(width: 21, height: 21)
            .contentShape(Circle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .animation(Theme.snappy, value: done)
        .help(done ? "Tandai belum selesai" : "Tandai selesai")
    }
}

struct TaskMenuItems: View {
    let item: TodoItem
    let store: TodoStore
    let onOpen: (TodoItem) -> Void

    var body: some View {
        Button("Buka detail…") { onOpen(item) }
        Button(item.done ? "Tandai belum selesai" : "Tandai selesai") {
            withAnimation(Theme.spring) { store.toggle(item) }
        }
        Divider()
        Menu("Jadwalkan") {
            Button("Hari ini") { setDue(Due.today()) }
            Button("Besok") { setDue(Due.days(1)) }
            Button("Akhir pekan (Sabtu)") { setDue(Due.next(weekday: 7)) }
            Button("Minggu depan (Senin)") { setDue(Due.next(weekday: 2)) }
            if item.due != nil {
                Divider()
                Button("Hapus tanggal") { setDue(nil) }
            }
        }
        Menu("Prioritas") {
            ForEach(Array(Priority.allCases.reversed())) { p in
                Button((item.priority == p ? "✓  " : "     ") + p.label) {
                    withAnimation(Theme.spring) { store.setPriority(item, p) }
                }
            }
        }
        Menu("Pindah ke proyek") {
            Button((item.projectID == nil ? "✓  " : "     ") + "Inbox") { move(nil) }
            ForEach(store.projects) { p in
                Button((item.projectID == p.id ? "✓  " : "     ") + p.name) { move(p.id) }
            }
        }
        Divider()
        Button("Hapus tugas", role: .destructive) {
            withAnimation(Theme.spring) { store.remove(item) }
        }
    }

    @MainActor private func setDue(_ d: Date?) {
        withAnimation(Theme.spring) { store.setDue(item, d, hasTime: false) }
    }

    @MainActor private func move(_ id: UUID?) {
        withAnimation(Theme.spring) { store.setProject(item, id) }
    }
}

// MARK: - Pemilih (dipakai di tambah cepat & detail)

struct ChipButton: View {
    let title: String
    let icon: String?
    var selected = false
    var tint: Color = Theme.accent
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if let icon {
                    Image(systemName: icon)
                        .font(.system(size: 10.5, weight: .bold))
                }
                Text(title)
                    .font(.system(size: 12, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(selected ? Theme.textOn(tint) : tint)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 7)
            .padding(.horizontal, 6)
            .background(
                RoundedRectangle(cornerRadius: 9, style: .continuous)
                    .fill(selected ? tint : tint.opacity(hovering ? 0.17 : 0.10))
            )
            .contentShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
        .animation(Theme.snappy, value: selected)
    }
}

struct DuePicker: View {
    @Binding var due: Date?
    @Binding var hasTime: Bool
    var onQuickPick: (() -> Void)? = nil
    @State private var showCalendar = false

    private let grid = [GridItem(.adaptive(minimum: 98), spacing: 6)]

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            LazyVGrid(columns: grid, spacing: 6) {
                ChipButton(title: "Hari ini", icon: "sun.max.fill", selected: isDay(Due.today()), tint: Theme.accent) {
                    pick(Due.today())
                }
                ChipButton(title: "Besok", icon: "sunrise.fill", selected: isDay(Due.days(1)), tint: Theme.warm) {
                    pick(Due.days(1))
                }
                ChipButton(title: "Akhir pekan", icon: "cup.and.saucer.fill", selected: isDay(Due.next(weekday: 7)), tint: Color(hex: 0xA78BFA)) {
                    pick(Due.next(weekday: 7))
                }
                ChipButton(title: "Minggu depan", icon: "calendar.badge.plus", selected: isDay(Due.next(weekday: 2)), tint: Theme.blue) {
                    pick(Due.next(weekday: 2))
                }
                ChipButton(title: "Pilih tanggal", icon: "calendar", selected: showCalendar, tint: Theme.mint) {
                    withAnimation(Theme.spring) { showCalendar.toggle() }
                }
                ChipButton(title: "Tanpa", icon: "xmark", selected: false, tint: Color(hex: 0x94A3B8)) {
                    withAnimation(Theme.spring) {
                        due = nil
                        hasTime = false
                        showCalendar = false
                    }
                    onQuickPick?()
                }
            }

            if showCalendar {
                DatePicker("", selection: dayBinding, displayedComponents: .date)
                    .datePickerStyle(.graphical)
                    .labelsHidden()
                    .frame(maxWidth: .infinity, alignment: .center)
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }

            if due != nil {
                VStack(alignment: .leading, spacing: 7) {
                    HStack(spacing: 10) {
                        Toggle(isOn: timeToggle) {
                            Text("Atur jam & pengingat")
                                .font(.system(size: 12))
                        }
                        .toggleStyle(.switch)
                        .controlSize(.mini)
                        Spacer(minLength: 0)
                        if hasTime {
                            DatePicker("", selection: timeBinding, displayedComponents: .hourAndMinute)
                                .labelsHidden()
                                .datePickerStyle(.field)
                                .frame(width: 70)
                                .transition(.opacity)
                        }
                    }
                    if hasTime {
                        HStack(spacing: 6) {
                            ForEach([9, 13, 17, 20], id: \.self) { h in
                                ChipButton(title: String(format: "%02d:00", h), icon: nil, selected: isHour(h), tint: Theme.accent) {
                                    setHour(h)
                                }
                            }
                        }
                        .transition(.opacity.combined(with: .move(edge: .top)))
                    }
                }
                .transition(.opacity)
            }
        }
        .animation(Theme.spring, value: due != nil)
        .animation(Theme.spring, value: hasTime)
    }

    private func isDay(_ d: Date) -> Bool {
        guard let due else { return false }
        return AppCal.cal.isDate(due, inSameDayAs: d)
    }

    private func isHour(_ h: Int) -> Bool {
        guard let due, hasTime else { return false }
        let c = AppCal.cal.dateComponents([.hour, .minute], from: due)
        return c.hour == h && c.minute == 0
    }

    @MainActor private func pick(_ day: Date) {
        withAnimation(Theme.spring) {
            due = Due.combine(day: day, timeFrom: hasTime ? due : nil)
            showCalendar = false
        }
        onQuickPick?()
    }

    @MainActor private func setHour(_ h: Int) {
        let base = due ?? Due.today()
        due = AppCal.cal.date(bySettingHour: h, minute: 0, second: 0, of: AppCal.cal.startOfDay(for: base)) ?? base
    }

    private var dayBinding: Binding<Date> {
        Binding(
            get: { due ?? Due.today() },
            set: { newDay in due = Due.combine(day: newDay, timeFrom: hasTime ? due : nil) }
        )
    }

    private var timeBinding: Binding<Date> {
        Binding(
            get: { due ?? Due.suggestedTime(for: Due.today()) },
            set: { t in due = Due.combine(day: due ?? Due.today(), timeFrom: t) }
        )
    }

    private var timeToggle: Binding<Bool> {
        Binding(
            get: { hasTime },
            set: { on in
                let day = due ?? Due.today()
                if on {
                    due = Due.suggestedTime(for: day)
                } else {
                    due = AppCal.cal.startOfDay(for: day)
                }
                hasTime = on
            }
        )
    }
}

struct PriorityPicker: View {
    @Binding var priority: Priority
    var onPick: (() -> Void)? = nil

    var body: some View {
        HStack(spacing: 6) {
            ForEach(Priority.allCases) { p in
                ChipButton(title: p.label, icon: p.icon, selected: priority == p, tint: p.color) {
                    withAnimation(Theme.snappy) { priority = p }
                    onPick?()
                }
            }
        }
    }
}

struct ProjectPicker: View {
    @Binding var projectID: UUID?
    var onPick: (() -> Void)? = nil
    @EnvironmentObject var store: TodoStore

    private let grid = [GridItem(.adaptive(minimum: 98), spacing: 6)]

    var body: some View {
        LazyVGrid(columns: grid, spacing: 6) {
            ChipButton(title: "Inbox", icon: "tray.fill", selected: projectID == nil, tint: Color(hex: 0x94A3B8)) {
                pick(nil)
            }
            ForEach(store.projects) { p in
                ChipButton(title: p.name, icon: p.icon, selected: projectID == p.id, tint: p.color) {
                    pick(p.id)
                }
            }
        }
    }

    @MainActor private func pick(_ id: UUID?) {
        withAnimation(Theme.snappy) { projectID = id }
        onPick?()
    }
}

// MARK: - Halaman detail tugas

private struct PageBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(2)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .background(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(Theme.card)
            )
    }
}

private struct FieldLabel: View {
    let icon: String
    let title: String

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(Theme.accent)
            Text(title)
                .font(.system(size: 10.5, weight: .bold))
                .tracking(0.6)
                .foregroundStyle(Color.secondary)
        }
    }
}

private struct TaskDetailPage: View {
    let itemID: UUID
    let onClose: () -> Void
    @EnvironmentObject var store: TodoStore
    @Environment(\.isActivePage) private var isActive
    @State private var confirmDelete = false

    private var item: TodoItem { store.items.first { $0.id == itemID } ?? TodoItem(title: "") }

    var body: some View {
        let it = item
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Button(action: onClose) {
                    HStack(spacing: 4) {
                        Image(systemName: "chevron.left")
                            .font(.system(size: 11, weight: .bold))
                        Text("Tugas")
                            .font(.system(size: 12.5, weight: .semibold))
                    }
                    .foregroundStyle(Theme.accent)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressableStyle())
                .keyboardShortcut(isActive ? KeyboardShortcut.cancelAction : nil)
                Spacer()
                Button {
                    if confirmDelete {
                        withAnimation(Theme.spring) { store.remove(it) }
                        onClose()
                    } else {
                        withAnimation(Theme.snappy) { confirmDelete = true }
                        after(3) { withAnimation(Theme.snappy) { confirmDelete = false } }
                    }
                } label: {
                    Label(confirmDelete ? "Yakin?" : "Hapus", systemImage: "trash")
                }
                .buttonStyle(PillButtonStyle(tint: Color.red, filled: confirmDelete))
                Button {
                    withAnimation(Theme.spring) { store.toggle(it) }
                    if !it.done { onClose() }
                } label: {
                    Label(it.done ? "Buka lagi" : "Selesai", systemImage: it.done ? "arrow.uturn.backward" : "checkmark")
                }
                .buttonStyle(PillButtonStyle(tint: Theme.mint))
            }

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .top, spacing: 10) {
                        PriorityCheck(done: it.done, priority: it.priority) {
                            withAnimation(Theme.spring) { store.toggle(it) }
                        }
                        .padding(.top, 3)
                        TextField("Judul tugas", text: binding(\.title), axis: .vertical)
                            .textFieldStyle(.plain)
                            .font(.system(size: 17, weight: .semibold))
                            .lineLimit(1...4)
                    }

                    TextField("Tambah catatan, link, atau detail…", text: binding(\.notes), axis: .vertical)
                        .textFieldStyle(.plain)
                        .font(.system(size: 12.5))
                        .lineLimit(3...8)
                        .padding(10)
                        .background(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(Color.primary.opacity(0.05))
                        )

                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            FieldLabel(icon: "calendar", title: "TANGGAL")
                            Spacer()
                            if let d = it.due {
                                Text(Due.label(d, hasTime: it.hasTime))
                                    .font(.system(size: 11.5, weight: .semibold))
                                    .foregroundStyle(Due.isOverdue(it) ? Priority.high.color : Due.bucket(d).tint)
                            }
                        }
                        DuePicker(due: binding(\.due), hasTime: binding(\.hasTime))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        FieldLabel(icon: "flag.fill", title: "PRIORITAS")
                        PriorityPicker(priority: binding(\.priority))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        FieldLabel(icon: "folder.fill", title: "PROYEK")
                        ProjectPicker(projectID: binding(\.projectID))
                    }

                    Text(footer(it))
                        .font(.system(size: 10.5))
                        .foregroundStyle(Color.secondary)
                        .padding(.top, 2)
                }
                .padding(.bottom, 8)
            }
            .scrollIndicators(.hidden)
        }
        .modifier(PageBackground())
    }

    private func footer(_ it: TodoItem) -> String {
        var s = "Dibuat " + AppCal.dayMonth.string(from: it.created)
        if let c = it.completedAt { s += " · Selesai " + AppCal.dayMonth.string(from: c) }
        return s
    }

    @MainActor private func binding<T>(_ kp: WritableKeyPath<TodoItem, T>) -> Binding<T> {
        Binding(
            get: { item[keyPath: kp] },
            set: { v in
                guard var it = store.items.first(where: { $0.id == itemID }) else { return }
                it[keyPath: kp] = v
                if it.due == nil { it.hasTime = false }
                store.update(it)
            }
        )
    }
}

// MARK: - Halaman proyek (buat / ubah)

private struct ProjectEditorPage: View {
    let mode: ProjectEditorMode
    let onSaved: (Project) -> Void
    let onClose: () -> Void
    @EnvironmentObject var store: TodoStore
    @Environment(\.isActivePage) private var isActive

    @State private var name = ""
    @State private var colorIndex = 0
    @State private var icon = "folder.fill"
    @State private var confirmDelete = false
    @FocusState private var nameFocused: Bool

    private var isNew: Bool { mode.project == nil }
    private var canSave: Bool { !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Button(action: onClose) {
                    HStack(spacing: 4) {
                        Image(systemName: "chevron.left")
                            .font(.system(size: 11, weight: .bold))
                        Text("Tugas")
                            .font(.system(size: 12.5, weight: .semibold))
                    }
                    .foregroundStyle(Theme.accent)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressableStyle())
                .keyboardShortcut(isActive ? KeyboardShortcut.cancelAction : nil)
                Spacer()
                Text(isNew ? "Proyek baru" : "Ubah proyek")
                    .font(.system(size: 13, weight: .bold))
                Spacer()
                Color.clear.frame(width: 50, height: 1)
            }

            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(Theme.onAccent)
                    .frame(width: 46, height: 46)
                    .background(RoundedRectangle(cornerRadius: 13, style: .continuous).fill(ProjectStyle.color(colorIndex)))
                    .shadow(color: ProjectStyle.color(colorIndex).opacity(0.4), radius: 8, x: 0, y: 3)
                TextField("Nama proyek, mis. Vanlab", text: $name)
                    .textFieldStyle(.plain)
                    .font(.system(size: 18, weight: .bold))
                    .focused($nameFocused)
                    .onSubmit(save)
            }
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.primary.opacity(0.05)))

            VStack(alignment: .leading, spacing: 10) {
                FieldLabel(icon: "paintpalette.fill", title: "WARNA")
                HStack(spacing: 0) {
                    ForEach(0..<ProjectStyle.hexes.count, id: \.self) { i in
                        Button {
                            withAnimation(Theme.snappy) { colorIndex = i }
                        } label: {
                            ZStack {
                                Circle()
                                    .fill(ProjectStyle.color(i))
                                    .frame(width: 26, height: 26)
                                Circle()
                                    .strokeBorder(Color.white.opacity(colorIndex == i ? 0.9 : 0), lineWidth: 2)
                                    .frame(width: 34, height: 34)
                                Image(systemName: "checkmark")
                                    .font(.system(size: 10, weight: .heavy))
                                    .foregroundStyle(Theme.onAccent)
                                    .opacity(colorIndex == i ? 1 : 0)
                            }
                            .frame(maxWidth: .infinity)
                            .contentShape(Circle())
                        }
                        .buttonStyle(PressableStyle())
                    }
                }
            }

            VStack(alignment: .leading, spacing: 10) {
                FieldLabel(icon: "square.grid.2x2.fill", title: "IKON")
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 5), spacing: 8) {
                    ForEach(ProjectStyle.icons, id: \.self) { ic in
                        Button {
                            withAnimation(Theme.snappy) { icon = ic }
                        } label: {
                            Image(systemName: ic)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(icon == ic ? Theme.onAccent : Color.primary.opacity(0.8))
                                .frame(maxWidth: .infinity)
                                .frame(height: 40)
                                .background(
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(icon == ic ? ProjectStyle.color(colorIndex) : Color.primary.opacity(0.06))
                                )
                                .contentShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                        .buttonStyle(PressableStyle())
                    }
                }
            }

            Spacer(minLength: 0)

            HStack(spacing: 8) {
                if let p = mode.project {
                    Button {
                        if confirmDelete {
                            withAnimation(Theme.spring) { store.deleteProject(p) }
                            onClose()
                        } else {
                            withAnimation(Theme.snappy) { confirmDelete = true }
                            after(3) { withAnimation(Theme.snappy) { confirmDelete = false } }
                        }
                    } label: {
                        Label(confirmDelete ? "Yakin? Tugas → Inbox" : "Hapus", systemImage: "trash")
                    }
                    .buttonStyle(PillButtonStyle(tint: Color.red, filled: confirmDelete))
                }
                Spacer()
                Button("Batal", action: onClose)
                    .buttonStyle(PillButtonStyle(tint: Color.secondary, filled: false))
                Button(isNew ? "Buat proyek" : "Simpan", action: save)
                    .buttonStyle(PillButtonStyle())
                    .opacity(canSave ? 1 : 0.45)
                    .disabled(!canSave)
            }
        }
        .modifier(PageBackground())
        .onAppear {
            if let p = mode.project {
                name = p.name
                colorIndex = p.colorIndex
                icon = p.icon
            } else {
                colorIndex = store.projects.count % ProjectStyle.hexes.count
            }
            nameFocused = true
        }
    }

    @MainActor private func save() {
        guard canSave else { return }
        if var p = mode.project {
            p.name = name
            p.colorIndex = colorIndex
            p.icon = icon
            store.updateProject(p)
            onSaved(p)
        } else if let p = store.addProject(name: name, colorIndex: colorIndex, icon: icon) {
            onSaved(p)
        }
    }
}

// MARK: - Toast urungkan

private struct UndoToast: View {
    @EnvironmentObject var store: TodoStore

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "trash")
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(Color.secondary)
            Text("Tugas dihapus")
                .font(.system(size: 12.5, weight: .medium))
                .lineLimit(1)
            Spacer(minLength: 8)
            Button("Urungkan") {
                withAnimation(Theme.spring) { store.undoDelete() }
            }
            .buttonStyle(PillButtonStyle())
            Button {
                withAnimation(Theme.spring) { store.dismissUndo() }
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(Color.secondary)
                    .frame(width: 18, height: 18)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
        }
        .padding(.leading, 14)
        .padding(.trailing, 8)
        .padding(.vertical, 7)
        .background(Capsule().fill(Color(hex: 0x1E293B)))
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.08), lineWidth: 1))
        .shadow(color: Color.black.opacity(0.35), radius: 10, x: 0, y: 4)
        .padding(.horizontal, 16)
    }
}

// MARK: - Komponen kecil

struct ProgressRing: View {
    let progress: Double
    var tint: Color = Theme.mint

    var body: some View {
        ZStack {
            Circle().stroke(Color.primary.opacity(0.1), lineWidth: 3.5)
            Circle()
                .trim(from: 0, to: progress)
                .stroke(tint, style: StrokeStyle(lineWidth: 3.5, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(Theme.spring, value: progress)
        }
    }
}

struct EmptyState: View {
    let icon: String
    let text: String

    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: icon)
                .font(.system(size: 30))
                .foregroundStyle(Theme.accent.opacity(0.6))
            Text(text)
                .font(.system(size: 12.5))
                .foregroundStyle(Color.secondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }
}
