package tilawa.core

// Port of checker-lexical.ts.

private val LCONS: Set<Char> = "ءبتثجحخدذرزسشصضطظعغفقكلمنهوي".toSet()
private fun formOf(s: String): String = collapseHeld(s.toList()).joinToString("")
private const val END = 4

private class Residual(val stem: String, val sa: String, val sb: String)
private fun residual(a: String, b: String): Residual? {
    var i = 0
    while (i < a.length && i < b.length && a[i] == b[i]) i++
    val sa = a.substring(i); val sb = b.substring(i)
    if (i == 0 || sa.length > END || sb.length > END || i <= sa.length || i <= sb.length) return null
    return Residual(a.substring(0, i), sa, sb)
}
private fun consonantsOf2(s: String) = s.filter { LCONS.contains(it) }
private fun endSegment(sa: String, sb: String): String? {
    val ca = consonantsOf2(sa); val cb = consonantsOf2(sb)
    if ((ca.isEmpty()) == (cb.isEmpty())) return null
    return if (ca.isNotEmpty()) ca else cb
}
private fun endingCost(stem: String, sa: String, sb: String): Double {
    val ref = stem + sa; val base = stem.length; val n = sa.length; val m = sb.length
    var row = DoubleArray(m + 1)
    for (j in 1..m) row[j] = row[j - 1] + insertionCost(ref, base, sb[j - 1], ref.length)
    for (i in 1..n) {
        val next = DoubleArray(m + 1)
        next[0] = row[0] + deletionCost(ref, base + i - 1)
        for (j in 1..m) {
            next[j] = minOf(
                row[j - 1] + subCost(sa[i - 1], sb[j - 1]),
                row[j] + deletionCost(ref, base + i - 1),
                next[j - 1] + insertionCost(ref, base + i, sb[j - 1], ref.length),
            )
        }
        row = next
    }
    return row[m]
}

private class ConsRun(val at: Int, val run: Int)

fun hardConsonantEdits(expected: String, observed: String): Double {
    val a = formOf(expected); val b = formOf(observed)
    fun consonants(s: String): List<ConsRun> {
        val out = ArrayList<ConsRun>(); var run = -1
        for (i in s.indices) if (LCONS.contains(s[i])) {
            if (i == 0 || s[i - 1] != s[i]) run++
            out.add(ConsRun(i, run))
        }
        return out
    }
    val r = consonants(a); val o = consonants(b); val width = o.size + 1
    fun cell(i: Int, j: Int, state: Int) = (i * width + j) * 5 + state
    val cost = DoubleArray((r.size + 1) * width * 5) { Double.POSITIVE_INFINITY }
    val closed = DoubleArray(cost.size) { Double.POSITIVE_INFINITY }
    cost[0] = 0.0; closed[0] = 0.0
    for (i in 0..r.size) for (j in 0..o.size) for (state in 0 until 5) {
        val from = cell(i, j, state)
        if (cost[from].isInfinite() || cost[from].isNaN()) continue
        fun step(di: Int, dj: Int, charge: Double) {
            var activeR = state == 1 || state >= 3; var activeO = state == 2 || state >= 3
            var joined = state == 4
            if (charge >= UNIT) {
                if (di != 0) activeR = true
                if (dj != 0) activeO = true
                if (di != 0 && dj != 0) joined = true
            }
            val ni = i + di; val nj = j + dj
            val keepR = activeR && ni < r.size && i < r.size && r[ni].run == r[i].run
            val keepO = activeO && nj < o.size && j < o.size && o[nj].run == o[j].run
            val finished: Double = if (joined) (if (!keepR && !keepO) 1.0 else 0.0)
                else (if (activeR && !keepR) 1.0 else 0.0) + (if (activeO && !keepO) 1.0 else 0.0)
            val next = if (keepR && keepO) (if (joined) 4 else 3) else if (keepR) 1 else if (keepO) 2 else 0
            val to = cell(ni, nj, next); val c = cost[from] + charge; val h = closed[from] + finished
            if (c < cost[to] || (c == cost[to] && h < closed[to])) { cost[to] = c; closed[to] = h }
        }
        if (i < r.size && j < o.size) step(1, 1, subCost(a[r[i].at], b[o[j].at]).toDouble())
        if (i < r.size) step(1, 0, deletionCost(a, r[i].at).toDouble())
        if (j < o.size) step(0, 1, insertionCost(a, if (i < r.size) r[i].at else a.length, b[o[j].at]).toDouble())
    }
    return closed[cell(r.size, o.size, 0)]
}

class EndingResult(val observedConsonant: Boolean)
class NeighbourContext(val before: String? = null, val after: String? = null)

