package tilawa.core

// Port of tracker.ts for single-head evidence (no posteriors, no boundary token, no hypotheses, no trace).

class PhraseEntry(val name: String, val text: String, val p: String)
class PhraseAsset(val phrases: List<PhraseEntry>)
class PriorRange(val from: Pair<Int, Int>, val to: Pair<Int, Int>)

class TrackerRefinements(
    val declaredStart: Boolean = true, val declaredLeadIn: Boolean = true, val declaredMove: Boolean = true,
    val noLostBeforeLock: Boolean = true, val consonantConfirm: Boolean = true, val rivalHold: Boolean = true,
    val passageWindow: Boolean = true, val restartNoEntry: Boolean = true,
)

class TrackerOptions(
    val mode: String = "free",
    val maxGramOccurrences: Int = 5000,
    val maxCandidates: Int = 64,
    val maxPer: Double = 0.35,
    val maxCost: Double = MISFIT_MAX_COST,
    val minPhonemes: Int = 10,
    val minWords: Int = 2,
    val minSeparation: Double = COMMIT_MIN_SEPARATION,
    val separationScale: Double = COMMIT_SEPARATION_SCALE,
    val minLockConfidence: Double = 0.08,
    val passage: Pair<WordRef, WordRef>? = null,
    val jumpPhonemes: Int = 8,
    val phrases: PhraseAsset? = null,
    val acquireMs: Int? = null,
    val refinements: TrackerRefinements = TrackerRefinements(),
)

interface Tracker {
    fun push(evidence: PhonemeEvidence): List<EngineEvent>
    fun end(): List<EngineEvent>
}

/** A tracker/checker output event: either kind. */
sealed class EngineEvent
class PositionOut(val e: PositionEvent) : EngineEvent()
class CheckerOut(val e: CheckerEvent) : EngineEvent()

class HeardPh(val start: Int, val end: Int, val conf: Double)
typealias HeardAt = (Int) -> HeardPh?

data class Match(
    val offset: Int, val length: Int, val cost: Double, val per: Double, val votes: Int, val path: List<AlignmentOp>,
    val basmala: Boolean = false, val decodedCost: Double? = null, val prefixEnd: Int? = null, val prefixCost: Double? = null,
)

const val MAX_BASMALA_PER = 0.25
const val MAX_PRIOR_BONUS = UNIT / 2.0
const val WEAK_COST = 0.3
const val LOOKBACK = 6
const val WINDOW = 48
const val LOST_AFTER = 24
const val NEAR_AYAHS = 2
const val LEAD_AYAHS = NEAR_AYAHS
const val WEAK_LAG = 8
const val CONFIRM = 3
const val CONFIRM_COST = 0.34
const val DECLARED_MIN = 5
const val FIT_REACH = 2 * WINDOW
const val DISTINCT = UNIT / 2.0
const val CONTEST_HELD = -2
const val ADVANCE_MATCHES = 2
const val CONFIRM_CONSONANTS = ADVANCE_MATCHES
const val RIVAL_MATCHES = 2 * CONFIRM_CONSONANTS
const val BREATH_CONFIDENCE = 0.6
const val FATIHA_BONUS = 2.0 * UNIT
const val PHRASE_MAX_COST = 0.3
const val PHRASE_LOCAL_COST = 0.25
const val HEARD = 64
const val PHRASE_PREFIX = 12
const val RESTART_PREFIX = 6
const val MIN_REPEAT = 8
const val MAX_REPEAT = 40
const val REPEAT_MAX_COST = 0.15
const val MISFIT_MAX_COST = 0.35
const val COMMIT_MIN_SEPARATION = 1.0
const val COMMIT_SEPARATION_SCALE = 30.0
const val TRACKER_ACQUIRE_MS = 1000

fun commitMargin(n: Int, minSeparation: Double = COMMIT_MIN_SEPARATION, separationScale: Double = COMMIT_SEPARATION_SCALE): Double =
    maxOf(minSeparation, separationScale / maxOf(1, n))

private val openingsByText = java.util.WeakHashMap<ReferenceIndex, IntArray>()
fun ayahOpenings(index: ReferenceIndex): IntArray {
    openingsByText[index]?.let { return it }
    class O(val offset: Int, val text: String)
    val openings = ArrayList<O>()
    var last: ReferenceWord? = null
    for (w in index.words) {
        if (w.end <= w.start || (last != null && last.surah == w.surah && last.ayah == w.ayah)) continue
        last = w
        openings.add(O(w.start, index.phonemes.substring(w.start, minOf(index.phonemes.length, w.start + FIT_REACH))))
    }
    // JS compares UTF-16 code units, as Kotlin's String.compareTo does.
    openings.sortWith { a, b -> val c = a.text.compareTo(b.text); if (c != 0) c else a.offset - b.offset }
    val sorted = IntArray(openings.size) { openings[it].offset }
    openingsByText[index] = sorted
    return sorted
}

private fun ayahCompare(a: ReferenceWord, b: WordRef) = (a.surah - b.surah).let { if (it != 0) it else a.ayah - b.ayah }
private fun refOrder(a: ReferenceWord, b: WordRef) = ayahCompare(a, b).let { if (it != 0) it else a.word - b.word }

class IssueDropFit(val n: Int, val unedited: Double, val edited: Double, val gain: Double, val margin: Double, val explains: Boolean)

fun anchorFitCost(reference: String, heard: String): Double? {
    if (reference.isEmpty() || heard.isEmpty()) return null
    val fit = alignSubstring(reference, 0, reference.length, heard, { it == 0 }, AlignOptions(strictStart = true))
    return fit?.cost?.toDouble()
}

fun issueDropFit(written: String, edited: String, heard: String, maxCost: Double = MISFIT_MAX_COST,
                 minSeparation: Double = COMMIT_MIN_SEPARATION, separationScale: Double = COMMIT_SEPARATION_SCALE): IssueDropFit? {
    val u = anchorFitCost(written, heard) ?: return null
    val e = anchorFitCost(edited, heard) ?: return null
    val n = heard.length
    val gain = (u - e) / UNIT
    val margin = commitMargin(n, minSeparation, separationScale)
    val unedited = u / UNIT / n
    val editedPer = e / UNIT / n
    return IssueDropFit(n, unedited, editedPer, gain, margin, gain >= margin && editedPer < maxCost)
}

fun insertionDropFit(reference: String, heard: String, kept: String, maxCost: Double = MISFIT_MAX_COST,
                     minSeparation: Double = COMMIT_MIN_SEPARATION, separationScale: Double = COMMIT_SEPARATION_SCALE): IssueDropFit? {
    if (reference.isEmpty() || heard.isEmpty() || kept.isEmpty()) return null
    val u = anchorFitCost(reference, heard) ?: return null
    val e = anchorFitCost(reference, kept) ?: return null
    val n = heard.length
    val gain = (u - e) / UNIT
    val margin = commitMargin(n, minSeparation, separationScale)
    return IssueDropFit(n, u / UNIT / n, e / UNIT / n, gain, margin, gain >= margin && e / UNIT / n < maxCost)
}

class DestinationWord(val destination: String, val heard: String)
class Support(val count: Int, val total: Double)

fun relocationSupport(anchorWords: List<String>, heard: List<DestinationWord>, minSeparation: Double = COMMIT_MIN_SEPARATION,
                      separationScale: Double = COMMIT_SEPARATION_SCALE): Support? {
    val words = heard.filter { it.heard.isNotEmpty() && it.destination.isNotEmpty() }
    if (words.isEmpty() || anchorWords.isEmpty()) return null
    var best: Support? = null
    for (ins in words.indices) {
        var ai = 0; var total = 0.0; var count = 0; var placed = true
        for (i in words.indices) {
            val h = words[i]
            val dest = anchorFitCost(h.destination, h.heard)
            var hyp: Double? = null
            if (i == ins) {
                var c = 0.0
                for (ch in h.heard) c += insertionCost("", 0, ch)
                hyp = c
            } else if (ai < anchorWords.size) {
                hyp = anchorFitCost(anchorWords[ai], h.heard)
                ai++
            }
            if (dest == null || hyp == null) { placed = false; break }
            val gain = (hyp - dest) / UNIT
            val margin = commitMargin(h.heard.length, minSeparation, separationScale)
            if (gain >= margin || (dest == 0.0 && gain >= minSeparation)) count++
            total += hyp
        }
        if (placed && (best == null || total < best.total)) best = Support(count, total)
    }
    return best
}

fun trackerInput(e: PhonemeEvidence): PhonemeEvidence = PhonemeEvidence(e.inventory, e.frameMs, e.phonemes, null, e.decodedTo)

class Fr(val start: Int, val end: Int)
class PhraseHit(val name: String, val length: Int)
class Excursion(var home: Int, var dest: Int, var length: Int, var entry: Int, var phones: String, var trimmed: Boolean)
class Twin(val span: SlotSpan, val memberStart: Int, val endPhone: Int, var buf: String)
class AfterBasmala(val from: WordRef, var held: Int)
class Assessment(var event: PositionEvent, var lock: Match?, val top: Match?)
class LockEntry(val matches: Int, val consonants: Int, val weak: Boolean)

