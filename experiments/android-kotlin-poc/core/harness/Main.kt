package tilawa.poc

// Parity harness: drives the Kotlin tracker+checker over recorded evidence exactly as packages/sdk/src/session.ts does
// (evidenceGrid -> tracker.push -> checker.push, then tracker.end -> checker.end) and writes the events/mistakes JSON
// in the shape the SDK emits, so the JS and Kotlin sessions can be compared field for field.

import tilawa.core.*
import java.io.File

// ---------------- evidence grid (session.ts evidenceGrid) ----------------

private class Post(val k: Int, var startFrame: Int, val ids: ArrayList<Int>, val probs: ArrayList<Double>)

private class Grid(private val ms: Int) {
    private var frameMs = 0
    private var inventory = ""
    private var held = ArrayList<DecodedPhoneme>()
    private var post: Post? = null

    private fun cellOf(frame: Int): Int = StrictMath.floor(frame.toDouble() * frameMs / ms).toInt()

    private fun cut(n: Int, until: Double, decodedTo: Int?): PhonemeEvidence {
        val ph = ArrayList(held.subList(0, n))
        held = ArrayList(held.subList(n, held.size))
        var postOut: TopKPosteriors? = null
        val p = post
        if (p != null) {
            val startBefore = p.startFrame
            val take = maxOf(0.0, minOf(until, p.startFrame + p.ids.size.toDouble() / p.k) - p.startFrame)
            val takeI = take.toInt()
            val cnt = takeI * p.k
            val ids = IntArray(cnt) { p.ids[it] }
            val probs = DoubleArray(cnt) { p.probs[it] }
            p.ids.subList(0, cnt).clear()
            p.probs.subList(0, cnt).clear()
            p.startFrame += takeI
            postOut = TopKPosteriors(p.k, startBefore, takeI, ids, probs)
        }
        return PhonemeEvidence(inventory, frameMs, ph, postOut, decodedTo)
    }

    fun add(e: PhonemeEvidence) {
        frameMs = e.frameMs
        inventory = e.inventory
        held.addAll(e.phonemes)
        val ep = e.posteriors
        if (ep != null) {
            if (post == null) post = Post(ep.k, ep.startFrame, ArrayList(), ArrayList())
            val p = post!!
            for (v in ep.ids) p.ids.add(v)
            for (v in ep.probs) p.probs.add(v)
        }
    }

    fun ready(decoded: Int?): List<PhonemeEvidence> {
        val out = ArrayList<PhonemeEvidence>()
        while (held.isNotEmpty()) {
            val c = cellOf(held[0].start)
            var n = -1
            for (i in held.indices) if (cellOf(held[i].start) > c) { n = i; break }
            if (n < 0 && !(decoded != null && cellOf(decoded) > c)) break
            val end = StrictMath.ceil((c + 1).toDouble() * ms / frameMs).toInt()
            out.add(if (n < 0) cut(held.size, end.toDouble(), end) else cut(n, held[n].start.toDouble(), end))
        }
        return out
    }

    fun rest(): List<PhonemeEvidence> {
        val out = ArrayList(ready(null))
        if (held.isNotEmpty() || (post?.ids?.isNotEmpty() == true))
            out.add(cut(held.size, Double.POSITIVE_INFINITY, null))
        return out
    }
}

// ---------------- JSON out ----------------

private fun num(x: Double): String {
    if (x.isNaN() || x.isInfinite()) throw IllegalStateException("non-finite number in output")
    if (x == StrictMath.floor(x) && StrictMath.abs(x) < 1e15) {
        val l = x.toLong()
        return l.toString()
    }
    return java.lang.Double.toString(x)
}

private fun str(sb: StringBuilder, s: String) {
    sb.append('"')
    for (ch in s) when {
        ch == '"' -> sb.append("\\\"")
        ch == '\\' -> sb.append("\\\\")
        ch == '\n' -> sb.append("\\n")
        ch == '\r' -> sb.append("\\r")
        ch == '\t' -> sb.append("\\t")
        ch.code < 0x20 -> sb.append("\\u").append(String.format("%04x", ch.code))
        else -> sb.append(ch)
    }
    sb.append('"')
}

private fun word(sb: StringBuilder, w: WordRef) {
    sb.append("{\"surah\":").append(w.surah).append(",\"ayah\":").append(w.ayah).append(",\"word\":").append(w.word).append('}')
}

private fun span(sb: StringBuilder, s: WordSpan) {
    sb.append("{\"start\":")
    word(sb, s.start)
    sb.append(",\"end\":")
    word(sb, s.end)
    sb.append('}')
}

