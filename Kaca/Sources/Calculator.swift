import SwiftUI
import AppKit

// MARK: - Format angka Indonesia (1.234.567,89)

enum IDFormat {
    static let posix = Locale(identifier: "en_US_POSIX")

    /// "1234567" → "1.234.567"
    static func group(_ digits: String) -> String {
        let chars = Array(digits)
        var out = ""
        out.reserveCapacity(chars.count + chars.count / 3)
        for (i, c) in chars.enumerated() {
            if i > 0 && (chars.count - i) % 3 == 0 { out.append(".") }
            out.append(c)
        }
        return out
    }

    static func rounded(_ d: Decimal, _ scale: Int) -> Decimal {
        var v = d
        var r = Decimal()
        NSDecimalRound(&r, &v, scale, .plain)
        return r
    }

    /// Pecah angka jadi (negatif?, bagian bulat, pecahan) setelah dibulatkan.
    private static func parts(_ d: Decimal, maxFraction: Int) -> (neg: Bool, int: String, frac: String)? {
        if d.isNaN { return nil }
        let r = rounded(d, maxFraction)
        let neg = r < 0
        let s = NSDecimalNumber(decimal: neg ? -r : r).stringValue
        let p = s.split(separator: ".", maxSplits: 1, omittingEmptySubsequences: false)
        let i = p.first.map(String.init) ?? "0"
        let f = p.count > 1 ? String(p[1]) : ""
        return (neg && !r.isZero, i.isEmpty ? "0" : i, f)
    }

    /// Untuk tampilan: titik ribuan, koma desimal, tanda minus asli (−).
    static func string(_ d: Decimal, maxFraction: Int = 8, minFraction: Int = 0) -> String {
        guard var p = parts(d, maxFraction: maxFraction) else { return "–" }
        while p.frac.count < minFraction { p.frac.append("0") }
        var out = group(p.int)
        if !p.frac.isEmpty { out += "," + p.frac }
        return (p.neg ? "−" : "") + out
    }

    /// Rupiah: tanpa desimal untuk angka besar.
    static func idr(_ d: Decimal) -> String {
        if abs(d) >= 1000 { return string(d, maxFraction: 0) }
        let cents = rounded(d, 2)
        return cents == rounded(cents, 0) ? string(d, maxFraction: 0) : string(d, maxFraction: 2, minFraction: 2)
    }

    /// Dolar: selalu 2 desimal, sen kecil diberi 4 desimal (Rp 1.000 ≈ US$ 0,0551).
    static func usd(_ d: Decimal) -> String {
        let a = abs(d)
        if !a.isZero && a < 1 { return string(d, maxFraction: 4, minFraction: 2) }
        return string(d, maxFraction: 2, minFraction: 2)
    }

    /// Angka mentah ("-1234,5") → bentuk Indonesia saat diketik ("−1.234,5"), koma & nol di belakang tetap.
    static func typing(_ raw: String) -> String {
        var s = raw
        var neg = false
        if s.hasPrefix("-") {
            neg = true
            s.removeFirst()
        }
        let p = s.split(separator: ",", maxSplits: 1, omittingEmptySubsequences: false)
        let intPart = p.first.map(String.init) ?? ""
        var out = intPart.isEmpty ? (p.count > 1 ? "0" : "") : group(intPart)
        if p.count > 1 { out += "," + String(p[1]) }
        return (neg ? "−" : "") + out
    }

    /// Decimal → angka mentah tanpa titik ribuan ("1234,5").
    static func raw(_ d: Decimal) -> String {
        guard let p = parts(d, maxFraction: 10) else { return "" }
        var out = p.int
        if !p.frac.isEmpty { out += "," + p.frac }
        return (p.neg ? "-" : "") + out
    }

    static func decimal(raw: String) -> Decimal? {
        var s = raw.replacingOccurrences(of: ",", with: ".")
        if s.hasSuffix(".") { s.removeLast() }
        if s.isEmpty || s == "-" { return nil }
        return Decimal(string: s, locale: posix)
    }

    /// Baca angka hasil tempel: "Rp 1.250.000", "1,5", "US$ 1,234.56", "3.14", "−20".
    static func parse(_ text: String) -> Decimal? {
        var s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        for junk in ["US$", "USD", "IDR", "Rp.", "Rp", "rp", "RP", "$", " ", "\u{00A0}", "\u{202F}", "'", "_"] {
            s = s.replacingOccurrences(of: junk, with: "")
        }
        s = s.replacingOccurrences(of: "−", with: "-")
        // "Rp 1.000,-"
        if s.hasSuffix(",-") || s.hasSuffix(".-") { s.removeLast(2) }
        var neg = false
        if s.hasPrefix("-") {
            neg = true
            s.removeFirst()
        }
        let digits: ClosedRange<Character> = "0"..."9"
        guard !s.isEmpty, s.allSatisfy({ digits.contains($0) || $0 == "." || $0 == "," }) else { return nil }

        var decimalSep: Character?
        let lastDot = s.lastIndex(of: ".")
        let lastComma = s.lastIndex(of: ",")
        if let d = lastDot, let c = lastComma {
            decimalSep = d > c ? "." : ","
        } else if lastComma != nil {
            // gaya Indonesia: satu koma = desimal; banyak koma = pemisah ribuan (gaya Inggris)
            decimalSep = s.filter { $0 == "," }.count == 1 ? "," : nil
        } else if let d = lastDot {
            // "1.000" = seribu; "3.14" = desimal
            let count = s.filter { $0 == "." }.count
            let after = s.distance(from: d, to: s.endIndex) - 1
            decimalSep = (count == 1 && after != 3) ? "." : nil
        }

        var intPart = s
        var frac = ""
        if let sep = decimalSep, let idx = s.lastIndex(of: sep) {
            intPart = String(s[..<idx])
            frac = String(s[s.index(after: idx)...])
        }
        intPart = intPart.filter { digits.contains($0) }
        frac = frac.filter { digits.contains($0) }
        if intPart.isEmpty && frac.isEmpty { return nil }
        var text = neg ? "-" : ""
        text += intPart.isEmpty ? "0" : intPart
        if !frac.isEmpty { text += "." + frac }
        return Decimal(string: text, locale: posix)
    }
}

