import Foundation
import Network

// Serverul HTTP mic prin care pagina de verificare, deschisa pe acelasi Mac, vorbeste cu
// helperul (shared/local-helper.js). Asculta doar pe 127.0.0.1. Cine primeste raspuns si ce
// raspuns hotaraste `handler`; aici e doar citirea cererii si scrierea raspunsului.

struct LocalRequest {
    let method: String
    let path: String
    let headers: [String: String] // nume cu litere mici
    let body: Data
}

/// (stare, corp JSON, originea careia i se da voie sa citeasca raspunsul)
typealias LocalReply = (Int, [String: Any]?, String?) -> Void

final class LocalServer {
    var handler: ((LocalRequest, @escaping LocalReply) -> Void)?
    private var listener: NWListener?
    private(set) var port: UInt16 = 0

    private static let maxHead = 16 * 1024
    private static let maxBody = 1024
    private static let readSeconds: TimeInterval = 10 // atat are o cerere ca sa ajunga intreaga

    private final class Arrival {
        var whole = false
    }
    private static let reasons = [
        200: "OK", 204: "No Content", 400: "Bad Request", 403: "Forbidden", 404: "Not Found",
        409: "Conflict", 413: "Payload Too Large", 503: "Service Unavailable", 504: "Gateway Timeout",
    ]

    /// `port` 0 = oricare liber. `ready(port)` sau `failed(mesaj)`, o singura data.
    func start(port: UInt16, ready: @escaping (UInt16) -> Void, failed: @escaping (String) -> Void) {
        let parameters = NWParameters.tcp
        parameters.allowLocalEndpointReuse = true
        parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: NWEndpoint.Port(rawValue: port) ?? .any)
        guard let listener = try? NWListener(using: parameters) else {
            failed("nu pot asculta pe 127.0.0.1")
            return
        }
        self.listener = listener
        var told = false
        listener.stateUpdateHandler = { [weak self] state in
            guard !told else { return }
            switch state {
            case .ready:
                told = true
                self?.port = listener.port?.rawValue ?? port
                ready(self?.port ?? port)
            case .failed(let error):
                told = true
                listener.cancel()
                failed(error.localizedDescription)
            case .waiting(let error):
                // portul e luat de altcineva
                told = true
                listener.cancel()
                failed(error.localizedDescription)
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            connection.start(queue: .main)
            // o conexiune care nu isi trimite cererea nu ramane deschisa la nesfarsit
            let arrival = Arrival()
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.readSeconds) {
                if !arrival.whole { connection.cancel() }
            }
            self?.read(connection, Data(), arrival)
        }
        listener.start(queue: .main)
    }

    private func read(_ connection: NWConnection, _ buffer: Data, _ arrival: Arrival) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] data, _, done, error in
            guard let self else { return }
            var buffer = buffer
            if let data { buffer.append(data) }
            let parsed = Self.parse(buffer)
            if case .incomplete = parsed {} else { arrival.whole = true }
            switch parsed {
            case .request(let request):
                guard let handler = self.handler else {
                    connection.cancel()
                    return
                }
                handler(request) { status, body, origin in
                    Self.write(connection, status, body, origin)
                }
            case .refused(let status):
                Self.write(connection, status, nil, nil)
            case .incomplete:
                if done || error != nil { connection.cancel() } else { self.read(connection, buffer, arrival) }
            }
        }
    }

    private enum Parsed {
        case request(LocalRequest)
        case refused(Int)
        case incomplete
    }

    private static func parse(_ buffer: Data) -> Parsed {
        guard let split = buffer.range(of: Data("\r\n\r\n".utf8)) else {
            return buffer.count > maxHead ? .refused(413) : .incomplete
        }
        guard let head = String(data: buffer[buffer.startIndex ..< split.lowerBound], encoding: .utf8) else { return .refused(400) }
        var lines = head.components(separatedBy: "\r\n")
        let first = lines.removeFirst().split(separator: " ")
        guard first.count == 3 else { return .refused(400) }
        var headers: [String: String] = [:]
        for line in lines {
            guard let colon = line.firstIndex(of: ":") else { continue }
            headers[line[..<colon].lowercased()] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
        }
        let length = Int(headers["content-length"] ?? "0") ?? -1
        guard length >= 0, length <= maxBody, headers["transfer-encoding"] == nil else { return .refused(413) }
        let body = buffer[split.upperBound...]
        guard body.count >= length else { return .incomplete }
        return .request(LocalRequest(method: String(first[0]), path: String(first[1]), headers: headers, body: Data(body.prefix(length))))
    }

    private static func write(_ connection: NWConnection, _ status: Int, _ body: [String: Any]?, _ origin: String?) {
        let payload = body.flatMap { try? JSONSerialization.data(withJSONObject: $0) } ?? Data()
        var head = "HTTP/1.1 \(status) \(reasons[status] ?? "Error")\r\n"
        head += "Connection: close\r\nCache-Control: no-store\r\nContent-Length: \(payload.count)\r\n"
        if !payload.isEmpty { head += "Content-Type: application/json\r\n" }
        if let origin {
            head += "Access-Control-Allow-Origin: \(origin)\r\nVary: Origin\r\n"
            if status == 204 {
                head += "Access-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: Content-Type\r\n"
                head += "Access-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n"
            }
        }
        connection.send(content: Data((head + "\r\n").utf8) + payload, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }
}
