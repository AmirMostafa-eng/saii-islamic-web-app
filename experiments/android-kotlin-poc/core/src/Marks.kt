package tilawa.core

// Port of ayah-ledger.ts, mushaf-marks.ts, seam-excision.ts, madd-drops.ts, formula-slots.ts, checker-swap-tail.ts.

class Hypothesis(val ids: IntArray, val repeats: List<IntPair>)

fun hypothesis(ayahs: List<List<String>>, idOf: (Char) -> Int): Hypothesis {
    val ids = ArrayList<Int>(); val repeats = ArrayList<IntPair>()
    fun span(start: Int) { val end = ids.size - 1; if (end >= start) repeats.add(IntPair(start, end)) }
    for (words in ayahs) {
        val ayahStart = ids.size
        for (word in words) {
            if (word.isEmpty()) continue
            val start = ids.size
            for (phone in word) ids.add(idOf(phone))
            if (ids.size > start) span(start)
        }
        if (ids.size > ayahStart) span(ayahStart)
    }
    return Hypothesis(ids.toIntArray(), repeats)
}

fun absenceMargin(frames: PosteriorFrames, idOf: (Char) -> Int, ayahs: List<List<String>>, drop: Int, from: Int, to: Int): Double? {
    if (drop < 0 || drop >= ayahs.size || to <= from) return null
    val read = hypothesis(ayahs, idOf)
    val skip = hypothesis(ayahs.filterIndexed { i, _ -> i != drop }, idOf)
    if (read.ids.isEmpty() || skip.ids.isEmpty()) return null
    val readNll = frames.nll(read.ids, from, to, read.repeats)
    val skipNll = frames.nll(skip.ids, from, to, skip.repeats)
    if (skipNll.isInfinite() || skipNll.isNaN()) return if (!(readNll.isInfinite() || readNll.isNaN())) Double.NEGATIVE_INFINITY else null
    if (readNll.isInfinite() || readNll.isNaN()) return Double.POSITIVE_INFINITY
    return readNll - skipNll
}

/** Data tables the TS source embeds as base64 / literals; shipped as an asset JSON (tables.json) and loaded once. */
class CoreTables(val waqf: ByteArray, val proclitic: ByteArray, val listenerChannel: ChannelCounts)

object Tables {
    lateinit var data: CoreTables
    private const val ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    fun decode(b64: String): ByteArray {
        val out = ByteArray((b64.length * 3) shr 2)
        var n = 0; var buf = 0; var bits = 0
        for (ch in b64) {
            val v = ALPHA.indexOf(ch)
            if (v < 0) continue
            buf = (buf shl 6) or v
            bits += 6
            if (bits >= 8) { bits -= 8; out[n++] = ((buf shr bits) and 255).toByte() }
        }
        return out.copyOfRange(0, n)
    }
    @Suppress("UNCHECKED_CAST")
    fun load(json: Map<String, Any?>) {
        val lc = json["listenerChannel"] as Map<String, Any?>
        fun mat(x: Any?) = (x as List<List<Double>>)
        data = CoreTables(decode(json["waqf"] as String), decode(json["proclitic"] as String),
            ChannelCounts(lc["phones"] as List<String>, mat(lc["sub"]), lc["del"] as List<Double>, lc["ins"] as List<Double>, lc["nWritten"] as Double, lc["cut"] as Double))
    }
}

private fun bit(table: ByteArray, i: Int): Boolean {
    if (i < 0) return false
    val byte = i shr 3
    if (byte >= table.size) return false
    return ((table[byte].toInt() and 255) shr (i and 7)) and 1 == 1
}
fun waqfMarked(word: Int) = bit(Tables.data.waqf, word)
fun procliticOnset(word: Int) = bit(Tables.data.proclitic, word)

private const val NASAL_KEEP = "ۦۥں۾ڇؙۜ"
fun surplusNasal(raw: String): String {
    val sb = StringBuilder(); var i = 0
    while (i < raw.length) {
        val c = raw[i]
        if (NASAL_KEEP.indexOf(c) < 0 && i + 1 < raw.length && raw[i + 1] == 'ں') {
            sb.append(c).append('ن'); i++
            while (i < raw.length && raw[i] == 'ں') i++
        } else { sb.append(c); i++ }
    }
    return sb.toString()
}

fun excisedNeighbourMargins(frames: PosteriorFrames, idOf: (Char) -> Int, forms: List<List<String>>, from: Int, to: Int, cut: IntPair): List<Double>? {
    if (forms.size != 3 || forms.any { it.isEmpty() } || from < frames.startFrame || to > frames.endFrame ||
        cut.a < from || cut.b > to || cut.b <= cut.a) return null
    fun best(drop: Int): Double {
        var nll = Double.POSITIVE_INFINITY
        var paths: List<List<String>> = listOf(emptyList())
        for (i in forms.indices) {
            if (i == drop) continue
            val prev = paths
            val np = ArrayList<List<String>>()
            for (path in prev) for (form in forms[i]) np.add(path + form)
            paths = np
        }
        for (path in paths) {
            val h = hypothesis(path.map { listOf(it) }, idOf)
            nll = minOf(nll, frames.nll(h.ids, from, to, h.repeats, cut))
        }
        return nll
    }
    val read = best(-1)
    if (read.isInfinite() || read.isNaN()) return null
    return listOf(best(0) - read, best(1) - read)
}