// MARK: - Model kalkulator

enum CalcOp: String, Codable {
    case add, sub, mul, div

    var symbol: String {
        switch self {
        case .add: return "+"
        case .sub: return "−"
        case .mul: return "×"
        case .div: return "÷"
        }
    }
}

enum Currency {
    case idr, usd

    var code: String { self == .idr ? "IDR" : "USD" }
    var flag: String { self == .idr ? "🇮🇩" : "🇺🇸" }
    var symbol: String { self == .idr ? "Rp" : "US$" }

    func format(_ d: Decimal) -> String {
        self == .idr ? IDFormat.idr(d) : IDFormat.usd(d)
    }
}

enum CalcMode: String, CaseIterable, Identifiable {
    case plain, idrToUsd, usdToIdr

    var id: String { rawValue }

    var label: String {
        switch self {
        case .plain: return "Biasa"
        case .idrToUsd: return "Rp → US$"
        case .usdToIdr: return "US$ → Rp"
        }
    }

    var from: Currency? {
        switch self {
        case .plain: return nil
        case .idrToUsd: return .idr
        case .usdToIdr: return .usd
        }
    }

    var to: Currency? {
        switch self {
        case .plain: return nil
        case .idrToUsd: return .usd
        case .usdToIdr: return .idr
        }
    }

    var swapped: CalcMode {
        switch self {
        case .plain: return .plain
        case .idrToUsd: return .usdToIdr
        case .usdToIdr: return .idrToUsd
        }
    }
}

enum CalcToken: Equatable {
    /// angka, persen?
    case num(Decimal, Bool)
    case op(CalcOp)
}

enum CalcError: Error {
    case divZero, overflow
}

/// Hitung dengan urutan yang benar: × ÷ dulu, lalu + −.
/// Persen: a + b% = a + a·b/100 (gaya diskon/PPN), a × b% = a × b/100.
enum CalcEngine {
    static func evaluate(_ items: [CalcToken]) throws -> Decimal {
        var nums: [Decimal] = []
        var ops: [CalcOp] = []
        for t in items {
            switch t {
            case .op(let o):
                ops.append(o)
            case .num(let v, let pct):
                var val = v
                if pct {
                    if let last = ops.last, last == .add || last == .sub, !nums.isEmpty, nums.count == ops.count {
                        let base = try reduce(nums, Array(ops.dropLast()))
                        val = base * v / 100
                    } else {
                        val = v / 100
                    }
                }
                nums.append(val)
            }
        }
        while !ops.isEmpty && ops.count >= nums.count { ops.removeLast() }
        return try reduce(nums, ops)
    }

    static func reduce(_ nums: [Decimal], _ ops: [CalcOp]) throws -> Decimal {
        guard let first = nums.first else { return 0 }
        var terms: [Decimal] = [first]
        var signs: [CalcOp] = []
        for (i, o) in ops.enumerated() where i + 1 < nums.count {
            let n = nums[i + 1]
            switch o {
            case .mul:
                terms[terms.count - 1] *= n
            case .div:
                if n.isZero { throw CalcError.divZero }
                terms[terms.count - 1] /= n
            case .add, .sub:
                signs.append(o)
                terms.append(n)
            }
        }
        var result = terms[0]
        for (i, o) in signs.enumerated() {
            result = o == .add ? result + terms[i + 1] : result - terms[i + 1]
        }
        if result.isNaN { throw CalcError.overflow }
        return result
    }

    static func describe(_ items: [CalcToken]) -> String {
        items.map { t -> String in
            switch t {
            case .num(let v, let pct): return IDFormat.string(v) + (pct ? "%" : "")
            case .op(let o): return o.symbol
            }
        }
        .joined(separator: " ")
    }
}

struct CalcEntry: Codable, Identifiable, Equatable {
    var id: UUID
    var expr: String
    /// hasil dalam format POSIX ("1234.5") supaya presisi tidak hilang
    var result: String
    var note: String?
    var date: Date

    var value: Decimal { Decimal(string: result, locale: IDFormat.posix) ?? 0 }
}

// MARK: - Status kalkulator

