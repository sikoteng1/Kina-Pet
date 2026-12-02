import SwiftUI
import WebKit

// MARK: - Controller (satu WKWebView yang hidup terus, jadi musik tetap jalan)

@MainActor
final class YouTubeController: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
    @Published private(set) var isPlaying = false
    @Published private(set) var hasMedia = false
    @Published private(set) var title = ""
    @Published private(set) var artist = ""
    @Published private(set) var artworkURL: URL?
    @Published private(set) var currentTime: Double = 0
    @Published private(set) var duration: Double = 0
    @Published private(set) var canGoBack = false
    @Published private(set) var isLoading = false
    @Published var mobileLayout: Bool = Prefs.bool("yt.mobile", true) {
        didSet {
            Prefs.d.set(mobileLayout, forKey: "yt.mobile")
            if let w = webViewIfLoaded {
                w.customUserAgent = mobileLayout ? Self.mobileUA : Self.desktopUA
                w.load(URLRequest(url: homeURL))
            }
        }
    }

    private var webViewIfLoaded: WKWebView?

    static let mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1"
    static let desktopUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"

    var homeURL: URL {
        URL(string: mobileLayout ? "https://m.youtube.com" : "https://www.youtube.com")!
    }

    /// WebView dibuat saat pertama kali tab YouTube dibuka (hemat RAM).
    var webView: WKWebView {
        if let w = webViewIfLoaded { return w }
        let w = makeWebView()
        webViewIfLoaded = w
        w.load(URLRequest(url: homeURL))
        return w
    }

    private func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .default()
        config.preferences.isElementFullscreenEnabled = true
        let ucc = WKUserContentController()
        ucc.addUserScript(WKUserScript(source: Self.bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        ucc.add(self, name: "kaca")
        config.userContentController = ucc

        let w = WKWebView(frame: NSRect(x: 0, y: 0, width: 360, height: 420), configuration: config)
        w.customUserAgent = mobileLayout ? Self.mobileUA : Self.desktopUA
        w.navigationDelegate = self
        w.allowsBackForwardNavigationGestures = true
        w.allowsMagnification = true
        return w
    }

    // Skrip: (1) cegah YouTube berhenti saat panel disembunyikan,
    //        (2) kirim status, judul, artis, cover & posisi waktu ke app.
    private static let bridgeJS = """
    (function(){
      try {
        Object.defineProperty(document, 'hidden', { get: function(){ return false; }, configurable: true });
        Object.defineProperty(document, 'visibilityState', { get: function(){ return 'visible'; }, configurable: true });
        Object.defineProperty(document, 'webkitVisibilityState', { get: function(){ return 'visible'; }, configurable: true });
      } catch (e) {}
      window.addEventListener('visibilitychange', function(e){ e.stopImmediatePropagation(); }, true);
      function art(){
        try {
          var m = navigator.mediaSession && navigator.mediaSession.metadata;
          if (m && m.artwork && m.artwork.length) { return m.artwork[m.artwork.length - 1].src; }
        } catch (e) {}
        try {
          var id = new URL(location.href).searchParams.get('v');
          if (id) { return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg'; }
        } catch (e) {}
        return '';
      }
      function post(){
        var v = document.querySelector('video');
        var playing = !!(v && !v.paused && !v.ended && v.readyState > 1);
        var has = !!(v && (v.currentSrc || v.src) && v.duration > 0);
        var m = null;
        try { m = navigator.mediaSession && navigator.mediaSession.metadata; } catch (e) {}
        try {
          window.webkit.messageHandlers.kaca.postMessage({
            playing: playing, has: has,
            title: (m && m.title) || document.title || '',
            artist: (m && m.artist) || '',
            art: art(),
            time: v ? (v.currentTime || 0) : 0,
            duration: v && isFinite(v.duration) ? v.duration : 0
          });
        } catch (e) {}
      }
      ['play','playing','pause','ended','emptied','loadedmetadata','durationchange','seeked'].forEach(function(n){
        document.addEventListener(n, post, true);
      });
      var last = '';
      setInterval(function(){
        var v = document.querySelector('video');
        if ((v && !v.paused) || document.title !== last) { last = document.title; post(); }
      }, 1000);
    })();
    """

    // MARK: WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dict = message.body as? [String: Any] else { return }
        let playing = dict["playing"] as? Bool ?? false
        let has = dict["has"] as? Bool ?? false
        var t = dict["title"] as? String ?? ""
        t = t.replacingOccurrences(of: " - YouTube", with: "")
        if t == "YouTube" { t = "" }
        let a = dict["artist"] as? String ?? ""
        let artURL = (dict["art"] as? String).flatMap { $0.isEmpty ? nil : URL(string: $0) }
        let time = (dict["time"] as? NSNumber)?.doubleValue ?? 0
        let dur = (dict["duration"] as? NSNumber)?.doubleValue ?? 0
        if playing != isPlaying { isPlaying = playing }
        if has != hasMedia { hasMedia = has }
        if t != title { title = t }
        if a != artist { artist = a }
        if artURL != artworkURL { artworkURL = artURL }
        if abs(time - currentTime) > 0.25 { currentTime = time }
        if abs(dur - duration) > 0.5 { duration = dur }
    }

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        isLoading = true
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isLoading = false
        canGoBack = webView.canGoBack
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        isLoading = false
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        canGoBack = webView.canGoBack
    }

    // MARK: Kontrol

    func search(_ query: String) {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        if let url = Self.youtubeURL(from: q, mobile: mobileLayout) {
            webView.load(URLRequest(url: url))
            return
        }
        var comps = URLComponents(string: mobileLayout ? "https://m.youtube.com/results" : "https://www.youtube.com/results")!
        comps.queryItems = [URLQueryItem(name: "search_query", value: q)]
        if let url = comps.url { webView.load(URLRequest(url: url)) }
    }

    /// Kenali link YouTube (watch, youtu.be, shorts, playlist).
    static func youtubeURL(from text: String, mobile: Bool) -> URL? {
        guard let url = URL(string: text), let host = url.host?.lowercased() else { return nil }
        let base = mobile ? "https://m.youtube.com" : "https://www.youtube.com"
        if host.hasSuffix("youtu.be") {
            let id = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            return id.isEmpty ? nil : URL(string: "\(base)/watch?v=\(id)")
        }
        if host.contains("youtube.com") {
            var comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
            comps?.host = mobile ? "m.youtube.com" : "www.youtube.com"
            comps?.scheme = "https"
            return comps?.url
        }
        return nil
    }

    func pasteLink() -> Bool {
        guard let s = NSPasteboard.general.string(forType: .string),
              let url = Self.youtubeURL(from: s.trimmingCharacters(in: .whitespacesAndNewlines), mobile: mobileLayout) else { return false }
        webView.load(URLRequest(url: url))
        return true
    }

    func goHome() { webView.load(URLRequest(url: homeURL)) }
    func goBack() { if webView.canGoBack { webView.goBack() } }
    func reload() { webView.reload() }

    func togglePlay() {
        guard let w = webViewIfLoaded else { return }
        w.evaluateJavaScript("(function(){var v=document.querySelector('video'); if(!v){return false;} if(v.paused){v.play();}else{v.pause();} return true;})()", completionHandler: nil)
    }

    func pause() {
        webViewIfLoaded?.evaluateJavaScript("document.querySelectorAll('video').forEach(function(v){v.pause();});", completionHandler: nil)
    }

    func seekTo(_ seconds: Double) {
        currentTime = seconds
        webViewIfLoaded?.evaluateJavaScript("(function(){var v=document.querySelector('video'); if(v){v.currentTime=\(max(0, seconds));}})()", completionHandler: nil)
    }

    func seek(_ seconds: Double) {
        webViewIfLoaded?.evaluateJavaScript("(function(){var v=document.querySelector('video'); if(v){v.currentTime=Math.max(0,v.currentTime+(\(seconds)));}})()", completionHandler: nil)
    }

    func next() {
        let js = "(function(){var b=document.querySelector('.ytp-next-button')||document.querySelector('button[aria-label*=\"Next\"]')||document.querySelector('button[aria-label*=\"Berikutnya\"]'); if(b){b.click();}})()"
        webViewIfLoaded?.evaluateJavaScript(js, completionHandler: nil)
    }
}