// ---- madd-drops.ts ----
private val MADD: Set<Char> = setOf('ا', 'ۦ', 'ۥ', 'A', 'I', 'U')
private val CONS: Set<Char> = "ءبتثجحخدذرزسشصضطظعغفقكلمنهوي".toSet()
fun isMaddLetter(p: Char) = MADD.contains(p)
private fun trail(ph: String): Int { var n = 0; while (n < ph.length && MADD.contains(ph[ph.length - 1 - n])) n++; return n }
fun stemConsonant(phonemes: String, start: Int, end: Int): Int {
    var i = end - 1
    while (i >= start && MADD.contains(phonemes[i])) i--
    while (i >= start && !CONS.contains(phonemes[i])) i--
    return i
}
class MaddDrop(val next: Int, val alt: String)
class MaddSites(val munfasil: Map<Int, Int>, val drops: Map<Int, MaddDrop>)
private val maddCache = java.util.WeakHashMap<ReferenceIndex, MaddSites>()
fun maddSites(index: ReferenceIndex): MaddSites {
    maddCache[index]?.let { return it }
    val text = index.wordText
    if (text.size != index.words.size) { val e = MaddSites(emptyMap(), emptyMap()); maddCache[index] = e; return e }
    val skel = text.map { letterSkeleton(it) }
    val phone = index.words.map { index.phonemes.substring(it.start, it.end) }
    val attested = HashSet(skel)
    val grams = HashMap<String, ArrayList<Int>>()
    for (i in 0..index.words.size - 4) {
        if (index.words[i].surah != index.words[i + 3].surah) continue
        grams.getOrPut(skel.subList(i, i + 4).joinToString("\u0000")) { ArrayList() }.add(i)
    }
    val munfasil = LinkedHashMap<Int, Int>(); val drops = LinkedHashMap<Int, MaddDrop>()
    for (i in 0 until index.words.size - 1) {
        val ph = phone[i]
        if (trail(ph) == 0) continue
        val w = index.words[i]; val n = index.words[i + 1]
        if (n.surah != w.surah || n.ayah != w.ayah || !phone[i + 1].startsWith("ء")) continue
        munfasil[i] = i + 1
        val sk = skel[i]
        val last = sk.lastOrNull()
        if (last == null || "اوي".indexOf(last) < 0) continue
        val short = sk.dropLast(1)
        if (short.isEmpty() || !attested.contains(short)) continue
        if (i + 3 >= index.words.size || index.words[i + 3].surah != w.surah) continue
        val key = (listOf(short) + skel.subList(i + 1, i + 4)).joinToString("\u0000")
        var alt = ""
        for (j in grams[key] ?: emptyList<Int>()) {
            val there = index.words[j]
            if (there.surah == w.surah && there.ayah == w.ayah) continue
            val altPh = phone[j]
            if (altPh.isEmpty() || trail(altPh) != 0) continue
            alt = altPh; break
        }
        if (alt.isNotEmpty()) drops[i] = MaddDrop(i + 1, alt)
    }
    val sites = MaddSites(munfasil, drops)
    maddCache[index] = sites
    return sites
}

// ---- formula-slots.ts ----
private val formulaCache = java.util.WeakHashMap<ReferenceIndex, Map<Int, List<String>>>()
fun formulaSlots(index: ReferenceIndex): Map<Int, List<String>> {
    formulaCache[index]?.let { return it }
    val slots = LinkedHashMap<Int, List<String>>()
    val text = index.wordText
    if (text.size != index.words.size) { formulaCache[index] = slots; return slots }
    val skel = text.map { letterSkeleton(it) }
    val groups = LinkedHashMap<String, ArrayList<Int>>()
    for (i in 2 until index.words.size) {
        val word = index.words[i]; val next = index.words.getOrNull(i + 1); val lead = index.words[i - 2]
        if (next != null && next.surah == word.surah && next.ayah == word.ayah) continue
        if (lead.surah != word.surah || lead.ayah != word.ayah) continue
        if (index.words.subList(i - 2, minOf(i + 1, index.words.size)).any { it.start == it.end }) continue
        groups.getOrPut(skel.subList(i - 2, i).joinToString("\u0000")) { ArrayList() }.add(i)
    }
    for (group in groups.values) for (i in group) {
        val forms = LinkedHashSet<String>()
        for (j in group) {
            if (skel[i] == skel[j]) continue
            val w = index.words[j]
            forms.add(index.phonemes.substring(w.start, w.end))
        }
        if (forms.isNotEmpty()) slots[i] = forms.toList()
    }
    formulaCache[index] = slots
    return slots
}

// ---- checker-swap-tail.ts ----
class ObsSpan(val obsFrom: Int, val obsTo: Int)
class Accusation(val cls: String, val word: Int, val last: Int, val obsFrom: Int, val obsTo: Int, val lexicon: Boolean = false)
interface SwapContext {
    fun nextWord(wi: Int): Int
    val visits: List<ObsSpan>
    fun labelledPause(prev: Int): Boolean
    fun heard(span: ObsSpan): String
    fun spellsWord(wi: Int, heard: String): String?
}
class SwapUnion(val obsFrom: Int, val obsTo: Int, val observed: String)
fun swapTailUnion(wrong: Accusation?, added: Accusation, context: SwapContext): SwapUnion? {
    if (wrong == null || wrong.cls != "wrong_word" || added.cls != "added_word" || added.lexicon ||
        context.nextWord(wrong.last) != added.word || wrong.obsFrom < 0 || wrong.obsTo <= wrong.obsFrom ||
        added.obsTo <= added.obsFrom || wrong.obsTo > added.obsFrom) return null
    if (context.visits.any { it.obsFrom < added.obsFrom && it.obsTo > wrong.obsTo }) return null
    for (k in wrong.obsTo - 1 until added.obsFrom) if (context.labelledPause(k)) return null
    val span = ObsSpan(wrong.obsFrom, added.obsTo)
    val observed = context.heard(span)
    return if (context.spellsWord(wrong.word, observed) == null) null else SwapUnion(span.obsFrom, span.obsTo, observed)
}
