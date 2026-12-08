package tilawa.core

// Port of packages/core/src/{events,evidence,reference,ctc,align,fuzzy}.ts. Pure Kotlin, no JVM-only APIs beyond kotlin.math/StrictMath-equivalents.
// Maths: JS Math.* on V8 is fdlibm, so StrictMath is used throughout (Android's java.lang.StrictMath is available).

import java.util.IdentityHashMap

const val EVENT_SCHEMA_VERSION = 1

data class WordRef(val surah: Int, val ayah: Int, val word: Int)
data class WordSpan(val start: WordRef, val end: WordRef)

data class PositionCandidate(
    val word: WordRef, val span: WordSpan, val confidence: Double, val cost: Double, val per: Double,
    val prefix: String? = null,
)

enum class TrackerState(val js: String) { ACQUIRING("acquiring"), LOCKED("locked"), AMBIGUOUS("ambiguous"), LOST("lost") }

data class PositionEvent(
    val timeMs: Double, val referenceVersion: String, val expected: WordRef?, val observed: List<PositionCandidate>,
    val state: TrackerState, val hold: String? = null, val relocated: Pair<WordRef, WordRef>? = null,
    val spanHold: Boolean = false, val withdrawn: List<WordRef>? = null, val hypotheses: List<PositionCandidate>? = null,
)

class CheckerEvent(
    val id: String, val timeMs: Double, val state: String, val errorClass: String, val location: WordRef,
    val expected: String? = null, val observed: String? = null, val confidence: Double, val occurrence: Int? = null,
    val due: Boolean = false,
)

class DecodedPhoneme(val p: Char, val start: Int, val end: Int, val conf: Double)

class TopKPosteriors(val k: Int, val startFrame: Int, val nFrames: Int, val ids: IntArray, val probs: DoubleArray)

class PhonemeEvidence(
    val inventory: String, val frameMs: Int, val phonemes: List<DecodedPhoneme>, val posteriors: TopKPosteriors? = null,
    val decodedTo: Int? = null,
)

class EvidenceError(msg: String) : RuntimeException(msg)

// ---------------- reference.ts ----------------

class ReferenceWord(val surah: Int, val ayah: Int, val word: Int, val start: Int, val end: Int)

class ReferenceIndex(
    val version: String, val inventoryId: String, val tokens: Set<Char>, val phonemes: String, val words: List<ReferenceWord>,
    val wordForms: List<List<String>>, val isolatedWordForms: List<String>, val wordText: List<String>,
) {
    val gramSize = 4
    val grams: HashMap<String, ArrayList<Int>> = HashMap()
    private val starts: IntArray = IntArray(words.size) { words[it].start }
    init {
        var i = 0
        while (i + gramSize <= phonemes.length) {
            grams.getOrPut(phonemes.substring(i, i + gramSize)) { ArrayList() }.add(i)
            i++
        }
    }
    fun wordAt(offset: Int): Int {
        var lo = 0; var hi = starts.size - 1
        while (lo < hi) { val mid = (lo + hi + 1) shr 1; if (starts[mid] <= offset) lo = mid else hi = mid - 1 }
        return lo
    }
}

private fun plainOnset(connected: String, iso: String?): String? {
    if (connected.isEmpty() || iso.isNullOrEmpty() || connected[0] != iso[0]) return null
    fun run(s: String): Int { var n = 1; while (n < s.length && s[n] == s[0]) n++; return n }
    val extra = run(connected) - run(iso)
    return if (extra > 0) connected.substring(extra) else null
}

