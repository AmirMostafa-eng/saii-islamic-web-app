package tilawa.core

// Port of checker.ts for single-head (ref-v2) evidence: no heads, no boundary token, no v2 options.

class CheckerOptions(
    val passage: Pair<WordRef, WordRef>? = null,
    val phrases: PhraseAsset? = null,
    val confirmDelayMs: Double = 2500.0,
    val confirmNextWord: Boolean = false,
    val countResolved: Boolean = false,
    val minConfidence: Double = 0.6,
    val localWindow: Boolean = true,
    val supportNats: Double = 10.0,
    val finaliseFree: Boolean = true,
    val omissionDue: Boolean = true,
)

interface Checker {
    fun push(evidence: PhonemeEvidence, events: List<EngineEvent>): List<CheckerEvent>
    fun end(events: List<EngineEvent> = emptyList()): List<CheckerEvent>
    fun mistakes(): List<CheckerEvent>
}

private const val C_JUMP = 2.0 * UNIT
private const val C_LEAD = 1.0
private const val C_PHRASE = 1.0 / 64
private const val C_WRONG = 0.3
private const val C_SOFT = 3.0
private const val C_HELD = 2.0
private const val C_MIN_HARD = 2
private const val C_MIN_ADDED = 3
private const val C_MIN_COVERAGE = 0.5
private const val C_ONSET = 3
private const val C_HISTORY = 160
private const val C_AFTER_DROP = 24
private const val C_MAX_WINDOW = 240
private const val C_KEEP = 120
private const val C_AHEAD_AYAHS = 2
private const val C_PHRASE_MAX_COST = 0.3
private const val C_JUMP_WORDS = 4
private const val C_FITS_PASSAGE = 0.35
private const val C_SUPPORT = 10.0
private const val C_UNSURE = 0.8
private val C_MANNER: Map<Char, String> = run {
    val m = HashMap<Char, String>()
    m['ن'] = "nasal"; m['م'] = "nasal"; m['ں'] = "nasal"; m['۾'] = "nasal"
    m['ر'] = "liquid"; m['ل'] = "liquid"
    m['و'] = "glide"; m['ي'] = "glide"
    for (c in "ءبتثجحخدذزسشصضطظعغفقكه") m[c] = "obstruent"
    m
}
private val C_PAUSE_TOKEN: Set<Char> = "ؙۜ".toSet()
private const val C_SUFFIX_HOLD_MS = (1 + 2) * 2 * 40
private const val INF = Double.POSITIVE_INFINITY
private const val OP_START = 0
private const val OP_INS = 1
private const val OP_DIAG = 2
private const val OP_DEL = 3
private const val OP_JUMP = 4
private const val OP_LEAD = 5

enum class StepOp { DIAG, DEL, INS, LEAD, JUMP }
class Step(val op: StepOp, val ref: Int = -1, val obs: Int = -1, val at: Int = -1)

class Heard(val p: Char, val start: Int, val end: Int, val conf: Double, var junk: Boolean = false)

data class Visit(
    var word: Int, var covered: Int, var consumed: Int, var cost: Double, var hard: Int, var kept: Int,
    var obsFrom: Int, var obsTo: Int, var stepFrom: Int? = null, var stepTo: Int? = null,
)

class HeardUnion(val obsFrom: Int, val obsTo: Int, val observed: String)
class PhraseSupport(val written: String, val alt: String, val need: Double)

data class Issue(
    val cls: String, val word: Int, var last: Int, var obsFrom: Int, var obsTo: Int,
    var observed: String? = null, val heardUnion: HeardUnion? = null, val supportRange: Pair<Int, Int>? = null,
    val wordLocal: Boolean = false, val pair: String? = null, val pairOnset: Boolean = false, val phrase: PhraseSupport? = null,
    val lexicon: Boolean = false, val madd: Boolean = false, val stringPath: Boolean = false, var manner: Boolean = false,
)

data class Open(val id: String, val issue: Issue, val sinceMs: Double, val occurrence: Int? = null, val due: Boolean = false)

class AyahSpan(val wordFrom: Int, val wordTo: Int, val frameFrom: Int, val frameTo: Int)
class MaddHit(val word: Int, val frame: Int, val span: Int, val consObs: Int, val hamzaObs: Int, val pause: Boolean, val matched: Boolean)
class PastMadd(val frame: Int, val span: Int)
class MaddNow(val flags: List<MaddHit>, val baseline: ArrayList<PastMadd>)
class FrozenAcc(val o: Open, val sure: Boolean)
class PassageIdx2(val from: Int, val to: Int)

class CheckerImpl(private val index: ReferenceIndex, private val options: CheckerOptions) : Checker {
    private val confirmDelayMs = options.confirmDelayMs
    private val confirmNextWord = options.confirmNextWord
    private val omissionDue = options.omissionDue
    private val minConfidence = options.minConfidence
    private val tokenId: Map<Char, Int> = run { val m = HashMap<Char, Int>(); index.tokens.forEachIndexed { i, t -> m[t] = i + 1 }; m }
    private val frames: PosteriorFrames? = if (options.localWindow) PosteriorFrames(index.tokens.size, null) else null
    private val support = options.supportNats
    private val omissionChannel: Channel = channelFromCounts(Tables.data.listenerChannel)
    private val rankOmission = omissionChannel.phones.isNotEmpty()
    private val ref = index.phonemes
    private val words = index.words
    private val lexical = lexicalWords(index)
    private val insertionEvidence = HashMap<String, Double>()
    private fun insertionKey(word: WordRef, observed: String, from: Int, to: Int) = "${word.surah}|${word.ayah}|${word.word}|$observed|$from|$to"
    private class SeamCached(val until: Int, val span: SeamSpan?)
    private class SeamSpan(val from: Int, val to: Int, val said: String)
    private val seamExcisionCache = HashMap<String, SeamCached>()
    private val parallels = parallelPaths(index)
    private val madd = maddSites(index)
    private val formulas = formulaSlots(index)
    private val allSpans = slotSpans(index)
    private val spanById: Map<String, SlotSpan> = allSpans.associateBy { spanId(it) }
    private val resolvedSpans = HashSet<String>()
    private val watching = LinkedHashSet<String>()
    private var cursor = -1
    private val readAyah = LinkedHashMap<Int, AyahSpan>()
    private val lockedAyah = LinkedHashMap<Int, AyahSpan>()
    private var settledAyah = -1
    private var lockSurah = -1
    private class PendingGap(val left: Int, val right: Int)
    private var pendingGap: PendingGap? = null
    private val ledgerDone = HashSet<Int>()
    private val ledgerIssues = LinkedHashMap<Int, Issue>()
    private val ledgerSpans = LinkedHashMap<Int, Int>()
    private var chunkFrom = 0
    private val frozen = LinkedHashMap<Int, FrozenAcc>()
    private val wordStarts: Set<Int> = words.map { it.start }.toHashSet()
    private val ayahOf = ArrayList<Int>()
    private val ayahFirst = ArrayList<Int>()
    private val ayahLast = HashMap<Int, Int>()
    init {
        words.forEachIndexed { i, w ->
            val prev = words.getOrNull(i - 1)
            if (prev == null || prev.surah != w.surah || prev.ayah != w.ayah) ayahFirst.add(i)
            ayahOf.add(ayahFirst.size - 1)
            ayahLast[ayahFirst.size - 1] = i
        }
    }
    private val fatiha = words.filter { it.surah == 1 && it.ayah == 1 }
    // normalizePhonemesForReference is the identity for this inventory.
    private val phrases: List<String> = (options.phrases?.phrases?.map { it.p } ?: emptyList()) + ref.substring(fatiha[0].start, fatiha.last().end)
    private fun nextWord(wi: Int): Int { var k = wi + 1; while (k < words.size && words[k].end == words[k].start) k++; return k }
    private fun prevWord(wi: Int): Int { var k = wi - 1; while (k > 0 && words[k].end == words[k].start) k--; return k }
    private fun wordIndex(r: WordRef) = words.indexOfFirst { it.surah == r.surah && it.ayah == r.ayah && it.word == r.word }
    private fun toRef(i: Int) = WordRef(words[i].surah, words[i].ayah, words[i].word)
    private val latched = options.passage == null
    private var passage: PassageIdx2? = options.passage?.let { PassageIdx2(wordIndex(it.first), wordIndex(it.second)) }
    private fun offPassage(wi: Int): Boolean { val p = passage; return p != null && (ayahOf[wi] < ayahOf[p.from] - 1 || ayahOf[wi] > ayahOf[p.to] + 1) }
    private fun fitsPassage(from: Int, to: Int): Boolean {
        val text = ref.substring(words[from].start, words[to].end)
        val p = passage!!
        val a = alignSubstring(ref, words[p.from].start, words[p.to].end, text, { wordStarts.contains(it) })
        return a != null && a.cost.toDouble() / UNIT / text.length < C_FITS_PASSAGE
    }

    private var frameMs = 0
    private var nowMs = 0.0
    private var trackerLocked = false
    private var declared = passage != null
    private var obs = ArrayList<Heard>()
    private val pastMadd = ArrayList<PastMadd>()

    private fun labelledPause(prev: Int): Boolean {
        if (frameMs <= 0 || prev < 0 || prev + 1 >= obs.size) return false
        var a = obs[prev].end + 1
        val b = obs[prev + 1].start
        val fr = frames
        if (fr != null && fr.startFrame >= 0 && a >= fr.startFrame && b <= fr.endFrame) {
            val id = tokenId[obs[prev].p]
            if (id != null && id != 0) while (a < b) {
                val row = fr.row(a)
                var best = 0
                for (i in 1 until row.size) if (row[i] > row[best]) best = i
                if (best != id) break
                a++
            }
        }
        if (b - a < minGapFrames(frameMs)) return false
        if (fr == null || fr.startFrame < 0 || a < fr.startFrame || b > fr.endFrame) return true
        val owns = StrictMath.log(0.5)
        for (f in a until b) if (fr.row(f)[0] < owns) return false
        return true
    }

    private fun measureMadd(aligned: List<Step>): List<MaddHit> {
        val exact = LinkedHashMap<Int, Int>()
        val seen = LinkedHashSet<Int>()
        for (s in aligned) if (s.op == StepOp.DIAG && ref[s.ref] == obs[s.obs].p) { exact[s.ref] = s.obs; seen.add(index.wordAt(s.ref)) }
        val out = ArrayList<MaddHit>()
        for (wi in seen) {
            val next = madd.munfasil[wi] ?: continue
            val cons = stemConsonant(ref, words[wi].start, words[wi].end)
            val hamza = words[next].start
            val consObs = exact[cons]
            val hamzaObs = exact[hamza]
            if (cons < words[wi].start || consObs == null || hamzaObs == null || hamzaObs <= consObs) continue
            val span = obs[hamzaObs].start - obs[consObs].start
            if (span <= 0) continue
            var pause = false
            var k = consObs
            while (k < hamzaObs && !pause) { pause = labelledPause(k); k++ }
            var matched = false
            if (!pause) for (s in aligned) {
                if (s.op != StepOp.DIAG || s.obs <= consObs || s.obs >= hamzaObs) continue
                if (s.ref < words[wi].start || s.ref >= words[wi].end) continue
                if (ref[s.ref] == obs[s.obs].p && isMaddLetter(ref[s.ref])) matched = true
            }
            out.add(MaddHit(wi, obs[consObs].start, span, consObs, hamzaObs, pause, matched))
        }
        return out
    }
    private fun maddNow(aligned: List<Step>): MaddNow {
        val hits = measureMadd(aligned).sortedBy { it.frame }
        val baseline = ArrayList(pastMadd.map { PastMadd(it.frame, it.span) })
        val flags = ArrayList<MaddHit>()
        for (m in hits) {
            val earlier = baseline.filter { it.frame < m.frame }
            var min = Int.MAX_VALUE
            for (b in earlier) min = minOf(min, b.span)
            if (madd.drops.containsKey(m.word) && !m.pause && earlier.isNotEmpty() && m.span < min) flags.add(m)
            else if (m.matched && !m.pause && baseline.none { it.frame == m.frame }) baseline.add(PastMadd(m.frame, m.span))
        }
        return MaddNow(flags, baseline)
    }

    private var anchor: Int? = null
    private var lead = 0
    private var fromLock = false
    private var lo = 0
    private var hi = 0
    private var furthest = -1

    private val open = LinkedHashMap<Int, Open>()
    private val decided = HashSet<Int>()
    private class Skip(val word: Int, val last: Int)
    private val confirmedSkips = ArrayList<Skip>()
    private fun overlapsConfirmedSkip(word: Int, last: Int) = confirmedSkips.any { word <= it.last && it.word <= last }
    private val emitted = ArrayList<CheckerEvent>()

    private fun event(o: Open, state: String, confidence: Double? = null): CheckerEvent {
        val issue = o.issue
        val conf = confidence ?: clarity(issue)
        val e = CheckerEvent(o.id, nowMs, state, issue.cls, toRef(issue.word),
            ref.substring(words[issue.word].start, words[issue.last].end),
            issue.heardUnion?.observed ?: issue.observed, conf, null, o.due && state == "suspected")
        emitted.add(e)
        return e
    }

