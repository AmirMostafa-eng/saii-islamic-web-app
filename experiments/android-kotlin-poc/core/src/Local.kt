package tilawa.core

// Port of local.ts, noisy-channel.ts (runtime half), parallel-phrases.ts.

private const val JUMP_COST = 2.0 * UNIT
private const val JUMP_DISTANCE = 1e-3
private const val BACK_AYAHS = 2
private const val AHEAD_AYAHS = 2
private const val SURAH_ENTRY = 3.0 * UNIT
private const val RECENT = 16

class LocalPosition(
    val offset: Int, val origin: Int, val edits: Int, val recentCost: Double, val stepCost: Double,
    val wordMatches: Int, val consonantMatches: Int, val previousMatches: Int,
)

class LocalStart(val offset: Int, val origin: Int, val edits: Int, val wordMatches: Int = 0, val consonantMatches: Int = 0)
class PassageSpan(val from: Int, val to: Int)
class LocalSearchOptions(
    val countMatches: Boolean = true, val countConsonants: Boolean = false, val passage: PassageSpan? = null,
    val restartNoEntry: Boolean = false,
)

class LocalSearch(private val index: ReferenceIndex, start: LocalStart, private val options: LocalSearchOptions = LocalSearchOptions()) {
    private val counting = options.countMatches
    private val consonants = options.countConsonants && counting
    private val passage = options.passage
    private val ref = index.phonemes
    private val ayahOfWord = IntArray(index.words.size)
    private val ayahStart = ArrayList<Int>()
    private val ayahEnd = ArrayList<Int>()
    private val wordStarts: HashSet<Int> = HashSet(index.words.map { it.start })
    private val surahFirst: HashSet<Int>
    private var lo = 0
    private var cost = DoubleArray(0)
    private var origin = IntArray(0)
    private var edits = IntArray(0)
    private var matches = IntArray(0)
    private var consonantHits = IntArray(0)
    private var previous = IntArray(0)
    private var best = start.offset
    private var ayah = -1
    private val recent = ArrayList<Double>()

    private fun surahOf(offset: Int) = index.words[index.wordAt(offset)].surah
    private fun entry(offset: Int): Double = if (surahFirst.contains(offset)) SURAH_ENTRY else 0.0
    private fun crossing(offset: Int): Double = if (surahOf(offset) == surahOf(maxOf(0, best - 1))) 0.0 else SURAH_ENTRY
    private fun ayahOf(offset: Int) = ayahOfWord[index.wordAt(maxOf(0, offset - 1))]

    init {
        index.words.forEachIndexed { i, w ->
            val prev = index.words.getOrNull(i - 1)
            if (prev == null || prev.surah != w.surah || prev.ayah != w.ayah) ayahStart.add(w.start)
            ayahOfWord[i] = ayahStart.size - 1
            while (ayahEnd.size < ayahStart.size) ayahEnd.add(0)
            ayahEnd[ayahStart.size - 1] = w.end
        }
        surahFirst = HashSet(index.words.withIndex().filter { (i, w) -> i > 0 && w.surah != index.words[i - 1].surah && w.surah != 9 }.map { it.value.start })
        recentre(start.offset)
        cost[start.offset - lo] = 0.0
        origin[start.offset - lo] = start.origin
        edits[start.offset - lo] = start.edits
        if (counting) matches[start.offset - lo] = start.wordMatches
        if (consonants) consonantHits[start.offset - lo] = start.consonantMatches
    }