class TrackerImpl(private val index: ReferenceIndex, private val options: TrackerOptions) : Tracker {
    private val maxGramOccurrences = options.maxGramOccurrences
    private val maxCandidates = options.maxCandidates
    private val maxPer = options.maxPer
    private val maxCost = options.maxCost
    private val minPhonemes = options.minPhonemes
    private val minWords = options.minWords
    private val minSeparation = options.minSeparation
    private val separationScale = options.separationScale
    private val minLockConfidence = options.minLockConfidence
    private val jumpPhonemes = options.jumpPhonemes
    private val memorization = options.mode == "memorization"
    private fun wordAt(r: WordRef) = index.words.indexOfFirst { it.surah == r.surah && it.ayah == r.ayah && it.word == r.word }
    class PassageIdx(val from: Int, val to: Int)
    private val passage: PassageIdx? = options.passage?.let { PassageIdx(wordAt(it.first), wordAt(it.second)) }
    private val refine = options.refinements
    private val declaredStart = memorization && refine.declaredStart
    private val declaredLeadIn = declaredStart && refine.declaredLeadIn
    private val declaredMove = declaredStart && refine.declaredMove
    private val noLostBeforeLock = memorization && refine.noLostBeforeLock
    private val consonantConfirm = refine.consonantConfirm
    private val rivalHold = refine.rivalHold
    private val passageWindow = memorization && refine.passageWindow
    private val restartNoEntry = refine.restartNoEntry
    class Bounds(val from: Int, val to: Int, val phFrom: Int, val phTo: Int)
    private val bounds: Bounds? = if (passageWindow && passage != null && passage.from >= 0 && passage.to >= passage.from)
        Bounds(passage.from, passage.to, index.words[passage.from].start, index.words[passage.to].end) else null
    private fun boundedAt(offset: Int) = bounds != null && offset >= bounds.phFrom && offset <= bounds.phTo
    private val wordStarts: Set<Int> = index.words.map { it.start }.toHashSet()
    private fun isWordStart(offset: Int) = wordStarts.contains(offset)
    private val fatiha = index.words.filter { it.surah == 1 && it.ayah == 1 }
    private val basmala = index.phonemes.substring(fatiha[0].start, fatiha.last().end)
    private val fatihaAyah2 = index.words.first { it.surah == 1 && it.ayah == 2 }.start
    private val fatihaRabbi = index.words.indexOfFirst { it.surah == 1 && it.ayah == 2 && it.word == 3 }

    private var observed = ""
    private var observedConf = ArrayList<Double>()
    private val observedFrames = ArrayList<Fr>()
    private var frameMs: Int? = null
    private var lastFrame = 0
    private var last: PositionEvent? = null
    private var local: LocalSearch? = null
    private var lockedOn: Match? = null
    private var emittedSinceLock = false
    private var weak = false
    private class Pending(val m: Match, var held: Int)
    private var pending: Pending? = null
    private var reacquiring = false
    private var holding: PositionEvent? = null
    private var everLocked = false
    private var twin: Twin? = null
    private var excursion: Excursion? = null
    private var arm = false
    private val twinSettled = HashSet<String>()
    private val allSpans = slotSpans(index)
    private var heardEnd = -1
    private var breath = false
    private fun isPause(end: Int, start: Int): Boolean { val f = frameMs; return f != null && f > 0 && start - end - 1 >= minGapFrames(f) }
    private var runWord = -1
    private var weakEntry = false
    private var wordHeard = WordHeard(-1, "")
    class WordHeard(val word: Int, val heard: String)
    private var raw = ""
    private var rawConf = ArrayList<Double>()
    private var onsetCut = 0
    private var frozen: WordRef? = null
    private var steady: WordRef? = null
    private val expectedHistory = ArrayList<WordRef?>()
    private val stepCosts = ArrayList<Double>()

    private val phraseList: List<PhraseEntry> = options.phrases?.let { pa ->
        // normalizePhonemesForReference is the identity for this inventory (not tilawa-atomic-v3).
        pa.phrases.map { PhraseEntry(it.name, it.text, it.p) } +
            (if (passage != null && passage.from == 0) emptyList() else listOf(PhraseEntry("basmala", "", basmala)))
    } ?: emptyList()
    private var heard = ""
    private var heardCost = ArrayList<Double>()
    private var heardState = ArrayList<Any?>()
    private var phraseCut = 0
    private var surahStart = false
    private var basmalaHeard = false
    private var fatihaNext = false
    private var afterBasmala: AfterBasmala? = null
    private var takbirHeard = false
    private var afterPhrase = false
    private var pushes = 0

    private fun validate(e: PhonemeEvidence) {
        if (e.inventory != index.inventoryId) throw EvidenceError("Evidence inventory \"${e.inventory}\" does not match index inventory \"${index.inventoryId}\"")
        val f = frameMs
        if (f != null && e.frameMs != f) throw EvidenceError("Frame stride changed from $f ms to ${e.frameMs} ms within a session")
        for (ph in e.phonemes) if (!index.tokens.contains(ph.p)) throw EvidenceError("Phoneme \"${ph.p}\" is not in inventory \"${index.inventoryId}\"")
    }

    private fun exactScan(query: String): List<Match> {
        val found = ArrayList<Match>()
        var at = index.phonemes.indexOf(query)
        while (at != -1 && found.size < maxCandidates) {
            val path = query.mapIndexed { k, p -> AlignmentOp(OpKind.MATCH, p, ' ', k, k) }
            found.add(Match(at, query.length, 0.0, 0.0, 0, path))
            at = index.phonemes.indexOf(query, at + 1)
        }
        return found
    }

    private class Bin(val lo: Int, val hi: Int, val votes: Int, val centre: Int)
    private class Windowed(val k: Int, val lo: Int, val hi: Int, val votes: Int)

    private fun fuzzyMatches(query: String, queryConf: List<Double>): List<Match> {
        if (query.length < index.gramSize) return exactScan(query)
        val votes = LinkedHashMap<Int, Int>()
        for (q in 0..(query.length - index.gramSize)) {
            val hits = index.grams[query.substring(q, q + index.gramSize)]
            if (hits == null || hits.size > maxGramOccurrences) continue
            for (pos in hits) { val diagonal = maxOf(0, pos - q); votes[diagonal] = (votes[diagonal] ?: 0) + 1 }
        }
        if (votes.isEmpty()) return exactScan(query)
        val slack = maxOf(4, Math.ceil(query.length * 0.25).toInt())
        val diagonals = votes.keys.sorted()
        val prefix = IntArray(diagonals.size + 1)
        for ((i, d) in diagonals.withIndex()) prefix[i + 1] = prefix[i] + votes[d]!!
        fun firstAtLeast(x: Int): Int { var a = 0; var b = diagonals.size; while (a < b) { val mid = (a + b) shr 1; if (diagonals[mid] < x) a = mid + 1 else b = mid }; return a }
        val windowed = diagonals.mapIndexed { k, d ->
            val a = firstAtLeast(d - slack); val b = firstAtLeast(d + slack + 1)
            Windowed(k, diagonals[a], diagonals[b - 1], prefix[b] - prefix[a])
        }.sortedWith { x, y -> if (y.votes != x.votes) y.votes - x.votes else diagonals[x.k] - diagonals[y.k] }
        val bins = ArrayList<Bin>()
        for (c in windowed) {
            if (bins.size >= maxCandidates) break
            val centre = diagonals[c.k]
            if (bins.any { Math.abs(it.centre - centre) <= slack }) continue
            bins.add(Bin(c.lo, c.hi, c.votes, centre))
        }
        val byStart = LinkedHashMap<Int, Match>()
        val conf = DoubleArray(queryConf.size) { queryConf[it] }
        for (bin in bins) {
            val lo = maxOf(0, bin.lo - slack)
            val hi = minOf(index.phonemes.length, bin.hi + query.length + slack)
            val a = alignSubstring(index.phonemes, lo, hi, query, ::isWordStart, AlignOptions(conf = conf)) ?: continue
            if (a.per > maxPer) continue
            val prev = byStart[a.start]
            if (prev != null && prev.cost <= a.cost) continue
            byStart[a.start] = Match(a.start, a.end - a.start, a.cost.toDouble(), a.per, bin.votes, a.path)
        }
        return byStart.values.sortedWith { a, b -> val c = a.cost.compareTo(b.cost); if (c != 0) c else a.offset - b.offset }
    }

    private fun locate(): List<Match> {
        val plain = fuzzyMatches(observed, observedConf)
        val prefix = alignSubstring(observed, 0, observed.length, basmala, { it == 0 }, AlignOptions(strictStart = true))
        if (prefix == null || prefix.per > MAX_BASMALA_PER || observed.length - prefix.end < index.gramSize) return plain
        val k = prefix.end
        val after = fuzzyMatches(observed.substring(k), observedConf.subList(k, observedConf.size))
            .filter { it.offset != fatihaAyah2 }
            .map { m ->
                m.copy(cost = m.cost + prefix.cost, basmala = true, prefixEnd = k, prefixCost = prefix.cost.toDouble(),
                    path = m.path.map { o -> if (o.op == OpKind.DEL) o else AlignmentOp(o.op, o.ref, o.obs, o.refAt, o.obsAt + k) })
            }
        val byStart = LinkedHashMap<Int, Match>()
        for (m in plain + after) { val h = byStart[m.offset]; if (h == null || h.cost > m.cost) byStart[m.offset] = m }
        return byStart.values.sortedWith { a, b -> val c = a.cost.compareTo(b.cost); if (c != 0) c else a.offset - b.offset }
    }

    private fun ref(i: Int): WordRef { val w = index.words[i]; return WordRef(w.surah, w.ayah, w.word) }
    private fun normCost(m: Match) = m.cost / UNIT / observed.length
    private fun fitCost(m: Match) = minOf(m.cost, m.decodedCost ?: m.cost) / UNIT / observed.length
    private fun firstWord(m: Match) = index.wordAt(m.offset)
    private fun lastWord(m: Match) = index.wordAt(m.offset + maxOf(0, m.length - 1))

    private fun toCandidate(m: Match, confidence: Double): PositionCandidate {
        val end = ref(lockWord(m, observedAt))
        return PositionCandidate(end, WordSpan(ref(firstWord(m)), end), confidence, normCost(m), m.per, if (m.basmala) "basmala" else null)
    }

    private fun priorBonus(m: Match): Double {
        val first = index.words[firstWord(m)]
        val opening = first.word == 1 && (first.ayah == 1 || (first.surah == 1 && first.ayah == 2))
        val ab = afterBasmala
        val nextSurah = if (ab != null && opening && first.ayah == 1 && first.surah == ab.from.surah + 1) MAX_PRIOR_BONUS else 0.0
        val openingBonus = (if (surahStart && opening) MAX_PRIOR_BONUS else 0.0) + nextSurah
        if (fatihaNext && first.surah == 1 && first.word == 1 && first.ayah <= 2 && lastWord(m) >= fatihaRabbi) return FATIHA_BONUS
        return openingBonus
    }

