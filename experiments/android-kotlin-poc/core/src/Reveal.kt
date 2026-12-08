package tilawa.reveal

// Port of the reveal policy in Saii's src/components/quranlab-test/mushaf-reciter.tsx (qc 289bd11) and the signal
// filter in use-tilawa.ts (qt): fast reveal on the current word, the last word settling instead of hanging, and a
// backward move bounded to the current ayah. Pure Kotlin, no UI; the clock is injected so a replay is deterministic.
// The reference is glue/reveal.ts, a headless transcription of those handlers.

class RevealWord(val ayah: Int, val word: Int) {
    override fun toString() = "$ayah:$word"
}

class RevealAction(
    val at: Long, val kind: String, val word: String?, val said: String?, val note: String? = null,
)

const val BACK_LIMIT_MS = 600L
private const val RESYNC_AFTER_MS = 8000L
private const val RESYNC_GAP_MS = 10000L
private const val QUIET_MS = 2600L

private val ERROR_CLASSES = setOf("wrong_word", "omitted_word", "added_word", "skipped_passage")

class RevealPolicy(
    private val list: List<RevealWord>,
    private val now: () -> Long,
    private val out: (RevealAction) -> Unit,
    private val resync: (RevealWord?) -> Unit,
) {
    var said: RevealWord? = null
    var waiting = false
    private val verdicts = HashMap<String, Pair<String, Boolean>>()
    private val blocked = HashSet<String>()
    private var rejected: Pair<RevealWord, Long>? = null
    private var backAt = 0L
    private val lockAt = HashMap<String, Long>()
    private var lastHeard = 0L
    private var lastPos = 0L
    private var resyncAt = 0L

    private fun key(w: RevealWord) = "${w.ayah}:${w.word}"

    private fun placeOf(ref: RevealWord): Int = list.indexOfFirst { it.ayah == ref.ayah && it.word == ref.word }

    private fun nextDue(): RevealWord? {
        if (list.isEmpty()) return null
        val s = said ?: return list[0]
        val index = placeOf(s)
        if (index < 0) return list[0]
        return list.getOrNull(index + 1)
    }

    private fun emit(kind: String, word: String?, note: String? = null) {
        out(RevealAction(now(), kind, word, said?.let { key(it) }, note))
    }

    private fun settle(word: RevealWord) {
        blocked.remove(key(word))
        rejected = null
        said = word
        lastHeard = now()
        waiting = false
        emit("settle", key(word))
    }

    private fun retract(word: RevealWord) {
        val at = placeOf(word)
        val before = if (at > 0) list.getOrNull(at - 1) else null
        blocked.add(key(word))
        rejected = Pair(word, now())
        said = before
        waiting = true
        emit("retract", key(word))
    }

    /** use-tilawa.ts handle(): the position branch. */
    fun onPosition(state: String, observed: RevealWord?, confidence: Double) {
        if (observed == null) return
        if (state != "locked" && !(state == "ambiguous" && confidence >= 0.3)) return
        signal(observed, null)
    }

    /** use-tilawa.ts handle(): the checker branch. */
    fun onChecker(location: RevealWord, state: String, errorClass: String) {
        judge(location, state, errorClass)
        if (state == "suspected") return
        if (errorClass == "wrong_word" || errorClass == "omitted_word") signal(null, location)
    }

    private fun judge(location: RevealWord, state: String, errorClass: String) {
        val k = key(location)
        val error = ERROR_CLASSES.contains(errorClass)
        verdicts[k] = Pair(state, error)
        if (!error) return
        blocked.add(k)
        if (state == "suspected") return
        val saidAt = said?.let { placeOf(it) } ?: -1
        val at = placeOf(location)
        if (at >= 0 && saidAt >= at) retract(location)
    }

    private fun signal(observed: RevealWord?, error: RevealWord?) {
        val due = nextDue() ?: return
        val dueKey = key(due)
        if (error != null) {
            if (error.ayah == due.ayah && error.word == due.word) {
                blocked.add(dueKey)
                rejected = Pair(due, now())
                waiting = true
                emit("reject", dueKey, "engine error")
            }
            return
        }
        if (observed == null) return
        lastPos = now()
        val observedKey = key(observed)
        if (!lockAt.containsKey(observedKey)) lockAt[observedKey] = now()
        val dueAt = placeOf(due)
        val observedAt = placeOf(observed)
        if (observedAt < 0) return

        if (observedAt < dueAt) {
            val ayahStart = list.indexOfFirst { it.ayah == due.ayah }
            val t = now()
            if (ayahStart < 0 || observedAt < ayahStart || t - backAt < BACK_LIMIT_MS) return
            backAt = t
            val before = if (observedAt > 0) list.getOrNull(observedAt - 1) else null
            verdicts.remove(observedKey)
            blocked.remove(observedKey)
            rejected = null
            said = before
            settle(list[observedAt])
            emit("back", observedKey, "was at $dueKey")
            resync(nextDue())
            return
        }

        var index = dueAt
        while (index <= observedAt) {
            val word = list.getOrNull(index)
            if (word == null) { index++; continue }
            val k = key(word)
            val verdict = verdicts[k]
            if (blocked.contains(k) || verdict?.second == true) {
                blocked.add(k)
                rejected = Pair(word, now())
                emit("reject", k, "checker")
                waiting = true
                return
            }
            settle(word)
            index++
        }
        waiting = false
    }

    /** The page's 300 ms interval. */
    fun tick() {
        val r = rejected
        if (r != null && now() - r.second > RESYNC_AFTER_MS && now() - resyncAt > RESYNC_GAP_MS) {
            resyncAt = now()
            emit("resync", key(r.first), "stuck")
            resync(nextDue())
        }
        if (lastHeard != 0L && now() - lastHeard > QUIET_MS && !waiting) {
            waiting = true
            emit("waiting", null)
        }
    }
}
