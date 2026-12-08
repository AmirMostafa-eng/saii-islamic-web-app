package tilawa.core

// Port of slot-spans.ts and the minGapFrames helper of gap-decode.ts.

fun minGapFrames(frameMs: Int): Int = maxOf(1, jsRound(300.0 * 1.0 / frameMs).toInt())   // (GAP_PAD_S * 1000) / frameMs

class SlotSpan(val starts: List<Int>, val length: Int, val slots: List<Int>)

private class AyahInfo(val surah: Int, val ayah: Int, val lo: Int, val n: Int, val sk: List<String>)

private val slotCache = java.util.WeakHashMap<ReferenceIndex, List<SlotSpan>>()

private fun compat(ayahs: List<AyahInfo>, i: Int, j: Int): List<Int>? {
    val a = ayahs.getOrNull(i); val b = ayahs.getOrNull(j)
    if (a == null || b == null || a.n != b.n || a.n == 0) return null
    val diffs = ArrayList<Int>()
    for (k in 0 until a.n) if (a.sk[k] != b.sk[k]) diffs.add(k)
    return if (diffs.size <= 1) diffs else null
}

private fun consecutive(ayahs: List<AyahInfo>, prev: Int, next: Int): Boolean {
    val a = ayahs.getOrNull(prev); val b = ayahs.getOrNull(next)
    return a != null && b != null && a.surah == b.surah && b.ayah == a.ayah + 1
}

fun spanId(span: SlotSpan): String = "${span.starts.joinToString(",")}:${span.length}"

fun longestSpanAt(spans: List<SlotSpan>, word: Int): SlotSpan? {
    var best: SlotSpan? = null
    for (span in spans) {
        if (!span.starts.any { word >= it && word < it + span.length }) continue
        if (best == null || span.length > best.length) best = span
    }
    return best
}

fun slotSpans(index: ReferenceIndex): List<SlotSpan> {
    slotCache[index]?.let { return it }
    val text = index.wordText
    if (text.size != index.words.size) { slotCache[index] = emptyList(); return emptyList() }
    val ayahs = ArrayList<AyahInfo>()
    var lo = 0
    var i0 = 0
    while (i0 < index.words.size) {
        val w = index.words[i0]
        var j = i0 + 1
        while (j < index.words.size && index.words[j].surah == w.surah && index.words[j].ayah == w.ayah) j++
        val sk = ArrayList<String>()
        for (k in i0 until j) sk.add(letterSkeleton(text.getOrElse(k) { "" }))
        ayahs.add(AyahInfo(w.surah, w.ayah, lo, j - i0, sk))
        lo = j; i0 = j
    }
    val groups = LinkedHashMap<String, ArrayList<Int>>()
    ayahs.forEachIndexed { i, a ->
        for (k in 0 until a.n) {
            val key = "${a.n}\u0000$k\u0000${a.sk.subList(0, k).joinToString("\u0000")}\u0000${a.sk.subList(k + 1, a.sk.size).joinToString("\u0000")}"
            groups.getOrPut(key) { ArrayList() }.add(i)
        }
    }
    val runs = LinkedHashMap<String, SlotSpan>()
    for (idxs in groups.values) {
        val uniq = LinkedHashSet(idxs).toList().sorted()
        for (a in uniq.indices) for (b in a + 1 until uniq.size) {
            val diff = compat(ayahs, uniq[a], uniq[b])
            if (diff == null || diff.size != 1) continue
            var i = uniq[a]; var j = uniq[b]
            while (i > 0 && j > 0 && consecutive(ayahs, i - 1, i) && consecutive(ayahs, j - 1, j) && compat(ayahs, i - 1, j - 1) != null) { i--; j-- }
            val slots = ArrayList<Int>()
            var words = 0; var ii = i; var jj = j; var ayahsN = 0
            while (ii < ayahs.size && jj < ayahs.size) {
                if (ayahsN != 0 && (!consecutive(ayahs, ii - 1, ii) || !consecutive(ayahs, jj - 1, jj))) break
                val d = compat(ayahs, ii, jj) ?: break
                for (k in d) slots.add(words + k)
                words += ayahs[ii].n
                ayahsN++; ii++; jj++
            }
            if (words < 4 || slots.isEmpty()) continue
            val starts = listOf(ayahs[i].lo, ayahs[j].lo).sorted()
            val span = SlotSpan(starts, words, slots)
            runs[spanId(span)] = span
        }
    }
    val out = runs.values.toList()
    slotCache[index] = out
    return out
}

class SubstringFit(val edits: Double, val phones: Int, val end: Int)

fun wordSubstringCost(word: String, heard: String, tail: Boolean = false): SubstringFit? {
    if (word.isEmpty() || heard.isEmpty()) return null
    val n = word.length; val m = heard.length
    var best = Double.POSITIVE_INFINITY; var phones = 0; var end = 0
    for (s in 0 until m) {
        val len = m - s
        var prev = DoubleArray(len + 1) { Double.POSITIVE_INFINITY }
        prev[0] = 0.0
        for (i in 1..n) {
            val cur = DoubleArray(len + 1) { Double.POSITIVE_INFINITY }
            cur[0] = prev[0] + deletionCost(word, i - 1)
            for (j in 1..len) {
                val h = heard[s + j - 1]
                val sub = prev[j - 1] + subCost(word[i - 1], h)
                val del = prev[j] + deletionCost(word, i - 1)
                val ins = cur[j - 1] + insertionCost(word, i, h, n)
                cur[j] = minOf(sub, del, ins)
            }
            prev = cur
        }
        for (j in 1..len) {
            if ((!tail || s + j >= m - 2) && prev[j] < best) { best = prev[j]; phones = j; end = s + j }
        }
    }
    if (best.isInfinite() || best.isNaN()) return null
    return SubstringFit(best / UNIT, phones, end)
}

class ContinuationPick(val id: Int, val edits: Double, val phones: Int)
class ContinuationCandidate(val id: Int, val phonemes: String)

fun continuationDecision(heard: String, candidates: List<ContinuationCandidate>, current: Int, margin: (Int) -> Double, maxCost: Double): ContinuationPick? {
    if (heard.length < 4 || candidates.size < 2) return null
    class Scored(val id: Int, val edits: Double, val phones: Int, val per: Double)
    val scored = ArrayList<Scored>()
    for (c in candidates) {
        if (c.phonemes.isEmpty()) return null
        val fit = wordSubstringCost(c.phonemes, heard, true) ?: return null
        scored.add(Scored(c.id, fit.edits, fit.phones, fit.edits / c.phonemes.length))
    }
    val cur = scored.find { it.id == current } ?: return null
    fun beats(a: Scored, b: Scored) = a.edits + margin(maxOf(1, a.phones)) <= b.edits
    if (cur.per <= maxCost && scored.all { it.id == current || !beats(it, cur) }) return ContinuationPick(current, cur.edits, cur.phones)
    val winners = scored.filter { s -> s.id != current && s.per <= maxCost && beats(s, cur) && scored.all { o -> o.id == s.id || beats(s, o) } }
    if (cur.per > maxCost && winners.size == 1) return ContinuationPick(winners[0].id, winners[0].edits, winners[0].phones)
    return null
}