@Suppress("UNCHECKED_CAST")
fun loadReferenceIndex(asset: Map<String, Any?>): ReferenceIndex {
    val words = ArrayList<ReferenceWord>(); val wordForms = ArrayList<List<String>>()
    val iso = ArrayList<String>(); val wordText = ArrayList<String>()
    val sb = StringBuilder()
    for (ayah in asset["ayahs"] as List<Map<String, Any?>>) {
        val base = sb.length
        val w = ayah["w"] as List<String>; val o = (ayah["o"] as List<Double>).map { it.toInt() }
        val p = ayah["p"] as String; val isoA = ayah["iso"] as List<String>
        val s = (ayah["s"] as Double).toInt(); val a = (ayah["a"] as Double).toInt()
        w.forEachIndexed { i, text ->
            val end = if (i + 1 < o.size) o[i + 1] else p.length
            words.add(ReferenceWord(s, a, i + 1, base + o[i], base + end))
            val connected = p.substring(o[i], end)
            // new Set([...].filter(truthy)): insertion-ordered unique
            val forms = LinkedHashSet<String>()
            for (f in listOf<String?>(connected, isoA.getOrNull(i), plainOnset(connected, isoA.getOrNull(i)))) if (!f.isNullOrEmpty()) forms.add(f)
            wordForms.add(forms.toList())
            iso.add(isoA[i]); wordText.add(text)
        }
        sb.append(p)
    }
    val inv = asset["inventory"] as Map<String, Any?>
    return ReferenceIndex(asset["version"] as String, inv["id"] as String, (inv["tokens"] as String).toSet(), sb.toString(), words, wordForms, iso, wordText)
}

// ---------------- ctc.ts ----------------

private const val MIN_P = 1e-6

fun logAdd(a: Double, b: Double): Double {
    if (a == Double.NEGATIVE_INFINITY) return b
    if (b == Double.NEGATIVE_INFINITY) return a
    return if (a > b) a + StrictMath.log1p(StrictMath.exp(b - a)) else b + StrictMath.log1p(StrictMath.exp(a - b))
}

class IntPair(val a: Int, val b: Int)

private fun repeatBack(repeats: List<IntPair>?, L: Int): Array<IntArray>? {
    if (repeats.isNullOrEmpty() || L == 0) return null
    val S = 2 * L + 1
    val lists = Array(L) { ArrayList<Int>() }; val seen = Array(L) { HashSet<Int>() }
    var any = false
    for (r in repeats) {
        val start = r.a; val end = r.b
        if (start < 0 || end < start || end >= L) continue
        fun add(state: Int) {
            if (state < 0 || state >= S || state == 2 * start + 1 || seen[start].contains(state)) return
            seen[start].add(state); lists[start].add(state); any = true
        }
        add(2 * end + 1); add(2 * end + 2)
    }
    return if (any) Array(L) { lists[it].toIntArray() } else null
}

fun ctcNll(rowAt: (Int) -> DoubleArray, labels: IntArray, from0: Int, to: Int, repeats: List<IntPair>? = null, cut: IntPair? = null): Double {
    var from = from0
    val L = labels.size
    if (cut != null && from >= cut.a && from < cut.b) from = cut.b
    if (to <= from) return if (L > 0) Double.POSITIVE_INFINITY else 0.0
    val S = 2 * L + 1
    val token = IntArray(S); val skips = BooleanArray(S)
    var s0 = 1
    while (s0 < S) { token[s0] = labels[(s0 - 1) shr 1]; s0 += 2 }
    s0 = 3
    while (s0 < S) { skips[s0] = token[s0] != token[s0 - 2]; s0 += 2 }
    val back = repeatBack(repeats, L)
    var prev = DoubleArray(S) { Double.NEGATIVE_INFINITY }
    var next = DoubleArray(S)
    val r0 = rowAt(from)
    prev[0] = r0[0]
    if (L > 0) prev[1] = r0[token[1]]
    var f = from + 1
    while (f < to) {
        if (cut != null && f >= cut.a && f < cut.b) { f++; continue }
        val row = rowAt(f)
        next[0] = prev[0] + row[0]
        for (s in 1 until S) {
            var a = logAdd(prev[s], prev[s - 1])
            if (skips[s]) a = logAdd(a, prev[s - 2])
            if (back != null && (s and 1) == 1) {
                val extra = back[(s - 1) shr 1]
                for (k in extra.indices) a = logAdd(a, prev[extra[k]])
            }
            next[s] = a + row[token[s]]
        }
        val swap = prev; prev = next; next = swap
        f++
    }
    val end = if (L > 0) logAdd(prev[S - 1], prev[S - 2]) else prev[0]
    return -end
}

class PosteriorFrames(private val size: Int, private val boundaryId: Int? = null) {
    private var ids = ArrayList<Int>()
    private var probs = ArrayList<Double>()
    private var k = 0
    private var start = -1
    private val cache = HashMap<Int, DoubleArray>()
    private class Chain(val from: Int, val nll: Double)
    private val chains = HashMap<String, Chain>()

