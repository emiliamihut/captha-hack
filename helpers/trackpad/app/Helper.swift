import CryptoKit
import Foundation

// Miezul aplicatiei: tine playerul (trackpad-player), conexiunea cu serverul de verificare
// si legarea ceruta de pagina. Face ce face si helperul din terminal (../trackpad.js), plus
// un lucru: serverul nu vine din linia de comanda, ci de la prima pagina careia omul ii da voie.
//
// Ca si acolo, aplicatia e doar curierul: cheia dispozitivului sta in player, iar cifrele
// trec pe aici criptate. Totul ruleaza pe firul principal.

let helperApp = "esti-uman/trackpad" // la fel ca HELPER_APP din shared/local-helper.js
let enrollLabel = "esti-uman/enroll/v2" // la fel ca ENROLL_LABEL din shared/device-channel.js
let channelVersion = 2
let sealedEvents = ["probe", "device:state"]
private let loopback = ["127.0.0.1", "localhost"]

func say(_ text: String) {
    print(text)
    fflush(stdout)
}

private func base64url(_ data: Data) -> String {
    data.base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}

private func fromBase64url(_ text: String?) -> Data? {
    guard let text else { return nil }
    var plain = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while plain.count % 4 != 0 { plain += "=" }
    return Data(base64Encoded: plain)
}

/// Originea unei pagini, doar daca e scrisa exact ca o origine http(s): schema://gazda[:port].
func cleanOrigin(_ text: String?) -> String? {
    guard let text, let parts = URLComponents(string: text),
          let scheme = parts.scheme, scheme == "http" || scheme == "https",
          let host = parts.host, !host.isEmpty,
          parts.path.isEmpty, parts.query == nil, parts.fragment == nil, parts.user == nil
    else { return nil }
    let origin = "\(scheme)://\(host)" + (parts.port.map { ":\($0)" } ?? "")
    return origin == text ? origin : nil
}

final class Helper {
    // Legaturile cu omul: ferestre in aplicatie, variabile de mediu in teste.
    var onStatus: ((String) -> Void)?
    /// (originea paginii, raspuns): omul hotaraste daca pagina aceea poate folosi trackpadul
    var askApproval: ((String, @escaping (Bool) -> Void) -> Void)?
    /// (serverul, cheia dinainte a fost gresita, raspuns): cheia de inscriere, sau nil
    var askEnrollKey: ((String, Bool, @escaping (String?) -> Void) -> Void)?
    /// Ceva fara de care aplicatia nu poate merge.
    var onFatal: ((String) -> Void)?

    private let stateDir: URL
    private(set) var server: URL? // serverul de verificare ales de om
    private(set) var code: String? // codul de legare, cat timp nu e legat
    private(set) var paired = false

    private var player: Process?
    private var playerInput: FileHandle?
    private var playerOut = Data()
    private var playerLog = Data()
    private var lastComplaint = "" // ultima linie de pe stderr-ul playerului
    private var publicKey: String?

    private let local = LocalServer()
    private var client: SocketClient?
    private var greeted = false // serverul ne-a primit pe conexiunea curenta
    private var refusal: String? // de ce inchide serverul
    private var hellos = 0 // al catelea salut e cel mai nou
    private var proofWaiters: [(String?) -> Void] = [] // playerul raspunde in ordine
    private var enrollKey: String? // doar in memorie, pana la inscriere
    private var askingKey = false
    private var asking = false // o intrebare catre om e pe ecran
    private var denied: Set<String> = [] // pagini refuzate de om, pana la repornire
    private var attempt = 0 // reincercari de conectare la rand
    private var retryId = 0

    private var pending: (token: String, reply: (Int, [String: Any]) -> Void)? // legare in asteptare
    private var pendingId = 0

    init(stateDir: URL) {
        self.stateDir = stateDir
    }

    // ── Pornire ─────────────────────────────────────────────────────────────

