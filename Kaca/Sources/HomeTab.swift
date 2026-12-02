import SwiftUI
import EventKit

// Komponen bersama untuk Kalender.

/// Baris acara kalender (dipakai di Beranda & Kalender).
struct EventRow: View {
    let event: EKEvent
    var showRelative = false

    var body: some View {
        HStack(spacing: 10) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(Color(nsColor: event.calendar?.color ?? NSColor.systemPurple))
                .frame(width: 4)
            VStack(alignment: .leading, spacing: 2) {
                Text(event.title ?? "(Tanpa judul)")
                    .font(.system(size: 12.5, weight: .semibold))
                    .lineLimit(2)
                Text(subtitle)
                    .font(.system(size: 11))
                    .foregroundStyle(Color.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .frame(minHeight: 34)
    }

    private var subtitle: String {
        var parts: [String] = []
        if event.isAllDay {
            parts.append("Sepanjang hari")
        } else if let s = event.startDate, let e = event.endDate {
            parts.append("\(AppCal.time.string(from: s)) – \(AppCal.time.string(from: e))")
        }
        if showRelative, let s = event.startDate, !event.isAllDay {
            if !AppCal.cal.isDateInToday(s) {
                parts.insert(AppCal.dayShort.string(from: s), at: 0)
            }
            parts.append(AppCal.relative(s))
        }
        if let loc = event.location, !loc.isEmpty { parts.append(loc) }
        return parts.joined(separator: " · ")
    }
}