    val startFrame get() = start
    val endFrame: Double get() = start + ids.size.toDouble() / maxOf(1, k)
    val endFrameInt: Int get() = start + ids.size / maxOf(1, k)

    fun append(p: TopKPosteriors) {
        if (p.ids.size != p.nFrames * p.k || p.probs.size != p.nFrames * p.k) throw EvidenceError("Posterior rows size mismatch")
        if (k != 0 && p.k != k) throw EvidenceError("Posterior k changed")
        if (start != -1 && p.startFrame.toDouble() != endFrame) throw EvidenceError("Posterior rows start at frame ${p.startFrame}, expected $endFrame")
        for (i in p.ids.indices) if (p.ids[i] < 0 || p.ids[i] > size) throw EvidenceError("Posterior token id out of range")
        if (start == -1) start = p.startFrame
        k = p.k
        for (i in p.ids.indices) { ids.add(p.ids[i]); probs.add(p.probs[i]) }
    }

    fun dropBefore(frame: Int) {
        val drop = minOf(ids.size / maxOf(1, k), frame - start)
        if (drop <= 0) return
        ids = ArrayList(ids.subList(drop * k, ids.size)); probs = ArrayList(probs.subList(drop * k, probs.size))
        start += drop
        cache.keys.removeAll { it < start }
        chains.entries.removeAll { it.value.from < start }
    }

    fun lists(frame: Int, id: Int): Boolean {
        val r = (frame - start) * k
        for (c in 0 until k) if (ids.getOrNull(r + c) == id) return true
        return false
    }

    fun row(frame: Int): DoubleArray {
        cache[frame]?.let { return it }
        val r = (frame - start) * k
        val p = DoubleArray(size + 1)
        var listed = 0.0
        var unlisted = size + 1
        for (c in 0 until k) {
            val id = ids[r + c]
            if (p[id] == 0.0) unlisted--
            p[id] += probs[r + c]
            listed += probs[r + c]
        }
        val rest = if (unlisted != 0) maxOf(0.0, 1 - listed) / unlisted else 0.0
        var total = 0.0
        for (i in 0..size) { if (p[i] == 0.0) p[i] = rest; total += p[i] }
        val b = boundaryId
        if (b != null && b > 0 && b <= size) { p[0] += p[b]; p[b] = 0.0 }
        val row = DoubleArray(size + 1)
        for (i in 0..size) row[i] = StrictMath.log(maxOf(MIN_P, p[i] / total))
        cache[frame] = row
        return row
    }

    fun nll(labels: IntArray, from: Int, to: Int, repeats: List<IntPair>? = null, cut: IntPair? = null): Double {
        if (repeats != null || cut != null || from < start) return ctcNll({ row(it) }, labels, from, to, repeats, cut)
        val key = "$from $to ${labels.joinToString(",")}"
        chains[key]?.let { return it.nll }
        val nll = ctcNll({ row(it) }, labels, from, to)
        if (chains.size >= 4096) chains.clear()
        chains[key] = Chain(from, nll)
        return nll
    }
}

// ---------------- align.ts ----------------

enum class OpKind(val js: String) { MATCH("match"), SUB("sub"), DEL("del"), INS("ins") }
class AlignmentOp(val op: OpKind, val ref: Char = ' ', val obs: Char = ' ', var refAt: Int = 0, val obsAt: Int = 0)

fun alignExact(ref: String, obs: String): List<AlignmentOp> {
    val n = ref.length; val m = obs.length
    val d = IntArray((n + 1) * (m + 1))
    fun at(i: Int, j: Int) = i * (m + 1) + j
    for (i in 0..n) d[at(i, 0)] = i
    for (j in 0..m) d[at(0, j)] = j
    for (i in 1..n) for (j in 1..m) {
        val diag = d[at(i - 1, j - 1)] + (if (ref[i - 1] == obs[j - 1]) 0 else 1)
        d[at(i, j)] = minOf(diag, d[at(i - 1, j)] + 1, d[at(i, j - 1)] + 1)
    }
    val ops = ArrayList<AlignmentOp>()
    var i = n; var j = m
    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && d[at(i, j)] == d[at(i - 1, j - 1)] + (if (ref[i - 1] == obs[j - 1]) 0 else 1)) {
            ops.add(if (ref[i - 1] == obs[j - 1]) AlignmentOp(OpKind.MATCH, ref = ref[i - 1], refAt = i - 1, obsAt = j - 1)
            else AlignmentOp(OpKind.SUB, ref = ref[i - 1], obs = obs[j - 1], refAt = i - 1, obsAt = j - 1))
            i--; j--
        } else if (i > 0 && d[at(i, j)] == d[at(i - 1, j)] + 1) {
            ops.add(AlignmentOp(OpKind.DEL, ref = ref[i - 1], refAt = i - 1)); i--
        } else {
            ops.add(AlignmentOp(OpKind.INS, obs = obs[j - 1], obsAt = j - 1)); j--
        }
    }
    ops.reverse()
    return ops
}

