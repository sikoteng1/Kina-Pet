import SwiftUI

// MARK: - Halaman Catatan ("Catatan hari ini")

struct NotesPage: View {
    @EnvironmentObject var store: NotesStore
    @State private var confirmDelete = false
    @State private var feedback: String?
    @FocusState private var editorFocused: Bool
    @Environment(\.isActivePage) private var isActive

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                TextField("Judul catatan", text: Binding(
                    get: { store.selectedName },
                    set: { store.selectedName = $0 }
                ))
                .textFieldStyle(.plain)
                .font(.system(size: 23, weight: .bold))
                .lineLimit(1)

                Menu {
                    ForEach(store.notes) { n in
                        Button((n.id == store.selected?.id ? "✓  " : "     ") + n.title) {
                            withAnimation(Theme.liquid) { store.selectedID = n.id }
                        }
                    }
                    Divider()
                    Button("Catatan baru") {
                        withAnimation(Theme.liquid) { store.add() }
                    }
                } label: {
                    Image(systemName: "chevron.down.circle.fill")
                }
                .menuStyle(.borderlessButton)
                .menuIndicator(.hidden)
                .fixedSize()
                .help("Pilih catatan lain")

                Spacer(minLength: 4)
                ExpandButton()
            }

            TextEditor(text: Binding(
                get: { store.selectedText },
                set: { store.selectedText = $0 }
            ))
            .font(.system(size: 14))
            .foregroundStyle(Color.white.opacity(0.9))
            .scrollContentBackground(.hidden)
            .focused($editorFocused)
            .padding(.horizontal, -4)
            .frame(maxHeight: .infinity)
            .id(store.selected?.id)
            .transition(.opacity)

            HStack(spacing: 8) {
                Text(feedback ?? "\(store.selected?.wordCount ?? 0) kata")
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(feedback == nil ? Color.white.opacity(0.85) : Theme.mint)
                    .animation(Theme.snappy, value: feedback)
                Spacer()
                Button {
                    deleteTapped()
                } label: {
                    Image(systemName: confirmDelete ? "trash.fill" : "trash")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.red)
                        .frame(width: 30, height: 30)
                        .background(Circle().fill(confirmDelete ? Theme.red.opacity(0.2) : Color.clear))
                }
                .buttonStyle(PressableStyle())
                .help(confirmDelete ? "Klik lagi untuk menghapus" : "Hapus catatan")

                SoftPill(title: "export txt") {
                    if store.exportSelected() != nil {
                        flash("Tersimpan di Downloads ✓")
                    } else {
                        flash("Gagal export")
                    }
                }
                SoftPill(title: "Simpan") {
                    store.saveNow()
                    flash("Tersimpan ✓")
                }
                .keyboardShortcut(isActive ? KeyboardShortcut("s", modifiers: .command) : nil)
            }
        }
        .animation(Theme.liquid, value: store.selected?.id)
    }

    @MainActor private func deleteTapped() {
        if confirmDelete, let n = store.selected {
            withAnimation(Theme.liquid) { store.delete(n) }
            confirmDelete = false
            flash("Catatan dihapus")
        } else {
            withAnimation(Theme.snappy) { confirmDelete = true }
            after(3) { withAnimation(Theme.snappy) { confirmDelete = false } }
        }
    }

    @MainActor private func flash(_ text: String) {
        withAnimation(Theme.snappy) { feedback = text }
        after(2.2) {
            if feedback == text { withAnimation(Theme.snappy) { feedback = nil } }
        }
    }
}

/// Tombol pil abu (seperti "export txt" / "Save").
struct SoftPill: View {
    let title: String
    var icon: String? = nil
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if let icon {
                    Image(systemName: icon).font(.system(size: 11, weight: .semibold))
                }
                Text(title)
                    .font(.system(size: 13.5, weight: .medium))
            }
            .foregroundStyle(Color.white.opacity(0.92))
            .padding(.horizontal, 14)
            .frame(height: 32)
            .background(Capsule().fill(hovering ? Theme.rowHover : Theme.row))
            .contentShape(Capsule())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
    }
}
