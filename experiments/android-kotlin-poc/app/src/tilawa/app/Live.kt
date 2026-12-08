package tilawa.app

// The device side of the recitation page: AudioRecord -> the Kotlin fbank/listener port -> the evidence grid
// (session.ts) -> tracker -> checker -> the reveal policy. Same order and same calls as the web page, no UI here.

import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.res.AssetManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import tilawa.core.Checker
import tilawa.core.CheckerOptions
import tilawa.core.DecodedPhoneme
import tilawa.core.EngineEvent
import tilawa.core.PhonemeEvidence
import tilawa.core.PhraseAsset
import tilawa.core.PhraseEntry
import tilawa.core.PositionOut
import tilawa.core.ReferenceIndex
import tilawa.core.Tables
import tilawa.core.TopKPosteriors
import tilawa.core.Tracker
import tilawa.core.TrackerOptions
import tilawa.core.WordRef
import tilawa.core.createChecker
import tilawa.core.createTracker
import tilawa.core.loadReferenceIndex
import tilawa.core.trackerInput
import tilawa.poc.Json
import tilawa.poc.Listener
import tilawa.poc.Manifest
import tilawa.reveal.RevealAction
import tilawa.reveal.RevealPolicy
import tilawa.reveal.RevealWord
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

private const val MODEL_BASE = "https://tilawa.dev/v1/models/spliced-clean-lite/1-int8/"
private const val RATE = 16000

private fun mp(x: Any?): Map<String, Any?> = x as Map<String, Any?>
private fun ls(x: Any?): List<Any?> = x as List<Any?>
private fun inum(x: Any?): Int = (x as Double).toInt()

// ---------------- session.ts evidenceGrid ----------------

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
        if (held.isNotEmpty() || (post?.ids?.isNotEmpty() == true)) out.add(cut(held.size, Double.POSITIVE_INFINITY, null))
        return out
    }
}

// ---------------- engine ----------------