    private fun sameLocation(a: Match, b: Match) = a.offset <= b.offset + b.length && b.offset <= a.offset + a.length

    private fun ayahOrigin(offset: Int): Int {
        var i = index.wordAt(maxOf(0, minOf(offset, index.phonemes.length - 1)))
        val w = index.words[i]
        while (i > 0) { val prev = index.words[i - 1]; if (prev.surah != w.surah || prev.ayah != w.ayah) break; i-- }
        return index.words[i].start
    }
    private fun previousAyahOrigin(origin: Int): Int {
        val i = index.wordAt(origin)
        if (i <= 0) return -1
        return ayahOrigin(index.words[i - 1].start)
    }

    private class Speech(val text: String, val conf: List<Double>)
    private fun onsetSpeech(): Speech {
        val cut = leadingPhrases(raw.substring(onsetCut), phraseList)
        return Speech(raw.substring(onsetCut + cut), rawConf.subList(onsetCut + cut, rawConf.size))
    }
    private val phraseLeads = LinkedHashMap<String, Int>()
    private fun leadEnd(phrase: String, rest: String, hi: Int): Int {
        val key = phrase + "\u0000" + rest.substring(0, hi)
        phraseLeads[key]?.let { return it }
        val n = phrase.length
        val a = alignSubstring(rest, 0, hi, phrase, { true })
        val end = if (a == null || a.start != 0 || a.cost.toDouble() / UNIT / n > PHRASE_MAX_COST ||
            a.path.count { it.op == OpKind.MATCH && it.obsAt >= n - 2 } < 2) 0 else a.end
        if (phraseLeads.size >= 4096) phraseLeads.clear()
        phraseLeads[key] = end
        return end
    }
    private fun leadingPhrases(text: String, list: List<PhraseEntry>): Int {
        var total = 0
        var guard = 0
        while (guard < 6 && total < text.length) {
            val rest = text.substring(total)
            var cut = 0
            for (phrase in list) {
                val n = phrase.p.length
                if (n < 2 || rest.length < 2) continue
                val end = leadEnd(phrase.p, rest, minOf(rest.length, Math.ceil(n * 1.6).toInt() + 4))
                if (end > cut) cut = end
            }
            if (cut == 0) break
            total += cut
            guard++
        }
        return total
    }

    private fun contiguousRunCost(m: Match, speech: String, conf: List<Double>): Double {
        val refEnd = minOf(index.phonemes.length, m.offset + maxOf(m.length, 0))
        if (refEnd <= 0 || speech.isEmpty()) return Double.POSITIVE_INFINITY
        var lo = ayahOrigin(minOf(m.offset, refEnd - 1))
        var guard = 0
        while (refEnd - lo < speech.length && guard < 30) {
            val prev = previousAyahOrigin(lo)
            if (prev < 0 || prev >= lo) break
            lo = prev
            guard++
        }
        val opts = if (conf.size == speech.length) AlignOptions(conf = DoubleArray(conf.size) { conf[it] }, strictStart = true) else AlignOptions(strictStart = true)
        val a = alignSubstring(index.phonemes, lo, refEnd, speech, ::isWordStart, opts)
        return a?.cost?.toDouble() ?: Double.POSITIVE_INFINITY
    }

    private class Scored(val m: Match, val score: Double)