// ---------------- fuzzy.ts ----------------

const val UNIT = 10
private const val LENGTH_CHANGE = 2
private const val CONFUSABLE = 5
private const val SHORT_VOWEL = 5
private val MADD_LETTERS = setOf('ا', 'ۦ', 'ۥ', 'A', 'I', 'U')   // "aa","ii","uu" in the TS can never equal a single code unit
private val SHORT_VOWELS = setOf('َ', 'ُ', 'ِ', 'a', 'i', 'u')
private const val WORD_BOUNDARY = '|'
private val confusable: Set<String> = listOf("هح", "عء", "صس", "ضد", "طت", "قك", "ذز", "ثس").flatMap { listOf("${it[0]}${it[1]}", "${it[1]}${it[0]}") }.toSet()
val CONSONANTS: Set<Char> = "ءبتثجحخدذرزسشصضطظعغفقكلمنهوي".toSet()

fun subCost(ref: Char, obs: Char): Int {
    if (ref == obs) return 0
    if (confusable.contains("$ref$obs")) return CONFUSABLE
    if (SHORT_VOWELS.contains(ref) && SHORT_VOWELS.contains(obs)) return SHORT_VOWEL
    return UNIT
}

private val GHUNNA_RUNS = setOf('ں', '۾')
private val GHUNNA_DOUBLED = setOf('ن', 'م')

private fun isLengthening(p: Char, run: Double): Boolean {
    if (MADD_LETTERS.contains(p) || GHUNNA_RUNS.contains(p)) return run >= 2
    if (GHUNNA_DOUBLED.contains(p)) return run >= 3
    return false
}

private val HELD: Set<Char> = MADD_LETTERS + GHUNNA_RUNS
fun isHeld(p: Char) = HELD.contains(p)

fun collapseHeld(tokens: List<Char>): List<Char> {
    val out = ArrayList<Char>()
    var i = 0
    while (i < tokens.size) {
        var j = i
        while (j < tokens.size && tokens[j] == tokens[i]) j++
        val run = j - i
        val keep = if (HELD.contains(tokens[i])) 1 else if (GHUNNA_DOUBLED.contains(tokens[i]) && run >= 3) 2 else run
        for (k in 0 until keep) out.add(tokens[i])
        i = j
    }
    return out
}

private fun indelCost(p: Char, lengthening: Boolean): Int {
    if (lengthening) return LENGTH_CHANGE
    if (p == WORD_BOUNDARY) return LENGTH_CHANGE
    if (SHORT_VOWELS.contains(p)) return SHORT_VOWEL
    return UNIT
}

private fun runAt(s: String, k: Int): Int {
    var a = k; var b = k
    while (a > 0 && s[a - 1] == s[k]) a--
    while (b + 1 < s.length && s[b + 1] == s[k]) b++
    return b - a + 1
}

fun insertionCost(ref: String, at: Int, p: Char, end: Int = ref.length): Int {
    val before = if (at > 0 && ref[at - 1] == p) runAt(ref, at - 1) else 0
    val after = if (at < end && at < ref.length && ref[at] == p) runAt(ref, at) else 0
    return indelCost(p, isLengthening(p, (maxOf(before, after) + 1).toDouble()))
}

fun deletionCost(ref: String, at: Int): Int = indelCost(ref[at], isLengthening(ref[at], runAt(ref, at).toDouble()))

class SpanAlignment(val start: Int, val end: Int, val cost: Int, val per: Double, val path: List<AlignmentOp>)

private const val INF = Double.POSITIVE_INFINITY
private val codes = LinkedHashMap<Char, Int>()
private val codeList = ArrayList<Char>()
private fun tokenCode(p: Char): Int = codes.getOrPut(p) { codeList.add(p); codeList.size - 1 }
private class SubRow(val row: DoubleArray, val filled: Int)
private val subRows = ArrayList<SubRow?>()
private const val EDIT = 9.5367431640625e-7   // 2 ** -20
const val MID_WORD_START = 10