    private fun clarity(issue: Issue): Double {
        val from = maxOf(0, minOf(issue.obsFrom, obs.size - 1))
        val to = minOf(obs.size, maxOf(issue.obsTo, from + 1))
        val span = if (issue.cls == "omitted_word" || issue.cls == "skipped_passage") obs.subList(maxOf(0, from - 3), minOf(obs.size, to + 3))
            else obs.subList(minOf(from, obs.size), to)
        if (span.isEmpty()) return 0.0
        var sum = 0.0
        for (p in span) sum += p.conf
        return sum / span.size
    }

    private fun decide(o: Open, out: MutableList<CheckerEvent>, state: String? = null) {
        open.remove(o.issue.word)
        decided.add(o.issue.word)
        val finalState = state ?: (if (sureOf(o)) "confirmed" else "uncertain")
        if (o.issue.cls == "skipped_passage" && finalState == "confirmed") confirmedSkips.add(Skip(o.issue.word, o.issue.last))
        out.add(event(o, finalState))
    }

    private var steps: List<Step> = emptyList()

    private fun ids(s: String): IntArray = IntArray(s.length) { tokenId[s[it]] ?: 0 }

    private fun supported(issue: Issue, requireFinite: Boolean = false, margin: Double? = null): Boolean? {
        if (issue.lexicon) return null
        if (issue.madd) return null
        val fr = frames
        if (fr == null || fr.startFrame < 0 || issue.cls == "skipped_passage") return null
        fun heardAt(wi: Int) = steps.filter { it.op == StepOp.DIAG && index.wordAt(it.ref) == wi }.map { it.obs }
        val before = prevWord(issue.word)
        val after = if (issue.cls == "added_word") issue.word else nextWord(issue.last)
        val left = if (before < issue.word) heardAt(before) else emptyList()
        val right = if (after < words.size) heardAt(after) else emptyList()
        val from = if (left.isNotEmpty()) before else issue.word
        val to = if (right.isNotEmpty()) after else if (issue.cls == "added_word") issue.word else issue.last
        val atRaw: List<Int> = if (issue.supportRange != null) listOf(issue.supportRange.first, issue.supportRange.second - 1)
            else left + right + (if (issue.obsTo > issue.obsFrom) listOf(issue.obsFrom, issue.obsTo - 1) else emptyList())
        val at = atRaw.filter { it >= 0 && it < obs.size }
        if (at.isEmpty() && !issue.wordLocal) return null
        if (issue.wordLocal && issue.obsTo > issue.obsFrom) {
            val a0 = obs[issue.obsFrom].start; val b0 = obs[issue.obsTo - 1].end + 1
            if (a0 < fr.startFrame || b0 > fr.endFrame) return null
            val word = ref.substring(words[issue.word].start, words[issue.last].end)
            val need = margin ?: supportNeed(issue)
            val expectedNll = fr.nll(ids(word), a0, b0); val observedNll = fr.nll(ids(issue.observed ?: ""), a0, b0)
            if (requireFinite && (!expectedNll.isFinite() || !observedNll.isFinite())) return null
            return expectedNll - observedNll >= need
        }
        if (issue.pair != null && issue.supportRange != null && issue.supportRange.second > issue.supportRange.first) {
            val a0 = obs[issue.supportRange.first].start; val b0 = obs[issue.supportRange.second - 1].end + 1
            if (a0 < fr.startFrame || b0 > fr.endFrame) return null
            val through = nextWord(issue.last)
            val writtenPair = ref.substring(words[issue.word].start, words[through].end)
            val need = margin ?: supportNeed(issue)
            val expectedNll = fr.nll(ids(writtenPair), a0, b0); val observedNll = fr.nll(ids(issue.pair), a0, b0)
            if (requireFinite && (!expectedNll.isFinite() || !observedNll.isFinite())) return null
            return expectedNll - observedNll >= need
        }
        if (at.isEmpty()) return null
        val f0 = obs[at.min()].start
        val f1 = obs[at.max()].end + 1
        if (f0 < fr.startFrame || f1 > fr.endFrame) return null
        val ph = issue.phrase
        if (ph != null && issue.supportRange != null) {
            fun collapse(t: String) = collapseHeld(t.toList()).joinToString("")
            val altNll = fr.nll(ids(collapse(ph.alt)), f0, f1)
            if (!altNll.isFinite()) return if (requireFinite) null else false
            val writtenIds = ids(collapse(ph.written))
            return fr.nll(writtenIds, f0, f1) - altNll >= ph.need
        }
        fun span(a: Int, b: Int) = if (a < b) ref.substring(words[a].start, words[b - 1].end) else ""
        val written = ref.substring(words[from].start, words[to].end)
        val observed = issue.observed ?: ""
        val decoded = if (issue.cls == "added_word") span(from, issue.word) + observed + span(issue.word, to + 1)
            else span(from, issue.word) + (if (issue.cls == "wrong_word") observed else "") + span(issue.last + 1, to + 1)
        val need = margin ?: supportNeed(issue)
        fun nll(labels: IntArray, a: Int, b: Int): Double = if (issue.cls == "skipped_passage" && labels.size > b - a) INF else fr.nll(labels, a, b)
        val expectedNll = nll(ids(written), f0, f1); val observedNll = nll(ids(decoded), f0, f1)
        if (requireFinite && (!expectedNll.isFinite() || !observedNll.isFinite())) return null
        return expectedNll - observedNll >= need
    }

    private fun flankHeld(issue: Issue): Boolean = true

    private val waqfEdge: Set<Char> = "\u06E6\u06E5\u06BA\u06FE\u0687\u06DC\u0619".toSet()  // U+06E6 U+06E5 U+06BA U+06FE U+0687 U+06DC U+0619
    private val C_VOWEL: Set<Char> = "\u064E\u064F\u0650\u0627\u06E6\u06E5\u06EA".toSet()
    private fun stripEdge(s: String): String {
        var a = 0; var b = s.length
        while (a < b && waqfEdge.contains(s[a])) a++
        while (b > a && waqfEdge.contains(s[b - 1])) b--
        return s.substring(a, b)
    }
    private fun heardSpan(issue: Issue): String {
        val from = maxOf(0, issue.obsFrom)
        val to = minOf(obs.size, issue.obsTo)
        val live = if (from < to) obs.subList(from, to).filter { !it.junk }.map { it.p }.joinToString("") else ""
        return stripEdge(if (live.isNotEmpty()) live else (issue.observed ?: ""))
    }
    private fun consonantCount(s: String) = collapseHeld(s.toList()).count { CONSONANTS.contains(it) }
    private fun lastManner(phones: String): String? {
        val bare = stripEdge(phones)
        for (i in bare.length - 1 downTo 0) { val m = C_MANNER[bare[i]]; if (m != null) return m }
        return null
    }
    private fun pausalManner(wi: Int): String? {
        val iso = index.isolatedWordForms.getOrNull(wi)
        return lastManner(if (!iso.isNullOrEmpty()) iso else ref.substring(words[wi].start, words[wi].end))
    }
    private fun heardSure(issue: Issue) = issue.manner || clarity(issue) >= minConfidence
    private fun supportNeed(issue: Issue): Double {
        val weak = issue.cls == "wrong_word" && changedClarity(issue) < C_UNSURE
        if (issue.manner) return if (weak) 2 * support else support
        if (issue.stringPath) {
            val heard = heardSpan(issue)
            val written = ref.substring(words[issue.word].start, words[issue.last].end)
            if (consonantCount(heard) <= consonantCount(written) && lexical.surplusWord(issue.word, heard) == null) return 2 * support
        }
        return if (weak) 2 * support else support
    }
    private fun changedClarity(issue: Issue): Double {
        val heard = obs.subList(maxOf(0, issue.obsFrom), minOf(obs.size, issue.obsTo))
        val confs = alignExact(ref.substring(words[issue.word].start, words[issue.last].end), heard.map { it.p }.joinToString(""))
            .filter { it.op == OpKind.SUB || it.op == OpKind.INS }.map { heard[it.obsAt].conf }
        if (confs.isEmpty()) return 1.0
        var sum = 0.0
        for (c in confs) sum += c
        return sum / confs.size
    }
    private fun continuationFit(issue: Issue, cutAt: Int, to: Int): IssueDropFit? {
        val from = words.getOrNull(issue.word)?.start ?: return null
        if (cutAt <= from || from >= hi || cutAt > hi) return null
        val heard = obs.subList(minOf(issue.obsTo, obs.size), minOf(to, obs.size)).map { it.p }.joinToString("")
        return issueDropFit(ref.substring(from, hi), ref.substring(cutAt, hi), heard)
    }
    private fun insertionFit(issue: Issue, to: Int): IssueDropFit? {
        val from = words.getOrNull(issue.word)?.start ?: return null
        if (issue.obsTo <= issue.obsFrom || to <= issue.obsTo || from >= hi) return null
        val heard = obs.subList(issue.obsFrom, minOf(to, obs.size)).map { it.p }.joinToString("")
        val kept = obs.subList(issue.obsTo, minOf(to, obs.size)).map { it.p }.joinToString("")
        return insertionDropFit(ref.substring(from, hi), heard, kept)
    }
    private fun sealAll(out: MutableList<CheckerEvent>) {
        for (o in ArrayList(open.values)) {
            open.remove(o.issue.word)
            decided.add(o.issue.word)
            out.add(event(o, "uncertain"))
        }
    }
    private fun sealOpen(out: MutableList<CheckerEvent>, skip: Set<Int>? = null) {
        val ordered = open.values.sortedBy { it.issue.obsFrom }
        val keep = HashSet<Int>()
        for (o in ordered) {
            val next = ordered.firstOrNull { it.issue.obsFrom > o.issue.obsTo }
            val to = if (next != null) next.issue.obsFrom else obs.size
            val fit = continuationFit(o.issue, words[o.issue.word].end, to)
            val inserted = if (o.issue.cls == "added_word") insertionFit(o.issue, to) else null
            if (fit?.explains == true || inserted?.explains == true) keep.add(o.issue.word)
        }
        for (o in ArrayList(open.values)) {
            if (keep.contains(o.issue.word) || skip?.contains(o.issue.word) == true) continue
            open.remove(o.issue.word)
            decided.add(o.issue.word)
            out.add(event(o, "uncertain"))
        }
    }

    private fun noteSpan(wi: Int) {
        if (wi < 0) return
        for (s in allSpans) {
            val id = spanId(s)
            if (resolvedSpans.contains(id) || watching.contains(id)) continue
            if (s.starts.any { wi >= it && wi < it + s.length }) watching.add(id)
        }
    }
    private fun heldSlot(wi: Int): Boolean {
        for (id in watching) {
            if (resolvedSpans.contains(id)) continue
            val s = spanById[id] ?: continue
            for (st in s.starts) for (off in s.slots) if (st + off == wi) return true
        }
        return false
    }
    private fun slotWords(): Set<Int> {
        val out = LinkedHashSet<Int>()
        for (id in watching) {
            if (resolvedSpans.contains(id)) continue
            val s = spanById[id] ?: continue
            for (st in s.starts) for (off in s.slots) out.add(st + off)
        }
        return out
    }
    private fun resolveWatching() { for (id in watching) resolvedSpans.add(id); watching.clear() }

    private fun sureOf(o: Open): Boolean =
        ((declared && !latched) || trackerLocked) && heardSure(o.issue) && supported(o.issue) != false && flankHeld(o.issue)

    private fun releaseFrozen(out: MutableList<CheckerEvent>, drop: Boolean, from: Int = -1, end: Int = Int.MAX_VALUE) {
        for ((wi, f) in ArrayList(frozen.entries.map { Pair(it.key, it.value) })) {
            if (wi < from || wi >= end) continue
            frozen.remove(wi)
            decided.add(f.o.issue.word)
            out.add(event(f.o, if (drop) "resolved" else (if (f.sure) "confirmed" else "uncertain")))
        }
    }
    private fun freezeSlot(wi: Int, o: Open) {
        if (frozen.containsKey(wi)) return
        frozen[wi] = FrozenAcc(o, sureOf(o))
        open.remove(wi)
    }
    private fun spanStillOpen(wi: Int): Boolean {
        for (id in watching) {
            if (resolvedSpans.contains(id)) continue
            val s = spanById[id] ?: continue
            if (s.starts.any { wi >= it && wi < it + s.length + 4 }) return true
        }
        return false
    }

    private fun rebase(from: Int, to: Int, out: MutableList<CheckerEvent>) {
        val span = allSpans.firstOrNull { it.starts.contains(from) && it.starts.contains(to) }
        var an = anchor
        if (span == null || an == null) return
        val delta = to - from
        val end = from + span.length
        val slotAt = span.slots.map { from + it }.toSet()
        for (wi in ArrayList(open.keys)) {
            if (wi < from || wi >= end) continue
            val o = open[wi]!!
            open.remove(wi)
            if (slotAt.contains(wi)) out.add(event(o, "resolved"))
            else {
                val moved = o.issue.word + delta
                if (decided.contains(moved)) { decided.add(o.issue.word); out.add(event(o, "resolved")) }
                else {
                    val issue = o.issue.copy(word = moved, last = o.issue.last + delta)
                    open[issue.word] = o.copy(issue = issue)
                }
            }
        }
        releaseFrozen(out, true, from, end)
        for (w in ArrayList(decided)) if (w >= from && w < end && !slotAt.contains(w)) decided.add(w + delta)
        for ((w, last) in ArrayList(ledgerSpans.entries.map { Pair(it.key, it.value) })) {
            if (w < from || w >= end) continue
            ledgerSpans.remove(w)
            if (!slotAt.contains(w)) ledgerSpans[w + delta] = last + delta
        }
        for (sk in ArrayList(confirmedSkips)) {
            if (sk.word >= from && sk.word < end && !slotAt.contains(sk.word)) confirmedSkips.add(Skip(sk.word + delta, sk.last + delta))
        }
        if (an >= from && an <= end) an += delta else if (an < from) an = to
        anchor = an
        if (furthest >= from && furthest < end) furthest += delta
        if (furthest < an) furthest = an
        passage?.let { p -> passage = PassageIdx2(p.from + delta, maxOf(p.from + delta, p.to + delta)) }
        clearLedger()
        val ayah = ayahOf[an]
        lo = words[ayahFirst[maxOf(0, ayah - 1)]].start
        val far = ayahOf[maxOf(an, furthest)]
        hi = words[ayahLast[minOf(ayahLast.size - 1, far + C_AHEAD_AYAHS)]!!].end
    }

