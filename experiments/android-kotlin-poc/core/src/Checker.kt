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
    val word: Int, val covered: Int, val consumed: Int, val cost: Double, val hard: Int, val kept: Int,
    val obsFrom: Int, val obsTo: Int, val stepFrom: Int? = null, val stepTo: Int? = null,
)

class HeardUnion(val obsFrom: Int, val obsTo: Int, val observed: String)
class PhraseSupport(val written: String, val alt: String, val need: Double)

data class Issue(
    val cls: String, val word: Int, val last: Int, val obsFrom: Int, val obsTo: Int,
    val observed: String? = null, val heardUnion: HeardUnion? = null, val supportRange: Pair<Int, Int>? = null,
    val wordLocal: Boolean = false, val pair: String? = null, val pairOnset: Boolean = false, val phrase: PhraseSupport? = null,
    val lexicon: Boolean = false, val madd: Boolean = false, val stringPath: Boolean = false, val manner: Boolean = false,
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

    private val waqfEdge: Set<Char> = "ۦۥں۾ڇؙۜ".toSet()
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