@MainActor
final class CalcStore: ObservableObject {
    /// selalu kosong atau diakhiri operator
    @Published private(set) var tokens: [CalcToken] = []
    /// angka yang sedang diketik, koma sebagai desimal ("-1234,5")
    @Published private(set) var input = ""
    @Published private(set) var inputPct = false
    @Published private(set) var justEvaluated = false
    @Published private(set) var lastExpression = ""
    @Published private(set) var errorText: String?
    @Published private(set) var history: [CalcEntry] = []
    @Published private(set) var notice: String?
    /// tombol yang baru ditekan lewat keyboard (untuk efek tekan)
    @Published private(set) var pulse: String?
    @Published var showHistory = false
    @Published var mode: CalcMode {
        didSet { Prefs.d.set(mode.rawValue, forKey: "calc.mode") }
    }

    weak var fx: FXStore?
    private var pulseCount = 0
    private var noticeCount = 0
    private static let maxDigits = 15
    private static let maxFraction = 8

    init() {
        mode = CalcMode(rawValue: Prefs.d.string(forKey: "calc.mode") ?? "") ?? .plain
        history = Storage.load([CalcEntry].self, "calc-history.json") ?? []
    }

    // MARK: Tampilan

    private var inputValue: Decimal? { IDFormat.decimal(raw: input) }

    private var liveItems: [CalcToken] {
        var items = tokens
        if let v = inputValue { items.append(.num(v, inputPct)) }
        if case .op = items.last { items.removeLast() }
        return items
    }

    /// Nilai saat ini (pratinjau hasil selagi mengetik).
    var currentValue: Decimal? {
        if errorText != nil { return nil }
        let items = liveItems
        if items.isEmpty { return 0 }
        return try? CalcEngine.evaluate(items)
    }

    /// Operator yang sedang menunggu angka berikutnya (disorot di keypad).
    var pendingOp: CalcOp? {
        guard input.isEmpty, case .op(let o) = tokens.last else { return nil }
        return o
    }

    var expressionText: String {
        var parts: [String] = []
        if !tokens.isEmpty { parts.append(CalcEngine.describe(tokens)) }
        if !input.isEmpty { parts.append(IDFormat.typing(input) + (inputPct ? "%" : "")) }
        return parts.joined(separator: " ")
    }

    /// Baris besar.
    var mainText: String {
        if let e = errorText { return e }
        let s = expressionText
        return s.isEmpty ? "0" : s
    }

    /// Baris kecil di atasnya: rumus setelah "=", atau pratinjau hasil selagi mengetik.
    var subText: String {
        if errorText != nil { return "" }
        if justEvaluated { return lastExpression + " =" }
        if !tokens.isEmpty, let v = currentValue { return "= " + IDFormat.string(v) }
        return ""
    }

    func convert(_ value: Decimal, rate: Double?) -> Decimal? {
        guard let rate, rate > 0, let r = Decimal(string: String(format: "%.6f", rate), locale: IDFormat.posix) else { return nil }
        switch mode {
        case .plain: return nil
        case .idrToUsd: return value / r
        case .usdToIdr: return value * r
        }
    }

    func convertedText(rate: Double?) -> String {
        guard let to = mode.to else { return "" }
        guard let v = currentValue, let c = convert(v, rate: rate) else { return "—" }
        return to.format(c)
    }

    // MARK: Tombol

    func press(_ id: String) {
        switch id {
        case "000": digits("000")
        case ",": comma()
        case "add": op(.add)
        case "sub": op(.sub)
        case "mul": op(.mul)
        case "div": op(.div)
        case "pct": percent()
        case "eq": equals()
        case "back": backspace()
        case "clear": clear()
        default:
            let digitSet: ClosedRange<Character> = "0"..."9"
            if id.count == 1, let c = id.first, digitSet.contains(c) { digits(id) }
        }
    }

    private func startFreshIfNeeded() {
        if errorText != nil {
            errorText = nil
            tokens = []
            input = ""
            inputPct = false
        }
        if justEvaluated {
            justEvaluated = false
            lastExpression = ""
            tokens = []
            input = ""
            inputPct = false
        }
    }

    func digits(_ d: String) {
        startFreshIfNeeded()
        if inputPct { return }
        let digitSet: ClosedRange<Character> = "0"..."9"
        for ch in d {
            let count = input.filter { digitSet.contains($0) }.count
            if count >= Self.maxDigits { break }
            if let c = input.firstIndex(of: ","), input.distance(from: c, to: input.endIndex) > Self.maxFraction { break }
            if input == "0" {
                input = String(ch)
            } else if input == "-0" {
                input = "-" + String(ch)
            } else {
                input.append(ch)
            }
        }
    }

    func comma() {
        startFreshIfNeeded()
        if inputPct || input.contains(",") { return }
        if input.isEmpty {
            input = "0,"
        } else if input == "-" {
            input = "-0,"
        } else {
            input.append(",")
        }
    }

    func op(_ o: CalcOp) {
        if errorText != nil {
            errorText = nil
            tokens = []
            input = ""
            inputPct = false
        }
        if justEvaluated {
            // lanjutkan dari hasil terakhir
            justEvaluated = false
            lastExpression = ""
            tokens = []
        }
        if input == "-" {
            input = ""
            if case .op = tokens.last, o != .sub { tokens[tokens.count - 1] = .op(o) }
            return
        }
        if let v = inputValue {
            tokens.append(.num(v, inputPct))
            tokens.append(.op(o))
            input = ""
            inputPct = false
        } else if case .op(let last) = tokens.last {
            if o == .sub && (last == .mul || last == .div) {
                input = "-" // angka negatif: 5 × −3
            } else {
                tokens[tokens.count - 1] = .op(o)
            }
        } else if tokens.isEmpty {
            if o == .sub {
                input = "-"
            } else {
                tokens = [.num(0, false), .op(o)]
            }
        }
    }