    private fun dropAnchor(out: MutableList<CheckerEvent>) {
        for (wi in ArrayList(ledgerIssues.keys)) {
            val o = open[wi]
            ledgerIssues.remove(wi)
            if (o == null) continue
            open.remove(wi)
            decided.add(wi)
            val finalState = if (sureOf(o)) "confirmed" else "uncertain"
            if (o.issue.cls == "skipped_passage" && finalState == "confirmed") confirmedSkips.add(Skip(o.issue.word, o.issue.last))
            out.add(event(o, finalState))
        }
        sealAll(out)
        anchor = null
        furthest = -1
        obs = ArrayList(obs.takeLast(C_AFTER_DROP))
    }

    private fun clearLedger() {
        readAyah.clear(); lockedAyah.clear(); settledAyah = -1; lockSurah = -1; pendingGap = null; ledgerIssues.clear()
    }

    private fun growSpan(map: LinkedHashMap<Int, AyahSpan>, ayah: Int, word: Int, frameFrom: Int, frameTo: Int) {
        val h = map[ayah]
        if (h == null) map[ayah] = AyahSpan(word, word, frameFrom, frameTo)
        else map[ayah] = AyahSpan(minOf(h.wordFrom, word), maxOf(h.wordTo, word), minOf(h.frameFrom, frameFrom), maxOf(h.frameTo, frameTo))
    }

    private fun ayahText(ayah: Int): String {
        val sb = StringBuilder()
        for (i in ayahFirst[ayah]..ayahLast[ayah]!!) sb.append(letterSkeleton(index.wordText.getOrNull(i) ?: "")).append('\u0000')
        val s = sb.toString()
        return if (s.isNotEmpty()) s else ref.substring(words[ayahFirst[ayah]].start, words[ayahLast[ayah]!!].end)
    }

    private val copyText = HashSet<Int>()
    init {
        val skel = ArrayList<String>()
        val copies = HashMap<String, Int>()
        for (a in ayahFirst.indices) { val t = ayahText(a); skel.add(t); copies[t] = (copies[t] ?: 0) + 1 }
        for (a in skel.indices) if ((copies[skel[a]] ?: 0) > 1) for (w in ayahFirst[a]..ayahLast[a]!!) copyText.add(w)
        for (s in allSpans) {
            val slot = s.slots.toSet()
            for (st in s.starts) for (off in 0 until s.length) if (!slot.contains(off)) copyText.add(st + off)
        }
    }

    private fun wordPhones(from: Int, to: Int): List<String> {
        val out = ArrayList<String>()
        for (i in from..to) out.add(ref.substring(words[i].start, words[i].end))
        return out
    }
    private fun spanFrames(ayah: Int): AyahSpan? = readAyah[ayah] ?: lockedAyah[ayah]

    private fun ledgerFloor(): Int? {
        val pg = pendingGap
        if (pg == null || frames == null) return null
        return spanFrames(pg.left)?.frameFrom
    }

    private fun ayahFinished(ayah: Int) =
        (lockedAyah[ayah]?.wordTo ?: -1) >= ayahLast[ayah]!! || (readAyah[ayah]?.wordTo ?: -1) >= ayahLast[ayah]!!

    private fun closeGap(out: MutableList<CheckerEvent>, issues: MutableMap<Int, Issue>, left: Int, right: Int, force: Boolean) {
        val fr = frames
        if (fr == null || fr.startFrame < 0 || words[ayahFirst[left]].surah != words[ayahFirst[right]].surah) return
        val rightLock = lockedAyah[right]
        val rightRead = readAyah[right]
        val wordTo = maxOf(rightLock?.wordTo ?: -1, rightRead?.wordTo ?: -1)
        if (!force && wordTo < ayahLast[right]!! && settledAyah <= right) return
        val pg = pendingGap
        if (pg != null && pg.left == left && pg.right == right) pendingGap = null
        val leftSpan = spanFrames(left)
        val rightTo = maxOf(rightLock?.frameTo ?: 0, rightRead?.frameTo ?: 0)
        if (leftSpan == null || wordTo < ayahFirst[right] || rightTo <= leftSpan.frameFrom) return
        if (leftSpan.frameFrom < fr.startFrame || rightTo > fr.endFrame) return
        val leftTo = maxOf(leftSpan.wordTo, lockedAyah[left]?.wordTo ?: -1)
        val leftWords = wordPhones(maxOf(ayahFirst[left], leftSpan.wordFrom), minOf(ayahLast[left]!!, leftTo))
        val rightWords = wordPhones(ayahFirst[right], minOf(ayahLast[right]!!, wordTo))
        val idOf: (Char) -> Int = { tokenId[it] ?: 0 }
        var at = 0
        val boundary = rightLock?.frameFrom ?: rightRead?.frameFrom ?: rightTo
        for (i in obs.indices) if (obs[i].start < boundary) at = i
        for (a in (left + 1) until right) {
            if (ayahFinished(a) || ledgerDone.contains(a)) continue
            if (ayahText(a) == ayahText(left) || ayahText(a) == ayahText(right)) continue
            val n = words.subList(ayahFirst[a], ayahLast[a]!! + 1).count { it.end > it.start }
            if (n < 3) continue
            val margin = absenceMargin(fr, idOf, listOf(leftWords, wordPhones(ayahFirst[a], ayahLast[a]!!), rightWords), 1, leftSpan.frameFrom, rightTo)
            ledgerDone.add(a)
            if (margin == null || margin < PHRASE_SWITCH) continue
            val wi = ayahFirst[a]
            if (decided.contains(wi) || heldSlot(wi) || overlapsConfirmedSkip(wi, ayahLast[a]!!)) continue
            val openIssue = open[wi]
            if (openIssue != null && openIssue.issue.cls != "wrong_word" && openIssue.issue.cls != "omitted_word") {
                if (openIssue.issue.cls == "skipped_passage") ledgerSpans[wi] = ayahLast[a]!!
                continue
            }
            val existing = issues[wi]
            if (existing != null && existing.cls != "wrong_word" && existing.cls != "omitted_word") {
                if (existing.cls == "skipped_passage") ledgerSpans[wi] = ayahLast[a]!!
                continue
            }
            if (openIssue != null) { open.remove(wi); out.add(event(openIssue, "resolved")) }
            val issue = Issue("skipped_passage", wi, ayahLast[a]!!, at, at)
            ledgerIssues[wi] = issue
            ledgerSpans[wi] = issue.last
            issues[wi] = issue
        }
    }

    private fun keepLedger(issues: MutableMap<Int, Issue>) {
        for ((wi, issue) in ArrayList(ledgerIssues.entries.map { Pair(it.key, it.value) })) {
            if (decided.contains(wi) || ayahFinished(ayahOf[wi])) {
                ledgerIssues.remove(wi)
                if (!decided.contains(wi)) ledgerSpans.remove(wi)
                continue
            }
            val now = issues[wi]
            if (now == null || now.cls == "wrong_word" || now.cls == "omitted_word") issues[wi] = issue
        }
    }

    private fun noteLock() {
        if (cursor < 0 || obs.isEmpty()) return
        val ayah = ayahOf[cursor]
        val surah = words[ayahFirst[ayah]].surah
        val from = obs[minOf(chunkFrom, obs.size - 1)]
        val to = obs.last()
        growSpan(lockedAyah, ayah, cursor, from.start, to.end + 1)
        if (surah != lockSurah) { settledAyah = -1; lockSurah = surah; pendingGap = null }
        if (settledAyah < 0) { if (ayahFinished(ayah)) settledAyah = ayah; return }
        if (ayah > settledAyah + 1 && pendingGap?.right != ayah && words[ayahFirst[settledAyah]].surah == surah && ayah - settledAyah <= C_AHEAD_AYAHS + 1) {
            pendingGap = PendingGap(settledAyah, ayah)
        }
        if (ayahFinished(ayah) && ayah > settledAyah) settledAyah = ayah
    }

    private fun setWindow() {
        val a = ayahOf[anchor!!]
        lo = words[ayahFirst[maxOf(0, a - 1)]].start
        val f = ayahOf[maxOf(anchor!!, furthest)]
        hi = words[ayahLast[minOf(ayahLast.size - 1, f + C_AHEAD_AYAHS)]!!].end
    }

    private var costLo = -1
    private var costHi = -1
    private var delCost = DoubleArray(0)
    private class RowCost(val sub: DoubleArray, val ins: DoubleArray)
    private val rowCosts = HashMap<String, RowCost>()

    private fun refCh(i: Int): Char? = if (i >= 0 && i < ref.length) ref[i] else null

    private fun costsFor(p: Char): RowCost {
        rowCosts[p.toString()]?.let { return it }
        val n = hi - lo
        val c = RowCost(DoubleArray(n), DoubleArray(n + 1))
        for (i in 0 until n) c.sub[i] = subCost(ref[lo + i], p).toDouble()
        for (i in 0..n) c.ins[i] = insertionCost(ref, lo + i, p, hi).toDouble()
        rowCosts[p.toString()] = c
        return c
    }

    // The JS keeps the last alignment's rows to skip recomputation; the values are the same, so this recomputes in full.
    private fun align(): List<Step> {
        if (lo != costLo || hi != costHi) {
            costLo = lo; costHi = hi
            rowCosts.clear()
            delCost = DoubleArray(hi - lo)
            for (i in 0 until hi - lo) {
                val at = lo + i
                delCost[i] = if (refCh(at) == refCh(at - 1) || refCh(at) == refCh(at + 1)) C_HELD else deletionCost(ref, at).toDouble()
            }
        }
        val a0 = words[anchor!!].start - lo
        val n = hi - lo
        val m = obs.size
        val w = n + 1
        val d = DoubleArray((m + 1) * w)
        val op = ByteArray((m + 1) * w)
        val jumpFrom = IntArray(m + 1)
        val startsL = ArrayList<Int>()
        for (i in 0..n) if (wordStarts.contains(lo + i)) startsL.add(i)
        fun jumps(j: Int) {
            val row = j * w
            var k = 0
            var low = d[row]
            for (i in 1..n) { val v = d[row + i]; if (v < low) { low = v; k = i } }
            jumpFrom[j] = k
            val via = low + C_JUMP
            for (x in startsL) { val at = row + x; if (via < d[at]) { d[at] = via; op[at] = OP_JUMP.toByte() } }
        }
        java.util.Arrays.fill(d, 0, w, INF)
        java.util.Arrays.fill(op, 0, w, OP_START.toByte())
        d[a0] = 0.0
        op[a0] = OP_START.toByte()
        for (i in (a0 + 1)..n) { d[i] = d[i - 1] + delCost[i - 1]; op[i] = OP_DEL.toByte() }
        jumps(0)
        for (j in 1..m) {
            val p = obs[j - 1].p
            val cc = costsFor(p)
            val sub = cc.sub; val insCost = cc.ins
            val noise = if (j >= 2 && p == obs[j - 2].p) C_HELD else UNIT.toDouble()
            val row = j * w
            val prev = row - w
            val junk = obs[j - 1].junk
            val leadAt = if (j <= lead) a0 else -1
            run {
                val ins = d[prev] + (if (junk) C_PHRASE else if (leadAt == 0) C_LEAD else if (insCost[0] < noise) insCost[0] else noise)
                d[row] = if (ins < INF) ins else INF
                op[row] = (if (ins < INF && leadAt == 0) OP_LEAD else OP_INS).toByte()
            }
            var left = d[row]
            for (i in 1..n) {
                var best = d[prev + i - 1] + sub[i - 1]
                var o = OP_DIAG
                val extra: Double = if (junk) C_PHRASE else if (i == leadAt) C_LEAD else { val c = insCost[i]; if (c < noise) c else noise }
                val ins = d[prev + i] + extra
                if (ins < best) { best = ins; o = if (i == leadAt) OP_LEAD else OP_INS }
                val del = left + delCost[i - 1]
                if (del < best) { best = del; o = OP_DEL }
                d[row + i] = best
                op[row + i] = o.toByte()
                left = best
            }
            jumps(j)
        }
        var i = 0
        for (k in 1..n) if (d[m * w + k] < d[m * w + i]) i = k
        if (System.getenv("KTDBG") == "2")
            System.err.println("WIN lo=$lo hi=$hi a0=$a0 n=$n m=$m lead=$lead iEnd=$i last=${d[m * w + i]}")
        val out = ArrayList<Step>()
        var j = m
        while (true) {
            val o = op[j * w + i].toInt()
            if (o == OP_START) break
            if (o == OP_INS) { j--; out.add(Step(StepOp.INS, at = lo + i, obs = j)) }
            else if (o == OP_LEAD) { j--; out.add(Step(StepOp.LEAD, obs = j)) }
            else if (o == OP_DIAG) { i--; j--; out.add(Step(StepOp.DIAG, ref = lo + i, obs = j)) }
            else if (o == OP_DEL) { i--; out.add(Step(StepOp.DEL, ref = lo + i)) }
            else { out.add(Step(StepOp.JUMP)); i = jumpFrom[j] }
        }
        out.reverse()
        return out
    }