private fun cand(sb: StringBuilder, c: PositionCandidate) {
    sb.append("{\"word\":")
    word(sb, c.word)
    sb.append(",\"span\":")
    span(sb, c.span)
    sb.append(",\"confidence\":").append(num(c.confidence))
    sb.append(",\"cost\":").append(num(c.cost))
    sb.append(",\"per\":").append(num(c.per))
    if (c.prefix != null) { sb.append(",\"prefix\":"); str(sb, c.prefix) }
    sb.append('}')
}

private fun positionJson(sb: StringBuilder, e: PositionEvent) {
    sb.append("{\"type\":\"position\",\"v\":").append(EVENT_SCHEMA_VERSION)
    sb.append(",\"timeMs\":").append(num(e.timeMs))
    sb.append(",\"referenceVersion\":")
    str(sb, e.referenceVersion)
    sb.append(",\"expected\":")
    if (e.expected == null) sb.append("null") else word(sb, e.expected)
    sb.append(",\"observed\":[")
    e.observed.forEachIndexed { i, c -> if (i > 0) sb.append(','); cand(sb, c) }
    sb.append("],\"state\":")
    str(sb, e.state.js)
    if (e.hold != null) { sb.append(",\"hold\":"); str(sb, e.hold) }
    if (e.relocated != null) {
        sb.append(",\"relocated\":{\"from\":")
        word(sb, e.relocated!!.first)
        sb.append(",\"to\":")
        word(sb, e.relocated!!.second)
        sb.append('}')
    }
    if (e.spanHold) sb.append(",\"spanHold\":true")
    if (e.withdrawn != null) {
        sb.append(",\"withdrawn\":[")
        e.withdrawn!!.forEachIndexed { i, w -> if (i > 0) sb.append(','); word(sb, w) }
        sb.append(']')
    }
    if (e.hypotheses != null) {
        sb.append(",\"hypotheses\":[")
        e.hypotheses!!.forEachIndexed { i, c -> if (i > 0) sb.append(','); cand(sb, c) }
        sb.append(']')
    }
    sb.append('}')
}

private fun checkerJson(sb: StringBuilder, e: CheckerEvent) {
    sb.append("{\"type\":\"checker\",\"v\":").append(EVENT_SCHEMA_VERSION)
    sb.append(",\"id\":")
    str(sb, e.id)
    sb.append(",\"timeMs\":").append(num(e.timeMs))
    sb.append(",\"state\":")
    str(sb, e.state)
    sb.append(",\"errorClass\":")
    str(sb, e.errorClass)
    sb.append(",\"location\":")
    word(sb, e.location)
    if (e.expected != null) { sb.append(",\"expected\":"); str(sb, e.expected) }
    if (e.observed != null) { sb.append(",\"observed\":"); str(sb, e.observed) }
    sb.append(",\"confidence\":").append(num(e.confidence))
    if (e.occurrence != null) sb.append(",\"occurrence\":").append(e.occurrence)
    if (e.due) sb.append(",\"due\":true")
    sb.append('}')
}

private fun eventJson(e: EngineEvent): String {
    val sb = StringBuilder()
    when (e) {
        is PositionOut -> positionJson(sb, e.e)
        is CheckerOut -> checkerJson(sb, e.e)
    }
    return sb.toString()
}

private fun checkerEventJson(e: CheckerEvent): String {
    val sb = StringBuilder()
    checkerJson(sb, e)
    return sb.toString()
}

// ---------------- asset loading ----------------

private fun asMap(x: Any?): Map<String, Any?> = x as Map<String, Any?>
private fun asList(x: Any?): List<Any?> = x as List<Any?>
private fun asInt(x: Any?): Int = (x as Double).toInt()
private fun asDouble(x: Any?): Double = x as Double

private fun loadPhrases(path: String): PhraseAsset {
    val j = asMap(Json.parse(File(path).readText(Charsets.UTF_8)))
    val list = asList(j["phrases"]).map {
        val m = asMap(it)
        PhraseEntry(m["name"] as String, m["text"] as String, m["p"] as String)
    }
    return PhraseAsset(list)
}

private fun loadEvidence(path: String): Triple<String, Int, List<PhonemeEvidence>> {
    val j = asMap(Json.parse(File(path).readText(Charsets.UTF_8)))
    val inventory = j["inventory"] as String
    val frameMs = asInt(j["frameMs"])
    val chunks = asList(j["chunks"]).map { c ->
        val m = asMap(c)
        val ph = asList(m["phonemes"]).map { p ->
            val q = asMap(p)
            DecodedPhoneme((q["p"] as String)[0], asInt(q["start"]), asInt(q["end"]), asDouble(q["conf"]))
        }
        val po = m["posteriors"]?.let {
            val r = asMap(it)
            TopKPosteriors(asInt(r["k"]), asInt(r["startFrame"]), asInt(r["nFrames"]),
                asList(r["ids"]).map { v -> asInt(v) }.toIntArray(),
                asList(r["probs"]).map { v -> asDouble(v) }.toDoubleArray())
        }
        PhonemeEvidence(inventory, frameMs, ph, po, null)
    }
    return Triple(inventory, frameMs, chunks)
}

