import XCTest
@testable import Dreamshift

/// The toast's Undo that cannot run says why (Store.undoable, Android's StoreUndoTest): with no server, a pin's Undo
/// says "Not connected.", never that the chat is gone (after a sign-out the list is empty too).
final class StoreUndoTests: XCTestCase {
    @MainActor
    func testPinUndoWithNoServerSaysNotConnected() async throws {
        let store = Store()
        store.pairing = nil
        store.undoable(tr("Pinned"), gone: tr("The chat is gone already.")) { try await store.pinBack("t1", true) }
        let undo = try XCTUnwrap(store.flash?.undo)
        undo()
        let cant = tr("Can't undo: {what}. {why}", ["what": tr("Pinned"), "why": tr("Not connected.")])
        for _ in 0..<300 where store.flash?.text != cant { try await Task.sleep(for: .milliseconds(10)) }
        XCTAssertEqual(store.flash?.text, cant)
    }
}