    private fun markPhrases(from: Int) {
        for (end in (from + 1)..obs.size) {
            for (p in phrases) {
                val start = maxOf(0, end - Math.ceil(p.length * 1.6).toInt() - 4)
                val tail = obs.subList(start, end).map { it.p }.joinToString("")
                val a = alignSubstring(tail, 0, tail.length, p, { true })
                if (a == null || a.end < tail.length - 1 || a.cost.toDouble() / UNIT / p.length > C_PHRASE_MAX_COST) continue
                if (anchor != null) {
                    val text = alignSubstring(ref, lo, hi, tail.substring(a.start), { true })
                    if (text != null && text.cost <= a.cost) continue
                }
                for (k in (start + a.start) until end) obs[k].junk = true
            }
        }
    }

    private fun charge(v: Visit, cost: Double) { v.cost += cost; if (cost >= UNIT) v.hard++ }
    private fun subCharge(r: Char, p: Char): Double = if (r == p) 0.0 else if (CONSONANTS.contains(r) && CONSONANTS.contains(p)) subCost(r, p).toDouble() else C_SOFT
    private fun delCharge(at: Int): Double = if (refCh(at) == refCh(at - 1) || refCh(at) == refCh(at + 1)) C_HELD else if (CONSONANTS.contains(ref[at])) UNIT.toDouble() else C_SOFT
    private fun insCharge(at: Int, p: Char, prev: Char?): Double =
        if (p == refCh(at - 1) || p == refCh(at) || p == prev) C_HELD else if (CONSONANTS.contains(p)) UNIT.toDouble() else C_SOFT

    private fun chargeAlign(wi: Int, from: Int, to: Int): List<Step> {
        val start = words[wi].start
        val n = words[wi].end - start
        val m = maxOf(0, to - from)
        val W = m + 1
        val cost = DoubleArray((n + 1) * W)
        val back = IntArray((n + 1) * W)
        val kind = IntArray((n + 1) * W)
        fun obsP(k: Int): Char? = if (k >= 0 && k < obs.size) obs[k].p else null
        for (j in 1..m) {
            cost[j] = cost[j - 1] + insCharge(start, obs[from + j - 1].p, obsP(from + j - 2))
            back[j] = j - 1
            kind[j] = OP_INS
        }
        for (i in 1..n) {
            val at = start + i - 1
            val del = delCharge(at)
            val row = i * W
            val above = row - W
            cost[row] = cost[above] + del
            back[row] = above
            kind[row] = OP_DEL
            for (j in 1..m) {
                val p = obs[from + j - 1].p
                val sub = subCharge(ref[at], p)
                var best = cost[above + j - 1] + sub
                var b = above + j - 1
                var k = OP_DIAG
                val dcost = cost[above + j] + del
                if (dcost < best) { best = dcost; b = above + j; k = OP_DEL }
                val icost = cost[row + j - 1] + insCharge(at + 1, p, obsP(from + j - 2))
                if (icost < best) { best = icost; b = row + j - 1; k = OP_INS }
                cost[row + j] = best
                back[row + j] = b
                kind[row + j] = k
            }
        }
        val path = ArrayList<Step>()
        var cell = n * W + m
        while (cell > 0) {
            val i = cell / W
            val j = cell % W
            val how = kind[cell]
            if (how == OP_DIAG) path.add(Step(StepOp.DIAG, ref = start + i - 1, obs = from + j - 1))
            else if (how == OP_DEL) path.add(Step(StepOp.DEL, ref = start + i - 1))
            else path.add(Step(StepOp.INS, at = start + i, obs = from + j - 1))
            cell = back[cell]
        }
        path.reverse()
        return path
    }

    private fun wrong(v: Visit, last: Int = v.word): Boolean {
        var weight = 0.0
        var consonants = 0
        for (k in words[v.word].start until words[last].end) {
            val hard = CONSONANTS.contains(ref[k])
            weight += if (hard) UNIT.toDouble() else C_SOFT
            if (hard) consonants++
        }
        val length = words[last].end - words[v.word].start
        return v.cost / ((weight * v.covered) / length) > C_WRONG && v.hard >= maxOf(1, minOf(C_MIN_HARD, consonants))
    }

    private fun skeleton(wi: Int) = ref.substring(words[wi].start, words[wi].end).filter { CONSONANTS.contains(it) }
    private fun hasConsonant(wi: Int) = ref.substring(words[wi].start, words[wi].end).any { CONSONANTS.contains(it) }

    private fun scoreGap(from: Int, to: Int, said: List<Heard>): Visit {
        val start = words[from].start
        val end = words[to].end
        val v = Visit(from, end - start, said.size, 0.0, 0, 0, 0, 0)
        val a = alignSubstring(ref, start, end, said.map { it.p }.joinToString(""), { it == start }, AlignOptions(strictStart = true))
            ?: return v.copy(cost = INF, hard = Int.MAX_VALUE)
        var at = start
        for (o in a.path) {
            if (o.op == OpKind.INS) charge(v, insCharge(at, o.obs, said.getOrNull(o.obsAt - 1)?.p))
            else {
                at = a.start + o.refAt + 1
                charge(v, if (o.op == OpKind.DEL) delCharge(at - 1) else subCharge(o.ref, if (o.op == OpKind.SUB) o.obs else o.ref))
            }
        }
        for (k in a.end until end) charge(v, delCharge(k))
        return v
    }

    private fun edgeFit(wi: Int, heard: List<Char>, after: Boolean, noise: Boolean = false): DoubleArray {
        val w = words[wi]
        val n = w.end - w.start
        fun r(i: Int) = if (after) w.start + i else w.end - 1 - i
        fun pos(i: Int) = if (after) w.start + i else w.end - i
        fun ins(i: Int, j: Int): Double {
            val cost = insertionCost(ref, pos(i), heard[j - 1], w.end).toDouble()
            return if (noise) minOf(cost, if (j >= 2 && heard[j - 1] == heard[j - 2]) C_HELD else UNIT.toDouble()) else cost
        }
        fun del(i: Int): Double =
            if (noise && (refCh(r(i)) == refCh(r(i) - 1) || refCh(r(i)) == refCh(r(i) + 1))) C_HELD else deletionCost(ref, r(i)).toDouble()
        var row = DoubleArray(heard.size + 1)
        for (j in 1..heard.size) row[j] = row[j - 1] + ins(0, j)
        for (i in 1..n) {
            val next = DoubleArray(heard.size + 1)
            next[0] = row[0] + del(i - 1)
            for (j in 1..heard.size) {
                next[j] = minOf(row[j - 1] + subCost(ref[r(i - 1)], heard[j - 1]), row[j] + del(i - 1), next[j - 1] + ins(i, j))
            }
            row = next
        }
        return row
    }

    private fun resplit(issue: Issue, v: Visit, after: Boolean) {
        if (v.obsFrom < 0) return
        val at = ArrayList<Int>()
        for (k in v.obsFrom until v.obsTo) if (!obs[k].junk) at.add(k)
        if (!after) at.reverse()
        val heard = at.map { obs[it].p }
        val keep = at.filter { it < issue.obsFrom || it >= issue.obsTo }.map { obs[it].p }
        val now = edgeFit(v.word, keep, after)[keep.size]
        val fit = edgeFit(v.word, heard, after)
        var best = -1
        var s = 0
        while (s + C_MIN_ADDED + 1 <= heard.size) {
            if (heard.subList(s, heard.size).count { CONSONANTS.contains(it) } >= 2) {
                if (best < 0 || fit[s] < fit[best]) best = s
            }
            s++
        }
        if (best < 0 || fit[best] > now) return
        val rest = at.subList(best, at.size).sorted()
        issue.obsFrom = rest[0]
        issue.obsTo = rest.last() + 1
        issue.observed = rest.map { obs[it].p }.joinToString("")
    }

    private fun wordSteps(wi: Int, from: Int, to: Int): List<Step> {
        val word = words[wi]; val n = word.end - word.start; val m = to - from; val width = m + 1
        val d = DoubleArray((n + 1) * width)
        val op = IntArray(d.size)
        fun ins(at: Int, j: Int): Double = minOf(insertionCost(ref, at, obs[from + j - 1].p, word.end).toDouble(),
            if (from + j - 2 >= 0 && obs[from + j - 1].p == obs[from + j - 2].p) C_HELD else UNIT.toDouble())
        fun del(at: Int): Double = if (refCh(at) == refCh(at - 1) || refCh(at) == refCh(at + 1)) C_HELD else deletionCost(ref, at).toDouble()
        for (j in 1..m) { d[j] = d[j - 1] + ins(word.start, j); op[j] = OP_INS }
        for (i in 1..n) {
            val row = i * width; val prev = row - width; val at = word.start + i - 1
            d[row] = d[prev] + del(at); op[row] = OP_DEL
            for (j in 1..m) {
                val p = obs[from + j - 1].p
                d[row + j] = d[prev + j - 1] + subCost(ref[at], p); op[row + j] = OP_DIAG
                val deletion = d[prev + j] + del(at)
                if (deletion < d[row + j]) { d[row + j] = deletion; op[row + j] = OP_DEL }
                val insertion = d[row + j - 1] + ins(at + 1, j)
                if (insertion < d[row + j]) { d[row + j] = insertion; op[row + j] = OP_INS }
            }
        }
        val path = ArrayList<Step>()
        var i = n; var j = m
        while (i != 0 || j != 0) {
            val o = op[i * width + j]
            if (o == OP_DIAG) { i--; j--; path.add(Step(StepOp.DIAG, ref = word.start + i, obs = from + j)) }
            else if (o == OP_DEL) { i--; path.add(Step(StepOp.DEL, ref = word.start + i)) }
            else { j--; path.add(Step(StepOp.INS, at = word.start + i, obs = from + j)) }
        }
        path.reverse()
        return path
    }

    class FitMatch(val refAt: Int, val obs: Int)
    class FitSpan(val cost: Double, val matches: List<FitMatch>)
    private fun fitSpan(reference: String, from: Int, to: Int): FitSpan? {
        val n = reference.length; val m = to - from
        if (n == 0 || m < 0 || from < 0 || to > obs.size) return null
        val width = m + 1
        val d = DoubleArray((n + 1) * width)
        val op = IntArray(d.size)
        val ps = CharArray(m + 1)
        val noise = DoubleArray(m + 1)
        val plain = DoubleArray(m + 1)
        for (j in 1..m) {
            val p = obs[from + j - 1].p
            ps[j] = p
            noise[j] = if (from + j - 2 >= 0 && p == obs[from + j - 2].p) C_HELD else UNIT.toDouble()
            val c = insertionCost("", 0, p, 0).toDouble()
            plain[j] = if (c < noise[j]) c else noise[j]
        }
        fun ins(at: Int, j: Int): Double {
            val p = ps[j]
            if (!((at > 0 && reference[at - 1] == p) || (at < n && reference[at] == p))) return plain[j]
            return minOf(insertionCost(reference, at, p, n).toDouble(), noise[j])
        }
        fun refc(i: Int): Char? = if (i >= 0 && i < n) reference[i] else null
        fun del(at: Int): Double = if (refc(at) == refc(at - 1) || refc(at) == refc(at + 1)) C_HELD else deletionCost(reference, at).toDouble()
        val subRows = HashMap<Char, DoubleArray>()
        for (j in 1..m) { d[j] = d[j - 1] + ins(0, j); op[j] = OP_INS }
        for (i in 1..n) {
            val row = i * width; val prev = row - width; val at = i - 1
            val r = reference[at]
            val sub = subRows.getOrPut(r) { val a = DoubleArray(m + 1); for (j in 1..m) a[j] = subCost(r, ps[j]).toDouble(); a }
            val removal = del(at)
            d[row] = d[prev] + removal; op[row] = OP_DEL
            for (j in 1..m) {
                var best = d[prev + j - 1] + sub[j]
                var o = OP_DIAG
                val deletion = d[prev + j] + removal
                if (deletion < best) { best = deletion; o = OP_DEL }
                val insertion = d[row + j - 1] + ins(at + 1, j)
                if (insertion < best) { best = insertion; o = OP_INS }
                d[row + j] = best; op[row + j] = o
            }
        }
        val matches = ArrayList<FitMatch>()
        var i = n; var j = m
        while (i != 0 || j != 0) {
            val o = op[i * width + j]
            if (o == OP_DIAG) { i--; j--; matches.add(FitMatch(i, from + j)) }
            else if (o == OP_DEL) i--
            else if (j != 0) j--
            else break
        }
        return FitSpan(d[n * width + m], matches)
    }