// MARK: - Host NSView (WKWebView dipindah-pindah tanpa dibuat ulang)

/// Wadah WKWebView: menolak klik saat halamannya tidak tampil.
final class WebHostView: NSView {
    var acceptsClicks = true

    override func hitTest(_ point: NSPoint) -> NSView? {
        acceptsClicks ? super.hitTest(point) : nil
    }
}

struct YouTubeWebView: NSViewRepresentable {
    let controller: YouTubeController
    var active = true

    func makeNSView(context: Context) -> WebHostView {
        let container = WebHostView()
        container.wantsLayer = true
        container.acceptsClicks = active
        attach(to: container)
        return container
    }

    func updateNSView(_ nsView: WebHostView, context: Context) {
        nsView.acceptsClicks = active
        if controller.webView.superview !== nsView { attach(to: nsView) }
    }

    @MainActor private func attach(to container: NSView) {
        let w = controller.webView
        w.removeFromSuperview()
        w.frame = container.bounds
        w.autoresizingMask = [.width, .height]
        container.addSubview(w)
    }
}

// MARK: - Halaman Musik

struct MusicPage: View {
    @EnvironmentObject var yt: YouTubeController
    @EnvironmentObject var hub: HubState
    @EnvironmentObject var ambient: AmbientStore

    var body: some View {
        if hub.expanded.contains(.music) {
            ExpandedMusic()
        } else {
            CompactMusic()
        }
    }
}

