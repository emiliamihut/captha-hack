import Foundation

// Client Socket.IO v4 minimal, doar pe WebSocket: atat cat ii trebuie helperului.
//   0{…}             deschidere (Engine.IO); raspundem cu 40{auth}
//   2 / 3            ping de la server / pong
//   40{…} 41 44{…}   conectat, deconectat de server, refuzat la conectare
//   42[id]["ev",…]   eveniment; cu id daca cealalta parte asteapta confirmare (43id[…])
// O instanta inseamna o singura conexiune. Reconectarea o face cine o foloseste.
// Totul ruleaza pe firul principal.

enum SocketEnd {
    case serverDisconnect
    case connectError(String)
    case lost(String)
}

final class SocketClient: NSObject, URLSessionWebSocketDelegate {
    var onConnect: (() -> Void)?
    /// (nume, argumente, confirmare): confirmarea exista doar daca serverul o asteapta
    var onEvent: ((String, [Any], ((Any) -> Void)?) -> Void)?
    /// O singura data, cand conexiunea se termina altfel decat prin close().
    var onEnd: ((SocketEnd) -> Void)?

    private let url: URL
    private let auth: [String: Any]
    private var session: URLSession?
    private var task: URLSessionWebSocketTask?
    private var waiting: [Int: (Any?) -> Void] = [:]
    private var nextId = 0
    private var beat = 0 // creste la fiecare semn de viata de la server
    private var alive: TimeInterval = 50
    private var ended = false

    init?(server: URL, auth: [String: Any]) {
        guard var parts = URLComponents(url: server, resolvingAgainstBaseURL: false) else { return nil }
        parts.scheme = parts.scheme == "https" ? "wss" : "ws"
        parts.path = "/socket.io/"
        parts.query = "EIO=4&transport=websocket"
        guard let url = parts.url else { return nil }
        self.url = url
        self.auth = auth
    }

    func open() {
        let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
        let task = session.webSocketTask(with: url)
        task.maximumMessageSize = 256 * 1024
        self.session = session
        self.task = task
        task.resume()
        listen()
        watch(after: 20) // atat asteptam deschiderea
    }

    /// Inchide fara sa mai anunte nimic.
    func close() {
        guard !ended else { return }
        ended = true
        cleanup()
    }

    /// Trimite un eveniment. Cu `ack`, asteapta confirmarea serverului (nil daca nu vine la timp).
    func emit(_ event: String, _ args: [Any] = [], timeout: TimeInterval = 5, ack: ((Any?) -> Void)? = nil) {
        var id = ""
        if let ack {
            nextId += 1
            let mine = nextId
            id = String(mine)
            waiting[mine] = ack
            DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { [weak self] in
                self?.waiting.removeValue(forKey: mine)?(nil)
            }
        }
        guard let json = Self.json([event] + args) else { return }
        send("42" + id + json)
    }

    // ── intern ──────────────────────────────────────────────────────────────

    private static func json(_ value: Any) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: value) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func parse(_ text: String) -> Any? {
        guard !text.isEmpty, let data = text.data(using: .utf8) else { return nil }
        return try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
    }

    private func send(_ text: String) {
        task?.send(.string(text)) { _ in }
    }

    private func listen() {
        task?.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self, !self.ended else { return }
                switch result {
                case .failure(let error):
                    self.end(.lost(error.localizedDescription))
                case .success(let message):
                    if case .string(let text) = message { self.packet(text) }
                    self.listen()
                }
            }
        }
    }

    /// Daca pana atunci nu mai vine niciun semn de viata, conexiunea e socotita pierduta.
    private func watch(after seconds: TimeInterval) {
        beat += 1
        let mine = beat
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self, !self.ended, self.beat == mine else { return }
            self.end(.lost("serverul nu mai răspunde"))
        }
    }

    private func end(_ reason: SocketEnd) {
        guard !ended else { return }
        ended = true
        cleanup()
        onEnd?(reason)
    }

    private func cleanup() {
        task?.cancel(with: .goingAway, reason: nil)
        session?.invalidateAndCancel() // altfel sesiunea isi tine delegatul in viata
        task = nil
        session = nil
        let lost = waiting
        waiting = [:]
        for done in lost.values { done(nil) }
    }

    /// Un pachet Engine.IO.
    private func packet(_ text: String) {
        guard let kind = text.first else { return }
        let rest = String(text.dropFirst())
        switch kind {
        case "0":
            let info = Self.parse(rest) as? [String: Any]
            let interval = info?["pingInterval"] as? Double ?? 25_000
            let timeout = info?["pingTimeout"] as? Double ?? 20_000
            alive = (interval + timeout) / 1000 + 5
            watch(after: alive)
            send("40" + (Self.json(auth) ?? "{}"))
        case "2":
            send("3")
            watch(after: alive)
        case "1":
            end(.lost("închis de server"))
        case "4":
            message(rest)
        default:
            break
        }
    }

    /// Un pachet Socket.IO din spatiul implicit.
    private func message(_ text: String) {
        guard let kind = text.first else { return }
        var rest = text.dropFirst()
        let digits = rest.prefix(while: { ("0" ... "9").contains($0) })
        rest = rest.dropFirst(digits.count)
        let id = Int(digits)
        let body = Self.parse(String(rest))
        switch kind {
        case "0":
            onConnect?()
        case "1":
            end(.serverDisconnect)
        case "2":
            guard let list = body as? [Any], let name = list.first as? String else { return }
            var reply: ((Any) -> Void)? = nil
            if let id {
                reply = { [weak self] value in
                    if let json = Self.json([value]) { self?.send("43\(id)" + json) }
                }
            }
            onEvent?(name, Array(list.dropFirst()), reply)
        case "3":
            guard let id, let done = waiting.removeValue(forKey: id) else { return }
            done((body as? [Any])?.first)
        case "4":
            end(.connectError((body as? [String: Any])?["message"] as? String ?? "refuzat"))
        default:
            break
        }
    }

    // ── URLSessionWebSocketDelegate ─────────────────────────────────────────

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        end(.lost("conexiune închisă"))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        end(.lost(error?.localizedDescription ?? "conexiune închisă"))
    }
}