    func start(player binary: URL, port: UInt16) {
        try? FileManager.default.createDirectory(at: stateDir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        if let saved = (try? Data(contentsOf: stateDir.appendingPathComponent("server.json")))
            .flatMap({ try? JSONSerialization.jsonObject(with: $0) }) as? [String: Any] {
            server = cleanOrigin(saved["server"] as? String).flatMap(URL.init(string:))
        }

        let process = Process()
        let input = Pipe()
        let output = Pipe()
        let errors = Pipe()
        process.executableURL = binary
        process.arguments = [stateDir.appendingPathComponent("trackpad-key.json").path]
        process.standardInput = input
        process.standardOutput = output
        process.standardError = errors
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            DispatchQueue.main.async { self?.playerWrote(data) }
        }
        errors.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            FileHandle.standardError.write(data) // in teste, tiparul playerului de proba
            DispatchQueue.main.async { self?.playerComplained(data) }
        }
        process.terminationHandler = { [weak self] _ in
            // dupa ce s-au citit ultimele linii
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self?.playerStopped() }
        }
        do {
            try process.run()
        } catch {
            onFatal?("Nu pot porni playerul de trackpad (\(error.localizedDescription)).")
            return
        }
        player = process
        playerInput = input.fileHandleForWriting

        local.handler = { [weak self] request, reply in
            guard let self else { return }
            self.handle(request, reply)
        }
        local.start(
            port: port,
            ready: { _ in },
            failed: { [weak self] _ in
                self?.onFatal?("Alt helper de trackpad rulează deja pe acest Mac. Închide-l pe acela (sau pe acesta).")
            }
        )
    }

    func stop() {
        client?.close()
        try? playerInput?.close() // playerul se opreste cand i se inchide intrarea
    }

    /// Uita serverul: urmatoarea pagina trebuie sa primeasca din nou voie.
    func forget() {
        client?.close()
        client = nil
        server = nil
        greeted = false
        paired = false
        code = nil
        enrollKey = nil
        retryId += 1
        try? FileManager.default.removeItem(at: stateDir.appendingPathComponent("server.json"))
        show("Aștept pagina de verificare")
    }

    // ── Playerul ────────────────────────────────────────────────────────────

    private func tellPlayer(_ command: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: command) else { return }
        playerInput?.write(data + Data("\n".utf8))
    }

    private static func lines(_ buffer: inout Data, _ data: Data) -> [String] {
        buffer.append(data)
        var found: [String] = []
        while let end = buffer.firstIndex(of: 0x0A) {
            if let line = String(data: buffer[buffer.startIndex ..< end], encoding: .utf8) { found.append(line) }
            buffer.removeSubrange(buffer.startIndex ... end)
        }
        return found
    }

    private func playerComplained(_ data: Data) {
        if let line = Self.lines(&playerLog, data).last { lastComplaint = line }
    }

    private func playerStopped() {
        guard player != nil else { return }
        player = nil
        onFatal?(
            lastComplaint.contains("niciun trackpad")
                ? "Mac-ul acesta nu are un trackpad care poate vibra (Force Touch)."
                : "Playerul de trackpad s-a oprit\(lastComplaint.isEmpty ? "" : " (\(lastComplaint))")."
        )
    }

    /// Playerul raspunde cu cate o linie JSON. Niciuna nu contine cifra.
    private func playerWrote(_ data: Data) {
        for line in Self.lines(&playerOut, data) {
            guard let message = line.data(using: .utf8).flatMap({ try? JSONSerialization.jsonObject(with: $0) }) as? [String: Any] else { continue }
            if message["ready"] as? Bool == true {
                publicKey = message["publicKey"] as? String
                say(message["store"] as? String == "enclave"
                    ? "Cheia trackpadului stă în Secure Enclave: nu poate fi copiată de pe acest Mac."
                    : "Cheia trackpadului stă într-un fișier (fără Secure Enclave pe acest Mac).")
                if server == nil { show("Aștept pagina de verificare") } else { connect() }
            } else if message["proof"] != nil || message["error"] != nil {
                if !proofWaiters.isEmpty { proofWaiters.removeFirst()(message["proof"] as? String) }
            } else if let state = message["state"] as? [String: Any] {
                serverState(state)
            } else if message["event"] as? String == "play" {
                show("Cifra \(message["step"] as? Int ?? 0) din \(message["of"] as? Int ?? 0): simte…")
            } else if message["event"] as? String == "end" {
                show("Proba s-a încheiat. Verdictul e în pagină.")
            }
        }
    }

    // ── Serverul de verificare ──────────────────────────────────────────────

    private var serverName: String { server?.host ?? "server" }

    private func show(_ text: String) {
        say(text)
        onStatus?(text)
    }

    private func connect() {
        guard let server, let publicKey else { return }
        client?.close()
        retryId += 1
        greeted = false
        refusal = nil
        // 127.0.0.1, nu localhost: localhost poate ajunge pe IPv6, iar serverul asculta pe IPv4
        var target = URLComponents(url: server, resolvingAgainstBaseURL: false)
        if target?.host == "localhost" { target?.host = "127.0.0.1" }
        let auth: [String: Any] = ["role": "device", "v": channelVersion, "publicKey": publicKey, "name": "Trackpad MacBook"]
        guard let url = target?.url, let socket = SocketClient(server: url, auth: auth) else { return }
        client = socket
        socket.onConnect = { [weak self] in
            self?.show("Conectat la \(server.absoluteString)")
        }
        socket.onEvent = { [weak self, weak socket] name, args, ack in
            guard let self, socket === self.client else { return }
            self.serverSaid(name, args, ack)
        }
        socket.onEnd = { [weak self, weak socket] end in
            guard let self, socket === self.client else { return }
            self.connectionEnded(end)
        }
        socket.open()
    }

    private func serverSaid(_ name: String, _ args: [Any], _ ack: ((Any) -> Void)?) {
        let first = args.first as? [String: Any] ?? [:]
        switch name {
        case "device:challenge":
            // Serverul cere dovada ca avem cheia privata. O face playerul; aici se adauga doar inscrierea.
            guard let ack, let publicKey else { return }
            hellos += 1
            let mine = hellos
            let enrolled = first["enrolled"] as? Bool ?? false
            if !enrolled && enrollKey == nil {
                needEnrollKey(wrong: false)
                return
            }
            proofWaiters.append { [weak self] proof in
                // un salut mai nou a venit intre timp: playerul tine cheile aceluia
                guard let self, mine == self.hellos, let proof else { return }
                var reply: [String: Any] = ["proof": proof]
                if !enrolled, let key = self.enrollKey,
                   let nonce = fromBase64url(first["nonce"] as? String),
                   let serverKey = fromBase64url(first["key"] as? String),
                   let device = fromBase64url(publicKey) {
                    let mac = HMAC<SHA256>.authenticationCode(
                        for: Data(enrollLabel.utf8) + nonce + serverKey + device,
                        using: SymmetricKey(data: Data(key.utf8))
                    )
                    reply["enroll"] = base64url(Data(mac))
                }
                ack(reply)
            }
            tellPlayer(["op": "hello", "nonce": first["nonce"] ?? NSNull(), "key": first["key"] ?? NSNull()])
        case "device:refused":
            refusal = first["error"] as? String ?? "refused"
        default:
            // Cadrele merg nedeschise la player: doar el are cheia.
            guard sealedEvents.contains(name) else { return }
            tellPlayer(["op": "frame", "event": name, "n": first["n"] ?? NSNull(), "data": first["data"] ?? NSNull()])
        }
    }

    /// Starea trimisa de server, deschisa de player: legat sau codul de legare.
    private func serverState(_ state: [String: Any]) {
        if !greeted {
            // prima stare pe o conexiune = serverul ne-a primit
            greeted = true
            attempt = 0
            enrollKey = nil // inscris: cheia de inscriere nu mai trebuie
            client?.emit("device:ready", [[String: Any]()])
        }
        paired = state["paired"] as? Bool ?? false
        code = paired ? nil : state["code"] as? String
        if let waiting = pending {
            pending = nil
            sendPair(waiting.token, waiting.reply)
        }
        if paired {
            show("Legat de o sesiune. În timpul probei ține un deget pe trackpad.")
        } else {
            show("Gata. În pagina de verificare apasă „Folosește trackpadul”\(code.map { " (sau tastează codul \($0))" } ?? "").")
        }
    }

    private func connectionEnded(_ end: SocketEnd) {
        client = nil
        greeted = false
        switch end {
        case .serverDisconnect:
            switch refusal {
            case "not_enrolled":
                needEnrollKey(wrong: false)
            case "bad_enroll_key":
                enrollKey = nil
                needEnrollKey(wrong: true)
            case "too_many_devices":
                failPending("too_many_devices")
                show("\(serverName) are prea multe dispozitive înscrise.")
            case .some:
                retry() // dovada pierduta pe drum: mai incercam
            case nil:
                // serverul tine o singura conexiune pe cheie, deci a pornit alt helper
                failPending("replaced")
                show("Alt helper de trackpad s-a conectat în locul acestuia.")
            }
        case .connectError(let message):
            failPending("server_refused")
            show("\(serverName) nu a primit cheia trackpadului (\(message)). E o versiune mai veche a serverului?")
        case .lost(let why):
            show("Nu mă pot conecta la \(serverName) (\(why)). Reîncerc…")
            retry()
        }
    }

    private func retry() {
        attempt += 1
        retryId += 1
        let mine = retryId
        DispatchQueue.main.asyncAfter(deadline: .now() + min(5, pow(2, Double(attempt - 1)))) { [weak self] in
            guard let self, mine == self.retryId, self.client == nil, !self.askingKey else { return }
            self.connect()
        }
    }

    /// Serverul nu cunoaste acest Mac: cere omului cheia de inscriere, apoi se conecteaza din nou.
    private func needEnrollKey(wrong: Bool) {
        client?.close()
        client = nil
        guard !askingKey else { return }
        guard let server, let ask = askEnrollKey else {
            failPending("not_enrolled")
            return
        }
        askingKey = true
        show("\(serverName) nu cunoaște încă acest Mac: are nevoie de cheia de înscriere.")
        ask(server.absoluteString, wrong) { [weak self] key in
            guard let self else { return }
            self.askingKey = false
            guard let key = key?.trimmingCharacters(in: .whitespacesAndNewlines), !key.isEmpty else {
                self.failPending(wrong ? "bad_enroll_key" : "not_enrolled")
                self.show("Neînscris la \(self.serverName). Apasă din nou „Folosește trackpadul” în pagină ca să încerci iar.")
                return
            }
            self.enrollKey = key
            self.connect()
            if self.pending != nil { self.armPending() } // ceasul legarii porneste din nou
        }
    }

    // ── Legarea ceruta de pagina ────────────────────────────────────────────

    /// Pagina e a serverului la care suntem conectati? Serverul local are doua nume.
    private func serves(_ origin: String) -> Bool {
        guard let server, let page = URL(string: origin) else { return false }
        if cleanOrigin(server.absoluteString) == origin { return true }
        return loopback.contains(server.host ?? "") && loopback.contains(page.host ?? "")
            && server.scheme == page.scheme && server.port == page.port
    }

    private func failPending(_ error: String) {
        guard let waiting = pending else { return }
        pending = nil
        waiting.reply(409, ["ok": false, "error": error])
    }

    private func sendPair(_ token: String, _ reply: @escaping (Int, [String: Any]) -> Void) {
        guard let client else {
            reply(503, ["ok": false, "error": "helper_offline"])
            return
        }
        // serverul decide: tokenul trebuie sa fie al unei sesiuni vii si nefolosit
        client.emit("device:pair", [token]) { answer in
            guard let answer = answer as? [String: Any] else {
                reply(504, ["ok": false, "error": "server_timeout"])
                return
            }
            if answer["ok"] as? Bool == true {
                reply(200, ["ok": true])
            } else {
                reply(409, ["ok": false, "error": answer["error"] as? String ?? "refused"])
            }
        }
    }

    /// Leaga acum, sau de indata ce serverul ne primeste.
    private func pair(_ token: String, _ reply: @escaping (Int, [String: Any]) -> Void) {
        pending?.reply(409, ["ok": false, "error": "superseded"])
        pending = nil
        if greeted {
            sendPair(token, reply)
            return
        }
        pending = (token, reply)
        if client == nil && !askingKey { connect() }
        armPending()
    }

    /// Fara raspuns de la server in 20 s, legarea in asteptare e abandonata. Cat timp omul are
    /// intrebarea despre cheie pe ecran ceasul sta: raspunsul lui il porneste din nou.
    private func armPending() {
        pendingId += 1
        let mine = pendingId
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self, mine == self.pendingId, !self.askingKey, let waiting = self.pending else { return }
            self.pending = nil
            waiting.reply(504, ["ok": false, "error": "server_unreachable"])
        }
    }

    /// O cerere de la o pagina deschisa pe acest Mac (shared/local-helper.js).
    private func handle(_ request: LocalRequest, _ reply: @escaping LocalReply) {
        let hosts = loopback.map { "\($0):\(local.port)" }
        // doar cereri trimise chiar acestui Mac, de la o pagina care isi spune originea
        guard let origin = cleanOrigin(request.headers["origin"]),
              let host = request.headers["host"], hosts.contains(host),
              !denied.contains(origin)
        else {
            reply(403, nil, nil)
            return
        }
        let known = serves(origin)
        switch (request.method, request.path) {
        case ("OPTIONS", _):
            reply(204, nil, origin)
        case ("GET", "/"):
            // unei pagini inca necunoscute i se spune doar ca helperul exista
            reply(200, ["app": helperApp, "known": known, "connected": known && greeted, "paired": known && paired], origin)
        case ("POST", "/pair"):
            guard let token = ((try? JSONSerialization.jsonObject(with: request.body)) as? [String: Any])?["token"] as? String else {
                reply(400, ["ok": false, "error": "bad_request"], origin)
                return
            }
            let answer: (Int, [String: Any]) -> Void = { status, body in reply(status, body, origin) }
            if known {
                pair(token, answer)
                return
            }
            // pagina noua: intai omul trebuie sa ii dea voie
            guard !asking, !askingKey, let ask = askApproval else {
                answer(409, ["ok": false, "error": askApproval == nil ? "denied" : "busy"])
                return
            }
            asking = true
            ask(origin) { [weak self] allowed in
                guard let self else { return }
                self.asking = false
                guard allowed, let url = URL(string: origin) else {
                    self.denied.insert(origin)
                    answer(403, ["ok": false, "error": "denied"])
                    return
                }
                self.forget()
                self.server = url
                let saved = try? JSONSerialization.data(withJSONObject: ["server": origin])
                try? saved?.write(to: self.stateDir.appendingPathComponent("server.json"), options: .atomic)
                self.pair(token, answer)
            }
        default:
            reply(404, ["ok": false, "error": "not_found"], origin)
        }
    }
}