class LexicalWords(private val index: ReferenceIndex) {
    private val forms: List<List<String>> = index.words.mapIndexed { i, w ->
        val l = LinkedHashSet<String>()
        for (f in listOf(index.phonemes.substring(w.start, w.end)) + (index.wordForms.getOrNull(i) ?: emptyList())) if (f.isNotEmpty()) l.add(formOf(f))
        l.toList()
    }
    private val isolated: Set<String> = index.isolatedWordForms.filter { it.isNotEmpty() }.map { formOf(it) }.toSet()
    private val connected = HashMap<String, HashSet<String>>()
    private fun sameAyah(a: Int, b: Int) = b >= 0 && b < index.words.size && index.words[a].surah == index.words[b].surah && index.words[a].ayah == index.words[b].ayah
    private fun neighbor(wi: Int, direction: Int): Int {
        var at = wi + direction
        while (sameAyah(wi, at) && index.words[at].start == index.words[at].end) at += direction
        return if (sameAyah(wi, at)) at else -1
    }
    private fun word(wi: Int) = index.phonemes.substring(index.words[wi].start, index.words[wi].end)
    private fun boundary(text: String, before: Boolean): Char? { val f = formOf(text); return if (before) f.lastOrNull() else f.firstOrNull() }
    private fun contextKey(before: Char?, after: Char?) = "${before ?: "^"}|${after ?: "$"}"
    private val byStem = LinkedHashMap<String, ArrayList<String>>()
    private val rawByForm = LinkedHashMap<String, ArrayList<String>>()
    private val wordNorms: List<List<String>>
    private val bySkel = LinkedHashMap<String, ArrayList<String>>()
    private val MARK = setOf('ڇ', 'ۜ', 'ؙ')

    private fun norm(s: String) = collapseHeld(s.filter { !MARK.contains(it) }.toList()).joinToString("")
    private fun skel(s: String) = s.filter { LCONS.contains(it) }

    init {
        index.words.forEachIndexed { wi, w ->
            if (w.start == w.end) return@forEachIndexed
            val before = neighbor(wi, -1); val after = neighbor(wi, 1)
            val key = contextKey(if (before < 0) null else boundary(word(before), true), if (after < 0) null else boundary(word(after), false))
            connected.getOrPut(formOf(word(wi))) { HashSet() }.add(key)
        }
        val attested = LinkedHashSet<String>()
        for (list in forms) for (f in list) if (f.isNotEmpty()) attested.add(f)
        for (list in index.wordForms) for (raw in list) if (raw.isNotEmpty()) {
            val key = formOf(raw)
            val have = rawByForm[key]
            if (have != null) { if (!have.contains(raw)) have.add(raw) } else rawByForm[key] = arrayListOf(raw)
        }
        for (f in attested) {
            var n = 0
            while (n <= END && n < f.length) {
                val stem = f.substring(0, f.length - n)
                if (stem.length > n) byStem.getOrPut(stem) { ArrayList() }.add(f)
                n++
            }
        }
        wordNorms = forms.map { list -> LinkedHashSet(list.map { norm(it) }.filter { it.isNotEmpty() }).toList() }
        for (list in wordNorms) for (n in list) {
            val sk = skel(n)
            if (sk.length < 2) continue
            val have = bySkel[sk]
            if (have == null) bySkel[sk] = arrayListOf(n) else if (!have.contains(n)) have.add(n)
        }
    }

    fun matches(wi: Int, heard: String) = forms[wi].contains(formOf(heard))

    private fun tajweedVariants(own: List<String>): List<String> {
        val out = LinkedHashSet(own)
        for (f in own) {
            if (f.contains('ں') || f.contains('۾')) {
                out.add(f.replace('ں', 'ن').replace('۾', 'ن'))
                if (f.contains('۾')) out.add(f.replace('ں', 'ن').replace('۾', 'م'))
            }
        }
        return out.toList()
    }

    fun ending(wi: Int, heardRaw: String): EndingResult? {
        val heard = formOf(heardRaw)
        val own = forms[wi]
        if (heard.isEmpty() || own.isEmpty()) return null
        val ownAll = tajweedVariants(own)
        if (ownAll.contains(heard)) return null
        if (ownAll.any { f -> val r = residual(f, heard); r != null && endSegment(r.sa, r.sb) == null }) return null
        var writtenF: String? = null; var writtenCost = 0.0
        for (f in own) {
            val r = residual(f, heard)
            if (r == null || endSegment(r.sa, r.sb) == null) continue
            val cost = endingCost(r.stem, r.sa, r.sb)
            if (writtenF == null || cost < writtenCost) { writtenF = f; writtenCost = cost }
        }
        if (writtenF == null || writtenCost < UNIT) return null
        var best = Double.POSITIVE_INFINITY
        val stems = LinkedHashSet<String>()
        var n = 0
        while (n <= END && n < writtenF.length) {
            val stem = writtenF.substring(0, writtenF.length - n)
            if (stem.length > n) stems.add(stem)
            n++
        }
        for (stem in stems) for (alt in byStem[stem] ?: emptyList<String>()) {
            if (own.contains(alt)) continue
            val fromWritten = residual(writtenF, alt)
            if (fromWritten == null || endSegment(fromWritten.sa, fromWritten.sb) == null) continue
            val fromHeard = residual(alt, heard) ?: continue
            best = minOf(best, endingCost(fromHeard.stem, fromHeard.sa, fromHeard.sb))
        }
        if (writtenCost - best < UNIT) return null
        val difference = residual(writtenF, heard)
        return if (difference != null) EndingResult(consonantsOf2(difference.sb).isNotEmpty()) else null
    }

