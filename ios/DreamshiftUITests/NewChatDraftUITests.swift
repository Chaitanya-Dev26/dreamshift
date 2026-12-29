import XCTest

/// New chat with a waiting draft (`-demoWaitingDraft`, the in-app demo's five places): a page pushed over the form
/// ("Runs on") is not New chat closing, so the draft goes back to Waiting only on Cancel, with the place picked there
/// (NewTaskView's onDisappear on the sheet; .claude/rules/scheduled-jobs.md). `-lastPlace mac`: the place the last chat
/// ran on, pinned, so a place left by an earlier run cannot make the last check pass.
final class NewChatDraftUITests: XCTestCase {
    override func setUpWithError() throws { continueAfterFailure = false }

    func testRunsOnPickStaysWithTheDraftAfterCancel() {
        let app = XCUIApplication()
        let words = "Check the backups on the build box"
        app.launchArguments = ["-demoApp", "1", "-demoNew", "1", "-demoWaitingDraft", words, "-lastPlace", "mac"]
        app.launch()

        // The box (a vertical text field) by its text.
        let box = app.descendants(matching: .any).matching(NSPredicate(format: "value == %@", words)).firstMatch
        XCTAssertTrue(box.waitForExistence(timeout: 30), "New chat opened with the waiting draft")

        // "Runs on" pushes its list over the form; a pick there goes back to the form.
        let runsOn = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Runs on")).firstMatch
        // The last row, under the keyboard: a swipe up closes it (the form dismisses it interactively) and scrolls there.
        reveal(runsOn, in: app)
        XCTAssertTrue(runsOn.isHittable, "Runs on row")
        runsOn.tap()
        // A row's label is the whole PlaceRowLabel ("Build server, 29 GB, 0").
        let build = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Build server")).firstMatch
        XCTAssertTrue(build.waitForExistence(timeout: 10), "the place list")
        build.tap()
        XCTAssertTrue(app.buttons["Cancel"].waitForExistence(timeout: 10), "back on New chat")
        XCTAssertTrue(box.exists, "the draft is still in the box")
        // One draft only: none went back to Waiting while the list was pushed.
        XCTAssertFalse(app.staticTexts["Send or clear this draft, then reopen New chat to recover the previous one."].exists)

        app.buttons["Cancel"].tap()
        let newChat = app.buttons["New chat"].firstMatch
        XCTAssertTrue(newChat.waitForExistence(timeout: 10), "the list's New chat")
        newChat.tap()

        XCTAssertTrue(box.waitForExistence(timeout: 15), "the draft came back")
        let picked = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND (label CONTAINS %@ OR value CONTAINS %@)", "Runs on", "Build server", "Build server")).firstMatch
        _ = runsOn.waitForExistence(timeout: 15)
        reveal(picked, in: app)
        XCTAssertTrue(picked.exists, "it kept the place picked under Runs on")
    }

    private func reveal(_ e: XCUIElement, in app: XCUIApplication) {
        for _ in 0 ..< 8 where !(e.exists && e.isHittable) { app.windows.firstMatch.swipeUp() }
    }
}