    private fun recentre(offset: Int) {
        val a = ayahOf(offset)
        if (a == ayah) return
        ayah = a
        val newLo = ayahStart[maxOf(0, a - BACK_AYAHS)]
        val newHi = ayahEnd[minOf(ayahEnd.size - 1, a + AHEAD_AYAHS)]
        val len = newHi - newLo + 1
        val c = DoubleArray(len) { Double.POSITIVE_INFINITY }
        val o = IntArray(len); val e = IntArray(len)
        val m = IntArray(if (counting) len else 0); val q = IntArray(if (consonants) len else 0); val r = IntArray(if (consonants) len else 0)
        for (i in 0 until len) {
            val old = newLo + i - lo
            if (old >= 0 && old < cost.size) {
                c[i] = cost[old]; o[i] = origin[old]; e[i] = edits[old]
                if (counting) m[i] = matches[old]
                if (consonants) { q[i] = consonantHits[old]; r[i] = previous[old] }
            }
        }
        lo = newLo; cost = c; origin = o; edits = e; matches = m; consonantHits = q; previous = r
    }

    fun step(p: Char) {
        val n = cost.size
        val base = cost[best - lo]
        val jumpsTo: Double = if (passage != null && best >= passage.from && best <= passage.to) passage.to.toDouble() else Double.POSITIVE_INFINITY
        val c = DoubleArray(n); val o = IntArray(n); val e = IntArray(n)
        val m = IntArray(if (counting) n else 0); val q = IntArray(if (consonants) n else 0); val r = IntArray(if (consonants) n else 0)
        for (i in 0 until n) {
            val at = lo + i
            var bc = cost[i] + insertionCost(ref, at, p)
            var bo = origin[i]
            var be = edits[i] + 1
            var bm = if (counting) matches[i] else 0
            var bq = if (consonants) consonantHits[i] else 0
            var br = if (consonants) previous[i] else 0
            if (i > 0) {
                val s = subCost(ref[at - 1], p) + entry(at - 1)
                val edit = if (ref[at - 1] == p) 0 else 1
                val opens = wordStarts.contains(at - 1)
                val hit = if (consonants && edit == 0 && CONSONANTS.contains(p) && (opens || at - 2 < 0 || ref[at - 2] != p)) 1 else 0
                if (cost[i - 1] + s <= bc) {
                    bc = cost[i - 1] + s; bo = origin[i - 1]; be = edits[i - 1] + edit
                    if (counting) bm = (if (opens) 0 else matches[i - 1]) + 1 - edit
                    if (consonants) {
                        bq = (if (opens) 0 else consonantHits[i - 1]) + hit
                        br = if (opens) matches[i - 1] else previous[i - 1]
                    }
                }
                val from = at - 1
                if (from != best && from < jumpsTo && wordStarts.contains(from)) {
                    val en = entry(at - 1)
                    val enter = if (en != 0.0 && !(options.restartNoEntry && crossing(from) == 0.0)) en else 0.0
                    val j = base + JUMP_COST + Math.abs(from - best) * JUMP_DISTANCE + s - en + enter + (if (en != 0.0) 0.0 else crossing(from))
                    if (j < bc) { bc = j; bo = from; be = edit; bm = 1 - edit; bq = hit; br = 0 }
                }
                val d = c[i - 1] + deletionCost(ref, at - 1) + entry(at - 1)
                if (d < bc) {
                    bc = d; bo = o[i - 1]; be = e[i - 1] + 1
                    if (counting) bm = if (opens) 0 else m[i - 1]
                    if (consonants) { bq = if (opens) 0 else q[i - 1]; br = if (opens) m[i - 1] else r[i - 1] }
                }
            }
            c[i] = bc; o[i] = bo; e[i] = be
            if (counting) m[i] = bm
            if (consonants) { q[i] = bq; r[i] = br }
        }
        var k = -1
        for (i in 0 until n) {
            if (k == -1 || c[i] < c[k] || (c[i] == c[k] && Math.abs(lo + i - best - 1) < Math.abs(lo + k - best - 1))) k = i
        }
        val min = c[k]
        for (i in 0 until n) c[i] -= min
        recent.add(min - base)
        if (recent.size > RECENT) recent.removeAt(0)
        cost = c; origin = o; edits = e; matches = m; consonantHits = q; previous = r
        best = lo + k
        recentre(best)
    }