    func percent() {
        if errorText != nil { return }
        if justEvaluated {
            justEvaluated = false
            lastExpression = ""
            tokens = []
        }
        guard inputValue != nil else { return }
        inputPct.toggle()
    }

    func equals() {
        if errorText != nil {
            clear()
            return
        }
        if justEvaluated { return }
        let items = liveItems
        guard items.count > 1 || inputPct else { return }
        let expr = CalcEngine.describe(items)
        do {
            let value = try CalcEngine.evaluate(items)
            let r = IDFormat.rounded(value, 10)
            input = IDFormat.raw(r)
            inputPct = false
            tokens = []
            justEvaluated = true
            lastExpression = expr
            addHistory(expr: expr, result: r)
        } catch CalcError.divZero {
            fail("Tidak bisa dibagi 0")
        } catch {
            fail("Angka terlalu besar")
        }
    }

    private func fail(_ text: String) {
        errorText = text
        tokens = []
        input = ""
        inputPct = false
        justEvaluated = false
        lastExpression = ""
    }

    func backspace() {
        if errorText != nil {
            clear()
            return
        }
        if justEvaluated {
            // hasil boleh diedit
            justEvaluated = false
            lastExpression = ""
        }
        if inputPct {
            inputPct = false
            return
        }
        if !input.isEmpty {
            input.removeLast()
            return
        }
        // hapus operator → angka sebelumnya bisa diedit lagi
        if case .op = tokens.last {
            tokens.removeLast()
            if case .num(let v, let pct) = tokens.last {
                tokens.removeLast()
                input = IDFormat.raw(v)
                inputPct = pct
            }
        }
    }

    func clear() {
        tokens = []
        input = ""
        inputPct = false
        justEvaluated = false
        lastExpression = ""
        errorText = nil
    }

    func swapCurrency() {
        mode = mode.swapped
    }

    // MARK: Salin / tempel

    func copyMain() {
        guard let v = currentValue else { return }
        let text = mode.from?.format(v) ?? IDFormat.string(v)
        copy(text)
    }

    func copyConverted() {
        guard let to = mode.to, let v = currentValue, let c = convert(v, rate: fx?.rate) else { return }
        copy(to.format(c))
    }

    /// ⌘C: hasil konversi kalau sedang mode kurs, selain itu hasil hitungan.
    func copyBest() {
        if mode != .plain, fx?.rate != nil {
            copyConverted()
        } else {
            copyMain()
        }
    }

    private func copy(_ text: String) {
        let pb = NSPasteboard.general
        pb.clearContents()
        pb.setString(text, forType: .string)
        flash("Disalin \(text)")
    }

    func paste() {
        guard let s = NSPasteboard.general.string(forType: .string), let v = IDFormat.parse(s) else {
            flash("Tidak ada angka untuk ditempel")
            return
        }
        startFreshIfNeeded()
        input = IDFormat.raw(v)
        inputPct = false
    }

    // MARK: Keyboard

    /// true kalau tombol dipakai kalkulator.
    func handleKey(chars: String, keyCode: UInt16) -> Bool {
        var id: String?
        switch keyCode {
        case 36, 76: id = "eq"        // Return, Enter
        case 51: id = "back"          // Delete
        case 117, 71: id = "clear"    // Forward delete, Clear (numpad)
        default: break
        }
        if id == nil, let c = chars.first {
            switch c {
            case "0", "1", "2", "3", "4", "5", "6", "7", "8", "9": id = String(c)
            case ",", ".": id = ","
            case "+": id = "add"
            case "-", "−": id = "sub"
            case "*", "x", "X", "×": id = "mul"
            case "/", ":", "÷": id = "div"
            case "%": id = "pct"
            case "=": id = "eq"
            case "c", "C": id = "clear"
            default: break
            }
        }
        guard let id else { return false }
        press(id)
        ping(id)
        return true
    }

    private func ping(_ id: String) {
        pulseCount += 1
        let n = pulseCount
        pulse = id
        after(0.13) { [weak self] in
            guard let self, self.pulseCount == n else { return }
            self.pulse = nil
        }
    }

    private func flash(_ text: String) {
        noticeCount += 1
        let n = noticeCount
        withAnimation(Theme.snappy) { notice = text }
        after(1.6) { [weak self] in
            guard let self, self.noticeCount == n else { return }
            withAnimation(Theme.snappy) { self.notice = nil }
        }
    }

    // MARK: Riwayat

    private func addHistory(expr: String, result: Decimal) {
        var note: String?
        if let to = mode.to, let c = convert(result, rate: fx?.rate) {
            note = "≈ \(to.symbol) \(to.format(c))"
        }
        let e = CalcEntry(id: UUID(),
                          expr: (mode.from.map { $0.symbol + " " } ?? "") + expr,
                          result: NSDecimalNumber(decimal: result).stringValue,
                          note: note,
                          date: Date())
        history.insert(e, at: 0)
        if history.count > 40 { history.removeLast(history.count - 40) }
        saveNow()
    }