    private fun suffixUnspoken(formLength: Int, matches: List<FitMatch>): Boolean {
        if (frameMs <= 0) return false
        var stemEnd = -1
        var onsetStart = Int.MAX_VALUE
        for (m in matches) {
            val ph = obs[m.obs]
            if (ph.conf < minConfidence) continue
            if (m.refAt < formLength) stemEnd = maxOf(stemEnd, ph.end) else onsetStart = minOf(onsetStart, ph.start)
        }
        return stemEnd >= 0 && onsetStart < Int.MAX_VALUE && (onsetStart - stemEnd - 1).toLong() * frameMs < C_SUFFIX_HOLD_MS
    }

    // ---------------- judge (checker.ts ~1585-2340; the seam-excision block, which needs `seamInsertion`, is not ported) ----------------
    class JudgeResult(val issues: LinkedHashMap<Int, Issue>, val head: Int, val furthestW: Int, val steps: List<Step>, val right: HashSet<Int>, val visits: List<Visit>, val lexical: List<Issue>, val bound: Set<Int>)
    class Repair(val from: Int, val to: Int, val path: List<Step>)
    class StepEdit(val lo: Int, val hi: Int, val path: List<Step>)
    private class Within(val issue: Issue, val v: Visit, val after: Boolean)
    private class Inner(val at: Int, val obs: Int)
    private class Gap(val word: Int, var last: Int, val obsFrom: Int, val obsTo: Int)
    private fun sub(a: Int, b: Int): List<Heard> = if (a >= b || a < 0) emptyList() else obs.subList(minOf(a, obs.size), minOf(b, obs.size))
    private fun subS(st: List<Step>, a: Int, b: Int): List<Step> = if (a >= b || a < 0) emptyList() else st.subList(minOf(a, st.size), minOf(b, st.size))