private struct CompactMusic: View {
    @EnvironmentObject var yt: YouTubeController
    @EnvironmentObject var hub: HubState
    @EnvironmentObject var ambient: AmbientStore

    var body: some View {
        VStack(spacing: 12) {
            HStack(alignment: .top, spacing: 14) {
                ArtworkView(url: yt.artworkURL, size: 66)
                VStack(alignment: .leading, spacing: 4) {
                    Text(titleText)
                        .font(.system(size: 17, weight: .semibold))
                        .lineLimit(2)
                    Text(subtitleText)
                        .font(.system(size: 13))
                        .foregroundStyle(Theme.sub)
                        .lineLimit(1)
                }
                .padding(.top, 6)
                Spacer(minLength: 4)
                Button {
                    hub.toggleExpanded(.music)
                } label: {
                    Image(systemName: "play.rectangle.fill")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(width: 38, height: 38)
                        .background(Circle().fill(Theme.accent))
                        .shadow(color: Theme.accent.opacity(0.45), radius: 8, x: 0, y: 3)
                }
                .buttonStyle(PressableStyle())
                .help("Buka YouTube")
            }
            ScrubBar(current: yt.currentTime, duration: yt.duration) { yt.seekTo($0) }
                .opacity(yt.hasMedia ? 1 : 0.4)
            TransportControls()
        }
    }

    private var titleText: String {
        if yt.hasMedia { return yt.title.isEmpty ? "YouTube" : yt.title }
        if let k = ambient.current { return k.label }
        return "Belum ada musik"
    }

    private var subtitleText: String {
        if yt.hasMedia { return yt.artist.isEmpty ? "YouTube" : yt.artist }
        if ambient.current != nil { return "Suara ambient sedang diputar" }
        return "Tekan tombol biru untuk buka YouTube"
    }
}

private struct ExpandedMusic: View {
    @EnvironmentObject var yt: YouTubeController
    @State private var query = ""
    @State private var pasteFailed = false
    @Environment(\.isActivePage) private var isActive

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                CircleButton(icon: "chevron.left", size: 30, help: "Kembali") { yt.goBack() }
                    .opacity(yt.canGoBack ? 1 : 0.4)
                InputField(placeholder: pasteFailed ? "Clipboard bukan link YouTube" : "Cari lagu atau tempel link…",
                           text: $query, icon: "magnifyingglass") {
                    yt.search(query)
                }
                CircleButton(icon: "doc.on.clipboard", size: 30, help: "Putar link dari clipboard") {
                    let ok = yt.pasteLink()
                    withAnimation(Theme.snappy) { pasteFailed = !ok }
                    if !ok { after(2) { withAnimation(Theme.snappy) { pasteFailed = false } } }
                }
                ExpandButton()
            }

            ZStack(alignment: .topTrailing) {
                YouTubeWebView(controller: yt, active: isActive)
                if yt.isLoading {
                    ProgressView()
                        .controlSize(.small)
                        .padding(8)
                        .allowsHitTesting(false)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .onHover { h in SwipeGate.shared.blocked = h }

            HStack(spacing: 10) {
                ArtworkView(url: yt.artworkURL, size: 38)
                VStack(alignment: .leading, spacing: 1) {
                    Text(yt.title.isEmpty ? "Belum ada yang diputar" : yt.title)
                        .font(.system(size: 12.5, weight: .semibold))
                        .lineLimit(1)
                    Text(yt.artist.isEmpty ? "Tetap diputar walau panel ditutup" : yt.artist)
                        .font(.system(size: 11))
                        .foregroundStyle(Theme.sub)
                        .lineLimit(1)
                }
                Spacer(minLength: 4)
                MiniTransport()
            }
        }
    }
}

