package dev.taskdesk.mobile

import android.os.Looper
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.Collections

/** The toast's Undo of a chat's own change (pin, side chat): a failed one says "Can't undo: …" (the web's Z, the
 *  iPhone's Store.undoable), never the plain error or nothing. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class StoreUndoTest {
    private var server: LocalHttpStub? = null

    @After fun tearDown() { server?.stop(); server = null }

    private fun waitFor(what: String, done: () -> Boolean) {
        repeat(400) {
            shadowOf(Looper.getMainLooper()).idle()
            if (done()) return
            Thread.sleep(10)
        }
        throw AssertionError("timed out: $what")
    }

    /** A server whose POST to `fails` answers `code` once `asked` holds it twice: the first works, the Undo's fails. */
    private fun store(fails: String, asked: MutableList<String>, code: Int = 500, error: String = "The server is busy."): Store {
        val json = mapOf("Content-Type" to "application/json")
        val s = LocalHttpStub { req ->
            if (req.method == "POST") asked.add(req.path)
            when {
                req.method == "POST" && req.path == fails && asked.count { it == fails } > 1 -> LocalHttpStub.Action.Reply(code, json, """{"error":"$error"}""")
                req.path == "/api/tasks/a/side" -> LocalHttpStub.Action.Reply(200, json, """{"newTaskId":"s1"}""")
                req.method == "POST" && req.path.startsWith("/api/tasks/") -> LocalHttpStub.Action.Reply(200, json, "{}")
                req.path.startsWith("/api/tasks/s1") -> LocalHttpStub.Action.Reply(200, json, """{"id":"s1","title":"Side","status":"input","sideOf":"a"}""")
                req.path.startsWith("/api/tasks") -> LocalHttpStub.Action.Reply(200, json, """[{"id":"t1","title":"Plan the trip","status":"input"}]""")
                else -> LocalHttpStub.Action.Reply(404, json, "{}")
            }
        }
        server = s
        return Store(RuntimeEnvironment.getApplication()).also { it.pairing.value = Pairing("127.0.0.1", s.port, "b".repeat(32)) }
    }

    @Test fun aFailedUndoOfAPinSaysCantUndo() {
        val asked = Collections.synchronizedList(mutableListOf<String>())
        val store = store("/api/tasks/t1/pin", asked)
        store.refresh()
        waitFor("the list") { store.tasks.value.any { it.id == "t1" } }
        store.setPin(store.tasks.value.first { it.id == "t1" }, true)
        waitFor("the toast") { store.toast.value?.undo != null }
        assertEquals("Pinned", store.toast.value!!.text)
        store.toast.value!!.undo!!()
        waitFor("the toast says why") { store.toast.value?.text?.startsWith("Can't undo") == true }
        assertTrue(store.toast.value!!.text, store.toast.value!!.text.startsWith("Can't undo: Pinned. "))
        assertEquals(2, asked.count { it == "/api/tasks/t1/pin" })
    }

    @Test fun aFailedUndoOfASideChatSaysCantUndo() {
        val asked = Collections.synchronizedList(mutableListOf<String>())
        // The side chat's only archive is its Undo: it fails at once.
        val store = store("/api/tasks/s1/archive", asked.also { it.add("/api/tasks/s1/archive") })
        store.branch("a", null)
        waitFor("the toast") { store.toast.value?.undo != null }
        assertEquals("Opened a side chat", store.toast.value!!.text)
        store.toast.value!!.undo!!()
        waitFor("the toast says why") { store.toast.value?.text?.startsWith("Can't undo") == true }
        assertTrue(store.toast.value!!.text, store.toast.value!!.text.startsWith("Can't undo: Opened a side chat. "))
    }

    @Test fun anUndoWithNoServerSaysNotConnected() {
        val asked = Collections.synchronizedList(mutableListOf<String>())
        val store = store("/none", asked)
        store.refresh()
        waitFor("the list") { store.tasks.value.any { it.id == "t1" } }
        store.setPin(store.tasks.value.first { it.id == "t1" }, true)
        waitFor("the toast") { store.toast.value?.undo != null }
        store.pairing.value = null
        store.toast.value!!.undo!!()
        waitFor("the toast says why") { store.toast.value?.text?.startsWith("Can't undo") == true }
        assertEquals("Can't undo: Pinned. Not connected.", store.toast.value!!.text)
    }

    @Test fun priorityOfAChatTheListDoesNotHaveOffersNoUndo() {
        val asked = Collections.synchronizedList(mutableListOf<String>())
        val store = store("/none", asked)
        // Not in the list: whether it had a priority before is not known here, so an Undo would put back a guess.
        store.setPriority("x9", false)
        waitFor("the call") { "/api/tasks/x9/priority" in asked }
        waitFor("the toast") { store.toast.value != null }
        assertEquals(null, store.toast.value!!.undo)
    }

    @Test fun aPinUndoOfADeletedChatSaysItIsGone() {
        val asked = Collections.synchronizedList(mutableListOf<String>())
        // Deleted on another device: the list here has not caught up yet, the server answers 404.
        val store = store("/api/tasks/t1/pin", asked, code = 404, error = "No such chat")
        store.refresh()
        waitFor("the list") { store.tasks.value.any { it.id == "t1" } }
        store.setPin(store.tasks.value.first { it.id == "t1" }, true)
        waitFor("the toast") { store.toast.value?.undo != null }
        store.toast.value!!.undo!!()
        waitFor("the toast says why") { store.toast.value?.text?.startsWith("Can't undo") == true }
        assertEquals("Can't undo: Pinned. The chat is gone already.", store.toast.value!!.text)
    }

    @Test fun whyACancelledUndoSaysCancelled() {
        assertEquals("Cancelled.", UndoText.why(kotlinx.coroutines.CancellationException("StandaloneCoroutine was cancelled")))
        // A 404 is the error's own text unless the step says what went (a settings step's thing is no chat).
        assertEquals("No such note", UndoText.why(dev.taskdesk.mobile.api.ApiException(404, "No such note")))
        assertEquals("The chat is gone already.", UndoText.why(dev.taskdesk.mobile.api.ApiException(404, "No such chat"), tr("The chat is gone already.")))
    }
}