    private fun judge(stepsIn: List<Step>, recoverAdditions: Boolean = true): JudgeResult? {
        val visits = ArrayList<Visit>()
        val added = ArrayList<Issue>()
        var cur: Visit? = null
        var block = ArrayList<Int>()
        var inner = ArrayList<Inner>()
        var head = -1
        val within = ArrayList<Within>()
        fun flushInner() {
            val v = cur
            if (v == null || inner.isEmpty()) { inner = ArrayList(); return }
            if (inner.size >= C_MIN_ADDED + 1 && inner.count { CONSONANTS.contains(obs[it.obs].p) } >= 2) {
                val w = words[v.word]
                val after = inner[0].at - w.start >= (w.end - w.start) / 2.0
                val word = if (after) nextWord(v.word) else v.word
                val text = inner.map { obs[it.obs].p }.joinToString("")
                val issue = Issue("added_word", word, word, inner[0].obs, inner.last().obs + 1, observed = text)
                added.add(issue)
                within.add(Within(issue, v, after))
            } else for (k in inner) charge(v, insCharge(k.at, obs[k.obs].p, if (k.obs - 1 >= 0) obs[k.obs - 1].p else null))
            inner = ArrayList()
        }
        fun close() { flushInner(); if (cur != null) visits.add(cur!!); cur = null }
        var stepAt = 0
        while (stepAt < stepsIn.size) {
            val s = stepsIn[stepAt]
            if (s.op == StepOp.JUMP) { close(); block = ArrayList(); stepAt++; continue }
            if (s.op == StepOp.LEAD) { stepAt++; continue }
            if (s.op == StepOp.INS) {
                val c = cur
                val inside = c != null && !wordStarts.contains(s.at) && s.at > words[c.word].start && s.at < words[c.word].end
                if (obs[s.obs].junk) { stepAt++; continue }
                if (inside) { inner.add(Inner(s.at, s.obs)); c!!.obsTo = s.obs + 1; c.stepTo = stepAt + 1 }
                else if (cur != null || visits.isNotEmpty()) block.add(s.obs)
                stepAt++; continue
            }
            val wi = index.wordAt(s.ref)
            val c0 = cur
            if (c0 == null || c0.word != wi) {
                val prev = c0
                close()
                if (block.size >= C_MIN_ADDED && block.count { CONSONANTS.contains(obs[it].p) } >= 2 && prev != null && nextWord(prev.word) == wi) {
                    val text = block.map { obs[it].p }.joinToString("")
                    added.add(Issue("added_word", wi, wi, block[0], block.last() + 1, observed = text))
                }
                block = ArrayList()
                cur = Visit(wi, 0, 0, 0.0, 0, 0, if (s.op == StepOp.DIAG) s.obs else -1, -1, stepAt)
            }
            flushInner()
            val v = cur!!
            v.stepTo = stepAt + 1
            v.covered++
            if (s.op == StepOp.DIAG) {
                if (v.obsFrom < 0) v.obsFrom = s.obs
                v.obsTo = s.obs + 1
                v.consumed++
                charge(v, subCharge(ref[s.ref], obs[s.obs].p))
                if (ref[s.ref] == obs[s.obs].p && CONSONANTS.contains(ref[s.ref])) v.kept++
                head = wi
            } else charge(v, delCharge(s.ref))
            stepAt++
        }
        close()
        for (x in within) resplit(x.issue, x.v, x.after)
        val anchorI = anchor ?: return null
        fun length(wi: Int) = words[wi].end - words[wi].start
        fun counts(v: Visit) = v.consumed > 0 && v.covered.toDouble() / length(v.word) >= C_MIN_COVERAGE &&
            (if (hasConsonant(v.word)) v.kept > 0 && v.consumed >= minOf(2, length(v.word)) else true)
        val lastVisits = LinkedHashMap<Int, Visit>()
        val right = HashSet<Int>()
        for (v in visits) {
            if (!counts(v) || v.word < anchorI) continue
            lastVisits[v.word] = v
            if (!wrong(v)) right.add(v.word)
        }
        for (v in visits) {
            if (!counts(v) || wrong(v) || v.word < anchorI || v.obsFrom < 0 || v.obsTo <= v.obsFrom) continue
            growSpan(readAyah, ayahOf[v.word], v.word, obs[v.obsFrom].start, obs[v.obsTo - 1].end + 1)
        }
        val steps = stepsIn
        fun heardOf(v: Visit) = sub(v.obsFrom, v.obsTo).map { it.p }.joinToString("")
        if (recoverAdditions) {
            val original = visits.filter { counts(it) && !wrong(it) }
            val intact = original.filter { lexical.matches(it.word, heardOf(it)) }
            val repairs = ArrayList<Repair>()
            fun weight(wi: Int): Double = ref.substring(words[wi].start, words[wi].end).sumOf { if (CONSONANTS.contains(it)) UNIT.toDouble() else C_SOFT }
            class PairV(val left: Visit, val right: Visit, val strict: Boolean)
            val pairs = ArrayList<PairV>()
            for (i in 1 until original.size) pairs.add(PairV(original[i - 1], original[i], false))
            for (i in 1 until intact.size) {
                pairs.add(PairV(intact[i - 1], intact[i], true))
                if (i >= 2) {
                    val left = intact[i - 2]; val detour = intact[i - 1]; val rgt = intact[i]
                    if (nextWord(left.word) == rgt.word && detour.word > nextWord(rgt.word) &&
                        !visits.any { v -> v.word == detour.word && v.obsTo <= left.obsFrom && v.obsFrom >= 0 && lexical.matches(v.word, heardOf(v)) }) {
                        pairs.add(PairV(left, rgt, true))
                    }
                }
            }
            for (p in pairs) {
                val left = p.left; val rgt = p.right; val strict = p.strict
                if (nextWord(left.word) != rgt.word || left.obsTo > rgt.obsFrom || left.stepFrom == null || rgt.stepTo == null) continue
                if (repairs.any { left.stepFrom!! < it.to && rgt.stepTo!! > it.from }) continue
                if (strict && open[rgt.word]?.issue?.cls != "added_word" && intact.count { it.obsFrom >= rgt.obsTo } > 1) continue
                if (strict && visits.any { v -> v.word == left.word && v.obsFrom >= left.obsTo && v.obsTo <= rgt.obsFrom && counts(v) && !wrong(v) }) continue
                if (open[rgt.word]?.issue?.cls == "wrong_word" || visits.any { v -> v.word == rgt.word && v.obsFrom >= left.obsTo && v.obsFrom < rgt.obsFrom }) continue
                if (added.any { it.word == rgt.word && it.obsFrom >= left.obsFrom && it.obsTo <= rgt.obsTo }) continue
                val from = left.obsFrom; val to = rgt.obsTo
                val represented = subS(steps, left.stepFrom!!, rgt.stepTo!!).filter { it.op != StepOp.DEL && it.op != StepOp.JUMP }.map { it.obs }
                if (represented.size != to - from || represented.withIndex().any { it.value != from + it.index }) continue
                val heardL = sub(from, to)
                if (heardL.any { it.junk }) continue
                val phones = heardL.map { it.p }
                val n = phones.size
                val leftLength = words[left.word].end - words[left.word].start
                val rightLength = words[rgt.word].end - words[rgt.word].start
                if (n < leftLength + rightLength + C_MIN_ADDED) continue
                val leftNow = phones.subList(0, maxOf(0, left.obsTo - from))
                val rightNow = phones.subList(maxOf(0, rgt.obsFrom - from), phones.size).reversed()
                val leftLimit = minOf(C_WRONG * weight(left.word), edgeFit(left.word, leftNow, true, true)[leftNow.size])
                val rightLimit = minOf(C_WRONG * weight(rgt.word), edgeFit(rgt.word, rightNow, false, true)[rightNow.size])
                val l = edgeFit(left.word, phones, true, true)
                val r = edgeFit(rgt.word, phones.reversed(), false, true)
                var joined = INF
                for (a in 0..n) joined = minOf(joined, l[a] + r[n - a])
                val consonants = IntArray(n + 1)
                for (i in phones.indices) consonants[i + 1] = consonants[i] + (if (CONSONANTS.contains(phones[i])) 1 else 0)
                var bestA = -1; var bestB = -1; var bestCost = INF
                var a = 1
                while (a + C_MIN_ADDED < n) {
                    if (l[a] <= leftLimit) {
                        var b = a + C_MIN_ADDED
                        while (b < n) {
                            if (consonants[b] - consonants[a] >= 2 && r[n - b] <= rightLimit) {
                                val cost = l[a] + r[n - b]
                                if (joined - cost >= C_MIN_HARD * UNIT) {
                                    if (bestA < 0 || cost < bestCost || (cost == bestCost && b - a < bestB - bestA)) { bestA = a; bestB = b; bestCost = cost }
                                }
                            }
                            b++
                        }
                    }
                    a++
                }
                if (bestA < 0) continue
                if (phones.subList(bestA, bestB).filter { CONSONANTS.contains(it) }.toSet().size < 2) continue
                val ia = from + bestA; val ib = from + bestB
                val insertion = (ia until ib).map { Step(StepOp.INS, at = words[rgt.word].start, obs = it) }
                repairs.add(Repair(left.stepFrom!!, rgt.stepTo!!, wordSteps(left.word, from, ia) + insertion + wordSteps(rgt.word, ib, to)))
            }
            if (repairs.isNotEmpty()) {
                val repaired = ArrayList(steps)
                for (rp in repairs.sortedByDescending { it.from }) {
                    for (i in 0 until (rp.to - rp.from)) repaired.removeAt(rp.from)
                    repaired.addAll(rp.from, rp.path)
                }
                return judge(repaired, false)
            }
        }
        val seen = lastVisits.keys.toList()
        val issues = LinkedHashMap<Int, Issue>()
        if (seen.isEmpty()) return null
        val first = seen.min() + (if (fromLock) 1 else 0)
        val reached = maxOf(seen.filter { right.contains(it) }.maxOrNull() ?: first, first)
        var gap: Gap? = null
        fun flush(after: Visit?) {
            val g = gap ?: return
            val said = if (after != null) sub(g.obsFrom, after.obsFrom) else emptyList()
            val expected = words[g.last].end - words[g.word].start
            if (said.size >= maxOf(C_MIN_ADDED, expected / 2) && said.any { CONSONANTS.contains(it.p) }) {
                if (wrong(scoreGap(g.word, g.last, said), g.last)) {
                    issues[g.word] = Issue("wrong_word", g.word, g.last, g.obsFrom, after!!.obsFrom, observed = said.map { p -> p.p }.joinToString(""), stringPath = true)
                }
                gap = null
                return
            }
            val was = open[g.word]?.issue?.cls
            if (!(g.last < head || was == "omitted_word" || was == "skipped_passage")) { gap = null; return }
            fun skeletonEq(a: Int, b: Int): Boolean {
                val x = skeleton(a); val y = skeleton(b)
                if (x.isEmpty() || y.isEmpty() || x == y) return false
                val longer = if (x.length >= y.length) x else y
                val shorter = if (x.length >= y.length) y else x
                return longer.length == shorter.length + 1 && longer.endsWith(shorter)
            }
            fun onStartI(i: Issue) = ayahFirst[ayahOf[i.word]] == i.word
            fun slide(match: (Int, Int) -> Boolean): List<Issue> {
                val out = ArrayList<Issue>()
                var r: Gap = g
                var v: Visit? = after
                while (v != null && nextWord(r.last) == v.word && match(r.word, v.word)) {
                    r = Gap(nextWord(r.word), v.word, v.obsTo, v.obsTo)
                    out.add(Issue("omitted_word", r.word, r.last, r.obsFrom, r.obsTo))
                    v = lastVisits[nextWord(v.word)]
                }
                var l: Gap = g
                var w2: Visit? = lastVisits[prevWord(l.word)]
                while (w2 != null && match(w2.word, l.last)) {
                    l = Gap(w2.word, prevWord(l.last), w2.obsFrom, w2.obsFrom)
                    out.add(Issue("omitted_word", l.word, l.last, l.obsFrom, l.obsTo))
                    w2 = lastVisits[prevWord(w2.word)]
                }
                return out
            }
            fun blankOwned(from: Int, to: Int): Boolean {
                val fr = frames
                if (fr == null || fr.startFrame < 0 || from < fr.startFrame || to > fr.endFrame) return true
                val owns = StrictMath.log(0.5)
                for (f in from until to) if (fr.row(f)[0] < owns) return false
                return true
            }
            fun anchored(i: Issue): Boolean {
                val at = i.obsFrom
                if (at > 0 && at < obs.size && frameMs > 0) {
                    val a = obs[at - 1].end + 1; val b = obs[at].start
                    if (b - a >= minGapFrames(frameMs) && blankOwned(a, b)) return true
                }
                return visits.any { v -> v.consumed > 0 && v.obsFrom >= 0 && v.covered.toDouble() / length(v.word) < C_MIN_COVERAGE && v.obsFrom <= at && at <= v.obsTo }
            }
            var chosen = Issue("omitted_word", g.word, g.last, g.obsFrom, g.obsTo)
            if (!onStartI(chosen)) {
                val today = slide { a, b -> skeleton(a) == skeleton(b) }.firstOrNull { onStartI(it) } ?: chosen
                val pauseSeam = if (onStartI(today)) null else slide(::skeletonEq).firstOrNull { onStartI(it) && anchored(it) }
                chosen = pauseSeam ?: today
            }
            val n = words.subList(chosen.word, chosen.last + 1).count { it.end > it.start }
            issues[chosen.word] = Issue(if (n >= 3) "skipped_passage" else "omitted_word", chosen.word, chosen.last, chosen.obsFrom, chosen.obsTo)
            gap = null
        }
        val top = seen.max()
        for (wi in first..top) {
            if (length(wi) == 0) continue
            val v = lastVisits[wi]
            if (v == null) {
                var before = 0
                for (x in lastVisits.values) if (x.word < wi) before = maxOf(before, x.obsTo)
                val g = gap
                if (g != null) g.last = wi else gap = Gap(wi, wi, before, before)
                continue
            }
            flush(v)
            if (wi == head && v.covered < length(wi)) continue
            if (!right.contains(wi)) {
                issues[wi] = Issue("wrong_word", wi, wi, v.obsFrom, v.obsTo, observed = sub(v.obsFrom, v.obsTo).map { it.p }.joinToString(""), stringPath = true)
            }
        }
        flush(null)
        for (a in added) if (a.word >= first && !issues.containsKey(a.word)) issues[a.word] = a
        val candidates = ArrayList<Issue>()
        fun heardV(v: Visit) = sub(v.obsFrom, v.obsTo).map { it.p }.joinToString("")
        fun complete(v: Visit) = v.covered == length(v.word) && v.obsFrom >= 0 && v.stepFrom != null && v.stepTo != null && lexical.matches(v.word, heardV(v))
        val intact2 = visits.filter { counts(it) && !wrong(it) && complete(it) }
        for (i in 1 until intact2.size) {
            val left = intact2[i - 1]; val rgt = intact2[i]; val wi = nextWord(left.word)
            if (wi < first || nextWord(wi) != rgt.word || left.obsTo >= rgt.obsFrom || issues.containsKey(wi)) continue
            if (listOf(left.obsTo, rgt.obsFrom).any { at -> at - 1 >= 0 && at < obs.size && obs[at - 1].p == obs[at].p }) continue
            if (visits.any { it.word == wi && complete(it) }) continue
            if (added.any { it.obsFrom < rgt.obsTo && it.obsTo > left.obsFrom }) continue
            val path = subS(steps, left.stepFrom!!, rgt.stepTo!!)
            if (path.any { it.op == StepOp.JUMP || it.op == StepOp.LEAD || ((it.op == StepOp.DIAG || it.op == StepOp.DEL) && (index.wordAt(it.ref) < left.word || index.wordAt(it.ref) > rgt.word)) }) continue
            val represented = path.filter { it.op != StepOp.DEL && it.op != StepOp.JUMP }.map { it.obs }
            if (represented.size != rgt.obsTo - left.obsFrom || represented.withIndex().any { it.value != left.obsFrom + it.index }) continue
            if (sub(left.obsFrom, rgt.obsTo).any { it.junk }) continue
            val observed = sub(left.obsTo, rgt.obsFrom).map { it.p }.joinToString("")
            if (lexical.alternative(wi, observed, NeighbourContext(
                    if (ayahOf[left.word] == ayahOf[wi]) heardV(left) else null,
                    if (ayahOf[rgt.word] == ayahOf[wi]) heardV(rgt) else null))) {
                candidates.add(Issue("wrong_word", wi, wi, left.obsTo, rgt.obsFrom, observed = observed, supportRange = Pair(left.obsFrom, rgt.obsTo)))
            }
        }
        val settledV = visits.filter { counts(it) && !wrong(it) && it.word >= first && it.obsFrom >= 0 && it.stepFrom != null && it.stepTo != null }
        for (i in 0 until settledV.size - 1) {
            val left = settledV[i]; val rgt = settledV[i + 1]
            if (nextWord(left.word) != rgt.word || left.obsTo > rgt.obsFrom || rgt.stepFrom!! < left.stepTo!!) continue
            if (issues.containsKey(left.word)) continue
            if (settledV.any { it !== left && it.word == left.word && lexical.matches(it.word, heardV(it)) }) continue
            val between = subS(steps, left.stepTo!!, rgt.stepFrom!!)
            if (between.any { it.op != StepOp.INS }) continue
            val gapObs = between.filter { it.op == StepOp.INS }.map { it.obs }
            if (gapObs.size != rgt.obsFrom - left.obsTo || gapObs.withIndex().any { it.value != left.obsTo + it.index }) continue
            if (sub(left.obsFrom, rgt.obsFrom).any { it.junk }) continue
            if (added.any { it.obsFrom < rgt.obsFrom && it.obsTo > left.obsFrom }) continue
            val observed = sub(left.obsFrom, rgt.obsFrom).map { it.p }.joinToString("")
            val ending = lexical.ending(left.word, observed)
            if (ending?.observedConsonant != true) continue
            candidates.add(Issue("wrong_word", left.word, left.word, left.obsFrom, rgt.obsFrom, observed = observed, wordLocal = true))
        }
        for (i in 0 until settledV.size - 1) {
            val left = settledV[i]; val rgt = settledV[i + 1]
            if (nextWord(left.word) != rgt.word || left.obsTo > rgt.obsFrom || rgt.stepFrom!! < left.stepTo!!) continue
            if (issues.containsKey(left.word) || candidates.any { it.word == left.word }) continue
            if (settledV.any { it !== left && it.word == left.word && lexical.matches(it.word, heardV(it)) }) continue
            val alts = lexical.droppedSuffixes(left.word)
            if (alts.isEmpty()) continue
            val from = left.obsFrom; val to = rgt.obsTo
            if (to <= from || sub(from, to).any { it.junk }) continue
            if (visits.any { it !== left && it !== rgt && it.obsFrom < to && it.obsTo > from }) continue
            if (added.any { it.obsFrom < to && it.obsTo > from }) continue
            val next = ref.substring(words[rgt.word].start, words[rgt.word].end)
            val written = fitSpan(ref.substring(words[left.word].start, words[left.word].end) + next, from, to) ?: continue
            var bestForm: String? = null; var bestCost = INF; var bestMatches: List<FitMatch>? = null
            for (form in alts) {
                val fit = fitSpan(form + next, from, to) ?: continue
                if (bestForm == null || fit.cost < bestCost) { bestForm = form; bestCost = fit.cost; bestMatches = fit.matches }
            }
            if (bestForm == null || written.cost - bestCost < UNIT) continue
            if (!suffixUnspoken(bestForm.length, bestMatches!!)) continue
            candidates.add(Issue("wrong_word", left.word, left.word, from, if (rgt.obsFrom > from) rgt.obsFrom else left.obsTo,
                observed = bestForm, supportRange = Pair(from, to), pair = bestForm + next))
        }
        for (left in settledV) {
            if (left.covered != length(left.word)) continue
            if (issues.containsKey(left.word) || candidates.any { it.word == left.word }) continue
            if (settledV.any { it !== left && it.word == left.word && lexical.matches(it.word, heardV(it)) }) continue
            val partner = nextWord(left.word)
            if (partner >= words.size || settledV.any { it.word == partner }) continue
            val alts = lexical.droppedSuffixes(left.word)
            if (alts.isEmpty()) continue
            val later = settledV.firstOrNull { it.obsFrom >= left.obsTo && it.word > left.word }
            val from = left.obsFrom; val to = if (later != null) later.obsFrom else left.obsTo
            if (to <= from || sub(from, to).any { it.junk }) continue
            if (visits.any { it !== left && it.word != partner && it.obsFrom < to && it.obsTo > from && counts(it) }) continue
            if (added.any { it.obsFrom < to && it.obsTo > from }) continue
            val next = ref.substring(words[partner].start, words[partner].end)
            if (next.isEmpty()) continue
            val written = fitSpan(ref.substring(words[left.word].start, words[left.word].end) + next, from, to) ?: continue
            var bestForm: String? = null; var bestCost = INF; var bestMatches: List<FitMatch>? = null
            for (form in alts) {
                val fit = fitSpan(form + next, from, to) ?: continue
                if (bestForm == null || fit.cost < bestCost) { bestForm = form; bestCost = fit.cost; bestMatches = fit.matches }
            }
            if (bestForm == null || written.cost - bestCost < UNIT) continue
            val seq = bestForm + next
            var need = 0; var got = 0
            for (k in next.indices) if (CONSONANTS.contains(next[k])) {
                need++
                val at = bestForm.length + k
                if (bestMatches!!.any { it.refAt == at && obs[it.obs].p == seq[at] }) got++
            }
            if (need == 0 || got < need) continue
            if (!suffixUnspoken(bestForm.length, bestMatches!!)) continue
            var onsetObs = to
            for (m in bestMatches!!) if (m.refAt >= bestForm.length) onsetObs = minOf(onsetObs, m.obs)
            candidates.add(Issue("wrong_word", left.word, left.word, from, if (onsetObs > from) onsetObs else left.obsTo,
                observed = bestForm, supportRange = Pair(from, to), pair = seq, pairOnset = true))
        }
        fun phraseSpan(s: String): Boolean = phrases.any { p ->
            if (Math.abs(p.length - s.length) > Math.ceil(p.length * 0.6).toInt() + 4) false
            else {
                val hit = alignSubstring(s, 0, s.length, p, { true })
                hit != null && hit.start == 0 && hit.end >= s.length - 1 && hit.cost.toDouble() / UNIT / p.length <= C_PHRASE_MAX_COST
            }
        }
        for (w1 in LinkedHashSet(visits.map { it.word })) {
            if (w1 < first || words[w1].end == words[w1].start || ayahFirst[ayahOf[w1]] != w1) continue
            val prev = prevWord(w1)
            if (prev < 0 || ayahOf[prev] == ayahOf[w1]) continue
            val lefts = visits.filter { it.word == prev && complete(it) }
            val rights = visits.filter { it.word == w1 && complete(it) }
            var bestLeft: Visit? = null; var bestRight: Visit? = null
            for (rgt in rights) for (lf in lefts) {
                if (lf.obsTo > rgt.obsFrom) continue
                val lTo = lf.stepTo; val rFrom = rgt.stepFrom
                if (lTo != null && rFrom != null && rFrom < lTo) continue
                if (bestRight == null || rgt.obsFrom < bestRight.obsFrom || (rgt.obsFrom == bestRight.obsFrom && lf.obsTo > bestLeft!!.obsTo)) { bestLeft = lf; bestRight = rgt }
            }
            if (bestRight == null || bestRight.obsFrom <= bestLeft!!.obsTo) continue
            val raw = sub(bestLeft.obsTo, bestRight.obsFrom).filter { !it.junk }.map { it.p }.joinToString("")
            val said = stripEdge(raw)
            if (said.isEmpty() || phraseSpan(said)) continue
            if (lexical.surplusWord(w1, said) == null) continue
            val existing = issues[w1]
            if (existing != null && existing.cls != "added_word") continue
            issues[w1] = Issue("added_word", w1, w1, bestLeft.obsTo, bestRight.obsFrom, observed = said, lexicon = true)
        }
        val residueConsonant: Set<Char> = CONSONANTS + setOf('\u0687', '\u06BA', '\u06FE')
        val inventory = index.tokens.toList()
        fun gapBlank(from: Int, to: Int): Boolean {
            val fr = frames
            if (fr == null || fr.startFrame < 0 || from < fr.startFrame || to > fr.endFrame) return true
            val owns = StrictMath.log(0.5)
            for (f in from until to) if (fr.row(f)[0] < owns) return false
            return true
        }
        fun argmax(frame: Int): Int {
            val row = frames!!.row(frame)
            var best = 0
            for (i in 1 until row.size) if (row[i] > row[best]) best = i
            return best
        }
        fun runEndPause(prev: Int): Boolean {
            if (frameMs <= 0 || prev < 0 || prev + 1 >= obs.size) return false
            var a = obs[prev].end + 1
            val b = obs[prev + 1].start
            val fr = frames
            if (fr != null && fr.startFrame >= 0 && a >= fr.startFrame && b <= fr.endFrame) {
                val id = tokenId[obs[prev].p]
                if (id != null && id != 0) while (a < b && argmax(a) == id) a++
            }
            return b - a >= minGapFrames(frameMs) && gapBlank(a, b)
        }
        fun formed(s: String) = collapseHeld(s.toList()).joinToString("")
        fun pausalVisit(v: Visit): Boolean {
            val iso = index.isolatedWordForms.getOrNull(v.word)
            if (iso.isNullOrEmpty() || v.obsFrom < 0 || v.obsTo <= v.obsFrom || v.stepFrom == null || v.stepTo == null) return false
            return formed(heardV(v)) == formed(iso) || formed(stripEdge(heardV(v))) == formed(stripEdge(iso))
        }
        fun residueClear(at: Int): Boolean {
            val fr = frames
            if (fr == null || fr.startFrame < 0) return true
            val a = obs[at].start; val b = obs[at].end + 1
            if (a < fr.startFrame || b > fr.endFrame) return true
            for (f in a until b) {
                val id = argmax(f)
                if (id != 0 && residueConsonant.contains(inventory.getOrElse(id - 1) { ' ' })) return false
            }
            return true
        }
        fun procliticCut(v: Visit): Int? {
            if (!procliticOnset(v.word) || v.obsFrom < 0 || v.obsTo <= v.obsFrom || v.stepFrom == null || v.stepTo == null) return null
            val heardRaw = heardV(v)
            val tails = ArrayList<String>()
            for (full in listOf(ref.substring(words[v.word].start, words[v.word].end), index.isolatedWordForms.getOrNull(v.word) ?: "")) {
                if (full.isNotEmpty() && "وفبكل".contains(full[0]) && formed(heardRaw) != formed(full)) tails.add(full.substring(1))
            }
            for (tail in tails) {
                val stem = if (C_VOWEL.contains(tail.firstOrNull() ?: ' ')) tail.substring(1) else tail
                val wantTail = formed(tail); val wantStem = formed(stem)
                if (wantStem.isEmpty()) continue
                for (i in heardRaw.indices) {
                    val suf = formed(heardRaw.substring(i))
                    if (suf != wantTail && suf != wantStem) continue
                    val keepsVowel = suf == wantTail && C_VOWEL.contains(tail.firstOrNull() ?: ' ')
                    if (keepsVowel && !residueClear(v.obsFrom + i)) return null
                    return v.obsFrom + i
                }
            }
            return null
        }
        for (rightWord in LinkedHashSet(visits.map { it.word })) {
            if (rightWord < first || words[rightWord].end == words[rightWord].start || ayahFirst[ayahOf[rightWord]] == rightWord) continue
            val prev = prevWord(rightWord)
            if (prev < 0 || ayahOf[prev] != ayahOf[rightWord] || !waqfMarked(prev)) continue
            val lefts = visits.filter { it.word == prev && (complete(it) || pausalVisit(it)) }
            val rights = visits.filter { it.word == rightWord && (complete(it) || procliticCut(it) != null) }
            var bestLeft: Visit? = null; var bestRight: Visit? = null
            for (rgt in rights) for (lf in lefts) {
                if (lf.obsTo > rgt.obsFrom) continue
                val lTo = lf.stepTo; val rFrom = rgt.stepFrom
                if (lTo != null && rFrom != null && rFrom < lTo) continue
                if (bestRight == null || rgt.obsFrom < bestRight.obsFrom || (rgt.obsFrom == bestRight.obsFrom && lf.obsTo > bestLeft!!.obsTo)) { bestLeft = lf; bestRight = rgt }
            }
            if (bestRight == null) continue
            val bl = bestLeft ?: continue
            val cut = if (complete(bestRight)) bestRight.obsFrom else procliticCut(bestRight)!!
            var pauseAt = bl.obsTo - 1
            while (pauseAt + 1 < cut && waqfEdge.contains(obs[pauseAt + 1].p)) pauseAt++
            if (cut <= bl.obsTo || !runEndPause(pauseAt)) continue
            val raw = sub(bl.obsTo, cut).filter { !it.junk }.map { it.p }.joinToString("")
            val said = stripEdge(raw)
            if (said.isEmpty() || phraseSpan(said)) continue
            if (lexical.surplusWord(rightWord, said) == null) continue
            val existing = issues[rightWord]
            if (existing != null && existing.cls != "added_word") continue
            issues[rightWord] = Issue("added_word", rightWord, rightWord, bl.obsTo, cut, observed = said, lexicon = true)
        }
        // (The seam-excision block, which needs `options.seamInsertion`, is not ported.)
        // A twin that only drops the madd before a hamza. Waqf still removes that vowel, so a labelled pause stays
        // quiet. Everywhere else the span has to be shorter than this reciter's own matched madd munfasil.
        for (m in maddNow(stepsIn).flags) {
            if (issues.containsKey(m.word) || decided.contains(m.word)) continue
            val drop = madd.drops[m.word] ?: continue
            val visit = visits.firstOrNull { v -> v.word == m.word && v.obsFrom >= 0 && v.obsFrom <= m.consObs && v.obsTo > m.consObs }
            issues[m.word] = Issue("wrong_word", m.word, m.word, visit?.obsFrom ?: m.consObs, m.hamzaObs, observed = drop.alt, madd = true)
            right.remove(m.word)
        }
        // Pausal manner: a wrong word or an omission on the closing word of an ayah, where the speech in the slot
        // contradicts the written pausal final.
        fun closingSlot(wi: Int, fallbackFrom: Int): Pair<Int, Int>? {
            if ((ayahLast[ayahOf[wi]] ?: -1) != wi) return null
            val ayah = ayahOf[wi]
            val prev = prevWord(wi)
            var anchored = -1
            for (v in visits) {
                if (v.word != prev || v.obsFrom < 0 || v.obsTo <= anchored) continue
                if (visits.any { u -> u.obsFrom >= 0 && u.word > prev && u.obsTo > 0 && u.obsTo <= v.obsFrom }) continue
                anchored = v.obsTo
            }
            val start = if (anchored >= 0) anchored else fallbackFrom
            if (start < 0 || start > obs.size) return null
            var limit = obs.size
            for (v in visits) {
                if (v.obsFrom < start || ayahOf[v.word] == ayah) continue
                if (v.obsFrom < limit) limit = v.obsFrom
            }
            if (limit <= start) return null
            var to = -1
            var i = start
            while (i < limit) {
                if (C_PAUSE_TOKEN.contains(obs[i].p)) { to = i; break }
                if (i + 1 < obs.size && runEndPause(i)) { to = i + 1; break }
                i++
            }
            return if (to > start) Pair(start, to) else null
        }
        fun slotText(from: Int, to: Int): List<Char> =
            obs.subList(from, to).filter { !it.junk && !C_PAUSE_TOKEN.contains(it.p) }.map { it.p }
        fun mannerContradicts(wi: Int, phones: List<Char>): Boolean {
            val heard = lastManner(phones.joinToString(""))
            val written = pausalManner(wi)
            return heard != null && written != null && heard != written
        }
        for ((wi, issue) in ArrayList(issues.entries.map { Pair(it.key, it.value) })) {
            if (issue.phrase != null || issue.word != wi) continue
            if (issue.cls != "wrong_word" && issue.cls != "omitted_word") continue
            val slot = closingSlot(wi, issue.obsFrom) ?: continue
            val phones = slotText(slot.first, slot.second)
            if (!mannerContradicts(wi, phones)) continue
            if (issue.cls == "wrong_word" && issue.last == wi) { issue.manner = true; continue }
            if (issue.cls != "omitted_word" || issue.word != wi) continue
            val consonant = phones.any { p -> CONSONANTS.contains(p) || C_MANNER[p] == "nasal" }
            if (phones.size < 2 || !consonant) continue
            issues[wi] = Issue("wrong_word", wi, wi, slot.first, slot.second, observed = phones.joinToString(""), stringPath = true, manner = true)
        }
        return JudgeResult(issues, head, reached, steps, right, visits.filter { counts(it) }, candidates, lastVisits.keys.toSet())
    }