    private fun assess(): Assessment {
        val matches = locate()
        val scored = matches.map { Scored(it, it.cost - priorBonus(it)) }
            .sortedWith { a, b -> val c = a.score.compareTo(b.score); if (c != 0) c else a.m.offset - b.m.offset }
        val distinct = ArrayList<Scored>()
        for (c in scored) if (distinct.none { sameLocation(it.m, c.m) }) distinct.add(c)
        var fitting: List<Scored> = distinct.filter { it.m.per <= maxPer && fitCost(it.m) <= maxCost }
        val n = observed.length
        val required = UNIT * maxOf(minSeparation, separationScale / n)
        if (passage != null) {
            fun inPassage(c: Scored) = lastWord(c.m) >= passage.from && firstWord(c.m) <= passage.to
            val best = fitting.firstOrNull { inPassage(it) }
            if (best != null) fitting = fitting.filter { inPassage(it) || Math.abs(it.score - best.score) >= required }
        }
        fun decide(pool: List<Scored>, resolved: Boolean = false): Assessment {
            fun lead(c: Scored): Double { var mn = Double.POSITIVE_INFINITY; for (o in pool) if (o !== c) mn = minOf(mn, o.score - c.score); return mn }
            val top = pool.firstOrNull()
            val separated = top != null && (resolved || lead(top) >= required)
            fun confidence(c: Scored): Double {
                val perFit = maxOf(0.0, 1 - c.m.per / maxPer)
                val fit = perFit * maxOf(0.0, 1 - fitCost(c.m) / maxCost)
                val separation = minOf(1.0, maxOf(0.0, 0.5 + lead(c) / (2 * required)))
                return fit * separation
            }
            val enough = n >= minPhonemes && top != null && lastWord(top.m) - firstWord(top.m) + 1 >= minWords && confidence(top) >= minLockConfidence
            val state = if (top == null) TrackerState.LOST else if (!separated) TrackerState.AMBIGUOUS else if (!enough) TrackerState.ACQUIRING else TrackerState.LOCKED
            val shown = if (top == null) emptyList() else if (separated) listOf(top) else pool.filter { it.score - top.score < required }
            val candidates = shown.map { toCandidate(it.m, confidence(it)) }
            val event = PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version,
                if (state == TrackerState.LOCKED) candidates[0].word else null, candidates, state)
            return Assessment(event, if (state == TrackerState.LOCKED) top!!.m else null,
                if (top != null && n >= minPhonemes && confidence(top) > 0) top.m else null)
        }
        var decision = decide(fitting)
        val ayahStart = decision.event.state == TrackerState.LOCKED && index.words[firstWord(fitting[0].m)].word == 1
        if (decision.event.state == TrackerState.LOCKED && !everLocked && fitting.size > 1 && !ayahStart) {
            val speech = onsetSpeech()
            if (speech.text.length >= minPhonemes) {
                val costs = fitting.map { contiguousRunCost(it.m, speech.text, speech.conf) }
                val best = costs.min()
                if (costs[0] - best >= required) {
                    val kept = fitting.filterIndexed { i, _ -> costs[i] - best < required }
                    if (kept.isNotEmpty()) decision = decide(kept)
                }
            }
        }
        return decision
    }

    private fun marked(event: PositionEvent): PositionEvent = if (arm) event.copy(spanHold = true) else event
    private fun settled(event: PositionEvent): PositionEvent = if (event.withdrawn == null) event else event.copy(withdrawn = null)
    private fun fmt(d: Double) = (d + 0.0).toString()
    private fun candKey(c: PositionCandidate) = "${c.word}|${c.span.start}|${c.span.end}|${fmt(c.confidence)}|${fmt(c.cost)}|${fmt(c.per)}|${c.prefix}"
    private fun bare(e: PositionEvent) = "${e.referenceVersion}|${e.expected}|${e.observed.joinToString(";") { candKey(it) }}|${e.state}|${e.hold}|${e.relocated}|${e.hypotheses?.joinToString(";") { candKey(it) }}"
    private fun unchanged(e: PositionEvent): Boolean { val l = last; return l != null && bare(l) == bare(e) }
    private fun emit(event: PositionEvent): PositionEvent {
        val out = marked(event)
        openingContest?.let { pageLit(it, out) }
        last = out
        return out
    }

    private fun evaluate(final: Boolean): List<PositionEvent> {
        if (observed.isEmpty()) return emptyList()
        val a = assessOutsidePhrases()
        val al = a.lock
        if (al != null && !everLocked && longestSpanAt(allSpans, lastWord(al)) != null) arm = true
        if (unchanged(a.event) && !final) return emptyList()
        if (al != null && !final) lockedOn = al
        val out = emit(a.event)
        if (noLostBeforeLock && !everLocked && out.state == TrackerState.LOST && !final) return listOf(out.copy(state = TrackerState.ACQUIRING))
        return listOf(out)
    }

    private fun observe(ph: DecodedPhoneme) {
        breath = heardEnd >= 0 && isPause(heardEnd, ph.start) && ph.conf < BREATH_CONFIDENCE
        heardEnd = ph.end
        observedFrames.add(Fr(ph.start, ph.end))
        observed += ph.p
        observedConf.add(ph.conf)
        if (!everLocked) { raw += ph.p; rawConf.add(ph.conf) }
        lastFrame = maxOf(lastFrame, ph.end + 1)
        excursion?.let { ex ->
            ex.phones += ph.p
            if (ex.phones.length > 480) { ex.phones = ex.phones.takeLast(480); ex.trimmed = true }
        }
    }
    private fun keepLast(n: Int) {
        val drop = observed.length - n
        if (drop <= 0) return
        observed = observed.substring(drop)
        observedConf = ArrayList(observedConf.subList(drop, observedConf.size))
        for (i in 0 until drop) observedFrames.removeAt(0)
    }

    private fun hear(p: Char, state: Any?, cost: Double): PhraseHit? {
        if (phraseList.isEmpty()) return null
        heard += p
        heardCost.add(cost)
        heardState.add(state)
        if (heard.length > HEARD) { heard = heard.substring(1); heardCost.removeAt(0); heardState.removeAt(0) }
        for (phrase in phraseList) {
            val n = phrase.p.length
            val lo = maxOf(0, heard.length - Math.ceil(n * 1.6).toInt() - 4)
            val a = alignSubstring(heard, lo, heard.length, phrase.p, { true })
            if (a == null || a.end < heard.length - 1 || a.cost.toDouble() / UNIT / n > PHRASE_MAX_COST) continue
            val he = a.path.count { it.op == OpKind.MATCH && it.obsAt >= n - 2 }
            if (he < 2) continue
            return PhraseHit(phrase.name, heard.length - a.start)
        }
        return null
    }
    private fun phraseInProgress(): Boolean {
        for (phrase in phraseList) {
            val n = phrase.p.length
            var k = minOf(n - 2, heard.length)
            while (k >= PHRASE_PREFIX) {
                val a = alignSubstring(phrase.p, 0, n - 2, heard.takeLast(k), { it == 0 }, AlignOptions(strictStart = true))
                if (a != null && a.cost.toDouble() / UNIT / k <= PHRASE_MAX_COST / 2) return true
                k--
            }
        }
        return false
    }
    private fun repeatInProgress(): Boolean {
        var k = minOf(MAX_REPEAT, observed.length shr 1)
        while (k >= RESTART_PREFIX) {
            val a = alignSubstring(observed, 0, observed.length - k, observed.takeLast(k), { it == 0 }, AlignOptions(strictStart = true))
            if (a != null && a.cost.toDouble() / UNIT / k <= REPEAT_MAX_COST) return true
            k--
        }
        return false
    }
    private fun assessOutsidePhrases(): Assessment {
        val a = assess()
        val phraseJustEnded = phraseCut > 0 && observed.length - phraseCut < minPhonemes
        if (a.lock == null || phraseList.isEmpty() || (!phraseJustEnded && !phraseInProgress() && !repeatInProgress())) return a
        return Assessment(a.event.copy(state = TrackerState.ACQUIRING, expected = null), null, null)
    }
    private fun collapseRepeat() {
        var n = minOf(MAX_REPEAT, observed.length shr 1)
        while (n >= MIN_REPEAT) {
            val tail = observed.takeLast(n)
            val before = observed.substring(observed.length - 2 * n, observed.length - n)
            val a = alignSubstring(before, 0, n, tail, { it == 0 }, AlignOptions(strictStart = true))
            if (a != null && a.end >= n - 1 && a.cost.toDouble() / UNIT / n <= REPEAT_MAX_COST) {
                val at = observed.length - 2 * n
                val collapsed = observed.substring(0, at) + tail
                val conf = ArrayList(observedConf.subList(0, at) + observedConf.subList(observedConf.size - n, observedConf.size))
                fun cost(text: String, confidence: List<Double>): Double = fuzzyMatches(text, confidence).minOfOrNull { it.cost } ?: Double.POSITIVE_INFINITY
                if (cost(observed, observedConf) <= cost(collapsed, conf)) { n--; continue }
                observed = collapsed
                observedConf = conf
                for (i in 0 until n) observedFrames.removeAt(at)
                return
            }
            n--
        }
    }
    private fun forget() { heard = ""; heardCost = ArrayList(); heardState = ArrayList() }
    private fun dropLast(n: Int) {
        val keep = maxOf(0, observed.length - n)
        observed = observed.substring(0, keep)
        observedConf = ArrayList(observedConf.subList(0, keep))
        while (observedFrames.size > keep) observedFrames.removeAt(observedFrames.size - 1)
    }

    private fun lockEntry(m: Match, heardAt: HeardAt): LockEntry {
        val w = index.words[lastWord(m)]
        val inWord = m.path.filter { it.op != OpKind.INS && m.offset + it.refAt >= w.start && m.offset + it.refAt < w.end }
        val first = inWord.firstOrNull()
        var risky = first == null || first.op != OpKind.MATCH
        if (first != null && first.op == OpKind.MATCH) {
            val at = heardAt(first.obsAt); val before = heardAt(first.obsAt - 1)
            risky = at != null && before != null && isPause(before.end, at.start) && at.conf < BREATH_CONFIDENCE
        }
        fun once(refAt: Int, r: Char) = m.offset + refAt == w.start || index.phonemes[m.offset + refAt - 1] != r
        val consonants = inWord.count { it.op == OpKind.MATCH && CONSONANTS.contains(it.ref) && once(it.refAt, it.ref) }
        var wk = first == null
        if (first != null) {
            var h = 0
            var k = m.path.indexOf(first)
            while (k >= 0 && h < CONFIRM) {
                val o = m.path[k]
                if (o.op != OpKind.DEL) h++
                if (o.op != OpKind.MATCH) wk = true
                k--
            }
        }
        return LockEntry(inWord.count { it.op == OpKind.MATCH }, consonants, wk || risky)
    }
    private val observedAt: HeardAt = { j -> if (j >= 0 && j < observedFrames.size) HeardPh(observedFrames[j].start, observedFrames[j].end, observedConf[j]) else null }

    private fun fitsElsewhere(wi: Int, heard: String, misheard: Boolean): Boolean {
        if (heard.isEmpty()) return false
        fun fit(start: Int): Int? {
            val f = growingFit(index.phonemes, start, minOf(index.phonemes.length, start + 2 * heard.length + 2))
            for (p in heard) f.push(p)
            return f.cost()
        }
        val own = fit(index.words[wi].start)
        if (own == null || (misheard && own == 0)) return false
        val end = ayahEndOf(wi)
        var lastW = if (end < index.words.size && index.words[end].surah == index.words[wi].surah) spoken(end) else -1
        if (lastW < 0) lastW = end - 1
        if (boundedAt(index.words[wi].start)) lastW = minOf(lastW, bounds!!.to)
        for (k in (wi + 1)..lastW) {
            if (index.words[k].end <= index.words[k].start) continue
            val cost = fit(index.words[k].start)
            if (cost != null && cost <= own) return true
        }
        return false
    }
    private fun heardIn(m: Match, wi: Int): String {
        val w = index.words[wi]
        val sb = StringBuilder()
        for (op in m.path) {
            if (op.op == OpKind.DEL || (if (op.op != OpKind.INS) m.offset + op.refAt < w.start else sb.isEmpty())) continue
            sb.append(if (op.op == OpKind.MATCH) op.ref else op.obs)
        }
        return sb.toString()
    }
    private fun lockWord(m: Match, heardAt: HeardAt): Int {
        val lastW = lastWord(m)
        val before = spokenStep(lastW, -1)
        if ((consonantConfirm || rivalHold) && before >= firstWord(m) && !opensAyah(lastW) && m.offset + m.length < index.words[lastW].end) {
            val e = lockEntry(m, heardAt)
            val length = index.words[lastW].end - index.words[lastW].start
            val h = heardIn(m, lastW)
            if (consonantConfirm && e.weak && e.consonants < minOf(CONFIRM_CONSONANTS, consonantsOf(lastW)) && fitsElsewhere(lastW, h, false)) return before
            if (rivalHold && e.matches < minOf(RIVAL_MATCHES, length) && fitsElsewhere(lastW, h, true)) return before
        }
        return lastW
    }

    private fun startLocal(m: Match, heardAt: HeardAt = observedAt) {
        openingContest = null
        rejudge = null
        val entry = if ((consonantConfirm || rivalHold) && m.length > 0) lockEntry(m, heardAt) else LockEntry(0, 0, false)
        runWord = if (m.length > 0) lastWord(m) else index.wordAt(maxOf(0, m.offset - 1))
        weakEntry = consonantConfirm && entry.weak
        wordHeard = WordHeard(runWord, if ((consonantConfirm || rivalHold) && m.length > 0) heardIn(m, runWord) else "")
        local = createLocalSearch(
            index,
            LocalStart(m.offset + m.length, m.offset, jsRound(m.per * m.length).toInt(), entry.matches, entry.consonants),
            LocalSearchOptions(countMatches = consonantConfirm || rivalHold, countConsonants = consonantConfirm || rivalHold,
                restartNoEntry = restartNoEntry, passage = bounds?.let { PassageSpan(it.phFrom, it.phTo) }),
        )
        weak = false; pending = null; reacquiring = false; holding = null
        if (everLocked) arm = false
        everLocked = true
        raw = ""; rawConf = ArrayList()
        phraseLeads.clear()
        onsetCut = 0; surahStart = false; basmalaHeard = false; fatihaNext = false; takbirHeard = false
        afterBasmala = null; afterPhrase = false; twin = null
        keepLast(0)
    }

    private fun expectedFor(word: WordRef): WordRef = frozen ?: word
    private fun expectedWhileLost(): WordRef? = frozen ?: steady

    private fun near(m: Match, offset: Int): Boolean {
        if (boundedAt(offset) && lastWord(m) > bounds!!.to) return false
        val a = index.words[lastWord(m)]
        val b = index.words[index.wordAt(maxOf(0, offset - 1))]
        return a.surah == b.surah && Math.abs(a.ayah - b.ayah) <= NEAR_AYAHS
    }
    private fun nearWord(a: WordRef, b: WordRef) = a.surah == b.surah && Math.abs(a.ayah - b.ayah) <= NEAR_AYAHS

    private fun spokenStep(wi: Int, dir: Int): Int {
        if (wi < 0) return -1
        var k = wi + dir
        while (k >= 0 && k < index.words.size) { if (index.words[k].end > index.words[k].start) return k; k += dir }
        return -1
    }
    private class Group(val wi: Int, var heard: String)
    private fun destinationWords(m: Match): List<DestinationWord> {
        val groups = ArrayList<Group>()
        var cur: Group? = null
        var lead = ""
        for (op in m.path) {
            if (op.op == OpKind.INS) { if (cur != null) cur.heard += op.obs else lead += op.obs; continue }
            val wi = index.wordAt(maxOf(0, minOf(index.phonemes.length - 1, m.offset + op.refAt)))
            if (cur == null || cur.wi != wi) { cur = Group(wi, lead); lead = ""; groups.add(cur) }
            if (op.op == OpKind.MATCH) cur.heard += op.ref else if (op.op == OpKind.SUB) cur.heard += op.obs
        }
        if (lead.isNotEmpty()) { if (groups.isNotEmpty()) groups[0].heard = lead + groups[0].heard else groups.add(Group(-1, lead)) }
        return groups.filter { it.heard.isNotEmpty() && it.wi >= 0 }.map {
            DestinationWord(index.phonemes.substring(index.words[it.wi].start, index.words[it.wi].end), it.heard)
        }
    }
    private fun anchorWordsFrom(wi: Int, n: Int): List<String> {
        val out = ArrayList<String>()
        var k = wi
        while (k < index.words.size && out.size < n) {
            val w = index.words[k]
            if (w.end > w.start) out.add(index.phonemes.substring(w.start, w.end))
            k++
        }
        return out
    }
    private fun relocationCommits(m: Match, anchorWi: Int): Boolean {
        val heardW = destinationWords(m)
        if (heardW.size < minWords) return false
        val seeds = listOf(anchorWi, spokenStep(anchorWi, -1), spokenStep(anchorWi, 1), spokenStep(spokenStep(anchorWi, 1), 1)).filter { it >= 0 }
        var best: Support? = null
        for (seed in seeds) {
            val fit = relocationSupport(anchorWordsFrom(seed, heardW.size + 1), heardW, minSeparation, separationScale)
            if (fit != null && (best == null || fit.total < best.total)) best = fit
        }
        return best != null && best.count >= minWords
    }

    private fun beginHold(): PositionEvent {
        twin?.let { twinSettled.add(spanId(it.span)); twin = null }
        if (memorization && frozen == null) frozen = steady
        val anchor = settled(last!!)
        holding = anchor
        local = null; weak = false; pending = null; reacquiring = true
        return anchor.copy(timeMs = lastFrame * (frameMs ?: 0).toDouble(), hold = "start")
    }
    private fun lostEvent(timeMs: Double): PositionEvent =
        emit(PositionEvent(timeMs, index.version, expectedWhileLost(), emptyList(), TrackerState.LOST))

    private fun spoken(wi: Int): Int { var k = wi; while (k < index.words.size && index.words[k].end == index.words[k].start) k++; return k }
    private fun ayahStartOf(wi: Int): Int {
        var k = wi; val w = index.words[wi]
        while (k > 0 && index.words[k - 1].surah == w.surah && index.words[k - 1].ayah == w.ayah) k--
        return k
    }
    private fun ayahEndOf(wi: Int): Int {
        var k = wi + 1; val w = index.words[wi]
        while (k < index.words.size && index.words[k].surah == w.surah && index.words[k].ayah == w.ayah) k++
        return k
    }
    private fun phonesBetween(from: Int, to: Int): String {
        if (from < 0 || to <= from || to > index.words.size) return ""
        return index.phonemes.substring(index.words[from].start, index.words[to - 1].end)
    }
    private fun skeleton(from: Int, to: Int): String {
        val sb = StringBuilder()
        for (i in from until to) sb.append(letterSkeleton(index.wordText.getOrNull(i) ?: "")).append('\u0000')
        return sb.toString()
    }
    private fun beginExcursion(fromWi: Int, m: Match) {
        val destWi = firstWord(m)
        if (fromWi < 0 || destWi < 0) return
        excursion?.let { ex -> if (destWi >= ex.dest && destWi < ex.dest + ex.length) return }
        val at = lastWord(m)
        val span = longestSpanAt(allSpans, destWi)
        if (span != null) {
            val dest = span.starts.firstOrNull { destWi >= it && destWi < it + span.length }
            val home = span.starts.firstOrNull { fromWi >= it && fromWi < it + span.length }
            if (dest != null && home != null && dest != home) {
                excursion = Excursion(home, dest, span.length, maxOf(0, minOf(span.length - 1, at - dest)), "", false)
                return
            }
        }
        val homeLo = if (fromWi < index.words.size) ayahEndOf(fromWi) else -1
        val destLo = if (destWi < index.words.size) ayahStartOf(destWi) else -1
        if (homeLo >= 0 && homeLo < index.words.size && destLo >= 0 && destLo != homeLo) {
            val homeHi = ayahEndOf(homeLo)
            val destHi = ayahEndOf(destLo)
            val length = homeHi - homeLo
            if (length > 0 && destHi - destLo == length && skeleton(homeLo, homeHi) == skeleton(destLo, destHi)) {
                excursion = Excursion(homeLo, destLo, length, maxOf(0, minOf(length - 1, at - destLo)), "", false)
                return
            }
        }
        excursion = null
    }
    private fun finishExcursion(destWi: Int): PositionEvent? {
        val ex = excursion
        if (ex == null || ex.trimmed || destWi < 0) return null
        if (destWi >= ex.dest && destWi < ex.dest + ex.length) return null
        val cont = spoken(ex.home + ex.length)
        if (destWi < cont || destWi >= cont + 4) return null
        val from = ex.entry
        val homeText = phonesBetween(ex.home + from, ex.home + ex.length)
        val destText = phonesBetween(ex.dest + from, ex.dest + ex.length)
        val homeCost = anchorFitCost(homeText, ex.phones)
        val destCost = anchorFitCost(destText, ex.phones)
        if (homeCost == null || destCost == null || homeCost > destCost) return null
        val end = ex.home + ex.length - 1
        val event = PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version, expectedFor(ref(ex.home)),
            listOf(PositionCandidate(ref(end), WordSpan(ref(ex.home), ref(end)), 1.0, 0.0, 0.0)), TrackerState.LOCKED,
            relocated = Pair(ref(ex.dest), ref(ex.home)))
        return emit(event)
    }
    private fun takeJump(fromWi: Int, m: Match): PositionEvent? {
        val closing = finishExcursion(firstWord(m))
        if (closing != null) { excursion = null; return closing }
        beginExcursion(fromWi, m)
        return null
    }

    private fun considerTwin(p: Char, pos: LocalPosition): PositionEvent? {
        val wi = index.wordAt(maxOf(0, pos.offset - 1))
        val outside = longestSpanAt(allSpans, wi) == null
        if (twin == null && !arm) return null
        if (twin == null) {
            if (outside) { arm = false; return null }
            val span = longestSpanAt(allSpans, wi)
            if (span == null || twinSettled.contains(spanId(span))) return null
            val memberStart = span.starts.firstOrNull { wi >= it && wi < it + span.length } ?: return null
            val endWi = memberStart + span.length
            if (endWi >= index.words.size) return null
            twin = Twin(span, memberStart, index.words[endWi].start, "")
        }
        val tw = twin!!
        if (pos.offset <= tw.endPhone && pos.stepCost < 1) tw.buf = ""
        else { tw.buf += p; if (tw.buf.length > 96) tw.buf = tw.buf.takeLast(96) }
        val span = tw.span
        val candidates = span.starts.map { st ->
            val w = spoken(st + span.length)
            val word = index.words.getOrNull(w)
            ContinuationCandidate(st, if (word != null) index.phonemes.substring(word.start, word.end) else "")
        }
        val pick = continuationDecision(tw.buf, candidates, tw.memberStart, { n -> commitMargin(n, minSeparation, separationScale) }, maxCost)
        if (pick != null) excursion = null
        if (pick == null && wi < tw.memberStart + tw.span.length + 4) return null
        if (pick == null) {
            val fromWi = tw.memberStart
            twinSettled.add(spanId(tw.span))
            twin = null
            if (outside) arm = false
            val word = ref(wi)
            emittedSinceLock = true
            return emit(PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version, expectedFor(word),
                listOf(PositionCandidate(word, WordSpan(ref(index.wordAt(pos.origin)), word), 1.0, pos.recentCost, 0.0)), TrackerState.LOCKED,
                relocated = Pair(ref(fromWi), ref(fromWi))))
        }
        val fromWi = tw.memberStart
        val toWi = pick.id
        twinSettled.add(spanId(span))
        twin = null
        if (outside) arm = false
        val at = if (toWi == fromWi) wi else spoken(toWi + span.length)
        val origin = if (toWi == fromWi) index.wordAt(pos.origin) else toWi
        val word = ref(at)
        val event = PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version, expectedFor(word),
            listOf(PositionCandidate(word, WordSpan(ref(origin), word), 1.0, pos.recentCost, 0.0)), TrackerState.LOCKED,
            relocated = Pair(ref(fromWi), ref(toWi)))
        emittedSinceLock = true
        if (toWi != fromWi) {
            val dest = index.words.getOrNull(at) ?: return null
            stepCosts.clear()
            startLocal(Match(dest.end, 0, 0.0, 0.0, 0, emptyList()))
        }
        return emit(event)
    }

    private fun opensAyah(wi: Int) = spoken(ayahStartOf(wi)) == wi
    private fun consonantsOf(wi: Int): Int {
        val w = index.words[wi]
        var n = 0
        for (k in w.start until w.end) if (CONSONANTS.contains(index.phonemes[k]) && (k == w.start || index.phonemes[k - 1] != index.phonemes[k])) n++
        return n
    }
    private fun unconfirmed(wi: Int, pos: LocalPosition) =
        consonantConfirm && weakEntry && pos.consonantMatches < minOf(CONFIRM_CONSONANTS, consonantsOf(wi)) && wordHeard.word == wi &&
            fitsElsewhere(wi, wordHeard.heard, false)
    private fun contested(wi: Int, pos: LocalPosition) =
        rivalHold && pos.wordMatches < minOf(RIVAL_MATCHES, index.words[wi].end - index.words[wi].start) && wordHeard.word == wi &&
            fitsElsewhere(wi, wordHeard.heard, true)

    private fun localEvent(): PositionEvent? {
        val pos = local!!.position()
        val at = index.wordAt(pos.offset - 1)
        val oc = openingContest
        val shown = minOf(at, oc?.shows ?: Int.MAX_VALUE)
        val word = ref(shown)
        val length = pos.offset - pos.origin
        val per = if (length != 0) pos.edits.toDouble() / length else 0.0
        val confidence = maxOf(0.0, 1 - per / maxPer) * maxOf(0.0, 1 - pos.recentCost / maxCost)
        val candidate = PositionCandidate(word, WordSpan(ref(index.wordAt(pos.origin)), word), confidence, pos.recentCost, per)
        val lastEv = last!!
        val prev = lastEv.observed[0]
        if (lastEv.state == TrackerState.LOCKED && prev.word == word && prev.span.start == candidate.span.start) return null
        val newRun = prev.span.start != candidate.span.start
        if ((weak || oc?.held == true) && newRun) return null
        if (newRun && stepCosts.size >= CONFIRM && stepCosts.takeLast(CONFIRM).sum() / CONFIRM > CONFIRM_COST) return null
        if (at != runWord) {
            runWord = at
            weakEntry = consonantConfirm && (breath || pos.stepCost > 0 || stepCosts.any { it > 0 })
        }
        val later = !newRun && lastEv.state == TrackerState.LOCKED && shown == at && wordRefCmp(word, prev.word) > 0
        var obs = candidate
        if (later && !opensAyah(at) && pos.offset < index.words[at].end && (unconfirmed(at, pos) || contested(at, pos))) {
            val before = spokenStep(at, -1)
            if (before < 0 || wordRefCmp(ref(before), prev.word) <= 0) return null
            if (pos.previousMatches < minOf(ADVANCE_MATCHES, index.words[before].end - index.words[before].start)) return null
            obs = candidate.copy(word = ref(before), span = WordSpan(candidate.span.start, ref(before)))
        }
        val event = PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version, expectedFor(obs.word), listOf(obs), TrackerState.LOCKED)
        emittedSinceLock = true
        return emit(event)
    }
    private fun wordRefOrd(w: WordRef) = w
    private fun wordRefCmp(a: WordRef, b: WordRef): Int {
        val c = (a.surah - b.surah).let { if (it != 0) it else a.ayah - b.ayah }
        return if (c != 0) c else a.word - b.word
    }

    private fun reacquire(): List<PositionEvent> {
        keepLast(WINDOW)
        if (phraseList.isNotEmpty()) collapseRepeat()
        val a = assessOutsidePhrases()
        val ab0 = afterBasmala
        if (a.lock == null && ab0 != null && ab0.from.surah != 1 && a.top != null) {
            val first = index.words[firstWord(a.top)]
            if (first.surah == ab0.from.surah + 1 && first.ayah == 1) {
                a.lock = a.top
                val c = toCandidate(a.top, a.event.observed.firstOrNull()?.confidence ?: 0.0)
                a.event = a.event.copy(state = TrackerState.LOCKED, observed = listOf(c), expected = c.word)
            }
        }
        val lock = a.lock
        if (lock != null) {
            val anchorWord = holding?.observed?.firstOrNull()?.word
            val dest = a.event.observed.firstOrNull()?.word
            val release = holding != null && anchorWord != null && dest != null && !nearWord(anchorWord, dest)
            val anchorWi = if (anchorWord != null) index.words.indexOfFirst { it.surah == anchorWord.surah && it.ayah == anchorWord.ayah && it.word == anchorWord.word } else -1
            if (!(release && anchorWi >= 0 && !relocationCommits(lock, anchorWi))) {
                val ab = afterBasmala
                if (memorization && ab != null) {
                    val first = index.words[firstWord(lock)]
                    if (!(first.surah == ab.from.surah + 1 && first.ayah == 1)) { if (frozen == null) frozen = steady }
                }
                afterBasmala = null
                val released = if (release) listOf(lostEvent(a.event.timeMs)) else emptyList()
                val fromWi = if (anchorWi >= 0) anchorWi else -1
                val rebind = if (fromWi >= 0) takeJump(fromWi, lock) else null
                startLocal(lock)
                return released + (if (rebind != null) listOf(rebind) else emptyList()) +
                    listOf(emit(a.event.copy(expected = expectedFor(a.event.observed[0].word))))
            }
        }
        val ab = afterBasmala
        if (ab != null) { ab.held++; if (ab.held < WINDOW) return emptyList() }
        if (a.event.state == TrackerState.LOST) keepLast(LOOKBACK)
        val h = holding
        if (h != null) {
            val event = h.copy(timeMs = lastFrame * (frameMs ?: 0).toDouble())
            return if (unchanged(event)) emptyList() else listOf(emit(event))
        }
        val event = a.event.copy(expected = expectedWhileLost())
        return if (unchanged(event)) emptyList() else listOf(emit(event))
    }

    private fun follow(evidence: PhonemeEvidence): List<PositionEvent> {
        val events = ArrayList<PositionEvent>()
        for (ph in evidence.phonemes) {
            val onset = heardEnd >= 0 && isPause(heardEnd, ph.start)
            observe(ph)
            if (onset && (rejudge == "after" || (openingContest?.held == true && declaredMove))) {
                if (openingContest?.held == true) openingContest = null
                rejudge = "on"
                opening = ""
                openingFrames = ArrayList()
                onsets = ArrayList()
                onsetFits = ArrayList()
                openingEnd = -1
            }
            if (openingContest != null) {
                val contest = openingContest!!
                val rival = hearContest(ph)
                if (rival != null) {
                    local = null; weak = false; pending = null; reacquiring = true
                    val mv = if (rival >= 0) rivalLock(rival, contest) else null
                    if (mv != null) { events.add(mv); continue }
                }
            }
            if (rejudge == "on" && local != null) {
                val mv = rejudgeOnset(ph)
                if (mv != null) { events.add(mv); continue }
            }
            if (local == null) {
                val heardPhrase = hear(ph.p, null, Double.NaN)
                if (heardPhrase != null) {
                    forget()
                    dropLast(heardPhrase.length)
                    if (heardPhrase.name == "basmala") surahStart = true
                    if (heardPhrase.name == "takbir") fatihaNext = true
                    continue
                }
                events.addAll(reacquire())
                continue
            }
            val loc = local!!
            val before = loc.save()
            loc.step(ph.p)
            if (consonantConfirm || rivalHold) {
                val w = index.wordAt(maxOf(0, loc.position().offset - 1))
                wordHeard = if (w == wordHeard.word) WordHeard(w, wordHeard.heard + ph.p) else WordHeard(w, ph.p.toString())
            }
            stepCosts.add(loc.position().stepCost)
            if (stepCosts.size > CONFIRM) stepCosts.removeAt(0)
            val heardPhrase = hear(ph.p, before, loc.position().stepCost)
            if (heardPhrase != null) {
                val from = heardCost.size - heardPhrase.length
                var sum = 0.0
                for (i in from until heardCost.size) sum += heardCost[i]
                val cost = sum / heardPhrase.length
                if (cost >= PHRASE_LOCAL_COST) {
                    if (heardPhrase.name == "basmala") {
                        afterBasmala = AfterBasmala(last!!.observed[0].word, 0)
                        if (memorization) steady = last!!.expected
                        local = null
                        reacquiring = true
                        surahStart = true
                        forget()
                        keepLast(0)
                        continue
                    }
                    loc.restore(heardState[from]!!)
                    wordHeard = WordHeard(-1, "")
                    if (heardPhrase.name == "takbir") fatihaNext = true
                    afterPhrase = true
                    forget()
                    keepLast(0)
                    val e = localEvent()
                    if (e != null) events.add(e)
                    continue
                }
            }
            val pos = loc.position()
            val relocated = considerTwin(ph.p, pos)
            if (relocated != null) { events.add(relocated); continue }
            if (!weak && pos.recentCost > WEAK_COST) {
                weak = true
                steady = expectedHistory.getOrNull(0) ?: last!!.expected
            } else if (weak && pos.recentCost <= WEAK_COST) {
                weak = false; pending = null; afterPhrase = false
            }
            if (!weak) keepLast(LOOKBACK)
            else {
                keepLast(WINDOW)
                val a = assessOutsidePhrases()
                val al = a.lock
                val pd = pending
                pending = if (al != null && !near(al, pos.offset)) Pending(al, if (pd != null && sameLocation(pd.m, al)) pd.held + 1 else 1) else null
                val pn = pending
                if (pn != null && pn.held >= (if (afterPhrase) 1 else jumpPhonemes) && relocationCommits(pn.m, index.wordAt(maxOf(0, pos.offset - 1)))) {
                    if (memorization && frozen == null) frozen = steady
                    val fromWi = index.wordAt(maxOf(0, pos.offset - 1))
                    val rebind = takeJump(fromWi, pn.m)
                    if (rebind != null) events.add(rebind)
                    startLocal(pn.m)
                } else if (pn == null && a.event.state == TrackerState.LOST && pos.recentCost > maxCost && observed.length >= LOST_AFTER) {
                    events.add(beginHold())
                    continue
                }
            }
            val e = localEvent()
            if (e != null) events.add(e)
            expectedHistory.add(last!!.expected)
            if (expectedHistory.size > WEAK_LAG) expectedHistory.removeAt(0)
        }
        return events
    }

    private val MAX_HISTORY = 96
    private fun trimHistory() {
        if (phraseCut != 0) {
            if (!everLocked) onsetCut += phraseCut
            keepLast(observed.length - phraseCut)
            phraseCut = 0
        }
        if (basmalaHeard) surahStart = true
        if (takbirHeard) fatihaNext = true
        val keep = if (last?.state == TrackerState.LOST) LOOKBACK else MAX_HISTORY
        if (observed.length <= keep) return
        keepLast(keep)
    }

    private fun evaluateSuffix(fresh: Int): List<PositionEvent> {
        val keep = maxOf(WINDOW, fresh)
        if (observed.length <= keep) return emptyList()
        val sObserved = observed; val sConf = observedConf; val sFrames = ArrayList(observedFrames)
        keepLast(keep)
        val a = assessOutsidePhrases()
        val lk = a.lock
        if (lk != null) {
            lockedOn = lk
            if (!everLocked && longestSpanAt(allSpans, lastWord(lk)) != null) arm = true
            return listOf(emit(a.event))
        }
        observed = sObserved
        observedConf = sConf
        observedFrames.clear(); observedFrames.addAll(sFrames)
        return emptyList()
    }

    private var lockEvent: PositionEvent? = null
    private fun acquire(phonemes: List<DecodedPhoneme>): List<PositionEvent> {
        trimHistory()
        for (ph in phonemes) {
            observe(ph)
            val heardPhrase = hear(ph.p, null, Double.NaN)
            if (heardPhrase != null) {
                forget()
                phraseCut = observed.length
                basmalaHeard = basmalaHeard || heardPhrase.name == "basmala"
                takbirHeard = takbirHeard || heardPhrase.name == "takbir"
            }
        }
        if (pushes++ > 0 && phraseList.isNotEmpty()) collapseRepeat()
        val events = ArrayList<PositionEvent>(evaluate(false))
        if (lockedOn == null) events.addAll(evaluateSuffix(phonemes.size))
        val lo = lockedOn
        if (lo != null) {
            lockEvent = events.last()
            startLocal(lo)
        }
        return events
    }

    private fun endLocal(): List<PositionEvent> {
        val timeMs = lastFrame * (frameMs ?: 0).toDouble()
        if (holding != null) { holding = null; return listOf(lostEvent(timeMs)) }
        if (local != null && !emittedSinceLock) return listOf(settled(lockEvent!!).copy(timeMs = timeMs))
        return listOf(settled(last!!).copy(timeMs = timeMs))
    }

    private var cell = ArrayList<DecodedPhoneme>()
    private var cellAt = 0

    // ---------------- declared start (memorization) ----------------
    class OnsetFits(val cut: Int, val declared: GrowingFit, val phrases: List<GrowingFit>, val rivals: HashMap<Int, GrowingFit>, var other: Boolean? = null)
    class OpeningContest(val fits: OnsetFits, var text: String, val frames: ArrayList<HeardPh>, var shows: Int, val lit: LinkedHashSet<Int>, var held: Boolean)
    class DeclaredLock(val m: Match, val n: Int, val base: Int, val contest: OpeningContest?)

    private val INF = Int.MAX_VALUE
    private val declaredOffset: Int = run {
        val p = options.passage?.first
        if (!declaredStart || p == null) -1 else {
            val w = index.words.firstOrNull { it.surah == p.surah && it.ayah == p.ayah && it.word == p.word }
            if (w != null && w.end > w.start) w.start else -1
        }
    }
    private val openingPhrases: List<PhraseEntry> = if (declaredOffset == fatiha[0].start) phraseList.filter { it.name != "basmala" } else phraseList
    private val longestPhrase = maxOf(0, openingPhrases.maxOfOrNull { it.p.length } ?: 0)
    private val declaredAyah: Int = run {
        val p = options.passage?.first
        if (declaredOffset < 0 || p == null) -1 else index.words.firstOrNull { it.surah == p.surah && it.ayah == p.ayah && it.end > it.start }?.start ?: -1
    }
    private val declaredFirst = if (declaredOffset < 0) -1 else index.wordAt(declaredOffset)
    private val declaredFloor = if (declaredFirst < 0) DECLARED_MIN
        else maxOf(CONFIRM, minOf(DECLARED_MIN, index.words[declaredFirst].end - index.words[declaredFirst].start))
    private var openingContest: OpeningContest? = null
    private var rejudge: String? = null
    private var movedStart = -1
    private var movedWord = -1
    private var opening = ""
    private var openingFrames = ArrayList<HeardPh>()
    private var onsets = ArrayList<Int>()
    private var onsetFits = ArrayList<OnsetFits?>()
    private var openingEnd = -1

    private fun reachEnd(offset: Int) = minOf(index.phonemes.length, offset + FIT_REACH)

    private fun hearContest(ph: DecodedPhoneme): Int? {
        val c = openingContest!!
        c.text += ph.p
        c.frames.add(HeardPh(ph.start, ph.end, ph.conf))
        val n = c.text.length
        val grow: (GrowingFit, Double) -> Double? = { fit, bar ->
            var cost = fit.cost()?.toDouble()
            var result: Double? = null
            var done = false
            while (fit.heard < n) {
                if (cost == null || cost >= bar) { result = cost; done = true; break }
                fit.push(c.text[fit.heard])
                cost = fit.cost()?.toDouble()
            }
            if (done) result else fit.cost()?.toDouble()
        }
        val cost = grow(c.fits.declared, Double.POSITIVE_INFINITY)
        val fails = cost == null || cost / UNIT / n > CONFIRM_COST
        val rival = if (!fails) rivalAhead(c.fits, grow, cost!!, c.text)
            else if (declaredMove) rivalAhead(c.fits, grow, minOf(cost ?: Double.POSITIVE_INFINITY, CONFIRM_COST * UNIT * n + minSeparation * UNIT), c.text) else -1
        c.held = rival == CONTEST_HELD
        if (c.held) return null
        if (fails || rival >= 0) {
            openingContest = null
            return if (declaredMove && rival >= 0 && nearDeclared(rival)) rival else -1
        }
        val shared = if (n >= FIT_REACH) INF else contestLimit(c.fits, grow, cost!!, c.text, -1)
        if (shared == INF) openingContest = null
        else c.shows = maxOf(c.shows, declaredWord(shared - 1))
        return null
    }

    private val markRe = Regex("[\\u0640\\u0653\\u06D6-\\u06ED]")
    private fun writtenAs(wi: Int): String? = index.wordText.getOrNull(wi)?.replace(markRe, "")?.replace('\u0670', '\u0627')
    private fun soundsOf(wi: Int) = index.phonemes.substring(index.words[wi].start, index.words[wi].end)
    private val sharedWords = HashMap<Int, Int>()
    private fun sharedWith(offset: Int): Int {
        sharedWords[offset]?.let { return it }
        val reach = reachEnd(declaredOffset)
        var n = 0
        run {
            var a = declaredFirst; var b = index.wordAt(offset)
            while (a >= 0 && b >= 0 && index.words[a].start < reach) {
                val text = writtenAs(a)
                if ((text == null || text != writtenAs(b)) && soundsOf(a) != soundsOf(b)) break
                n++
                a = spokenStep(a, 1); b = spokenStep(b, 1)
            }
        }
        var ours = ""; var theirs = ""
        var a = declaredFirst; var b = index.wordAt(offset); var k = 0
        while (a >= 0 && index.words[a].start < reach) {
            if (ours.length <= theirs.length) { ours += soundsOf(a); a = spokenStep(a, 1); k++ }
            else if (b >= 0) { theirs += soundsOf(b); b = spokenStep(b, 1) }
            else break
            val length = minOf(ours.length, theirs.length)
            if (ours.substring(0, length) != theirs.substring(0, length)) break
            if (ours.length == theirs.length) n = maxOf(n, k)
        }
        sharedWords[offset] = n
        return n
    }
    private fun declaredWord(k: Int): Int {
        var wi = declaredFirst
        var i = 0
        while (i < k && spokenStep(wi, 1) >= 0) { wi = spokenStep(wi, 1); i++ }
        return wi
    }
    private fun rivalFit(fits: OnsetFits, start: Int): GrowingFit = fits.rivals.getOrPut(start) { growingFit(index.phonemes, start, reachEnd(start)) }

    private fun contestLimit(fits: OnsetFits, grow: (GrowingFit, Double) -> Double?, cost: Double, text: String, floor: Int): Int {
        val bar = cost + DISTINCT
        var fewest = INF
        fun inPlay(start: Int, shared: Int): Boolean {
            if (start == declaredAyah || shared >= fewest) return false
            val rival = grow(rivalFit(fits, start), bar)
            if (rival == null || rival >= bar) return false
            fewest = shared
            return fewest <= floor
        }
        for (fb in fitBounds(index.phonemes, ayahOpenings(index), ::reachEnd, text, bar)) if (inPlay(fb.start, sharedWith(fb.start))) return fewest
        for (start in leadStarts) if (inPlay(start, 0)) return fewest
        return fewest
    }

    private val leadTailFrom: Int
    private val leadStarts = ArrayList<Int>()
    init {
        var from = declaredFirst
        if (declaredFirst >= 0) {
            val d = index.words[declaredFirst]
            var ayahs = 0
            var ayah = "${d.surah}:${d.ayah}"
            var wi = declaredFirst - 1
            while (wi >= 0) {
                val w = index.words[wi]
                if (w.end <= w.start) { wi--; continue }
                val at = "${w.surah}:${w.ayah}"
                if (at != ayah && ++ayahs > LEAD_AYAHS) break
                ayah = at
                from = wi
                wi--
            }
        }
        leadTailFrom = from
        if (declaredLeadIn && declaredFirst >= 0) {
            for (wi in leadTailFrom until declaredFirst) if (index.words[wi].end > index.words[wi].start && !opensAyah(wi)) leadStarts.add(index.words[wi].start)
        }
    }
    private val nearEnd: Int = run {
        val to = options.passage?.second
        if (!declaredMove || to == null) -1 else {
            var end = index.words.indexOfFirst { it.surah == to.surah && it.ayah == to.ayah && it.word == to.word }
            if (end < 0) -1 else {
                while (end + 1 < index.words.size && index.words[end + 1].surah == to.surah && index.words[end + 1].ayah <= to.ayah + NEAR_AYAHS) end++
                end
            }
        }
    }
    private fun nearDeclared(offset: Int): Boolean {
        val wi = index.wordAt(offset)
        return declaredFirst >= 0 && wi >= leadTailFrom && wi <= nearEnd
    }

    private class NearRival(val start: Int, val cost: Double)
    private fun rivalAhead(fits: OnsetFits, grow: (GrowingFit, Double) -> Double?, cost: Double, text: String): Int {
        val bar = cost - minSeparation * UNIT
        if (bar <= 0) return -1
        var found = -1
        val nearList = ArrayList<NearRival>()
        fun ahead(start: Int): Boolean {
            if (start == declaredAyah) return false
            val rival = grow(rivalFit(fits, start), bar)
            if (rival == null || rival >= bar) return false
            if (!declaredMove) return true
            if (found < 0) found = start
            if (nearDeclared(start)) nearList.add(NearRival(start, rival))
            return false
        }
        for (fb in fitBounds(index.phonemes, ayahOpenings(index), ::reachEnd, text, bar)) if (ahead(fb.start)) return fb.start
        for (start in leadStarts) if (ahead(start)) return start
        if (nearList.isEmpty()) return found
        val best = nearList.minOf { it.cost }
        val alike = nearList.filter { it.cost < best + DISTINCT }.map { it.start }
        if (alike.size == 1) return alike[0]
        if (text.length < FIT_REACH) return CONTEST_HELD
        val before = alike.filter { it < declaredOffset }
        return if (before.isNotEmpty()) before.max() else alike.min()
    }

    private fun fitAt(offset: Int, text: String) =
        alignSubstring(index.phonemes, offset, reachEnd(offset), text, { it == offset }, AlignOptions(strictStart = true))

    private fun declaredLock(): DeclaredLock? {
        for (k in onsets.indices) {
            val said = opening.substring(onsets[k])
            val cut = leadingPhrases(said, openingPhrases)
            val text = said.substring(cut)
            val n = text.length
            if (n < declaredFloor || n > WINDOW) continue
            var fits = onsetFits[k]
            if (fits == null || fits.cut != cut) {
                fits = OnsetFits(cut, growingFit(index.phonemes, declaredOffset, reachEnd(declaredOffset)),
                    openingPhrases.map { growingFit(it.p, 0, it.p.length) }, HashMap())
                onsetFits[k] = fits
            }
            val grow: (GrowingFit, Double) -> Double? = { fit, bar ->
                var c = fit.cost()?.toDouble()
                var result: Double? = null
                var done = false
                while (fit.heard < n) {
                    if (c == null || c >= bar) { result = c; done = true; break }
                    fit.push(text[fit.heard])
                    c = fit.cost()?.toDouble()
                }
                if (done) result else fit.cost()?.toDouble()
            }
            if (k + 1 < onsets.size && fits.other == null) {
                val before = text.substring(0, minOf(text.length, maxOf(0, onsets[k + 1] - onsets[k] - cut)))
                val lead = growingFit(index.phonemes, declaredOffset, reachEnd(declaredOffset))
                for (p in before) lead.push(p)
                val c = lead.cost()
                fits.other = before.length >= DECLARED_MIN && (c == null || c.toDouble() / UNIT / before.length > CONFIRM_COST)
            }
            if (fits.other == true) continue
            val cost = grow(fits.declared, Double.POSITIVE_INFINITY)
            if (cost == null || cost / UNIT / n > CONFIRM_COST) continue
            if (fits.phrases.any { fit -> val b = grow(fit, Double.POSITIVE_INFINITY); b != null && b <= cost }) continue
            val a = fitAt(declaredOffset, text)
            if (a == null || a.start != declaredOffset || a.per > maxPer) continue
            val shared = contestLimit(fits, grow, cost, text, 0)
            if (shared == 0) continue
            val contest = if (shared == INF) null
                else OpeningContest(fits, text, ArrayList(openingFrames.subList(onsets[k] + cut, openingFrames.size)), declaredWord(shared - 1), LinkedHashSet(), false)
            return DeclaredLock(Match(a.start, a.end - a.start, a.cost.toDouble(), a.per, 0, a.path), n, onsets[k] + cut, contest)
        }
        return null
    }

    private fun hearOpening(ph: DecodedPhoneme) {
        if (openingEnd < 0 || isPause(openingEnd, ph.start)) { onsets.add(opening.length); onsetFits.add(null) }
        openingEnd = ph.end
        if (onsets.isEmpty()) return
        opening += ph.p
        openingFrames.add(HeardPh(ph.start, ph.end, ph.conf))
        while (onsets.isNotEmpty() && opening.length - onsets[0] > WINDOW + longestPhrase) { onsets.removeAt(0); onsetFits.removeAt(0) }
        val keep = onsets.firstOrNull() ?: opening.length
        if (keep > 0) {
            opening = opening.substring(keep)
            openingFrames = ArrayList(openingFrames.subList(keep, openingFrames.size))
            onsets = ArrayList(onsets.map { it - keep })
        }
    }

    private fun openingLock(dl: DeclaredLock, midTake: Boolean = false): PositionEvent {
        val m = dl.m; val n = dl.n; val base = dl.base; val contest = dl.contest
        val heardAt: HeardAt = { j -> openingFrames.getOrNull(base + j).takeIf { base + j >= 0 } }
        var word = lockWord(m, heardAt)
        if (word > declaredFirst && word == lastWord(m) && lockEntry(m, heardAt).matches < ADVANCE_MATCHES && spokenStep(word, -1) >= firstWord(m)) {
            word = spokenStep(word, -1)
        }
        val shown = if (contest != null) minOf(word, contest.shows) else word
        val end = ref(shown)
        val cost = m.cost / UNIT / n
        val confidence = maxOf(0.0, 1 - m.per / maxPer) * maxOf(0.0, 1 - cost / maxCost)
        val event = PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version, expectedFor(end),
            listOf(PositionCandidate(end, WordSpan(ref(firstWord(m)), end), confidence, cost, m.per)), TrackerState.LOCKED)
        if (longestSpanAt(allSpans, lastWord(m)) != null) arm = true
        val out = emit(event)
        lockEvent = out
        startLocal(m, heardAt)
        openingContest = contest
        if (contest != null) pageLit(contest, out)
        if (!midTake) heardEnd = openingEnd
        cell = ArrayList()
        opening = ""; openingFrames = ArrayList(); onsets = ArrayList(); onsetFits = ArrayList()
        return out
    }

    private fun rivalLock(offset: Int, contest: OpeningContest): PositionEvent? {
        val text = contest.text; val frames = contest.frames
        val a = fitAt(offset, text)
        if (a == null || a.start != offset || a.per > maxPer) return null
        val m = Match(a.start, a.end - a.start, a.cost.toDouble(), a.per, 0, a.path)
        val heardAt: HeardAt = { j -> frames.getOrNull(j).takeIf { j >= 0 } }
        val word = lockWord(m, heardAt)
        val end = ref(word)
        val cost = m.cost / UNIT / text.length
        val confidence = maxOf(0.0, 1 - m.per / maxPer) * maxOf(0.0, 1 - cost / maxCost)
        val withdrawn = ArrayList<WordRef>()
        for (wi in contest.lit.sorted()) {
            if (wi >= firstWord(m) && wi <= word) continue
            withdrawn.add(ref(wi))
        }
        val event = PositionEvent(lastFrame * (frameMs ?: 0).toDouble(), index.version, expectedFor(end),
            listOf(PositionCandidate(end, WordSpan(ref(firstWord(m)), end), confidence, cost, m.per)), TrackerState.LOCKED,
            withdrawn = if (withdrawn.isNotEmpty()) withdrawn else null)
        val out = emit(event)
        lockEvent = out
        forget()
        startLocal(m, heardAt)
        rejudge = "after"
        movedStart = firstWord(m); movedWord = word
        return out
    }

    private fun wordOf(r: WordRef): Int {
        var lo = 0; var hi = index.words.size - 1
        while (lo < hi) { val mid = (lo + hi) shr 1; if (refOrder(index.words[mid], r) < 0) lo = mid + 1 else hi = mid }
        return lo
    }

    private fun rejudgeOnset(ph: DecodedPhoneme): PositionEvent? {
        hearOpening(ph)
        val lock = declaredLock()
        if (lock == null && opening.length <= WINDOW) return null
        rejudge = null
        val l = last
        val shown = if (l?.state == TrackerState.LOCKED) l.observed[0] else null
        val covers = shown != null && wordOf(shown.span.start) <= declaredFirst && wordOf(shown.word) >= declaredFirst
        val readOn = shown != null && wordOf(shown.span.start) == movedStart && wordOf(shown.word) > movedWord
        if (lock != null && !covers && !readOn) {
            local = null; weak = false; pending = null
            return openingLock(lock, true)
        }
        opening = ""; openingFrames = ArrayList(); onsets = ArrayList(); onsetFits = ArrayList()
        return null
    }

    private fun pageLit(contest: OpeningContest, event: PositionEvent) {
        val c = if (event.state == TrackerState.LOCKED) event.observed.firstOrNull() else null
        if (c == null) return
        var wi = wordOf(c.span.start)
        while (wi >= 0 && wi <= wordOf(c.word)) { contest.lit.add(wi); wi = spokenStep(wi, 1) }
    }

    private fun pushPhonemes(evidenceIn: PhonemeEvidence): List<PositionEvent> {
        val evidence = evidenceIn
        validate(evidence)
        frameMs = evidence.frameMs
        val fms = evidence.frameMs
        if (local != null || reacquiring) return follow(evidence)
        val opens = declaredOffset >= 0 && !everLocked
        val events = ArrayList<PositionEvent>()
        val phs = evidence.phonemes
        for (i in phs.indices) {
            val acq = options.acquireMs
            if (acq != null) {
                val at = Math.floorDiv(phs[i].start.toLong() * fms, acq.toLong()).toInt()
                while (at > cellAt && local == null) {
                    events.addAll(acquire(cell))
                    cell = ArrayList()
                    cellAt++
                }
                if (local != null) return events + follow(PhonemeEvidence(evidence.inventory, evidence.frameMs, phs.subList(i, phs.size), null, evidence.decodedTo))
            }
            if (opens && !everLocked) {
                hearOpening(phs[i])
                val lock = declaredLock()
                if (lock != null) {
                    lastFrame = maxOf(lastFrame, phs[i].end + 1)
                    val event = openingLock(lock)
                    return events + event + follow(PhonemeEvidence(evidence.inventory, evidence.frameMs, phs.subList(i + 1, phs.size), null, evidence.decodedTo))
                }
            }
            if (acq != null) cell.add(phs[i])
        }
        val acq = options.acquireMs ?: return acquire(evidence.phonemes)
        val complete = if (evidence.decodedTo == null) 0 else Math.floorDiv(evidence.decodedTo.toLong() * fms, acq.toLong()).toInt()
        while (complete > cellAt && local == null) {
            events.addAll(acquire(cell))
            cell = ArrayList()
            cellAt++
        }
        return events
    }

    private fun endTake(): List<PositionEvent> {
        if (local == null && !reacquiring) {
            val events = if (cell.isNotEmpty()) acquire(cell) else emptyList()
            cell = ArrayList()
            return events + (if (local != null) endLocal() else evaluate(true))
        }
        return endLocal()
    }

    override fun push(evidence: PhonemeEvidence): List<EngineEvent> = pushPhonemes(evidence).map { PositionOut(it) }
    override fun end(): List<EngineEvent> = endTake().map { PositionOut(it) }
}

fun createTracker(index: ReferenceIndex, options: TrackerOptions = TrackerOptions()): Tracker = TrackerImpl(index, options)