struct ArtworkView: View {
    let url: URL?
    let size: CGFloat

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.22, style: .continuous)
                .fill(LinearGradient(colors: [Color(hex: 0x3A3A3C), Color(hex: 0x2C2C2E)], startPoint: .top, endPoint: .bottom))
            Image(systemName: "music.note")
                .font(.system(size: size * 0.34, weight: .semibold))
                .foregroundStyle(Theme.sub)
            if let url {
                AsyncImage(url: url) { phase in
                    if let img = phase.image {
                        img.resizable().scaledToFill()
                    } else {
                        Color.clear
                    }
                }
                .transition(.opacity)
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.22, style: .continuous))
        .animation(Theme.soft, value: url)
    }
}

struct ScrubBar: View {
    let current: Double
    let duration: Double
    let onSeek: (Double) -> Void
    @State private var dragValue: Double?
    @State private var hovering = false

    var body: some View {
        HStack(spacing: 10) {
            Text(fmt(dragValue ?? current))
                .font(.system(size: 12.5).monospacedDigit())
                .foregroundStyle(Color.white.opacity(0.85))
            GeometryReader { g in
                let frac = duration > 0 ? min(max((dragValue ?? current) / duration, 0), 1) : 0
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Color.white.opacity(0.18))
                        .frame(height: 4)
                    Capsule()
                        .fill(Color.white)
                        .frame(width: max(0, g.size.width * frac), height: 4)
                        .animation(dragValue == nil ? .linear(duration: 1) : nil, value: frac)
                    Circle()
                        .fill(Color.white)
                        .frame(width: 11, height: 11)
                        .offset(x: g.size.width * frac - 5.5)
                        .opacity(hovering || dragValue != nil ? 1 : 0)
                }
                .frame(height: g.size.height)
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { v in
                            guard duration > 0, g.size.width > 0 else { return }
                            dragValue = min(max(v.location.x / g.size.width, 0), 1) * duration
                        }
                        .onEnded { _ in
                            if let d = dragValue { onSeek(d) }
                            dragValue = nil
                        }
                )
            }
            .frame(height: 14)
            .onHover { h in
                withAnimation(.easeOut(duration: 0.12)) { hovering = h }
            }
            Text(fmt(duration))
                .font(.system(size: 12.5).monospacedDigit())
                .foregroundStyle(Color.white.opacity(0.85))
        }
    }

    private func fmt(_ s: Double) -> String {
        guard s.isFinite, s > 0 else { return "00.00" }
        let t = Int(s)
        if t >= 3600 { return String(format: "%d.%02d.%02d", t / 3600, (t % 3600) / 60, t % 60) }
        return String(format: "%02d.%02d", t / 60, t % 60)
    }
}

private struct TransportControls: View {
    @EnvironmentObject var yt: YouTubeController
    @EnvironmentObject var hub: HubState

    var body: some View {
        HStack(spacing: 34) {
            TransportButton(icon: "backward.fill", size: 20) { yt.seek(-10) }
            TransportButton(icon: yt.isPlaying ? "pause.fill" : "play.fill", size: 28) {
                if yt.hasMedia { yt.togglePlay() } else { hub.toggleExpanded(.music) }
            }
            TransportButton(icon: "forward.fill", size: 20) { yt.seek(10) }
        }
        .frame(maxWidth: .infinity)
    }
}

private struct MiniTransport: View {
    @EnvironmentObject var yt: YouTubeController

    var body: some View {
        HStack(spacing: 14) {
            TransportButton(icon: "backward.fill", size: 14) { yt.seek(-10) }
            TransportButton(icon: yt.isPlaying ? "pause.fill" : "play.fill", size: 19) { yt.togglePlay() }
            TransportButton(icon: "forward.fill", size: 14) { yt.seek(10) }
        }
    }
}

private struct TransportButton: View {
    let icon: String
    let size: CGFloat
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: size, weight: .bold))
                .foregroundStyle(Color.white.opacity(hovering ? 1 : 0.92))
                .frame(width: size * 1.7, height: size * 1.5)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .onHover { h in
            withAnimation(.easeOut(duration: 0.12)) { hovering = h }
        }
    }
}