    func use(_ e: CalcEntry) {
        clear()
        input = IDFormat.raw(e.value)
        justEvaluated = true
        lastExpression = e.expr
        withAnimation(Theme.snappy) { showHistory = false }
    }

    func clearHistory() {
        history = []
        saveNow()
    }

    func saveNow() {
        Storage.save(history, "calc-history.json")
    }
}

// MARK: - Kurs USD ⇄ IDR

struct FXQuote {
    /// Rupiah per 1 US$
    var rate: Double
    var time: Date
    var source: String
    var live: Bool
}

@MainActor
final class FXStore: ObservableObject {
    @Published private(set) var rate: Double?
    /// waktu kurs menurut sumber
    @Published private(set) var updated: Date?
    /// kapan terakhir berhasil diambil
    @Published private(set) var fetched: Date?
    @Published private(set) var source = ""
    @Published private(set) var live = false
    @Published private(set) var loading = false
    @Published private(set) var failed = false

    /// Hanya mengambil kurs saat halaman Kalkulator tampil (hemat baterai & jaringan).
    var active = false {
        didSet {
            guard active != oldValue else { return }
            active ? start() : stop()
        }
    }

    private var loop: Task<Void, Never>?

    init() {
        let r = Prefs.double("fx.rate", 0)
        if r > 0 {
            rate = r
            updated = Date(timeIntervalSince1970: Prefs.double("fx.time", 0))
            fetched = Date(timeIntervalSince1970: Prefs.double("fx.fetched", 0))
            source = Prefs.d.string(forKey: "fx.source") ?? ""
            live = Prefs.bool("fx.live", false)
        }
    }

    var isFresh: Bool {
        guard let fetched else { return false }
        return Date().timeIntervalSince(fetched) < (live ? 5 * 60 : 36 * 3600)
    }

    private var isStale: Bool {
        guard rate != nil, !failed, let fetched else { return true }
        let age = Date().timeIntervalSince(fetched)
        return age >= (live ? 55 : 5 * 60)
    }

    private func start() {
        loop?.cancel()
        loop = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                if self.isStale { await self.refresh() }
                // live: tiap menit · harian/gagal: coba sumber live lagi lebih jarang
                let wait: UInt64 = self.live && !self.failed ? 60 : (self.rate == nil || self.failed ? 30 : 300)
                try? await Task.sleep(nanoseconds: wait * 1_000_000_000)
            }
        }
    }

    private func stop() {
        loop?.cancel()
        loop = nil
    }

    func refresh() async {
        if loading { return }
        loading = true
        let q = await FXStore.fetchAny()
        loading = false
        guard let q else {
            // dibatalkan karena pindah halaman ≠ gagal
            if !Task.isCancelled { failed = true }
            return
        }
        rate = q.rate
        updated = q.time
        fetched = Date()
        source = q.source
        live = q.live
        failed = false
        Prefs.d.set(q.rate, forKey: "fx.rate")
        Prefs.d.set(q.time.timeIntervalSince1970, forKey: "fx.time")
        Prefs.d.set(Date().timeIntervalSince1970, forKey: "fx.fetched")
        Prefs.d.set(q.source, forKey: "fx.source")
        Prefs.d.set(q.live, forKey: "fx.live")
    }

    // MARK: Sumber kurs (dicoba berurutan)

    nonisolated static func fetchAny() async -> FXQuote? {
        // 1) kurs pasar berjalan (diperbarui tiap menit)
        async let y = yahoo()
        async let w = wise()
        let (a, b) = await (y, w)
        if let a { return a }
        if let b { return b }
        // 2) cadangan: kurs referensi harian
        async let e = erAPI()
        async let f = frankfurter()
        async let c = currencyAPI()
        let (x1, x2, x3) = await (e, f, c)
        return [x1, x2, x3].compactMap { $0 }.max { $0.time < $1.time }
    }

    private nonisolated static let userAgent =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

    private nonisolated static func json(_ url: String) async -> [String: Any]? {
        guard let u = URL(string: url) else { return nil }
        var req = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard let h = resp as? HTTPURLResponse, (200..<300).contains(h.statusCode) else { return nil }
            return try JSONSerialization.jsonObject(with: data) as? [String: Any]
        } catch {
            return nil
        }
    }

    private nonisolated static func sane(_ r: Double?) -> Double? {
        guard let r, r.isFinite, r > 5_000, r < 50_000 else { return nil }
        return r
    }

    private nonisolated static func number(_ v: Any?) -> Double? {
        (v as? NSNumber)?.doubleValue ?? (v as? String).flatMap { Double($0) }
    }

    private nonisolated static func day(_ s: Any?) -> Date? {
        guard let s = s as? String else { return nil }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: s)
    }

    private nonisolated static func yahoo() async -> FXQuote? {
        for host in ["query1", "query2"] {
            let url = "https://\(host).finance.yahoo.com/v8/finance/chart/USDIDR=X?interval=1m&range=1d"
            guard let root = await json(url),
                  let chart = root["chart"] as? [String: Any],
                  let result = (chart["result"] as? [[String: Any]])?.first,
                  let meta = result["meta"] as? [String: Any],
                  let r = sane(number(meta["regularMarketPrice"]))
            else { continue }
            let t = number(meta["regularMarketTime"]).map { Date(timeIntervalSince1970: $0) } ?? Date()
            return FXQuote(rate: r, time: t, source: "Yahoo Finance", live: true)
        }
        return nil
    }

    private nonisolated static func wise() async -> FXQuote? {
        guard let root = await json("https://wise.com/rates/live?source=USD&target=IDR"),
              let r = sane(number(root["value"]))
        else { return nil }
        var t = Date()
        if let ms = number(root["time"]) {
            t = Date(timeIntervalSince1970: ms > 1e12 ? ms / 1000 : ms)
        }
        return FXQuote(rate: r, time: t, source: "Wise", live: true)
    }

    private nonisolated static func erAPI() async -> FXQuote? {
        guard let root = await json("https://open.er-api.com/v6/latest/USD"),
              let rates = root["rates"] as? [String: Any],
              let r = sane(number(rates["IDR"]))
        else { return nil }
        let t = number(root["time_last_update_unix"]).map { Date(timeIntervalSince1970: $0) } ?? Date()
        return FXQuote(rate: r, time: t, source: "ExchangeRate-API", live: false)
    }

    private nonisolated static func frankfurter() async -> FXQuote? {
        guard let root = await json("https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR"),
              let rates = root["rates"] as? [String: Any],
              let r = sane(number(rates["IDR"]))
        else { return nil }
        return FXQuote(rate: r, time: day(root["date"]) ?? Date(), source: "Frankfurter (ECB)", live: false)
    }

    private nonisolated static func currencyAPI() async -> FXQuote? {
        for url in ["https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
                    "https://latest.currency-api.pages.dev/v1/currencies/usd.json"] {
            guard let root = await json(url),
                  let usd = root["usd"] as? [String: Any],
                  let r = sane(number(usd["idr"]))
            else { continue }
            return FXQuote(rate: r, time: day(root["date"]) ?? Date(), source: "Currency API", live: false)
        }
        return nil
    }
}