    fun position(): LocalPosition {
        val i = best - lo
        var sum = 0.0
        for (x in recent) sum += x
        val recentCost = if (recent.isNotEmpty()) sum / UNIT / recent.size else 0.0
        return LocalPosition(best, origin[i], edits[i], recentCost, (recent.lastOrNull() ?: 0.0) / UNIT,
            if (counting) matches[i] else 0, if (consonants) consonantHits[i] else 0, if (consonants) previous[i] else 0)
    }

    private class Saved(val lo: Int, val cost: DoubleArray, val origin: IntArray, val edits: IntArray, val matches: IntArray,
                        val consonantHits: IntArray, val previous: IntArray, val best: Int, val ayah: Int, val recent: List<Double>)
    fun save(): Any = Saved(lo, cost, origin, edits, matches, consonantHits, previous, best, ayah, ArrayList(recent))
    fun restore(state: Any) {
        val s = state as Saved
        lo = s.lo; cost = s.cost; origin = s.origin; edits = s.edits; matches = s.matches
        consonantHits = s.consonantHits; previous = s.previous; best = s.best; ayah = s.ayah
        recent.clear(); recent.addAll(s.recent)
    }
}

fun createLocalSearch(index: ReferenceIndex, start: LocalStart, options: LocalSearchOptions = LocalSearchOptions()) = LocalSearch(index, start, options)

// ---------------- noisy-channel.ts (runtime) ----------------

class ChannelCounts(val phones: List<String>, val sub: List<List<Double>>, val del: List<Double>, val ins: List<Double>, val nWritten: Double, val cut: Double)

private const val ALPHA = 0.5
class Channel(val phones: List<String>, val index: Map<String, Int>, val logSub: Array<DoubleArray>, val logDel: DoubleArray, val logIns: DoubleArray, val cut: Double)

fun channelFromCounts(c: ChannelCounts): Channel {
    val n = c.phones.size
    val index = HashMap<String, Int>(); c.phones.forEachIndexed { i, p -> index[p] = i }
    val logSub = ArrayList<DoubleArray>(); val logDel = DoubleArray(n)
    for (w in 0 until n) {
        var total = c.del.getOrElse(w) { 0.0 }
        val rowCounts = c.sub.getOrElse(w) { emptyList() }
        for (h in 0 until n) total += rowCounts.getOrElse(h) { 0.0 }
        val z = total + ALPHA * (n + 1)
        val row = DoubleArray(n)
        for (h in 0 until n) row[h] = StrictMath.log((rowCounts.getOrElse(h) { 0.0 } + ALPHA) / z)
        logDel[w] = StrictMath.log((c.del.getOrElse(w) { 0.0 } + ALPHA) / z)
        logSub.add(row)
    }
    val logIns = DoubleArray(n)
    val zIns = maxOf(1.0, c.nWritten) + ALPHA * n
    for (h in 0 until n) logIns[h] = StrictMath.log((c.ins.getOrElse(h) { 0.0 } + ALPHA) / zIns)
    return Channel(c.phones, index, logSub.toTypedArray(), logDel, logIns, c.cut)
}

private const val NEG = -1e9

fun spanLogP(heard: List<Char>, written: List<Char>, ch: Channel): Double {
    val n = heard.size; val m = written.size
    val hi = IntArray(n) { ch.index[heard[it].toString()] ?: -1 }
    val wi = IntArray(m) { ch.index[written[it].toString()] ?: -1 }
    val w = m + 1
    val dp = DoubleArray((n + 1) * w) { NEG }
    fun at(i: Int, j: Int) = i * w + j
    dp[0] = 0.0
    for (i in 0..n) for (j in 0..m) {
        val cur = dp[at(i, j)]
        if (cur <= NEG / 2) continue
        if (i < n) {
            val h = hi[i]
            val add = if (h < 0) StrictMath.log(ALPHA / (ALPHA * ch.phones.size)) else ch.logIns[h]
            val to = at(i + 1, j)
            if (cur + add > dp[to]) dp[to] = cur + add
        }
        if (j < m) {
            val wr = wi[j]
            val add = if (wr < 0) StrictMath.log(ALPHA / (ALPHA * (ch.phones.size + 1))) else ch.logDel[wr]
            val to = at(i, j + 1)
            if (cur + add > dp[to]) dp[to] = cur + add
        }
        if (i < n && j < m) {
            val h = hi[i]; val wr = wi[j]
            val add = if (h < 0 || wr < 0) StrictMath.log(ALPHA / (ALPHA * (ch.phones.size + 1))) else ch.logSub[wr][h]
            val to = at(i + 1, j + 1)
            if (cur + add > dp[to]) dp[to] = cur + add
        }
    }
    return dp[at(n, m)]
}