    private fun onsetOf(st: List<Step>, issue: Issue): Boolean {
        if (issue.phrase != null) return true
        val next = nextWord(issue.last)
        if (next >= words.size) return false
        var n = 0
        for (s in st) if (s.op == StepOp.DIAG && s.obs >= issue.obsTo && index.wordAt(s.ref) == next && ref[s.ref] == obs[s.obs].p) n++
        return n >= minOf(C_ONSET, words[next].end - words[next].start)
    }

    private fun readOnPast(o: Open, visits: List<Visit>): Boolean {
        if (!confirmNextWord && nowMs - o.sinceMs < confirmDelayMs) return false
        val tail = visits.lastOrNull() ?: return false
        if (tail.word <= o.issue.last) return false
        val after = HashSet<Int>()
        for (v in visits) {
            if (v.word <= o.issue.last || v.obsFrom < 0 || obs[v.obsFrom].start * frameMs < o.sinceMs || wrong(v)) continue
            after.add(v.word)
        }
        return after.size >= 2 && sureOf(o)
    }

    private fun collapseStr(t: String) = collapseHeld(t.toList()).joinToString("")

    private fun parallelCandidates(aligned: List<Step>): List<Issue> {
        val fr = frames
        if (fr == null || fr.startFrame < 0 || parallels.isEmpty()) return emptyList()
        var loW = Int.MAX_VALUE
        var hiW = -1
        for (s in aligned) if (s.op == StepOp.DIAG) { val wi = index.wordAt(s.ref); if (wi < loW) loW = wi; if (wi > hiW) hiW = wi }
        if (hiW < loW) return emptyList()
        fun covered(start: Int, length: Int): Pair<Int, Int>? {
            val w0 = words[start].start
            val w1 = words[start + length - 1].end
            val entry = start
            val exit = start + length - 1
            var from = -1; var to = -1; var entryDiag = false; var exitDiag = false; var run = false
            for (s in aligned) {
                if (s.op == StepOp.JUMP || s.op == StepOp.LEAD) {
                    if (exitDiag) break
                    from = -1; to = -1; entryDiag = false; exitDiag = false; run = false
                    continue
                }
                val refAt = if (s.op == StepOp.INS) s.at else s.ref
                if (refAt < w0 || refAt >= w1) {
                    if (exitDiag) break
                    if (run) { from = -1; to = -1; entryDiag = false; exitDiag = false; run = false }
                    continue
                }
                run = true
                val wi = index.wordAt(minOf(refAt, w1 - 1))
                if (s.op == StepOp.DIAG && wi == entry) entryDiag = true
                if (s.op == StepOp.DIAG && wi == exit) exitDiag = true
                if (s.op != StepOp.DEL && s.op != StepOp.JUMP && entryDiag) { if (from < 0) from = s.obs; to = s.obs + 1 }
            }
            return if (entryDiag && exitDiag && to > from) Pair(from, to) else null
        }
        fun switchedClarity(path: ParallelPath, span: Pair<Int, Int>): Double {
            val heardL = obs.subList(span.first, span.second)
            val said = heardL.map { it.p }.joinToString("")
            val off = alignExact(path.written, said).filter { it.op == OpKind.SUB || it.op == OpKind.INS }.map { it.obsAt }.toSet()
            val on = alignExact(path.alt, said).filter { it.op == OpKind.MATCH && off.contains(it.obsAt) }.map { heardL[it.obsAt].conf }
            if (on.isNotEmpty()) { var sum = 0.0; for (c in on) sum += c; return sum / on.size }
            fun edits(a: String, b: String) = alignExact(a, b).count { it.op != OpKind.MATCH }
            return if (edits(collapseStr(path.alt), collapseStr(said)) < edits(collapseStr(path.written), collapseStr(said))) 1.0 else 0.0
        }
        val out = ArrayList<Issue>()
        val taken = HashSet<Int>()
        for (w in loW..hiW) {
            val paths = parallels[w] ?: continue
            if (taken.contains(w) || decided.contains(w)) continue
            var bestPath: ParallelPath? = null
            var bestSpan: Pair<Int, Int>? = null
            var bestMargin = -INF
            var bestNeed = 0.0
            for (path in paths) {
                val span = covered(path.start, 4) ?: continue
                val f0 = obs[span.first].start
                val f1 = obs[span.second - 1].end + 1
                if (f1 - f0 < 4 || f0 < fr.startFrame || f1 > fr.endFrame) continue
                val altNll = fr.nll(ids(collapseStr(path.alt)), f0, f1)
                if (!altNll.isFinite()) continue
                var speech = 0.0
                var heardN = 0
                val blankOwns = StrictMath.log(0.5)
                for (f in f0 until f1) {
                    val row = fr.row(f)
                    if (row[0] >= blankOwns) continue
                    var top = row[1]
                    for (i in 2 until row.size) if (row[i] > top) top = row[i]
                    speech += StrictMath.exp(top)
                    heardN++
                }
                if (heardN < 4 || speech / heardN < PHRASE_PEAK) continue
                val margin = fr.nll(ids(collapseStr(path.written)), f0, f1) - altNll
                val need = if (switchedClarity(path, span) < C_UNSURE) 2 * support else PHRASE_SWITCH
                if (!(margin >= need) || (bestPath != null && margin <= bestMargin)) continue
                bestPath = path; bestSpan = span; bestMargin = margin; bestNeed = need
            }
            val bp = bestPath ?: continue
            taken.add(w)
            out.add(Issue("wrong_word", w, w, bestSpan!!.first, bestSpan.second, observed = bp.altWord,
                supportRange = Pair(bestSpan.first, bestSpan.second), phrase = PhraseSupport(bp.written, bp.alt, bestNeed)))
        }
        return out
    }