// ---------------- session ----------------

private class Result(val events: List<String>, val mistakes: List<String>)

private fun runSession(
    index: ReferenceIndex, phrases: PhraseAsset, chunks: List<PhonemeEvidence>,
    mode: String, passage: Pair<WordRef, WordRef>?,
): Result {
    val tracker = createTracker(index, TrackerOptions(
        mode = mode, phrases = phrases, acquireMs = 1000, passage = passage))
    val checker = createChecker(index, CheckerOptions(
        passage = passage, phrases = phrases, confirmDelayMs = 2500.0, confirmNextWord = false,
        countResolved = false, minConfidence = 0.6, localWindow = true, supportNats = 10.0,
        finaliseFree = true, omissionDue = true))
    val events = ArrayList<String>()
    val emit = { out: List<EngineEvent> -> for (e in out) events.add(eventJson(e)) }
    val grid = Grid(40)   // policy.evidenceMs ?? manifest.frameMs
    for (c in chunks) {
        grid.add(c)
        val decoded = c.posteriors?.let { it.startFrame + it.nFrames }
        for (e in grid.ready(decoded)) {
            val out = tracker.push(trackerInput(e))
            emit(out)
            val ce = checker.push(e, out)
            for (x in ce) events.add(checkerEventJson(x))
        }
    }
    for (e in grid.rest()) {
        val out = tracker.push(trackerInput(e))
        emit(out)
        val ce = checker.push(e, out)
        for (x in ce) events.add(checkerEventJson(x))
    }
    val endOut = tracker.end()
    emit(endOut)
    for (x in checker.end(endOut)) events.add(checkerEventJson(x))
    return Result(events, checker.mistakes().map { checkerEventJson(it) })
}

private fun writeSession(path: String, r: Result) {
    val sb = StringBuilder()
    sb.append("{\"events\":[")
    r.events.forEachIndexed { i, e -> if (i > 0) sb.append(','); sb.append(e) }
    sb.append("],\"mistakes\":[")
    r.mistakes.forEachIndexed { i, e -> if (i > 0) sb.append(','); sb.append(e) }
    sb.append("]}")
    File(path).writeText(sb.toString(), Charsets.UTF_8)
}

private fun wordAt(index: ReferenceIndex, surah: Int, ayah: Int, word: Int): WordRef? {
    for (w in index.words) if (w.surah == surah && w.ayah == ayah && w.word == word) return WordRef(w.surah, w.ayah, w.word)
    return null
}

fun main(args: Array<String>) {
    val assets = args[0]
    val evPath = args[1]
    val outPrefix = args[2]
    val t0 = System.nanoTime()
    Tables.load(asMap(Json.parse(File("$assets/tables.json").readText(Charsets.UTF_8))))
    val index = loadReferenceIndex(asMap(Json.parse(File("$assets/ref-v2.json").readText(Charsets.UTF_8))))
    val phrases = loadPhrases("$assets/phrases-v1.json")
    val (_, _, chunks) = loadEvidence(evPath)
    val loaded = System.nanoTime()
    System.err.println("loaded assets+evidence in ${(loaded - t0) / 1000000} ms; words ${index.words.size}; chunks ${chunks.size}")

    val free = runSession(index, phrases, chunks, "free", null)
    writeSession("${outPrefix}_session_free.json", free)
    val t1 = System.nanoTime()
    System.err.println("free: ${free.events.size} events, ${free.mistakes.size} mistakes, ${(t1 - loaded) / 1000000} ms")

    val first = index.words.first { it.surah == 36 && it.ayah == 1 && it.end > it.start }
    val last = index.words.last { it.surah == 36 && it.ayah == 5 && it.end > it.start }
    val passage = Pair(WordRef(first.surah, first.ayah, first.word), WordRef(last.surah, last.ayah, last.word))
    val mem = runSession(index, phrases, chunks, "memorization", passage)
    writeSession("${outPrefix}_session_mem_36_1_5.json", mem)
    val t2 = System.nanoTime()
    System.err.println("mem: ${mem.events.size} events, ${mem.mistakes.size} mistakes, ${(t2 - t1) / 1000000} ms")
    System.err.println("total ${(t2 - t0) / 1000000} ms")
}