private fun subTable(refCode: Int): DoubleArray {
    val have = subRows.getOrNull(refCode)
    if (have != null && have.filled == codes.size) return have.row
    val ref = codeList[refCode]
    val row = DoubleArray(codes.size)
    for ((obs, c) in codes) row[c] = if (ref == obs) 0.0 else subCost(ref, obs) + EDIT
    while (subRows.size <= refCode) subRows.add(null)
    subRows[refCode] = SubRow(row, codes.size)
    return row
}

class AlignOptions(val conf: DoubleArray? = null, val strictStart: Boolean = false)

fun jsRound(x: Double): Double = StrictMath.floor(x + 0.5)

class GrowingFit(private val ref: String, private val lo: Int, private val hi: Int) {
    private val n = hi - lo
    private val del = DoubleArray(n + 1).also { for (i in 1..n) it[i] = deletionCost(ref, lo + i - 1) + EDIT }
    private var col = DoubleArray(n + 1) { INF }.also { it[0] = 0.0 }
    private var cost = 0.0
    var heard = 0; private set
    fun push(p: Char) {
        val next = DoubleArray(n + 1)
        next[0] = col[0] + (insertionCost(ref, lo, p, hi) + EDIT)
        var min = next[0]
        for (i in 1..n) {
            val r = ref[lo + i - 1]
            var v = col[i] + (insertionCost(ref, lo + i, p, hi) + EDIT)
            val sub = col[i - 1] + (if (r == p) 0.0 else subCost(r, p) + EDIT)
            if (sub < v) v = sub
            val gap = next[i - 1] + del[i]
            if (gap < v) v = gap
            next[i] = v
            if (v < min) min = v
        }
        col = next; cost = min; heard++
    }
    fun cost(): Int? = if (cost < INF) StrictMath.floor(cost).toInt() else null
}

fun growingFit(ref: String, lo: Int, hi: Int) = GrowingFit(ref, lo, hi)

private fun indelFloor(p: Char) = indelCost(p, isLengthening(p, Double.POSITIVE_INFINITY))

class FitBound(val start: Int, val bound: Double)

fun fitBounds(ref: String, starts: IntArray, end: (Int) -> Int, obs: String, bar: Double): List<FitBound> {
    val m = obs.length
    val found = ArrayList<FitBound>()
    val floor = DoubleArray(m) { indelFloor(obs[it]).toDouble() }
    val plain = DoubleArray(m) { indelCost(obs[it], false).toDouble() }
    val subs = HashMap<Char, DoubleArray>()
    fun subRow(r: Char): DoubleArray = subs.getOrPut(r) { DoubleArray(m) { j -> subCost(r, obs[j]).toDouble() } }
    val rows = ArrayList<DoubleArray>()
    rows.add(DoubleArray(m + 1))
    for (j in 1..m) rows[0][j] = rows[0][j - 1] + floor[j - 1]
    fun walk(a: Int, b: Int, depth: Int, best: Double) {
        if (best < bar) { for (k in a until b) found.add(FitBound(starts[k], best)); return }
        val row = rows[depth]
        if (rows.size <= depth + 1) rows.add(DoubleArray(m + 1))
        val next = rows[depth + 1]
        var k = a
        while (k < b) {
            val s = starts[k]
            val e = end(s)
            if (s + depth >= e) { k++; continue }
            val r = ref[s + depth]
            var l = k + 1
            while (l < b && starts[l] + depth < end(starts[l]) && ref[starts[l] + depth] == r) l++
            val one = l - k == 1
            val del = if (one) deletionCost(ref, s + depth).toDouble() else indelFloor(r).toDouble()
            val sub = subRow(r)
            val at = s + depth + 1
            val before = ref[at - 1]; val after: Char? = if (at < e) ref[at] else null
            next[0] = row[0] + del
            var min = next[0]
            for (j in 1..m) {
                val p = obs[j - 1]
                var v = row[j] + del
                val d = row[j - 1] + sub[j - 1]
                if (d < v) v = d
                val ins = next[j - 1] + (if (!one) floor[j - 1] else if (p == before || p == after) insertionCost(ref, at, p, e).toDouble() else plain[j - 1])
                if (ins < v) v = ins
                next[j] = v
                if (v < min) min = v
            }
            if (min < bar) walk(k, l, depth + 1, minOf(best, next[m]))
            k = l
        }
    }
    walk(0, starts.size, 0, rows[0][m])
    return found.sortedBy { it.bound }   // stable, as Array.prototype.sort
}