// MARK: - Halaman Kalkulator

enum CalcKeyKind {
    case digit, fn, danger, op(CalcOp), equals

    var isOp: Bool {
        if case .op = self { return true }
        return false
    }
}

struct CalcKeyDef: Identifiable {
    let id: String
    let label: String
    let kind: CalcKeyKind
    var icon: String?

    init(_ id: String, _ label: String, _ kind: CalcKeyKind, icon: String? = nil) {
        self.id = id
        self.label = label
        self.kind = kind
        self.icon = icon
    }
}

struct CalcPage: View {
    @EnvironmentObject var calc: CalcStore
    @EnvironmentObject var fx: FXStore
    @Namespace private var ns

    static let rows: [[CalcKeyDef]] = [
        [CalcKeyDef("clear", "C", .danger), CalcKeyDef("back", "", .fn, icon: "delete.left"),
         CalcKeyDef("pct", "%", .fn), CalcKeyDef("div", "÷", .op(.div))],
        [CalcKeyDef("7", "7", .digit), CalcKeyDef("8", "8", .digit), CalcKeyDef("9", "9", .digit), CalcKeyDef("mul", "×", .op(.mul))],
        [CalcKeyDef("4", "4", .digit), CalcKeyDef("5", "5", .digit), CalcKeyDef("6", "6", .digit), CalcKeyDef("sub", "−", .op(.sub))],
        [CalcKeyDef("1", "1", .digit), CalcKeyDef("2", "2", .digit), CalcKeyDef("3", "3", .digit), CalcKeyDef("add", "+", .op(.add))],
        [CalcKeyDef("000", "000", .digit), CalcKeyDef("0", "0", .digit), CalcKeyDef(",", ",", .digit), CalcKeyDef("eq", "=", .equals)],
    ]

    static let keypadHeight: CGFloat = 228

    var body: some View {
        VStack(spacing: 10) {
            header
            modePicker
            display
            rateLine
            ZStack {
                if calc.showHistory {
                    CalcHistoryList()
                        .transition(.opacity.combined(with: .scale(scale: 0.97)))
                } else {
                    keypad
                        .transition(.opacity.combined(with: .scale(scale: 0.97)))
                }
            }
            .frame(height: Self.keypadHeight)
        }
    }

    // MARK: Bagian atas