    private fun evaluate(out: MutableList<CheckerEvent>, final: Boolean) {
        if (watching.isNotEmpty() && (final || (cursor >= 0 && !spanStillOpen(cursor)))) {
            resolveWatching()
            releaseFrozen(out, false)
        }
        val anchorI = anchor ?: return
        if (obs.isEmpty()) return
        setWindow()
        steps = align()
        val judged = judge(steps)
        if (System.getenv("KTDBG") != null) {
            val sb = StringBuilder("DBG anchor=").append(anchor).append(" obs=").append(obs.size).append(" nsteps=").append(steps.size).append(" fur=").append(furthest).append(" jf=").append(judged?.furthestW).append(" right=").append(judged?.right?.sorted()?.joinToString("/")).append(" |")
            judged?.issues?.forEach { (k, v) -> sb.append(" ").append(k).append(' ').append(v.cls).append(' ').append(v.obsFrom).append('-').append(v.obsTo).append(" \"").append(v.observed).append("\" |") }
            System.err.println(sb)
            if (System.getenv("KTDBG") == "2")
                System.err.println("STEPS " + steps.joinToString(",") { "${it.op.name.lowercase()}:${it.ref}:${it.obs}:${it.at}" })
        }
        val beforeGap = pendingGap
        noteLock()
        val issues: LinkedHashMap<Int, Issue> = judged?.issues ?: LinkedHashMap()
        val nowGap = pendingGap
        if (beforeGap != null && (nowGap == null || beforeGap.left != nowGap.left || beforeGap.right != nowGap.right)) {
            closeGap(out, issues, beforeGap.left, beforeGap.right, true)
        }
        pendingGap?.let { closeGap(out, issues, it.left, it.right, final) }
        keepLedger(issues)
        val bound = judged?.bound ?: emptySet<Int>()
        if (ledgerSpans.isNotEmpty()) for ((wi, issue) in ArrayList(issues.entries.map { Pair(it.key, it.value) })) {
            if (issue.cls != "skipped_passage" || ledgerSpans.containsKey(wi)) continue
            for (last in ledgerSpans.values) {
                if (issue.word <= last) continue
                var same = true
                for (w in (last + 1) until issue.word) {
                    if (words[w].end == words[w].start) continue
                    if (!bound.contains(w) || !copyText.contains(w)) { same = false; break }
                }
                if (same) { issues.remove(wi); break }
            }
        }
        if (judged == null && issues.isEmpty()) return
        if (judged != null) steps = judged.steps
        val head = judged?.head ?: cursor
        val reached = judged?.furthestW ?: cursor
        val right = judged?.right ?: HashSet()
        if (judged != null) for (candidate in judged.lexical) if (supported(candidate, true) == true) {
            issues[candidate.word] = candidate
            right.remove(candidate.word)
        }
        for (candidate in parallelCandidates(steps)) {
            val existing = issues.values.firstOrNull { it.word <= candidate.word && candidate.word <= it.last }
            if (existing != null && !(existing.cls == "omitted_word" && existing.word == candidate.word && existing.last == candidate.word)) continue
            if (supported(candidate, true) != true) continue
            issues[candidate.word] = candidate
            right.remove(candidate.word)
        }
        for ((wi, addedI) in ArrayList(issues.entries.map { Pair(it.key, it.value) })) {
            if (addedI.cls != "added_word" || addedI.lexicon || decided.contains(wi)) continue
            val wrongI = issues[prevWord(wi)]
            if (wrongI == null || wrongI.cls != "wrong_word") continue
            val vis = (judged?.visits ?: emptyList()).map { ObsSpan(it.obsFrom, it.obsTo) }
            val ctx = object : SwapContext {
                override fun nextWord(wi: Int) = this@CheckerImpl.nextWord(wi)
                override val visits: List<ObsSpan> = vis
                override fun labelledPause(prev: Int) = this@CheckerImpl.labelledPause(prev)
                override fun heard(span: ObsSpan) = heardSpan(wrongI.copy(obsFrom = span.obsFrom, obsTo = span.obsTo))
                override fun spellsWord(wi: Int, heard: String) = lexical.surplusWord(wi, heard)
            }
            val union = swapTailUnion(
                Accusation(wrongI.cls, wrongI.word, wrongI.last, wrongI.obsFrom, wrongI.obsTo, wrongI.lexicon),
                Accusation(addedI.cls, addedI.word, addedI.last, addedI.obsFrom, addedI.obsTo, addedI.lexicon), ctx)
            if (union == null) continue
            issues[wrongI.word] = wrongI.copy(heardUnion = HeardUnion(union.obsFrom, union.obsTo, union.observed))
            issues.remove(wi)
        }
        for (wi in ArrayList(issues.keys)) if (wi >= words.size) issues.remove(wi)
        furthest = maxOf(furthest, reached)
        for ((wi, o) in ArrayList(open.entries.map { Pair(it.key, it.value) })) {
            val now = issues[wi]
            if (now == null) {
                if (heldSlot(wi) && wi < anchorI) { freezeSlot(wi, o); continue }
                open.remove(wi)
                out.add(event(o, "resolved"))
                ledgerSpans.remove(wi)
            } else {
                val moved = now.cls != o.issue.cls
                open[wi] = o.copy(issue = now)
                if (moved) out.add(event(o.copy(issue = now), "suspected"))
            }
        }
        for ((wi, issue) in issues) {
            if (open.containsKey(wi) || decided.contains(wi)) continue
            if (issue.cls == "skipped_passage" && overlapsConfirmedSkip(issue.word, issue.last)) continue
            seq++
            val o = Open("${words[wi].surah}:${words[wi].ayah}:${words[wi].word}#$seq", issue, nowMs)
            open[wi] = o
            out.add(event(o, "suspected"))
        }
        for (o in ArrayList(open.values)) {
            val issue = o.issue
            val omission = issue.cls == "omitted_word" || issue.cls == "skipped_passage"
            val followed = issue.pairOnset || onsetOf(steps, issue)
            val past = head != issue.word || (issue.pairOnset && final)
            val due = if (omission) final || ayahOf[reached] >= ayahOf[issue.last] + 2
                else past && followed && (confirmNextWord || nowMs - o.sinceMs >= confirmDelayMs ||
                    (final && declared && (!latched || options.finaliseFree) && right.any { it > issue.last }))
            if (heldSlot(issue.word)) continue
            if (due) decide(o, out)
            else if (final) decide(o, out, "uncertain")
            else if (omission && omissionDue && !o.due && declared && !latched && judged != null && readOnPast(o, judged.visits)) {
                val upd = o.copy(due = true)
                open[o.issue.word] = upd
                out.add(event(upd, "suspected"))
            }
        }
        if (latched && passage != null) {
            val p = passage!!
            passage = PassageIdx2(maxOf(p.from, ayahFirst[maxOf(0, ayahOf[anchorI] - 1)]), maxOf(p.to, furthest, anchorI))
        }
        if (!final && obs.size > C_MAX_WINDOW) commit(steps, out)
    }

    private fun commit(st: List<Step>, out: MutableList<CheckerEvent>) {
        val limit = obs.size - C_KEEP
        var cut = -1
        var at = -1
        for (k in st.indices) {
            val s = st[k]
            if (s.op != StepOp.DIAG || s.obs >= limit) continue
            val next = st.getOrNull(k + 1)
            if (wordStarts.contains(s.ref + 1) && next?.op == StepOp.DIAG && next.ref == s.ref + 1) { cut = s.obs + 1; at = s.ref + 1 }
        }
        if (cut < 0) return
        val floor = obs[cut].start
        for (b in maddNow(st).baseline) if (b.frame < floor && pastMadd.none { it.frame == b.frame }) pastMadd.add(b)
        val word = index.wordAt(at)
        for (o in ArrayList(open.values)) if (o.issue.word < word && heldSlot(o.issue.word)) freezeSlot(o.issue.word, o)
        for (o in ArrayList(open.values)) if (o.issue.word < word && !heldSlot(o.issue.word)) decide(o, out)
        for ((wi, o) in ArrayList(open.entries.map { Pair(it.key, it.value) })) {
            val range = o.issue.supportRange
            val union = o.issue.heardUnion
            open[wi] = o.copy(issue = o.issue.copy(
                obsFrom = maxOf(0, o.issue.obsFrom - cut), obsTo = maxOf(0, o.issue.obsTo - cut),
                heardUnion = if (union != null) HeardUnion(maxOf(0, union.obsFrom - cut), maxOf(0, union.obsTo - cut), union.observed) else null,
                supportRange = if (range != null) Pair(maxOf(0, range.first - cut), maxOf(0, range.second - cut)) else null))
        }
        obs = ArrayList(obs.subList(cut, obs.size))
        anchor = word
        lead = 0
        fromLock = false
    }

    private fun track(events: List<EngineEvent>, out: MutableList<CheckerEvent>): Int? {
        var next: Int? = null
        for (ev in events) {
            val p = (ev as? PositionOut)?.e ?: continue
            val rel = p.relocated
            if (rel != null) {
                trackerLocked = true
                val from = wordIndex(rel.first)
                val to = wordIndex(rel.second)
                resolveWatching()
                if (from >= 0 && to >= 0 && from != to) rebase(from, to, out) else releaseFrozen(out, false)
                continue
            }
            val c0 = p.observed.firstOrNull()
            if (p.state == TrackerState.LOCKED && c0 != null) {
                cursor = wordIndex(c0.word)
                if (p.spanHold) { noteSpan(cursor); noteSpan(wordIndex(c0.span.start)) }
            }
            if (p.hold == "start") {
                val skip = slotWords()
                resolveWatching()
                releaseFrozen(out, false)
                sealOpen(out, skip)
            }
            if (p.state != TrackerState.LOCKED) {
                trackerLocked = false
                if (latched && passage != null) { passage = null; declared = false }
                if (declared) continue
                if (anchor != null) dropAnchor(out)
                next = null
                continue
            }
            trackerLocked = true
            val start = wordIndex(c0!!.span.start)
            val end = wordIndex(c0.word)
            if (latched && passage == null) { passage = PassageIdx2(start, end); declared = true; next = start; continue }
            if (declared) {
                if (end - start + 1 < C_JUMP_WORDS || !offPassage(start) || !offPassage(end) || fitsPassage(start, end)) continue
                if (latched) passage = PassageIdx2(start, end) else declared = false
                if (anchor != null) dropAnchor(out)
                next = start
                continue
            }
            if (passage != null && !offPassage(end)) {
                declared = true
                if (anchor != null) dropAnchor(out)
                next = start
                continue
            }
            if (anchor == null) { if (next == null) next = start }
            else if (words[end].start < lo || words[end].start >= hi) { dropAnchor(out); next = start }
        }
        return next
    }

    private fun anchorOn(next: Int?, events: List<EngineEvent>) {
        if (anchor == null && next == null && declared && obs.isNotEmpty()) {
            anchor = passage!!.from
            lead = obs.size
            fromLock = false
            furthest = -1
        } else if (anchor == null && next != null) {
            anchor = next
            val lastPos = events.filterIsInstance<PositionOut>().lastOrNull()?.e
            val end = lastPos!!.observed[0].word
            val endWord = wordIndex(end)
            val span = words[endWord].end - words[next].start
            lead = maxOf(0, obs.size - span - 4)
            fromLock = true
            furthest = -1
        }
    }

    private var seq = 0

    override fun push(evidence: PhonemeEvidence, events: List<EngineEvent>): List<CheckerEvent> {
        val out = ArrayList<CheckerEvent>()
        frameMs = evidence.frameMs
        evidence.posteriors?.let { frames?.append(it) }
        val next = track(events, out)
        val before = obs.size
        for (p in evidence.phonemes) obs.add(Heard(p.p, p.start, p.end, p.conf))
        chunkFrom = before
        markPhrases(before)
        obs.lastOrNull()?.let { nowMs = maxOf(nowMs, (it.end + 1) * frameMs.toDouble()) }
        anchorOn(next, events)
        if (anchor == null) {
            if (obs.size > C_HISTORY) obs = ArrayList(obs.subList(obs.size - C_HISTORY, obs.size))
        } else {
            evaluate(out, false)
        }
        if (obs.isNotEmpty()) {
            val fl = ledgerFloor()
            frames?.dropBefore(if (fl == null) obs[0].start else minOf(obs[0].start, fl))
        }
        return out
    }

    override fun end(events: List<EngineEvent>): List<CheckerEvent> {
        val out = ArrayList<CheckerEvent>()
        val next = track(events, out)
        anchorOn(next, events)
        evaluate(out, true)
        return out
    }

    override fun mistakes(): List<CheckerEvent> = emitted.filter { it.state == "confirmed" || (options.countResolved && it.state == "resolved") }
}

fun createChecker(index: ReferenceIndex, options: CheckerOptions = CheckerOptions()): Checker = CheckerImpl(index, options)