fun alignSubstring(ref: String, lo: Int, hi: Int, obs: String, isStart: (Int) -> Boolean, options: AlignOptions = AlignOptions()): SpanAlignment? {
    val n = hi - lo; val m = obs.length; val w = m + 1
    val d = DoubleArray((n + 1) * w)
    fun at(i: Int, j: Int) = i * w + j
    fun r(i: Int) = ref[lo + i - 1]
    fun insCost(i: Int, j: Int) = insertionCost(ref, lo + i, obs[j - 1], hi) + EDIT
    fun delCost(i: Int) = deletionCost(ref, lo + i - 1) + EDIT
    fun sub(i: Int, j: Int) = if (r(i) == obs[j - 1]) 0.0 else subCost(r(i), obs[j - 1]) + EDIT
    fun startCost(i: Int): Double = if (isStart(lo + i)) 0.0 else if (options.strictStart) INF else MID_WORD_START.toDouble()
    val skip = DoubleArray(m + 1) { INF }
    skip[0] = 0.0
    options.conf?.let { for (j in 1..m) skip[j] = skip[j - 1] + jsRound(UNIT * it[j - 1]) + EDIT }
    val obsCode = IntArray(m + 1); val insBase = DoubleArray(m + 1)
    for (j in 1..m) { obsCode[j] = tokenCode(obs[j - 1]); insBase[j] = indelCost(obs[j - 1], false) + EDIT }
    for (i in 0..n) {
        val start = startCost(i)
        val row = i * w
        d[row] = start
        val prevCode = if (lo + i > 0) tokenCode(ref[lo + i - 1]) else -1
        val nextCode = if (lo + i < hi) tokenCode(ref[lo + i]) else -1
        val del = if (i > 0) delCost(i) else INF
        val subRow = if (i > 0) subTable(prevCode) else null
        for (j in 1..m) {
            val c = obsCode[j]
            val ins = if (c == prevCode || c == nextCode) insCost(i, j) else insBase[j]
            var best = minOf(d[row + j - 1] + ins, start + skip[j])
            if (subRow != null) best = minOf(best, d[row - w + j - 1] + subRow[c], d[row - w + j] + del)
            d[row + j] = best
        }
    }
    var endI = -1
    for (i in 0..n) if (endI == -1 || d[at(i, m)] < d[at(endI, m)]) endI = i
    if (endI == -1 || d[at(endI, m)] >= INF) return null
    val ops = ArrayList<AlignmentOp>()
    var i = endI; var j = m
    while (j > 0) {
        val here = d[at(i, j)]
        if (here == startCost(i) + skip[j]) {
            for (k in j downTo 1) ops.add(AlignmentOp(OpKind.INS, obs = obs[k - 1], obsAt = k - 1))
            break
        }
        if (i > 0 && j > 0 && here == d[at(i - 1, j - 1)] + sub(i, j)) {
            ops.add(if (r(i) == obs[j - 1]) AlignmentOp(OpKind.MATCH, ref = r(i), refAt = i - 1, obsAt = j - 1)
            else AlignmentOp(OpKind.SUB, ref = r(i), obs = obs[j - 1], refAt = i - 1, obsAt = j - 1))
            i--; j--
        } else if (i > 0 && here == d[at(i - 1, j)] + delCost(i)) {
            ops.add(AlignmentOp(OpKind.DEL, ref = r(i), refAt = i - 1)); i--
        } else {
            ops.add(AlignmentOp(OpKind.INS, obs = obs[j - 1], obsAt = j - 1)); j--
        }
    }
    ops.reverse()
    for (o in ops) if (o.op != OpKind.INS) o.refAt -= i
    val length = endI - i
    val edits = ops.count { it.op != OpKind.MATCH }
    return SpanAlignment(lo + i, lo + endI, StrictMath.floor(d[at(endI, m)]).toInt(), if (length != 0) edits.toDouble() / length else if (edits != 0) INF else 0.0, ops)
}