// ---------------- parallel-phrases.ts ----------------

const val PHRASE_SWITCH = 4.0
const val PHRASE_PEAK = 0.1
private const val PHRASE = 4
private val MARKS: Set<Char> = "َُِ۪ۦۥاـؙۜ".toSet()

fun letterSkeleton(word: String): String {
    val sb = StringBuilder()
    for (c in word) {
        val code = c.code
        if (code == 0x640 || code in 0x64b..0x65f || code == 0x670 || code in 0x6d6..0x6ed) continue
        sb.append(c)
    }
    val t = StringBuilder()
    for (c in sb) t.append(when (c) { 'ى' -> 'ي'; 'ٱ', 'أ', 'إ', 'آ' -> 'ا'; else -> c })
    return t.toString()
}

private fun consonantsOf(phonemes: String): String { val sb = StringBuilder(); for (c in phonemes) if (!MARKS.contains(c)) sb.append(c); return sb.toString() }

class ParallelPath(val start: Int, val word: Int, val written: String, val alt: String, val altWord: String)

private val parallelCache = java.util.WeakHashMap<ReferenceIndex, Map<Int, List<ParallelPath>>>()

fun parallelPaths(index: ReferenceIndex): Map<Int, List<ParallelPath>> {
    parallelCache[index]?.let { return it }
    val text = index.wordText
    val map = LinkedHashMap<Int, ArrayList<ParallelPath>>()
    if (text.size != index.words.size) { parallelCache[index] = map; return map }
    val skel = text.map { letterSkeleton(it) }
    val phone = index.words.map { index.phonemes.substring(it.start, it.end) }
    val groups = LinkedHashMap<String, ArrayList<Int>>()
    for (i in 0..index.words.size - PHRASE) {
        if (index.words[i].surah != index.words[i + PHRASE - 1].surah) continue
        if (phone.subList(i, i + PHRASE).any { it.isEmpty() }) continue
        for (j in 1 until PHRASE - 1) {
            val key = "$j\u0000${skel.subList(i, i + j).joinToString("\u0000")}\u0000|\u0000${skel.subList(i + j + 1, i + PHRASE).joinToString("\u0000")}"
            groups.getOrPut(key) { ArrayList() }.add(i)
        }
    }
    val seen = HashSet<String>()
    for ((key, starts) in groups) {
        val j = key.substring(0, key.indexOf('\u0000')).toInt()
        val by = LinkedHashMap<String, LinkedHashSet<String>>()
        for (s in starts) by.getOrPut(skel[s + j]) { LinkedHashSet() }.add(phone[s + j])
        if (by.size < 2) continue
        for (s in starts) {
            val mine = consonantsOf(phone[s + j])
            val written = phone.subList(s, s + PHRASE).joinToString("")
            for ((k, forms) in by) {
                if (k == skel[s + j]) continue
                for (altWord in forms) {
                    if (consonantsOf(altWord) == mine || altWord == phone[s + j]) continue
                    val id = "$s\u0000$j\u0000$altWord"
                    if (!seen.add(id)) continue
                    val alt = phone.subList(s, s + j).joinToString("") + altWord + phone.subList(s + j + 1, s + PHRASE).joinToString("")
                    map.getOrPut(s + j) { ArrayList() }.add(ParallelPath(s, s + j, written, alt, altWord))
                }
            }
        }
    }
    parallelCache[index] = map
    return map
}
