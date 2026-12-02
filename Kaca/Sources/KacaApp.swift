import SwiftUI
import AppKit
import Combine
import Carbon
import ServiceManagement
import UserNotifications

@main
struct KacaApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        Settings { EmptyView() }
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, UNUserNotificationCenterDelegate {
    // Data
    private var hub: HubState!
    private var actions: AppActions!
    private var todos: TodoStore!
    private var notes: NotesStore!
    private var calendar: CalendarStore!
    private var youtube: YouTubeController!
    private var pomodoro: PomodoroStore!
    private var ambient: AmbientStore!
    private var system: SystemMonitor!
    private var weather: WeatherStore!
    private var shelf: ShelfStore!
    private var calc: CalcStore!
    private var fx: FXStore!

    // Jendela
    private var mascotWindow: MascotWindow!
    private var mascotView: MascotView!
    private var hubPanel: HubPanel!
    private var statusItem: NSStatusItem!

    private var bag = Set<AnyCancellable>()
    private var mascotBag = Set<AnyCancellable>()
    private var closeTask: Task<Void, Never>?
    private var shrinkTask: Task<Void, Never>?
    private var hubTop: CGFloat = 0
    private var hubBottom: CGFloat = 0
    private var hubX: CGFloat = 0
    private var scrollMonitor: Any?
    private var keyMonitor: Any?
    private let genie = GenieAnimator()
    private var isClosing = false
    private var swipeAccum: CGFloat = 0
    private var swipeFired = false

    // MARK: - Launch

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        if Bundle.main.bundleURL.pathExtension == "app" {
            UNUserNotificationCenter.current().delegate = self
        }

        hub = HubState()
        actions = AppActions()
        todos = TodoStore()
        notes = NotesStore()
        calendar = CalendarStore()
        youtube = YouTubeController()
        pomodoro = PomodoroStore()
        ambient = AmbientStore()
        system = SystemMonitor()
        weather = WeatherStore()
        shelf = ShelfStore()
        calc = CalcStore()
        fx = FXStore()
        calc.fx = fx

        setupActions()
        setupHub()
        setupMascot()
        setupStatusItem()
        setupHotKey()
        bindMascot()
        bindHubSize()

        if !actions.mascotVisible { mascotWindow.orderOut(nil) }

        // Sapaan pertama
        after(0.6) { [weak self] in
            guard let self, self.actions.mascotVisible else { return }
            self.mascotView.celebrate()
            self.mascotView.flashBadge("Hai! Klik aku", seconds: 4)
        }
        weather.refreshIfNeeded()
    }

    func applicationWillTerminate(_ notification: Notification) {
        todos?.saveNow()
        notes?.saveNow()
        calc?.saveNow()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openHub()
        return false
    }

    // MARK: - Setup

    private func setupActions() {
        actions.close = { [weak self] in self?.closeHub() }
        actions.quit = { NSApp.terminate(nil) }
        actions.setMascotVisible = { [weak self] v in self?.setMascotVisible(v) }
        actions.setMascotScale = { [weak self] s in self?.setMascotScale(s) }
        actions.setLaunchAtLogin = { on in
            do {
                if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
            } catch {
                NSLog("Kaca login item: %@", error.localizedDescription)
            }
            return SMAppService.mainApp.status == .enabled
        }
        actions.launchAtLoginEnabled = { SMAppService.mainApp.status == .enabled }
        actions.setWidgetColor = { [weak self] hex in
            guard let self else { return }
            AccentBox.shared.setWidget(hex)
            self.actions.widgetHex = hex
            withAnimation(Theme.soft) { self.actions.themeVersion += 1 }
        }
        actions.setRobotColor = { [weak self] hex in
            guard let self else { return }
            AccentBox.shared.setRobot(hex)
            self.actions.robotHex = hex
            self.mascotView.setColor(NSColor(hex: hex))
        }

        pomodoro.onComplete = { [weak self] finished in
            guard let self else { return }
            self.mascotView.celebrate()
            self.mascotView.flashBadge(finished == .focus ? "Istirahat dulu!" : "Ayo fokus!", seconds: 5,
                                       tint: finished == .focus ? NSColor(hex: 0x0A84FF) : NSColor(hex: 0xFF453A))
        }
    }

    private func setupHub() {
        let size = HubMetrics.panelSize(cardHeight: hub.cardHeight)
        hubPanel = HubPanel(contentRect: NSRect(origin: .zero, size: size))
        hubPanel.delegate = self
        hubPanel.onEscape = { [weak self] in self?.closeHub() }

        let root = HubRootView()
            .environmentObject(hub)
            .environmentObject(actions)
            .environmentObject(todos)
            .environmentObject(notes)
            .environmentObject(calendar)
            .environmentObject(youtube)
            .environmentObject(pomodoro)
            .environmentObject(ambient)
            .environmentObject(system)
            .environmentObject(weather)
            .environmentObject(shelf)
            .environmentObject(calc)
            .environmentObject(fx)

        hubPanel.appearance = NSAppearance(named: .darkAqua)
        let host = NSHostingView(rootView: root.environment(\.colorScheme, .dark))
        // jangan hitung ukuran ideal seluruh isi setiap ada perubahan (mahal & bikin patah-patah)
        host.sizingOptions = []
        host.frame = NSRect(origin: .zero, size: size)
        host.autoresizingMask = [.width, .height]
        host.wantsLayer = true
        host.layer?.backgroundColor = NSColor.clear.cgColor
        hubPanel.contentView = host
    }

    private func setupMascot() {
        let scale = CGFloat(actions.mascotScale)
        let size = CGSize(width: MascotView.baseSize.width * scale, height: MascotView.baseSize.height * scale)
        let origin = savedMascotOrigin(size: size)
        mascotWindow = MascotWindow(contentRect: NSRect(origin: origin, size: size))
        let v = MascotView(frame: NSRect(origin: .zero, size: size), scale: scale)
        v.onClick = { [weak self] in self?.toggleHub() }
        v.onDrag = { [weak self] in
            guard let self, self.hub.isOpen else { return }
            self.positionHub()
        }
        v.onDragEnd = { [weak self] in self?.settleMascot() }
        v.onRightClick = { [weak self] event in self?.showMascotMenu(event) }
        mascotWindow.contentView = v
        mascotView = v
        mascotWindow.orderFrontRegardless()
    }

    private func setupStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let b = statusItem.button {
            let img = NSImage(systemSymbolName: "eyeglasses", accessibilityDescription: "Kaca")
            img?.isTemplate = true
            b.image = img
            b.target = self
            b.action = #selector(statusClicked(_:))
            b.sendAction(on: [.leftMouseUp, .rightMouseUp])
            b.toolTip = "Kaca — klik untuk buka, klik kanan untuk menu"
        }
    }

    private func setupHotKey() {
        HotKeyCenter.shared.register(id: 1,
                                     keyCode: UInt32(kVK_ANSI_K),
                                     modifiers: UInt32(controlKey | optionKey)) { [weak self] in
            self?.toggleHub()
        }
    }

    private func bindMascot() {
        pomodoro.$remaining
            .combineLatest(pomodoro.$isRunning, pomodoro.$mode)
            .receive(on: RunLoop.main)
            .sink { [weak self] remaining, running, mode in
                guard let self else { return }
                let total = self.pomodoro.duration(mode)
                if running {
                    let t = String(format: "%02d:%02d", remaining / 60, remaining % 60)
                    self.mascotView.setBadge(t, tint: mode.nsTint)
                } else if remaining < total {
                    let t = String(format: "%02d:%02d", remaining / 60, remaining % 60)
                    self.mascotView.setBadge("jeda " + t)
                } else {
                    self.mascotView.setBadge(nil)
                }
            }
            .store(in: &mascotBag)

        pomodoro.$remaining
            .combineLatest(pomodoro.$isRunning, pomodoro.$mode)
            .receive(on: RunLoop.main)
            .sink { [weak self] remaining, running, mode in
                guard let self else { return }
                let total = max(1, self.pomodoro.duration(mode))
                if running || remaining < total {
                    self.mascotView.setProgress(Double(remaining) / Double(total), color: mode.nsTint)
                } else {
                    self.mascotView.setProgress(nil, color: mode.nsTint)
                }
            }
            .store(in: &mascotBag)

        youtube.$isPlaying
            .combineLatest(ambient.$current)
            .receive(on: RunLoop.main)
            .sink { [weak self] playing, amb in
                self?.mascotView.setMusic(playing || amb != nil)
            }
            .store(in: &mascotBag)
    }

    /// Tinggi kartu berubah per halaman → jendela ikut menyesuaikan
    /// (membesar duluan, mengecil setelah animasi) supaya area transparan tidak menghalangi klik.
    private func bindHubSize() {
        hub.$tab
            .combineLatest(hub.$expanded)
            .dropFirst()
            .sink { [weak self] tab, expanded in
                guard let self else { return }
                let card = HubMetrics.cardHeight(for: tab, expanded: expanded.contains(tab))
                self.resizeHub(to: HubMetrics.panelSize(cardHeight: card).height)
            }
            .store(in: &bag)

        // Pembacaan CPU/RAM hanya saat halaman Sistem tampil
        hub.$isOpen
            .combineLatest(hub.$tab)
            .sink { [weak self] open, tab in
                self?.system.active = open && tab == .system
                // kurs hanya diambil saat halaman Kalkulator tampil
                self?.fx.active = open && tab == .calc
            }
            .store(in: &bag)

        // Pindah halaman → lepas fokus ketik supaya ketikan tidak masuk ke halaman tersembunyi
        hub.$tab
            .dropFirst()
            .removeDuplicates()
            .sink { [weak self] _ in
                _ = self?.hubPanel.makeFirstResponder(nil)
            }
            .store(in: &bag)

        // Swipe 2 jari di trackpad untuk pindah halaman
        scrollMonitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] event in
            guard let self else { return event }
            return self.handleSwipe(event)
        }

        // Ketik angka langsung di halaman Kalkulator
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self else { return event }
            return self.handleCalcKey(event)
        }
    }

    private func handleCalcKey(_ e: NSEvent) -> NSEvent? {
        guard hub.isOpen, hub.tab == .calc, e.window === hubPanel else { return e }
        // sedang mengetik di kolom teks → biarkan
        if hubPanel.firstResponder is NSText { return e }
        let mods = e.modifierFlags.intersection([.command, .control, .option])
        if mods == [.command] {
            switch (e.charactersIgnoringModifiers ?? "").lowercased() {
            case "c":
                calc.copyBest()
                return nil
            case "v":
                calc.paste()
                return nil
            default:
                return e
            }
        }
        if !mods.isEmpty { return e }
        return calc.handleKey(chars: e.characters ?? "", keyCode: e.keyCode) ? nil : e
    }

    private func handleSwipe(_ e: NSEvent) -> NSEvent? {
        guard e.window === hubPanel, hub.isOpen, e.hasPreciseScrollingDeltas else { return e }
        if e.phase == .began || e.phase == .mayBegin {
            swipeAccum = 0
            swipeFired = false
        }
        if !e.momentumPhase.isEmpty {
            return swipeFired ? nil : e
        }
        if SwipeGate.shared.blocked { return e }
        let dx = e.scrollingDeltaX
        let dy = e.scrollingDeltaY
        let horizontal = abs(dx) > abs(dy) * 1.4
        if horizontal || swipeAccum != 0 {
            swipeAccum += dx
        }
        if !swipeFired && abs(swipeAccum) > 60 {
            swipeFired = true
            hub.step(swipeAccum > 0 ? -1 : 1)
        }
        if e.phase == .ended || e.phase == .cancelled {
            swipeAccum = 0
        }
        return (horizontal || swipeFired) ? nil : e
    }

    private func resizeHub(to height: CGFloat) {
        shrinkTask?.cancel()
        if height >= hubPanel.frame.height {
            // diperbesar di giliran berikutnya supaya tidak dua kali layout dalam satu frame
            shrinkTask = Task { @MainActor [weak self] in
                await Task.yield()
                self?.applyHubFrame(height: height)
            }
        } else {
            shrinkTask = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 650_000_000)
                guard let self, !Task.isCancelled else { return }
                self.applyHubFrame(height: height)
            }
        }
    }

    private func applyHubFrame(height: CGFloat) {
        let w = HubMetrics.panelSize(cardHeight: 0).width
        let y = hub.growsUp ? hubBottom : hubTop - height
        let frame = NSRect(x: hubX, y: y, width: w, height: height)
        if hubPanel.frame != frame {
            hubPanel.setFrame(frame, display: false)
        }
    }

    // MARK: - Panel

    @objc private func statusClicked(_ sender: Any?) {
        if NSApp.currentEvent?.type == .rightMouseUp {
            showStatusMenu()
        } else {
            toggleHub()
        }
    }

    func toggleHub() {
        if isClosing { return }
        hub.isOpen ? closeHub() : openHub()
    }

    /// Efek genie dipakai kalau robot terlihat & pengguna tidak memilih "kurangi gerakan".
    private var genieEnabled: Bool {
        Prefs.bool("anim.genie", true)
            && mascotWindow.isVisible
            && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
    }

    /// Titik di badan robot tempat panel "tersedot".
    private func genieTarget() -> NSRect {
        let mf = mascotWindow.frame
        let s = CGFloat(actions.mascotScale)
        let cy = mf.minY + 66 * s
        return NSRect(x: mf.midX - 1, y: cy - 14 * s, width: 2, height: 28 * s)
    }

    /// Snapshot isi panel untuk efek genie. nil kalau gagal tergambar.
    private func snapshotHub() -> CGImage? {
        guard let view = hubPanel.contentView else { return nil }
        view.layoutSubtreeIfNeeded()
        let b = view.bounds
        guard b.width > 0, b.height > 0, let rep = view.bitmapImageRepForCachingDisplay(in: b) else { return nil }
        view.cacheDisplay(in: b, to: rep)
        if let c = rep.colorAt(x: rep.pixelsWide / 2, y: rep.pixelsHigh / 2), c.alphaComponent < 0.5 {
            return nil
        }
        return rep.cgImage
    }

    func openHub() {
        closeTask?.cancel()
        genie.cancel()
        isClosing = false
        positionHub()
        let useGenie = genieEnabled
        hubPanel.alphaValue = useGenie ? 0 : 1
        if !hubPanel.isVisible {
            hubPanel.orderFrontRegardless()
        }
        hubPanel.makeKey()
        if mascotWindow.isVisible {
            mascotView.setOpen(true, toRight: hub.opensToRight)
        }

        guard useGenie else {
            withAnimation(Theme.spring) { hub.isOpen = true }
            return
        }

        // Siapkan tampilan akhir secara tak terlihat, potret, lalu "keluarkan" dari robot.
        var noAnim = Transaction()
        noAnim.disablesAnimations = true
        withTransaction(noAnim) { hub.isOpen = true }
        mascotView.squish()
        after(0.035) { [weak self] in
            guard let self, self.hub.isOpen else { return }
            guard let img = self.snapshotHub() else {
                NSAnimationContext.runAnimationGroup { ctx in
                    ctx.duration = 0.18
                    self.hubPanel.animator().alphaValue = 1
                }
                return
            }
            self.genie.run(image: img,
                           rect: self.hubPanel.frame,
                           target: self.genieTarget(),
                           panelOnRight: self.hub.opensToRight,
                           direction: .open,
                           duration: 0.46,
                           scale: self.hubPanel.backingScaleFactor) { [weak self] in
                self?.hubPanel.alphaValue = 1
            }
        }
    }

    func closeHub() {
        guard hub.isOpen, !isClosing else { return }
        closeTask?.cancel()
        mascotView.setOpen(false, toRight: hub.opensToRight)

        if genieEnabled, let img = snapshotHub() {
            isClosing = true
            genie.run(image: img,
                      rect: hubPanel.frame,
                      target: genieTarget(),
                      panelOnRight: hub.opensToRight,
                      direction: .close,
                      duration: 0.42,
                      scale: hubPanel.backingScaleFactor) { [weak self] in
                self?.mascotView.squish()
            }
            // panel asli disembunyikan setelah overlay genie tampil (tanpa kedip)
            after(0.03) { [weak self] in
                guard let self else { return }
                self.hubPanel.alphaValue = 0
                var noAnim = Transaction()
                noAnim.disablesAnimations = true
                withTransaction(noAnim) { self.hub.isOpen = false }
                self.isClosing = false
            }
            closeTask = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 480_000_000)
                guard let self, !Task.isCancelled, !self.hub.isOpen else { return }
                self.hubPanel.orderOut(nil)
                self.hubPanel.alphaValue = 1
            }
            return
        }

        withAnimation(.easeIn(duration: 0.16)) {
            hub.isOpen = false
        }
        closeTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 220_000_000)
            guard let self, !Task.isCancelled, !self.hub.isOpen else { return }
            self.hubPanel.orderOut(nil)
        }
    }

    /// Letakkan panel di samping robot (kanan jika muat, kalau tidak di kiri).
    /// Robot di bawah layar → kartu menempel di bawah & tumbuh ke atas; robot di atas → sebaliknya.
    /// Tepi yang menempel dikunci supaya kartu tidak "loncat" saat tinggi halaman berubah.
    func positionHub() {
        let m = HubMetrics.margin
        let w = HubMetrics.panelSize(cardHeight: 0).width
        let maxH = HubMetrics.maxCardHeight + m * 2
        guard let screen = (mascotWindow.isVisible ? mascotWindow.screen : nil) ?? NSScreen.main else { return }
        let vf = screen.visibleFrame
        let s = CGFloat(actions.mascotScale)
        var x: CGFloat
        var toRight = true
        var up = false

        if mascotWindow.isVisible {
            let mf = mascotWindow.frame
            x = mf.maxX - m + 4
            if x + w - m > vf.maxX - 6 {
                toRight = false
                x = mf.minX - w + m - 4
            }
            up = mf.midY < vf.midY
            if up {
                // dasar kartu sejajar kaki robot
                hubBottom = mf.minY + 22 * s - m
            } else {
                hubTop = mf.maxY + m
            }
        } else {
            x = vf.maxX - w + m - 12
            hubTop = vf.maxY + m - 8
            toRight = false
        }
        x = min(max(x, vf.minX - m + 6), vf.maxX - w + m - 6)
        if up {
            hubBottom = max(hubBottom, vf.minY - m + 6)
            hubBottom = min(hubBottom, max(vf.minY - m + 6, vf.maxY + m - 6 - maxH))
        } else {
            hubTop = min(hubTop, vf.maxY + m - 6)
            hubTop = max(hubTop, min(vf.maxY + m - 6, vf.minY - m + 6 + maxH))
        }
        hubX = x
        shrinkTask?.cancel()
        if hub.opensToRight != toRight { hub.opensToRight = toRight }
        if hub.growsUp != up {
            var noAnim = Transaction()
            noAnim.disablesAnimations = true
            withTransaction(noAnim) { hub.growsUp = up }
        }
        applyHubFrame(height: HubMetrics.panelSize(cardHeight: hub.cardHeight).height)
    }

    // NSWindowDelegate: tutup otomatis saat klik di luar (kecuali disematkan)
    func windowDidResignKey(_ notification: Notification) {
        guard (notification.object as? NSWindow) === hubPanel else { return }
        after(0.08) { [weak self] in
            guard let self, self.hub.isOpen, !Prefs.bool("hub.pinned", false) else { return }
            if self.hubPanel.isKeyWindow { return }
            if let key = NSApp.keyWindow, key !== self.hubPanel { return }
            let mouse = NSEvent.mouseLocation
            if self.mascotWindow.isVisible && self.mascotWindow.frame.contains(mouse) { return }
            if let sw = self.statusItem.button?.window, sw.frame.contains(mouse) { return }
            self.closeHub()
        }
    }

    // MARK: - Karakter

    private func savedMascotOrigin(size: CGSize) -> NSPoint {
        let d = UserDefaults.standard
        let screen = NSScreen.main ?? NSScreen.screens.first
        let vf = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        if d.object(forKey: "mascot.x") != nil {
            let p = NSPoint(x: d.double(forKey: "mascot.x"), y: d.double(forKey: "mascot.y"))
            let onScreen = NSScreen.screens.contains { $0.visibleFrame.insetBy(dx: -20, dy: -20).contains(NSPoint(x: p.x + size.width / 2, y: p.y + size.height / 2)) }
            if onScreen { return p }
        }
        return NSPoint(x: vf.maxX - size.width - 28, y: vf.minY + 90)
    }

    private func settleMascot() {
        guard let screen = mascotWindow.screen ?? NSScreen.main else { return }
        let vf = screen.visibleFrame
        var f = mascotWindow.frame
        f.origin.x = min(max(f.origin.x, vf.minX + 4), vf.maxX - f.width - 4)
        f.origin.y = min(max(f.origin.y, vf.minY + 2), vf.maxY - f.height - 2)
        // magnet ke tepi kiri/kanan
        if f.minX - vf.minX < 36 { f.origin.x = vf.minX + 8 }
        if vf.maxX - f.maxX < 36 { f.origin.x = vf.maxX - f.width - 8 }

        if f.origin != mascotWindow.frame.origin {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.25
                ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
                self.mascotWindow.animator().setFrame(f, display: true)
            }
        }
        UserDefaults.standard.set(Double(f.origin.x), forKey: "mascot.x")
        UserDefaults.standard.set(Double(f.origin.y), forKey: "mascot.y")
        after(0.27) { [weak self] in
            guard let self, self.hub.isOpen else { return }
            self.positionHub()
            self.mascotView.setOpen(true, toRight: self.hub.opensToRight)
        }
    }

    private func setMascotVisible(_ visible: Bool) {
        actions.mascotVisible = visible
        Prefs.d.set(visible, forKey: "mascot.visible")
        if visible {
            mascotWindow.orderFrontRegardless()
            mascotView.celebrate()
        } else {
            mascotWindow.orderOut(nil)
        }
        if hub.isOpen { positionHub() }
    }

    private func setMascotScale(_ scale: Double) {
        actions.mascotScale = scale
        Prefs.d.set(scale, forKey: "mascot.scale")
        let old = mascotWindow.frame
        let wasVisible = mascotWindow.isVisible
        mascotWindow.orderOut(nil)
        mascotWindow.close()
        UserDefaults.standard.set(Double(old.origin.x), forKey: "mascot.x")
        UserDefaults.standard.set(Double(old.origin.y), forKey: "mascot.y")
        setupMascot()
        mascotBag.removeAll()
        bindMascot()
        if !wasVisible { mascotWindow.orderOut(nil) }
        if hub.isOpen {
            positionHub()
            mascotView.setOpen(true, toRight: hub.opensToRight)
        }
    }

    // MARK: - Menu

    private func buildMenu() -> NSMenu {
        let menu = NSMenu()
        menu.appearance = NSAppearance(named: .darkAqua)
        menu.addItem(item(hub.isOpen ? "Tutup panel" : "Buka panel", #selector(menuToggle), key: "k", mods: [.control, .option]))
        menu.addItem(.separator())
        menu.addItem(item(pomodoro.isRunning ? "Jeda Pomodoro" : "Mulai Pomodoro (\(pomodoro.timeString))", #selector(menuPomodoro)))
        if youtube.hasMedia {
            menu.addItem(item(youtube.isPlaying ? "Jeda YouTube" : "Putar YouTube", #selector(menuYouTube)))
        }
        if let k = ambient.current {
            menu.addItem(item("Hentikan suara \(k.label.lowercased())", #selector(menuStopAmbient)))
        }
        menu.addItem(.separator())
        for tab in [HubTab.tasks, .focus, .notes, .calc, .music, .shelf] {
            let it = item("Buka \(tab.title)", #selector(menuOpenTab(_:)))
            it.representedObject = tab.rawValue
            menu.addItem(it)
        }
        menu.addItem(.separator())
        menu.addItem(item(actions.mascotVisible ? "Sembunyikan karakter" : "Tampilkan karakter", #selector(menuToggleMascot)))
        menu.addItem(item("Keluar dari Kaca", #selector(menuQuit), key: "q"))
        return menu
    }

    private func item(_ title: String, _ sel: Selector, key: String = "", mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
        let it = NSMenuItem(title: title, action: sel, keyEquivalent: key)
        it.target = self
        if !key.isEmpty { it.keyEquivalentModifierMask = mods }
        return it
    }

    private func showMascotMenu(_ event: NSEvent) {
        NSMenu.popUpContextMenu(buildMenu(), with: event, for: mascotView)
    }

    private func showStatusMenu() {
        guard let b = statusItem.button else { return }
        let menu = buildMenu()
        _ = menu.popUp(positioning: nil, at: NSPoint(x: 0, y: b.bounds.height + 5), in: b)
    }

    @objc private func menuToggle() { toggleHub() }
    @objc private func menuPomodoro() { pomodoro.toggle() }
    @objc private func menuYouTube() { youtube.togglePlay() }
    @objc private func menuStopAmbient() { ambient.stop() }
    @objc private func menuToggleMascot() { setMascotVisible(!actions.mascotVisible) }
    @objc private func menuQuit() { NSApp.terminate(nil) }
    @objc private func menuOpenTab(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String, let tab = HubTab(rawValue: raw) else { return }
        if hub.isOpen {
            hub.go(to: tab)
        } else {
            hub.tab = tab
            openHub()
        }
    }

    // MARK: - Notifikasi tetap tampil walau app aktif

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}
