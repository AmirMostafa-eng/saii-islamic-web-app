package tilawa.poc

// Drives tilawa.reveal.RevealPolicy over recorded engine events, mirroring glue/replay.ts exactly (same clock rules,
// same tick placement, same log shape) so the two action logs can be compared.

import tilawa.reveal.RevealAction
import tilawa.reveal.RevealPolicy
import tilawa.reveal.RevealWord
import java.io.File

private fun asMap(x: Any?): Map<String, Any?> = x as Map<String, Any?>
private fun asList(x: Any?): List<Any?> = x as List<Any?>
private fun asInt(x: Any?): Int = (x as Double).toInt()
private fun asDouble(x: Any?): Double = x as Double

private class Ev(val type: String, val timeMs: Long, val state: String, val errorClass: String, val ayah: Int, val word: Int, val confidence: Double)

private fun synthetic(name: String): List<Ev> {
    fun pos(t: Long, ayah: Int, word: Int) = Ev("position", t, "locked", "", ayah, word, 1.0)
    return when (name) {
        "back-inside-ayah" -> listOf(pos(1000, 3, 1), pos(2000, 3, 2), pos(3000, 3, 1))
        "back-earlier-ayah" -> listOf(pos(1000, 3, 1), pos(2000, 3, 2), pos(3000, 2, 1))
        "double-back" -> listOf(pos(1000, 3, 1), pos(2000, 3, 2), pos(3000, 3, 1), pos(3300, 3, 1))
        "last-word" -> listOf(pos(1000, 5, 2), pos(2000, 5, 3), pos(4000, 5, 3))
        else -> throw IllegalArgumentException("unknown scenario $name")
    }
}

private fun fromFile(path: String): List<Ev> {
    val j = asMap(Json.parse(File(path).readText(Charsets.UTF_8)))
    val out = ArrayList<Ev>()
    for (e in asList(j["events"])) {
        val m = asMap(e)
        val type = m["type"] as String
        if (type != "position" && type != "checker") { out.add(Ev(type, (m["timeMs"] as? Double)?.toLong() ?: 0L, "", "", 0, 0, 0.0)); continue }
        val timeMs = asDouble(m["timeMs"]).toLong()
        if (type == "position") {
            val obs = asList(m["observed"])
            if (obs.isEmpty()) { out.add(Ev(type, timeMs, m["state"] as String, "", 0, 0, 0.0)); continue }
            val top = asMap(obs[0])
            val w = asMap(top["word"])
            out.add(Ev(type, timeMs, m["state"] as String, "", asInt(w["ayah"]), asInt(w["word"]), asDouble(top["confidence"])))
        } else {
            val loc = asMap(m["location"])
            out.add(Ev(type, timeMs, m["state"] as String, m["errorClass"] as String, asInt(loc["ayah"]), asInt(loc["word"]), 0.0))
        }
    }
    return out
}

private fun actionJson(a: RevealAction): String {
    val sb = StringBuilder("{\"at\":").append(a.at).append(",\"kind\":")
    sb.append('"').append(a.kind).append('"')
    if (a.word != null) sb.append(",\"word\":\"").append(a.word).append('"')
    if (a.said != null) sb.append(",\"said\":\"").append(a.said).append('"') else sb.append(",\"said\":null")
    if (a.note != null) sb.append(",\"note\":\"").append(a.note).append('"')
    sb.append('}')
    return sb.toString()
}

fun main(args: Array<String>) {
    val refPath = args[0]
    val evPath = args[1]
    val outPath = args[2]
    val scenario = args.getOrNull(3)

    val ref = asMap(Json.parse(File(refPath).readText(Charsets.UTF_8)))
    val list = ArrayList<RevealWord>()
    for (a in asList(ref["ayahs"])) {
        val m = asMap(a)
        if (asInt(m["s"]) != 36) continue
        val ayah = asInt(m["a"])
        if (ayah < 1 || ayah > 5) continue
        val w = asList(m["w"])
        for (i in w.indices) list.add(RevealWord(ayah, i + 1))
    }

    val events = if (scenario != null) synthetic(scenario) else fromFile(evPath)
    val actions = ArrayList<String>()
    var clock = 0L
    lateinit var pol: RevealPolicy
    pol = RevealPolicy(list, { clock }, { a -> actions.add(actionJson(a)) }, { due ->
        val saidNow = pol.said
        actions.add(
            "{\"at\":" + clock + ",\"kind\":\"resync\"" + (if (due != null) ",\"word\":\"${due.ayah}:${due.word}\"" else "") +
                ",\"said\":" + (if (saidNow != null) "\"${saidNow.ayah}:${saidNow.word}\"" else "null") + "}"
        )
    })
    var nextTick = 0L
    fun tick(until: Long) {
        while (nextTick + 300 <= until) { nextTick += 300; pol.tick() }
    }
    for (ev in events) {
        clock = ev.timeMs
        if (ev.type != "position" && ev.type != "checker") continue
        tick(clock)
        if (ev.type == "position") {
            val observed = if (ev.ayah == 0 && ev.word == 0) null else RevealWord(ev.ayah, ev.word)
            pol.onPosition(ev.state, observed, ev.confidence)
        } else {
            pol.onChecker(RevealWord(ev.ayah, ev.word), ev.state, ev.errorClass)
        }
    }
    clock = (events.lastOrNull()?.timeMs ?: 0L) + 10000
    tick(clock)
    val sb = StringBuilder("{\"scenario\":")
    if (scenario == null) sb.append("null") else sb.append('"').append(scenario).append('"')
    sb.append(",\"actions\":[")
    actions.forEachIndexed { i, a -> if (i > 0) sb.append(','); sb.append(a) }
    sb.append("]}")
    File(outPath).writeText(sb.toString(), Charsets.UTF_8)
    System.err.println("${scenario ?: "stream"}: ${actions.size} actions -> $outPath")
}