class Live(
    private val assets: AssetManager,
    private val dir: File,
    private val post: (Runnable) -> Unit,
    private val onStatus: (String) -> Unit,
    private val onAction: (RevealAction) -> Unit,
    private val onMistake: (String) -> Unit,
    private val onInfo: (String) -> Unit,
) {
    @Volatile var prepared = false
        private set
    @Volatile var recording = false
        private set

    private var env: OrtEnvironment? = null
    private var session: OrtSession? = null
    private var manifest: Manifest? = null
    private var index: ReferenceIndex? = null
    private var phrases: PhraseAsset? = null
    private var counts: MutableMap<Int, Int> = HashMap()

    @Volatile private var policy: RevealPolicy? = null
    @Volatile private var listener: Listener? = null
    @Volatile private var tracker: Tracker? = null
    @Volatile private var checker: Checker? = null
    @Volatile private var grid: Grid? = null
    @Volatile private var takeStart = 0L
    private var audio: AudioRecord? = null
    private var worker: Thread? = null
    private var ticker: Thread? = null

    private fun text(name: String): String = assets.open(name).bufferedReader().use { it.readText() }

    private fun download(name: String, to: File) {
        val url = URL(MODEL_BASE + name)
        val conn = url.openConnection() as HttpURLConnection
        conn.instanceFollowRedirects = true
        conn.connectTimeout = 20000
        conn.readTimeout = 60000
        conn.connect()
        if (conn.responseCode != 200) throw IllegalStateException("$name: HTTP ${conn.responseCode}")
        val total = conn.contentLength.toLong()
        val tmp = File(to.absolutePath + ".part")
        conn.inputStream.use { input ->
            FileOutputStream(tmp).use { out ->
                val buf = ByteArray(65536)
                var got = 0L
                var last = 0L
                while (true) {
                    val n = input.read(buf)
                    if (n <= 0) break
                    out.write(buf, 0, n)
                    got += n
                    if (total > 0 && got - last > total / 10) {
                        last = got
                        val pct = (got * 100 / total).toInt()
                        post { onStatus("بينزّل الموديل $pct%") }
                    }
                }
            }
        }
        conn.disconnect()
        if (!tmp.renameTo(to)) throw IllegalStateException("could not save $name")
    }

    /** Loads the model (downloading it once) and the engine assets. Safe to call more than once. */
    fun prepare() {
        if (prepared) return
        Thread {
            try {
                val model = File(dir, "model.onnx")
                val man = File(dir, "manifest.json")
                if (!model.exists() || model.length() < 1_000_000) {
                    post { onStatus("بينزّل الموديل (مرة واحدة)…") }
                    download("model.onnx", model)
                }
                if (!man.exists()) {
                    post { onStatus("بينزّل الـmanifest…") }
                    download("manifest.json", man)
                }
                post { onStatus("بيجهّز المحرك…") }
                Tables.load(mp(Json.parse(text("tables.json"))))
                val idx = loadReferenceIndex(mp(Json.parse(text("ref-v2.json"))))
                index = idx
                val pj = mp(Json.parse(text("phrases-v1.json")))
                phrases = PhraseAsset(ls(pj["phrases"]).map { val q = mp(it); PhraseEntry(q["name"] as String, q["text"] as String, q["p"] as String) })
                val m = Manifest.load(man)
                manifest = m
                val e = OrtEnvironment.getEnvironment()
                val so = OrtSession.SessionOptions()
                so.setIntraOpNumThreads(2)
                session = e.createSession(model.absolutePath, so)
                env = e
                prepared = true
                post {
                    onInfo("spliced-clean-lite · ${m.sampleRate} Hz · ${m.mels} mels · onnxruntime 1.30.0")
                    onStatus("جاهز. اختار آية واضغط ابدأ.")
                }
            } catch (t: Throwable) {
                post { onStatus("مشكلة في التجهيز: ${t.message}") }
            }
        }.start()
    }

    /** Word counts per ayah, from the reference the engine actually uses. */
    fun wordCounts(surah: Int): Map<Int, Int> {
        if (counts.isNotEmpty()) return counts
        val out = HashMap<Int, Int>()
        try {
            val j = mp(Json.parse(text("ref-v2.json")))
            for (a in ls(j["ayahs"])) {
                val m = mp(a)
                if (inum(m["s"]) != surah) continue
                out[inum(m["a"])] = ls(m["w"]).size
            }
        } catch (_: Throwable) {
        }
        counts = out
        return out
    }

    fun start(surah: Int, from: Int, to: Int) {
        if (recording) return
        val idx = index
        val man = manifest
        val ses = session
        val envv = env
        if (!prepared || idx == null || man == null || ses == null || envv == null) {
            post { onStatus("لسه بيجهّز…") }
            return
        }
        val first = idx.words.firstOrNull { it.surah == surah && it.ayah == from && it.end > it.start }
        val last = idx.words.lastOrNull { it.surah == surah && it.ayah == to && it.end > it.start }
        if (first == null || last == null) {
            post { onStatus("الآية دي مش في المرجع.") }
            return
        }
        val passage = Pair(WordRef(first.surah, first.ayah, first.word), WordRef(last.surah, last.ayah, last.word))
        val wc = wordCounts(surah)
        val list = ArrayList<RevealWord>()
        for (a in from..to) for (w in 1..(wc[a] ?: 0)) list.add(RevealWord(a, w))
        if (list.isEmpty()) {
            post { onStatus("مفيش كلمات للآية دي.") }
            return
        }

        takeStart = System.currentTimeMillis()
        val clock = { System.currentTimeMillis() - takeStart }
        var polRef: RevealPolicy? = null
        val pol = RevealPolicy(
            list, clock,
            { a -> post { onAction(a) } },
            { due ->
                val saidNow = polRef?.said
                post { onAction(RevealAction(clock(), "resync", due?.let { "${it.ayah}:${it.word}" }, saidNow?.let { "${it.ayah}:${it.word}" })) }
            },
        )
        polRef = pol

        val tr = createTracker(idx, TrackerOptions(mode = "memorization", phrases = phrases, acquireMs = 1000, passage = passage))
        val ck = createChecker(
            idx,
            CheckerOptions(
                passage = passage, phrases = phrases, confirmDelayMs = 2500.0, confirmNextWord = false,
                countResolved = false, minConfidence = 0.6, localWindow = true, supportNats = 10.0,
                finaliseFree = true, omissionDue = true,
            ),
        )
        val g = Grid(40)
        val lsn = Listener(man, ses, envv)

        val minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, RATE) * 2,
        )
        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            post { onStatus("مش عارف أفتح المايك.") }
            rec.release()
            return
        }

        policy = pol
        tracker = tr
        checker = ck
        grid = g
        listener = lsn
        audio = rec
        recording = true
        rec.startRecording()
        post { onStatus("بيسمع…") }

        ticker = Thread {
            try {
                while (recording) {
                    Thread.sleep(300)
                    pol.tick()
                }
            } catch (_: InterruptedException) {
            }
        }.apply { isDaemon = true; start() }

        worker = Thread {
            val shorts = ShortArray(1600)
            try {
                while (recording) {
                    val n = rec.read(shorts, 0, shorts.size)
                    if (n <= 0) continue
                    val f = FloatArray(n) { shorts[it] / 32768.0f }
                    pump(lsn, g, tr, ck, pol, f)
                }
            } catch (t: Throwable) {
                post { onStatus("وقف الصوت: ${t.message}") }
            } finally {
                try { rec.stop() } catch (_: Throwable) {}
                try { rec.release() } catch (_: Throwable) {}
            }
        }.apply { isDaemon = true; start() }
    }

    private fun pump(lsn: Listener, g: Grid, tr: Tracker, ck: Checker, pol: RevealPolicy, pcm: FloatArray) {
        val ev = lsn.push(pcm, RATE) ?: return
        val man = manifest ?: return
        val ph = ev.phonemes.map { DecodedPhoneme(it.p[0], it.start, it.end, it.conf) }
        val p = ev.posteriors
        val pe = PhonemeEvidence(man.inventory, man.frameMs, ph, TopKPosteriors(p.k, p.startFrame, p.nFrames, p.ids, p.probs), null)
        g.add(pe)
        val decoded = p.startFrame + p.nFrames
        for (e in g.ready(decoded)) step(tr, ck, pol, e)
    }

    private fun step(tr: Tracker, ck: Checker, pol: RevealPolicy, e: PhonemeEvidence) {
        val out = tr.push(trackerInput(e))
        for (x in out) if (x is PositionOut) {
            val p = x.e
            val top = p.observed.firstOrNull()
            pol.onPosition(p.state.js, top?.let { RevealWord(it.word.ayah, it.word.word) }, top?.confidence ?: 0.0)
        }
        for (c in ck.push(e, out)) {
            pol.onChecker(RevealWord(c.location.ayah, c.location.word), c.state, c.errorClass)
            if (c.state != "suspected") post { onMistake("${c.errorClass} · ${c.location.ayah}:${c.location.word}") }
        }
    }

    fun stop() {
        if (!recording) return
        recording = false
        ticker?.interrupt()
        try { worker?.join(2000) } catch (_: InterruptedException) {}
        val g = grid
        val tr = tracker
        val ck = checker
        val pol = policy
        if (g != null && tr != null && ck != null && pol != null) {
            try {
                for (e in g.rest()) step(tr, ck, pol, e)
                val end = tr.end()
                for (x in end) if (x is PositionOut) {
                    val p = x.e
                    val top = p.observed.firstOrNull()
                    pol.onPosition(p.state.js, top?.let { RevealWord(it.word.ayah, it.word.word) }, top?.confidence ?: 0.0)
                }
                for (c in ck.end(end)) {
                    pol.onChecker(RevealWord(c.location.ayah, c.location.word), c.state, c.errorClass)
                    if (c.state != "suspected") post { onMistake("${c.errorClass} · ${c.location.ayah}:${c.location.word}") }
                }
                for (m in ck.mistakes()) post { onMistake("${m.errorClass} · ${m.location.ayah}:${m.location.word}") }
            } catch (t: Throwable) {
                post { onStatus("مشكلة في الإنهاء: ${t.message}") }
            }
        }
        grid = null
        tracker = null
        checker = null
        policy = null
        audio = null
        post { onStatus("خلصت التسميعة.") }
    }
}
