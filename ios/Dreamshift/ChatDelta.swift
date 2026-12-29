import Foundation

/// What changed in the open chat since its version (`?since=<version>`, server store.ts eventsSince): the poll asks only
/// for that instead of the whole page at every change (a Bot's page was ~0.2 MB gzipped, ~1.2 MB to decode, each time
/// the agent wrote a line). The same rules as the web's `applyDelta` and `foldChanged` (web/chatload.ts): changed
/// events in their place, new ones at the end, hidden ones out (a fold row with its first step). Pure; ChatDeltaTests
/// runs every case of web/chatdelta.cases.json, as the web and the Android app's ChatDeltaTest do (change them together).
enum ChatDelta {
    /// A polled page can grow by deltas only so far: once they added more rows than this, the chat loads its page again
    /// (a Bot that works for hours would otherwise keep every row it wrote, and each change works them all out).
    static let maxGrowth = 300 // ChatModel.page

    /// `list` with the delta applied; nil when it changes a step inside a turn the server folded (its events do not
    /// say which are new): the chat loads its page again. `start`: where a chat loaded only in part starts (a change of
    /// an older event it does not have stays out).
    static func apply(_ list: [ChatEvent], events: [ChatEvent], removed: [String], start: Double?,
                      spans: (String) -> Span? = FoldSpans.of) -> [ChatEvent]? {
        if foldChanged(list, events: events, spans: spans) { return nil }
        if events.isEmpty && removed.isEmpty { return list }
        let gone = Set(removed)
        var byId = Dictionary(events.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
        var out: [ChatEvent] = []
        out.reserveCapacity(list.count + events.count)
        for e in list {
            if gone.contains(e.id) || (e.kind == "fold" && gone.contains(e.from ?? "")) { continue }
            out.append(byId.removeValue(forKey: e.id) ?? e)
        }
        for e in events where byId[e.id] != nil {
            if let start, e.at < start { continue }
            out.append(e)
        }
        return out
    }

    /// Whether the delta changes a step inside a turn the server folded: an event the chat does not have whose time
    /// lies within a fold row's `start`…`end` (`spans`, by the fold row's id). A new event comes after every fold.
    static func foldChanged(_ list: [ChatEvent], events: [ChatEvent], spans: (String) -> Span? = FoldSpans.of) -> Bool {
        let folds = list.compactMap { e -> (Double, Double)? in
            guard e.kind == "fold", let span = spans(e.id) else { return nil }
            return (span.start, span.end)
        }
        guard let end = folds.map(\.1).max() else { return false }
        let ids = Set(list.map(\.id))
        return events.contains { e in e.at <= end && !ids.contains(e.id) && folds.contains { $0.0 <= e.at && e.at <= $0.1 } }
    }

    /// Where a chat loaded only in part starts: the time of `from` (the first row of its own run), nil when unknown.
    static func start(_ list: [ChatEvent], from: String?) -> Double? {
        guard let from else { return nil }
        return list.first(where: { $0.id == from })?.at
    }
}

extension ChatDelta {
    /// A fold row's times: when the earliest and the latest of its steps happened (server foldEventsForWire).
    struct Span: Equatable { var start: Double; var end: Double }

    /// One row of a page as decoded: the event, and a fold row's times read in the same decode. They stay out of
    /// ChatEvent on purpose: its size counts in ChatModel.compute, whose frame on a worker thread's stack (512 KB) was
    /// at its limit (two more fields there overflowed it in the unit tests).
    struct Row: Decodable {
        var event: ChatEvent
        var span: Span?
        private enum Keys: String, CodingKey { case start, end }
        init(from decoder: Decoder) throws {
            event = try ChatEvent(from: decoder)
            guard event.kind == "fold" else { return }
            let c = try decoder.container(keyedBy: Keys.self)
            if let s = try c.decodeIfPresent(Double.self, forKey: .start), let t = try c.decodeIfPresent(Double.self, forKey: .end) { span = Span(start: s, end: t) }
        }
    }
}

/// The times of the fold rows the app has decoded (API.chatPage), by the fold row's id ("fold-<first step>"): every
/// page goes through it, the polled one, older ones and Find's whole chat alike.
enum FoldSpans {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var spans: [String: ChatDelta.Span] = [:]

    static func record(_ rows: [ChatDelta.Row]) {
        let found = rows.compactMap { r in r.span.map { (r.event.id, $0) } }
        guard !found.isEmpty else { return }
        lock.lock(); defer { lock.unlock() }
        if spans.count > 20_000 { spans.removeAll() } // many long chats opened: start again (the next page brings them)
        for (id, s) in found { spans[id] = s }
    }

    static func of(_ id: String) -> ChatDelta.Span? {
        lock.lock(); defer { lock.unlock() }
        return spans[id]
    }
}

/// One answer to the open chat's poll (API.chatPoll): `events` a page (nil for a 304 or a delta), `delta` what changed
/// since the version sent, `reset` start again without it.
struct ChatPoll {
    struct Delta { var events: [ChatEvent]; var removed: [String] }
    var events: [ChatEvent]? = nil
    var etag: String?
    var older = 0
    var from: String? = nil
    var version: String? = nil
    var delta: Delta? = nil
    var reset = false
}