    private var header: some View {
        HStack(spacing: 8) {
            Text("Kalkulator")
                .font(.system(size: 23, weight: .bold))
                .lineLimit(1)
            Spacer(minLength: 4)
            if let n = calc.notice {
                Text(n)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Theme.mint)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .transition(.opacity)
            }
            IconButton(systemName: "clock.arrow.circlepath", size: 28, active: calc.showHistory,
                       help: calc.showHistory ? "Kembali ke tombol" : "Riwayat hitungan") {
                withAnimation(Theme.snappy) { calc.showHistory.toggle() }
            }
        }
        .frame(height: 30)
    }

    private var modePicker: some View {
        HStack(spacing: 0) {
            ForEach(CalcMode.allCases) { m in
                let on = calc.mode == m
                Button {
                    withAnimation(Theme.snappy) { calc.mode = m }
                } label: {
                    Text(m.label)
                        .font(.system(size: 12.5, weight: .semibold))
                        .foregroundStyle(on ? Theme.onAccent : Color.white.opacity(0.72))
                        .frame(maxWidth: .infinity)
                        .frame(height: 26)
                        .background {
                            if on {
                                Capsule()
                                    .fill(Theme.accent)
                                    .matchedGeometryEffect(id: "calc-mode", in: ns)
                            }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(2)
        .background(Capsule().fill(Theme.row))
        .frame(height: 30)
    }

    // MARK: Layar

    private var display: some View {
        Group {
            if let from = calc.mode.from, let to = calc.mode.to {
                convertDisplay(from: from, to: to)
            } else {
                plainDisplay
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .frame(height: 112)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(Color.black.opacity(0.32))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .strokeBorder(Color.white.opacity(0.06), lineWidth: 1)
        )
    }

    private var plainDisplay: some View {
        VStack(alignment: .trailing, spacing: 2) {
            Text(calc.subText)
                .font(.system(size: 14, weight: .medium, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(Theme.sub)
                .lineLimit(1)
                .truncationMode(.head)
                .frame(maxWidth: .infinity, minHeight: 20, alignment: .trailing)
            Spacer(minLength: 0)
            Text(calc.mainText)
                .font(.system(size: 42, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(calc.errorText == nil ? Color.white : Theme.red)
                .lineLimit(1)
                .minimumScaleFactor(0.34)
                .truncationMode(.head)
                .frame(maxWidth: .infinity, alignment: .trailing)
                .contentShape(Rectangle())
                .onTapGesture { calc.copyMain() }
                .help("Klik untuk menyalin hasil")
        }
    }

    private func convertDisplay(from: Currency, to: Currency) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 8) {
                CurrencyChip(currency: from)
                Spacer(minLength: 6)
                VStack(alignment: .trailing, spacing: 0) {
                    Text(calc.subText)
                        .font(.system(size: 12, weight: .medium, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(Theme.sub)
                        .lineLimit(1)
                        .truncationMode(.head)
                        .frame(minHeight: 15)
                    Text(calc.mainText)
                        .font(.system(size: 28, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(calc.errorText == nil ? Color.white : Theme.red)
                        .lineLimit(1)
                        .minimumScaleFactor(0.4)
                        .truncationMode(.head)
                        .contentShape(Rectangle())
                        .onTapGesture { calc.copyMain() }
                        .help("Klik untuk menyalin")
                }
            }
            .frame(height: 50)

            ZStack(alignment: .leading) {
                Rectangle()
                    .fill(Color.white.opacity(0.08))
                    .frame(height: 1)
                Button {
                    withAnimation(Theme.snappy) { calc.swapCurrency() }
                } label: {
                    Image(systemName: "arrow.up.arrow.down")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(Color.white.opacity(0.92))
                        .frame(width: 24, height: 24)
                        .background(Circle().fill(Theme.rowHover))
                        .overlay(Circle().strokeBorder(Color.black.opacity(0.35), lineWidth: 2))
                        .contentShape(Circle())
                }
                .buttonStyle(PressableStyle())
                .padding(.leading, 20)
                .help("Tukar arah konversi")
            }
            .frame(height: 16)

            HStack(spacing: 8) {
                CurrencyChip(currency: to)
                Spacer(minLength: 6)
                Text(calc.convertedText(rate: fx.rate))
                    .font(.system(size: 22, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Theme.accentSoft)
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
                    .contentShape(Rectangle())
                    .onTapGesture { calc.copyConverted() }
                    .help("Klik untuk menyalin hasil konversi")
            }
            .frame(height: 30)
        }
    }

    // MARK: Baris kurs

    private var rateLine: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(statusColor)
                .frame(width: 6, height: 6)
            Text(rateText)
                .font(.system(size: 12, weight: .semibold).monospacedDigit())
                .foregroundStyle(Color.white.opacity(0.88))
                .lineLimit(1)
            Text(statusText)
                .font(.system(size: 11.5, weight: .medium))
                .foregroundStyle(Theme.sub)
                .lineLimit(1)
                .truncationMode(.tail)
            Spacer(minLength: 4)
            Group {
                if fx.loading {
                    ProgressView()
                        .controlSize(.mini)
                        .frame(width: 22, height: 18)
                } else {
                    Button {
                        Task { await fx.refresh() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(Color.white.opacity(0.8))
                            .frame(width: 22, height: 18)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(PressableStyle())
                    .help("Perbarui kurs sekarang")
                }
            }
        }
        .frame(height: 18)
        .help(rateHelp)
    }

    private var rateHelp: String {
        if fx.source.isEmpty { return "Kurs USD/IDR" }
        let detail = fx.live ? "diperbarui tiap menit selama halaman ini terbuka" : "kurs referensi harian"
        return "Sumber: \(fx.source) · \(detail)"
    }

    private var rateText: String {
        guard let r = fx.rate, let d = Decimal(string: String(format: "%.4f", r), locale: IDFormat.posix) else {
            return "Kurs USD/IDR"
        }
        return "1 USD = Rp " + IDFormat.string(d, maxFraction: 2, minFraction: 2)
    }

    private var statusText: String {
        guard fx.rate != nil else {
            if fx.loading { return "memuat…" }
            return fx.failed ? "gagal dimuat · cek internet" : "belum ada data"
        }
        let stamp = fx.updated.map(Self.stamp) ?? ""
        if fx.failed { return "offline · " + stamp }
        if fx.live { return (fx.isFresh ? "live · " : "terakhir · ") + stamp }
        return "harian · " + (fx.updated.map { AppCal.dayMonth.string(from: $0) } ?? "")
    }

    private var statusColor: Color {
        if fx.rate == nil { return fx.failed ? Theme.red : Theme.sub }
        if fx.failed { return Theme.warm }
        if fx.live { return fx.isFresh ? Theme.mint : Theme.sub }
        return Theme.yellow
    }

    private static func stamp(_ d: Date) -> String {
        AppCal.cal.isDateInToday(d)
            ? AppCal.headerTime.string(from: d)
            : AppCal.dayMonth.string(from: d) + " " + AppCal.headerTime.string(from: d)
    }

    // MARK: Keypad

    private var keypad: some View {
        let pending = calc.pendingOp
        return VStack(spacing: 7) {
            ForEach(Self.rows.indices, id: \.self) { r in
                HStack(spacing: 7) {
                    ForEach(Self.rows[r]) { k in
                        CalcKeyButton(def: k,
                                      highlighted: isPending(k, pending),
                                      pulsing: calc.pulse == k.id) {
                            calc.press(k.id)
                        }
                    }
                }
            }
        }
    }

    private func isPending(_ k: CalcKeyDef, _ pending: CalcOp?) -> Bool {
        guard let pending, case .op(let o) = k.kind else { return false }
        return o == pending
    }
}

struct CurrencyChip: View {
    let currency: Currency

    var body: some View {
        HStack(spacing: 5) {
            Text(currency.flag)
                .font(.system(size: 13))
            Text(currency.code)
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(Color.white.opacity(0.92))
        }
        .padding(.horizontal, 9)
        .frame(height: 24)
        .background(Capsule().fill(Color.white.opacity(0.08)))
    }
}

struct CalcKeyButton: View {
    let def: CalcKeyDef
    var highlighted = false
    var pulsing = false
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            ZStack {
                RoundedRectangle(cornerRadius: 13, style: .continuous)
                    .fill(background)
                if pulsing {
                    RoundedRectangle(cornerRadius: 13, style: .continuous)
                        .fill(Color.white.opacity(0.14))
                }
                if let icon = def.icon {
                    Image(systemName: icon)
                        .font(.system(size: 16, weight: .semibold))
                } else {
                    Text(def.label)
                        .font(labelFont)
                }
            }
            .foregroundStyle(foreground)
            .frame(maxWidth: .infinity)
            .frame(height: 40)
            .contentShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .scaleEffect(pulsing ? 0.93 : 1)
            .animation(Theme.snappy, value: pulsing)
            .animation(Theme.snappy, value: highlighted)
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.1)) { hovering = h }
        }
    }

    private var labelFont: Font {
        if def.kind.isOp || isEquals {
            return .system(size: 22, weight: .medium, design: .rounded)
        }
        return .system(size: 19, weight: .regular, design: .rounded)
    }

    private var isEquals: Bool {
        if case .equals = def.kind { return true }
        return false
    }

    private var background: Color {
        switch def.kind {
        case .digit:
            return hovering ? Theme.rowHover : Theme.row
        case .fn, .danger:
            return hovering ? Color(hex: 0x48484A) : Theme.rowHover
        case .op:
            if highlighted { return Theme.accent }
            return Theme.accent.opacity(hovering ? 0.32 : 0.2)
        case .equals:
            return Theme.accent.opacity(hovering ? 0.85 : 1)
        }
    }

    private var foreground: Color {
        switch def.kind {
        case .digit, .fn:
            return Color.white.opacity(0.94)
        case .danger:
            return Theme.red
        case .op:
            return highlighted ? Theme.onAccent : Theme.accentSoft
        case .equals:
            return Theme.onAccent
        }
    }
}

struct CalcHistoryList: View {
    @EnvironmentObject var calc: CalcStore

    var body: some View {
        VStack(spacing: 8) {
            HStack {
                Text("Riwayat")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color.white.opacity(0.85))
                Spacer()
                if !calc.history.isEmpty {
                    Button("Hapus semua") {
                        withAnimation(Theme.snappy) { calc.clearHistory() }
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Theme.red)
                }
            }
            if calc.history.isEmpty {
                VStack(spacing: 6) {
                    Image(systemName: "clock")
                        .font(.system(size: 22, weight: .medium))
                        .foregroundStyle(Theme.sub)
                    Text("Belum ada hitungan")
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.sub)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView(.vertical, showsIndicators: false) {
                    LazyVStack(spacing: 4) {
                        ForEach(calc.history) { e in
                            CalcHistoryRow(entry: e) { calc.use(e) }
                        }
                    }
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Theme.row))
    }
}

struct CalcHistoryRow: View {
    let entry: CalcEntry
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            VStack(alignment: .trailing, spacing: 2) {
                Text(entry.expr)
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Theme.sub)
                    .lineLimit(1)
                    .truncationMode(.head)
                HStack(spacing: 6) {
                    if let note = entry.note {
                        Text(note)
                            .font(.system(size: 11.5, weight: .semibold).monospacedDigit())
                            .foregroundStyle(Theme.accentSoft)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 4)
                    Text(IDFormat.string(entry.value))
                        .font(.system(size: 17, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(Color.white)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .frame(maxWidth: .infinity, alignment: .trailing)
            .background(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(hovering ? Theme.rowHover : Color.clear)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.1)) { hovering = h }
        }
        .help("Pakai hasil ini")
    }
}