    fun droppedSuffixes(wi: Int): List<String> {
        val written = formOf(word(wi))
        val own = forms[wi]
        if (written.isEmpty() || own.isEmpty()) return emptyList()
        val stems = LinkedHashSet<String>()
        var n = 0
        while (n <= END && n < written.length) {
            val stem = written.substring(0, written.length - n)
            if (stem.length > n) stems.add(stem)
            n++
        }
        val out = ArrayList<String>(); val seen = HashSet<String>()
        for (stem in stems) for (alt in byStem[stem] ?: emptyList<String>()) {
            if (own.contains(alt) || alt.length >= written.length) continue
            val r = residual(written, alt)
            if (r == null || consonantsOf2(r.sa).isEmpty() || consonantsOf2(r.sb).isNotEmpty()) continue
            for (raw in rawByForm[alt] ?: emptyList<String>()) {
                if (!seen.add(raw)) continue
                out.add(raw)
            }
        }
        return out
    }

    private fun same(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        for (i in a.indices) {
            if (a[i] == b[i]) continue
            if (LCONS.contains(a[i]) || LCONS.contains(b[i]) || subCost(a[i], b[i]) >= UNIT) return false
        }
        return true
    }

    private fun nearIds(wi: Int): List<Int> {
        val before = ArrayList<Int>(); val after = ArrayList<Int>()
        var i = wi - 1
        while (i >= 0 && before.size < 3) { if (index.words[i].start != index.words[i].end) before.add(i); i-- }
        i = wi + 1
        while (i < index.words.size && after.size < 3) { if (index.words[i].start != index.words[i].end) after.add(i); i++ }
        val ids = before.reversed() + wi + after
        return if (index.words[wi].start == index.words[wi].end) ids.filter { it != wi } else ids
    }

    private fun explainsSeam(wi: Int, heard: String, fragments: Boolean = false): Boolean {
        val n = norm(heard)
        if (n.isEmpty()) return true
        val ids = nearIds(wi)
        val lists = ids.map { i ->
            if (fragments) LinkedHashSet((wordNorms[i] + norm(index.isolatedWordForms.getOrElse(i) { "" })).filter { it.isNotEmpty() }).toList() else wordNorms[i]
        }
        fun matchesF(f: String): Boolean {
            if (fragments) {
                var a = 0
                while (a + n.length <= f.length) { if (same(n, f.substring(a, a + n.length))) return true; a++ }
                return false
            }
            return same(n, f) || (n.length < f.length && same(n, f.substring(0, n.length)))
        }
        for (list in lists) for (f in list) if (matchesF(f)) return true
        for (a in ids.indices) {
            var combos: List<String> = listOf("")
            var b = a
            while (b < ids.size && b < a + 4) {
                val next = ArrayList<String>()
                for (c in combos) for (f in lists[b]) next.add(c + f)
                val uniq = LinkedHashSet(next).toList()
                if (b > a) for (acc in uniq) { if (matchesF(acc)) return true }
                combos = uniq.take(8)
                b++
            }
        }
        return false
    }

    fun surplusWord(wi: Int, heard: String): String? {
        val n = norm(heard)
        val sk = skel(n)
        if (sk.length < 2) return null
        for (f in bySkel[sk] ?: emptyList<String>()) if (same(n, f)) return if (explainsSeam(wi, heard)) null else f
        return null
    }

    fun fragmentOfSeam(wi: Int, heard: String) = explainsSeam(wi, heard, true)

    fun alternative(wi: Int, heard: String, context: NeighbourContext? = null): Boolean {
        val normalized = formOf(heard)
        val key: String? = if (context == null) null else contextKey(
            if (context.before == null) null else boundary(context.before, true),
            if (context.after == null) null else boundary(context.after, false))
        val known = isolated.contains(normalized) || (key != null && connected[normalized]?.contains(key) == true)
        return known && !matches(wi, heard) && forms[wi].isNotEmpty() && forms[wi].all { hardConsonantEdits(it, normalized) >= 2 }
    }
}

private val lexCache = java.util.WeakHashMap<ReferenceIndex, LexicalWords>()
fun lexicalWords(index: ReferenceIndex): LexicalWords = lexCache.getOrPut(index) { LexicalWords(index) }
